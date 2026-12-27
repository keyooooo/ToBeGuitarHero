import { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Download, ExternalLink, Link2, Upload, X } from 'lucide-react';
import { sanitizeHttpUrl } from '../lib/defaults';
import {
  parseAndValidateBackupJson,
  type ParsedBackupPayload,
} from '../lib/storage';
import type { DailyJournalEntry } from '../types';

interface JournalPanelProps {
  todayKey: string;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  entry: DailyJournalEntry;
  onUpdateEntry: (updater: (entry: DailyJournalEntry) => DailyJournalEntry) => void;
  onExportBackupJson: () => string;
  onRestoreBackup: (payload: ParsedBackupPayload) => void;
}

export function JournalPanel({
  todayKey,
  selectedDate,
  onSelectDate,
  entry,
  onUpdateEntry,
  onExportBackupJson,
  onRestoreBackup,
}: JournalPanelProps) {
  const [journalMode, setJournalMode] = useState<'edit' | 'preview'>('edit');
  const [newTabUrl, setNewTabUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddTabLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = sanitizeHttpUrl(newTabUrl);
    if (!safeUrl) {
      setUrlError('请输入以 http:// 或 https:// 开头的有效网页链接。');
      return;
    }
    setUrlError(null);
    onUpdateEntry((curr) => ({
      ...curr,
      tabLinks: [...curr.tabLinks, safeUrl],
    }));
    setNewTabUrl('');
  };

  const handleRemoveTabLink = (idx: number) => {
    onUpdateEntry((curr) => ({
      ...curr,
      tabLinks: curr.tabLinks.filter((_, i) => i !== idx),
    }));
  };

  const handleExportDayMarkdown = () => {
    const safeLinks = entry.tabLinks.map(sanitizeHttpUrl).filter((u): u is string => Boolean(u));
    const lines = [
      `# 练琴日报 — ${entry.date}`,
      '',
      `- 累计时长：${entry.totalMinutes} 分钟`,
      '',
      '## 完成练习项',
      ...(entry.completions.length > 0
        ? entry.completions.map((c) => `- [x] ${c.title}（${c.bpm} BPM · ${c.minutes} 分钟）`)
        : ['- （暂无打卡项目）']),
      '',
      '## 今日复盘与笔记',
      entry.markdown.trim() || '（暂无文字笔记）',
    ];
    if (safeLinks.length > 0) {
      lines.push('', '## 相关谱子链接', ...safeLinks.map((u) => `- ${u}`));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `guitar-log-${entry.date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBackup = () => {
    const blob = new Blob([onExportBackupJson()], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tobeguitarhero-backup-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file: File) => {
    const result = parseAndValidateBackupJson(await file.text());
    if (!result.ok) {
      setImportFeedback({ ok: false, text: result.error });
    } else {
      onRestoreBackup(result.data);
      setImportFeedback({ ok: true, text: '已校验并恢复备份数据' });
    }
    window.setTimeout(() => setImportFeedback(null), 3500);
  };

  const safeRenderLinks = entry.tabLinks
    .map((u, idx) => ({ url: sanitizeHttpUrl(u), idx }))
    .filter((item): item is { url: string; idx: number } => Boolean(item.url));

  return (
    <div
      className="flex flex-1 flex-col rounded-xl border p-4"
      style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">练琴日报</h2>
          <span
            className="mono-num rounded border px-2 py-0.5 text-xs text-[var(--text-secondary)]"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            {selectedDate}
          </span>
          {selectedDate !== todayKey && (
            <button
              type="button"
              onClick={() => onSelectDate(todayKey)}
              className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
            >
              回到今天
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className="flex rounded-md border p-0.5 text-xs"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setJournalMode('edit')}
              className="rounded px-2 py-0.5 cursor-pointer"
              style={{
                backgroundColor: journalMode === 'edit' ? 'var(--bg-elevated)' : 'transparent',
                color: journalMode === 'edit' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              编辑
            </button>
            <button
              type="button"
              onClick={() => setJournalMode('preview')}
              className="rounded px-2 py-0.5 cursor-pointer"
              style={{
                backgroundColor: journalMode === 'preview' ? 'var(--bg-elevated)' : 'transparent',
                color: journalMode === 'preview' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              预览
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportDayMarkdown}
            title="导出当天 Markdown 日报"
            className="btn-tactile flex h-7 items-center gap-1 rounded border px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>MD</span>
          </button>
        </div>
      </div>

      {entry.completions.length > 0 && (
        <div
          className="mb-3 flex flex-wrap gap-1.5 rounded-lg border p-2.5 text-xs"
          style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
        >
          {entry.completions.map((c, idx) => (
            <span
              key={`${c.drillId}-${idx}`}
              className="mono-num flex items-center gap-1.5 rounded border px-2 py-0.5 text-[var(--text-secondary)]"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <span>
                {c.title} · {c.bpm} BPM · {c.minutes}m
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateEntry((curr) => ({
                    ...curr,
                    totalMinutes: Math.max(0, curr.totalMinutes - c.minutes),
                    completions: curr.completions.filter((_, i) => i !== idx),
                  }))
                }
                title="撤销这条打卡记录"
                aria-label={`撤销 ${c.title} 打卡`}
                className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {journalMode === 'edit' ? (
        <textarea
          rows={7}
          value={entry.markdown}
          onChange={(e) => onUpdateEntry((curr) => ({ ...curr, markdown: e.target.value }))}
          placeholder={`记两句 ${selectedDate} 的练琴感受吧，哪怕只有几分钟，坚持本身就很棒...`}
          className="min-h-40 w-full flex-1 resize-y rounded-lg border bg-[var(--bg-inset)] p-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          style={{ borderColor: 'var(--border-subtle)' }}
        />
      ) : (
        <div
          className="studio-prose min-h-40 flex-1 overflow-y-auto rounded-lg border bg-[var(--bg-inset)] p-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {entry.markdown.trim() ? (
            <ReactMarkdown>{entry.markdown}</ReactMarkdown>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">这一天还没有写文字复盘。</p>
          )}
        </div>
      )}

      {/* Tab Links (strictly http/https sanitized) */}
      <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <form onSubmit={handleAddTabLink} className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={newTabUrl}
              onChange={(e) => {
                setNewTabUrl(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder="贴一个今天在练的谱子/视频链接（https://... 回车保存）"
              className="w-full rounded-md border bg-[var(--bg-inset)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              style={{ borderColor: urlError ? 'var(--danger-border)' : 'var(--border-subtle)' }}
            />
          </div>
          <button
            type="submit"
            className="btn-tactile rounded-md border px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            添加
          </button>
        </form>
        {urlError && <p className="mt-1 text-xs text-[var(--danger)]">{urlError}</p>}

        {safeRenderLinks.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {safeRenderLinks.map(({ url, idx }) => (
              <div
                key={`${url}-${idx}`}
                className="flex max-w-full items-center gap-1 rounded border px-2 py-0.5 text-xs"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 hover:underline"
                >
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  <span className="max-w-48 truncate">{url}</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleRemoveTabLink(idx)}
                  aria-label="删除链接"
                  className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Data Backup Bar */}
      <div
        className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-[var(--text-muted)]"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <span>数据仅保存在本机浏览器，支持随时备份。</span>
        <div className="flex items-center gap-2">
          {importFeedback && (
            <span style={{ color: importFeedback.ok ? 'var(--ok)' : 'var(--danger)' }}>
              {importFeedback.text}
            </span>
          )}
          <button
            type="button"
            onClick={handleExportBackup}
            className="btn-tactile flex items-center gap-1 rounded border px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <Download className="h-3 w-3" />
            <span>导出备份</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile flex items-center gap-1 rounded border px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <Upload className="h-3 w-3" />
            <span>导入备份</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportBackup(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
