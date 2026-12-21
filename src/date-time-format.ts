const WALL_CLOCK_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}$/;

/**
 * Shows a wall-clock date and time `YYYY-MM-DDTHH:mm:ss` the Slovak way, to the minute: `21. 12. 2026 10:05`. Read as
 * text, without a `Date`, so the browser's time zone never shifts it (ADR-0001).
 */
export function formatDateTime(value: string): string {
    const match = WALL_CLOCK_DATE_TIME.exec(value);
    if (!match) {
        throw new Error(`Expected a date and time as YYYY-MM-DDTHH:mm:ss, got "${value}"`);
    }
    const [year, month, day, hours, minutes] = match.slice(1);
    return `${Number(day)}. ${Number(month)}. ${year} ${hours}:${minutes}`;
}
