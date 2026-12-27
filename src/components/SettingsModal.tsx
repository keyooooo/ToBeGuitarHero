import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Eye, EyeOff, RefreshCw, X } from 'lucide-react';
import { fetchAvailableModels, type AiProxyStatus } from '../lib/aiClient';
import { AI_PROVIDER_PRESETS } from '../lib/defaults';
import type { AiSettings, ReasoningEffort } from '../types';

const REASONING_OPTIONS: Array<{ value: ReasoningEffort; label: string; hint: string }> = [
  { value: 'default', label: '模型默认', hint: '不传该参数，兼容全部模型' },
  { value: 'low', label: '快速 (low)', hint: '大幅提速省余额，推荐日常练琴问答' },
  { value: 'high', label: '深度 (high)', hint: '更细致推理，适合复杂乐理拆解' },
  { value: 'max', label: '极限 (max)', hint: '最高思考强度，等待时间较长' },
];

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AiSettings;
  proxyStatus: AiProxyStatus;
  onSave: (next: AiSettings) => void;
}

interface ModelComboInputProps {
  label: string;
  value: string;
  models: string[];
  onChange: (next: string) => void;
}

function ModelComboInput({ label, value, models, onChange }: ModelComboInputProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setFilterActive(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDropdownOpen(false);
        setFilterActive(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, [dropdownOpen]);

  const query = value.trim().toLowerCase();
  const visibleModels =
    filterActive && query
      ? models.filter((m) => m.toLowerCase().includes(query))
      : models;

  return (
    <div className="relative space-y-1" ref={wrapRef}>
      <span className="block font-medium text-[var(--text-secondary)]">{label}</span>
      <div className="relative flex items-center">
        <input
          type="text"
          value={value}
          onFocus={() => {
            if (models.length > 0) {
              setFilterActive(false);
              setDropdownOpen(true);
            }
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (models.length > 0) {
              setFilterActive(true);
              setDropdownOpen(true);
            }
          }}
          className="mono-num w-full rounded-md border bg-[var(--bg-inset)] py-2 pl-2.5 pr-8 text-xs text-[var(--text-primary)]"
          style={{ borderColor: dropdownOpen ? 'var(--accent)' : 'var(--border-subtle)' }}
        />
        <button
          type="button"
          onClick={() => {
            if (models.length === 0) return;
            setFilterActive(false);
            setDropdownOpen((prev) => !prev);
          }}
          disabled={models.length === 0}
          title={models.length > 0 ? `从已拉取的 ${models.length} 个模型中选择` : '先点击下方「拉取当前账号可用模型」'}
          aria-label={`展开${label}列表`}
          className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronDown
            className="h-3.5 w-3.5"
            style={{
              transform: dropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 160ms var(--ease-out)',
            }}
          />
        </button>
      </div>

      {dropdownOpen && models.length > 0 && (
        <div
          role="listbox"
          aria-label={`${label}候选项`}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-52 overflow-y-auto rounded-lg border py-1"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          {visibleModels.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-[var(--text-muted)]">
              没有匹配「{value}」的模型（可直接自定义输入，或
              <button
                type="button"
                onClick={() => setFilterActive(false)}
                className="ml-1 text-[var(--accent)] hover:underline cursor-pointer"
              >
                显示全部 {models.length} 个
              </button>
              ）
            </div>
          ) : (
            visibleModels.map((modelId) => {
              const selected = modelId === value;
              return (
                <button
                  key={modelId}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(modelId);
                    setDropdownOpen(false);
                    setFilterActive(false);
                  }}
                  className="mono-num flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    color: selected ? 'var(--accent)' : 'var(--text-primary)',
                    backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <span className="truncate">{modelId}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function getCachedModels(baseUrl: string): string[] {
  try {
    const raw = sessionStorage.getItem(`tbgh:models:${baseUrl.trim()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function setCachedModels(baseUrl: string, list: string[]) {
  try {
    sessionStorage.setItem(`tbgh:models:${baseUrl.trim()}`, JSON.stringify(list));
  } catch {
    // ignore sessionStorage quota/privacy errors
  }
}

export function SettingsModal({ open, onClose, settings, proxyStatus, onSave }: SettingsModalProps) {
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>(() => getCachedModels(settings.baseUrl));
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelHint, setModelHint] = useState<string | null>(null);

  // Sync fresh saved settings and reset sensitive UI state whenever opened
  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setShowKey(false);
    const cached = getCachedModels(settings.baseUrl);
    setModels(cached);
    setModelHint(cached.length > 0 ? `已缓存 ${cached.length} 个可用模型，点击上方模型框可选择` : null);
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
      setCachedModels(draft.baseUrl, list);
      setModelHint(`已拉取 ${list.length} 个可用模型，点击上方模型框下拉箭头即可选择`);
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
                  onClick={() => {
                    setDraft((d) => ({
                      ...d,
                      baseUrl: p.baseUrl,
                      model: p.model,
                      visionModel: p.visionModel,
                      useProxy: p.useProxy,
                    }));
                    const cached = getCachedModels(p.baseUrl);
                    setModels(cached);
                    setModelHint(null);
                  }}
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
            <ModelComboInput
              label="对话模型（文本提问）"
              value={draft.model}
              models={models}
              onChange={(model) => setDraft({ ...draft, model })}
            />
            <ModelComboInput
              label="视觉模型（PDF 框选谱面截图）"
              value={draft.visionModel}
              models={models}
              onChange={(visionModel) => setDraft({ ...draft, visionModel })}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--text-secondary)]">思考强度 (reasoning_effort)</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {REASONING_OPTIONS.find((o) => o.value === draft.reasoningEffort)?.hint}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {REASONING_OPTIONS.map((opt) => {
                const active = draft.reasoningEffort === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, reasoningEffort: opt.value })}
                    className="btn-tactile rounded-md border py-1.5 text-center font-medium cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      borderColor: active ? 'var(--accent-border)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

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
