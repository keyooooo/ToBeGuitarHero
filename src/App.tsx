import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck2,
  Grid3x3,
  Music2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { AiTutorDrawer } from './components/AiTutorDrawer';
import { FretboardView } from './components/FretboardView';
import { PdfLibraryView } from './components/PdfLibraryView';
import { PracticeDashboard } from './components/PracticeDashboard';
import { RiffLibraryView } from './components/RiffLibraryView';
import { SettingsModal } from './components/SettingsModal';
import { TransportBar } from './components/TransportBar';
import type { SuggestedDrill, SuggestedRiff } from './lib/aiActions';
import { fetchAiProxyStatus, type AiProxyStatus } from './lib/aiClient';
import { audioEngine, type BeatTickEvent } from './lib/audioEngine';
import {
  clampBpm,
  createEmptyJournal,
  DEFAULT_KIMI_BASE_URL,
  DEFAULT_KIMI_MODEL,
} from './lib/defaults';
import {
  exportFullBackupJson,
  formatDateKey,
  loadAiSettings,
  loadDrills,
  loadJournals,
  loadJourneyStartDate,
  loadMetronome,
  loadRiffs,
  loadTheme,
  saveAiSettings,
  saveDrills,
  saveJournals,
  saveJourneyStartDate,
  saveMetronome,
  saveRiffs,
  saveTheme,
  subscribeStorageErrors,
  type ParsedBackupPayload,
} from './lib/storage';
import type {
  AiAttachment,
  AiSettings,
  DailyJournalEntry,
  GuitarRiff,
  MetronomeConfig,
  NavSection,
  PracticeDrill,
  ThemeMode,
} from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof CalendarCheck2 }> = [
  { id: 'practice', label: '今日练琴', icon: CalendarCheck2 },
  { id: 'riffs', label: '段子谱库', icon: Music2 },
  { id: 'books', label: '教材书架', icon: BookOpen },
  { id: 'fretboard', label: '指板乐理', icon: Grid3x3 },
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeNav, setActiveNav] = useState<NavSection>('practice');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  // Metronome state
  const [metronome, setMetronome] = useState<MetronomeConfig>(() => loadMetronome());
  const [isPlaying, setIsPlaying] = useState(false);
  const [lastBeat, setLastBeat] = useState<BeatTickEvent | null>(null);

  // Practice, Riffs & Journals
  const [drills, setDrills] = useState<PracticeDrill[]>(() => loadDrills());
  const [riffs, setRiffs] = useState<GuitarRiff[]>(() => loadRiffs());
  const [journals, setJournals] = useState<Record<string, DailyJournalEntry>>(() => loadJournals());
  const [journeyStartDate, setJourneyStartDate] = useState<string>(() => loadJourneyStartDate());
  const [activeTimer, setActiveTimer] = useState<{
    drillId: string;
    drillTitle: string;
    remainingSeconds: number;
    running: boolean;
  } | null>(null);
  const [timerChimeCount, setTimerChimeCount] = useState(0);

  // AI Tutor & Settings
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [proxyStatus, setProxyStatus] = useState<AiProxyStatus>({
    proxyAvailable: true,
    hasEnvKey: false,
    defaultBaseUrl: DEFAULT_KIMI_BASE_URL,
    defaultModel: DEFAULT_KIMI_MODEL,
  });
  const [aiOpen, setAiOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{
    text: string;
    attachments: AiAttachment[];
  } | null>(null);

  useEffect(() => subscribeStorageErrors((msg) => setStorageWarning(msg)), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveMetronome(metronome);
    audioEngine.updateConfig(metronome);
  }, [metronome]);

  useEffect(() => {
    saveDrills(drills);
  }, [drills]);

  useEffect(() => {
    saveRiffs(riffs);
  }, [riffs]);

  useEffect(() => {
    saveJournals(journals);
  }, [journals]);

  useEffect(() => {
    saveJourneyStartDate(journeyStartDate);
  }, [journeyStartDate]);

  useEffect(() => {
    saveAiSettings(aiSettings);
  }, [aiSettings]);

  useEffect(() => {
    void fetchAiProxyStatus().then((status) => {
      setProxyStatus(status);
    });
  }, []);

  useEffect(() => {
    audioEngine.setCallbacks(
      (evt) => setLastBeat(evt),
      (newBpm) => setMetronome((prev) => ({ ...prev, bpm: newBpm })),
    );
    return () => {
      audioEngine.stopMetronome();
    };
  }, []);

  useEffect(() => {
    if (timerChimeCount > 0) {
      audioEngine.playGuitarTone(659.25, 0.7);
    }
  }, [timerChimeCount]);

  const toggleMetronome = useCallback(() => {
    if (audioEngine.getIsPlaying()) {
      audioEngine.stopMetronome();
      setIsPlaying(false);
      setActiveTimer((prev) => (prev && prev.running ? { ...prev, running: false } : prev));
    } else {
      audioEngine.startMetronome(metronome);
      setIsPlaying(true);
    }
  }, [metronome]);

  // Global keyboard shortcuts with focus, modal, and scrolling-surface isolation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      const isInteractiveElement =
        tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY' || target?.getAttribute('role') === 'button';

      if (e.code === 'Space' && !isInteractiveElement) {
        e.preventDefault();
        toggleMetronome();
        return;
      }

      const allowPlainArrows = activeNav !== 'books' && !aiOpen;
      const arrowMatches =
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !e.metaKey &&
        !e.ctrlKey &&
        (e.altKey || allowPlainArrows);

      if (arrowMatches) {
        e.preventDefault();
        const delta = e.key === 'ArrowUp' ? 2 : -2;
        setMetronome((prev) => ({ ...prev, bpm: clampBpm(prev.bpm + delta) }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleMetronome, settingsOpen, activeNav, aiOpen]);

  // Practice countdown tick
  useEffect(() => {
    if (!activeTimer || !activeTimer.running) return;
    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          setTimerChimeCount((c) => c + 1);
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer?.running]);

  /** Toggle active drill: start -> pause (stops timer & metronome) -> resume */
  const handleToggleDrill = (drill: PracticeDrill) => {
    if (activeTimer?.drillId === drill.id) {
      if (activeTimer.running) {
        setActiveTimer({ ...activeTimer, running: false });
        if (audioEngine.getIsPlaying()) {
          audioEngine.stopMetronome();
          setIsPlaying(false);
        }
      } else {
        const nextRemaining =
          activeTimer.remainingSeconds > 0 ? activeTimer.remainingSeconds : drill.targetMinutes * 60;
        const nextConfig: MetronomeConfig = { ...metronome, bpm: drill.currentBpm };
        setMetronome(nextConfig);
        setActiveTimer({ ...activeTimer, remainingSeconds: nextRemaining, running: true });
        if (!audioEngine.getIsPlaying()) {
          audioEngine.startMetronome(nextConfig);
          setIsPlaying(true);
        }
      }
      return;
    }

    const nextConfig: MetronomeConfig = { ...metronome, bpm: drill.currentBpm };
    setMetronome(nextConfig);
    setActiveTimer({
      drillId: drill.id,
      drillTitle: drill.title,
      remainingSeconds: drill.targetMinutes * 60,
      running: true,
    });
    if (!audioEngine.getIsPlaying()) {
      audioEngine.startMetronome(nextConfig);
      setIsPlaying(true);
    }
  };

  const handleToggleTimerPause = () => {
    setActiveTimer((prev) => {
      if (!prev) return null;
      if (prev.remainingSeconds === 0) return null;
      const nextRunning = !prev.running;
      if (!nextRunning && audioEngine.getIsPlaying()) {
        audioEngine.stopMetronome();
        setIsPlaying(false);
      } else if (nextRunning && !audioEngine.getIsPlaying()) {
        audioEngine.startMetronome(metronome);
        setIsPlaying(true);
      }
      return { ...prev, running: nextRunning };
    });
  };

  const handleLoadBpmToMetronome = (bpm: number) => {
    const nextConfig: MetronomeConfig = { ...metronome, bpm: clampBpm(bpm) };
    setMetronome(nextConfig);
    if (!audioEngine.getIsPlaying()) {
      audioEngine.startMetronome(nextConfig);
      setIsPlaying(true);
    }
  };

  const handleDeleteDrillSideEffect = (drillId: string) => {
    setActiveTimer((prev) => (prev?.drillId === drillId ? null : prev));
  };

  const handleAddSuggestedDrill = useCallback((suggested: SuggestedDrill) => {
    setDrills((prev) => [
      ...prev,
      {
        ...suggested,
        id: `drill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      },
    ]);
  }, []);

  const handleAddSuggestedRiff = useCallback((suggested: SuggestedRiff) => {
    const now = new Date().toISOString();
    setRiffs((prev) => [
      {
        ...suggested,
        id: `riff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        updatedAt: now,
      },
      ...prev,
    ]);
  }, []);

  const handleRestoreBackup = (payload: ParsedBackupPayload) => {
    if (payload.drills) setDrills(payload.drills);
    if (payload.riffs) setRiffs(payload.riffs);
    if (payload.journals) setJournals(payload.journals);
    if (payload.journeyStartDate) setJourneyStartDate(payload.journeyStartDate);
    if (payload.metronome) setMetronome(payload.metronome);
  };

  const handleAppendToTodayJournal = useCallback((snippet: string) => {
    const todayKey = formatDateKey();
    setJournals((prev) => {
      const existing = prev[todayKey] ?? createEmptyJournal(todayKey);
      const merged = existing.markdown.trim()
        ? `${existing.markdown.trim()}\n\n${snippet}`
        : snippet;
      return {
        ...prev,
        [todayKey]: {
          ...existing,
          markdown: merged,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const handleAskAi = useCallback((question: string, attachments: AiAttachment[]) => {
    setPendingAiPrompt({ text: question, attachments });
    setAiOpen(true);
  }, []);

  const handleAskWeeklySummary = useCallback(
    (summaryMarkdown: string) => {
      handleAskAi('请根据我最近 7 天的练琴打卡和笔记，帮我点评目前进展，并微调明天的 20 分钟练琴重点：', [
        {
          id: `weekly-${Date.now()}`,
          type: 'text',
          label: '近 7 天练琴记录汇总',
          content: summaryMarkdown,
        },
      ]);
    },
    [handleAskAi],
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TransportBar
        config={metronome}
        onChangeConfig={setMetronome}
        isPlaying={isPlaying}
        onTogglePlay={toggleMetronome}
        lastBeat={lastBeat}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
        activeTimer={activeTimer}
        onToggleTimerPause={handleToggleTimerPause}
        onDismissTimer={() => setActiveTimer(null)}
      />

      {storageWarning && (
        <div
          className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--danger)',
          }}
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{storageWarning}</span>
          </span>
          <button
            type="button"
            onClick={() => setStorageWarning(null)}
            aria-label="关闭存储警告"
            className="cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        <nav
          aria-label="主功能导航"
          className="flex shrink-0 flex-col justify-between border-r py-3"
          style={{
            width: sidebarCollapsed ? '58px' : '176px',
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
            transition: 'width 200ms var(--ease-out)',
          }}
        >
          <div className="space-y-1 px-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className="btn-tactile flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                    borderColor: active ? 'var(--border-strong)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon
                    className="h-4 w-4 shrink-0"
                    style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                    strokeWidth={1.85}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 px-2">
            {!sidebarCollapsed && (
              <div
                className="rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed text-[var(--text-muted)]"
                style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <kbd className="mono-num text-[var(--text-secondary)]">Space</kbd> 启停节拍
                </div>
                <div>
                  <kbd className="mono-num text-[var(--text-secondary)]">Alt+↑/↓</kbd> 调 BPM
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={sidebarCollapsed ? '展开侧栏' : '折叠侧栏（看 PDF 视野更大）'}
              aria-label={sidebarCollapsed ? '展开侧栏' : '折叠侧栏'}
              className="btn-tactile flex w-full items-center justify-center gap-2 rounded-lg border py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              {!sidebarCollapsed && <span>收起侧栏</span>}
            </button>
          </div>
        </nav>

        <main className="min-w-0 flex-1 overflow-y-auto">
          {activeNav === 'practice' && (
            <PracticeDashboard
              drills={drills}
              onChangeDrills={setDrills}
              journals={journals}
              onChangeJournals={setJournals}
              journeyStartDate={journeyStartDate}
              currentMetronomeBpm={metronome.bpm}
              activeDrillId={activeTimer?.drillId ?? null}
              activeTimerRunning={Boolean(activeTimer?.running)}
              onToggleDrill={handleToggleDrill}
              onDeleteDrillSideEffect={handleDeleteDrillSideEffect}
              onExportBackupJson={() =>
                exportFullBackupJson({ drills, riffs, journals, journeyStartDate, metronome })
              }
              onRestoreBackup={handleRestoreBackup}
              onAskTutorWithWeeklySummary={handleAskWeeklySummary}
            />
          )}

          {activeNav === 'riffs' && (
            <RiffLibraryView
              riffs={riffs}
              onChangeRiffs={setRiffs}
              theme={theme}
              onLoadBpmToMetronome={handleLoadBpmToMetronome}
              onAddRiffAsDrill={handleAddSuggestedDrill}
              onAskAi={handleAskAi}
            />
          )}

          {activeNav === 'books' && (
            <PdfLibraryView
              modalOpen={settingsOpen}
              onAskAi={handleAskAi}
              onAppendToJournal={handleAppendToTodayJournal}
            />
          )}

          {activeNav === 'fretboard' && <FretboardView onAskAi={handleAskAi} />}
        </main>

        <AiTutorDrawer
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          settings={aiSettings}
          proxyStatus={proxyStatus}
          onOpenSettings={() => setSettingsOpen(true)}
          pendingPrompt={pendingAiPrompt}
          onConsumePending={() => setPendingAiPrompt(null)}
          onSaveAnswerToJournal={handleAppendToTodayJournal}
          onAcceptSuggestedDrill={handleAddSuggestedDrill}
          onAcceptSuggestedRiff={handleAddSuggestedRiff}
        />
      </div>

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={aiSettings}
          proxyStatus={proxyStatus}
          onSave={setAiSettings}
        />
      )}
    </div>
  );
}
