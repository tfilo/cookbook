import { describe, expect, it } from 'vitest';
import { i18n } from '../i18n';

// The page texts shown after a link was emailed. Emails state the validity too: see mailer.server.test.ts.
describe('the page texts that say how long an emailed link works', () => {
    const email = 'jana@example.com';

    it.each([
        [1, '1 hodinu'],
        [3, '3 hodiny'],
        [5, '5 hodín'],
        [24, '24 hodín']
    ])('state %i hours in correct Slovak', (validHours, duration) => {
        expect(i18n.t('auth.register.emailSent', { email, validHours })).toBe(
            `Na adresu jana@example.com sme poslali odkaz na overenie. Odkaz platí ${duration} a dá sa použiť iba raz.`
        );
        expect(i18n.t('auth.forgotPassword.sent', { validHours })).toBe(
            `Ak k zadaným údajom existuje účet, poslali sme na jeho e-mailovú adresu odkaz na nastavenie nového hesla. Odkaz platí ${duration} a dá sa použiť iba raz.`
        );
        expect(i18n.t('profile.email.sent', { email, validHours })).toBe(
            `Na adresu jana@example.com sme poslali odkaz na overenie. E-mail sa zmení, až keď odkaz použijete. Odkaz platí ${duration} a dá sa použiť iba raz.`
        );
    });
});
