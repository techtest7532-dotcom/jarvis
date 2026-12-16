const hits = new Map<string, number[]>();

const MAX_KEYS = 5000;

export function rateLimit(
  key: string,
  limit = 15,
  windowMs = 60_000
): boolean {
  const now = Date.now();

  const safeKey = key.slice(0, 200);
  const recent = (hits.get(safeKey) ?? []).filter(
    (timestamp) => now - timestamp < windowMs
  );

  if (recent.length >= limit) {
    hits.set(safeKey, recent);
    return false;
  }

  recent.push(now);
  hits.set(safeKey, recent);

  if (hits.size > MAX_KEYS) {
    for (const [storedKey, timestamps] of hits) {
      const valid = timestamps.filter(
        (timestamp) => now - timestamp < windowMs
      );

      if (valid.length === 0) {
        hits.delete(storedKey);
      } else {
        hits.set(storedKey, valid);
      }

      if (hits.size <= MAX_KEYS) break;
    }
  }

  if (hits.size > MAX_KEYS) {
    const oldestKey = hits.keys().next().value;
    if (oldestKey) hits.delete(oldestKey);
  }

  return true;
}
