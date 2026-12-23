import { describe, expect, it } from 'vitest';
import { isIsoDate } from './brief-date.js';

describe('isIsoDate', () => {
  it('accepts a real date', () => {
    expect(isIsoDate('2026-12-17')).toBe(true);
  });

  it.each(['17-12-2026', '2026-12-17T00:00:00Z', '2026-13-01', '2026-02-30', ''])(
    'rejects %j',
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    },
  );
});
