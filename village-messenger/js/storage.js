// storage.js — saves progress in localStorage. Every access is guarded
// because storage can be unavailable (private mode, blocked site data).

const KEY = 'village-messenger-progress-v1';
const DEFAULTS = { unlocked: 1, best: {}, muted: false };

export function loadProgress() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return structuredClone(DEFAULTS);
}

export function saveProgress(progress) {
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* ignore */ }
}
