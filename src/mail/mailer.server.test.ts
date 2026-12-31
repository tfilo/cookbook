import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { smtpServerCertificate, startSmtpServer, type TestSmtpServer } from '../../test/smtp-server';
import { createSmtpMailer, renderEmail } from './mailer.server';
import type { Email } from './mailer.types';

/** The first href in the HTML, with character references decoded as a browser or mail client would. */
function firstHref(html: string): string | undefined {
    return /href="([^"]*)"/
        .exec(html)?.[1]
        .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
        .replaceAll('&amp;', '&');
}

describe('renderEmail', () => {
    it('renders the Slovak verification email, with a Slovak subject and the link as a clickable address', () => {
        const link = 'https://cookbook.example.com/register/verify?token=abc_DEF-123';

        const rendered = renderEmail({
            to: 'jana@example.com',
            template: 'registration-verification',
            variables: { link, validHours: 24 }
        });

        expect(rendered.subject).toBe('Overenie e-mailovej adresy');
        expect(firstHref(rendered.html)).toBe(link);
        expect(rendered.html).toContain('Odkaz platí 24 hodín a dá sa použiť iba raz.');
        expect(rendered.html).toMatch(/^<!DOCTYPE html>/);
    });

    it('escapes variables, so they cannot inject markup', () => {
        const rendered = renderEmail({
            to: 'jana@example.com',
            template: 'registration-verification',
            variables: { link: 'https://x.example/"><script>alert(1)</script>', validHours: 24 }
        });

        expect(rendered.html).not.toContain('<script>');
        expect(rendered.html).toContain('&lt;script&gt;');
    });
});

describe('renderEmail for an address that already belongs to a User', () => {
    it('renders the Slovak notice with a login link', () => {
        const loginLink = 'https://cookbook.example.com/login';

        const rendered = renderEmail({ to: 'jana@example.com', template: 'registration-user-exists', variables: { loginLink } });

        expect(rendered.subject).toBe('K vašej adrese už existuje účet');
        expect(firstHref(rendered.html)).toBe(loginLink);
        expect(rendered.html).toMatch(/^<!DOCTYPE html>/);
    });
});

describe('renderEmail for Approval', () => {
    it('renders the Slovak notice to Admins, naming the Pending User and linking to Používatelia', () => {
        const usersLink = 'https://cookbook.example.com/users';

        const rendered = renderEmail({
            to: 'jana@example.com',
            template: 'user-pending',
            variables: { username: 'peter', email: 'peter@example.com', usersLink }
        });

        expect(rendered.subject).toBe('Nový účet čaká na schválenie');
        expect(firstHref(rendered.html)).toBe(usersLink);
        expect(rendered.html).toContain('peter@example.com');
        expect(rendered.html).toContain('<strong>peter</strong>');
    });

    it('renders the Slovak "User approved" email with a login link', () => {
        const loginLink = 'https://cookbook.example.com/login';

        const rendered = renderEmail({
            to: 'peter@example.com',
            template: 'user-approved',
            variables: { username: 'peter', loginLink }
        });

        expect(rendered.subject).toBe('Váš účet bol schválený');
        expect(firstHref(rendered.html)).toBe(loginLink);
        expect(rendered.html).toContain('<strong>peter</strong>');
    });

    it('renders the Slovak "User rejected" email without any link', () => {
        const rendered = renderEmail({ to: 'peter@example.com', template: 'user-rejected', variables: { username: 'peter' } });

        expect(rendered.subject).toBe('Váš účet nebol schválený');
        expect(firstHref(rendered.html)).toBeUndefined();
        expect(rendered.html).toContain('<strong>peter</strong>');
    });
});

describe('renderEmail for password reset', () => {
    it('renders the Slovak reset email, naming the User and linking to the reset page', () => {
        const link = 'https://cookbook.example.com/reset-password?token=abc_DEF-123';

        const rendered = renderEmail({
            to: 'jana@example.com',
            template: 'password-reset',
            variables: { username: 'jana', link, validHours: 1 }
        });

        expect(rendered.subject).toBe('Nastavenie nového hesla');
        expect(rendered.html).toContain('pre účet jana');
        expect(firstHref(rendered.html)).toBe(link);
        expect(rendered.html).toContain('Odkaz platí 1 hodinu a dá sa použiť iba raz.');
    });
});

describe('renderEmail for a User an Admin created', () => {
    it('renders the Slovak email, telling the person a User was created for them and linking to the page to set a password', () => {
        const link = 'https://cookbook.example.com/reset-password?token=abc_DEF-123';

        const rendered = renderEmail({
            to: 'peter@example.com',
            template: 'user-created',
            variables: { username: 'peter', link, validHours: 72 }
        });

        expect(rendered.subject).toBe('Bol vám vytvorený účet');
        expect(rendered.html).toContain('vytvoril účet <strong>peter</strong>');
        expect(firstHref(rendered.html)).toBe(link);
        expect(rendered.html).toContain('Odkaz platí 72 hodín a dá sa použiť iba raz.');
        expect(rendered.html).not.toContain('nežiadali');
    });
});

describe('renderEmail for a link valid for a number of hours', () => {
    const link = 'https://cookbook.example.com/reset-password?token=abc_DEF-123';

    describe.each([
        [1, 'Odkaz platí 1 hodinu a dá sa použiť iba raz.'],
        [3, 'Odkaz platí 3 hodiny a dá sa použiť iba raz.'],
        [5, 'Odkaz platí 5 hodín a dá sa použiť iba raz.'],
        [24, 'Odkaz platí 24 hodín a dá sa použiť iba raz.']
    ])('valid for %i hours', (validHours, text) => {
        it.each<Email>([
            { to: 'peter@example.com', template: 'registration-verification', variables: { link, validHours } },
            { to: 'peter@example.com', template: 'email-change-verification', variables: { username: 'peter', link, validHours } },
            { to: 'peter@example.com', template: 'password-reset', variables: { username: 'peter', link, validHours } },
            { to: 'peter@example.com', template: 'user-created', variables: { username: 'peter', link, validHours } }
        ])('states it in correct Slovak in $template', (email) => {
            expect(renderEmail(email).html).toContain(text);
        });
    });
});

describe('renderEmail for an email change', () => {
    it('renders the Slovak verification email for the new address, naming the User and how long the link works', () => {
        const link = 'https://cookbook.example.com/verify-email?token=abc_DEF-123';

        const rendered = renderEmail({
            to: 'jana.nova@example.com',
            template: 'email-change-verification',
            variables: { username: 'jana', link, validHours: 24 }
        });

        expect(rendered.subject).toBe('Overenie novej e-mailovej adresy');
        expect(rendered.html).toContain('používateľ jana');
        expect(firstHref(rendered.html)).toBe(link);
        expect(rendered.html).toContain('Odkaz platí 24 hodín a dá sa použiť iba raz.');
        expect(rendered.html).toMatch(/^<!DOCTYPE html>/);
    });

    it('renders the Slovak notice for the current address, naming the new address and how to stop the change', () => {
        const rendered = renderEmail({
            to: 'jana@example.com',
            template: 'email-change-requested',
            variables: { username: 'jana', newEmail: 'jana.nova@example.com' }
        });

        expect(rendered.subject).toBe('Žiadosť o zmenu e-mailovej adresy');
        expect(rendered.html).toContain('pre účet jana');
        expect(rendered.html).toContain('<strong>jana.nova@example.com</strong>');
        expect(rendered.html).toContain('zmeňte heslo');
        expect(firstHref(rendered.html)).toBeUndefined();
        expect(rendered.html).toMatch(/^<!DOCTYPE html>/);
    });
});

describe('renderEmail for the New recipes notification', () => {
    it('renders the Slovak email, listing each Recipe name as a link to it, in the given order', () => {
        const rendered = renderEmail({
            to: 'jana@example.com',
            template: 'new-recipes',
            variables: {
                recipes: [
                    { name: 'Guláš', link: 'https://cookbook.example.com/recipes/1' },
                    { name: 'Palacinky <s džemom>', link: 'https://cookbook.example.com/recipes/2' }
                ]
            }
        });

        expect(rendered.subject).toBe('Nové recepty');
        expect(rendered.html).toContain('Za posledných 24 hodín boli pridané tieto recepty:');
        expect([...rendered.html.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((match) => [match[1], match[2]])).toEqual([
            ['https://cookbook.example.com/recipes/1', 'Guláš'],
            ['https://cookbook.example.com/recipes/2', 'Palacinky &lt;s džemom&gt;']
        ]);
        expect(rendered.html).toMatch(/^<!DOCTYPE html>/);
    });
});

describe('createSmtpMailer', () => {
    const link = 'https://cookbook.example.com/register/verify?token=abc_DEF-123';
    const trustedCertificates = getCACertificates('default');
    let server: TestSmtpServer | undefined;

    afterEach(async () => {
        setDefaultCACertificates(trustedCertificates);
        await server?.close();
        server = undefined;
    });

    /** Starts a mail server and sends it one email, logging in with a user and a password. */
    async function sendTo({ startTls, requireTls }: { startTls: boolean; requireTls: boolean }) {
        server = await startSmtpServer({ startTls });
        const { port, received } = server;
        const mailer = createSmtpMailer({
            host: 'localhost',
            port,
            user: 'mailer',
            password: 'secret',
            from: 'noreply@example.com',
            requireTls
        });
        const sending = mailer.send({
            to: 'jana@example.com',
            template: 'registration-verification',
            variables: { link, validHours: 24 }
        });
        return { sending, received };
    }

    const commands = (lines: TestSmtpServer['received']) => lines.map(({ line }) => line.split(' ')[0]);

    it('refuses a server that does not offer STARTTLS, before the login or any email content is sent', async () => {
        const { sending, received } = await sendTo({ startTls: false, requireTls: true });

        await expect(sending).rejects.toThrow(/STARTTLS/);
        expect(commands(received)).toEqual(['EHLO', 'STARTTLS']);
    });

    it('sends the login and the email only over the encrypted connection when the server offers STARTTLS', async () => {
        setDefaultCACertificates([smtpServerCertificate]);

        const { sending, received } = await sendTo({ startTls: true, requireTls: true });
        await sending;

        expect(commands(received.filter(({ encrypted }) => !encrypted))).toEqual(['EHLO', 'STARTTLS']);
        expect(commands(received.filter(({ encrypted }) => encrypted))).toEqual(expect.arrayContaining(['EHLO', 'AUTH', 'MAIL', 'DATA']));
    });

    it('refuses a server whose certificate is not trusted, before the login or any email content is sent', async () => {
        const { sending, received } = await sendTo({ startTls: true, requireTls: true });

        await expect(sending).rejects.toThrow(/self-signed certificate/);
        expect(commands(received)).toEqual(['EHLO', 'STARTTLS']);
    });

    it('sends unencrypted to a server without STARTTLS when encryption is not required', async () => {
        const { sending, received } = await sendTo({ startTls: false, requireTls: false });
        await sending;

        expect(commands(received)).toEqual(expect.arrayContaining(['EHLO', 'AUTH', 'MAIL', 'DATA']));
        expect(received.every(({ encrypted }) => !encrypted)).toBe(true);
    });
});
