import { expect, type Page } from '@playwright/test';
import type { NamedListKey } from '../src/named-lists/named-list-key';

/** On the page of the named list `list`, opens the item modal with `open`, types the name and saves it. */
export async function saveName(page: Page, list: NamedListKey, open: () => Promise<void>, name: string) {
    await open();
    await page.getByTestId(`${list}-name`).fill(name);
    await page.getByTestId(`${list}-modal_confirm`).click();
    await expect(page.getByTestId(`${list}-modal`)).toBeHidden();
}
