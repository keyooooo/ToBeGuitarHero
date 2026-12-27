import { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, RefreshCw, X } from 'lucide-react';
import { fetchAvailableModels, type AiProxyStatus } from '../lib/aiClient';
import { AI_PROVIDER_PRESETS } from '../lib/defaults';
import type { AiSettings } from '../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AiSettings;
  proxyStatus: AiProxyStatus;
  onSave: (next: AiSettings) => void;
}

export function SettingsModal({ open, onClose, settings, proxyStatus, onSave }: SettingsModalProps) {
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelHint, setModelHint] = useState<string | null>(null);

  // Sync fresh saved settings and reset sensitive UI state whenever opened
  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setShowKey(false);
    setModelHint(null);
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setModelHint(null);
    try {
      const list = await fetchAvailableModels(draft);
      setModels(list);
      setModelHint(`已拉取 ${list.length} 个可用模型`);
    } catch (err) {
      setModelHint(err instanceof Error ? err.message : '拉取模型列表失败');
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kimi API 与私教设置"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl rounded-xl border p-5"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-popover)',
        }}
      >
        <div
          className="mb-4 flex items-center justify-between border-b pb-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h2 className="text-base font-semibold text-[var(--text-primary)]">AI 私教与 Kimi API 设置</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="btn-tactile rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!proxyStatus.proxyAvailable && draft.useProxy && (
          <div
            className="mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--text-primary)',
            }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
            <div className="space-y-1">
              <p className="font-medium">当前环境未检测到本地 Vite 代理（/api/ai）</p>
              <p className="text-[var(--text-secondary)]">
                若你在纯静态托管站点打开，建议在本地运行 <code>npm run dev</code> 以使用 Kimi 本地代理，或关闭下方代理改用支持浏览器 CORS 的网关地址。
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <div className="mb-1.5 font-medium text-[var(--text-secondary)]">快速预设</div>
            <div className="flex flex-wrap gap-1.5">
              {AI_PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      baseUrl: p.baseUrl,
                      model: p.model,
                      visionModel: p.visionModel,
                      useProxy: p.useProxy,
                    }))
                  }
                  className="btn-tactile rounded-md border px-2.5 py-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">API Base URL（OpenAI 兼容）</span>
            <input
              type="url"
              required
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              className="mono-num w-full rounded-md border bg-[var(--bg-inset)] px-3 py-2 text-xs text-[var(--text-primary)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--text-secondary)]">API Key</span>
              {proxyStatus.hasEnvKey && (
                <span className="text-[11px] text-[var(--ok)]">
                  已检测到 .env.local 密钥（仅匹配默认 Kimi 域名时自动生效）
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={
                  proxyStatus.hasEnvKey
                    ? '留空将使用 .env.local 默认 Kimi 密钥'
                    : '填入你的 sk-... 密钥（仅存在本机浏览器）'
                }
                className="mono-num w-full rounded-md border bg-[var(--bg-inset)] py-2 pl-3 pr-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                className="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)]">对话模型（文本提问）</span>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                list="available-ai-models"
                className="mono-num w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)]">视觉模型（PDF 框选谱面截图）</span>
              <input
                type="text"
                value={draft.visionModel}
                onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })}
                list="available-ai-models"
                className="mono-num w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
          </div>
          <datalist id="available-ai-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleFetchModels()}
              disabled={fetchingModels}
              className="btn-tactile flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${fetchingModels ? 'animate-spin' : ''}`} />
              <span>拉取当前账号可用模型</span>
            </button>
            {modelHint && <span className="text-[var(--text-secondary)]">{modelHint}</span>}
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.useProxy}
              onChange={(e) => setDraft({ ...draft, useProxy: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span className="text-[var(--text-secondary)]">
              通过本地 Vite 代理转发（<code>/api/ai</code>，解决 Kimi 浏览器跨域限制）
            </span>
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)]">学员背景档案（每次自动告知 AI 私教）</span>
            <textarea
              rows={3}
              value={draft.playerProfile}
              onChange={(e) => setDraft({ ...draft, playerProfile: e.target.value })}
              className="w-full resize-none rounded-md border bg-[var(--bg-inset)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile rounded-md px-3 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-tactile rounded-md px-4 py-1.5 font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
            >
              保存设置
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
