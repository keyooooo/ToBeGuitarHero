import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  Bot,
  Check,
  Copy,
  Image as ImageIcon,
  Send,
  Settings,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { SuggestedDrill, SuggestedRiff } from '../lib/aiActions';
import { buildCopyablePrompt, streamAiReply, type AiProxyStatus } from '../lib/aiClient';
import type { AiAttachment, AiMessage, AiSettings } from '../types';
import { AiMessageItem } from './AiMessageItem';

interface AiTutorDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: AiSettings;
  proxyStatus: AiProxyStatus;
  onOpenSettings: () => void;
  pendingPrompt: { text: string; attachments: AiAttachment[] } | null;
  onConsumePending: () => void;
  onSaveAnswerToJournal: (markdownSnippet: string) => void;
  onAcceptSuggestedDrill: (drill: SuggestedDrill) => void;
  onAcceptSuggestedRiff: (riff: SuggestedRiff) => void;
}

const STARTER_PROMPTS = [
  '一年半没弹电吉他，帮我排一份每天 20 分钟的恢复手感计划',
  '用大白话讲讲什么是 A 小调五声音阶，为什么摇滚这么常用？',
  '给我写一段 FACGCE 中西部情绪摇滚入门分解段子，并帮我存成谱子',
];

function isLoopbackUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function AiTutorDrawer({
  open,
  onClose,
  settings,
  proxyStatus,
  onOpenSettings,
  pendingPrompt,
  onConsumePending,
  onSaveAnswerToJournal,
  onAcceptSuggestedDrill,
  onAcceptSuggestedRiff,
}: AiTutorDrawerProps) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [acceptedKeys, setAcceptedKeys] = useState<Record<string, boolean>>({});
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const isPinnedToBottomRef = useRef(true);

  const proxyMissing = settings.useProxy && !proxyStatus.proxyAvailable;
  const hasApiReady =
    !proxyMissing &&
    (Boolean(settings.apiKey.trim()) ||
      (settings.useProxy && proxyStatus.hasEnvKey) ||
      isLoopbackUrl(settings.baseUrl));

  useEffect(() => {
    if (!pendingPrompt) return;
    setInput(pendingPrompt.text);
    setAttachments(pendingPrompt.attachments);
    onConsumePending();
  }, [pendingPrompt, onConsumePending]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el || !isPinnedToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const pinned = distanceFromBottom <= 44;
    isPinnedToBottomRef.current = pinned;
    setShowScrollBottom(!pinned);
  };

  const handleFeedWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY < 0) {
      isPinnedToBottomRef.current = false;
      setShowScrollBottom(true);
    }
  };

  const scrollToBottom = () => {
    const el = feedRef.current;
    if (!el) return;
    isPinnedToBottomRef.current = true;
    setShowScrollBottom(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setMessages((prev) => prev.filter((m) => m.role !== 'assistant' || m.content.trim().length > 0));
  };

  const handleClearChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setErrorMsg(null);
    setAcceptedKeys({});
    setSavedId(null);
    setMessages([]);
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text && attachments.length === 0) return;
    if (streaming) return;

    const currentAttachments = [...attachments];
    const userMsg: AiMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text || '请帮我解读附带内容',
      attachments: currentAttachments,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const placeholderAssistant: AiMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = [...messages];
    isPinnedToBottomRef.current = true;
    setShowScrollBottom(false);
    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setInput('');
    setAttachments([]);
    setErrorMsg(null);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const fullText = await streamAiReply({
        settings,
        history: historySnapshot,
        userText: userMsg.content,
        attachments: currentAttachments,
        signal: controller.signal,
        onChunk: (delta) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
          );
        },
        onReasoningChunk: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, reasoning: (m.reasoning ?? '') + delta } : m,
            ),
          );
        },
      });
      if (!fullText.trim()) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setErrorMsg('模型返回了空内容，请重试或检查模型名称。');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : '请求 AI 失败');
      }
      setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content.trim().length > 0));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);
    }
  };

  const handleCopyFallbackPrompt = async () => {
    const text = buildCopyablePrompt(
      input.trim() || '请帮我解答以下吉他练习问题：',
      attachments,
      settings.playerProfile,
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId('composer');
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      setErrorMsg('浏览器禁止自动写入剪贴板，请手动复制输入框内容。');
    }
  };

  const handleSaveReply = useCallback(
    (msgId: string, cleanContent: string) => {
      onSaveAnswerToJournal(`### AI 私教笔记\n${cleanContent}`);
      setSavedId(msgId);
      window.setTimeout(() => setSavedId((curr) => (curr === msgId ? null : curr)), 1800);
    },
    [onSaveAnswerToJournal],
  );

  const handleAcceptDrill = useCallback(
    (key: string, drill: SuggestedDrill) => {
      onAcceptSuggestedDrill(drill);
      setAcceptedKeys((prev) => ({ ...prev, [key]: true }));
    },
    [onAcceptSuggestedDrill],
  );

  const handleAcceptRiff = useCallback(
    (key: string, riff: SuggestedRiff) => {
      onAcceptSuggestedRiff(riff);
      setAcceptedKeys((prev) => ({ ...prev, [key]: true }));
    },
    [onAcceptSuggestedRiff],
  );

  return (
    <aside
      aria-label="AI 电吉他私教"
      className="drawer-glide fixed bottom-0 right-0 top-14 z-40 flex w-full max-w-[430px] flex-col border-l"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-strong)',
        boxShadow: open ? 'var(--shadow-drawer)' : 'none',
        transform: open ? 'translateX(0)' : 'translateX(102%)',
        pointerEvents: open ? 'auto' : 'none',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 border-b px-4 py-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[var(--accent)]" />
          <span className="text-sm font-semibold text-[var(--text-primary)]">AI 电吉他私教</span>
          <span
            className="rounded px-1.5 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: hasApiReady ? 'var(--ok-soft)' : 'var(--bg-elevated)',
              color: hasApiReady ? 'var(--ok)' : 'var(--text-muted)',
              border: `1px solid ${hasApiReady ? 'var(--ok-border)' : 'var(--border-subtle)'}`,
            }}
          >
            {proxyMissing
              ? '代理不可用'
              : hasApiReady
                ? settings.reasoningEffort !== 'default'
                  ? `${settings.model} · ${settings.reasoningEffort}`
                  : settings.model
                : '未配置 Key'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              title="清空对话"
              aria-label="清空对话"
              className="btn-tactile rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            title="配置 Kimi API"
            aria-label="配置 API"
            className="btn-tactile rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭 AI 私教抽屉"
            className="btn-tactile rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          onWheel={handleFeedWheel}
          className="flex-1 space-y-4 overflow-y-auto px-4 py-4"
        >
          {proxyMissing && (
            <div
              className="rounded-lg border px-3 py-2 text-xs text-[var(--text-secondary)]"
              style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}
            >
              当前为纯静态页面，本地代理不可用。请使用 <code>npm run dev</code> 启动，或先用下方「复制提问（免 Key）」。
            </div>
          )}

          {messages.length === 0 ? (
            <div className="space-y-4">
              <div
                className="rounded-lg border p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                <p className="font-medium text-[var(--text-primary)]">随时把这里当成你的一对一电吉他陪练。</p>
                <p className="mt-1.5">
                  可以把视频里的段子、教材划词或六线谱截图发过来，让私教帮你决定值不值得练，并一键加入「每日练习菜单」或存进「段子谱库」。
                </p>
                {!hasApiReady && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="btn-tactile mt-2.5 rounded border px-2.5 py-1 font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }}
                  >
                    去配置你的 Kimi API Key
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--text-muted)]">可以直接这样问：</div>
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setInput(q)}
                    className="btn-tactile block w-full rounded-lg border px-3 py-2 text-left text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <AiMessageItem
                key={msg.id}
                msg={msg}
                saved={savedId === msg.id}
                acceptedKeys={acceptedKeys}
                onSaveReply={handleSaveReply}
                onAcceptDrill={handleAcceptDrill}
                onAcceptRiff={handleAcceptRiff}
              />
            ))
          )}

          {errorMsg && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--danger-soft)',
                borderColor: 'var(--danger-border)',
                color: 'var(--danger)',
              }}
            >
              {errorMsg}
            </div>
          )}
        </div>

        {showScrollBottom && messages.length > 0 && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="回到底部查看最新回复"
            className="btn-tactile absolute bottom-3 right-4 z-10 flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-popover)',
            }}
          >
            <ArrowDown className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{streaming ? '回到底部（生成中）' : '回到底部'}</span>
          </button>
        )}
      </div>

      <div className="border-t p-3" style={{ borderColor: 'var(--border-subtle)' }}>
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
              >
                {att.type === 'image' && <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" />}
                <span className="max-w-52 truncate text-[var(--text-primary)]">{att.label}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  aria-label="移除附件"
                  className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          rows={3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder="输入你的电吉他或乐理问题（Enter 发送，Shift+Enter 换行）..."
          className="w-full resize-none rounded-lg border bg-[var(--bg-inset)] p-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          style={{ borderColor: 'var(--border-subtle)' }}
        />

        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleCopyFallbackPrompt()}
            title="把当前问题、教材上下文和你的学琴背景打包复制，方便粘贴到任意外部 AI 网页"
            className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            {copiedId === 'composer' ? <Check className="h-3.5 w-3.5 text-[var(--ok)]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedId === 'composer' ? '已复制 Prompt' : '复制提问（免 Key）'}</span>
          </button>

          {streaming ? (
            <button
              type="button"
              onClick={handleStop}
              className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--danger-soft)',
                borderColor: 'var(--danger-border)',
                color: 'var(--danger)',
              }}
            >
              <Square className="h-3 w-3" />
              <span>停止生成</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!input.trim() && attachments.length === 0}
              className="btn-tactile flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
            >
              <Send className="h-3.5 w-3.5" />
              <span>发给私教</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
