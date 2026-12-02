import { describe, expect, it } from 'vitest';
import { wishlistItemsOf } from './json';

describe('wishlistItemsOf', () => {
  it('drops malformed entries and empty strings', () => {
    const items = wishlistItemsOf(['Socken', 42, '  ', null, 'Buch']);
    expect(items).toEqual(['Socken', 'Buch']);
  });

  it('cleans control characters and caps the list at three', () => {
    const input = Array.from({ length: 5 }, (_, index) => `Wunsch${index}\u0000`);
    const items = wishlistItemsOf(input);
    expect(items).toHaveLength(3);
    expect(items[0]).toBe('Wunsch0');
  });
});
