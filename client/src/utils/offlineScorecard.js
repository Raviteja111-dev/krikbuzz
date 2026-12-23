const STORAGE_KEY = 'krikbuzz.offline.matches.v1';

function getStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readOfflineMatches() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.matches) || parsed.matches.length === 0) {
      return null;
    }
    return {
      matches: parsed.matches.filter(
        (match) => match && typeof match === 'object' && typeof match.id === 'string',
      ),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : null,
    };
  } catch {
    return null;
  }
}

export function writeOfflineMatches(matches) {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (!Array.isArray(matches) || matches.length === 0) {
      storage.removeItem(STORAGE_KEY);
      return;
    }
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        savedAt: new Date().toISOString(),
        matches,
      }),
    );
  } catch {
    return;
  }
}

export function clearOfflineMatches() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}

export { STORAGE_KEY };
