import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Timer,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

const PRESET_KEY = 'ironsheet_rest_preset_v1';
const SOUND_KEY = 'ironsheet_rest_sound_v1';
const PRESETS = [60, 90, 120, 180] as const;

function readSavedPreset(): number {
  try {
    const raw = Number(window.localStorage.getItem(PRESET_KEY));
    return PRESETS.includes(raw as (typeof PRESETS)[number]) ? raw : 90;
  } catch {
    return 90;
  }
}

function readSavedSound(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function playRestChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.38);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore Web Audio errors on restricted browsers
  }
}

export function RestTimer() {
  const [preset, setPreset] = useState<number>(() => readSavedPreset());
  const [duration, setDuration] = useState<number>(() => readSavedPreset());
  const [remaining, setRemaining] = useState<number>(() => readSavedPreset());
  const [isRunning, setIsRunning] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSavedSound());

  const endTimeRef = useRef<number | null>(null);

  const notifyComplete = useCallback(() => {
    if (soundEnabled) {
      playRestChime();
    }
    try {
      navigator.vibrate?.([180, 100, 180]);
    } catch {
      // Vibration API unsupported
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (!isRunning || endTimeRef.current === null) return;

    const tick = () => {
      if (endTimeRef.current === null) return;
      const secsLeft = Math.ceil((endTimeRef.current - Date.now()) / 1000);
      if (secsLeft <= 0) {
        endTimeRef.current = null;
        setRemaining(0);
        setIsRunning(false);
        setIsDone(true);
        notifyComplete();
      } else {
        setRemaining(secsLeft);
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [isRunning, notifyComplete]);

  const startWithSeconds = (secs: number) => {
    const safe = Math.max(1, secs);
    endTimeRef.current = Date.now() + safe * 1000;
    setDuration(safe);
    setRemaining(safe);
    setIsDone(false);
    setIsRunning(true);
  };

  const handleSelectPreset = (secs: number) => {
    setPreset(secs);
    try {
      window.localStorage.setItem(PRESET_KEY, String(secs));
    } catch {
      // ignore
    }
    startWithSeconds(secs);
  };

  const handleToggleRun = () => {
    if (isRunning) {
      if (endTimeRef.current !== null) {
        const secsLeft = Math.max(1, Math.ceil((endTimeRef.current - Date.now()) / 1000));
        setRemaining(secsLeft);
      }
      endTimeRef.current = null;
      setIsRunning(false);
      return;
    }

    const startFrom = remaining > 0 ? remaining : preset;
    if (remaining <= 0) setDuration(preset);
    endTimeRef.current = Date.now() + startFrom * 1000;
    setIsDone(false);
    setIsRunning(true);
  };

  const handleReset = () => {
    endTimeRef.current = null;
    setIsRunning(false);
    setIsDone(false);
    setDuration(preset);
    setRemaining(preset);
  };

  const handleAdjust = (delta: number) => {
    const current =
      isRunning && endTimeRef.current !== null
        ? Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000))
        : remaining;
    const next = Math.max(0, Math.min(600, current + delta));
    const nextDuration = Math.max(duration, next, preset);
    setDuration(nextDuration);
    setRemaining(next);
    setIsDone(false);
    if (isRunning) {
      if (next === 0) {
        endTimeRef.current = null;
        setIsRunning(false);
        setIsDone(true);
        notifyComplete();
      } else {
        endTimeRef.current = Date.now() + next * 1000;
      }
    }
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (remaining / duration) * 100)) : 0;

  return (
    <aside
      aria-label="Rest timer"
      className="fixed z-20 left-3 right-3 bottom-[calc(68px+env(safe-area-inset-bottom,0px))] md:left-auto md:right-6 md:bottom-6 md:w-[340px]"
    >
      <div
        className={`rounded-2xl border shadow-lg backdrop-blur-md transition-colors overflow-hidden ${
          isDone
            ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-300 dark:border-emerald-700'
            : 'bg-white/95 dark:bg-[#161b22]/95 border-slate-200 dark:border-slate-700/90'
        }`}
      >
        {/* Expandable controls panel */}
        {expanded && (
          <div className="px-3.5 pt-3.5 pb-2.5 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {PRESETS.map((secs) => {
                  const active = preset === secs;
                  return (
                    <button
                      key={secs}
                      type="button"
                      onClick={() => handleSelectPreset(secs)}
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-mono-num font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {secs}s
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute timer chime' : 'Enable timer chime'}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAdjust(-15)}
                  aria-label="Subtract 15 seconds"
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono-num font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjust(15)}
                  aria-label="Add 15 seconds"
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono-num font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  +15s
                </button>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Thin progress bar */}
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800/80 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-200 ${
              isDone ? 'bg-emerald-500' : 'bg-[#c94112] dark:bg-[#f06435]'
            }`}
            style={{ width: `${isDone ? 100 : progressPct}%` }}
          />
        </div>

        {/* Always-reachable compact bottom bar */}
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isDone
                  ? 'bg-emerald-600 text-white'
                  : isRunning
                    ? 'bg-[#c94112]/12 dark:bg-[#f06435]/18 text-[#c94112] dark:text-[#f06435]'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Timer className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-num text-base font-bold leading-none text-slate-950 dark:text-white">
                {formatSeconds(remaining)}
              </p>
              <p
                aria-live="polite"
                className={`text-[11px] truncate mt-0.5 ${
                  isDone
                    ? 'font-medium text-emerald-800 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isDone
                  ? 'Next set!'
                  : isRunning
                    ? 'Resting'
                    : `Rest · ${preset}s preset`}
              </p>
            </div>
            <span className="ml-auto text-slate-400 shrink-0 pr-1">
              {expanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleRun}
            aria-label={isRunning ? 'Pause rest timer' : isDone ? 'Restart rest timer' : 'Start rest timer'}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
          >
            {isRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                {isDone ? 'Restart' : 'Start'}
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
