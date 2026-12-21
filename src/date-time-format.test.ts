import { expect, it } from 'vitest';
import { formatDateTime } from './date-time-format';

it.each([
    ['2026-12-21T10:05:00', '21. 12. 2026 10:05'],
    ['2026-01-02T00:00:59', '2. 1. 2026 00:00'],
    ['2027-07-31T23:59:00', '31. 7. 2027 23:59']
])('shows %s as %s, the Slovak way', (value, shown) => {
    expect(formatDateTime(value)).toBe(shown);
});
