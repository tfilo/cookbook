/** The browser tab's sessionStorage; none on the server. */
export const tabStorage = (): Storage | undefined => (typeof window === 'undefined' ? undefined : window.sessionStorage);
