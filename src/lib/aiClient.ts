import type { AiAttachment, AiMessage, AiSettings } from '../types';
import { DEFAULT_KIMI_BASE_URL, DEFAULT_KIMI_MODEL } from './defaults';
import { TUNING_PRESETS } from './musicTheory';

export interface AiProxyStatus {
  proxyAvailable: boolean;
  hasEnvKey: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
}

export async function fetchAiProxyStatus(): Promise<AiProxyStatus> {
  try {
    const res = await fetch('/api/ai/status');
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      throw new Error('proxy unavailable');
    }
    const json = (await res.json()) as Partial<AiProxyStatus>;
    if (typeof json.hasEnvKey !== 'boolean') {
      throw new Error('invalid proxy status payload');
    }
    return {
      proxyAvailable: json.proxyAvailable ?? true,
      hasEnvKey: json.hasEnvKey,
      defaultBaseUrl: json.defaultBaseUrl || DEFAULT_KIMI_BASE_URL,
      defaultModel: json.defaultModel || DEFAULT_KIMI_MODEL,
    };
  } catch {
    return {
      proxyAvailable: false,
      hasEnvKey: false,
      defaultBaseUrl: DEFAULT_KIMI_BASE_URL,
      defaultModel: DEFAULT_KIMI_MODEL,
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
  const parts: string[] = [`【我的学琴背景】\n${playerProfile}`];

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

function processSseLine(
  rawLine: string,
  onChunk: (delta: string) => void,
  onReasoningChunk?: (delta: string) => void,
): string {
  const line = rawLine.trim();
  if (!line.startsWith('data:')) return '';
  const payload = line.slice(5).trim();
  if (!payload || payload === '[DONE]') return '';

  let parsed: {
    error?: string | { message?: string };
    choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }>;
  };
  try {
    parsed = JSON.parse(payload);
  } catch {
    return '';
  }

  if (parsed.error) {
    const msg = typeof parsed.error === 'string' ? parsed.error : parsed.error.message || '模型返回错误';
    throw new Error(msg);
  }

  const reasoningDelta = parsed.choices?.[0]?.delta?.reasoning_content;
  if (reasoningDelta && onReasoningChunk) {
    onReasoningChunk(reasoningDelta);
  }

  const delta = parsed.choices?.[0]?.delta?.content;
  if (delta) {
    onChunk(delta);
    return delta;
  }
  return '';
}

export async function streamAiReply(params: {
  settings: AiSettings;
  history: AiMessage[];
  userText: string;
  attachments: AiAttachment[];
  signal?: AbortSignal;
  onChunk: (delta: string) => void;
  onReasoningChunk?: (delta: string) => void;
}): Promise<string> {
  const { settings, history, userText, attachments, signal, onChunk, onReasoningChunk } = params;

  const hasImage = attachments.some((a) => a.type === 'image');
  const chosenModel = hasImage
    ? (settings.visionModel || settings.model).trim()
    : settings.model.trim();

  const systemPrompt = [
    '你是一位耐心、实用、擅长电吉他教学的一对一私教。',
    `学员档案：${settings.playerProfile}`,
    '回答要求：',
    '1. 先用大白话直接解答核心困惑，再给出可立刻在电吉他上照着练的具体步骤（标明弦号、品格、建议 BPM）。',
    '2. 如果学员发来教材段落、视频段子描述或六线谱截图，先通俗解释它在说什么、判断现阶段值不值得练，再指出最容易弹错的细节。',
    '3. 保持结构清晰、精炼实用，使用 Markdown 排版。',
    '4. 【可选结构化提案】仅当你明确推荐某个练习项目加入「每日练习菜单」时，在回复末尾附上标准 JSON 代码块（分类 category 仅限 technique/rhythm/theory/song）：',
    '```guitar-drill',
    '{"title":"练习标题","category":"technique","targetMinutes":5,"currentBpm":75,"targetBpm":100,"notes":"简短要点"}',
    '```',
    `5. 【可选段子谱提案】仅当学员想把某个具体吉他乐句/段子保存进「段子谱库」时，在回复末尾附上 alphaTex 格式的 JSON 代码块（alphaTex 中每个音符格式为 品格.弦号.时值，如 5.6.8 表示 6弦5品八分音符，小节用 | 分隔，tuningId 可选 ${TUNING_PRESETS.map((t) => t.id).join('/')}）：`,
    '```guitar-riff',
    '{"title":"段子标题","style":"Midwest Emo","tuningId":"facgce","bpm":112,"alphaTex":"0.6.8 3.5.8 0.4.8 0.3.8 0.2.8 0.1.8 0.2.8 0.3.8 |","notes":"动作提示"}',
    '```',
  ].join('\n');

  const apiMessages: Array<{ role: string; content: unknown }> = [
    { role: 'system', content: systemPrompt },
  ];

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
    const contentParts: Array<Record<string, unknown>> = [{ type: 'text', text: combinedUserText }];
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

  // Omit `temperature` so reasoning models (e.g. kimi-k3.1-pro, kimi-k2.5, o3, deepseek-reasoner)
  // that reject non-default temperatures always use their provider's valid default.
  const requestBody: Record<string, unknown> = {
    model: chosenModel,
    messages: apiMessages,
    stream: true,
  };
  if (settings.reasoningEffort && settings.reasoningEffort !== 'default') {
    requestBody.reasoning_effort = settings.reasoningEffort;
  }

  const res = await fetch(getEndpoint(settings, '/chat/completions'), {
    method: 'POST',
    headers: buildHeaders(settings),
    signal,
    body: JSON.stringify(requestBody),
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
      fullText += processSseLine(rawLine, onChunk, onReasoningChunk);
    }
  }

  // Flush remaining decoded bytes & trailing line without newline
  buffer += decoder.decode();
  if (buffer.trim()) {
    fullText += processSseLine(buffer, onChunk, onReasoningChunk);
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
