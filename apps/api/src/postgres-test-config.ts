const TEST_DATABASE_HOST = '127.0.0.1';
const TEST_DATABASE_PORTS = new Set(['55432', '55433', '55434']);
const TEST_DATABASE_USER = 'ciesa_test';
const TEST_DATABASE_NAME_PATTERN = /^ciesa_codelab_test_[0-9a-f]{32}$/;
type ProcessEnvironment = typeof process.env;

export type PostgresServerIdentity = {
    databaseName: string;
    userName: string;
    serverAddress: string | null;
    serverPort: number | null;
};

export function isCanonicalTestDatabaseName(databaseName: string): boolean {
    return databaseName.length === 'ciesa_codelab_test_'.length + 32 &&
        TEST_DATABASE_NAME_PATTERN.test(databaseName);
}

export function validateTestDatabaseUrl(environment: ProcessEnvironment = process.env): string {
    const connectionString = environment.CIESA_TEST_DATABASE_URL;
    if (!connectionString) {
        throw new Error('CIESA_TEST_DATABASE_URL is required for PostgreSQL API tests.');
    }

    if (environment.DATABASE_URL && environment.DATABASE_URL !== connectionString) {
        throw new Error('DATABASE_URL conflicts with CIESA_TEST_DATABASE_URL; refusing ambiguous configuration.');
    }

    let url: URL;
    let databaseName: string;
    let username: string;
    let password: string;
    try {
        if (connectionString !== connectionString.trim()) {
            throw new Error('Invalid connection string.');
        }
        url = new URL(connectionString);
        databaseName = decodeURIComponent(url.pathname.slice(1));
        username = decodeURIComponent(url.username);
        password = decodeURIComponent(url.password);
    } catch {
        throw new Error('CIESA_TEST_DATABASE_URL is invalid; connection details are redacted.');
    }

    const parameters = [...url.searchParams.entries()];
    const validParameters = parameters.length === 0 ||
        (parameters.length === 1 && parameters[0]?.[0] === 'schema' && parameters[0][1] === 'public');
    const validProtocol = url.protocol === 'postgres:' || url.protocol === 'postgresql:';

    if (
        !validProtocol ||
        url.hostname !== TEST_DATABASE_HOST ||
        !TEST_DATABASE_PORTS.has(url.port) ||
        username !== TEST_DATABASE_USER ||
        !password ||
        url.hash ||
        !validParameters ||
        !isCanonicalTestDatabaseName(databaseName)
    ) {
        throw new Error('CIESA_TEST_DATABASE_URL does not identify an authorized temporary PostgreSQL database.');
    }

    return connectionString;
}

export function assertPostgresIntegrationContext(environment: ProcessEnvironment = process.env): void {
    const integrationRequested = environment.CIESA_RUN_POSTGRES_INTEGRATION === '1';
    const postgresProject = environment.CIESA_VITEST_PROJECT === 'postgres';

    if (!postgresProject) {
        throw new Error('PostgreSQL integration was requested outside the postgres Vitest project.');
    }

    if (!integrationRequested) {
        throw new Error('The postgres Vitest project requires explicit PostgreSQL integration opt-in.');
    }
}

export function assertPostgresServerIdentity(
    identity: PostgresServerIdentity[],
    connectionString: string
): void {
    const expectedDatabase = decodeURIComponent(new URL(connectionString).pathname.slice(1));
    if (
        identity.length !== 1 ||
        identity[0]?.databaseName !== expectedDatabase ||
        identity[0]?.userName !== TEST_DATABASE_USER
    ) {
        throw new Error('PostgreSQL server identity mismatch.');
    }
}
