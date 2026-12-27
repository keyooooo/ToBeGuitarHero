import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ArrowDown,
  Bot,
  CalendarPlus,
  Check,
  Copy,
  Image as ImageIcon,
  Music2,
  NotebookPen,
  Send,
  Settings,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { parseAiProposals, type SuggestedDrill, type SuggestedRiff } from '../lib/aiActions';
import { buildCopyablePrompt, streamAiReply, type AiProxyStatus } from '../lib/aiClient';
import { TUNING_PRESETS } from '../lib/musicTheory';
import type { AiAttachment, AiMessage, AiSettings } from '../types';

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
  '右手交替拨弦和闷音（Palm Mute）总碰到邻弦怎么改？',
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

  // Smart sticky-bottom scroll: only follow streaming tokens if user hasn't scrolled up
  useEffect(() => {
    const el = feedRef.current;
    if (!el || !isPinnedToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streaming]);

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

  // Abort active stream if component unmounts
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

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
        const msg = err instanceof Error ? err.message : '请求 AI 失败';
        setErrorMsg(msg);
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

  const handleSaveReply = (msg: AiMessage) => {
    const excerpt = `### AI 私教笔记\n${msg.content.trim()}`;
    onSaveAnswerToJournal(excerpt);
    setSavedId(msg.id);
    window.setTimeout(() => setSavedId((curr) => (curr === msg.id ? null : curr)), 1800);
  };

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
                你可以直接问乐理和手法，也可以在<strong>教材书架</strong>里划选文字或框选六线谱截图发过来，或者从<strong>今日练琴</strong>导入近 7 天记录让私教点评。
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
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={isUser ? 'flex justify-end' : 'flex flex-col gap-1.5'}>
                <div
                  className={`rounded-xl border px-3.5 py-2.5 ${isUser ? 'max-w-[90%]' : 'w-full'}`}
                  style={{
                    backgroundColor: isUser ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: isUser ? 'var(--accent-border)' : 'var(--border-subtle)',
                  }}
                >
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mb-2 space-y-1.5">
                      {msg.attachments.map((att) =>
                        att.type === 'image' ? (
                          <div
                            key={att.id}
                            className="overflow-hidden rounded-md border"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <img src={att.content} alt={att.label} className="max-h-44 w-full bg-white object-contain" />
                            <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">{att.label}</div>
                          </div>
                        ) : (
                          <div
                            key={att.id}
                            className="rounded-md border px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]"
                            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
                          >
                            <div className="font-medium text-[var(--text-primary)]">{att.label}</div>
                            <div className="mt-0.5 line-clamp-3">{att.content}</div>
                          </div>
                        ),
                      )}
                    </div>
                  )}

                  {isUser ? (
                    <p className="whitespace-pre-wrap text-sm text-[var(--text-primary)]">{msg.content}</p>
                  ) : (() => {
                    const parsed = parseAiProposals(msg.content);
                    return (
                      <div className="space-y-2.5">
                        {msg.reasoning && (
                          <details
                            className="rounded-md border px-2.5 py-1.5 text-xs text-[var(--text-muted)]"
                            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
                          >
                            <summary className="cursor-pointer select-none font-medium text-[var(--text-secondary)]">
                              {msg.content ? '查看私教思考过程' : '私教正在深度思考…'}
                            </summary>
                            <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">{msg.reasoning}</p>
                          </details>
                        )}
                        <div className="studio-prose">
                          {parsed.cleanMarkdown ? (
                            <ReactMarkdown>{parsed.cleanMarkdown}</ReactMarkdown>
                          ) : !msg.reasoning && parsed.drills.length === 0 && parsed.riffs.length === 0 ? (
                            <span className="text-xs text-[var(--text-muted)]">私教思考中…</span>
                          ) : null}
                        </div>

                        {parsed.drills.map((drill, dIdx) => {
                          const key = `${msg.id}-drill-${dIdx}`;
                          const accepted = Boolean(acceptedKeys[key]);
                          return (
                            <div
                              key={key}
                              className="rounded-lg border p-2.5 text-xs"
                              style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-strong)' }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="font-semibold text-[var(--text-primary)]">{drill.title}</div>
                                  <div className="mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                                    {drill.currentBpm} → {drill.targetBpm} BPM · {drill.targetMinutes} 分钟
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={accepted}
                                  onClick={() => {
                                    onAcceptSuggestedDrill(drill);
                                    setAcceptedKeys((prev) => ({ ...prev, [key]: true }));
                                  }}
                                  className="btn-tactile flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer disabled:cursor-default"
                                  style={{
                                    backgroundColor: accepted ? 'var(--ok-soft)' : 'var(--accent)',
                                    borderColor: accepted ? 'var(--ok-border)' : 'var(--accent)',
                                    color: accepted ? 'var(--ok)' : 'var(--accent-ink)',
                                  }}
                                >
                                  {accepted ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      <span>已加入菜单</span>
                                    </>
                                  ) : (
                                    <>
                                      <CalendarPlus className="h-3 w-3" />
                                      <span>加入每日练习</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              {drill.notes && (
                                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{drill.notes}</p>
                              )}
                            </div>
                          );
                        })}

                        {parsed.riffs.map((riff, rIdx) => {
                          const key = `${msg.id}-riff-${rIdx}`;
                          const accepted = Boolean(acceptedKeys[key]);
                          const tuningName =
                            TUNING_PRESETS.find((t) => t.id === riff.tuningId)?.shortLabel ?? 'E A D G B e';
                          return (
                            <div
                              key={key}
                              className="rounded-lg border p-2.5 text-xs"
                              style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--accent-border)' }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="font-semibold text-[var(--text-primary)]">{riff.title}</div>
                                  <div className="mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                                    {riff.style} · {tuningName} · {riff.bpm} BPM
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={accepted}
                                  onClick={() => {
                                    onAcceptSuggestedRiff(riff);
                                    setAcceptedKeys((prev) => ({ ...prev, [key]: true }));
                                  }}
                                  className="btn-tactile flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer disabled:cursor-default"
                                  style={{
                                    backgroundColor: accepted ? 'var(--ok-soft)' : 'var(--accent-soft)',
                                    borderColor: accepted ? 'var(--ok-border)' : 'var(--accent-border)',
                                    color: accepted ? 'var(--ok)' : 'var(--accent)',
                                  }}
                                >
                                  {accepted ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      <span>已存段子谱库</span>
                                    </>
                                  ) : (
                                    <>
                                      <Music2 className="h-3 w-3" />
                                      <span>存为段子谱</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              {riff.notes && (
                                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{riff.notes}</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {!isUser && msg.content.trim() && (
                  <div className="flex items-center gap-2 pl-1">
                    <button
                      type="button"
                      onClick={() => handleSaveReply(msg)}
                      className="btn-tactile flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {savedId === msg.id ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--ok)]" />
                          <span className="text-[var(--ok)]">已存入今日日报</span>
                        </>
                      ) : (
                        <>
                          <NotebookPen className="h-3 w-3" />
                          <span>存入今日日报</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })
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
