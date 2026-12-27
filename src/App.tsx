import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CalendarCheck2, Grid3x3, PanelLeftClose, PanelLeftOpen, Radio } from 'lucide-react';
import { AiTutorDrawer } from './components/AiTutorDrawer';
import { FretboardView } from './components/FretboardView';
import { PdfLibraryView } from './components/PdfLibraryView';
import { PracticeDashboard } from './components/PracticeDashboard';
import { SettingsModal } from './components/SettingsModal';
import { TransportBar } from './components/TransportBar';
import { TunerView } from './components/TunerView';
import { fetchAiProxyStatus, type AiProxyStatus } from './lib/aiClient';
import { audioEngine, type BeatTickEvent } from './lib/audioEngine';
import {
  formatDateKey,
  loadAiSettings,
  loadDrills,
  loadJournals,
  loadMetronome,
  loadTheme,
  saveAiSettings,
  saveDrills,
  saveJournals,
  saveMetronome,
  saveTheme,
} from './lib/storage';
import type {
  AiAttachment,
  AiSettings,
  DailyJournalEntry,
  MetronomeConfig,
  NavSection,
  PracticeDrill,
  ThemeMode,
} from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof CalendarCheck2 }> = [
  { id: 'practice', label: '今日练琴', icon: CalendarCheck2 },
  { id: 'books', label: '教材书架', icon: BookOpen },
  { id: 'fretboard', label: '指板乐理', icon: Grid3x3 },
  { id: 'tuner', label: '调音工具', icon: Radio },
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeNav, setActiveNav] = useState<NavSection>('practice');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Metronome state
  const [metronome, setMetronome] = useState<MetronomeConfig>(() => loadMetronome());
  const [isPlaying, setIsPlaying] = useState(false);
  const [lastBeat, setLastBeat] = useState<BeatTickEvent | null>(null);

  // Practice & Journals
  const [drills, setDrills] = useState<PracticeDrill[]>(() => loadDrills());
  const [journals, setJournals] = useState<Record<string, DailyJournalEntry>>(() => loadJournals());
  const [activeTimer, setActiveTimer] = useState<{
    drillId: string;
    drillTitle: string;
    remainingSeconds: number;
    running: boolean;
  } | null>(null);

  // AI Tutor & Settings
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [proxyStatus, setProxyStatus] = useState<AiProxyStatus>({
    hasEnvKey: false,
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k2-turbo-preview',
  });
  const [aiOpen, setAiOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{
    text: string;
    attachments: AiAttachment[];
  } | null>(null);

  // Apply theme to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  // Persist domain state
  useEffect(() => {
    saveMetronome(metronome);
    audioEngine.updateConfig(metronome);
  }, [metronome]);

  useEffect(() => {
    saveDrills(drills);
  }, [drills]);

  useEffect(() => {
    saveJournals(journals);
  }, [journals]);

  useEffect(() => {
    saveAiSettings(aiSettings);
  }, [aiSettings]);

  // Check local Vite proxy status once
  useEffect(() => {
    void fetchAiProxyStatus().then((status) => {
      setProxyStatus(status);
    });
  }, []);

  // Wire audio engine callbacks
  useEffect(() => {
    audioEngine.setCallbacks(
      (evt) => setLastBeat(evt),
      (newBpm) => setMetronome((prev) => ({ ...prev, bpm: newBpm })),
    );
    return () => {
      audioEngine.stopMetronome();
    };
  }, []);

  const toggleMetronome = useCallback(() => {
    if (audioEngine.getIsPlaying()) {
      audioEngine.stopMetronome();
      setIsPlaying(false);
    } else {
      audioEngine.startMetronome(metronome);
      setIsPlaying(true);
    }
  }, [metronome]);

  // Global keyboard shortcuts (Space = metronome play/stop, ArrowUp/Down = +/-2 BPM)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        toggleMetronome();
      } else if (e.key === 'ArrowUp' && !e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setMetronome((prev) => ({ ...prev, bpm: Math.min(240, prev.bpm + 2) }));
      } else if (e.key === 'ArrowDown' && !e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setMetronome((prev) => ({ ...prev, bpm: Math.max(40, prev.bpm - 2) }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleMetronome]);

  // Practice countdown tick
  useEffect(() => {
    if (!activeTimer || !activeTimer.running) return;
    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          audioEngine.playGuitarTone(659.25, 0.7);
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer?.running]);

  const handleStartDrill = (drill: PracticeDrill) => {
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

  const handleAppendToTodayJournal = useCallback((snippet: string) => {
    const todayKey = formatDateKey();
    setJournals((prev) => {
      const existing: DailyJournalEntry = prev[todayKey] ?? {
        date: todayKey,
        totalMinutes: 0,
        completions: [],
        markdown: '',
        tabLinks: [],
        updatedAt: new Date().toISOString(),
      };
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

  const handleAskWeeklySummary = useCallback((summaryMarkdown: string) => {
    handleAskAi('请根据我最近 7 天的练琴打卡和笔记，帮我点评目前进展，并微调明天的 20 分钟练琴重点：', [
      {
        id: `weekly-${Date.now()}`,
        type: 'text',
        label: '近 7 天练琴记录汇总',
        content: summaryMarkdown,
      },
    ]);
  }, [handleAskAi]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Persistent Top Studio Transport Bar */}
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
        onToggleTimerPause={() =>
          setActiveTimer((prev) => (prev ? { ...prev, running: !prev.running } : null))
        }
      />

      <div className="relative flex min-h-0 flex-1">
        {/* Left Navigation Sidebar */}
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
                  <kbd className="mono-num text-[var(--text-secondary)]">↑ / ↓</kbd> 调 BPM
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

        {/* Main Workspace Surface */}
        <main className="min-w-0 flex-1 overflow-y-auto">
          {activeNav === 'practice' && (
            <PracticeDashboard
              drills={drills}
              onChangeDrills={setDrills}
              journals={journals}
              onChangeJournals={setJournals}
              currentMetronomeBpm={metronome.bpm}
              activeDrillId={activeTimer?.drillId ?? null}
              onStartDrill={handleStartDrill}
              onAskTutorWithWeeklySummary={handleAskWeeklySummary}
            />
          )}

          {activeNav === 'books' && (
            <PdfLibraryView
              onAskAi={handleAskAi}
              onAppendToJournal={handleAppendToTodayJournal}
            />
          )}

          {activeNav === 'fretboard' && <FretboardView onAskAi={handleAskAi} />}

          {activeNav === 'tuner' && <TunerView />}
        </main>

        {/* Right Slide-out AI Guitar Tutor Drawer */}
        <AiTutorDrawer
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          settings={aiSettings}
          proxyStatus={proxyStatus}
          onOpenSettings={() => setSettingsOpen(true)}
          pendingPrompt={pendingAiPrompt}
          onConsumePending={() => setPendingAiPrompt(null)}
          onSaveAnswerToJournal={handleAppendToTodayJournal}
        />
      </div>

      {/* Settings Dialog */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={aiSettings}
        proxyStatus={proxyStatus}
        onSave={setAiSettings}
      />
    </div>
  );
}
