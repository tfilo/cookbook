// Keeps the display on while a User cooks from a Recipe, with the browser's Screen Wake Lock. Nothing is stored: it is off
// whenever the app is loaded.
import { useEffect, useSyncExternalStore } from 'react';

/** The parts of the browser's WakeLockSentinel used here. */
type Lock = { release: () => Promise<void>; addEventListener: (type: 'release', listener: () => void) => void };

export type DisplayBrowser = {
    /** Asks the browser for a lock; it rejects when the device refuses, such as when its battery is low. */
    requestLock: () => Promise<Lock>;
    isVisible: () => boolean;
    /** Calls `listener` each time the page is hidden or shown again. */
    onVisibilityChange: (listener: () => void) => void;
};

/**
 * Keeps the display on between `turnOn` and `turnOff`. The browser ends the lock whenever the page is hidden, so it is
 * asked for a new one when the page is shown again.
 */
export function createDisplayKeeper(browser: DisplayBrowser) {
    const listeners = new Set<() => void>();
    /** Tells the User that the display may turn off after all; null while it is off. */
    let onFailure: (() => void) | null = null;
    let lock: Lock | null = null;
    /** Grows whenever an earlier request stops mattering, so its late answer is recognised. */
    let request = 0;

    const setOnFailure = (value: (() => void) | null) => {
        onFailure = value;
        listeners.forEach((listener) => listener());
    };

    /** Gives up the lock and any request still waiting for an answer. */
    const drop = () => {
        request++;
        const dropped = lock;
        lock = null;
        // One the browser has already ended is released without an error; there is nothing to do about any other.
        dropped?.release().catch(() => undefined);
    };

    const fail = () => {
        // Hidden pages get no lock: it is asked for again when the page is shown.
        if (!browser.isVisible()) {
            return;
        }
        const tell = onFailure;
        drop();
        setOnFailure(null);
        tell?.();
    };

    const acquire = async () => {
        drop();
        const current = request;
        try {
            const acquired = await browser.requestLock();
            if (current !== request) {
                await acquired.release();
                return;
            }
            lock = acquired;
            acquired.addEventListener('release', () => {
                if (lock === acquired) {
                    fail();
                }
            });
        } catch {
            if (current === request) {
                fail();
            }
        }
    };

    browser.onVisibilityChange(() => {
        if (onFailure === null) {
            return;
        }
        if (browser.isVisible()) {
            void acquire();
        } else {
            drop();
        }
    });

    return {
        isOn: () => onFailure !== null,
        /** `whenFailed` is called once if the device refuses to keep the display on, now or later; it is then off. */
        turnOn: (whenFailed: () => void) => {
            setOnFailure(whenFailed);
            void acquire();
        },
        turnOff: () => {
            drop();
            setOnFailure(null);
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        }
    };
}

/** None on the server, and in a browser that cannot keep the display on. */
const keeper =
    typeof window !== 'undefined' && 'wakeLock' in navigator
        ? createDisplayKeeper({
              requestLock: () => navigator.wakeLock.request('screen'),
              isVisible: () => document.visibilityState === 'visible',
              onVisibilityChange: (listener) => document.addEventListener('visibilitychange', listener)
          })
        : null;

const subscribe = (listener: () => void) => keeper?.subscribe(listener) ?? (() => undefined);

/** Whether the display is kept on, and turning it on and off. Not `supported` until the page has hydrated. */
export function useKeepDisplayOn() {
    const supported = useSyncExternalStore(
        subscribe,
        () => keeper !== null,
        () => false
    );
    const on = useSyncExternalStore(
        subscribe,
        () => keeper?.isOn() ?? false,
        () => false
    );
    return {
        supported,
        on,
        turnOn: (whenFailed: () => void) => keeper?.turnOn(whenFailed),
        turnOff: () => keeper?.turnOff()
    };
}

/** Lets the display turn off again when the User leaves the Recipe page, `onRecipe`, but not when they switch Recipes. */
export function useDisplayOffOnLeave(onRecipe: boolean) {
    useEffect(() => {
        if (onRecipe) {
            return () => keeper?.turnOff();
        }
    }, [onRecipe]);
}
