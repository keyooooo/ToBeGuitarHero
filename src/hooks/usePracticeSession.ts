import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine, type BeatTickEvent } from '../lib/audioEngine';
import { clampBpm } from '../lib/defaults';
import { loadMetronome, saveMetronome } from '../lib/storage';
import type { MetronomeConfig, PracticeDrill } from '../types';

export interface ActiveDrillTimer {
  drillId: string;
  drillTitle: string;
  targetSeconds: number;
  remainingSeconds: number;
  running: boolean;
}

/**
 * Coordinates the metronome audio engine and the active practice drill countdown cleanly.
 * All audioEngine side effects happen outside React state updaters for StrictMode safety.
 */
export function usePracticeSession() {
  const [metronome, setMetronome] = useState<MetronomeConfig>(() => loadMetronome());
  const [isPlaying, setIsPlaying] = useState(false);
  const [lastBeat, setLastBeat] = useState<BeatTickEvent | null>(null);
  const [activeTimer, setActiveTimer] = useState<ActiveDrillTimer | null>(null);

  const metronomeRef = useRef(metronome);
  const activeTimerRef = useRef(activeTimer);

  useEffect(() => {
    metronomeRef.current = metronome;
    saveMetronome(metronome);
    audioEngine.updateConfig(metronome);
  }, [metronome]);

  useEffect(() => {
    activeTimerRef.current = activeTimer;
  }, [activeTimer]);

  useEffect(() => {
    audioEngine.setCallbacks(
      (evt) => setLastBeat(evt),
      (newBpm) => setMetronome((prev) => ({ ...prev, bpm: newBpm })),
    );
    return () => {
      audioEngine.stopMetronome();
    };
  }, []);

  // Countdown tick — triggers completion chime via effect outside updater
  const prevRemainingRef = useRef<number | null>(null);
  useEffect(() => {
    const prev = prevRemainingRef.current;
    prevRemainingRef.current = activeTimer?.remainingSeconds ?? null;
    if (prev !== null && prev > 0 && activeTimer?.remainingSeconds === 0) {
      audioEngine.playGuitarTone(659.25, 0.7);
    }
  }, [activeTimer?.remainingSeconds]);

  useEffect(() => {
    if (!activeTimer || !activeTimer.running) return;
    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer?.running]);

  const stopAudio = useCallback(() => {
    if (audioEngine.getIsPlaying()) {
      audioEngine.stopMetronome();
    }
    setIsPlaying(false);
  }, []);

  const startAudio = useCallback((cfg: MetronomeConfig) => {
    if (!audioEngine.getIsPlaying()) {
      audioEngine.startMetronome(cfg);
    }
    setIsPlaying(true);
  }, []);

  /** Symmetric Play/Stop (Space or Transport button): stays in sync with active drill timer */
  const toggleMetronome = useCallback(() => {
    const timer = activeTimerRef.current;
    if (audioEngine.getIsPlaying()) {
      stopAudio();
      if (timer && timer.running) {
        setActiveTimer({ ...timer, running: false });
      }
    } else {
      startAudio(metronomeRef.current);
      if (timer && !timer.running && timer.remainingSeconds > 0) {
        setActiveTimer({ ...timer, running: true });
      }
    }
  }, [startAudio, stopAudio]);

  /** Drill card button: Load -> Pause -> Resume (preserving any live BPM edits on resume) */
  const toggleDrill = useCallback(
    (drill: PracticeDrill) => {
      const current = activeTimerRef.current;
      if (current?.drillId === drill.id) {
        if (current.running) {
          setActiveTimer({ ...current, running: false });
          stopAudio();
        } else {
          const nextRemaining =
            current.remainingSeconds > 0 ? current.remainingSeconds : current.targetSeconds;
          setActiveTimer({ ...current, remainingSeconds: nextRemaining, running: true });
          startAudio(metronomeRef.current);
        }
        return;
      }

      const nextConfig: MetronomeConfig = { ...metronomeRef.current, bpm: clampBpm(drill.currentBpm) };
      metronomeRef.current = nextConfig;
      setMetronome(nextConfig);
      setActiveTimer({
        drillId: drill.id,
        drillTitle: drill.title,
        targetSeconds: drill.targetMinutes * 60,
        remainingSeconds: drill.targetMinutes * 60,
        running: true,
      });
      startAudio(nextConfig);
    },
    [startAudio, stopAudio],
  );

  /** Top timer pill click: Pause / Resume, or restart if timer finished (00:00) */
  const toggleTimerPause = useCallback(() => {
    const current = activeTimerRef.current;
    if (!current) return;
    if (current.running) {
      setActiveTimer({ ...current, running: false });
      stopAudio();
    } else {
      const nextRemaining =
        current.remainingSeconds > 0 ? current.remainingSeconds : current.targetSeconds;
      setActiveTimer({ ...current, remainingSeconds: nextRemaining, running: true });
      startAudio(metronomeRef.current);
    }
  }, [startAudio, stopAudio]);

  /** Top timer pill X button: dismiss timer and stop metronome if it was running */
  const dismissTimer = useCallback(() => {
    const current = activeTimerRef.current;
    setActiveTimer(null);
    if (current?.running) {
      stopAudio();
    }
  }, [stopAudio]);

  /** Stop metronome & clear timer if the user deletes the drill currently being practiced */
  const handleDrillDeleted = useCallback(
    (drillId: string) => {
      const current = activeTimerRef.current;
      if (current?.drillId === drillId) {
        setActiveTimer(null);
        stopAudio();
      }
    },
    [stopAudio],
  );

  const loadBpmToMetronome = useCallback(
    (bpm: number) => {
      const nextConfig: MetronomeConfig = { ...metronomeRef.current, bpm: clampBpm(bpm) };
      metronomeRef.current = nextConfig;
      setMetronome(nextConfig);
      startAudio(nextConfig);
    },
    [startAudio],
  );

  return {
    metronome,
    setMetronome,
    isPlaying,
    lastBeat,
    activeTimer,
    toggleMetronome,
    toggleDrill,
    toggleTimerPause,
    dismissTimer,
    handleDrillDeleted,
    loadBpmToMetronome,
  };
}
