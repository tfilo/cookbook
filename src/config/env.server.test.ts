import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.server';

const validSource = {
    DATABASE_URL: 'postgresql://cookbook:cookbook@localhost:5432/cookbook',
    REGISTRATION_ENABLED: 'true',
    APP_URL: 'https://cookbook.example.com',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_USER: 'mailer',
    SMTP_PASSWORD: 'secret',
    SMTP_FROM: 'Kuchárska kniha <noreply@example.com>',
    UPLOAD_DIR: '/data/uploads',
    PASSWORD_PEPPER: 'a-pepper-of-at-least-32-characters'
};

describe('parseEnv', () => {
    it('reads a complete configuration', () => {
        expect(parseEnv(validSource)).toEqual({
            databaseUrl: 'postgresql://cookbook:cookbook@localhost:5432/cookbook',
            registrationEnabled: true,
            appUrl: 'https://cookbook.example.com',
            smtp: {
                host: 'smtp.example.com',
                port: 587,
                user: 'mailer',
                password: 'secret',
                from: 'Kuchárska kniha <noreply@example.com>',
                requireTls: true
            },
            uploadDir: '/data/uploads',
            backupMaxMb: 500,
            newRecipesNotificationTime: '18:00',
            passwordHashing: {
                pepper: 'a-pepper-of-at-least-32-characters',
                memory: 65_536,
                passes: 3,
                parallelism: 1
            }
        });
    });

    it('names every missing or invalid variable in one error', () => {
        const parse = () => parseEnv({ ...validSource, DATABASE_URL: undefined, REGISTRATION_ENABLED: 'yes', SMTP_PORT: 'abc' });

        expect(parse).toThrow(/Invalid environment configuration/);
        expect(parse).toThrow(/DATABASE_URL/);
        expect(parse).toThrow(/REGISTRATION_ENABLED/);
        expect(parse).toThrow(/SMTP_PORT/);
        expect(parse).not.toThrow(/APP_URL/);
    });

    it('treats empty SMTP credentials as no authentication', () => {
        const env = parseEnv({ ...validSource, SMTP_USER: '', SMTP_PASSWORD: '' });

        expect(env.smtp.user).toBeUndefined();
        expect(env.smtp.password).toBeUndefined();
    });

    it('rejects an SMTP user without a password', () => {
        expect(() => parseEnv({ ...validSource, SMTP_PASSWORD: '' })).toThrow(/SMTP_PASSWORD/);
    });

    describe('SMTP_REQUIRE_TLS', () => {
        it.each([
            [undefined, true],
            ['', true],
            ['true', true],
            ['false', false]
        ])('reads %j as %j', (value, expected) => {
            expect(parseEnv({ ...validSource, SMTP_REQUIRE_TLS: value }).smtp.requireTls).toBe(expected);
        });

        it.each(['yes', 'no', '0', '1', 'TRUE', 'False', ' false', 'false ', 'true,false'])(
            'rejects %j with an error naming the variable and the allowed values',
            (value) => {
                expect(() => parseEnv({ ...validSource, SMTP_REQUIRE_TLS: value })).toThrow(/true or false[\s\S]*SMTP_REQUIRE_TLS/);
            }
        );
    });

    describe('DATABASE_URL', () => {
        it.each(['postgres://cookbook@db.example.com/cookbook', 'postgresql://cookbook:cookbook@localhost:5432/cookbook'])(
            'accepts %s',
            (value) => {
                expect(parseEnv({ ...validSource, DATABASE_URL: value }).databaseUrl).toBe(value);
            }
        );

        it.each([
            undefined,
            '',
            'cookbook',
            'mysql://cookbook:cookbook@localhost:3306/cookbook',
            'postgresql://cookbook:cookbook@localhost:99999/cookbook'
        ])('rejects %j with an error naming the variable and the allowed protocols', (value) => {
            expect(() => parseEnv({ ...validSource, DATABASE_URL: value })).toThrow(
                /Expected a valid URL starting with postgres:\/\/ or postgresql:\/\/[^✖]*DATABASE_URL/
            );
        });
    });

    describe('APP_URL', () => {
        it.each(['http://localhost:3000', 'https://cookbook.example.com'])('accepts %s', (value) => {
            expect(parseEnv({ ...validSource, APP_URL: value }).appUrl).toBe(value);
        });

        it('drops a trailing slash so email links can append paths', () => {
            expect(parseEnv({ ...validSource, APP_URL: 'https://cookbook.example.com/' }).appUrl).toBe('https://cookbook.example.com');
        });

        it.each([undefined, '', 'cookbook', 'ftp://cookbook.example.com', 'https://cookbook.example.com:99999'])(
            'rejects %j with an error naming the variable and the allowed protocols',
            (value) => {
                expect(() => parseEnv({ ...validSource, APP_URL: value })).toThrow(
                    /Expected a valid URL starting with http:\/\/ or https:\/\/[^✖]*APP_URL/
                );
            }
        );
    });

    describe('SMTP_PORT', () => {
        it.each([
            ['1', 1],
            ['65535', 65_535]
        ])('accepts %s', (value, expected) => {
            expect(parseEnv({ ...validSource, SMTP_PORT: value }).smtp.port).toBe(expected);
        });

        it.each([undefined, '', '0', '-1', '65536', '1.5', '0x10', '1e3', ' 25 ', 'abc'])(
            'rejects %j with an error naming the variable and the allowed range',
            (value) => {
                expect(() => parseEnv({ ...validSource, SMTP_PORT: value })).toThrow(/from 1 to 65535[\s\S]*SMTP_PORT/);
            }
        );
    });

    describe('password pepper', () => {
        it('is required', () => {
            expect(() => parseEnv({ ...validSource, PASSWORD_PEPPER: undefined })).toThrow(/PASSWORD_PEPPER/);
        });

        it.each(['', 'x'.repeat(31)])('rejects %j as too short, naming the variable', (value) => {
            expect(() => parseEnv({ ...validSource, PASSWORD_PEPPER: value })).toThrow(/PASSWORD_PEPPER/);
        });

        it('accepts 32 characters', () => {
            expect(parseEnv({ ...validSource, PASSWORD_PEPPER: 'x'.repeat(32) }).passwordHashing.pepper).toBe('x'.repeat(32));
        });
    });

    describe('New recipes notification time', () => {
        it.each([undefined, ''])('defaults to 18:00 when %j', (value) => {
            expect(parseEnv({ ...validSource, NEW_RECIPES_NOTIFICATION_TIME: value }).newRecipesNotificationTime).toBe('18:00');
        });

        it.each(['00:00', '07:05', '23:59'])('accepts %s', (value) => {
            expect(parseEnv({ ...validSource, NEW_RECIPES_NOTIFICATION_TIME: value }).newRecipesNotificationTime).toBe(value);
        });

        it.each(['24:00', '25:00', '12:60', '7:00', '07:0', '07:00:00', '0700', '07-00', ' 07:00', 'noon'])(
            'rejects %j with an error naming the variable and the format',
            (value) => {
                expect(() => parseEnv({ ...validSource, NEW_RECIPES_NOTIFICATION_TIME: value })).toThrow(
                    /HH:mm[\s\S]*NEW_RECIPES_NOTIFICATION_TIME/
                );
            }
        );
    });

    describe('largest Backup', () => {
        it.each([undefined, ''])('defaults to 500 MB when %j', (value) => {
            expect(parseEnv({ ...validSource, BACKUP_MAX_MB: value }).backupMaxMb).toBe(500);
        });

        it.each([
            ['1', 1],
            ['10000', 10_000]
        ])('accepts %s', (value, expected) => {
            expect(parseEnv({ ...validSource, BACKUP_MAX_MB: value }).backupMaxMb).toBe(expected);
        });

        it.each(['0', '10001', '-1', '1.5', '1e3', '500MB', ' 500', 'abc'])('rejects %j, naming the variable', (value) => {
            expect(() => parseEnv({ ...validSource, BACKUP_MAX_MB: value })).toThrow(/from 1 to 10000[\s\S]*BACKUP_MAX_MB/);
        });
    });

    describe('Argon2 parameters', () => {
        it('treat empty values as unset', () => {
            const env = parseEnv({ ...validSource, ARGON2_MEMORY: '', ARGON2_PASSES: '', ARGON2_PARALLELISM: '' });

            expect(env.passwordHashing).toMatchObject({ memory: 65_536, passes: 3, parallelism: 1 });
        });

        it('read custom values as numbers', () => {
            const env = parseEnv({ ...validSource, ARGON2_MEMORY: '19456', ARGON2_PASSES: '2', ARGON2_PARALLELISM: '4' });

            expect(env.passwordHashing).toMatchObject({ memory: 19_456, passes: 2, parallelism: 4 });
        });

        it('accept the largest values argon2 allows', () => {
            const env = parseEnv({
                ...validSource,
                ARGON2_MEMORY: '4294967295',
                ARGON2_PASSES: '4294967295',
                ARGON2_PARALLELISM: '16777215'
            });

            expect(env.passwordHashing).toMatchObject({ memory: 4_294_967_295, passes: 4_294_967_295, parallelism: 16_777_215 });
        });

        it.each([
            ['ARGON2_MEMORY', '4294967296'],
            ['ARGON2_PASSES', '4294967296'],
            ['ARGON2_PARALLELISM', '16777216']
        ])('rejects %s above its limit (%s)', (name, value) => {
            expect(() => parseEnv({ ...validSource, [name]: value })).toThrow(new RegExp(name));
        });

        it.each(['ARGON2_MEMORY', 'ARGON2_PASSES', 'ARGON2_PARALLELISM'])('rejects malformed values of %s, naming the variable', (name) => {
            for (const value of ['0', '-1', '1.5', 'abc', '64k', ' 3']) {
                expect(() => parseEnv({ ...validSource, [name]: value })).toThrow(new RegExp(name));
            }
        });

        it('rejects less than 8 KiB of memory for each lane', () => {
            expect(() => parseEnv({ ...validSource, ARGON2_MEMORY: '31', ARGON2_PARALLELISM: '4' })).toThrow(/ARGON2_MEMORY/);
        });

        it('accepts exactly 8 KiB of memory for each lane', () => {
            expect(parseEnv({ ...validSource, ARGON2_MEMORY: '32', ARGON2_PARALLELISM: '4' }).passwordHashing.memory).toBe(32);
        });
    });
});
