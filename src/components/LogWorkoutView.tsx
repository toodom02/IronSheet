import { useMemo, useState } from 'react';
import { Plus, Minus, Trash2, Check, ArrowRight } from 'lucide-react';
import {
  DraftExercise,
  SheetDataBundle,
  WeightUnit,
  WorkoutSession,
} from '../types/workout';
import { getNextSessionLabel, getTodayIso } from '../lib/sheets';
import { RestTimer } from './RestTimer';

interface LogWorkoutViewProps {
  bundle: SheetDataBundle;
  preferredUnit: WeightUnit;
  weightIncrement: number;
  initialRepeatSession: WorkoutSession | null;
  pendingSessionNames?: string[];
  onClearRepeatSession: () => void;
  onSubmitDraft: (payload: {
    dateIso: string;
    sessionName: string;
    exercises: DraftExercise[];
  }) => void;
}

const EQUIPMENT_OPTIONS = ['Machine', 'Dumbbell', 'Barbell', 'Cable', 'Bodyweight'];

function makeDraftExercise(unit: WeightUnit, seed?: Partial<DraftExercise>): DraftExercise {
  return {
    localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    exercise: seed?.exercise ?? '',
    equipment: seed?.equipment ?? 'Machine',
    sets: seed?.sets ?? 3,
    reps: seed?.reps ?? 10,
    baseWeight: seed?.baseWeight ?? 0,
    microWeight: seed?.microWeight ?? 0,
    unit: seed?.unit ?? unit,
    supersetGroup: seed?.supersetGroup ?? '',
    notes: seed?.notes ?? '',
  };
}

function getTotalWeight(item: DraftExercise, hasMicroCol: boolean): number {
  return Math.round((item.baseWeight + (hasMicroCol ? item.microWeight : 0)) * 100) / 100;
}

export function LogWorkoutView({
  bundle,
  preferredUnit,
  weightIncrement,
  initialRepeatSession,
  pendingSessionNames = [],
  onClearRepeatSession,
  onSubmitDraft,
}: LogWorkoutViewProps) {
  const nextSeqLabel = useMemo(
    () => getNextSessionLabel(bundle, pendingSessionNames),
    [bundle, pendingSessionNames]
  );
  const hasMicroCol = bundle.mapping.microWeight !== null;
  const hasEquipmentCol = bundle.mapping.equipment !== null;
  const hasSupersetCol = bundle.mapping.supersetGroup !== null;
  const hasExerciseCol = bundle.mapping.exercise !== null;

  const [dateIso, setDateIso] = useState(getTodayIso());
  const [sessionName, setSessionName] = useState(
    nextSeqLabel || initialRepeatSession?.sessionName || bundle.splits[0] || ''
  );
  const [exercises, setExercises] = useState<DraftExercise[]>(() => {
    if (initialRepeatSession && initialRepeatSession.entries.length > 0) {
      return initialRepeatSession.entries.map((entry) => {
        const normalizedUnit: WeightUnit =
          entry.unit === 'lb' ? 'lb' : entry.unit === 'kg' ? 'kg' : preferredUnit;
        return makeDraftExercise(normalizedUnit, {
          exercise: entry.exercise,
          equipment: entry.equipment || 'Machine',
          sets: entry.sets ?? 3,
          reps: entry.reps ?? 10,
          baseWeight: entry.baseWeight ?? entry.weight ?? 0,
          microWeight: entry.microWeight ?? 0,
          unit: normalizedUnit,
          supersetGroup: entry.supersetGroup || '',
        });
      });
    }
    return [makeDraftExercise(preferredUnit)];
  });
  const [formError, setFormError] = useState<string | null>(null);

  const recordLookup = useMemo(() => {
    const map = new Map<string, (typeof bundle.exerciseRecords)[number]>();
    bundle.exerciseRecords.forEach((rec) => {
      map.set(rec.exercise.toLowerCase(), rec);
    });
    return map;
  }, [bundle.exerciseRecords]);

  const updateExercise = (localId: string, patch: Partial<DraftExercise>) => {
    setExercises((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const applyPreviousWeight = (localId: string, exerciseName: string) => {
    const prev = recordLookup.get(exerciseName.trim().toLowerCase());
    if (!prev) return;
    updateExercise(localId, {
      ...(prev.equipment ? { equipment: prev.equipment } : {}),
      ...(prev.lastBaseWeight !== null || prev.lastWeight !== null
        ? {
            baseWeight: prev.lastBaseWeight ?? prev.lastWeight ?? 0,
            microWeight: prev.lastMicroWeight ?? 0,
          }
        : {}),
      ...(prev.lastSets !== null ? { sets: prev.lastSets } : {}),
      ...(prev.lastReps !== null ? { reps: prev.lastReps } : {}),
    });
  };

  const totalSessionVolume =
    Math.round(
      exercises.reduce(
        (sum, item) =>
          sum + (item.sets || 0) * (item.reps || 0) * getTotalWeight(item, hasMicroCol),
        0
      ) * 10
    ) / 10;

  const totalSets = exercises.reduce((sum, item) => sum + (item.sets || 0), 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (bundle.mapping.date !== null && !dateIso) {
      setFormError('Please select a workout date.');
      return;
    }

    if (hasExerciseCol && exercises.some((ex) => !ex.exercise.trim())) {
      setFormError('Please enter an exercise name for each row (or remove blank rows).');
      return;
    }

    onSubmitDraft({
      dateIso,
      sessionName: sessionName.trim() || nextSeqLabel || 'Workout Session',
      exercises,
    });
  };

  const suggestedSplits =
    bundle.splits.length > 0
      ? bundle.splits.slice(0, 6)
      : nextSeqLabel
        ? [nextSeqLabel]
        : ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full Body'];

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-5 max-w-3xl mx-auto pb-24 md:pb-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Log workout session
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Appends directly to “{bundle.sheetName}” in {bundle.meta.title}
            </p>
          </div>
          {initialRepeatSession && (
            <button
              type="button"
              onClick={() => {
                onClearRepeatSession();
                setExercises([makeDraftExercise(preferredUnit)]);
                setSessionName(nextSeqLabel || bundle.splits[0] || '');
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer self-start sm:self-auto min-h-[36px]"
            >
              Clear copied workout
            </button>
          )}
        </div>

        {/* Session meta */}
      <section className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          {bundle.mapping.date !== null && (
            <label className="sm:col-span-5 block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Date</span>
              <input
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                required
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-sm font-mono-num text-slate-900 dark:text-white focus:border-[#c94112] dark:focus:border-[#f06435] focus:outline-none"
              />
            </label>
          )}
          <label
            className={`${
              bundle.mapping.date !== null ? 'sm:col-span-7' : 'sm:col-span-12'
            } block space-y-1.5`}
          >
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {nextSeqLabel ? 'Session ID' : 'Workout / Split'}
            </span>
            <input
              type="text"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              placeholder={nextSeqLabel || 'e.g. Push, Upper A, Legs'}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#c94112] dark:focus:border-[#f06435] focus:outline-none"
            />
          </label>
        </div>

        {suggestedSplits.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            {suggestedSplits.map((split) => (
              <button
                key={split}
                type="button"
                onClick={() => setSessionName(split)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  sessionName === split
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {split}
              </button>
            ))}
          </div>
        )}
      </section>

      <datalist id="sheet-exercises-list">
        {bundle.exercises.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Exercise cards */}
      <div className="space-y-4">
        {exercises.map((item, idx) => {
          const prev = recordLookup.get(item.exercise.trim().toLowerCase());
          const totalWeight = getTotalWeight(item, hasMicroCol);
          const itemVol =
            Math.round((item.sets || 0) * (item.reps || 0) * totalWeight * 10) / 10;

          return (
            <section
              key={item.localId}
              className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Exercise {idx + 1}
                  {hasMicroCol ? ` · Total ${totalWeight} ${item.unit}` : ''}
                  {itemVol > 0 ? ` · ${itemVol.toLocaleString()} ${item.unit} vol` : ''}
                </span>
                {exercises.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setExercises((prevList) =>
                        prevList.filter((entry) => entry.localId !== item.localId)
                      )
                    }
                    aria-label={`Remove exercise ${idx + 1}`}
                    className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {hasExerciseCol && (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    list="sheet-exercises-list"
                    value={item.exercise}
                    onChange={(e) => updateExercise(item.localId, { exercise: e.target.value })}
                    placeholder="Exercise name (e.g. Chest Press, Seated Dip)"
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-sm font-medium text-slate-950 dark:text-white placeholder:text-slate-400 focus:border-[#c94112] dark:focus:border-[#f06435] focus:outline-none"
                  />
                  {prev && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-num">
                        Last ({prev.lastDate}): {prev.lastSets ?? '—'}×{prev.lastReps ?? '—'} @{' '}
                        {prev.lastWeight ?? '—'} {prev.bestWeightUnit} · PR: {prev.bestWeight}{' '}
                        {prev.bestWeightUnit}
                      </span>
                      <button
                        type="button"
                        onClick={() => applyPreviousWeight(item.localId, item.exercise)}
                        className="text-xs font-medium text-[#c94112] dark:text-[#f06435] hover:underline cursor-pointer min-h-[28px]"
                      >
                        Use last numbers
                      </button>
                    </div>
                  )}
                </div>
              )}

              {(hasEquipmentCol || hasSupersetCol) && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  {hasEquipmentCol && (
                    <div
                      className={`${
                        hasSupersetCol ? 'sm:col-span-8' : 'sm:col-span-12'
                      } flex items-center gap-1.5 overflow-x-auto no-scrollbar`}
                    >
                      {EQUIPMENT_OPTIONS.map((eq) => (
                        <button
                          key={eq}
                          type="button"
                          onClick={() => updateExercise(item.localId, { equipment: eq })}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            item.equipment === eq
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {eq}
                        </button>
                      ))}
                    </div>
                  )}
                  {hasSupersetCol && (
                    <label
                      className={`${
                        hasEquipmentCol ? 'sm:col-span-4' : 'sm:col-span-12'
                      } flex items-center gap-2`}
                    >
                      <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        Superset
                      </span>
                      <input
                        type="text"
                        maxLength={4}
                        value={item.supersetGroup}
                        onChange={(e) =>
                          updateExercise(item.localId, {
                            supersetGroup: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder="A"
                        className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-xs font-mono-num uppercase text-slate-900 dark:text-white"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Touch-friendly steppers */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Sets
                  </span>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0e1116] overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        updateExercise(item.localId, { sets: Math.max(1, item.sets - 1) })
                      }
                      aria-label="Decrease sets"
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={item.sets}
                      onChange={(e) =>
                        updateExercise(item.localId, { sets: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full min-h-[48px] text-center bg-transparent font-mono-num text-base font-semibold text-slate-950 dark:text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateExercise(item.localId, { sets: item.sets + 1 })}
                      aria-label="Increase sets"
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Reps
                  </span>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0e1116] overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        updateExercise(item.localId, { reps: Math.max(1, item.reps - 1) })
                      }
                      aria-label="Decrease reps"
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={item.reps}
                      onChange={(e) =>
                        updateExercise(item.localId, { reps: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full min-h-[48px] text-center bg-transparent font-mono-num text-base font-semibold text-slate-950 dark:text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateExercise(item.localId, { reps: item.reps + 1 })}
                      aria-label="Increase reps"
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {hasMicroCol ? 'Base weight' : 'Weight'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateExercise(item.localId, { unit: item.unit === 'kg' ? 'lb' : 'kg' })
                      }
                      className="text-[11px] font-mono-num font-medium text-[#c94112] dark:text-[#f06435] hover:underline cursor-pointer"
                    >
                      {item.unit}
                    </button>
                  </div>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0e1116] overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        updateExercise(item.localId, {
                          baseWeight: Math.max(
                            0,
                            Number((item.baseWeight - weightIncrement).toFixed(2))
                          ),
                        })
                      }
                      aria-label={`Decrease weight by ${weightIncrement}`}
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={item.baseWeight}
                      onChange={(e) =>
                        updateExercise(item.localId, {
                          baseWeight: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full min-h-[48px] text-center bg-transparent font-mono-num text-base font-semibold text-slate-950 dark:text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateExercise(item.localId, {
                          baseWeight: Number((item.baseWeight + weightIncrement).toFixed(2)),
                        })
                      }
                      aria-label={`Increase weight by ${weightIncrement}`}
                      className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {hasMicroCol && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Micro plates ({item.unit})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[0, 2.3, 4.6].map((micro) => (
                      <button
                        key={micro}
                        type="button"
                        onClick={() => updateExercise(item.localId, { microWeight: micro })}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-mono-num font-medium cursor-pointer transition-colors ${
                          item.microWeight === micro
                            ? 'bg-[#c94112] dark:bg-[#e55324] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {micro === 0 ? 'None' : `+${micro}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {bundle.mapping.notes !== null && (
                <label className="block space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Notes</span>
                  <input
                    type="text"
                    value={item.notes}
                    onChange={(e) => updateExercise(item.localId, { notes: e.target.value })}
                    placeholder="Form cues, mini plates, difficulty..."
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#0e1116] border border-slate-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                </label>
              )}
            </section>
          );
        })}

        {hasExerciseCol && (
          <button
            type="button"
            onClick={() =>
              setExercises((prev) => [...prev, makeDraftExercise(preferredUnit)])
            }
            className="w-full min-h-[48px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#161b22] hover:border-[#c94112] dark:hover:border-[#f06435] flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add another exercise
          </button>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
        >
          {formError}
        </div>
      )}

      {/* Summary & Submit */}
      <div className="bg-white dark:bg-[#161b22] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          <p className="font-mono-num text-sm font-semibold text-slate-950 dark:text-white">
            {exercises.length} {exercises.length === 1 ? 'row' : 'rows'} · {totalSets} sets
            {totalSessionVolume > 0
              ? ` · ${totalSessionVolume.toLocaleString()} ${preferredUnit}`
              : ''}
          </p>
          <p className="mt-0.5 flex items-center gap-1">
            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            You will preview exact rows before saving to Sheets
          </p>
        </div>
        <button
          type="submit"
          className="min-h-[48px] px-6 rounded-xl bg-[#c94112] hover:bg-[#b2380e] dark:bg-[#e55324] dark:hover:bg-[#f06435] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
        >
          Review &amp; save to sheet
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </form>

    <RestTimer />
    </>
  );
}
