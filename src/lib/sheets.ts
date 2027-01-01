import {
  ColumnMapping,
  DraftExercise,
  ExerciseRecord,
  MappedField,
  SheetDataBundle,
  SpreadsheetMeta,
  SpreadsheetSummary,
  WeightUnit,
  WorkoutEntry,
  WorkoutSession,
} from '../types/workout';
const DEFAULT_WORKOUT_HEADERS = [
  'Session',
  'Date',
  'Exercise',
  'Equipment',
  'Sets',
  'Reps',
  'Base Weight (kg)',
  'Micro Weight (kg)',
  'Superset Group',
  'Notes',
] as const;

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_BASE = 'https://www.googleapis.com/drive/v3/files';

export class AuthExpiredError extends Error {
  constructor(message = 'Your Google session has expired. Please sign in again.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

async function apiFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, { ...options, headers });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      message = errBody?.error?.message || message;
    } catch {
      // Keep fallback message
    }
    throw new SheetsApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

/** Extract a spreadsheet ID from a raw ID or full Google Sheets URL. */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

/** Quote a sheet tab name safely for A1 notation. */
export function quoteSheetName(sheetName: string): string {
  const escaped = sheetName.replace(/'/g, "''");
  return `'${escaped}'`;
}

/** Convert a 0-based column index to A1 column letters (0 -> A, 25 -> Z, 26 -> AA). */
export function columnIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

/** List spreadsheets accessible in the user's Google Drive using metadata scope. */
export async function listUserSpreadsheets(
  token: string,
  query?: string
): Promise<SpreadsheetSummary[]> {
  const escapedQuery = query
    ?.trim()
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
  let q = "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false";
  if (escapedQuery) {
    q += ` and name contains '${escapedQuery}'`;
  }

  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '40',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await apiFetch<{ files?: SpreadsheetSummary[] }>(
    `${DRIVE_BASE}?${params.toString()}`,
    token
  );
  return data.files || [];
}

/** Open the native Google Drive Picker restricted to Google Sheets (no developer key required). */
export function openGooglePicker(token: string): Promise<SpreadsheetSummary | null> {
  return new Promise((resolve, reject) => {
    const win = window as unknown as {
      gapi?: {
        load: (name: string, cb: { callback: () => void; onerror: () => void }) => void;
      };
      google?: {
        picker: {
          PickerBuilder: new () => {
            addView: (view: unknown) => unknown;
            setOAuthToken: (t: string) => unknown;
            setCallback: (cb: (data: { action: string; docs?: Array<{ id: string; name: string; url?: string }> }) => void) => unknown;
            setOrigin: (origin: string) => unknown;
            setTitle: (title: string) => unknown;
            build: () => { setVisible: (v: boolean) => void };
          };
          DocsView: new (viewId: string) => {
            setIncludeFolders: (b: boolean) => unknown;
            setMimeTypes: (m: string) => unknown;
          };
          ViewId: { SPREADSHEETS: string };
          Action: { PICKED: string; CANCEL: string };
        };
      };
    };

    if (!win.gapi) {
      reject(
        new Error(
          'Google Picker is still loading. Try selecting from the list below or pasting the sheet link.'
        )
      );
      return;
    }

    const showPicker = () => {
      try {
        const pickerOrigin =
          window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
            ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
            : window.location.origin;

        const view = new win.google!.picker.DocsView(win.google!.picker.ViewId.SPREADSHEETS);
        view.setMimeTypes('application/vnd.google-apps.spreadsheet');

        const builder = new win.google!.picker.PickerBuilder();
        builder.addView(view);
        builder.setOAuthToken(token);
        builder.setOrigin(pickerOrigin);
        builder.setTitle('Select your gym workout spreadsheet');
        builder.setCallback((data) => {
          if (data.action === win.google!.picker.Action.PICKED && data.docs?.[0]) {
            const doc = data.docs[0];
            resolve({
              id: doc.id,
              name: doc.name,
              webViewLink: doc.url,
            });
          } else if (data.action === win.google!.picker.Action.CANCEL) {
            resolve(null);
          }
        });
        const picker = builder.build();
        picker.setVisible(true);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Could not open Google Picker.'));
      }
    };

    if (win.google?.picker) {
      showPicker();
    } else {
      win.gapi.load('picker', {
        callback: showPicker,
        onerror: () => reject(new Error('Could not load Google Picker.')),
      });
    }
  });
}

/** Fetch spreadsheet metadata including real sheet tab titles (never assumes "Sheet1"). */
export async function fetchSpreadsheetMeta(
  spreadsheetId: string,
  token: string
): Promise<SpreadsheetMeta> {
  const fields =
    'spreadsheetId,spreadsheetUrl,properties.title,sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))';
  const data = await apiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties: {
        sheetId: number;
        title: string;
        index: number;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent(fields)}`,
    token
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets || [])
      .map((s) => ({
        sheetId: s.properties.sheetId,
        title: s.properties.title,
        index: s.properties.index,
        rowCount: s.properties.gridProperties?.rowCount ?? 1000,
        columnCount: s.properties.gridProperties?.columnCount ?? 26,
      }))
      .sort((a, b) => a.index - b.index),
  };
}

/** Pick the best default tab likely containing workout data. */
export function pickBestWorkoutTab(meta: SpreadsheetMeta): string {
  const keywords = ['workout', 'log', 'gym', 'session', 'training', 'lift', 'exercise', 'history'];
  const match = meta.sheets.find((s) =>
    keywords.some((kw) => s.title.toLowerCase().includes(kw))
  );
  return match?.title || meta.sheets[0]?.title || '';
}

/** Allow only http(s) URLs for external anchors. */
export function safeExternalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Create a clean new Gym Workout Log spreadsheet matching the 10-column raw input schema. */
export async function createWorkoutSpreadsheet(
  token: string,
  title = 'Gym Workout Log',
  defaultUnit: WeightUnit = 'kg'
): Promise<SpreadsheetMeta> {
  const headers =
    defaultUnit === 'kg'
      ? [...DEFAULT_WORKOUT_HEADERS]
      : DEFAULT_WORKOUT_HEADERS.map((h) => h.replace('(kg)', '(lb)'));

  const body = {
    properties: { title },
    sheets: [
      {
        properties: {
          title: 'Workouts',
          gridProperties: { frozenRowCount: 1 },
        },
        data: [
          {
            startRow: 0,
            startColumn: 0,
            rowData: [
              {
                values: headers.map((label) => ({
                  userEnteredValue: { stringValue: label },
                  userEnteredFormat: {
                    textFormat: { bold: true },
                    backgroundColor: { red: 0.94, green: 0.95, blue: 0.97 },
                  },
                })),
              },
            ],
          },
        ],
      },
    ],
  };

  const created = await apiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties: {
        sheetId: number;
        title: string;
        index: number;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(SHEETS_BASE, token, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: (created.sheets || []).map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      index: s.properties.index,
      rowCount: s.properties.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties.gridProperties?.columnCount ?? 26,
    })),
  };
}

/** Auto-detect column indices from header labels, supporting both streamlined 10-column and legacy 14-column gym schemas. */
export function detectColumnMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map((h) => h.trim().toLowerCase().replace(/[_-]+/g, ' '));
  const used = new Set<number>();

  const findIndex = (exact: string[], partial: string[]): number | null => {
    for (let i = 0; i < normalized.length; i++) {
      if (used.has(i)) continue;
      if (exact.includes(normalized[i])) {
        used.add(i);
        return i;
      }
    }
    for (let i = 0; i < normalized.length; i++) {
      if (used.has(i) || !normalized[i]) continue;
      if (partial.some((p) => normalized[i].includes(p))) {
        used.add(i);
        return i;
      }
    }
    return null;
  };

  return {
    dateInput: findIndex(['date (input)', 'date input', 'input date'], ['date (input)', 'date input']),
    date: findIndex(
      ['session date', 'date', 'day', 'workout date', 'timestamp'],
      ['session date', 'date', 'timestamp', 'when']
    ),
    sessionName: findIndex(
      ['session', 'workout', 'split', 'routine', 'program', 'workout type', 'session name', 'focus', 'day type', 'muscle group', 'category'],
      ['session', 'workout', 'split', 'routine', 'focus', 'muscle']
    ),
    exercise: findIndex(
      ['exercise', 'movement', 'lift', 'exercise name', 'activity', 'name'],
      ['exercise', 'movement', 'lift', 'activity']
    ),
    equipment: findIndex(
      ['equipment', 'gear', 'machine', 'modality', 'apparatus', 'implement'],
      ['equipment', 'modality']
    ),
    sets: findIndex(['sets', 'set', 'total sets', '# sets', 'num sets', 'rounds'], ['set']),
    reps: findIndex(['reps', 'rep', 'repetitions', 'total reps', '# reps'], ['rep']),
    baseWeight: findIndex(
      ['base weight (kg)', 'base weight (lb)', 'base weight (lbs)', 'base weight'],
      ['base weight']
    ),
    microWeight: findIndex(
      ['micro weight (kg)', 'micro weight (lb)', 'micro weight (lbs)', 'micro weight', 'micro', 'mini weight'],
      ['micro weight', 'micro', 'mini']
    ),
    weight: findIndex(
      [
        'total weight (kg)',
        'total weight (lb)',
        'total weight (lbs)',
        'total weight',
        'weight',
        'load',
        'weight kg',
        'weight lb',
        'weight lbs',
        'weight (kg)',
        'weight (lb)',
        'weight (lbs)',
        'kg',
        'lbs',
        'lb',
      ],
      ['total weight', 'weight', 'load', 'kg', 'lbs', 'resistance']
    ),
    totalVolume: findIndex(
      ['total volume (kg)', 'total volume (lb)', 'total volume (lbs)', 'total volume', 'volume (kg)', 'volume (lb)', 'volume'],
      ['total volume', 'volume']
    ),
    supersetGroup: findIndex(
      ['superset group', 'superset', 'ss group', 'group', 'circuit'],
      ['superset']
    ),
    lastTimeRef: findIndex(
      ['last time (ref)', 'last time', 'previous', 'prev ref'],
      ['last time', 'prev ref']
    ),
    unit: findIndex(['unit', 'units', 'kg/lb', 'kg/lbs'], ['unit']),
    rpe: findIndex(['rpe', 'effort', 'rir', 'intensity', 'difficulty'], ['rpe', 'effort', 'intensity']),
    duration: findIndex(
      ['duration', 'duration min', 'duration (min)', 'duration (mins)', 'time', 'minutes', 'mins'],
      ['duration', 'minute', 'min']
    ),
    notes: findIndex(['notes', 'note', 'comments', 'comment', 'remarks', 'memo'], ['note', 'comment', 'remark']),
  };
}

export function detectUnitFromHeaders(headers: string[], mapping: ColumnMapping): WeightUnit {
  const candidates = [mapping.weight, mapping.baseWeight, mapping.totalVolume];
  for (const idx of candidates) {
    if (idx !== null) {
      const label = (headers[idx] || '').toLowerCase();
      if (/\blbs?\b|\bpounds?\b/.test(label)) return 'lb';
      if (/\bkg\b|\bkilos?\b|\bkilograms?\b/.test(label)) return 'kg';
    }
  }
  return 'kg';
}

function parseNumeric(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.trim().replace(/,/g, '');
  if (!cleaned) return null;
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function parseUnitFromWeight(val: string | undefined): string {
  if (!val) return '';
  if (/\blbs?\b/i.test(val)) return 'lb';
  if (/\bkg\b/i.test(val)) return 'kg';
  return '';
}

function toIsoDateString(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Robust parser for YYYY-MM-DD, MM/DD/YYYY, DD/MM/YYYY, "Jan 4, 2027", etc. */
export function parseSheetDate(raw: string): {
  dateIso: string;
  dateDisplay: string;
  timestamp: number;
  hasRealDate: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { dateIso: '', dateDisplay: 'Undated', timestamp: 0, hasRealDate: false };
  }

  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(y, m - 1, d);
      return {
        dateIso: toIsoDateString(y, m, d),
        dateDisplay: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
        timestamp: dt.getTime(),
        hasRealDate: true,
      };
    }
  }

  const slashMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) y += 2000;
    const m = a > 12 ? b : a;
    const d = a > 12 ? a : b;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(y, m - 1, d);
      return {
        dateIso: toIsoDateString(y, m, d),
        dateDisplay: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
        timestamp: dt.getTime(),
        hasRealDate: true,
      };
    }
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    return {
      dateIso: toIsoDateString(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()),
      dateDisplay: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
      timestamp: dt.getTime(),
      hasRealDate: true,
    };
  }

  return { dateIso: trimmed, dateDisplay: trimmed, timestamp: 0, hasRealDate: false };
}

export function getTodayIso(): string {
  const now = new Date();
  return toIsoDateString(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Epley estimated 1-rep max formula. */
export function computeE1RM(weight: number | null, reps: number | null): number | null {
  if (!weight || weight <= 0 || !reps || reps <= 0) return null;
  if (reps === 1) return weight;
  if (reps > 30) return null;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export function isSequentialSessionId(name: string): boolean {
  return /^S\d+$/i.test(name.trim());
}

function parseSessionNumber(name: string): number | null {
  const match = name.trim().match(/^S(\d+)$/i);
  return match ? Number(match[1]) : null;
}

/** Suggest the next sequential session label (e.g. "S31" after "S30"), including any queued offline names. */
export function getNextSessionLabel(
  bundle: SheetDataBundle,
  extraSessionNames: string[] = []
): string | null {
  let maxNum = 0;
  let padLen = 2;
  const allNames = [...bundle.sessions.map((s) => s.sessionName), ...extraSessionNames];
  for (const name of allNames) {
    const match = name.trim().match(/^S(\d+)$/i);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
      if (match[1].length > padLen) padLen = match[1].length;
    }
  }
  if (maxNum === 0) return null;
  return `S${String(maxNum + 1).padStart(padLen, '0')}`;
}

/** Read full sheet data and parse into normalized entries, sessions, and PR stats. */
export async function loadWorkoutSheet(
  spreadsheetId: string,
  sheetName: string,
  token: string,
  customMapping?: ColumnMapping
): Promise<SheetDataBundle> {
  const meta = await fetchSpreadsheetMeta(spreadsheetId, token);
  const resolvedSheetName =
    meta.sheets.find((s) => s.title === sheetName)?.title || pickBestWorkoutTab(meta);

  if (!resolvedSheetName) {
    throw new SheetsApiError('This spreadsheet has no tabs yet.', 400);
  }

  const range = `${quoteSheetName(resolvedSheetName)}!A1:Z5000`;
  const response = await apiFetch<{ values?: string[][] }>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
    token
  );

  const values = response.values || [];
  let headerRowIndex = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i].some((cell) => (cell || '').trim() !== '')) {
      headerRowIndex = i;
      break;
    }
  }

  const headers = values[headerRowIndex] ? [...values[headerRowIndex]] : [];
  const dataRows = values.slice(headerRowIndex + 1);

  const autoMapping = detectColumnMapping(headers);
  const mapping: ColumnMapping = customMapping
    ? { ...autoMapping, ...customMapping }
    : autoMapping;

  const detectedUnit = detectUnitFromHeaders(headers, mapping);

  const mappedIndices = new Set<number>(
    Object.values(mapping).filter((v): v is number => v !== null)
  );
  const extraColumns = headers
    .map((label, index) => ({
      index,
      label: (label || '').trim() || `Column ${columnIndexToLetter(index)}`,
    }))
    .filter((c) => !mappedIndices.has(c.index));

  const entries: WorkoutEntry[] = [];
  dataRows.forEach((row, idx) => {
    const isEmpty = !row || row.every((cell) => (cell || '').trim() === '');
    if (isEmpty) return;

    const rowNumber = headerRowIndex + 2 + idx;
    const get = (field: MappedField) => {
      const col = mapping[field];
      return col !== null && col < row.length ? (row[col] || '').trim() : '';
    };

    const rawDate = get('date') || get('dateInput');
    const parsedDate = parseSheetDate(rawDate);
    const sessionName = get('sessionName') || 'Workout Session';
    const exercise = get('exercise');
    const equipment = get('equipment');
    const sets = parseNumeric(get('sets'));
    const reps = parseNumeric(get('reps'));
    const baseWeight = parseNumeric(get('baseWeight'));
    const microWeight = parseNumeric(get('microWeight'));
    const rawTotalWeight = get('weight');
    let weight = parseNumeric(rawTotalWeight);
    if (weight === null && baseWeight !== null) {
      weight = Math.round((baseWeight + (microWeight ?? 0)) * 100) / 100;
    }
    const unit = get('unit') || parseUnitFromWeight(rawTotalWeight) || detectedUnit;
    const supersetGroup = get('supersetGroup');
    const rpe = parseNumeric(get('rpe'));
    const duration = parseNumeric(get('duration'));
    const notes = get('notes');

    const sheetVolume = parseNumeric(get('totalVolume'));
    const effectiveSets = sets && sets > 0 ? sets : 1;
    const computedVolume =
      weight && weight > 0 && reps && reps > 0
        ? Math.round(effectiveSets * reps * weight * 10) / 10
        : 0;
    const volume = sheetVolume !== null && sheetVolume > 0 ? sheetVolume : computedVolume;
    const estimated1RM = computeE1RM(weight, reps);

    entries.push({
      rowNumber,
      rawValues: row.map((c) => c ?? ''),
      dateIso: parsedDate.dateIso,
      dateDisplay: parsedDate.dateDisplay,
      timestamp: parsedDate.timestamp,
      hasRealDate: parsedDate.hasRealDate,
      sessionName,
      exercise,
      equipment,
      sets,
      reps,
      baseWeight,
      microWeight,
      weight,
      unit,
      supersetGroup,
      rpe,
      duration,
      notes,
      volume,
      estimated1RM,
    });
  });

  // Group entries into sessions. If sessionName is sequential (e.g. "S01".."S30"), group strictly by sessionName!
  const sessionMap = new Map<string, WorkoutSession>();
  entries.forEach((entry) => {
    const seq = isSequentialSessionId(entry.sessionName);
    const key = seq
      ? `seq__${entry.sessionName.toUpperCase()}`
      : `${entry.dateIso || `row-${entry.rowNumber}`}__${entry.sessionName.toLowerCase()}`;
    const existing = sessionMap.get(key);
    if (!existing) {
      sessionMap.set(key, {
        id: key,
        dateIso: entry.dateIso,
        dateDisplay: entry.hasRealDate ? entry.dateDisplay : entry.sessionName,
        timestamp: entry.timestamp,
        hasRealDate: entry.hasRealDate,
        orderIndex: parseSessionNumber(entry.sessionName) ?? entry.rowNumber,
        sessionName: entry.sessionName,
        entries: [entry],
        totalSets: entry.sets ?? 0,
        totalReps: (entry.sets ?? 1) * (entry.reps ?? 0),
        totalVolume: entry.volume,
        duration: entry.duration,
        exerciseCount: entry.exercise ? 1 : 0,
        uniqueExercises: entry.exercise ? [entry.exercise] : [],
      });
    } else {
      existing.entries.push(entry);
      if (!existing.hasRealDate && entry.hasRealDate) {
        existing.dateIso = entry.dateIso;
        existing.dateDisplay = entry.dateDisplay;
        existing.timestamp = entry.timestamp;
        existing.hasRealDate = true;
      }
      existing.totalSets += entry.sets ?? 0;
      existing.totalReps += (entry.sets ?? 1) * (entry.reps ?? 0);
      existing.totalVolume = Math.round((existing.totalVolume + entry.volume) * 10) / 10;
      if (entry.duration && (!existing.duration || entry.duration > existing.duration)) {
        existing.duration = entry.duration;
      }
      if (entry.exercise) {
        existing.exerciseCount += 1;
        if (!existing.uniqueExercises.includes(entry.exercise)) {
          existing.uniqueExercises.push(entry.exercise);
        }
      }
    }
  });

  const allSessions = Array.from(sessionMap.values());
  const allSequential =
    allSessions.length > 0 && allSessions.every((s) => isSequentialSessionId(s.sessionName));

  // Newest first: use sequential order (S30 -> S01) if sequential IDs, else real date + orderIndex fallback
  const sessions = allSessions.sort((a, b) => {
    if (allSequential) return b.orderIndex - a.orderIndex;
    if (a.hasRealDate && b.hasRealDate && a.timestamp !== b.timestamp) {
      return b.timestamp - a.timestamp;
    }
    return b.orderIndex - a.orderIndex;
  });

  // Unique exercises & splits sorted by frequency
  const exerciseCounts = new Map<string, number>();
  const splitCounts = new Map<string, number>();
  entries.forEach((e) => {
    if (e.exercise) exerciseCounts.set(e.exercise, (exerciseCounts.get(e.exercise) || 0) + 1);
    if (e.sessionName && !isSequentialSessionId(e.sessionName)) {
      splitCounts.set(e.sessionName, (splitCounts.get(e.sessionName) || 0) + 1);
    }
  });

  const exercises = Array.from(exerciseCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);

  const splits = Array.from(splitCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);

  // Compute Personal Records per exercise in true chronological row order
  const recordMap = new Map<
    string,
    ExerciseRecord & { sessionKeys: Set<string>; lastRow: number }
  >();
  const chronoEntries = [...entries].sort((a, b) => a.rowNumber - b.rowNumber);

  chronoEntries.forEach((entry) => {
    if (!entry.exercise) return;
    const key = entry.exercise.toLowerCase();
    const sKey = isSequentialSessionId(entry.sessionName)
      ? entry.sessionName.toUpperCase()
      : entry.dateIso || String(entry.rowNumber);
    const displayLabel = entry.hasRealDate ? entry.dateDisplay : entry.sessionName;
    const current = recordMap.get(key);
    const weight = entry.weight ?? 0;
    const e1rm = entry.estimated1RM ?? 0;

    if (!current) {
      recordMap.set(key, {
        exercise: entry.exercise,
        equipment: entry.equipment,
        bestWeight: weight,
        bestWeightUnit: entry.unit || detectedUnit,
        bestWeightReps: entry.reps,
        bestWeightDate: displayLabel,
        bestEstimated1RM: e1rm,
        best1RMDate: displayLabel,
        totalVolume: entry.volume,
        sessionCount: 1,
        lastDate: displayLabel,
        lastBaseWeight: entry.baseWeight,
        lastMicroWeight: entry.microWeight,
        lastWeight: entry.weight,
        lastSets: entry.sets,
        lastReps: entry.reps,
        sessionKeys: new Set([sKey]),
        lastRow: entry.rowNumber,
      });
    } else {
      current.totalVolume = Math.round((current.totalVolume + entry.volume) * 10) / 10;
      current.sessionKeys.add(sKey);
      current.sessionCount = current.sessionKeys.size;
      if (entry.equipment) current.equipment = entry.equipment;
      if (weight > current.bestWeight) {
        current.bestWeight = weight;
        current.bestWeightUnit = entry.unit || detectedUnit;
        current.bestWeightReps = entry.reps;
        current.bestWeightDate = displayLabel;
      }
      if (e1rm > current.bestEstimated1RM) {
        current.bestEstimated1RM = e1rm;
        current.best1RMDate = displayLabel;
      }
      if (entry.rowNumber >= current.lastRow) {
        current.lastRow = entry.rowNumber;
        current.lastDate = displayLabel;
        current.lastBaseWeight = entry.baseWeight;
        current.lastMicroWeight = entry.microWeight;
        current.lastWeight = entry.weight;
        current.lastSets = entry.sets;
        current.lastReps = entry.reps;
      }
    }
  });

  const exerciseRecords: ExerciseRecord[] = Array.from(recordMap.values())
    .map(({ sessionKeys: _sk, lastRow: _lr, ...rec }) => rec)
    .sort((a, b) => b.sessionCount - a.sessionCount || b.bestWeight - a.bestWeight);

  return {
    meta,
    sheetName: resolvedSheetName,
    headers,
    headerRowIndex,
    mapping,
    rawRows: dataRows,
    entries,
    sessions,
    exercises,
    splits,
    exerciseRecords,
    extraColumns,
    detectedUnit,
  };
}

/** Build ordered row arrays matching the exact spreadsheet columns using raw values. */
export function buildAppendRows(
  bundle: SheetDataBundle,
  payload: {
    dateIso: string;
    sessionName: string;
    duration: string;
    exercises: DraftExercise[];
  }
): Array<Array<string | number>> {
  const { headers, mapping } = bundle;
  const colCount = Math.max(headers.length, 1);

  const hasBaseMicro = mapping.baseWeight !== null && mapping.microWeight !== null;

  return payload.exercises.map((item, idx) => {
    const row: Array<string | number> = Array.from({ length: colCount }, () => '');
    const set = (field: MappedField, value: string | number | null | undefined) => {
      const col = mapping[field];
      if (col !== null && col >= 0 && col < row.length) {
        row[col] = value === null || value === undefined ? '' : value;
      }
    };

    const totalWeight = hasBaseMicro
      ? Math.round((item.baseWeight + item.microWeight) * 100) / 100
      : item.weight;
    const totalVolume = Math.round(item.sets * item.reps * totalWeight * 10) / 10;

    set('sessionName', payload.sessionName.trim());
    // Put Date (Input) only on the first row of the session, mirroring the user's spreadsheet convention
    if (mapping.dateInput !== null && idx === 0) {
      set('dateInput', payload.dateIso);
    }
    set('date', payload.dateIso);
    set('exercise', item.exercise.trim());
    set('equipment', item.equipment.trim());
    set('sets', item.sets);
    set('reps', item.reps);
    set('baseWeight', hasBaseMicro ? item.baseWeight : item.weight);
    set('microWeight', hasBaseMicro ? item.microWeight : 0);
    set('weight', totalWeight);
    set('totalVolume', totalVolume);
    set('supersetGroup', item.supersetGroup.trim().toUpperCase());
    set('unit', item.unit);
    if (item.rpe.trim() !== '') {
      const n = Number(item.rpe.trim());
      set('rpe', Number.isFinite(n) ? n : item.rpe.trim());
    }
    if (payload.duration.trim() !== '') {
      const n = Number(payload.duration.trim());
      set('duration', Number.isFinite(n) ? n : payload.duration.trim());
    }
    set('notes', item.notes.trim());

    Object.entries(item.extraValues).forEach(([colIdxStr, val]) => {
      const col = Number(colIdxStr);
      if (Number.isInteger(col) && col >= 0 && col < row.length) {
        row[col] = val.trim();
      }
    });

    return row;
  });
}

/** Append one or more workout rows to the Google Sheets workout table using RAW mode so text notes never parse as formulas. */
export async function appendWorkoutRows(
  spreadsheetId: string,
  sheetName: string,
  rows: Array<Array<string | number>>,
  token: string
): Promise<void> {
  const colEnd = columnIndexToLetter(Math.max((rows[0]?.length || 1) - 1, 0));
  const range = `${quoteSheetName(sheetName)}!A:${colEnd}`;
  const url = `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;

  await apiFetch(url, token, {
    method: 'POST',
    body: JSON.stringify({ values: rows }),
  });
}

/** Update a single existing row in Google Sheets using RAW mode so text notes never parse as formulas. */
export async function updateWorkoutRow(
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  values: Array<string | number>,
  token: string
): Promise<void> {
  const colEnd = columnIndexToLetter(Math.max(values.length - 1, 0));
  const range = `${quoteSheetName(sheetName)}!A${rowNumber}:${colEnd}${rowNumber}`;
  const url = `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;

  await apiFetch(url, token, {
    method: 'PUT',
    body: JSON.stringify({ values: [values] }),
  });
}

/** Permanently delete a row from a sheet tab using batchUpdate deleteDimension. */
export async function deleteWorkoutRow(
  spreadsheetId: string,
  sheetId: number,
  rowNumber: number,
  token: string
): Promise<void> {
  await apiFetch(`${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        },
      ],
    }),
  });
}

function getWeekStartMonday(date: Date): Date {
  const diff = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - diff);
}

/** Compute weekly total volume bars sorted chronologically (for dated spreadsheets). */
export function computeWeeklyVolume(sessions: WorkoutSession[], maxWeeks = 10) {
  const map = new Map<
    string,
    { weekStart: number; label: string; volume: number; sessions: number }
  >();

  sessions.forEach((s) => {
    if (!s.hasRealDate || s.timestamp < 100000000000) return;
    const monday = getWeekStartMonday(new Date(s.timestamp));
    const key = toIsoDateString(monday.getFullYear(), monday.getMonth() + 1, monday.getDate());
    const label = monday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { weekStart: monday.getTime(), label, volume: s.totalVolume, sessions: 1 });
    } else {
      existing.volume = Math.round((existing.volume + s.totalVolume) * 10) / 10;
      existing.sessions += 1;
    }
  });

  return Array.from(map.values())
    .sort((a, b) => a.weekStart - b.weekStart)
    .slice(-maxWeeks);
}

/** Compute per-session volume bars (chronological order, great for S01–S30 sequential logs). */
export function computeSessionVolume(sessions: WorkoutSession[], maxSessions = 14) {
  return [...sessions]
    .reverse() // oldest -> newest
    .slice(-maxSessions)
    .map((s) => ({
      label: s.sessionName,
      sublabel: s.hasRealDate ? s.dateDisplay : s.sessionName,
      volume: Math.round(s.totalVolume * 10) / 10,
      sets: s.totalSets,
    }));
}

/** Compute consecutive active-week streak from session dates. */
export function computeWeekStreak(sessions: WorkoutSession[]): number {
  const weekKeys = new Set<string>();
  sessions.forEach((s) => {
    if (!s.hasRealDate || s.timestamp < 100000000000) return;
    const monday = getWeekStartMonday(new Date(s.timestamp));
    weekKeys.add(toIsoDateString(monday.getFullYear(), monday.getMonth() + 1, monday.getDate()));
  });

  if (weekKeys.size === 0) return 0;
  const cursor = getWeekStartMonday(new Date());

  let streak = 0;
  const thisKey = toIsoDateString(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate());
  if (!weekKeys.has(thisKey)) {
    cursor.setDate(cursor.getDate() - 7);
  }
  while (true) {
    const key = toIsoDateString(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate());
    if (!weekKeys.has(key)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString();
}
