import { useEffect, useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { ConfirmActionState } from '../types/workout';

interface ConfirmModalProps {
  state: ConfirmActionState | null;
  onCancel: () => void;
}

export function ConfirmModal({ state, onCancel }: ConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setSubmitting(false);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state, submitting, onCancel]);

  if (!state) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await state.onConfirm();
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#161b22] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[88vh] flex flex-col animate-sheet-up">
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                state.destructive
                  ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                  : 'bg-[#c94112]/10 dark:bg-[#f06435]/15 text-[#c94112] dark:text-[#f06435]'
              }`}
            >
              {state.destructive ? (
                <AlertTriangle className="w-4.5 h-4.5" />
              ) : (
                <CheckCircle2 className="w-4.5 h-4.5" />
              )}
            </div>
            <div>
              <h2
                id="confirm-modal-title"
                className="font-display text-base font-semibold text-slate-950 dark:text-white"
              >
                {state.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {state.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Close confirmation dialog"
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-3">
          {state.details && state.details.length > 0 && (
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
              {state.details.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-slate-400 select-none">·</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          )}

          {state.previewRows && state.previewRows.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-x-auto">
              <table className="w-full text-left text-xs">
                {state.previewHeaders && state.previewHeaders.length > 0 && (
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700/80">
                    <tr>
                      {state.previewHeaders.map((h, i) => (
                        <th
                          key={i}
                          className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
                        >
                          {h || `Col ${i + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {state.previewRows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-3 py-2 font-mono-num text-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          {cell || <span className="text-slate-300 dark:text-slate-600">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-4 pb-safe border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`min-h-[44px] px-5 rounded-xl text-sm font-medium text-white flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              state.destructive
                ? 'bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500'
                : 'bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435]'
            }`}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
