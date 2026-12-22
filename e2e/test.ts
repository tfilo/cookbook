import { test as base, type Page } from '@playwright/test';
import { resetDatabase } from './database';
import { clearEmails } from './maildev';

export { expect } from '@playwright/test';

/** Playwright's `test`, with every test starting from an emptied database and an empty MailDev inbox. */
export const test = base.extend<{ freshStart: void }>({
    freshStart: [
        // Playwright reads a fixture's dependencies from its first parameter: this one has none.
        // eslint-disable-next-line no-empty-pattern
        async ({}, use) => {
            await resetDatabase();
            await clearEmails();
            await use();
        },
        { auto: true }
    ]
});

/** Picks `option` in the tope-ui Select with the test id `select`. */
export async function choose(page: Page, select: string, option: string) {
    await page.getByTestId(select).click();
    await page.getByTestId(`${select}_options`).getByText(option, { exact: true }).click();
}
