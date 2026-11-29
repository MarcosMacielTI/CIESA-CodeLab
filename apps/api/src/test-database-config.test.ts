import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
    assertPostgresServerIdentity,
    isCanonicalTestDatabaseName,
    validateTestDatabaseUrl
} from './postgres-test-config.js';
import { isPostgresIntegrationEnabled } from './lib/prisma.js';

const databaseName = `ciesa_codelab_test_${'a'.repeat(32)}`;
const validUrl = `postgresql://ciesa_test:secret-password@127.0.0.1:55432/${databaseName}?schema=public`;

function withEnvironment<T>(environment: Record<string, string | undefined>, action: () => T): T {
    const keys = [
        'CIESA_TEST_DATABASE_URL',
        'CIESA_RUN_POSTGRES_INTEGRATION',
        'CIESA_VITEST_PROJECT',
        'DATABASE_URL'
    ];
    const previous = new Map(keys.map((key) => [key, process.env[key]]));
    for (const key of keys) {
        const value = environment[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }

    try {
        return action();
    } finally {
        for (const key of keys) {
            const value = previous.get(key);
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
}

describe('test PostgreSQL configuration', () => {
    it('accepts only the canonical temporary database name', () => {
        expect(isCanonicalTestDatabaseName(databaseName)).toBe(true);
        expect(isCanonicalTestDatabaseName(`ciesa_codelab_f7_it_${'a'.repeat(32)}`)).toBe(false);
        expect(isCanonicalTestDatabaseName(`ciesa_codelab_test_${'a'.repeat(31)}`)).toBe(false);
        expect(isCanonicalTestDatabaseName(`ciesa_codelab_test_${'a'.repeat(33)}`)).toBe(false);
        expect(isCanonicalTestDatabaseName(`ciesa_codelab_test_${'g'.repeat(32)}`)).toBe(false);
        expect(isCanonicalTestDatabaseName(`${databaseName}\n`)).toBe(false);
        expect(isCanonicalTestDatabaseName('ciesa_codelab')).toBe(false);
    });

    it('requires the exclusive test database variable and does not fall back to DATABASE_URL', () => {
        expect(() => validateTestDatabaseUrl({
            DATABASE_URL: validUrl
        })).toThrow(/CIESA_TEST_DATABASE_URL is required/);
    });

    it('rejects the development database', () => {
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: 'postgresql://ciesa_test:secret-password@127.0.0.1:55432/ciesa_codelab'
        })).toThrow(/authorized temporary PostgreSQL database/);
    });

    it('rejects generic database names outside the temporary naming pattern', () => {
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: 'postgresql://ciesa_test:secret-password@127.0.0.1:55432/test'
        })).toThrow(/authorized temporary PostgreSQL database/);
    });

    it('rejects malformed URLs without exposing their credentials', () => {
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: 'postgresql://private-user:private-password@'
        })).toThrow(/CIESA_TEST_DATABASE_URL is invalid/);
    });

    it('rejects unauthorized hosts and ports', () => {
        const unauthorizedHost = validUrl.replace('127.0.0.1', 'localhost');
        const unauthorizedPort = validUrl.replace('55432', '5433');
        const unauthorizedPorts = ['5432'].map((port) =>
            validUrl.replace(':55432/', `:${port}/`)
        );
        const secondDisposableUrl = validUrl.replace(':55432/', ':55433/');
        const unauthorizedHostOnSecondPort = secondDisposableUrl.replace('127.0.0.1', 'localhost');
        const unauthorizedDatabaseOnSecondPort = secondDisposableUrl.replace(databaseName, 'ciesa_codelab');

        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: unauthorizedHost
        })).toThrow(/authorized temporary PostgreSQL database/);
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: unauthorizedPort
        })).toThrow(/authorized temporary PostgreSQL database/);
        for (const url of unauthorizedPorts) {
            expect(() => validateTestDatabaseUrl({
                CIESA_TEST_DATABASE_URL: url
            })).toThrow(/authorized temporary PostgreSQL database/);
        }
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: unauthorizedHostOnSecondPort
        })).toThrow(/authorized temporary PostgreSQL database/);
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: unauthorizedDatabaseOnSecondPort
        })).toThrow(/authorized temporary PostgreSQL database/);
    });

    it('accepts the explicitly authorized temporary database URL', () => {
        expect(validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: validUrl
        })).toBe(validUrl);

        const secondDisposableDatabaseUrl = validUrl.replace(':55432/', ':55433/');
        expect(validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: secondDisposableDatabaseUrl
        })).toBe(secondDisposableDatabaseUrl);

        const thirdDisposableDatabaseUrl = validUrl.replace(':55432/', ':55434/');
        expect(validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: thirdDisposableDatabaseUrl
        })).toBe(thirdDisposableDatabaseUrl);
    });

    it('accepts an internal Docker server address and port for the authorized endpoint', () => {
        expect(() => assertPostgresServerIdentity([{
            databaseName,
            userName: 'ciesa_test',
            serverAddress: '172.20.0.2',
            serverPort: 5432
        }], validUrl)).not.toThrow();
    });

    it('rejects a session with an unexpected database or user', () => {
        expect(() => assertPostgresServerIdentity([{
            databaseName: 'ciesa_codelab_test_wrong',
            userName: 'ciesa_test',
            serverAddress: '172.20.0.2',
            serverPort: 5432
        }], validUrl)).toThrow(/server identity mismatch/);
        expect(() => assertPostgresServerIdentity([{
            databaseName,
            userName: 'ciesa',
            serverAddress: '172.20.0.2',
            serverPort: 5432
        }], validUrl)).toThrow(/server identity mismatch/);
    });

    it('rejects an inherited DATABASE_URL that conflicts with the explicit test URL', () => {
        expect(() => validateTestDatabaseUrl({
            CIESA_TEST_DATABASE_URL: validUrl,
            DATABASE_URL: 'postgresql://user:other-secret@localhost:5433/ciesa_codelab'
        })).toThrow(/conflicts with CIESA_TEST_DATABASE_URL/);
    });

    it('does not expose credentials in validation errors', () => {
        const secretUrl = 'postgresql://private-user:private-password@localhost:5433/ciesa_codelab';
        let errorMessage = '';
        try {
            validateTestDatabaseUrl({ CIESA_TEST_DATABASE_URL: secretUrl });
        } catch (error) {
            errorMessage = error instanceof Error ? error.message : String(error);
        }

        expect(errorMessage).not.toContain('private-user');
        expect(errorMessage).not.toContain('private-password');
        expect(errorMessage).not.toContain(secretUrl);
    });

    it('requires preflight authorization for lease integration', () => {
        expect(() => withEnvironment({
            CIESA_TEST_DATABASE_URL: validUrl,
            CIESA_RUN_POSTGRES_INTEGRATION: '1',
            CIESA_VITEST_PROJECT: 'postgres'
        }, isPostgresIntegrationEnabled)).toThrow(/preflight did not complete/);
    });

    it('rejects an integration request without the exclusive database URL', () => {
        expect(() => withEnvironment({
            CIESA_RUN_POSTGRES_INTEGRATION: '1',
            CIESA_VITEST_PROJECT: 'postgres'
        }, isPostgresIntegrationEnabled)).toThrow(/CIESA_TEST_DATABASE_URL is required/);
    });

    it('rejects the postgres project when explicit opt-in is absent', () => {
        expect(() => withEnvironment({
            CIESA_TEST_DATABASE_URL: validUrl,
            CIESA_VITEST_PROJECT: 'postgres'
        }, isPostgresIntegrationEnabled)).toThrow(/requires explicit PostgreSQL integration opt-in/);
    });

    it('rejects an integration request outside the postgres project', () => {
        expect(() => withEnvironment({
            CIESA_TEST_DATABASE_URL: validUrl,
            CIESA_RUN_POSTGRES_INTEGRATION: '1',
            CIESA_VITEST_PROJECT: 'unit'
        }, isPostgresIntegrationEnabled)).toThrow(/outside the postgres Vitest project/);
    });

    it('requires test:postgres to opt in to lease integration', () => {
        const packageJson = JSON.parse(
            readFileSync(new URL('../package.json', import.meta.url), 'utf8')
        ) as { scripts: Record<string, string> };

        expect(packageJson.scripts['test:postgres']).toMatch(
            /^cross-env CIESA_RUN_POSTGRES_INTEGRATION=1 vitest run /
        );
        expect(packageJson.scripts['test:postgres']).toContain('--project postgres');
        expect(packageJson.scripts['test:postgres']).not.toContain('process.argv');
        expect(packageJson.scripts['test:postgres']).not.toContain('vitest/vitest.mjs');
    });

    it('keeps test preflight creation, identity query, cleanup, and authorization inside the Prisma boundary', () => {
        const prismaSource = readFileSync(new URL('./lib/prisma.ts', import.meta.url), 'utf8');
        const setupSource = readFileSync(new URL('./postgres-test-setup.ts', import.meta.url), 'utf8');

        expect(prismaSource).toContain(['new Prisma', 'Client({'].join(''));
        expect(prismaSource).toContain('preflightClient.$queryRaw');
        expect(prismaSource).toContain('await preflightClient.$disconnect()');
        expect(prismaSource.indexOf('await preflightClient.$disconnect()'))
            .toBeLessThan(prismaSource.indexOf('testPreflightAuthorized = true'));
        expect(prismaSource).not.toContain('queryIdentity:');
        expect(setupSource).toContain('runPostgresTestPreflight');
        expect(setupSource).not.toContain('new PrismaClient');
    });

    it('keeps test environment mutation in the Vitest setup module', () => {
        const prismaSource = readFileSync(new URL('./lib/prisma.ts', import.meta.url), 'utf8');
        const testSetupSource = readFileSync(new URL('./test-setup.ts', import.meta.url), 'utf8');
        const configSource = readFileSync(new URL('./postgres-test-config.ts', import.meta.url), 'utf8');

        expect(prismaSource).not.toContain("from '../test-setup.js'");
        expect(prismaSource).toContain("from '../postgres-test-config.js'");
        expect(testSetupSource).toContain("process.env.NODE_ENV = 'test'");
        expect(testSetupSource).toContain('process.env.JWT_SECRET =');
        expect(testSetupSource).toContain('process.env.EXECUTOR_SERVICE_TOKEN =');
        expect(configSource).not.toContain('process.env.NODE_ENV =');
        expect(configSource).not.toContain('process.env.JWT_SECRET =');
        expect(configSource).not.toContain('process.env.EXECUTOR_SERVICE_TOKEN =');
    });
});
