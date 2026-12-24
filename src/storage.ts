/** What the browser refused to store (blocked or full): remembered until the page closes. */
const memory = new Map<string, string>();

/** Browsers can be told to block storage; every access then throws. The game works without it, it only forgets everything with the page. */
export const store = {
  get(key: string): string | null {
    if (memory.has(key)) return memory.get(key)!;
    try { return localStorage.getItem(key); } catch { return null; }
  },
  /** false when it will be gone with the page */
  set(key: string, value: string): boolean {
    try { localStorage.setItem(key, value); memory.delete(key); return true; } catch { memory.set(key, value); return false; }
  },
  remove(key: string): void {
    memory.delete(key);
    try { localStorage.removeItem(key); } catch { /* nothing was stored either */ }
  },
};
