import { useState } from 'react';
import { X, Pencil, Trash2, Check, ExternalLink } from 'lucide-react';
import { SheetDataBundle, WorkoutEntry, WorkoutSession } from '../types/workout';
import { safeExternalUrl } from '../lib/sheets';

interface SessionDetailModalProps {
  session: WorkoutSession | null;
  bundle: SheetDataBundle;
  onClose: () => void;
  onRequestUpdateRow: (
    entry: WorkoutEntry,
    updatedValues: Array<string | number>,
    summary: string
  ) => void;
  onRequestDeleteRow: (entry: WorkoutEntry) => void;
  onLogSimilar: (session: WorkoutSession) => void;
}

export function SessionDetailModal({
  session,
  bundle,
  onClose,
  onRequestUpdateRow,
  onRequestDeleteRow,
  onLogSimilar,
}: SessionDetailModalProps) {
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [editSets, setEditSets] = useState('');
  const [editReps, setEditReps] = useState('');
  const [editBaseWeight, setEditBaseWeight] = useState('');
  const [editMicroWeight, setEditMicroWeight] = useState('');
  const [editNotes, setEditNotes] = useState('');

  if (!session) return null;

  const hasBaseMicro =
    bundle.mapping.baseWeight !== null && bundle.mapping.microWeight !== null;

  const startEdit = (entry: WorkoutEntry) => {
    setEditingRow(entry.rowNumber);
    setEditSets(entry.sets !== null ? String(entry.sets) : '');
    setEditReps(entry.reps !== null ? String(entry.reps) : '');
    setEditBaseWeight(
      entry.baseWeight !== null
        ? String(entry.baseWeight)
        : entry.weight !== null
          ? String(entry.weight)
          : ''
    );
    setEditMicroWeight(entry.microWeight !== null ? String(entry.microWeight) : '0');
    setEditNotes(entry.notes);
  };

  const commitEdit = (entry: WorkoutEntry) => {
    const colCount = Math.max(bundle.headers.length, entry.rawValues.length, 1);
    const updated: Array<string | number> = Array.from(
      { length: colCount },
      (_, i) => entry.rawValues[i] ?? ''
    );
    const m = bundle.mapping;

    const toNonNegative = (raw: string) => {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    const setsNum = toNonNegative(editSets);
    const repsNum = toNonNegative(editReps);
    const baseNum = toNonNegative(editBaseWeight);
    const microNum = hasBaseMicro ? toNonNegative(editMicroWeight) : 0;
    const totalNum = Math.round((baseNum + microNum) * 100) / 100;
    const volumeNum = Math.round(setsNum * repsNum * totalNum * 10) / 10;

    if (m.sets !== null && m.sets < updated.length) {
      updated[m.sets] = editSets.trim() === '' ? '' : setsNum;
    }
    if (m.reps !== null && m.reps < updated.length) {
      updated[m.reps] = editReps.trim() === '' ? '' : repsNum;
    }
    if (m.baseWeight !== null && m.baseWeight < updated.length) {
      updated[m.baseWeight] = editBaseWeight.trim() === '' ? '' : baseNum;
    }
    if (m.microWeight !== null && m.microWeight < updated.length) {
      updated[m.microWeight] = editMicroWeight.trim() === '' ? 0 : microNum;
    }
    if (m.weight !== null && m.weight < updated.length) {
      updated[m.weight] = totalNum;
    }
    if (m.totalVolume !== null && m.totalVolume < updated.length) {
      updated[m.totalVolume] = volumeNum;
    }
    // Keep notes strictly as literal string (valueInputOption=RAW prevents formula parsing)
    if (m.notes !== null && m.notes < updated.length) updated[m.notes] = editNotes.trim();

    const weightDesc = hasBaseMicro && microNum > 0
      ? `${baseNum} + ${microNum} = ${totalNum} ${entry.unit}`
      : `${totalNum} ${entry.unit}`;
    const summary = `${entry.exercise || session.sessionName}: ${editSets || '—'} sets × ${editReps || '—'} reps @ ${weightDesc}`;
    setEditingRow(null);
    onRequestUpdateRow(entry, updated, summary);
  };

  const primaryUnit = session.entries[0]?.unit || bundle.detectedUnit;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Workout details for ${session.sessionName}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-white dark:bg-[#161b22] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[88vh] flex flex-col animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-5 pt-4 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {session.hasRealDate ? session.dateDisplay : 'No date logged'}
              {session.duration ? ` · ${session.duration} min` : ''}
            </p>
            <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white truncate mt-0.5">
              {session.sessionName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-1">
              {session.entries.length} {session.entries.length === 1 ? 'exercise' : 'exercises'} ·{' '}
              {session.totalSets > 0 ? `${session.totalSets} sets · ` : ''}
              {session.totalVolume > 0
                ? `${session.totalVolume.toLocaleString()} ${primaryUnit} volume`
                : 'No volume calculated'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session details"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {session.entries.map((entry) => {
            const isEditing = editingRow === entry.rowNumber;
            const showMicro = entry.microWeight !== null && entry.microWeight > 0;

            return (
              <div key={entry.rowNumber} className="py-3.5">
                {isEditing ? (
                  <div className="space-y-3">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {entry.exercise || `Row ${entry.rowNumber}`}
                    </p>
                    <div className={`grid ${hasBaseMicro ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2`}>
                      {bundle.mapping.sets !== null && (
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                          <span>Sets</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={editSets}
                            onChange={(e) => setEditSets(e.target.value)}
                            className="w-full min-h-[42px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white"
                          />
                        </label>
                      )}
                      {bundle.mapping.reps !== null && (
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                          <span>Reps</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={editReps}
                            onChange={(e) => setEditReps(e.target.value)}
                            className="w-full min-h-[42px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white"
                          />
                        </label>
                      )}
                      {(bundle.mapping.weight !== null || bundle.mapping.baseWeight !== null) && (
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                          <span>{hasBaseMicro ? `Base (${entry.unit})` : `Weight (${entry.unit})`}</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            value={editBaseWeight}
                            onChange={(e) => setEditBaseWeight(e.target.value)}
                            className="w-full min-h-[42px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white"
                          />
                        </label>
                      )}
                      {hasBaseMicro && (
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                          <span>Micro ({entry.unit})</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            value={editMicroWeight}
                            onChange={(e) => setEditMicroWeight(e.target.value)}
                            className="w-full min-h-[42px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white"
                          />
                        </label>
                      )}
                    </div>
                    {bundle.mapping.notes !== null && (
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                        <span>Notes</span>
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                        />
                      </label>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingRow(null)}
                        className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => commitEdit(entry)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#c94112] hover:bg-[#b2380e] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Review update
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-slate-950 dark:text-white">
                          {entry.exercise || session.sessionName}
                        </p>
                        {(entry.equipment || entry.supersetGroup) && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {entry.equipment}
                            {entry.equipment && entry.supersetGroup ? ' · ' : ''}
                            {entry.supersetGroup ? `Superset ${entry.supersetGroup}` : ''}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400 font-mono-num">
                          Row {entry.rowNumber}
                        </span>
                      </div>
                      <p className="text-sm font-mono-num text-slate-700 dark:text-slate-300 mt-1">
                        {entry.sets !== null ? `${entry.sets} sets` : null}
                        {entry.sets !== null && entry.reps !== null ? ' × ' : null}
                        {entry.reps !== null ? `${entry.reps} reps` : null}
                        {entry.weight !== null
                          ? `${entry.sets !== null || entry.reps !== null ? ' · ' : ''}${entry.weight} ${entry.unit}`
                          : null}
                        {showMicro && entry.baseWeight !== null
                          ? ` (${entry.baseWeight} + ${entry.microWeight})`
                          : null}
                        {entry.rpe !== null ? ` · RPE ${entry.rpe}` : null}
                      </p>
                      {(entry.estimated1RM !== null || entry.volume > 0) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                          {entry.estimated1RM !== null
                            ? `Est. 1RM ${entry.estimated1RM} ${entry.unit}`
                            : null}
                          {entry.estimated1RM !== null && entry.volume > 0 ? ' · ' : null}
                          {entry.volume > 0 ? `Vol ${entry.volume.toLocaleString()} ${entry.unit}` : null}
                        </p>
                      )}
                      {entry.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                          {entry.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(entry)}
                        aria-label={`Edit row ${entry.rowNumber}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteRow(entry)}
                        aria-label={`Delete row ${entry.rowNumber}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-5 py-4 pb-safe border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <a
            href={safeExternalUrl(bundle.meta.spreadsheetUrl) || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            View in Sheets
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogSimilar(session);
            }}
            className="min-h-[44px] px-5 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-medium cursor-pointer whitespace-nowrap"
          >
            Repeat session
          </button>
        </div>
      </div>
    </div>
  );
}
