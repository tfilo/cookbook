import type { APIResponse, Page, Response } from '@playwright/test';
import { submitLogin } from './users';

/** A request body one byte larger than the app reads for a server function. */
export const TOO_LARGE = 2 * 1024 * 1024 + 1;

/** The server function call the login form made, with what a test changes in it to send it again. */
export type LoginCall = {
    answer: Response;
    url: string;
    /** The same function: TanStack Start decodes the path. */
    encodedUrl: string;
    /** A function that does not exist, as a page left open while a new version is deployed asks for. */
    unknownUrl: string;
    body: string;
    /** Makes the function fail unexpectedly: PostgreSQL refuses a null byte in a text. */
    failingBody: string;
    /** Sends the call again as the browser did, except for what is given; `site` is its Sec-Fetch-Site. */
    replay: (change: { url?: string; body?: string; site?: string }) => Promise<APIResponse>;
};

/** Submits the login form as `nobody`, who does not exist, and returns the call it made once it is answered. */
export async function captureLoginCall(page: Page): Promise<LoginCall> {
    const answered = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/_serverFn/'));
    await submitLogin(page, 'nobody');
    const answer = await answered;
    const url = answer.url();
    const body = answer.request().postData()!;
    const { 'content-type': contentType, 'x-tsr-serverfn': serverFn } = await answer.request().allHeaders();
    return {
        answer,
        url,
        encodedUrl: url.replace('/_serverFn/', '/%5FserverFn/'),
        unknownUrl: url.replace(/[0-9a-f]{64}/, '0'.repeat(64)),
        body,
        failingBody: body.replace('nobody', 'no\\u0000body'),
        replay: (change) =>
            page.request.post(change.url ?? url, {
                headers: { 'content-type': contentType, 'x-tsr-serverfn': serverFn, 'sec-fetch-site': change.site ?? 'same-origin' },
                data: change.body ?? body
            })
    };
}
