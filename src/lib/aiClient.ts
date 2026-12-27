import type { AiAttachment, AiMessage, AiSettings } from '../types';

export interface AiProxyStatus {
  hasEnvKey: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
}

export async function fetchAiProxyStatus(): Promise<AiProxyStatus> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) throw new Error('status unavailable');
    return (await res.json()) as AiProxyStatus;
  } catch {
    return {
      hasEnvKey: false,
      defaultBaseUrl: 'https://api.moonshot.cn/v1',
      defaultModel: 'kimi-k2-turbo-preview',
    };
  }
}

function buildHeaders(settings: AiSettings): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.useProxy) {
    headers['x-ai-base-url'] = settings.baseUrl.trim();
    if (settings.apiKey.trim()) {
      headers['x-ai-api-key'] = settings.apiKey.trim();
    }
  } else if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }
  return headers;
}

function getEndpoint(settings: AiSettings, path: string): string {
  if (settings.useProxy) {
    return `/api/ai${path}`;
  }
  return `${settings.baseUrl.replace(/\/+$/, '')}${path}`;
}

export async function fetchAvailableModels(settings: AiSettings): Promise<string[]> {
  const res = await fetch(getEndpoint(settings, '/models'), {
    method: 'GET',
    headers: buildHeaders(settings),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(extractErrorMessage(text, res.status));
  }
  const json = (await res.json()) as { data?: Array<{ id?: string }> };
  return (json.data ?? [])
    .map((item) => item.id)
    .filter((id): id is string => Boolean(id))
    .sort();
}

export function buildCopyablePrompt(
  question: string,
  attachments: AiAttachment[],
  playerProfile: string,
): string {
  const parts: string[] = [
    `【我的学琴背景】\n${playerProfile}`,
  ];

  const textAttachments = attachments.filter((a) => a.type === 'text');
  if (textAttachments.length > 0) {
    parts.push(
      '【参考上下文】\n' +
        textAttachments
          .map((a) => `${a.label}${a.source ? `（${a.source}）` : ''}:\n${a.content}`)
          .join('\n\n'),
    );
  }

  const imageCount = attachments.filter((a) => a.type === 'image').length;
  if (imageCount > 0) {
    parts.push(`（提示：原提问附带了 ${imageCount} 张 PDF 谱面截图，粘贴到外部 AI 时请同时粘贴图片。）`);
  }

  parts.push(`【我的问题】\n${question}`);
  return parts.join('\n\n');
}

export async function streamAiReply(params: {
  settings: AiSettings;
  history: AiMessage[];
  userText: string;
  attachments: AiAttachment[];
  signal?: AbortSignal;
  onChunk: (delta: string) => void;
}): Promise<string> {
  const { settings, history, userText, attachments, signal, onChunk } = params;

  const hasImage = attachments.some((a) => a.type === 'image');
  const chosenModel = hasImage
    ? (settings.visionModel || settings.model).trim()
    : settings.model.trim();

  const systemPrompt = [
    '你是一位耐心、实用、擅长电吉他教学的一对一私教。',
    `学员档案：${settings.playerProfile}`,
    '回答要求：',
    '1. 先用大白话直接解答核心困惑，再给出可立刻在电吉他上照着练的具体步骤（标明弦号、品格、建议 BPM）。',
    '2. 如果学员发来教材段落或六线谱截图，请先通俗解释它在说什么，再指出最容易弹错的细节。',
    '3. 保持结构清晰、精炼实用，使用 Markdown 排版。',
  ].join('\n');

  const apiMessages: Array<{ role: string; content: unknown }> = [
    { role: 'system', content: systemPrompt },
  ];

  // Include last 8 turns of history as text to keep token cost lean
  const recent = history.slice(-8);
  for (const msg of recent) {
    const extraText = (msg.attachments ?? [])
      .filter((a) => a.type === 'text')
      .map((a) => `[附带摘录 - ${a.label}]\n${a.content}`)
      .join('\n\n');
    const merged = extraText ? `${extraText}\n\n${msg.content}` : msg.content;
    apiMessages.push({ role: msg.role, content: merged });
  }

  const textContext = attachments
    .filter((a) => a.type === 'text')
    .map((a) => `【${a.label}${a.source ? ` · ${a.source}` : ''}】\n${a.content}`)
    .join('\n\n');

  const combinedUserText = textContext ? `${textContext}\n\n我的问题：${userText}` : userText;

  if (hasImage) {
    const contentParts: Array<Record<string, unknown>> = [
      { type: 'text', text: combinedUserText },
    ];
    for (const att of attachments) {
      if (att.type === 'image') {
        contentParts.push({
          type: 'image_url',
          image_url: { url: att.content },
        });
      }
    }
    apiMessages.push({ role: 'user', content: contentParts });
  } else {
    apiMessages.push({ role: 'user', content: combinedUserText });
  }

  const res = await fetch(getEndpoint(settings, '/chat/completions'), {
    method: 'POST',
    headers: buildHeaders(settings),
    signal,
    body: JSON.stringify({
      model: chosenModel,
      messages: apiMessages,
      stream: true,
      temperature: 0.5,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(extractErrorMessage(errText, res.status));
  }

  if (!res.body) {
    throw new Error('接口未返回流式数据。');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          onChunk(delta);
        }
      } catch {
        // Ignore partial non-JSON lines
      }
    }
  }

  return fullText;
}

function extractErrorMessage(raw: string, status: number): string {
  try {
    const parsed = JSON.parse(raw) as { error?: string | { message?: string }; message?: string };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
    if (parsed.message) return parsed.message;
  } catch {
    // fall through
  }
  return `请求失败（HTTP ${status}）：${raw.slice(0, 180) || '请检查模型名称、网络或 API Key。'}`;
}
