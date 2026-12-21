import { expect, it } from 'vitest';
import { formatDateTime } from './date-time-format';

it.each([
    ['2026-12-21T10:05:00', '21. 12. 2026 10:05'],
    ['2026-01-02T00:00:59', '2. 1. 2026 00:00'],
    ['2028-02-29T23:59:00', '29. 2. 2028 23:59']
])('shows %s as %s, the Slovak way', (value, shown) => {
    expect(formatDateTime(value)).toBe(shown);
});

it.each([
    ['February 30', '2026-02-30T10:00:00'],
    ['February 29 of a common year', '2027-02-29T10:00:00'],
    ['month 13', '2026-13-01T10:00:00'],
    ['day 32', '2026-12-32T10:00:00'],
    ['hour 25', '2026-12-21T25:00:00'],
    ['minute 60', '2026-12-21T10:60:00'],
    ['missing seconds', '2026-12-21T10:05'],
    ['a date only', '2026-12-21'],
    ['a space instead of T', '2026-12-21 10:05:00'],
    ['a time zone', '2026-12-21T10:05:00Z'],
    ['milliseconds', '2026-12-21T10:05:00.000'],
    ['the Slovak format', '21. 12. 2026 10:05'],
    ['nothing', '']
])('refuses %s', (_, value) => {
    expect(() => formatDateTime(value)).toThrow(`Expected a date and time as YYYY-MM-DDTHH:mm:ss, got "${value}"`);
});
