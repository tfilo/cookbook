import { isWallClockDateTime } from './calendar-date';

/**
 * Shows a wall-clock date and time `YYYY-MM-DDTHH:mm:ss` the Slovak way, to the minute: `21. 12. 2026 10:05`. Read as
 * text, without a `Date`, so the browser's time zone never shifts it (ADR-0001). An impossible or malformed value, such
 * as February 30, throws.
 */
export function formatDateTime(value: string): string {
    if (!isWallClockDateTime(value)) {
        throw new Error(`Expected a date and time as YYYY-MM-DDTHH:mm:ss, got "${value}"`);
    }
    const [date, time] = value.split('T');
    const [year, month, day] = date.split('-');
    return `${Number(day)}. ${Number(month)}. ${year} ${time.slice(0, 5)}`;
}
