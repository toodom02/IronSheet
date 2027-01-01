import { ChevronRight, Plus, ArrowUpRight, Calendar } from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SheetDataBundle, WeightUnit, WorkoutSession } from '../types/workout';
import {
  computeSessionVolume,
  computeWeeklyVolume,
  computeWeekStreak,
  formatCompactNumber,
} from '../lib/sheets';

interface OverviewViewProps {
  bundle: SheetDataBundle;
  preferredUnit: WeightUnit;
  darkMode: boolean;
  onSelectSession: (session: WorkoutSession) => void;
  onOpenLog: () => void;
  onOpenProgress: () => void;
  onOpenHistory: () => void;
}

export function OverviewView({
  bundle,
  preferredUnit,
  darkMode,
  onSelectSession,
  onOpenLog,
  onOpenProgress,
  onOpenHistory,
}: OverviewViewProps) {
  const { sessions, exerciseRecords } = bundle;
  const totalVolume = Math.round(sessions.reduce((acc, s) => acc + s.totalVolume, 0));
  const weekStreak = computeWeekStreak(sessions);
  const datedSessionsCount = sessions.filter((s) => s.hasRealDate).length;
  const weeklyData = computeWeeklyVolume(sessions, 8);
  const useSessionBars = weeklyData.length < 3;
  const chartData: Array<{ label: string; volume: number }> = useSessionBars
    ? computeSessionVolume(sessions, 10).map((d) => ({ label: d.label, volume: d.volume }))
    : weeklyData.map((d) => ({ label: d.label, volume: d.volume }));

  const recentSessions = sessions.slice(0, 6);
  const topPR = exerciseRecords.find((r) => r.bestWeight > 0) || null;
  const lastSession = sessions[0] || null;
  const avgSessionVolume =
    sessions.length > 0 ? Math.round(totalVolume / sessions.length) : 0;

  const accentHex = darkMode ? '#f06435' : '#c94112';
  const tickColor = darkMode ? '#94a3b8' : '#64748b';

  if (sessions.length === 0) {
    return (
      <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center max-w-2xl mx-auto mt-4">
        <Calendar className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          No workout sessions in “{bundle.sheetName}” yet
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
          Your spreadsheet is connected and ready. Add your first workout session to see your
          history and progress charts build automatically.
        </p>
        <button
          type="button"
          onClick={onOpenLog}
          className="mt-6 min-h-[48px] px-6 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Plus className="w-4.5 h-4.5" />
          Log first session
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header / last workout anchor */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bundle.meta.title} · {bundle.sheetName}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white mt-0.5">
            Training overview
          </h1>
        </div>
        {lastSession && (
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-right">
            Latest ·{' '}
            <span className="text-slate-900 dark:text-slate-200 font-medium">
              {lastSession.sessionName}
            </span>
            {lastSession.hasRealDate ? ` on ${lastSession.dateDisplay}` : ''}
          </p>
        )}
      </div>

      {/* KPI Strip — 2 cols mobile, 4 cols desktop */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total sessions</p>
          <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white mt-1.5">
            {sessions.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {bundle.entries.length} exercises logged
          </p>
        </div>

        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total volume</p>
          <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white mt-1.5">
            {formatCompactNumber(totalVolume)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {preferredUnit} lifted overall
          </p>
        </div>

        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {weekStreak > 0 && datedSessionsCount >= 4 ? 'Weekly streak' : 'Avg. per session'}
          </p>
          <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white mt-1.5">
            {weekStreak > 0 && datedSessionsCount >= 4
              ? `${weekStreak} ${weekStreak === 1 ? 'wk' : 'wks'}`
              : formatCompactNumber(avgSessionVolume)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {weekStreak > 0 && datedSessionsCount >= 4
              ? 'Consecutive active weeks'
              : `${preferredUnit} average tonnage`}
          </p>
        </div>

        <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Top logged lift</p>
          {topPR ? (
            <>
              <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-[#c94112] dark:text-[#f06435] mt-1.5">
                {topPR.bestWeight}{' '}
                <span className="text-base font-medium">{topPR.bestWeightUnit}</span>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                {topPR.exercise}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-400 mt-2">No weights recorded</p>
          )}
        </div>
      </section>

      {/* Main 2-column split on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Recent sessions */}
        <section className="lg:col-span-7 bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Recent sessions
            </h2>
            <button
              type="button"
              onClick={onOpenHistory}
              className="text-xs font-medium text-[#c94112] dark:text-[#f06435] hover:underline inline-flex items-center gap-0.5 min-h-[36px] cursor-pointer whitespace-nowrap"
            >
              View all
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentSessions.map((session) => {
              const unit = session.entries[0]?.unit || preferredUnit;
              return (
                <li key={session.id}>
                  <button
                    type="button"
                    onClick={() => onSelectSession(session)}
                    className="w-full min-h-[68px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                          {session.sessionName}
                        </p>
                        {session.hasRealDate && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                            {session.dateDisplay}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {session.uniqueExercises.slice(0, 3).join(', ')}
                        {session.uniqueExercises.length > 3
                          ? ` +${session.uniqueExercises.length - 3}`
                          : ''}
                        {session.totalSets > 0 ? ` · ${session.totalSets} sets` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {session.totalVolume > 0 && (
                        <span className="text-xs font-mono-num font-medium text-slate-700 dark:text-slate-300">
                          {session.totalVolume.toLocaleString()} {unit}
                        </span>
                      )}
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Session / weekly volume chart + quick CTA */}
        <div className="lg:col-span-5 space-y-4">
          <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                  {useSessionBars ? 'Volume by session' : 'Weekly volume'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {useSessionBars
                    ? `Last ${chartData.length} sessions (${preferredUnit})`
                    : `Total tonnage (${preferredUnit}) by week`}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenProgress}
                className="min-h-[36px] text-xs font-medium text-[#c94112] dark:text-[#f06435] hover:underline inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
              >
                Charts
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {chartData.length > 0 && chartData.some((w) => w.volume > 0) ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: tickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: tickColor }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactNumber(Number(v))}
                    />
                    <Tooltip
                      cursor={{ fill: darkMode ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)' }}
                      contentStyle={{
                        backgroundColor: darkMode ? '#0e1116' : '#ffffff',
                        borderColor: darkMode ? '#262d38' : '#e4e7ec',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: darkMode ? '#f3f4f6' : '#0f172a',
                      }}
                      formatter={(value) => [
                        `${Number(value).toLocaleString()} ${preferredUnit}`,
                        'Volume',
                      ]}
                    />
                    <Bar dataKey="volume" fill={accentHex} radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-44 flex items-center justify-center text-xs text-slate-400">
                Add weight &amp; rep entries to plot volume.
              </div>
            )}
          </section>

          <button
            type="button"
            onClick={onOpenLog}
            className="w-full min-h-[52px] px-5 rounded-2xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99]"
          >
            <Plus className="w-5 h-5" />
            Add workout session to sheet
          </button>
        </div>
      </div>
    </div>
  );
}
