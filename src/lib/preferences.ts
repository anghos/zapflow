export function readOrvilaPreference(key: string): string | null {
  const existing = localStorage.getItem(key);
  if (existing !== null) return existing;

  const legacyKey = key.replace(/^orvila(?=[_-])/, 'zapflow');
  const legacyValue = localStorage.getItem(legacyKey);
  if (legacyValue !== null) {
    localStorage.setItem(key, legacyValue);
    localStorage.removeItem(legacyKey);
  }
  return legacyValue;
}
