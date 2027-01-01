import { useMemo, useState } from 'react';
import { Search, ChevronRight, Plus } from 'lucide-react';
import { SheetDataBundle, WeightUnit, WorkoutSession } from '../types/workout';

interface HistoryViewProps {
  bundle: SheetDataBundle;
  preferredUnit: WeightUnit;
  onSelectSession: (session: WorkoutSession) => void;
  onOpenLog: () => void;
}

export function HistoryView({
  bundle,
  preferredUnit,
  onSelectSession,
  onOpenLog,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [activeSplit, setActiveSplit] = useState('ALL');

  const filteredSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bundle.sessions.filter((session) => {
      if (activeSplit !== 'ALL' && session.sessionName !== activeSplit) {
        return false;
      }
      if (!q) return true;
      return (
        session.sessionName.toLowerCase().includes(q) ||
        session.dateDisplay.toLowerCase().includes(q) ||
        session.dateIso.toLowerCase().includes(q) ||
        session.entries.some(
          (e) =>
            e.exercise.toLowerCase().includes(q) ||
            e.notes.toLowerCase().includes(q)
        )
      );
    });
  }, [bundle.sessions, query, activeSplit]);

  const splitFilters = bundle.splits.slice(0, 6);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Session history
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {filteredSessions.length} of {bundle.sessions.length} sessions · Tap any session to view or edit rows
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenLog}
          className="hidden sm:inline-flex min-h-[44px] px-4 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-medium items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Log session
        </button>
      </div>

      {/* Search + filter tabs */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by exercise, workout split, date, or note..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#c94112] dark:focus:border-[#f06435] focus:outline-none"
          />
        </div>

        {splitFilters.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setActiveSplit('ALL')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeSplit === 'ALL'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                  : 'bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              All workouts
            </button>
            {splitFilters.map((split) => (
              <button
                key={split}
                type="button"
                onClick={() => setActiveSplit(split)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeSplit === split
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {split}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Session rows */}
      {filteredSessions.length === 0 ? (
        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-white">
            No sessions match your filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Try clearing your search or switching back to all workouts.
          </p>
          {(query || activeSplit !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveSplit('ALL');
              }}
              className="mt-4 min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filteredSessions.map((session) => {
            const unit = session.entries[0]?.unit || preferredUnit;
            const previewExercises = session.uniqueExercises.slice(0, 3).join(', ');
            const extraCount = session.uniqueExercises.length - 3;

            return (
              <button
                key={session.id}
                type="button"
                onClick={() => onSelectSession(session)}
                className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                      {session.sessionName}
                    </h2>
                    {session.hasRealDate && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {session.dateDisplay}
                      </span>
                    )}
                  </div>
                  {previewExercises && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 truncate">
                      {previewExercises}
                      {extraCount > 0 ? ` +${extraCount} more` : ''}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-1">
                    {session.entries.length} {session.entries.length === 1 ? 'row' : 'rows'}
                    {session.totalSets > 0 ? ` · ${session.totalSets} sets` : ''}
                    {session.duration ? ` · ${session.duration} min` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {session.totalVolume > 0 && (
                    <div className="text-right">
                      <p className="text-sm font-mono-num font-semibold text-slate-900 dark:text-white">
                        {session.totalVolume.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {unit} vol
                      </p>
                    </div>
                  )}
                  <ChevronRight className="w-4.5 h-4.5 text-slate-400" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
