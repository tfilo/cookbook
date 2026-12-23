import { definePlugin } from 'nitro';
import { COMMON_SECURITY_HEADERS } from '../security-headers';

// Nitro serves static files, and answers errors, without TanStack Start, so the headers are added to every response here.
// Content-Security-Policy needs the page's nonce: the root route sends it.
export default definePlugin((nitroApp) => {
    nitroApp.hooks.hook('response', (response) => {
        for (const [name, value] of Object.entries(COMMON_SECURITY_HEADERS)) {
            response.headers.set(name, value);
        }
    });
});
