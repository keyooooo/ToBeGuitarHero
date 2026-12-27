import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB cap (supports high-res PDF tab screenshots)
const ALLOWED_ROUTES: Record<string, Set<string>> = {
  '/models': new Set(['GET']),
  '/chat/completions': new Set(['POST']),
};

export interface AiProxyEnv {
  KIMI_BASE_URL?: string;
  KIMI_API_KEY?: string;
  KIMI_DEFAULT_MODEL?: string;
}

export class PayloadTooLargeError extends Error {
  constructor() {
    super('请求体超过 10MB 上限，请缩小截图或精简文本后重试。');
    this.name = 'PayloadTooLargeError';
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

export function parseValidatedBaseUrl(raw: string | undefined, fallback: string): URL | null {
  const candidate = (raw && raw.trim()) || fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function resolveProxyApiKey(params: {
  headerApiKey?: string;
  envApiKey?: string;
  targetUrl: URL;
  defaultUrl: URL;
}): { apiKey: string; allowedWithoutKey: boolean } {
  const explicitKey = params.headerApiKey?.trim() ?? '';
  if (explicitKey) {
    return { apiKey: explicitKey, allowedWithoutKey: false };
  }

  // Only fall back to .env.local KIMI_API_KEY when target origin matches configured default origin
  const envKey = params.envApiKey?.trim() ?? '';
  if (envKey && params.targetUrl.origin === params.defaultUrl.origin) {
    return { apiKey: envKey, allowedWithoutKey: false };
  }

  return {
    apiKey: '',
    allowedWithoutKey: isLoopbackHostname(params.targetUrl.hostname),
  };
}

export function extractAllowedSubPath(rawUrl: string): string | null {
  if (!rawUrl.startsWith('/api/ai/')) return null;
  const withoutQuery = rawUrl.split('?')[0];
  if (withoutQuery.includes('..')) return null;
  const subPath = withoutQuery.slice('/api/ai'.length);
  return Object.prototype.hasOwnProperty.call(ALLOWED_ROUTES, subPath) ? subPath : null;
}

function readBodyLimited(req: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        req.pause();
        fail(new PayloadTooLargeError());
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', (err) => fail(err));
  });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  if (res.headersSent) {
    if (!res.writableEnded) res.end();
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function createAiProxyHandler(
  env: AiProxyEnv,
  fetchImpl: typeof fetch = fetch,
) {
  const fallbackBaseUrl = 'https://api.moonshot.cn/v1';
  const defaultBaseUrlStr = env.KIMI_BASE_URL?.trim() || fallbackBaseUrl;
  const defaultUrl = parseValidatedBaseUrl(defaultBaseUrlStr, fallbackBaseUrl) ?? new URL(fallbackBaseUrl);
  const defaultModel = env.KIMI_DEFAULT_MODEL?.trim() || 'kimi-k2-turbo-preview';

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith('/api/ai/')) {
      next();
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    const pathOnly = rawUrl.split('?')[0];

    if (pathOnly === '/api/ai/status') {
      if (method !== 'GET') {
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      sendJson(res, 200, {
        proxyAvailable: true,
        hasEnvKey: Boolean(env.KIMI_API_KEY && env.KIMI_API_KEY.trim()),
        defaultBaseUrl: defaultUrl.toString().replace(/\/+$/, ''),
        defaultModel,
      });
      return;
    }

    const subPath = extractAllowedSubPath(rawUrl);
    if (!subPath) {
      sendJson(res, 403, { error: '禁止转发到未授权的接口路径。' });
      return;
    }

    if (!ALLOWED_ROUTES[subPath].has(method)) {
      sendJson(res, 405, { error: `接口 ${subPath} 不支持 ${method} 请求。` });
      return;
    }

    const headerBaseUrl = typeof req.headers['x-ai-base-url'] === 'string' ? req.headers['x-ai-base-url'] : undefined;
    const headerApiKey = typeof req.headers['x-ai-api-key'] === 'string' ? req.headers['x-ai-api-key'] : undefined;

    const targetUrl = parseValidatedBaseUrl(headerBaseUrl, defaultUrl.toString());
    if (!targetUrl) {
      sendJson(res, 400, { error: '无效的 API Base URL，请使用 http:// 或 https:// 开头。' });
      return;
    }

    const { apiKey, allowedWithoutKey } = resolveProxyApiKey({
      headerApiKey,
      envApiKey: env.KIMI_API_KEY,
      targetUrl,
      defaultUrl,
    });

    if (!apiKey && !allowedWithoutKey) {
      sendJson(res, 401, {
        error:
          targetUrl.origin !== defaultUrl.origin && env.KIMI_API_KEY?.trim()
            ? '目标接口域名与默认 Kimi 域名不一致，为防密钥外泄未自动注入 .env.local 中的 KIMI_API_KEY，请为该服务商填写对应的 API Key。'
            : '尚未配置 API Key。请在右上角设置填写，或配置 .env.local 中的 KIMI_API_KEY。',
      });
      return;
    }

    const cleanBase = targetUrl.toString().replace(/\/+$/, '');
    const upstreamUrl = `${cleanBase}${subPath}`;

    let body: string | undefined;
    if (method === 'POST') {
      try {
        body = await readBodyLimited(req);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          sendJson(res, 413, { error: err.message });
          return;
        }
        sendJson(res, 400, { error: '读取请求体失败。' });
        return;
      }
    }

    const controller = new AbortController();
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

    const handleClientClose = () => {
      if (!res.writableEnded) {
        controller.abort();
        if (reader) {
          void reader.cancel().catch(() => {});
        }
      }
    };
    res.on('close', handleClientClose);

    try {
      const headers: Record<string, string> = {
        Accept: typeof req.headers.accept === 'string' ? req.headers.accept : 'application/json',
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json';
      }

      const upstream = await fetchImpl(upstreamUrl, {
        method,
        headers,
        body,
        signal: controller.signal,
      });

      res.statusCode = upstream.status;
      const contentType = upstream.headers.get('content-type');
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted || res.writableEnded) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (controller.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      if (res.headersSent) {
        if (!res.writableEnded) res.end();
        return;
      }
      const message = err instanceof Error ? err.message : 'Upstream request failed';
      sendJson(res, 502, { error: `连接模型接口失败：${message}` });
    } finally {
      res.off('close', handleClientClose);
    }
  };
}
