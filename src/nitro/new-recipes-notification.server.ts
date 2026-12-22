import { definePlugin } from 'nitro';
import { addDays, secondsBetween } from '../calendar-date';
import { getEnv } from '../config/env.server';
import { getMailDeps } from '../mail/mailer.server';
import { nextNotificationAt, sendNewRecipesNotifications } from '../notifications/new-recipes-notification.server';
import { wallClockNow } from '../wall-clock';

// Sends the New recipes notification inside the app's server, every day at NEW_RECIPES_NOTIFICATION_TIME, so production
// needs no separate job. The app runs as a single instance; a day the server is down at that time sends nothing.
export default definePlugin((nitroApp) => {
    const time = getEnv().newRecipesNotificationTime;
    let timer: ReturnType<typeof setTimeout> | undefined;

    /** Waits until `at`, sends the notification for the day that ends then, and schedules the next day's. */
    const schedule = (at: string) => {
        // One second more, because the wall clock is read in whole seconds: the timer never fires before `at`, so no
        // Recipe can still be added with a time before it.
        const delayMs = (Math.max(0, secondsBetween(wallClockNow(), at)) + 1) * 1000;
        timer = setTimeout(() => {
            // The next day follows from `at`, not from the clock, so each day's Recipes are counted exactly once.
            void sendNewRecipesNotifications(getMailDeps(), at)
                .catch((error: unknown) => console.error('Could not send the New recipes notification', error))
                .finally(() => schedule(addDays(at, 1)));
        }, delayMs);
        // A pending notification must not keep the process alive.
        timer.unref();
    };

    schedule(nextNotificationAt(wallClockNow(), time));
    nitroApp.hooks.hook('close', () => clearTimeout(timer));
});
