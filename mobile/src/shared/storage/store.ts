/**
 * Small persisted UI state (selections, saved jobs, profile edits) — same API and same key as the prototype
 * (frontend/js/utils/store.js). localStorage is the browser's on web and a SQLite-backed synchronous
 * implementation on iOS / Android (expo-sqlite/localStorage/install, imported in app/_layout.tsx).
 * Storage failures fall back to memory so the app keeps working.
 */
const KEY = 'kenno.ui.v1';
let memory: Record<string, unknown> = {};

function load(): Record<string, unknown> {
  try {
    const parsed = JSON.parse(globalThis.localStorage.getItem(KEY) ?? 'null') || {};
    // Purge any stale mock CV leftovers
    let dirty = false;
    if (
      parsed.cvImported &&
      (parsed.cvImported.name === 'Mon_CV.pdf' ||
        parsed.cvImported.name === 'CV_David_Ahouangbo.pdf' ||
        !parsed.cvImported.name)
    ) {
      delete parsed.cvImported;
      dirty = true;
    }
    if (parsed.mainCv === 'cv1' || parsed.mainCv === 'cv2' || parsed.mainCv === 'cv3') {
      delete parsed.mainCv;
      dirty = true;
    }
    if (Array.isArray(parsed.cvList)) {
      const cleanList = parsed.cvList.filter(
        (c: any) =>
          c &&
          c.id !== 'cv1' &&
          c.id !== 'cv2' &&
          c.id !== 'cv3' &&
          c.name !== 'Mon_CV.pdf' &&
          c.name !== 'CV_David_Ahouangbo.pdf' &&
          c.name !== 'CV_Alternance_IT.docx' &&
          c.name !== 'CV_International.pdf'
      );
      if (cleanList.length !== parsed.cvList.length) {
        parsed.cvList = cleanList;
        dirty = true;
      }
    }
    if (dirty) {
      try {
        globalThis.localStorage.setItem(KEY, JSON.stringify(parsed));
      } catch {
        /* ignore */
      }
    }
    return parsed;
  } catch {
    return memory;
  }
}

function persist(state: Record<string, unknown>) {
  memory = state;
  try {
    globalThis.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* memory only */
  }
}

export function get<T>(key: string, fallback: T): T {
  const state = load();
  return key in state ? (state[key] as T) : fallback;
}

export function set<T>(key: string, value: T): T {
  const state = load();
  state[key] = value;
  persist(state);
  return value;
}

export function toggleInList<T>(key: string, value: T, initial: T[] = []): T[] {
  const list = new Set(get<T[]>(key, initial));
  if (list.has(value)) list.delete(value);
  else list.add(value);
  return set(key, [...list]);
}

export function reset() {
  persist({});
}
