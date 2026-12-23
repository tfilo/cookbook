import { describe, expect, it, vi } from 'vitest';
import { createDisplayKeeper } from './keep-display-on';

/** A browser whose locks and page visibility the test controls. */
function fakeBrowser() {
    let visible = true;
    let refuses = false;
    let visibilityListener = () => {};
    const held = new Set<() => void>();

    const requestLock = vi.fn(async () => {
        if (refuses || !visible) {
            throw new DOMException('Refused', 'NotAllowedError');
        }
        const released: (() => void)[] = [];
        const end = () => {
            if (held.delete(end)) {
                released.forEach((listener) => listener());
            }
        };
        held.add(end);
        return {
            release: async () => end(),
            addEventListener: (_type: 'release', listener: () => void) => void released.push(listener)
        };
    });
    const endLocks = () => [...held].forEach((end) => end());

    return {
        requestLock,
        isVisible: () => visible,
        onVisibilityChange: (listener: () => void) => {
            visibilityListener = listener;
        },
        heldLocks: () => held.size,
        /** The device ends the lock on its own. */
        endLocks,
        refuse: (value: boolean) => {
            refuses = value;
        },
        /** As browsers do, the locks end before the page is told that it is hidden. */
        hide: () => {
            visible = false;
            endLocks();
            visibilityListener();
        },
        show: () => {
            visible = true;
            visibilityListener();
        }
    };
}

/** Lets every answered request take effect. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function setUp() {
    const browser = fakeBrowser();
    return { browser, keeper: createDisplayKeeper(browser), failed: vi.fn() };
}

describe('createDisplayKeeper', () => {
    it('starts off', () => {
        const { browser, keeper } = setUp();
        expect(keeper.isOn()).toBe(false);
        expect(browser.requestLock).not.toHaveBeenCalled();
    });

    it('holds a lock from turning on to turning off, and tells its subscribers', async () => {
        const { browser, keeper, failed } = setUp();
        const changed = vi.fn();
        keeper.subscribe(changed);

        keeper.turnOn(failed);
        await settle();
        expect(keeper.isOn()).toBe(true);
        expect(browser.heldLocks()).toBe(1);
        expect(changed).toHaveBeenCalledTimes(1);

        keeper.turnOff();
        await settle();
        expect(keeper.isOn()).toBe(false);
        expect(browser.heldLocks()).toBe(0);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(failed).not.toHaveBeenCalled();
    });

    it('releases a lock that arrives after turning off', async () => {
        const { browser, keeper, failed } = setUp();
        keeper.turnOn(failed);
        keeper.turnOff();
        await settle();
        expect(keeper.isOn()).toBe(false);
        expect(browser.heldLocks()).toBe(0);
        expect(failed).not.toHaveBeenCalled();
    });

    it('takes a new lock when the page is shown again', async () => {
        const { browser, keeper, failed } = setUp();
        keeper.turnOn(failed);
        await settle();

        browser.hide();
        await settle();
        expect(keeper.isOn()).toBe(true);
        expect(browser.heldLocks()).toBe(0);

        browser.show();
        await settle();
        expect(keeper.isOn()).toBe(true);
        expect(browser.heldLocks()).toBe(1);
        expect(failed).not.toHaveBeenCalled();
    });

    it('takes no lock when the page is shown again after turning off', async () => {
        const { browser, keeper, failed } = setUp();
        keeper.turnOn(failed);
        await settle();
        keeper.turnOff();
        browser.hide();
        browser.show();
        await settle();
        expect(browser.requestLock).toHaveBeenCalledTimes(1);
    });

    it('stays on when the page is hidden before the lock arrives', async () => {
        const { browser, keeper, failed } = setUp();
        keeper.turnOn(failed);
        browser.hide();
        await settle();
        expect(browser.heldLocks()).toBe(0);
        browser.show();
        await settle();
        expect(keeper.isOn()).toBe(true);
        expect(browser.heldLocks()).toBe(1);
        expect(failed).not.toHaveBeenCalled();
    });

    it('turns off and says so when the device refuses, and can be turned on again', async () => {
        const { browser, keeper, failed } = setUp();
        browser.refuse(true);
        keeper.turnOn(failed);
        await settle();
        expect(keeper.isOn()).toBe(false);
        expect(failed).toHaveBeenCalledTimes(1);

        browser.refuse(false);
        keeper.turnOn(failed);
        await settle();
        expect(keeper.isOn()).toBe(true);
        expect(failed).toHaveBeenCalledTimes(1);
    });

    it('turns off and says so when the device refuses on return to the page', async () => {
        const { browser, keeper, failed } = setUp();
        keeper.turnOn(failed);
        await settle();
        browser.hide();
        browser.refuse(true);
        browser.show();
        await settle();
        expect(keeper.isOn()).toBe(false);
        expect(failed).toHaveBeenCalledTimes(1);
    });

    it('turns off and says so when the device ends the lock while the page is visible', async () => {
        const { browser, keeper, failed } = setUp();
        keeper.turnOn(failed);
        await settle();
        browser.endLocks();
        expect(keeper.isOn()).toBe(false);
        expect(failed).toHaveBeenCalledTimes(1);
    });
});
