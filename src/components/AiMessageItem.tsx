import { memo, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import { CalendarPlus, Check, Music2, NotebookPen } from 'lucide-react';
import { parseAiProposals, type SuggestedDrill, type SuggestedRiff } from '../lib/aiActions';
import { TUNING_PRESETS } from '../lib/musicTheory';
import type { AiMessage } from '../types';

interface AiMessageItemProps {
  msg: AiMessage;
  saved: boolean;
  acceptedKeys: Record<string, boolean>;
  onSaveReply: (msgId: string, cleanContent: string) => void;
  onAcceptDrill: (key: string, drill: SuggestedDrill) => void;
  onAcceptRiff: (key: string, riff: SuggestedRiff) => void;
}

export const AiMessageItem = memo(function AiMessageItem({
  msg,
  saved,
  acceptedKeys,
  onSaveReply,
  onAcceptDrill,
  onAcceptRiff,
}: AiMessageItemProps) {
  const isUser = msg.role === 'user';
  const parsed = useMemo(
    () => (isUser ? null : parseAiProposals(msg.content)),
    [isUser, msg.content],
  );

  const exportableSummary = useMemo(() => {
    if (!parsed) return '';
    if (parsed.cleanMarkdown.trim()) return parsed.cleanMarkdown.trim();
    const lines: string[] = [];
    parsed.drills.forEach((d) =>
      lines.push(`- 推荐练习：${d.title}（${d.currentBpm}→${d.targetBpm} BPM · ${d.targetMinutes} 分钟）`),
    );
    parsed.riffs.forEach((r) => lines.push(`- 推荐段子：${r.title}（${r.style} · ${r.bpm} BPM）`));
    return lines.join('\n');
  }, [parsed]);

  return (
    <div className={isUser ? 'flex justify-end' : 'flex flex-col gap-1.5'}>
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
        ) : (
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
              {parsed?.cleanMarkdown ? (
                <ReactMarkdown>{parsed.cleanMarkdown}</ReactMarkdown>
              ) : !msg.reasoning && (parsed?.drills.length ?? 0) === 0 && (parsed?.riffs.length ?? 0) === 0 ? (
                <span className="text-xs text-[var(--text-muted)]">私教思考中…</span>
              ) : null}
            </div>

            {parsed?.drills.map((drill, dIdx) => {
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
                      onClick={() => onAcceptDrill(key, drill)}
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

            {parsed?.riffs.map((riff, rIdx) => {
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
                      onClick={() => onAcceptRiff(key, riff)}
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
        )}
      </div>

      {!isUser && exportableSummary && (
        <div className="flex items-center gap-2 pl-1">
          <button
            type="button"
            onClick={() => onSaveReply(msg.id, exportableSummary)}
            className="btn-tactile flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {saved ? (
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
});
