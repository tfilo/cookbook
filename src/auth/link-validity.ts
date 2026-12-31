/**
 * How many hours each kind of emailed link works. This is the only place the times are set: the expiry of the stored
 * link, its email and the page text shown after it was sent all read them from here. Pages import this module too, so
 * it must not import server code.
 */
export const LINK_VALID_HOURS = {
    /** A link that verifies an email address: for Registration, and for a User changing their email. */
    verification: 24,
    /** "Zabudnuté heslo": the User has just asked for the link and is waiting for it. */
    'password-reset': 1,
    /** The first password of a User an Admin created: it waits longer because nobody expects it. */
    'user-created': 72
} as const;
