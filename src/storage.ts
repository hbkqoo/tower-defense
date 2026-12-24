/** Browsers can be told to block storage; every access then throws. The game works without it, it only forgets the settings. */
export const store = {
  get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } },
  /** false when nothing was stored */
  set(key: string, value: string): boolean { try { localStorage.setItem(key, value); return true; } catch { return false; } },
  remove(key: string): void { try { localStorage.removeItem(key); } catch { /* nothing was stored either */ } },
};
