export type WeightUnit = 'kg' | 'lb';

export type AppTab = 'overview' | 'history' | 'progress' | 'log';

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  index: number;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabMeta[];
}

export type MappedField =
  | 'date'
  | 'dateInput'
  | 'sessionName'
  | 'exercise'
  | 'equipment'
  | 'sets'
  | 'reps'
  | 'baseWeight'
  | 'microWeight'
  | 'weight'
  | 'totalVolume'
  | 'supersetGroup'
  | 'lastTimeRef'
  | 'unit'
  | 'rpe'
  | 'duration'
  | 'notes';

/** Maps each logical workout field to a 0-based column index, or null if unmapped. */
export type ColumnMapping = Record<MappedField, number | null>;

export interface SavedSheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetName: string;
  mapping?: ColumnMapping;
  preferredUnit?: WeightUnit;
  weightIncrement?: number;
}

export interface WorkoutEntry {
  /** 1-based row number in Google Sheets (row 1 is typically the header row). */
  rowNumber: number;
  /** Raw cell values exactly as read from the sheet. */
  rawValues: string[];
  /** Parsed ISO date string YYYY-MM-DD (best effort). */
  dateIso: string;
  /** Display date string from the sheet if unparseable or original. */
  dateDisplay: string;
  /** Sortable timestamp (ms) derived from dateIso (0 if undated). */
  timestamp: number;
  /** True when the row has an actual calendar date. */
  hasRealDate: boolean;
  sessionName: string;
  exercise: string;
  equipment: string;
  sets: number | null;
  reps: number | null;
  baseWeight: number | null;
  microWeight: number | null;
  weight: number | null;
  unit: string;
  supersetGroup: string;
  rpe: number | null;
  duration: number | null;
  notes: string;
  /** Computed volume = (sets ?? 1) * (reps ?? 0) * (weight ?? 0), or sheet value if present. */
  volume: number;
  /** Estimated 1RM using Epley formula when weight & reps exist. */
  estimated1RM: number | null;
}

export interface WorkoutSession {
  id: string;
  dateIso: string;
  dateDisplay: string;
  timestamp: number;
  hasRealDate: boolean;
  /** Order index based on row position so undated sessions (S01..S28) sort accurately. */
  orderIndex: number;
  sessionName: string;
  entries: WorkoutEntry[];
  totalSets: number;
  totalReps: number;
  totalVolume: number;
  duration: number | null;
  exerciseCount: number;
  uniqueExercises: string[];
}

export interface ExerciseRecord {
  exercise: string;
  equipment: string;
  bestWeight: number;
  bestWeightUnit: string;
  bestWeightReps: number | null;
  bestWeightDate: string;
  bestEstimated1RM: number;
  best1RMDate: string;
  totalVolume: number;
  sessionCount: number;
  lastDate: string;
  lastBaseWeight: number | null;
  lastMicroWeight: number | null;
  lastWeight: number | null;
  lastSets: number | null;
  lastReps: number | null;
}

export interface DraftExercise {
  localId: string;
  exercise: string;
  equipment: string;
  sets: number;
  reps: number;
  baseWeight: number;
  microWeight: number;
  weight: number;
  unit: WeightUnit;
  supersetGroup: string;
  rpe: string;
  notes: string;
  extraValues: Record<number, string>;
}

export interface SheetDataBundle {
  meta: SpreadsheetMeta;
  sheetName: string;
  headers: string[];
  headerRowIndex: number;
  mapping: ColumnMapping;
  rawRows: string[][];
  entries: WorkoutEntry[];
  sessions: WorkoutSession[];
  exercises: string[];
  splits: string[];
  exerciseRecords: ExerciseRecord[];
  /** Custom columns not mapped to any standard workout field. */
  extraColumns: { index: number; label: string }[];
  detectedUnit: WeightUnit;
}

export interface ConfirmActionState {
  title: string;
  description: string;
  details?: string[];
  previewRows?: string[][];
  previewHeaders?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}
