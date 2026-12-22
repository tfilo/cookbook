import type { Email, EmailTemplates, Mailer } from '../src/mail/mailer.types';

/** The public base URL the tests' email links start with. */
export const APP_URL = 'https://cookbook.example.com';

/** A mailer that keeps every email it is asked to send, oldest first. */
export function createInMemoryMailer(): Mailer & { sent: Email[] } {
    const sent: Email[] = [];
    return {
        sent,
        send: async (email) => {
            sent.push(email);
        }
    };
}

/** An in-memory mailer, and the dependencies of a service that emails links through it. */
export function mailSetup() {
    const mailer = createInMemoryMailer();
    return { mailer, deps: { mailer, appUrl: APP_URL } };
}

/** The templates whose email carries a link with a token. */
type LinkTemplate = { [T in keyof EmailTemplates]: EmailTemplates[T] extends { link: string } ? T : never }[keyof EmailTemplates];

/** The link in `email`, failing the test if the email is not a `template` one. */
export function linkOf(email: Email | undefined, template: LinkTemplate): string {
    if (email?.template !== template || !('link' in email.variables)) {
        throw new Error(`Expected a ${template} email, got ${JSON.stringify(email)}`);
    }
    return email.variables.link;
}

/** The token in the link of `email`, failing the test if the email is not a `template` one. */
export function linkTokenOf(email: Email | undefined, template: LinkTemplate): string {
    return new URL(linkOf(email, template)).searchParams.get('token')!;
}
