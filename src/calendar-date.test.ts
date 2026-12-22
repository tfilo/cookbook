import { describe, expect, it } from 'vitest';
import { addDays, addHours, secondsBetween } from './calendar-date';

describe('addDays', () => {
    it('adds and subtracts days across a leap day and the end of a year', () => {
        expect(addDays('2028-02-15T08:00:00', 30)).toBe('2028-03-16T08:00:00');
        expect(addDays('2027-01-20T10:00:00', -30)).toBe('2026-12-21T10:00:00');
        expect(addDays('2028-03-01T00:00:00', -1)).toBe('2028-02-29T00:00:00');
        expect(addDays('2100-03-01T00:00:00', -1)).toBe('2100-02-28T00:00:00');
        expect(addDays('2026-12-31T23:30:00', 1)).toBe('2027-01-01T23:30:00');
    });

    // ADR-0001: wall-clock time ignores daylight saving, so the next day is always at the same time.
    it('ignores daylight saving changes', () => {
        expect(addDays('2026-03-28T02:30:00', 1)).toBe('2026-03-29T02:30:00');
    });
});

describe('addHours', () => {
    it('adds and subtracts hours across midnight, month and year ends', () => {
        expect(addHours('2026-12-31T23:30:00', 24)).toBe('2027-01-01T23:30:00');
        expect(addHours('2026-02-28T12:00:00', 13)).toBe('2026-03-01T01:00:00');
        expect(addHours('2026-01-01T01:15:30', -2)).toBe('2025-12-31T23:15:30');
        expect(addHours('2026-01-03T05:00:00', -54)).toBe('2025-12-31T23:00:00');
    });

    // ADR-0001: wall-clock time ignores daylight saving, so 24 hours is always the next day at the same time.
    it('ignores daylight saving changes', () => {
        expect(addHours('2026-03-28T02:30:00', 24)).toBe('2026-03-29T02:30:00');
    });
});

describe('secondsBetween', () => {
    it('counts seconds forwards and backwards across midnight, a leap day and the end of a year', () => {
        expect(secondsBetween('2026-12-22T17:59:59', '2026-12-22T18:00:00')).toBe(1);
        expect(secondsBetween('2026-12-31T23:00:00', '2027-01-01T01:00:00')).toBe(7200);
        expect(secondsBetween('2028-02-28T18:00:00', '2028-03-01T18:00:00')).toBe(2 * 86_400);
        expect(secondsBetween('2026-12-22T18:00:00', '2026-12-22T17:00:00')).toBe(-3600);
        expect(secondsBetween('2026-12-22T18:00:00', '2026-12-22T18:00:00')).toBe(0);
    });

    // ADR-0001: wall-clock time ignores daylight saving, so a day is always 86 400 seconds.
    it('ignores daylight saving changes', () => {
        expect(secondsBetween('2026-03-28T18:00:00', '2026-03-29T18:00:00')).toBe(86_400);
    });
});

describe.each([
    ['addDays', (value: string) => addDays(value, 1)],
    ['addHours', (value: string) => addHours(value, 1)],
    ['secondsBetween from', (value: string) => secondsBetween(value, '2026-01-01T10:00:00')],
    ['secondsBetween to', (value: string) => secondsBetween('2026-01-01T10:00:00', value)]
])('%s', (_, add) => {
    it.each([
        '2026-02-30T10:00:00',
        '2026-13-01T10:00:00',
        '2026-01-01T25:00:00',
        '2026-01-01',
        '2026-01-01T10:00:00:00',
        '2026-01-01T10:00:00Z',
        'yesterday'
    ])('rejects the invalid date and time %s', (value) => {
        expect(() => add(value)).toThrow(`Expected a date and time as YYYY-MM-DDTHH:mm:ss, got "${value}"`);
    });
});
