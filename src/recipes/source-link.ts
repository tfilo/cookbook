/** A Source that is a web address: it starts with http:// or https://, in any letter case. */
const WEB_ADDRESS = /^https?:\/\//i;

/**
 * The web address a Source links to, or null when it is shown as plain text. A Source is a link only when, without the
 * spaces around it, it starts with `http://` or `https://` (any letter case) and parses as a URL, so no other scheme,
 * such as `javascript:`, ever becomes a link.
 */
export function sourceLink(source: string): string | null {
    const text = source.trim();
    return WEB_ADDRESS.test(text) && URL.canParse(text) ? text : null;
}
