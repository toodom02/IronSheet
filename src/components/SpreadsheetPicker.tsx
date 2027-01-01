import { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Search,
  ChevronRight,
  Plus,
  Link as LinkIcon,
  Loader2,
  FolderOpen,
  ArrowLeft,
  AlertCircle,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import { SpreadsheetMeta, SpreadsheetSummary, WeightUnit } from '../types/workout';
import {
  AuthExpiredError,
  createWorkoutSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMeta,
  listUserSpreadsheets,
  openGooglePicker,
  pickBestWorkoutTab,
} from '../lib/sheets';

interface SpreadsheetPickerProps {
  token: string;
  userName?: string | null;
  onSelect: (meta: SpreadsheetMeta, sheetName: string, unit: WeightUnit) => void;
  onAuthExpired: () => void;
  onSignOut: () => void;
  onCancel?: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function SpreadsheetPicker({
  token,
  userName,
  onSelect,
  onAuthExpired,
  onSignOut,
  onCancel,
  darkMode,
  onToggleTheme,
}: SpreadsheetPickerProps) {
  const [files, setFiles] = useState<SpreadsheetSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newSheetUnit, setNewSheetUnit] = useState<WeightUnit>('kg');
  const [error, setError] = useState<string | null>(null);

  const [pendingMeta, setPendingMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTab, setSelectedTab] = useState('');

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingList(true);
      setError(null);
      try {
        const list = await listUserSpreadsheets(token, searchText);
        if (!cancelled) setFiles(list);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof AuthExpiredError) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Could not load your Google Drive spreadsheets. You can paste a sheet link below instead.'
        );
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText, token, onAuthExpired]);

  const inspectSpreadsheet = async (spreadsheetId: string) => {
    setBusyId(spreadsheetId);
    setError(null);
    try {
      const meta = await fetchSpreadsheetMeta(spreadsheetId, token);
      if (meta.sheets.length === 0) {
        setError('This spreadsheet has no worksheet tabs.');
        return;
      }
      const best = pickBestWorkoutTab(meta);
      if (meta.sheets.length === 1) {
        onSelect(meta, best, newSheetUnit);
      } else {
        setPendingMeta(meta);
        setSelectedTab(best);
      }
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        onAuthExpired();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to open this spreadsheet.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenPicker = async () => {
    setPickerLoading(true);
    setError(null);
    try {
      const picked = await openGooglePicker(token);
      if (picked) {
        await inspectSpreadsheet(picked.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open Google Drive Picker.');
    } finally {
      setPickerLoading(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setError('Please enter a valid Google Sheets URL or spreadsheet ID.');
      return;
    }
    await inspectSpreadsheet(id);
  };

  const handleCreateNew = async () => {
    setCreating(true);
    setError(null);
    try {
      const meta = await createWorkoutSpreadsheet(token, 'Gym Workout Log', newSheetUnit);
      onSelect(meta, meta.sheets[0]?.title || 'Workouts', newSheetUnit);
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        onAuthExpired();
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not create a new spreadsheet.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f8] dark:bg-[#0e1116] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-[#f4f6f8]/90 dark:bg-[#0e1116]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-3xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                aria-label="Back to workouts"
                className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
              IronSheet
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6">
        {pendingMeta ? (
          <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 animate-sheet-up">
            <div>
              <button
                type="button"
                onClick={() => setPendingMeta(null)}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-3 inline-flex items-center gap-1 cursor-pointer min-h-[36px]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Choose another file
              </button>
              <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                Select your workout tab
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                {pendingMeta.title} · {pendingMeta.sheets.length} tabs found
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {pendingMeta.sheets.map((tab) => {
                const active = selectedTab === tab.title;
                return (
                  <button
                    key={tab.sheetId}
                    type="button"
                    onClick={() => setSelectedTab(tab.title)}
                    className={`w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#c94112]/8 dark:bg-[#f06435]/12 text-slate-950 dark:text-white'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium">{tab.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Tab {tab.index + 1} · {tab.rowCount} rows × {tab.columnCount} cols
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        active
                          ? 'border-[#c94112] dark:border-[#f06435] bg-[#c94112] dark:bg-[#f06435]'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {active && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!selectedTab}
              onClick={() => onSelect(pendingMeta, selectedTab, newSheetUnit)}
              className="w-full min-h-[48px] rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Connect “{selectedTab}”
            </button>
          </section>
        ) : (
          <>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                Choose your workout spreadsheet
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
                {userName ? `Signed in as ${userName}. ` : ''}
                Select your existing Google Sheet so IronSheet can read your history and append new sessions.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Existing spreadsheets list */}
            <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Search your spreadsheets..."
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#c94112] dark:focus:border-[#f06435] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleOpenPicker}
                  disabled={pickerLoading}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {pickerLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderOpen className="w-4 h-4" />
                  )}
                  Drive Picker
                </button>
              </div>

              {loadingList ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="px-4 py-3.5 flex items-center gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-2/3 bg-slate-100 dark:bg-slate-800 rounded" />
                        <div className="h-2.5 w-1/3 bg-slate-100 dark:bg-slate-800 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : files.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <FileSpreadsheet className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {searchText ? 'No matching spreadsheets found' : 'No spreadsheets found yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {searchText
                      ? 'Try another search term or paste the sheet URL below.'
                      : 'Paste your sheet link below, open Drive Picker, or create a new workout log.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                  {files.map((file) => {
                    const isBusy = busyId === file.id;
                    const updated = file.modifiedTime
                      ? new Date(file.modifiedTime).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })
                      : null;
                    return (
                      <li key={file.id}>
                        <button
                          type="button"
                          onClick={() => inspectSpreadsheet(file.id)}
                          disabled={busyId !== null}
                          className="w-full min-h-[60px] px-4 py-3 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <FileSpreadsheet className="w-4.5 h-4.5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {file.name}
                            </p>
                            {updated && (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Updated {updated}
                              </p>
                            )}
                          </div>
                          {isBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#c94112] dark:text-[#f06435] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4.5 h-4.5 text-slate-400 shrink-0" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Paste link fallback */}
            <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
              <form onSubmit={handlePasteSubmit} className="space-y-3">
                <label
                  htmlFor="sheet-url-input"
                  className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-2"
                >
                  <LinkIcon className="w-4 h-4 text-slate-400" />
                  Paste a Google Sheets link or ID
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="sheet-url-input"
                    type="text"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#c94112] dark:focus:border-[#f06435] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyId !== null || !linkInput.trim()}
                    className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-medium hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Connect
                  </button>
                </div>
              </form>
            </section>

            {/* Create a new sheet option */}
            <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Starting fresh?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Create a new “Gym Workout Log” spreadsheet formatted with Session, Date, Exercise, Equipment, Sets, Reps, Base Weight, Micro Weight, Superset Group, and Notes.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
                  {(['kg', 'lb'] as WeightUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setNewSheetUnit(u)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        newSheetUnit === u
                          ? 'bg-white dark:bg-[#161b22] text-slate-950 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCreateNew}
                  disabled={creating}
                  className="min-h-[44px] px-4 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {creating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  New Sheet
                </button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
