'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { patchTediousSource } = require('../scripts/patch-cloudflare-tedious');
const {
  createAzureSqlStore,
  createCloudflareSqlConnector,
  getAzureSqlConfig,
  getLastSqlConnectionTrace,
  normalizeSermonRow,
  normalizeStudyRow
} = require('../lib/azure-sql-store');

const OWNER_ID = 'c2c3f02d-0b3c-4e50-94b1-8e50ebc1e099';
const OTHER_ID = 'f1c2f7a1-31ab-4d21-9718-b6c97a6a3f01';
const VALID_ENV = {
  AZURE_SQL_SERVER: 'ibs-eval-jh-2026.database.windows.net',
  AZURE_SQL_DATABASE: 'ibs_sql_evaluation',
  AZURE_SQL_USER: 'ibs_app_user',
  AZURE_SQL_PASSWORD: 'test-only-password'
};

function createFakeSql(options = {}) {
  const queries = [];
  const state = { connected: 0, committed: 0, rolledBack: 0, closed: 0, failOnQuery: false };

  class FakePool {
    constructor(config) {
      this.config = config;
    }
    async connect() {
      state.connected += 1;
      return this;
    }
    request() {
      return new FakeRequest(this);
    }
    async close() {
      state.closed += 1;
    }
  }

  class FakeTransaction {
    constructor(pool) {
      this.pool = pool;
    }
    async begin(isolation) {
      this.isolation = isolation;
    }
    async commit() {
      state.committed += 1;
    }
    async rollback() {
      state.rolledBack += 1;
    }
  }

  class FakeRequest {
    constructor(target) {
      this.target = target;
      this.parameters = {};
    }
    input(name, type, value) {
      this.parameters[name] = { type, value };
      return this;
    }
    async query(statement) {
      queries.push({ statement, parameters: this.parameters, target: this.target });
      if (options.failOnQuery || state.failOnQuery) throw new Error('synthetic database failure');
      if (/FROM sys\.foreign_keys/i.test(statement)) {
        return { recordset: options.foreignKeyRows || [{ dependency_count: 0 }] };
      }
      if (/FROM sys\.triggers/i.test(statement)) {
        return { recordset: options.triggerRows || [{ trigger_count: 0 }] };
      }
      if (/FROM dbo\.study_records WITH \(UPDLOCK, HOLDLOCK\)/i.test(statement)) {
        return { recordset: options.purgeStudyRows || [] };
      }
      if (/FROM dbo\.kerygma_sermons WITH \(UPDLOCK, HOLDLOCK\)/i.test(statement)) {
        return { recordset: options.purgeSermonRows || [] };
      }
      if (/DELETE FROM dbo\.study_records/i.test(statement)) {
        return { rowsAffected: options.studyDeleteRowsAffected || [1] };
      }
      if (/DELETE FROM dbo\.kerygma_sermons/i.test(statement)) {
        return { rowsAffected: options.sermonDeleteRowsAffected || [1] };
      }
      if (/SELECT COUNT_BIG\(1\) AS remaining_rows FROM dbo\.study_records/i.test(statement)) {
        return { recordset: [{ remaining_rows: options.remainingStudyRows ?? 0 }] };
      }
      if (/SELECT COUNT_BIG\(1\) AS remaining_rows FROM dbo\.kerygma_sermons/i.test(statement)) {
        return { recordset: [{ remaining_rows: options.remainingSermonRows ?? 0 }] };
      }
      if (/FROM dbo\.study_records/i.test(statement)) {
        if (/GROUP BY\s+user_id/i.test(statement)) return { recordset: options.studyAuditRows || [] };
        if (/TOP \(5001\)/i.test(statement)) return { recordset: options.studyManifestRows || [] };
        return { recordset: options.studyRows || [] };
      }
      if (/FROM dbo\.kerygma_sermons/i.test(statement)) {
        if (/GROUP BY\s+user_id/i.test(statement)) return { recordset: options.sermonAuditRows || [] };
        if (/TOP \(5001\)/i.test(statement)) return { recordset: options.sermonManifestRows || [] };
        return { recordset: options.sermonRows || [] };
      }
      return { recordset: [] };
    }
  }

  const sql = {
    ConnectionPool: FakePool,
    Transaction: FakeTransaction,
    Request: FakeRequest,
    UniqueIdentifier: 'uniqueidentifier',
    NVarChar: length => ({ type: 'nvarchar', length }),
    Int: 'int',
    DateTime2: precision => ({ type: 'datetime2', precision }),
    MAX: -1,
    ISOLATION_LEVEL: { SERIALIZABLE: 'SERIALIZABLE' }
  };

  return { sql, queries, state };
}

test('Azure SQL config requires the four server-only credentials', () => {
  assert.throws(
    () => getAzureSqlConfig({}),
    error => error.code === 'AZURE_SQL_CONFIG_MISSING' &&
      /AZURE_SQL_SERVER/.test(error.message) &&
      /AZURE_SQL_PASSWORD/.test(error.message)
  );
});

test('Azure SQL config enforces TLS and validates host and port', () => {
  const config = getAzureSqlConfig({ ...VALID_ENV, AZURE_SQL_PORT: '1433' });
  assert.equal(config.server, VALID_ENV.AZURE_SQL_SERVER);
  assert.equal(config.database, VALID_ENV.AZURE_SQL_DATABASE);
  assert.equal(config.user, VALID_ENV.AZURE_SQL_USER);
  assert.equal(config.port, 1433);
  assert.equal(config.connectionTimeout, 15000);
  const previewConfig = getAzureSqlConfig({ ...VALID_ENV, IS_PULL_REQUEST: 'true' });
  assert.equal(previewConfig.connectionTimeout, 60000);
  assert.equal(config.options.encrypt, true);
  assert.equal(config.options.trustServerCertificate, false);
  assert.equal(config.pool.max, 5);
  assert.equal(config.password, VALID_ENV.AZURE_SQL_PASSWORD);
  assert.throws(
    () => getAzureSqlConfig({ ...VALID_ENV, AZURE_SQL_SERVER: 'https://example.com' }),
    /hostname only/
  );
  assert.throws(
    () => getAzureSqlConfig({ ...VALID_ENV, AZURE_SQL_PORT: '70000' }),
    /valid TCP port/
  );
});

test('Cloudflare Workers Azure SQL config uses native TDS 8.0 TLS only in Workers', () => {
  const workerConfig = getAzureSqlConfig({
    ...VALID_ENV,
    IBS_CLOUDFLARE_WORKERS: 'true'
  });
  const nodeConfig = getAzureSqlConfig(VALID_ENV);

  assert.equal(typeof workerConfig.options.connector, 'function');
  assert.equal(workerConfig.connectionTimeout, 60000);
  assert.equal(Object.hasOwn(nodeConfig.options, 'connector'), false);
  assert.equal(workerConfig.options.encrypt, 'strict');
  assert.equal(Object.hasOwn(workerConfig.options, 'tdsVersion'), false);
  assert.equal(workerConfig.options.trustServerCertificate, false);
  assert.equal(nodeConfig.options.encrypt, true);
  assert.equal(Object.hasOwn(nodeConfig.options, 'tdsVersion'), false);
  assert.deepEqual(workerConfig.options.debug, {
    packet: true,
    data: false,
    payload: false,
    token: false
  });
  assert.equal(Object.hasOwn(nodeConfig.options, 'debug'), false);
});


test('Render preview SQL config captures safe TDS and TLS diagnostics without using the Workers connector', () => {
  const { EventEmitter } = require('node:events');
  const config = getAzureSqlConfig({
    ...VALID_ENV,
    IS_PULL_REQUEST: 'true'
  });

  assert.equal(typeof config.beforeConnect, 'function');
  assert.equal(config.options.encrypt, true);
  assert.equal(Object.hasOwn(config.options, 'connector'), false);
  assert.deepEqual(config.options.debug, {
    packet: true,
    data: false,
    payload: false,
    token: false
  });

  const connection = new EventEmitter();
  config.beforeConnect(connection);
  connection.emit('debug', 'State change: Initialized -> Connecting');
  connection.emit('debug', 'Sent');
  connection.emit('debug', 'type:0x12(PRELOGIN), status:0x01(EOM), length:0x0020, spid:0x0000, packetId:0x01, window:0x00');
  connection.emit('secure', { getProtocol: () => 'TLSv1.2' });
  connection.emit('debug', 'Login7 - Username: sensitive-user; Password: sensitive-password');

  const trace = getLastSqlConnectionTrace();
  assert.deepEqual(trace, [
    'Tedious beforeConnect hook attached',
    'State change: Initialized -> Connecting',
    'TDS packet Sent: type:0x12(PRELOGIN), status:0x01(EOM), length:0x0020, spid:0x0000, packetId:0x01, window:0x00',
    'TLS secure event (TLSv1.2)'
  ]);
  assert.equal(trace.some(item => item.includes('sensitive')), false);

  // Production SQL configuration must not enable diagnostic hooks or packet tracing.
  const productionConfig = getAzureSqlConfig(VALID_ENV);
  assert.equal(Object.hasOwn(productionConfig, 'beforeConnect'), false);
  assert.equal(Object.hasOwn(productionConfig.options, 'debug'), false);
});

test('Tedious patch bypasses Node TLS wrapping only in Cloudflare Workers and is idempotent', () => {
  const source = "if (this.config.options.encrypt === 'strict') { this.wrapWithTls(); }";
  const patched = patchTediousSource(source);
  assert.ok(patched.includes(
    "encrypt === 'strict' && process.env.IBS_CLOUDFLARE_WORKERS !== 'true'"
  ));
  assert.equal(patchTediousSource(patched), patched);
  assert.throws(
    () => patchTediousSource('if (this.config.options.encrypt === false) { return socket; }'),
    /Expected exactly one Tedious strict TLS wrapping condition/
  );
});

test('Cloudflare SQL diagnostics capture safe TDS and TLS states without payloads', () => {
  const { EventEmitter } = require('node:events');
  const config = getAzureSqlConfig({
    ...VALID_ENV,
    IBS_CLOUDFLARE_WORKERS: 'true'
  });
  assert.equal(typeof config.beforeConnect, 'function');

  const connection = new EventEmitter();
  config.beforeConnect(connection);
  connection.emit('debug', 'State change: Initialized -> Connecting');
  connection.emit('debug', 'Sent');
  connection.emit('debug', 'type:0x12(PRELOGIN), status:0x01(EOM), length:0x0020, spid:0x0000, packetId:0x01, window:0x00');
  connection.emit('debug', 'Received');
  connection.emit('debug', 'type:0x04(TABULAR_RESULT), status:0x01(EOM), length:0x0036, spid:0x0000, packetId:0x01, window:0x00');
  connection.emit('debug', 'State change: Connecting -> SentPrelogin');
  connection.emit('debug', 'State change: SentPrelogin -> SentLogin7WithStandardLogin');
  connection.emit('debug', 'Login7 - Username: sensitive-user; Password: sensitive-password');
  connection.emit('errorMessage', {
    number: 18456,
    state: 8,
    class: 14,
    message: 'Login failed for user with sensitive details'
  });
  connection.emit('infoMessage', { number: 5701, state: 2, class: 0 });
  connection.emit('end');

  const trace = getLastSqlConnectionTrace();
  assert.deepEqual(trace, [
    'Tedious beforeConnect hook attached',
    'State change: Initialized -> Connecting',
    'TDS packet Sent: type:0x12(PRELOGIN), status:0x01(EOM), length:0x0020, spid:0x0000, packetId:0x01, window:0x00',
    'TDS packet Received: type:0x04(TABULAR_RESULT), status:0x01(EOM), length:0x0036, spid:0x0000, packetId:0x01, window:0x00',
    'State change: Connecting -> SentPrelogin',
    'State change: SentPrelogin -> SentLogin7WithStandardLogin',
    'SQL Server error token: number=18456, state=8, severity=14',
    'SQL Server info token: number=5701, state=2, severity=0',
    'Tedious connection ended'
  ]);
  assert.equal(trace.some(item => item.includes('sensitive')), false);
  assert.equal(Object.hasOwn(getAzureSqlConfig(VALID_ENV), 'beforeConnect'), false);
});

function createFakeCloudflareSocket() {
  const writes = [];
  let closeSocket;
  const closed = new Promise(resolve => { closeSocket = resolve; });
  const readable = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([0x01, 0x02, 0x03]));
      controller.close();
    }
  });
  const writable = new WritableStream({
    write(chunk) {
      writes.push(Buffer.from(chunk));
    }
  });
  return {
    readable,
    writable,
    opened: Promise.resolve({ remoteAddress: '203.0.113.20', remotePort: 1433 }),
    closed,
    writes,
    close: async () => { closeSocket(); }
  };
}

test('Cloudflare SQL connector establishes native TLS by hostname and adapts streams for Tedious', async () => {
  const nativeSocket = createFakeCloudflareSocket();
  let connectArgs;
  const connector = createCloudflareSqlConnector({
    connectSocket: (address, socketOptions) => {
      connectArgs = { address, socketOptions };
      return nativeSocket;
    }
  });

  const socket = await connector(
    { host: VALID_ENV.AZURE_SQL_SERVER, port: 1433 },
    () => { throw new Error('dns.lookup must not be called'); },
    new AbortController().signal
  );

  assert.deepEqual(connectArgs, {
    address: { hostname: VALID_ENV.AZURE_SQL_SERVER, port: 1433 },
    socketOptions: { secureTransport: 'on', allowHalfOpen: true }
  });
  assert.equal(typeof socket.pipe, 'function');
  assert.equal(typeof socket.setNoDelay, 'function');
  assert.equal(typeof socket.setKeepAlive, 'function');
  assert.equal(socket.setNoDelay(true), socket);
  assert.equal(socket.setKeepAlive(true, 1000), socket);
  assert.ok(getLastSqlConnectionTrace().includes('Cloudflare native TLS socket opened'));

  const received = [];
  socket.on('data', chunk => received.push(Buffer.from(chunk)));
  await new Promise((resolve, reject) => socket.once('end', resolve).once('error', reject));
  assert.deepEqual(Buffer.concat(received), Buffer.from([0x01, 0x02, 0x03]));
  assert.ok(getLastSqlConnectionTrace().includes('TLS stream read #1: 3 bytes (total=3)'));

  await new Promise((resolve, reject) => {
    socket.write(Buffer.from([0x09, 0x08]), error => error ? reject(error) : resolve());
  });
  assert.deepEqual(nativeSocket.writes, [Buffer.from([0x09, 0x08])]);
  assert.ok(getLastSqlConnectionTrace().includes('TLS stream write #1 queued: 2 bytes (writerDesiredSize=1)'));
  assert.ok(getLastSqlConnectionTrace().includes('TLS stream write #1 accepted: 2 bytes (total=2)'));

  const closed = new Promise(resolve => socket.once('close', resolve));
  socket.destroy();
  await closed;
});

test('Cloudflare SQL connector fails closed when the native socket factory is unavailable', async () => {
  const connector = createCloudflareSqlConnector({ connectSocket: null });
  const prior = globalThis.__IBS_CLOUDFLARE_SQL_SOCKET_CONNECT;
  try {
    delete globalThis.__IBS_CLOUDFLARE_SQL_SOCKET_CONNECT;
    await assert.rejects(
      connector({ host: VALID_ENV.AZURE_SQL_SERVER, port: 1433 }, null, new AbortController().signal),
      /native SQL socket connector was not installed/
    );
  } finally {
    if (prior) globalThis.__IBS_CLOUDFLARE_SQL_SOCKET_CONNECT = prior;
  }
});

test('preview SQL diagnostics display the latest SQL connection trace entries', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'server.js'),
    'utf8'
  );
  assert.match(source, /const displayedTrace = sqlConnectionTrace\.slice\(-18\)/);
  assert.match(source, /traceEntriesAvailable: sqlConnectionTrace\.length/);
  assert.match(source, /traceEntriesDisplayed: displayedTrace\.length/);
  assert.doesNotMatch(source, /getLastSqlConnectionTrace\(\)\.slice\(0, 8\)/);
});

test('preview SQL diagnostics select Workers DNS resolution without changing Render diagnostics', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'server.js'),
    'utf8'
  );
  assert.match(source, /process\.env\.IBS_CLOUDFLARE_WORKERS === 'true'/);
  assert.match(source, /dns\.resolve4\(host\)/);
  assert.match(source, /dns\.lookup\(host, \{ all: true, verbatim: true \}\)/);
  assert.match(source, /\.\.\.previewConfig\.sqlEnv,[\s\S]*?IS_PULL_REQUEST: 'true'/);
});

test('study row validation retains all stage and extra JSON fields', () => {
  const normalized = normalizeStudyRow({
    user_id: OTHER_ID,
    book: ' Genesis ',
    chapter: 1,
    sections: {
      observe: 'Observation',
      interpret: 'Interpretation',
      doctrine: 'Doctrine',
      apply: 'Application',
      _futureMetadata: { preserve: true }
    },
    active_section: 'interpret',
    updated_at: '2026-12-03T18:00:00.000Z',
    deleted_at: null
  });

  assert.equal(normalized.book, 'Genesis');
  assert.equal(normalized.chapter, 1);
  assert.equal(normalized.activeSection, 'interpret');
  assert.deepEqual(JSON.parse(normalized.sectionsJson)._futureMetadata, { preserve: true });
  assert.equal(normalized.deletedAt, null);
});

test('study row validation rejects invalid keys, stages and non-object JSON', () => {
  const base = {
    book: 'Genesis',
    chapter: 1,
    sections: { observe: '', interpret: '', doctrine: '', apply: '' },
    active_section: 'observe'
  };
  assert.throws(() => normalizeStudyRow({ ...base, chapter: 0 }), /positive integer/);
  assert.throws(() => normalizeStudyRow({ ...base, active_section: 'doctrine' }), /active_section/);
  assert.throws(() => normalizeStudyRow({ ...base, sections: [] }), /JSON object/);
  assert.throws(() => normalizeStudyRow({ ...base, updated_at: 'not-a-date' }), /valid timestamp/);
});

test('sermon row validation preserves the complete nested sermon payload', () => {
  const normalized = normalizeSermonRow({
    user_id: OTHER_ID,
    sermon_id: 'sermon-1',
    sermon_data: {
      id: 'sermon-1',
      title: 'Test sermon',
      inductiveStudySource: { sections: { doctrine: 'Source doctrine' } },
      _futureMetadata: { preserve: true }
    },
    updated_at: '2026-12-03T18:00:00.000Z',
    deleted_at: null
  });
  const data = JSON.parse(normalized.sermonDataJson);
  assert.equal(data.inductiveStudySource.sections.doctrine, 'Source doctrine');
  assert.deepEqual(data._futureMetadata, { preserve: true });
  assert.equal(normalized.sermonId, 'sermon-1');
});

test('migration audit returns per-owner counts only and performs no writes', async () => {
  const fake = createFakeSql({
    studyAuditRows: [{
      user_id: OWNER_ID,
      total_rows: '4',
      active_rows: '3',
      deleted_rows: '1',
      oldest_updated_at: new Date('2026-01-01T00:00:00.000Z'),
      newest_updated_at: new Date('2026-12-01T00:00:00.000Z')
    }],
    sermonAuditRows: [{
      user_id: OTHER_ID,
      total_rows: 2n,
      active_rows: 1n,
      deleted_rows: 1n,
      oldest_updated_at: new Date('2026-02-01T00:00:00.000Z'),
      newest_updated_at: new Date('2026-11-01T00:00:00.000Z')
    }]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const audit = await store.getMigrationAudit();

  assert.equal(audit.source, 'azure_sql');
  assert.equal(audit.readOnly, true);
  assert.equal(audit.accounts.length, 2);
  assert.deepEqual(audit.accounts.find(item => item.userId === OWNER_ID).studies, {
    totalRows: 4,
    activeRows: 3,
    softDeletedRows: 1,
    oldestUpdatedAt: '2026-01-01T00:00:00.000Z',
    newestUpdatedAt: '2026-12-01T00:00:00.000Z'
  });
  assert.deepEqual(audit.accounts.find(item => item.userId === OWNER_ID).sermons, {
    totalRows: 0,
    activeRows: 0,
    softDeletedRows: 0,
    oldestUpdatedAt: null,
    newestUpdatedAt: null
  });
  assert.equal(audit.accounts.find(item => item.userId === OTHER_ID).sermons.totalRows, 2);
  assert.equal(audit.totals.studies.totalRows, 4);
  assert.equal(audit.totals.sermons.totalRows, 2);
  assert.equal(audit.totals.sermons.softDeletedRows, 1);
  assert.equal(audit.totals.studies.oldestUpdatedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(audit.totals.sermons.newestUpdatedAt, '2026-11-01T00:00:00.000Z');
  assert.equal(fake.queries.length, 2);
  for (const query of fake.queries) {
    assert.match(query.statement, /COUNT_BIG\(1\)/);
    assert.match(query.statement, /GROUP BY user_id/);
    assert.doesNotMatch(query.statement, /sections|sermon_data/i);
    assert.doesNotMatch(query.statement, /\b(MERGE|INSERT|UPDATE|DELETE)\b/i);
  }
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 0);
  await store.close();
});

test('migration manifest returns record keys and timestamps only, preserving owner IDs without writes', async () => {
  const fake = createFakeSql({
    studyManifestRows: [
      {
        user_id: OWNER_ID,
        book: 'Genesis',
        chapter: 1,
        updated_at: new Date('2026-12-10T08:30:00.000Z'),
        deleted_at: null
      },
      {
        user_id: OTHER_ID,
        book: 'John',
        chapter: 3,
        updated_at: new Date('2026-12-11T09:45:00.000Z'),
        deleted_at: new Date('2026-12-12T10:00:00.000Z')
      }
    ],
    sermonManifestRows: [
      {
        user_id: OTHER_ID,
        sermon_id: 'sermon-2026-01',
        updated_at: new Date('2026-12-13T12:00:00.000Z'),
        deleted_at: null
      }
    ]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const manifest = await store.getMigrationManifest();

  assert.equal(manifest.source, 'azure_sql');
  assert.equal(manifest.readOnly, true);
  assert.equal(manifest.recordsChanged, false);
  assert.equal(manifest.recordContentsReturned, false);
  assert.deepEqual(manifest.totals, { studies: 2, sermons: 1, total: 3 });
  assert.deepEqual(manifest.accountIds, [OTHER_ID, OWNER_ID].sort());
  assert.deepEqual(manifest.records.studies[0], {
    userId: OWNER_ID,
    book: 'Genesis',
    chapter: 1,
    updatedAt: '2026-12-10T08:30:00.000Z',
    deletedAt: null
  });
  assert.deepEqual(manifest.records.studies[1], {
    userId: OTHER_ID,
    book: 'John',
    chapter: 3,
    updatedAt: '2026-12-11T09:45:00.000Z',
    deletedAt: '2026-12-12T10:00:00.000Z'
  });
  assert.deepEqual(manifest.records.sermons[0], {
    userId: OTHER_ID,
    sermonId: 'sermon-2026-01',
    updatedAt: '2026-12-13T12:00:00.000Z',
    deletedAt: null
  });
  assert.equal(fake.queries.length, 2);
  for (const query of fake.queries) {
    assert.match(query.statement, /SELECT TOP \(5001\)/i);
    assert.match(query.statement, /ORDER BY user_id ASC/i);
    assert.doesNotMatch(query.statement, /sections|sermon_data/i);
    assert.doesNotMatch(query.statement, /\b(MERGE|INSERT|UPDATE|DELETE)\b/i);
  }
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 0);
  await store.close();
});

test('migration manifest rejects more than 5,000 rows per table before returning a partial inventory', async () => {
  const fake = createFakeSql({
    studyManifestRows: Array.from({ length: 5001 }, (_, index) => ({
      user_id: OWNER_ID,
      book: 'Genesis',
      chapter: index + 1,
      updated_at: new Date('2026-12-10T08:30:00.000Z'),
      deleted_at: null
    }))
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  await assert.rejects(store.getMigrationManifest(), /5,000-row per-table limit/);
  assert.equal(fake.queries.length, 2);
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 0);
  await store.close();
});


test('unused info account purge hard-deletes only the four reviewed rows in one serializable transaction', async () => {
  const ownerId = '9288ffb5-f08f-441f-92b4-2730e2d5d8f9';
  const fake = createFakeSql({
    purgeStudyRows: [
      { book: 'Genesis', chapter: 1, deleted_at: null },
      { book: 'Obadiah', chapter: 1, deleted_at: null }
    ],
    purgeSermonRows: [
      { sermon_id: 'sermon-1796362920070', deleted_at: null },
      { sermon_id: 'sermon-fd807250-ae81-44d9-8fe9-05012713182e', deleted_at: null }
    ]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const result = await store.deleteUnusedInfoAccountRecords();

  assert.deepEqual(result, {
    source: 'azure_sql',
    hardDelete: true,
    recordsChanged: true,
    ownerId,
    studiesDeleted: 2,
    sermonsDeleted: 2,
    totalDeleted: 4,
    remainingStudies: 0,
    remainingSermons: 0
  });
  assert.equal(fake.state.committed, 1);
  assert.equal(fake.state.rolledBack, 0);
  assert.equal(fake.queries.filter(query => /DELETE FROM dbo\\.study_records/i.test(query.statement)).length, 2);
  assert.equal(fake.queries.filter(query => /DELETE FROM dbo\\.kerygma_sermons/i.test(query.statement)).length, 2);
  for (const query of fake.queries.filter(query => /DELETE FROM dbo\\./i.test(query.statement))) {
    assert.equal(query.parameters.userId.value, ownerId);
    assert.equal(query.statement.includes('deleted_at IS NULL'), true);
    assert.equal(query.target instanceof Object, true);
  }
  assert.ok(fake.queries.some(query => /SERIALIZABLE/.test(String(query.target.isolation))));
  await store.close();
});

test('unused info account purge aborts without deleting when the source manifest contains an unexpected row', async () => {
  const fake = createFakeSql({
    purgeStudyRows: [
      { book: 'Genesis', chapter: 1, deleted_at: null },
      { book: 'Obadiah', chapter: 1, deleted_at: null },
      { book: 'Micah', chapter: 6, deleted_at: null }
    ],
    purgeSermonRows: [
      { sermon_id: 'sermon-1796362920070', deleted_at: null },
      { sermon_id: 'sermon-fd807250-ae81-44d9-8fe9-05012713182e', deleted_at: null }
    ]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  await assert.rejects(store.deleteUnusedInfoAccountRecords(), error =>
    error.code === 'IBS_INFO_RECORD_DELETE_PRECONDITION'
  );
  assert.equal(fake.queries.some(query => /DELETE FROM dbo\\./i.test(query.statement)), false);
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 1);
  await store.close();
});

test('unused info account purge aborts if source tables have dependent foreign keys or triggers', async () => {
  const fake = createFakeSql({
    foreignKeyRows: [{ dependency_count: 1 }],
    purgeStudyRows: [
      { book: 'Genesis', chapter: 1, deleted_at: null },
      { book: 'Obadiah', chapter: 1, deleted_at: null }
    ],
    purgeSermonRows: [
      { sermon_id: 'sermon-1796362920070', deleted_at: null },
      { sermon_id: 'sermon-fd807250-ae81-44d9-8fe9-05012713182e', deleted_at: null }
    ]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  await assert.rejects(store.deleteUnusedInfoAccountRecords(), error =>
    error.code === 'IBS_INFO_RECORD_DELETE_PRECONDITION'
  );
  assert.equal(fake.queries.some(query => /DELETE FROM dbo\\./i.test(query.statement)), false);
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 1);
  await store.close();
});

test('unused info account purge rolls back if any delete does not affect exactly one row', async () => {
  const fake = createFakeSql({
    purgeStudyRows: [
      { book: 'Genesis', chapter: 1, deleted_at: null },
      { book: 'Obadiah', chapter: 1, deleted_at: null }
    ],
    purgeSermonRows: [
      { sermon_id: 'sermon-1796362920070', deleted_at: null },
      { sermon_id: 'sermon-fd807250-ae81-44d9-8fe9-05012713182e', deleted_at: null }
    ],
    sermonDeleteRowsAffected: [0]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  await assert.rejects(store.deleteUnusedInfoAccountRecords(), error =>
    error.code === 'IBS_INFO_RECORD_DELETE_PRECONDITION'
  );
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 1);
  await store.close();
});

test('study listing is parameterised and restricted to the authenticated owner', async () => {
  const fake = createFakeSql({
    studyRows: [{
      book: 'Genesis',
      chapter: 1,
      sections: '{"observe":"O","interpret":"I","doctrine":"D","apply":"A","_future":{"x":1}}',
      active_section: 'interpret',
      updated_at: new Date('2026-12-03T18:00:00.000Z'),
      deleted_at: null
    }]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const rows = await store.listStudies(OWNER_ID);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].sections.doctrine, 'D');
  assert.deepEqual(rows[0].sections._future, { x: 1 });
  assert.equal(fake.queries.length, 1);
  assert.match(fake.queries[0].statement, /WHERE user_id = @userId/);
  assert.equal(fake.queries[0].parameters.userId.value, OWNER_ID);
  assert.equal(fake.queries[0].parameters.userId.type, 'uniqueidentifier');
  await store.close();
  assert.equal(fake.state.closed, 1);
});

test('sermon listing maps JSON and applies the owner filter', async () => {
  const fake = createFakeSql({
    sermonRows: [{
      sermon_id: 'sermon-1',
      sermon_data: '{"id":"sermon-1","inductiveStudySource":{"sections":{"observe":"O"}}}',
      updated_at: new Date('2026-12-03T18:00:00.000Z'),
      deleted_at: null
    }]
  });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const rows = await store.listSermons(OWNER_ID);

  assert.equal(rows[0].sermon_data.inductiveStudySource.sections.observe, 'O');
  assert.match(fake.queries[0].statement, /WHERE user_id = @userId/);
  assert.equal(fake.queries[0].parameters.userId.value, OWNER_ID);
  await store.close();
});

test('study upserts use the verified owner parameter, parameterised data and one transaction', async () => {
  const fake = createFakeSql();
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const count = await store.upsertStudies(OWNER_ID, [{
    user_id: OTHER_ID,
    book: 'Genesis',
    chapter: 1,
    sections: { observe: 'O', interpret: 'I', doctrine: 'D', apply: 'A' },
    active_section: 'interpret',
    updated_at: '2026-12-03T18:00:00.000Z',
    deleted_at: null
  }]);

  assert.equal(count, 1);
  assert.equal(fake.queries.length, 1);
  assert.match(fake.queries[0].statement, /MERGE dbo\.study_records WITH \(HOLDLOCK\)/);
  assert.equal(fake.queries[0].parameters.userId.value, OWNER_ID);
  assert.equal(fake.queries[0].parameters.book.value, 'Genesis');
  assert.equal(fake.queries[0].parameters.chapter.value, 1);
  assert.equal(fake.state.committed, 1);
  assert.equal(fake.state.rolledBack, 0);
  await store.close();
});

test('Kerygma upserts use the verified owner parameter and parameterised JSON payload', async () => {
  const fake = createFakeSql();
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  const count = await store.upsertSermons(OWNER_ID, [{
    user_id: OTHER_ID,
    sermon_id: 'sermon-1',
    sermon_data: { id: 'sermon-1', title: 'Sermon', nested: { keep: true } },
    updated_at: '2026-12-03T18:00:00.000Z',
    deleted_at: '2026-12-03T18:01:00.000Z'
  }]);

  assert.equal(count, 1);
  assert.match(fake.queries[0].statement, /MERGE dbo\.kerygma_sermons WITH \(HOLDLOCK\)/);
  assert.equal(fake.queries[0].parameters.userId.value, OWNER_ID);
  assert.deepEqual(JSON.parse(fake.queries[0].parameters.sermonData.value).nested, { keep: true });
  assert.equal(fake.state.committed, 1);
  await store.close();
});

test('invalid owner IDs and invalid batches are rejected before connecting to SQL', async () => {
  const fake = createFakeSql();
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  await assert.rejects(store.listStudies('not-a-uuid'), /verified Supabase user UUID/);
  await assert.rejects(store.upsertStudies(OWNER_ID, [{ book: 'Genesis', chapter: 0 }]), /positive integer/);
  await assert.rejects(store.upsertSermons(OWNER_ID, new Array(201).fill({})), /cannot contain more than 200/);
  assert.equal(fake.state.connected, 0);
});

test('failed batch upsert rolls back its transaction', async () => {
  const fake = createFakeSql({ failOnQuery: true });
  const store = createAzureSqlStore({ sql: fake.sql, env: VALID_ENV });
  await assert.rejects(
    store.upsertSermons(OWNER_ID, [{
      sermon_id: 'sermon-1',
      sermon_data: { id: 'sermon-1' },
      updated_at: '2026-12-03T18:00:00.000Z'
    }]),
    /synthetic database failure/
  );
  assert.equal(fake.state.committed, 0);
  assert.equal(fake.state.rolledBack, 1);
  await store.close();
});
