import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { createAiProxyHandler, isLoopbackHostname } from '../aiProxy';

function createMockReq(params: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}): IncomingMessage {
  const emitter = new EventEmitter() as IncomingMessage;
  emitter.url = params.url;
  emitter.method = params.method ?? 'GET';
  emitter.headers = params.headers ?? {};
  emitter.pause = vi.fn() as unknown as IncomingMessage['pause'];

  if (params.body !== undefined) {
    queueMicrotask(() => {
      emitter.emit('data', Buffer.from(params.body!, 'utf8'));
      emitter.emit('end');
    });
  } else {
    queueMicrotask(() => {
      emitter.emit('end');
    });
  }

  return emitter;
}

function createMockRes() {
  const emitter = new EventEmitter() as ServerResponse & {
    chunks: Buffer[];
    headerMap: Record<string, string>;
  };
  emitter.chunks = [];
  emitter.headerMap = {};
  emitter.statusCode = 200;
  let headersSent = false;
  let writableEnded = false;

  Object.defineProperty(emitter, 'headersSent', {
    get: () => headersSent,
  });
  Object.defineProperty(emitter, 'writableEnded', {
    get: () => writableEnded,
  });

  type MockRes = ServerResponse & {
    chunks: Buffer[];
    headerMap: Record<string, string>;
  };

  emitter.setHeader = ((name: string, val: string) => {
    if (headersSent) {
      throw new Error('ERR_HTTP_HEADERS_SENT');
    }
    emitter.headerMap[name.toLowerCase()] = String(val);
    return emitter;
  }) as unknown as MockRes['setHeader'];

  emitter.write = ((chunk: Buffer | string) => {
    headersSent = true;
    emitter.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return true;
  }) as unknown as MockRes['write'];

  emitter.end = ((chunk?: Buffer | string) => {
    headersSent = true;
    if (chunk !== undefined) {
      emitter.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    writableEnded = true;
    emitter.emit('finish');
    return emitter;
  }) as unknown as MockRes['end'];

  return emitter;
}

describe('Local AI Proxy Security & Streaming Hardening', () => {
  it('validates loopback hostnames strictly without substring bypass', () => {
    expect(isLoopbackHostname('localhost')).toBe(true);
    expect(isLoopbackHostname('127.0.0.1')).toBe(true);
    expect(isLoopbackHostname('::1')).toBe(true);
    expect(isLoopbackHostname('evil.com')).toBe(false);
    expect(isLoopbackHostname('localhost.evil.com')).toBe(false);
  });

  it('NEVER leaks KIMI_API_KEY to a different origin (e.g., DeepSeek or attacker host)', async () => {
    const fetchMock = vi.fn();
    const handler = createAiProxyHandler(
      { KIMI_BASE_URL: 'https://api.moonshot.cn/v1', KIMI_API_KEY: 'sk-secret-kimi-key' },
      fetchMock as unknown as typeof fetch,
    );

    const req = createMockReq({
      url: '/api/ai/models',
      method: 'GET',
      headers: { 'x-ai-base-url': 'https://api.deepseek.com/v1' },
    });
    const res = createMockRes();
    await handler(req, res, vi.fn());

    expect(res.statusCode).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects https://attacker.com/localhost loopback substring bypass', async () => {
    const fetchMock = vi.fn();
    const handler = createAiProxyHandler({}, fetchMock as unknown as typeof fetch);

    const req = createMockReq({
      url: '/api/ai/models',
      method: 'GET',
      headers: { 'x-ai-base-url': 'https://attacker.com/localhost' },
    });
    const res = createMockRes();
    await handler(req, res, vi.fn());

    expect(res.statusCode).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses KIMI_API_KEY fallback ONLY when origin matches default Kimi origin', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: 'kimi-k2' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const handler = createAiProxyHandler(
      { KIMI_BASE_URL: 'https://api.moonshot.cn/v1', KIMI_API_KEY: 'sk-secret-kimi-key' },
      fetchMock as unknown as typeof fetch,
    );

    const req = createMockReq({
      url: '/api/ai/models',
      method: 'GET',
      headers: { 'x-ai-base-url': 'https://api.moonshot.cn/v1' },
    });
    const res = createMockRes();
    await handler(req, res, vi.fn());

    expect(res.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect((callInit.headers as Record<string, string>).Authorization).toBe('Bearer sk-secret-kimi-key');
  });

  it('blocks unauthorized paths (SSRF traversal) and disallowed HTTP methods', async () => {
    const fetchMock = vi.fn();
    const handler = createAiProxyHandler(
      { KIMI_API_KEY: 'sk-test' },
      fetchMock as unknown as typeof fetch,
    );

    const req1 = createMockReq({ url: '/api/ai/../../admin', method: 'GET' });
    const res1 = createMockRes();
    await handler(req1, res1, vi.fn());
    expect(res1.statusCode).toBe(403);

    const req2 = createMockReq({ url: '/api/ai/models', method: 'DELETE' });
    const res2 = createMockRes();
    await handler(req2, res2, vi.fn());
    expect(res2.statusCode).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not throw ERR_HTTP_HEADERS_SENT if upstream fails mid-stream', async () => {
    let chunkIndex = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (chunkIndex === 0) {
          chunkIndex++;
          controller.enqueue(new TextEncoder().encode('data: {"choices":[]}\n\n'));
        } else {
          controller.error(new Error('upstream reset'));
        }
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      }),
    );

    const handler = createAiProxyHandler(
      { KIMI_API_KEY: 'sk-test' },
      fetchMock as unknown as typeof fetch,
    );

    const req = createMockReq({
      url: '/api/ai/chat/completions',
      method: 'POST',
      body: JSON.stringify({ model: 'kimi-k2', messages: [] }),
    });
    const res = createMockRes();
    await expect(handler(req, res, vi.fn())).resolves.toBeUndefined();
    expect(res.writableEnded).toBe(true);
  });

  it('propagates client disconnect to upstream AbortController signal', async () => {
    let capturedSignal: AbortSignal | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[]}\n\n'));
      },
    });
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return Promise.resolve(
        new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      );
    });

    const handler = createAiProxyHandler(
      { KIMI_API_KEY: 'sk-test' },
      fetchMock as unknown as typeof fetch,
    );
    const req = createMockReq({
      url: '/api/ai/chat/completions',
      method: 'POST',
      body: JSON.stringify({ model: 'kimi-k2', messages: [] }),
    });
    const res = createMockRes();

    const promise = handler(req, res, vi.fn());
    await new Promise((r) => setTimeout(r, 20));
    res.emit('close');
    await promise;

    expect(capturedSignal?.aborted).toBe(true);
  });
});
