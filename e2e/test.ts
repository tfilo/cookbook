import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';

export { expect } from '@playwright/test';

/**
 * Playwright's `test`, with every test starting from an emptied database and an empty MailDev inbox, and failing when
 * the browser reports a Content Security Policy violation in any page of any context.
 */
export const test = base.extend<{ freshStart: void; noPolicyViolations: void; expectedViolation: RegExp | null }>({
    // The violation a test causes on purpose, set with `test.use`.
    expectedViolation: [null, { option: true }],
    freshStart: [
        // Playwright reads a fixture's dependencies from its first parameter: this one has none.
        // eslint-disable-next-line no-empty-pattern
        async ({}, use) => {
            await resetDatabase();
            await clearEmails();
            await use();
        },
        { auto: true }
    ],
    noPolicyViolations: [
        async ({ browser, expectedViolation }, use) => {
            const violations: string[] = [];
            const watch = (context: BrowserContext) =>
                context.on('console', (message) => {
                    const text = message.text();
                    if (text.includes('Content Security Policy') && !expectedViolation?.test(text)) {
                        violations.push(`${message.page()?.url()}: ${text}`);
                    }
                });
            browser.contexts().forEach(watch);
            browser.on('context', watch);
            await use();
            browser.off('context', watch);
            expect(violations).toEqual([]);
        },
        { auto: true }
    ]
});

/** Picks `option` in the tope-ui Select with the test id `select`. */
export async function choose(page: Page, select: string, option: string) {
    await page.getByTestId(select).click();
    await page.getByTestId(`${select}_options`).getByText(option, { exact: true }).click();
}
