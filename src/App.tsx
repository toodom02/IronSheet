import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  LayoutGrid,
  History,
  TrendingUp,
  PlusCircle,
  Settings2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  WifiOff,
  CloudUpload,
} from 'lucide-react';
import {
  AppTab,
  ColumnMapping,
  ConfirmActionState,
  DraftExercise,
  SavedSheetConfig,
  SheetDataBundle,
  SpreadsheetMeta,
  WeightUnit,
  WorkoutEntry,
  WorkoutSession,
} from './types/workout';
import { clearAccessToken, googleSignIn, initAuth, logout } from './lib/auth';
import {
  appendWorkoutRows,
  AuthExpiredError,
  buildAppendRows,
  deleteWorkoutRow,
  loadWorkoutSheet,
  safeExternalUrl,
  updateWorkoutRow,
} from './lib/sheets';
import { SignedOutLanding } from './components/SignedOutLanding';
import { SpreadsheetPicker } from './components/SpreadsheetPicker';
import { OverviewView } from './components/OverviewView';
import { HistoryView } from './components/HistoryView';
import { ProgressView } from './components/ProgressView';
import { LogWorkoutView } from './components/LogWorkoutView';
import { SessionDetailModal } from './components/SessionDetailModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmModal } from './components/ConfirmModal';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  enqueuePendingWorkout,
  loadCachedSheetBundle,
  loadPendingWorkouts,
  PendingWorkoutMutation,
  removePendingWorkout,
  saveCachedSheetBundle,
} from './lib/offlineCache';

const CONFIG_KEY = 'ironsheet_sheet_config_v1';
const THEME_KEY = 'ironsheet_theme_v1';

function readSavedConfig(): SavedSheetConfig | null {
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSheetConfig;
    return parsed?.spreadsheetId ? parsed : null;
  } catch {
    return null;
  }
}

function saveConfig(config: SavedSheetConfig | null) {
  try {
    if (!config) {
      window.localStorage.removeItem(CONFIG_KEY);
    } else {
      window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    }
  } catch {
    // Ignore storage quota errors
  }
}

interface ToastState {
  message: string;
  linkUrl?: string;
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#0e1116' : '#f4f6f8');
    }
    try {
      window.localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const toggleTheme = useCallback(() => setDarkMode((prev) => !prev), []);

  // Auth state (strictly gated; no fake/mock workspace data when signed out)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Sheet config & live data state
  const [savedConfig, setSavedConfig] = useState<SavedSheetConfig | null>(() => readSavedConfig());
  const [showPicker, setShowPicker] = useState(false);
  const [bundle, setBundle] = useState<SheetDataBundle | null>(null);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Offline PWA & pending sync queue state
  const isOnline = useOnlineStatus();
  const [offlineMode, setOfflineMode] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => {
    const cfg = readSavedConfig();
    return cfg ? loadCachedSheetBundle(cfg.spreadsheetId)?.savedAt ?? null : null;
  });
  const [cachedSnapshotExists, setCachedSnapshotExists] = useState<boolean>(() => {
    const cfg = readSavedConfig();
    return cfg ? !!loadCachedSheetBundle(cfg.spreadsheetId) : false;
  });
  const [pendingWorkouts, setPendingWorkouts] = useState<PendingWorkoutMutation[]>(() => {
    const cfg = readSavedConfig();
    return cfg ? loadPendingWorkouts(cfg.spreadsheetId) : [];
  });

  // Navigation & overlays
  const [activeTab, setActiveTab] = useState<AppTab>('overview');
  const [selectedSession, setSelectedSession] = useState<WorkoutSession | null>(null);
  const [repeatSession, setRepeatSession] = useState<WorkoutSession | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [logResetKey, setLogResetKey] = useState(0);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string, linkUrl?: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, linkUrl: safeExternalUrl(linkUrl) });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice('Your Google session expired. Please sign in again to continue syncing.');
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const fetchSheetData = useCallback(
    async (config: SavedSheetConfig, accessToken: string) => {
      setIsLoadingSheet(true);
      setSheetError(null);
      try {
        const loaded = await loadWorkoutSheet(
          config.spreadsheetId,
          config.sheetName,
          accessToken,
          config.mapping
        );
        setBundle(loaded);
        saveCachedSheetBundle(loaded);
        setLastSyncedAt(new Date().toISOString());
        setCachedSnapshotExists(true);
        setOfflineMode(false);
        setPendingWorkouts(loadPendingWorkouts(config.spreadsheetId));
        // Keep session detail modal fresh if open
        setSelectedSession((prev) => {
          if (!prev) return null;
          return loaded.sessions.find((s) => s.id === prev.id) || null;
        });
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleAuthExpired();
          return;
        }
        const cached = loadCachedSheetBundle(config.spreadsheetId);
        if (cached) {
          setBundle(cached.bundle);
          setLastSyncedAt(cached.savedAt);
          setCachedSnapshotExists(true);
          setOfflineMode(true);
          setPendingWorkouts(loadPendingWorkouts(config.spreadsheetId));
          showToast('Offline — showing your last synced workouts.');
          return;
        }
        setSheetError(
          err instanceof Error
            ? err.message
            : 'Could not read your spreadsheet. Make sure you have access and try again.'
        );
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [handleAuthExpired, showToast]
  );

  // Automatically load configured sheet when token becomes available
  useEffect(() => {
    if (!needsAuth && token && savedConfig && !showPicker) {
      fetchSheetData(savedConfig, token);
    }
  }, [needsAuth, token, savedConfig, showPicker, fetchSheetData]);

  // Keep offline snapshot metadata aligned with the selected sheet
  useEffect(() => {
    if (!savedConfig) {
      setLastSyncedAt(null);
      setCachedSnapshotExists(false);
      setPendingWorkouts([]);
      return;
    }
    const cached = loadCachedSheetBundle(savedConfig.spreadsheetId);
    setCachedSnapshotExists(!!cached);
    setLastSyncedAt(cached?.savedAt ?? null);
    setPendingWorkouts(loadPendingWorkouts(savedConfig.spreadsheetId));
  }, [savedConfig]);

  const handleOpenOfflineMode = () => {
    if (!savedConfig) return;
    const cached = loadCachedSheetBundle(savedConfig.spreadsheetId);
    if (!cached) {
      setAuthNotice('No cached workout log found on this device yet. Sign in online once first.');
      return;
    }
    setBundle(cached.bundle);
    setLastSyncedAt(cached.savedAt);
    setPendingWorkouts(loadPendingWorkouts(savedConfig.spreadsheetId));
    setSheetError(null);
    setOfflineMode(true);
    setAuthNotice(null);
  };

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setOfflineMode(false);
      }
    } catch (err) {
      console.error('Google Sign-In error:', err);
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setBundle(null);
    setSelectedSession(null);
    setSettingsOpen(false);
    setOfflineMode(false);
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  const handleSelectSpreadsheet = (
    meta: SpreadsheetMeta,
    sheetName: string,
    unit: WeightUnit
  ) => {
    const nextConfig: SavedSheetConfig = {
      spreadsheetId: meta.spreadsheetId,
      spreadsheetTitle: meta.title,
      spreadsheetUrl: meta.spreadsheetUrl,
      sheetName,
      preferredUnit: savedConfig?.preferredUnit || unit,
      weightIncrement: savedConfig?.weightIncrement || 2.5,
    };
    setSavedConfig(nextConfig);
    saveConfig(nextConfig);
    setShowPicker(false);
    setActiveTab('overview');
  };

  const handleChangeTab = (tabName: string) => {
    if (!savedConfig) return;
    const next: SavedSheetConfig = { ...savedConfig, sheetName: tabName, mapping: undefined };
    setSavedConfig(next);
    saveConfig(next);
  };

  const handleSaveMapping = (mapping: ColumnMapping) => {
    if (!savedConfig) return;
    const next: SavedSheetConfig = { ...savedConfig, mapping };
    setSavedConfig(next);
    saveConfig(next);
    showToast('Column mapping updated.');
  };

  const handleChangeUnit = (unit: WeightUnit) => {
    if (!savedConfig) return;
    const next: SavedSheetConfig = { ...savedConfig, preferredUnit: unit };
    setSavedConfig(next);
    saveConfig(next);
  };

  const handleChangeIncrement = (inc: number) => {
    if (!savedConfig) return;
    const next: SavedSheetConfig = { ...savedConfig, weightIncrement: inc };
    setSavedConfig(next);
    saveConfig(next);
  };

  // Append new session (gated behind explicit user confirmation dialog)
  const handleSubmitWorkoutDraft = (payload: {
    dateIso: string;
    sessionName: string;
    duration: string;
    exercises: DraftExercise[];
  }) => {
    if (!bundle || !savedConfig) return;
    const rows = buildAppendRows(bundle, payload);
    const previewHeaders = bundle.headers.slice(0, 8);
    const previewRows = rows.map((r) => r.slice(0, previewHeaders.length).map((v) => String(v)));
    const summary = `${payload.sessionName} · ${payload.dateIso} · ${rows.length} ${rows.length === 1 ? 'exercise' : 'exercises'}`;

    if (!isOnline || offlineMode || !token) {
      setConfirmState({
        title: `Save ${payload.sessionName} offline?`,
        description: `You're currently offline or not signed in. This workout will be saved locally on your phone and queued to sync to “${bundle.sheetName}” when you reconnect.`,
        previewHeaders,
        previewRows,
        confirmLabel: 'Queue offline',
        onConfirm: async () => {
          const next = enqueuePendingWorkout(savedConfig.spreadsheetId, {
            sheetName: bundle.sheetName,
            sessionName: payload.sessionName,
            dateIso: payload.dateIso,
            rows,
            summary,
          });
          setPendingWorkouts(next);
          setRepeatSession(null);
          setLogResetKey((k) => k + 1);
          setActiveTab('history');
          showToast(`Saved ${payload.sessionName} to offline queue.`);
        },
      });
      return;
    }

    setConfirmState({
      title: `Add ${rows.length} ${rows.length === 1 ? 'row' : 'rows'} to Google Sheets?`,
      description: `This will append your ${payload.sessionName} workout to “${bundle.sheetName}” in ${bundle.meta.title}.`,
      previewHeaders,
      previewRows,
      confirmLabel: 'Save to sheet',
      onConfirm: async () => {
        try {
          await appendWorkoutRows(bundle.meta.spreadsheetId, bundle.sheetName, rows, token);
          await fetchSheetData(savedConfig, token);
          setRepeatSession(null);
          setLogResetKey((k) => k + 1);
          setActiveTab('history');
          showToast(
            `Saved ${rows.length} ${rows.length === 1 ? 'exercise' : 'exercises'} to “${bundle.sheetName}”.`,
            bundle.meta.spreadsheetUrl
          );
        } catch (err) {
          if (err instanceof AuthExpiredError) {
            handleAuthExpired();
            throw err;
          }
          throw err;
        }
      },
    });
  };

  // Sync queued offline workouts to Google Sheets (gated behind explicit confirmation dialog)
  const handleSyncPendingWorkouts = () => {
    if (!savedConfig || pendingWorkouts.length === 0) return;
    if (!isOnline) {
      showToast('Reconnect to the internet to sync queued workouts.');
      return;
    }
    if (!token) {
      handleSignIn();
      return;
    }

    setConfirmState({
      title: `Sync ${pendingWorkouts.length} queued ${pendingWorkouts.length === 1 ? 'workout' : 'workouts'}?`,
      description: `This will append your offline workouts to ${savedConfig.spreadsheetTitle} in Google Sheets.`,
      details: pendingWorkouts.map((w) => w.summary),
      confirmLabel: 'Sync to sheet',
      onConfirm: async () => {
        setIsSyncingQueue(true);
        const queued = [...pendingWorkouts];
        let syncedCount = 0;
        try {
          for (const item of queued) {
            await appendWorkoutRows(savedConfig.spreadsheetId, item.sheetName, item.rows, token);
            const remaining = removePendingWorkout(savedConfig.spreadsheetId, item.id);
            setPendingWorkouts(remaining);
            syncedCount += 1;
          }
          await fetchSheetData(savedConfig, token);
          showToast(
            `Synced ${syncedCount} offline ${syncedCount === 1 ? 'workout' : 'workouts'} to Google Sheets.`,
            savedConfig.spreadsheetUrl
          );
        } catch (err) {
          if (err instanceof AuthExpiredError) {
            handleAuthExpired();
          }
          throw err;
        } finally {
          setIsSyncingQueue(false);
        }
      },
    });
  };

  // Update existing row (gated behind confirmation dialog)
  const handleRequestUpdateRow = (
    entry: WorkoutEntry,
    updatedValues: Array<string | number>,
    summary: string
  ) => {
    if (!bundle || !savedConfig) return;
    if (!isOnline || offlineMode || !token) {
      showToast('Reconnect and sign in to edit existing sheet rows.');
      return;
    }
    setConfirmState({
      title: `Update row ${entry.rowNumber}?`,
      description: `This will overwrite row ${entry.rowNumber} in “${bundle.sheetName}” (${bundle.meta.title}).`,
      details: [summary],
      confirmLabel: 'Update row',
      onConfirm: async () => {
        try {
          await updateWorkoutRow(
            bundle.meta.spreadsheetId,
            bundle.sheetName,
            entry.rowNumber,
            updatedValues,
            token
          );
          await fetchSheetData(savedConfig, token);
          showToast(`Updated row ${entry.rowNumber} in Google Sheets.`);
        } catch (err) {
          if (err instanceof AuthExpiredError) {
            handleAuthExpired();
            throw err;
          }
          throw err;
        }
      },
    });
  };

  // Delete existing row (gated behind destructive confirmation dialog)
  const handleRequestDeleteRow = (entry: WorkoutEntry) => {
    if (!bundle || !savedConfig) return;
    if (!isOnline || offlineMode || !token) {
      showToast('Reconnect and sign in to delete existing sheet rows.');
      return;
    }
    const sheetTabMeta = bundle.meta.sheets.find((s) => s.title === bundle.sheetName);
    if (!sheetTabMeta) return;

    setConfirmState({
      title: `Delete row ${entry.rowNumber}?`,
      description: `This permanently removes this row from “${bundle.sheetName}” in ${bundle.meta.title}. This cannot be undone from IronSheet.`,
      details: [
        `${entry.exercise || entry.sessionName} · ${entry.dateDisplay}`,
        entry.weight !== null
          ? `${entry.sets ?? '—'} sets × ${entry.reps ?? '—'} reps @ ${entry.weight} ${entry.unit}`
          : entry.rawValues.filter(Boolean).join(' · '),
      ],
      confirmLabel: 'Delete row',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteWorkoutRow(
            bundle.meta.spreadsheetId,
            sheetTabMeta.sheetId,
            entry.rowNumber,
            token
          );
          await fetchSheetData(savedConfig, token);
          showToast(`Deleted row ${entry.rowNumber} from Google Sheets.`);
        } catch (err) {
          if (err instanceof AuthExpiredError) {
            handleAuthExpired();
            throw err;
          }
          throw err;
        }
      },
    });
  };

  const preferredUnit: WeightUnit =
    savedConfig?.preferredUnit || bundle?.detectedUnit || 'kg';
  const weightIncrement = savedConfig?.weightIncrement || 2.5;

  // 1. Initial auth check spinner
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#f4f6f8] dark:bg-[#0e1116] flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#c94112] dark:text-[#f06435]" />
        <p className="text-sm">Checking Google sign-in...</p>
      </div>
    );
  }

  // 2. Signed-out landing screen (allows opening cached offline log in the gym)
  if ((needsAuth || !token) && !(offlineMode && bundle)) {
    return (
      <SignedOutLanding
        onSignIn={handleSignIn}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        hasOfflineCache={!!savedConfig && cachedSnapshotExists}
        onOpenOfflineMode={handleOpenOfflineMode}
      />
    );
  }

  // 3. Spreadsheet selector (first run or when switching)
  if ((!savedConfig || showPicker) && token) {
    return (
      <SpreadsheetPicker
        token={token}
        userName={user?.displayName || user?.email}
        onSelect={handleSelectSpreadsheet}
        onAuthExpired={handleAuthExpired}
        onSignOut={handleSignOut}
        onCancel={savedConfig ? () => setShowPicker(false) : undefined}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (!savedConfig) {
    return (
      <SignedOutLanding
        onSignIn={handleSignIn}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        hasOfflineCache={false}
      />
    );
  }

  const navItems: Array<{ id: AppTab; label: string; icon: typeof LayoutGrid }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'history', label: 'History', icon: History },
    { id: 'progress', label: 'Progress', icon: TrendingUp },
    { id: 'log', label: 'Log', icon: PlusCircle },
  ];

  // 4. Main authenticated workspace
  return (
    <div className="min-h-screen bg-[#f4f6f8] dark:bg-[#0e1116] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Top Bar: 52px on mobile (<=15% aggregate sticky with 60px bottom bar) */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 bg-white/90 dark:bg-[#161b22]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            IronSheet
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems
              .filter((item) => item.id !== 'log')
              .map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'text-[#c94112] dark:text-[#f06435]'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-[#c94112] dark:bg-[#f06435]" />
                    )}
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              disabled={!bundle}
              className="py-1 text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40"
            >
              Sheet
            </button>
          </nav>

          {/* Zone 3: 1 primary action (desktop) / settings trigger (mobile) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('log')}
              className="hidden md:inline-flex min-h-[40px] px-4 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Log workout
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              disabled={!bundle}
              aria-label="Open sheet settings"
              className="md:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
            >
              <Settings2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-24 md:pb-12">
        {(!isOnline || offlineMode || pendingWorkouts.length > 0) && (
          <div
            role="status"
            className="mb-5 p-3.5 sm:px-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              {pendingWorkouts.length > 0 && isOnline ? (
                <CloudUpload className="w-4 h-4 shrink-0 mt-0.5 text-[#c94112] dark:text-[#f06435]" />
              ) : (
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="font-medium leading-snug">
                  {!isOnline
                    ? 'Offline mode — showing your cached log'
                    : pendingWorkouts.length > 0
                      ? `${pendingWorkouts.length} offline ${pendingWorkouts.length === 1 ? 'workout' : 'workouts'} waiting to sync`
                      : 'Viewing cached offline log'}
                </p>
                <p className="text-[11px] sm:text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                  {!isOnline
                    ? pendingWorkouts.length > 0
                      ? `${pendingWorkouts.length} queued locally · Sync when back on Wi-Fi or mobile data.`
                      : 'New workouts will queue locally until signal returns.'
                    : !token
                      ? 'Sign in with Google to refresh and sync with your spreadsheet.'
                      : pendingWorkouts.length > 0
                        ? pendingWorkouts.map((w) => w.sessionName).join(', ')
                        : lastSyncedAt
                          ? `Last synced ${new Date(lastSyncedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
                          : 'Connected locally.'}
                </p>
              </div>
            </div>
            {isOnline && (
              <div className="flex items-center gap-2 shrink-0">
                {!token ? (
                  <button
                    type="button"
                    onClick={handleSignIn}
                    disabled={isLoggingIn}
                    className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl bg-amber-900 dark:bg-amber-200 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {isLoggingIn ? 'Signing in...' : 'Sign in & sync'}
                  </button>
                ) : pendingWorkouts.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleSyncPendingWorkouts}
                    disabled={isSyncingQueue}
                    className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    {isSyncingQueue ? 'Syncing...' : `Sync ${pendingWorkouts.length}`}
                  </button>
                ) : offlineMode ? (
                  <button
                    type="button"
                    onClick={() => fetchSheetData(savedConfig, token)}
                    disabled={isLoadingSheet}
                    className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl bg-amber-900 dark:bg-amber-200 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSheet ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                ) : null}
              </div>
            )}
          </div>
        )}

        {sheetError && (
          <div
            role="alert"
            className="mb-5 p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
              <span>{sheetError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {token && (
                <button
                  type="button"
                  onClick={() => fetchSheetData(savedConfig, token)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
              {token && (
                <button
                  type="button"
                  onClick={() => setShowPicker(true)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 cursor-pointer"
                >
                  Switch sheet
                </button>
              )}
            </div>
          </div>
        )}

        {isLoadingSheet && !bundle ? (
          <div className="space-y-5 animate-pulse">
            <div className="h-7 w-48 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 h-72 rounded-2xl bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800" />
              <div className="lg:col-span-5 h-72 rounded-2xl bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800" />
            </div>
          </div>
        ) : bundle ? (
          <>
            {activeTab === 'overview' && (
              <OverviewView
                bundle={bundle}
                preferredUnit={preferredUnit}
                darkMode={darkMode}
                onSelectSession={setSelectedSession}
                onOpenLog={() => setActiveTab('log')}
                onOpenProgress={() => setActiveTab('progress')}
                onOpenHistory={() => setActiveTab('history')}
              />
            )}
            {activeTab === 'history' && (
              <HistoryView
                bundle={bundle}
                preferredUnit={preferredUnit}
                onSelectSession={setSelectedSession}
                onOpenLog={() => setActiveTab('log')}
              />
            )}
            {activeTab === 'progress' && (
              <ProgressView
                bundle={bundle}
                preferredUnit={preferredUnit}
                darkMode={darkMode}
              />
            )}
            {activeTab === 'log' && (
              <LogWorkoutView
                key={`${logResetKey}-${repeatSession?.id || 'fresh'}`}
                bundle={bundle}
                preferredUnit={preferredUnit}
                weightIncrement={weightIncrement}
                initialRepeatSession={repeatSession}
                pendingSessionNames={pendingWorkouts.map((w) => w.sessionName)}
                onClearRepeatSession={() => setRepeatSession(null)}
                onSubmitDraft={handleSubmitWorkoutDraft}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-40 bg-slate-900 dark:bg-white text-white dark:text-slate-950 px-4 py-3 rounded-xl shadow-lg flex items-center justify-between gap-3 text-xs font-medium animate-sheet-up"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
            <span className="truncate">{toast.message}</span>
          </div>
          {toast.linkUrl && (
            <a
              href={toast.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-orange-300 dark:text-[#c94112] inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:underline"
            >
              Open
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* Fixed Bottom Tab Bar (mobile only, 60px high) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#161b22]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 h-[60px] items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#c94112] dark:text-[#f06435]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-[21px] h-[21px]" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[11px] font-medium tracking-tight leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {bundle && (
        <>
          <SessionDetailModal
            session={selectedSession}
            bundle={bundle}
            onClose={() => setSelectedSession(null)}
            onRequestUpdateRow={handleRequestUpdateRow}
            onRequestDeleteRow={handleRequestDeleteRow}
            onLogSimilar={(sess) => {
              setRepeatSession(sess);
              setActiveTab('log');
            }}
          />

          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            bundle={bundle}
            userEmail={user?.email}
            preferredUnit={preferredUnit}
            weightIncrement={weightIncrement}
            darkMode={darkMode}
            isRefreshing={isLoadingSheet}
            lastSyncedAt={lastSyncedAt}
            onToggleTheme={toggleTheme}
            onChangeUnit={handleChangeUnit}
            onChangeIncrement={handleChangeIncrement}
            onChangeTab={handleChangeTab}
            onSaveMapping={handleSaveMapping}
            onSwitchSpreadsheet={() => {
              if (!isOnline) {
                showToast('Reconnect to switch spreadsheets.');
                return;
              }
              if (!token) {
                handleSignIn();
                return;
              }
              setSettingsOpen(false);
              setShowPicker(true);
            }}
            onRefresh={() => {
              if (!isOnline) {
                showToast('Offline — connect to sync with Google Sheets.');
                return;
              }
              if (!token) {
                handleSignIn();
                return;
              }
              fetchSheetData(savedConfig, token);
            }}
            onSignOut={handleSignOut}
          />
        </>
      )}

      <ConfirmModal state={confirmState} onCancel={() => setConfirmState(null)} />
    </div>
  );
}
