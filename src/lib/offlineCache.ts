import { SheetDataBundle } from '../types/workout';

const CACHE_PREFIX = 'ironsheet_bundle_cache_v1_';
const QUEUE_PREFIX = 'ironsheet_offline_queue_v1_';

export interface CachedSheetSnapshot {
  savedAt: string;
  bundle: SheetDataBundle;
}

export interface PendingWorkoutMutation {
  id: string;
  createdAt: string;
  spreadsheetId: string;
  sheetName: string;
  sessionName: string;
  dateIso: string;
  rows: Array<Array<string | number>>;
  summary: string;
}

/** Persist the parsed workout snapshot locally for offline gym viewing (never stores OAuth tokens). */
export function saveCachedSheetBundle(bundle: SheetDataBundle): void {
  try {
    const key = `${CACHE_PREFIX}${bundle.meta.spreadsheetId}`;
    const snapshot: CachedSheetSnapshot = {
      savedAt: new Date().toISOString(),
      bundle,
    };
    window.localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedSheetBundle(spreadsheetId: string): CachedSheetSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${spreadsheetId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSheetSnapshot;
    return parsed?.bundle?.meta?.spreadsheetId ? parsed : null;
  } catch {
    return null;
  }
}

export function loadPendingWorkouts(spreadsheetId: string): PendingWorkoutMutation[] {
  try {
    const raw = window.localStorage.getItem(`${QUEUE_PREFIX}${spreadsheetId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingWorkoutMutation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueuePendingWorkout(
  spreadsheetId: string,
  item: Omit<PendingWorkoutMutation, 'id' | 'createdAt' | 'spreadsheetId'>
): PendingWorkoutMutation[] {
  const existing = loadPendingWorkouts(spreadsheetId);
  const next: PendingWorkoutMutation[] = [
    ...existing,
    {
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      spreadsheetId,
    },
  ];
  try {
    window.localStorage.setItem(`${QUEUE_PREFIX}${spreadsheetId}`, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function removePendingWorkout(
  spreadsheetId: string,
  id: string
): PendingWorkoutMutation[] {
  const next = loadPendingWorkouts(spreadsheetId).filter((w) => w.id !== id);
  try {
    if (next.length === 0) {
      window.localStorage.removeItem(`${QUEUE_PREFIX}${spreadsheetId}`);
    } else {
      window.localStorage.setItem(`${QUEUE_PREFIX}${spreadsheetId}`, JSON.stringify(next));
    }
  } catch {
    // Ignore quota errors
  }
  return next;
}
