import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { SheetDataBundle, WeightUnit } from '../types/workout';
import {
  computeSessionVolume,
  computeWeeklyVolume,
  formatCompactNumber,
  isSequentialSessionId,
} from '../lib/sheets';

interface ProgressViewProps {
  bundle: SheetDataBundle;
  preferredUnit: WeightUnit;
  darkMode: boolean;
}

type MetricKey = 'maxWeight' | 'estimated1RM' | 'volume';
type RangeKey = '1M' | '3M' | '6M' | '1Y' | 'ALL';

const RANGE_DAYS: Record<RangeKey, number | null> = {
  '1M': 30,
  '3M': 90,
  '6M': 180,
  '1Y': 365,
  ALL: null,
};

export function ProgressView({ bundle, preferredUnit, darkMode }: ProgressViewProps) {
  const { exercises, entries, sessions, exerciseRecords } = bundle;
  const [selectedExercise, setSelectedExercise] = useState<string>(exercises[0] || '');
  const [metric, setMetric] = useState<MetricKey>('maxWeight');
  const [range, setRange] = useState<RangeKey>('ALL');

  const activeExercise =
    exercises.includes(selectedExercise) ? selectedExercise : exercises[0] || '';

  const mostlyDated = useMemo(() => {
    if (sessions.length === 0) return false;
    const dated = sessions.filter((s) => s.hasRealDate).length;
    return dated >= Math.ceil(sessions.length * 0.5);
  }, [sessions]);

  const cutoffTs = useMemo(() => {
    if (!mostlyDated) return 0;
    const days = RANGE_DAYS[range];
    if (!days) return 0;
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }, [range, mostlyDated]);

  const exerciseSeries = useMemo(() => {
    if (!activeExercise) return [];
    const bySession = new Map<
      string,
      {
        key: string;
        label: string;
        rowOrder: number;
        maxWeight: number;
        estimated1RM: number;
        volume: number;
        setsReps: string;
        unit: string;
      }
    >();

    entries
      .filter(
        (e) =>
          e.exercise.toLowerCase() === activeExercise.toLowerCase() &&
          (cutoffTs === 0 || (e.hasRealDate && e.timestamp >= cutoffTs))
      )
      .sort((a, b) => a.rowNumber - b.rowNumber)
      .forEach((e) => {
        const isSeq = isSequentialSessionId(e.sessionName);
        const key = isSeq
          ? e.sessionName.toUpperCase()
          : e.hasRealDate
            ? e.dateIso
            : `row-${e.rowNumber}`;
        const label = isSeq
          ? e.sessionName.toUpperCase()
          : e.hasRealDate
            ? new Date(e.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
            : e.sessionName;

        const w = e.weight ?? 0;
        const e1rm = e.estimated1RM ?? 0;
        const current = bySession.get(key);
        const setsRepsLabel = `${e.sets ?? 1}×${e.reps ?? '—'}`;
        if (!current) {
          bySession.set(key, {
            key,
            label,
            rowOrder: e.rowNumber,
            maxWeight: w,
            estimated1RM: e1rm,
            volume: e.volume,
            setsReps: setsRepsLabel,
            unit: e.unit || preferredUnit,
          });
        } else {
          if (w >= current.maxWeight) {
            current.maxWeight = w;
            current.setsReps = setsRepsLabel;
          }
          if (e1rm > current.estimated1RM) current.estimated1RM = e1rm;
          current.volume = Math.round((current.volume + e.volume) * 10) / 10;
        }
      });

    return Array.from(bySession.values()).sort((a, b) => a.rowOrder - b.rowOrder);
  }, [activeExercise, entries, cutoffTs, preferredUnit]);

  const weeklyVolume = useMemo(() => {
    const filtered = cutoffTs === 0 ? sessions : sessions.filter((s) => s.hasRealDate && s.timestamp >= cutoffTs);
    return computeWeeklyVolume(filtered, 12);
  }, [sessions, cutoffTs]);

  const useSessionVolume = weeklyVolume.length < 3;
  const volumeChartData: Array<{ label: string; volume: number }> = useMemo(
    () =>
      useSessionVolume
        ? computeSessionVolume(sessions, 14).map((d) => ({ label: d.label, volume: d.volume }))
        : weeklyVolume.map((d) => ({ label: d.label, volume: d.volume })),
    [useSessionVolume, sessions, weeklyVolume]
  );

  // Use Equipment breakdown when sessions are sequential IDs (S01..S30), otherwise Split frequency
  const hasEquipment = useMemo(() => entries.some((e) => e.equipment.trim() !== ''), [entries]);
  const allSequential = useMemo(
    () => sessions.length > 0 && sessions.every((s) => isSequentialSessionId(s.sessionName)),
    [sessions]
  );

  const breakdownTitle =
    allSequential && hasEquipment ? 'Equipment mix' : 'Workout split frequency';
  const breakdownSub =
    allSequential && hasEquipment
      ? 'Logged exercise sets by equipment type'
      : 'Sessions completed by workout type';

  const breakdownData = useMemo(() => {
    const counts = new Map<string, number>();
    if (allSequential && hasEquipment) {
      entries.forEach((e) => {
        const label = e.equipment.trim() || 'Other';
        counts.set(label, (counts.get(label) || 0) + 1);
      });
    } else {
      const filtered =
        cutoffTs === 0 ? sessions : sessions.filter((s) => s.hasRealDate && s.timestamp >= cutoffTs);
      filtered.forEach((s) => {
        counts.set(s.sessionName, (counts.get(s.sessionName) || 0) + 1);
      });
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [allSequential, hasEquipment, entries, sessions, cutoffTs]);

  const activeRecord = exerciseRecords.find(
    (r) => r.exercise.toLowerCase() === activeExercise.toLowerCase()
  );

  const deltaStats = useMemo(() => {
    if (exerciseSeries.length < 2) return null;
    const first = exerciseSeries[0][metric];
    const last = exerciseSeries[exerciseSeries.length - 1][metric];
    const diff = Number((last - first).toFixed(1));
    const pct = first > 0 ? Math.round(((last - first) / first) * 100) : null;
    return { diff, pct };
  }, [exerciseSeries, metric]);

  const accentHex = darkMode ? '#f06435' : '#c94112';
  const secondaryHex = darkMode ? '#38bdf8' : '#0f172a';
  const gridColor = darkMode ? '#222834' : '#edf0f4';
  const tickColor = darkMode ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0e1116' : '#ffffff',
    borderColor: darkMode ? '#262d38' : '#e4e7ec',
    borderRadius: '12px',
    fontSize: '12px',
    color: darkMode ? '#f3f4f6' : '#0f172a',
  };

  if (sessions.length === 0) {
    return (
      <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-xl mx-auto mt-4">
        <TrendingUp className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
          Charts appear after your first workout
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
          Once you log sessions into “{bundle.sheetName}”, IronSheet will plot strength curves,
          estimated 1RM, volume, and personal records here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + time range control */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Progress charts
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Computed live from {bundle.entries.length} rows across {sessions.length} sessions in “{bundle.sheetName}”
          </p>
        </div>

        {mostlyDated && (
          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1 self-start sm:self-auto">
            {(['1M', '3M', '6M', '1Y', 'ALL'] as RangeKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  range === key
                    ? 'bg-white dark:bg-[#161b22] text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Exercise Progression Card */}
      {exercises.length > 0 && (
        <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="exercise-chart-select"
                className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
              >
                Exercise progression
              </label>
              <select
                id="exercise-chart-select"
                value={activeExercise}
                onChange={(e) => setSelectedExercise(e.target.value)}
                className="w-full sm:max-w-xs min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-950 dark:text-white"
              >
                {exercises.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start md:self-auto">
              {(
                [
                  ['maxWeight', 'Max weight'],
                  ['estimated1RM', 'Est. 1RM'],
                  ['volume', 'Volume'],
                ] as Array<[MetricKey, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMetric(key)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    metric === key
                      ? 'bg-white dark:bg-[#161b22] text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {activeRecord && (
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400 pb-1">
              <span>
                Best weight:{' '}
                <strong className="font-mono-num text-sm text-slate-950 dark:text-white">
                  {activeRecord.bestWeight} {activeRecord.bestWeightUnit}
                </strong>
              </span>
              {activeRecord.bestEstimated1RM > 0 && (
                <span>
                  Best est. 1RM:{' '}
                  <strong className="font-mono-num text-sm text-slate-950 dark:text-white">
                    {activeRecord.bestEstimated1RM} {activeRecord.bestWeightUnit}
                  </strong>
                </span>
              )}
              <span>
                Logged:{' '}
                <strong className="font-mono-num text-sm text-slate-950 dark:text-white">
                  {activeRecord.sessionCount}{' '}
                  {activeRecord.sessionCount === 1 ? 'session' : 'sessions'}
                </strong>
              </span>
              {deltaStats && (
                <span
                  className={`font-mono-num font-semibold ${
                    deltaStats.diff >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {deltaStats.diff >= 0 ? '+' : ''}
                  {deltaStats.diff} {activeRecord.bestWeightUnit}
                  {deltaStats.pct !== null
                    ? ` (${deltaStats.diff >= 0 ? '+' : ''}${deltaStats.pct}%)`
                    : ''}
                </span>
              )}
            </div>
          )}

          {exerciseSeries.length > 0 ? (
            <div className="h-64 sm:h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={exerciseSeries} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                  <defs>
                    <linearGradient id="strengthGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={accentHex} stopOpacity={0.26} />
                      <stop offset="95%" stopColor={accentHex} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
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
                    domain={['auto', 'auto']}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value, _name, item) => {
                      const unit = (item?.payload?.unit as string) || preferredUnit;
                      const labelMap: Record<MetricKey, string> = {
                        maxWeight: 'Max weight',
                        estimated1RM: 'Est. 1RM',
                        volume: 'Session volume',
                      };
                      const setsReps = item?.payload?.setsReps as string | undefined;
                      return [
                        `${Number(value).toLocaleString()} ${unit}${setsReps && metric !== 'volume' ? ` (${setsReps})` : ''}`,
                        labelMap[metric],
                      ];
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={metric}
                    stroke={accentHex}
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#strengthGrad)"
                    dot={{ r: 3.5, fill: accentHex, strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: accentHex }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              No entries for {activeExercise} in this range.
            </div>
          )}
        </section>
      )}

      {/* Volume + Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {useSessionVolume ? 'Volume by session' : 'Weekly training volume'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {useSessionVolume
                ? `Total tonnage (${preferredUnit}) across recent ${volumeChartData.length} sessions`
                : `Combined tonnage (${preferredUnit}) per calendar week`}
            </p>
          </div>
          {volumeChartData.length > 0 && volumeChartData.some((w) => w.volume > 0) ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={volumeChartData} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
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
                    contentStyle={tooltipStyle}
                    formatter={(value) => [
                      `${Number(value).toLocaleString()} ${preferredUnit}`,
                      'Volume',
                    ]}
                  />
                  <Bar dataKey="volume" fill={secondaryHex} radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              Log sets, reps, and weights to track tonnage.
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {breakdownTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{breakdownSub}</p>
          </div>
          {breakdownData.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={breakdownData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={92}
                    tick={{ fontSize: 11, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: darkMode ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)' }}
                    contentStyle={tooltipStyle}
                    formatter={(value) => [
                      `${value} ${allSequential && hasEquipment ? 'entries' : 'sessions'}`,
                      'Count',
                    ]}
                  />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={26}>
                    {breakdownData.map((item, idx) => (
                      <Cell
                        key={item.name}
                        fill={idx === 0 ? accentHex : darkMode ? '#475569' : '#64748b'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              No entries available.
            </div>
          )}
        </section>
      </div>

      {/* Personal Records Table */}
      {exerciseRecords.length > 0 && (
        <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Personal records
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap an exercise to inspect its chart above
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 dark:bg-slate-900/40 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="px-5 py-3 font-medium">Exercise</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Best weight</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Est. 1RM</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Sessions</th>
                  <th className="px-5 py-3 font-medium text-right whitespace-nowrap hidden sm:table-cell">
                    Last logged
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {exerciseRecords.map((rec) => {
                  const isSelected = rec.exercise.toLowerCase() === activeExercise.toLowerCase();
                  return (
                    <tr
                      key={rec.exercise}
                      onClick={() => setSelectedExercise(rec.exercise)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#c94112]/6 dark:bg-[#f06435]/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="font-medium text-slate-950 dark:text-white">
                          {rec.exercise}
                        </span>
                        {rec.equipment && (
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                            {rec.equipment}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {rec.bestWeight > 0 ? `${rec.bestWeight} ${rec.bestWeightUnit}` : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {rec.bestEstimated1RM > 0
                          ? `${rec.bestEstimated1RM} ${rec.bestWeightUnit}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-600 dark:text-slate-300">
                        {rec.sessionCount}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:table-cell">
                        {rec.lastDate}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
