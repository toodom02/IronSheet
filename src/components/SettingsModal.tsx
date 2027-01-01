import { useState } from 'react';
import {
  X,
  ExternalLink,
  RefreshCw,
  LogOut,
  Sun,
  Moon,
  FolderSync,
  Check,
} from 'lucide-react';
import { ColumnMapping, MappedField, SheetDataBundle, WeightUnit } from '../types/workout';
import { columnIndexToLetter, safeExternalUrl } from '../lib/sheets';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  bundle: SheetDataBundle;
  userEmail?: string | null;
  preferredUnit: WeightUnit;
  weightIncrement: number;
  darkMode: boolean;
  isRefreshing: boolean;
  onToggleTheme: () => void;
  onChangeUnit: (unit: WeightUnit) => void;
  onChangeIncrement: (inc: number) => void;
  onChangeTab: (tabName: string) => void;
  onSaveMapping: (mapping: ColumnMapping) => void;
  onSwitchSpreadsheet: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
  lastSyncedAt?: string | null;
}

const FIELD_LABELS: Array<{ key: MappedField; label: string; hint: string }> = [
  { key: 'sessionName', label: 'Session / Workout', hint: 'e.g. S01, S02, Push, Pull' },
  { key: 'dateInput', label: 'Date (Input)', hint: 'Entered on first row of a session' },
  { key: 'date', label: 'Session Date', hint: 'Date column repeated on every row' },
  { key: 'exercise', label: 'Exercise', hint: 'Movement name for strength charts' },
  { key: 'equipment', label: 'Equipment', hint: 'e.g. Machine, Dumbbell, Cable' },
  { key: 'sets', label: 'Sets', hint: 'Number of sets performed' },
  { key: 'reps', label: 'Reps', hint: 'Repetitions per set' },
  { key: 'baseWeight', label: 'Base Weight', hint: 'Primary stack/dumbbell weight' },
  { key: 'microWeight', label: 'Micro Weight', hint: 'Add-on mini plates (e.g. 2.3, 4.6)' },
  { key: 'weight', label: 'Total Weight', hint: 'Combined load used for PRs & volume' },
  { key: 'totalVolume', label: 'Total Volume', hint: 'Sets × Reps × Total Weight' },
  { key: 'supersetGroup', label: 'Superset Group', hint: 'Optional group letter (A, B, ...)' },
  { key: 'lastTimeRef', label: 'Last Time (Ref)', hint: 'Optional reference column' },
  { key: 'unit', label: 'Unit', hint: 'Optional kg / lb column' },
  { key: 'rpe', label: 'RPE / Effort', hint: 'Optional intensity rating' },
  { key: 'duration', label: 'Duration', hint: 'Optional session length in minutes' },
  { key: 'notes', label: 'Notes', hint: 'Comments or cues' },
];

export function SettingsModal({
  open,
  onClose,
  bundle,
  userEmail,
  preferredUnit,
  weightIncrement,
  darkMode,
  isRefreshing,
  onToggleTheme,
  onChangeUnit,
  onChangeIncrement,
  onChangeTab,
  onSaveMapping,
  onSwitchSpreadsheet,
  onRefresh,
  onSignOut,
  lastSyncedAt,
}: SettingsModalProps) {
  const [draftMapping, setDraftMapping] = useState<ColumnMapping>(bundle.mapping);
  const [showMapping, setShowMapping] = useState(false);

  if (!open) return null;

  const sampleRow = bundle.rawRows.find((r) => r.some((c) => (c || '').trim() !== '')) || [];

  const handleApplyMapping = () => {
    onSaveMapping(draftMapping);
    setShowMapping(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Sheet settings"
    >
      <div className="w-full sm:max-w-xl bg-white dark:bg-[#161b22] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col animate-sheet-up">
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              Sheet &amp; preferences
            </h2>
            {userEmail && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {userEmail}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-5 overflow-y-auto space-y-6">
          {/* Connected sheet info */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">Connected spreadsheet</p>
                <p className="text-sm font-semibold text-slate-950 dark:text-white truncate mt-0.5">
                  {bundle.meta.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {bundle.entries.length} logged rows · {bundle.sessions.length} sessions
                  {lastSyncedAt ? ` · Cached ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                </p>
              </div>
              <a
                href={safeExternalUrl(bundle.meta.spreadsheetUrl) || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                Open
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {bundle.meta.sheets.length > 1 && (
              <div>
                <label
                  htmlFor="settings-tab-select"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Worksheet tab
                </label>
                <select
                  id="settings-tab-select"
                  value={bundle.sheetName}
                  onChange={(e) => onChangeTab(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                >
                  {bundle.meta.sheets.map((s) => (
                    <option key={s.sheetId} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                Sync now
              </button>
              <button
                type="button"
                onClick={onSwitchSpreadsheet}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
              >
                <FolderSync className="w-3.5 h-3.5" />
                Switch sheet
              </button>
            </div>
          </div>

          {/* Column mapping */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Column mapping
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Auto-detected from row {bundle.headerRowIndex + 1} of “{bundle.sheetName}”.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftMapping(bundle.mapping);
                  setShowMapping((prev) => !prev);
                }}
                className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#c94112] dark:text-[#f06435] hover:bg-[#c94112]/8 dark:hover:bg-[#f06435]/12 cursor-pointer whitespace-nowrap"
              >
                {showMapping ? 'Hide' : 'Adjust'}
              </button>
            </div>

            {showMapping && (
              <div className="space-y-3 pt-1">
                {FIELD_LABELS.map(({ key, label, hint }) => (
                  <div
                    key={key}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-3 items-center"
                  >
                    <div className="sm:col-span-5">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>
                    </div>
                    <div className="sm:col-span-7">
                      <select
                        value={draftMapping[key] === null ? '' : String(draftMapping[key])}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftMapping((prev) => ({
                            ...prev,
                            [key]: val === '' ? null : Number(val),
                          }));
                        }}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="">Not mapped</option>
                        {bundle.headers.map((h, i) => {
                          const sample = (sampleRow[i] || '').trim();
                          return (
                            <option key={i} value={String(i)}>
                              {columnIndexToLetter(i)}: {h || '(blank header)'}
                              {sample ? ` (e.g. ${sample.slice(0, 18)})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={handleApplyMapping}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Apply column mapping
                </button>
              </div>
            )}
          </div>

          {/* Logging preferences */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Logging preferences
            </h3>
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700 dark:text-slate-300">Default unit</span>
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                {(['kg', 'lb'] as WeightUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onChangeUnit(u)}
                    className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      preferredUnit === u
                        ? 'bg-white dark:bg-[#161b22] text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700 dark:text-slate-300">Weight step (+/-)</span>
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                {[1, 2.5, 5, 10].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => onChangeIncrement(inc)}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-mono-num font-medium cursor-pointer transition-colors ${
                      weightIncrement === inc
                        ? 'bg-white dark:bg-[#161b22] text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {inc}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700 dark:text-slate-300">Appearance</span>
              <button
                type="button"
                onClick={onToggleTheme}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                {darkMode ? 'Light mode' : 'Dark mode'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-700 dark:text-slate-300">Offline phone app</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Install IronSheet to your home screen
                </p>
              </div>
              <PWAInstallButton variant="compact" />
            </div>
          </div>
        </div>

        <div className="px-5 py-4 pb-safe border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-3.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
