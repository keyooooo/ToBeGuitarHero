import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string | null {
  const candidate = (raw && raw.trim()) || fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function aiProxyPlugin(env: Record<string, string>): Plugin {
  const defaultBaseUrl = env.KIMI_BASE_URL || 'https://api.moonshot.cn/v1';
  const defaultModel = env.KIMI_DEFAULT_MODEL || 'kimi-k2-turbo-preview';

  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url || '';
    if (!url.startsWith('/api/ai/')) {
      next();
      return;
    }

    if (url === '/api/ai/status' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          hasEnvKey: Boolean(env.KIMI_API_KEY && env.KIMI_API_KEY.trim()),
          defaultBaseUrl,
          defaultModel,
        }),
      );
      return;
    }

    const headerBaseUrl = typeof req.headers['x-ai-base-url'] === 'string' ? req.headers['x-ai-base-url'] : undefined;
    const headerApiKey = typeof req.headers['x-ai-api-key'] === 'string' ? req.headers['x-ai-api-key'] : undefined;

    const baseUrl = normalizeBaseUrl(headerBaseUrl, defaultBaseUrl);
    if (!baseUrl) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: '无效的 API Base URL，请使用 http:// 或 https:// 开头。' }));
      return;
    }

    const apiKey = (headerApiKey && headerApiKey.trim()) || (env.KIMI_API_KEY && env.KIMI_API_KEY.trim()) || '';
    if (!apiKey && !baseUrl.includes('localhost') && !baseUrl.includes('127.0.0.1')) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: '尚未配置 API Key。请在右上角设置填写，或配置 .env.local 中的 KIMI_API_KEY。' }));
      return;
    }

    const subPath = url.slice('/api/ai'.length);
    const upstreamUrl = `${baseUrl}${subPath}`;

    try {
      const headers: Record<string, string> = {
        Accept: req.headers.accept || 'application/json',
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      let body: string | undefined;
      if (req.method && !['GET', 'HEAD'].includes(req.method)) {
        body = await readBody(req);
        headers['Content-Type'] = 'application/json';
      }

      const upstream = await fetch(upstreamUrl, {
        method: req.method || 'GET',
        headers,
        body,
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

      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch (err) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      const message = err instanceof Error ? err.message : 'Upstream request failed';
      res.end(JSON.stringify({ error: `连接模型接口失败：${message}` }));
    }
  };

  return {
    name: 'tobeguitarhero-ai-proxy',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), aiProxyPlugin(env)],
    server: {
      port: 5173,
    },
  };
});
