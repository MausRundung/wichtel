import { DEFAULT_SETTINGS, cleanText, type GroupSettings } from '@wichteln/shared';

export function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

export function settingsOf(group: { settings: unknown }): GroupSettings {
  const parsed = parseJson<Partial<GroupSettings>>(group.settings, DEFAULT_SETTINGS);
  return {
    allowPairExchange: parsed.allowPairExchange ?? DEFAULT_SETTINGS.allowPairExchange,
  };
}

export function wishlistItemsOf(value: unknown): string[] {
  const parsed = parseJson<unknown>(value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .flatMap((entry) => (typeof entry === 'string' ? [cleanText(entry).slice(0, 200)] : []))
    .filter(Boolean)
    .slice(0, 3);
}

export function dateOnly(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const match = /^\d{4}-\d{2}-\d{2}/.exec(String(value));
  return match ? match[0] : null;
}
