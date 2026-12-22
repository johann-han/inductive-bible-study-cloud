'use strict';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIVE_SECTIONS = new Set(['observe', 'interpret', 'apply']);
const MAX_BATCH_SIZE = 200;
const MAX_MIGRATION_MANIFEST_ROWS = 5000;
const UNUSED_INFO_ACCOUNT_OWNER_ID = '9288ffb5-f08f-441f-92b4-2730e2d5d8f9';
const UNUSED_INFO_STUDY_KEYS = Object.freeze([
  Object.freeze({ book: 'Genesis', chapter: 1 }),
  Object.freeze({ book: 'Obadiah', chapter: 1 })
]);
const UNUSED_INFO_SERMON_KEYS = Object.freeze([
  'sermon-1796362920070',
  'sermon-fd807250-ae81-44d9-8fe9-05012713182e'
]);
const MAX_BOOK_LENGTH = 80;
const MAX_SERMON_ID_LENGTH = 191;

function inputError(message) {
  const error = new TypeError(message);
  error.statusCode = 400;
  return error;
}

/**
 * Tedious normally delegates hostname resolution to dns.lookup(), which is
 * not implemented by the Workers runtime. In Workers, resolve the SQL host
 * with DNS-over-HTTPS and connect to the resolved IP through node:net (which
 * is backed by Cloudflare's outbound TCP socket API). Tedious still performs
 * TLS using the configured SQL hostname, preserving certificate/SNI checks.
 *
 * Dependencies are injectable so the connection path can be tested without
 * opening a real database connection.
 */
const { createCloudflareSqlDuplex } = require('./cloudflare-sql-duplex.cjs');

function createCloudflareSqlConnector(options = {}) {
  const connectSocket = options.connectSocket || ((address, socketOptions) => {
    const connect = globalThis.__IBS_CLOUDFLARE_SQL_SOCKET_CONNECT;
    if (typeof connect !== 'function') {
      throw new Error('Cloudflare native SQL socket connector was not installed by the Worker entrypoint.');
    }
    return connect(address, socketOptions);
  });

  return async function connectCloudflareSql(connectOptions, _lookup, signal) {
    const host = String(connectOptions && connectOptions.host || '').trim();
    const port = Number(connectOptions && connectOptions.port);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new TypeError('A valid SQL Server host and port are required.');
    }

    let socket;
    try {
      // Establish TLS at the Cloudflare transport layer before any TDS bytes
      // are sent. Cloudflare validates the certificate and hostname because
      // the Azure SQL DNS hostname is passed directly to cloudflare:sockets.
      socket = connectSocket(
        { hostname: host, port },
        { secureTransport: 'on', allowHalfOpen: true }
      );
      if (!socket || !socket.opened || !socket.readable || !socket.writable) {
        throw new TypeError('Cloudflare did not return a native TCP socket.');
      }

      let abortHandler;
      const abortPromise = signal
        ? new Promise((_, reject) => {
            abortHandler = () => {
              const reason = signal.reason || new Error('Azure SQL connection was aborted.');
              Promise.resolve(socket.close()).catch(() => undefined);
              reject(reason);
            };
            if (signal.aborted) abortHandler();
            else signal.addEventListener('abort', abortHandler, { once: true });
          })
        : null;

      try {
        await (abortPromise
          ? Promise.race([socket.opened, abortPromise])
          : socket.opened);
        if (signal && signal.aborted) {
          throw signal.reason || new Error('Azure SQL connection was aborted.');
        }
      } finally {
        if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      }

      recordSqlConnectionTrace('Cloudflare native TLS socket opened');
      return createCloudflareSqlDuplex(socket, recordSqlConnectionTrace);
    } catch (error) {
      if (socket) Promise.resolve(socket.close()).catch(() => undefined);
      throw new Error(
        'Cloudflare could not establish the native TLS connection to Azure SQL: ' +
        (error && error.message ? String(error.message).slice(0, 180) : String(error).slice(0, 180)),
        { cause: error }
      );
    }
  };
}

let lastSqlConnectionTrace = [];

function recordSqlConnectionTrace(message) {
  if (lastSqlConnectionTrace.length >= 24) return;
  const value = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (value && !lastSqlConnectionTrace.includes(value)) lastSqlConnectionTrace.push(value);
}

function attachSqlConnectionTrace(connection) {
  lastSqlConnectionTrace = [];
  let packetDirection = '';
  recordSqlConnectionTrace('Tedious beforeConnect hook attached');
  connection.on('debug', message => {
    const value = String(message || '').replace(/\s+/g, ' ').trim();
    // Tedious packet debugging is configured with packet=true and all payload,
    // data and token flags false. Capture only the parsed TDS packet header.
    if (value === 'Received' || value === 'Sent') {
      packetDirection = value;
      return;
    }
    if (/^type:0x[0-9A-F]{2}\([A-Za-z0-9_ -]+\), status:0x[0-9A-F]{2}\([A-Za-z0-9_ ]*\), length:0x[0-9A-F]{4}, spid:0x[0-9A-F]{4}, packetId:0x[0-9A-F]{2}, window:0x[0-9A-F]{2}$/i.test(value)) {
      recordSqlConnectionTrace('TDS packet ' + (packetDirection || 'unknown') + ': ' + value);
      packetDirection = '';
      return;
    }
    // Capture lifecycle events without logging payloads, data or tokens.
    if (/^State change: [A-Za-z0-9 _-]+ -> [A-Za-z0-9 _-]+$/.test(value) ||
        /^TLS negotiated \([^)]{1,100}\)$/i.test(value) ||
        /^socket ended$/i.test(value)) {
      recordSqlConnectionTrace(value);
    }
  });
  connection.once('secure', socket => {
    let protocol = '';
    try {
      if (socket && typeof socket.getProtocol === 'function') protocol = socket.getProtocol() || '';
    } catch (_) {}
    recordSqlConnectionTrace('TLS secure event' + (protocol ? ' (' + protocol + ')' : ''));
  });
  // Record only numeric SQL Server message metadata. Free-text server
  // messages can contain values from application data, so they are excluded.
  for (const eventName of ['errorMessage', 'infoMessage']) {
    connection.on(eventName, message => {
      const number = Number.isInteger(message && message.number) ? message.number : null;
      const state = Number.isInteger(message && message.state) ? message.state : null;
      const severity = Number.isInteger(message && message.class) ? message.class : null;
      if (number === null && state === null && severity === null) return;
      recordSqlConnectionTrace(
        'SQL Server ' + (eventName === 'errorMessage' ? 'error' : 'info') +
        ' token: number=' + (number === null ? 'unknown' : number) +
        ', state=' + (state === null ? 'unknown' : state) +
        ', severity=' + (severity === null ? 'unknown' : severity)
      );
    });
  }
  connection.once('retry', () => recordSqlConnectionTrace('Tedious login retry'));
  connection.once('end', () => recordSqlConnectionTrace('Tedious connection ended'));
}

function getLastSqlConnectionTrace() {
  return lastSqlConnectionTrace.slice();
}

function getAzureSqlConfig(env = process.env) {
  const server = String(env.AZURE_SQL_SERVER || '').trim();
  const database = String(env.AZURE_SQL_DATABASE || '').trim();
  const user = String(env.AZURE_SQL_USER || '').trim();
  const password = String(env.AZURE_SQL_PASSWORD || '');
  const portValue = env.AZURE_SQL_PORT === undefined || env.AZURE_SQL_PORT === ''
    ? 1433
    : Number(env.AZURE_SQL_PORT);

  if (!server || !database || !user || !password) {
    const missing = [];
    if (!server) missing.push('AZURE_SQL_SERVER');
    if (!database) missing.push('AZURE_SQL_DATABASE');
    if (!user) missing.push('AZURE_SQL_USER');
    if (!password) missing.push('AZURE_SQL_PASSWORD');
    const error = new Error('Azure SQL configuration is incomplete. Missing: ' + missing.join(', ') + '.');
    error.code = 'AZURE_SQL_CONFIG_MISSING';
    error.statusCode = 503;
    throw error;
  }

  if (!/^[a-z0-9.-]+$/i.test(server) || server.startsWith('.') || server.endsWith('.')) {
    throw inputError('AZURE_SQL_SERVER must be a hostname only, without a protocol or port.');
  }
  if (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535) {
    throw inputError('AZURE_SQL_PORT must be a valid TCP port.');
  }

  const isCloudflareWorkers = env.IBS_CLOUDFLARE_WORKERS === 'true';
  const enableSqlConnectionTrace = isCloudflareWorkers || env.IS_PULL_REQUEST === 'true';
  return {
    server,
    port: portValue,
    database,
    user,
    password,
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
    ...(enableSqlConnectionTrace ? {
      // Trace only connection state, TLS lifecycle and packet headers in preview.
      // No SQL payload, token, credential or study content is captured.
      beforeConnect: attachSqlConnectionTrace
    } : {}),
    options: {
      // TDS 7.x negotiates TLS through a generic Duplex stream in Tedious.
      // Cloudflare Workers requires native socket TLS upgrades, so the Worker
      // path uses TDS 8.0: TLS is established on the TCP socket before TDS.
      encrypt: isCloudflareWorkers ? 'strict' : true,
      trustServerCertificate: false,
      enableArithAbort: true,
      useUTC: true,
      appName: 'IBS-Azure-SQL-Evaluation',
      ...(isCloudflareWorkers ? {
        connector: createCloudflareSqlConnector()
      } : {}),
      ...(enableSqlConnectionTrace ? {
        // Packet mode records only TDS packet headers; data, payload and token
        // diagnostics remain disabled for both Render and Cloudflare previews.
        debug: { packet: true, data: false, payload: false, token: false }
      } : {})
    },
    // Preview connections allow time for Azure SQL serverless auto-resume.
    // Keep the existing 15-second timeout unchanged outside preview.
    connectionTimeout: enableSqlConnectionTrace ? 60000 : 15000,
    requestTimeout: 30000
  };
}

function assertOwnerId(userId) {
  const value = String(userId || '').trim();
  if (!UUID_PATTERN.test(value)) throw inputError('A verified Supabase user UUID is required.');
  return value;
}

function parseTimestamp(value, fieldName, nullable = false) {
  if ((value === null || value === undefined || value === '') && nullable) return null;
  if (value === null || value === undefined || value === '') {
    throw inputError(fieldName + ' is required.');
  }
  const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw inputError(fieldName + ' must be a valid timestamp.');
  return parsed;
}

function parseJsonObject(value, fieldName) {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch (_) {
      throw inputError(fieldName + ' must contain valid JSON.');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw inputError(fieldName + ' must be a JSON object.');
  }
  try {
    return JSON.stringify(parsed);
  } catch (_) {
    throw inputError(fieldName + ' could not be serialised as JSON.');
  }
}

function normalizeBatch(rows, normalizer, label) {
  if (!Array.isArray(rows)) throw inputError(label + ' rows must be an array.');
  if (rows.length > MAX_BATCH_SIZE) {
    throw inputError(label + ' batches cannot contain more than ' + MAX_BATCH_SIZE + ' rows.');
  }
  return rows.map(normalizer);
}

function normalizeStudyRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw inputError('Each study row must be an object.');
  }
  const book = String(row.book || '').trim();
  const chapter = Number(row.chapter);
  const activeSection = String(row.active_section || 'observe').trim().toLowerCase();

  if (!book || book.length > MAX_BOOK_LENGTH) {
    throw inputError('Study book must contain between 1 and ' + MAX_BOOK_LENGTH + ' characters.');
  }
  if (!Number.isSafeInteger(chapter) || chapter < 1) {
    throw inputError('Study chapter must be a positive integer.');
  }
  if (!ACTIVE_SECTIONS.has(activeSection)) {
    throw inputError('Study active_section must be observe, interpret, or apply.');
  }

  return {
    book,
    chapter,
    sectionsJson: parseJsonObject(row.sections, 'Study sections'),
    activeSection,
    updatedAt: parseTimestamp(row.updated_at || new Date(), 'Study updated_at'),
    deletedAt: parseTimestamp(row.deleted_at, 'Study deleted_at', true)
  };
}

function normalizeSermonRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw inputError('Each Kerygma sermon row must be an object.');
  }
  const sermonId = String(row.sermon_id || '').trim();
  if (!sermonId || sermonId.length > MAX_SERMON_ID_LENGTH) {
    throw inputError('Sermon ID must contain between 1 and ' + MAX_SERMON_ID_LENGTH + ' characters.');
  }
  return {
    sermonId,
    sermonDataJson: parseJsonObject(row.sermon_data, 'Sermon data'),
    updatedAt: parseTimestamp(row.updated_at || new Date(), 'Sermon updated_at'),
    deletedAt: parseTimestamp(row.deleted_at, 'Sermon deleted_at', true)
  };
}

function toIsoTimestamp(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function parseStoredJsonObject(value, fieldName) {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Azure SQL returned an invalid ' + fieldName + ' JSON object.');
  }
  return parsed;
}

function mapStudyRow(row) {
  return {
    book: row.book,
    chapter: Number(row.chapter),
    sections: parseStoredJsonObject(row.sections, 'study sections'),
    active_section: row.active_section,
    updated_at: toIsoTimestamp(row.updated_at),
    deleted_at: toIsoTimestamp(row.deleted_at)
  };
}

function mapSermonRow(row) {
  return {
    sermon_id: row.sermon_id,
    sermon_data: parseStoredJsonObject(row.sermon_data, 'sermon data'),
    updated_at: toIsoTimestamp(row.updated_at),
    deleted_at: toIsoTimestamp(row.deleted_at)
  };
}

function createAzureSqlStore(options = {}) {
  const sql = options.sql;
  const env = options.env || process.env;
  if (!sql || typeof sql.ConnectionPool !== 'function' || typeof sql.Transaction !== 'function') {
    throw new TypeError('A compatible mssql driver must be provided.');
  }

  let poolPromise = null;

  async function getPool() {
    if (!poolPromise) {
      const config = getAzureSqlConfig(env);
      const pool = new sql.ConnectionPool(config);
      poolPromise = pool.connect().then(() => pool).catch(error => {
        poolPromise = null;
        throw error;
      });
    }
    return poolPromise;
  }

  async function getMigrationAudit() {
    const pool = await getPool();
    const [studyResult, sermonResult] = await Promise.all([
      pool.request().query(
        'SELECT CONVERT(nvarchar(36), user_id) AS user_id, COUNT_BIG(1) AS total_rows, ' +
        'SUM(CONVERT(bigint, CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END)) AS active_rows, ' +
        'SUM(CONVERT(bigint, CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END)) AS deleted_rows, ' +
        'MIN(updated_at) AS oldest_updated_at, MAX(updated_at) AS newest_updated_at ' +
        'FROM dbo.study_records GROUP BY user_id;'
      ),
      pool.request().query(
        'SELECT CONVERT(nvarchar(36), user_id) AS user_id, COUNT_BIG(1) AS total_rows, ' +
        'SUM(CONVERT(bigint, CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END)) AS active_rows, ' +
        'SUM(CONVERT(bigint, CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END)) AS deleted_rows, ' +
        'MIN(updated_at) AS oldest_updated_at, MAX(updated_at) AS newest_updated_at ' +
        'FROM dbo.kerygma_sermons GROUP BY user_id;'
      )
    ]);

    const accountsById = new Map();
    const emptySummary = () => ({
      totalRows: 0,
      activeRows: 0,
      softDeletedRows: 0,
      oldestUpdatedAt: null,
      newestUpdatedAt: null
    });
    const asCount = (value, field) => {
      const count = Number(value);
      if (!Number.isSafeInteger(count) || count < 0) {
        throw new Error('Azure SQL returned an invalid migration audit count for ' + field + '.');
      }
      return count;
    };
    const getAccount = value => {
      const userId = assertOwnerId(value).toLowerCase();
      if (!accountsById.has(userId)) {
        accountsById.set(userId, {
          userId,
          studies: emptySummary(),
          sermons: emptySummary()
        });
      }
      return accountsById.get(userId);
    };
    const applyRows = (rows, collection) => {
      for (const row of rows || []) {
        const summary = getAccount(row.user_id)[collection];
        summary.totalRows = asCount(row.total_rows, collection + '.total_rows');
        summary.activeRows = asCount(row.active_rows, collection + '.active_rows');
        summary.softDeletedRows = asCount(row.deleted_rows, collection + '.deleted_rows');
        summary.oldestUpdatedAt = toIsoTimestamp(row.oldest_updated_at);
        summary.newestUpdatedAt = toIsoTimestamp(row.newest_updated_at);
        if (summary.activeRows + summary.softDeletedRows !== summary.totalRows) {
          throw new Error('Azure SQL returned inconsistent migration audit counts for ' + collection + '.');
        }
      }
    };

    applyRows(studyResult.recordset, 'studies');
    applyRows(sermonResult.recordset, 'sermons');

    const accounts = Array.from(accountsById.values())
      .sort((left, right) => left.userId.localeCompare(right.userId));
    const totals = accounts.reduce((result, account) => {
      for (const collection of ['studies', 'sermons']) {
        result[collection].totalRows += account[collection].totalRows;
        result[collection].activeRows += account[collection].activeRows;
        result[collection].softDeletedRows += account[collection].softDeletedRows;
        const oldest = account[collection].oldestUpdatedAt;
        const newest = account[collection].newestUpdatedAt;
        if (oldest && (!result[collection].oldestUpdatedAt || oldest < result[collection].oldestUpdatedAt)) {
          result[collection].oldestUpdatedAt = oldest;
        }
        if (newest && (!result[collection].newestUpdatedAt || newest > result[collection].newestUpdatedAt)) {
          result[collection].newestUpdatedAt = newest;
        }
      }
      return result;
    }, { studies: emptySummary(), sermons: emptySummary() });

    return {
      generatedAt: new Date().toISOString(),
      source: 'azure_sql',
      readOnly: true,
      accounts,
      totals
    };
  }


  async function getMigrationManifest() {
    const pool = await getPool();
    const [studyResult, sermonResult] = await Promise.all([
      pool.request().query(
        'SELECT TOP (5001) CONVERT(nvarchar(36), user_id) AS user_id, ' +
        'book, chapter, updated_at, deleted_at ' +
        'FROM dbo.study_records ORDER BY user_id ASC, book ASC, chapter ASC;'
      ),
      pool.request().query(
        'SELECT TOP (5001) CONVERT(nvarchar(36), user_id) AS user_id, ' +
        'sermon_id, updated_at, deleted_at ' +
        'FROM dbo.kerygma_sermons ORDER BY user_id ASC, sermon_id ASC;'
      )
    ]);

    const studyRows = studyResult.recordset || [];
    const sermonRows = sermonResult.recordset || [];
    if (studyRows.length > MAX_MIGRATION_MANIFEST_ROWS || sermonRows.length > MAX_MIGRATION_MANIFEST_ROWS) {
      throw new Error('Azure SQL migration manifest exceeds the safe 5,000-row per-table limit.');
    }

    const studies = studyRows.map(row => {
      const userId = assertOwnerId(row.user_id).toLowerCase();
      const book = String(row.book || '').trim();
      const chapter = Number(row.chapter);
      const updatedAt = toIsoTimestamp(row.updated_at);
      const deletedAt = toIsoTimestamp(row.deleted_at);
      if (!book || book.length > MAX_BOOK_LENGTH || !Number.isSafeInteger(chapter) || chapter < 1 || !updatedAt) {
        throw new Error('Azure SQL returned an invalid study migration manifest row.');
      }
      return { userId, book, chapter, updatedAt, deletedAt };
    });

    const sermons = sermonRows.map(row => {
      const userId = assertOwnerId(row.user_id).toLowerCase();
      const sermonId = String(row.sermon_id || '').trim();
      const updatedAt = toIsoTimestamp(row.updated_at);
      const deletedAt = toIsoTimestamp(row.deleted_at);
      if (!sermonId || sermonId.length > MAX_SERMON_ID_LENGTH || !updatedAt) {
        throw new Error('Azure SQL returned an invalid Kerygma migration manifest row.');
      }
      return { userId, sermonId, updatedAt, deletedAt };
    });

    const studyKeys = new Set();
    for (const row of studies) {
      const key = JSON.stringify([row.userId, row.book.toLocaleLowerCase('en-US'), row.chapter]);
      if (studyKeys.has(key)) throw new Error('Azure SQL returned duplicate study migration manifest keys.');
      studyKeys.add(key);
    }
    const sermonKeys = new Set();
    for (const row of sermons) {
      const key = JSON.stringify([row.userId, row.sermonId.toLocaleLowerCase('en-US')]);
      if (sermonKeys.has(key)) throw new Error('Azure SQL returned duplicate Kerygma migration manifest keys.');
      sermonKeys.add(key);
    }

    const accountIds = Array.from(new Set([
      ...studies.map(row => row.userId),
      ...sermons.map(row => row.userId)
    ])).sort();

    return {
      generatedAt: new Date().toISOString(),
      source: 'azure_sql',
      readOnly: true,
      recordsChanged: false,
      recordContentsReturned: false,
      totals: {
        studies: studies.length,
        sermons: sermons.length,
        total: studies.length + sermons.length
      },
      accountIds,
      records: { studies, sermons }
    };
  }

  async function listStudies(userId) {
    const ownerId = assertOwnerId(userId);
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.UniqueIdentifier, ownerId)
      .query(
        'SELECT book, chapter, sections, active_section, updated_at, deleted_at ' +
        'FROM dbo.study_records WHERE user_id = @userId ' +
        'ORDER BY updated_at DESC, book ASC, chapter ASC;'
      );
    return (result.recordset || []).map(mapStudyRow);
  }

  async function upsertStudies(userId, rows) {
    const ownerId = assertOwnerId(userId);
    const normalizedRows = normalizeBatch(rows, normalizeStudyRow, 'Study');
    if (!normalizedRows.length) return 0;

    const pool = await getPool();
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL && sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      for (const row of normalizedRows) {
        const request = new sql.Request(transaction);
        request
          .input('userId', sql.UniqueIdentifier, ownerId)
          .input('book', sql.NVarChar(MAX_BOOK_LENGTH), row.book)
          .input('chapter', sql.Int, row.chapter)
          .input('sections', sql.NVarChar(sql.MAX), row.sectionsJson)
          .input('activeSection', sql.NVarChar(16), row.activeSection)
          .input('updatedAt', sql.DateTime2(3), row.updatedAt)
          .input('deletedAt', sql.DateTime2(3), row.deletedAt);

        await request.query(
          'MERGE dbo.study_records WITH (HOLDLOCK) AS target ' +
          'USING (SELECT @userId AS user_id, @book AS book, @chapter AS chapter, ' +
          '@sections AS sections, @activeSection AS active_section, ' +
          '@updatedAt AS updated_at, @deletedAt AS deleted_at) AS source ' +
          'ON target.user_id = source.user_id AND target.book = source.book ' +
          'AND target.chapter = source.chapter ' +
          'WHEN MATCHED THEN UPDATE SET sections = source.sections, ' +
          'active_section = source.active_section, updated_at = source.updated_at, ' +
          'deleted_at = source.deleted_at ' +
          'WHEN NOT MATCHED BY TARGET THEN INSERT ' +
          '(user_id, book, chapter, sections, active_section, updated_at, deleted_at) ' +
          'VALUES (source.user_id, source.book, source.chapter, source.sections, ' +
          'source.active_section, source.updated_at, source.deleted_at);'
        );
      }
      await transaction.commit();
      return normalizedRows.length;
    } catch (error) {
      try { await transaction.rollback(); } catch (_) {}
      throw error;
    }
  }

  async function listSermons(userId) {
    const ownerId = assertOwnerId(userId);
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.UniqueIdentifier, ownerId)
      .query(
        'SELECT sermon_id, sermon_data, updated_at, deleted_at ' +
        'FROM dbo.kerygma_sermons WHERE user_id = @userId ' +
        'ORDER BY updated_at DESC, sermon_id ASC;'
      );
    return (result.recordset || []).map(mapSermonRow);
  }

  async function upsertSermons(userId, rows) {
    const ownerId = assertOwnerId(userId);
    const normalizedRows = normalizeBatch(rows, normalizeSermonRow, 'Kerygma sermon');
    if (!normalizedRows.length) return 0;

    const pool = await getPool();
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL && sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      for (const row of normalizedRows) {
        const request = new sql.Request(transaction);
        request
          .input('userId', sql.UniqueIdentifier, ownerId)
          .input('sermonId', sql.NVarChar(MAX_SERMON_ID_LENGTH), row.sermonId)
          .input('sermonData', sql.NVarChar(sql.MAX), row.sermonDataJson)
          .input('updatedAt', sql.DateTime2(3), row.updatedAt)
          .input('deletedAt', sql.DateTime2(3), row.deletedAt);

        await request.query(
          'MERGE dbo.kerygma_sermons WITH (HOLDLOCK) AS target ' +
          'USING (SELECT @userId AS user_id, @sermonId AS sermon_id, ' +
          '@sermonData AS sermon_data, @updatedAt AS updated_at, ' +
          '@deletedAt AS deleted_at) AS source ' +
          'ON target.user_id = source.user_id AND target.sermon_id = source.sermon_id ' +
          'WHEN MATCHED THEN UPDATE SET sermon_data = source.sermon_data, ' +
          'updated_at = source.updated_at, deleted_at = source.deleted_at ' +
          'WHEN NOT MATCHED BY TARGET THEN INSERT ' +
          '(user_id, sermon_id, sermon_data, updated_at, deleted_at) ' +
          'VALUES (source.user_id, source.sermon_id, source.sermon_data, ' +
          'source.updated_at, source.deleted_at);'
        );
      }
      await transaction.commit();
      return normalizedRows.length;
    } catch (error) {
      try { await transaction.rollback(); } catch (_) {}
      throw error;
    }
  }


  async function deleteUnusedInfoAccountRecords() {
    const ownerId = assertOwnerId(UNUSED_INFO_ACCOUNT_OWNER_ID);
    const pool = await getPool();
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL && sql.ISOLATION_LEVEL.SERIALIZABLE);

    try {
      const dependencyCheck = await new sql.Request(transaction).query(
        'SELECT COUNT_BIG(1) AS dependency_count FROM sys.foreign_keys ' +
        'WHERE referenced_object_id IN (OBJECT_ID(N\'dbo.study_records\'), OBJECT_ID(N\'dbo.kerygma_sermons\'));'
      );
      const triggerCheck = await new sql.Request(transaction).query(
        'SELECT COUNT_BIG(1) AS trigger_count FROM sys.triggers ' +
        'WHERE parent_id IN (OBJECT_ID(N\'dbo.study_records\'), OBJECT_ID(N\'dbo.kerygma_sermons\'));'
      );
      const dependencyCount = Number(dependencyCheck.recordset?.[0]?.dependency_count ?? 0);
      const triggerCount = Number(triggerCheck.recordset?.[0]?.trigger_count ?? 0);
      if (!Number.isSafeInteger(dependencyCount) || dependencyCount !== 0 ||
          !Number.isSafeInteger(triggerCount) || triggerCount !== 0) {
        const error = new Error('The source tables have dependent foreign keys or triggers; deletion was stopped.');
        error.code = 'IBS_INFO_RECORD_DELETE_PRECONDITION';
        throw error;
      }

      const studyRequest = new sql.Request(transaction);
      studyRequest.input('userId', sql.UniqueIdentifier, ownerId);
      const studyResult = await studyRequest.query(
        'SELECT book, chapter, deleted_at FROM dbo.study_records WITH (UPDLOCK, HOLDLOCK) ' +
        'WHERE user_id = @userId ORDER BY book ASC, chapter ASC;'
      );
      const actualStudies = (studyResult.recordset || []).map(row => ({
        book: String(row.book || '').trim(),
        chapter: Number(row.chapter),
        deletedAt: toIsoTimestamp(row.deleted_at)
      }));
      const expectedStudies = UNUSED_INFO_STUDY_KEYS.map(row => ({
        book: row.book,
        chapter: row.chapter,
        deletedAt: null
      }));
      if (JSON.stringify(actualStudies) !== JSON.stringify(expectedStudies)) {
        const error = new Error('The info@ account study keys no longer match the reviewed two-record manifest; no records were deleted.');
        error.code = 'IBS_INFO_RECORD_DELETE_PRECONDITION';
        throw error;
      }

      const sermonRequest = new sql.Request(transaction);
      sermonRequest.input('userId', sql.UniqueIdentifier, ownerId);
      const sermonResult = await sermonRequest.query(
        'SELECT sermon_id, deleted_at FROM dbo.kerygma_sermons WITH (UPDLOCK, HOLDLOCK) ' +
        'WHERE user_id = @userId ORDER BY sermon_id ASC;'
      );
      const actualSermons = (sermonResult.recordset || []).map(row => ({
        sermonId: String(row.sermon_id || '').trim(),
        deletedAt: toIsoTimestamp(row.deleted_at)
      }));
      const expectedSermons = UNUSED_INFO_SERMON_KEYS.slice().sort().map(sermonId => ({
        sermonId,
        deletedAt: null
      }));
      if (JSON.stringify(actualSermons) !== JSON.stringify(expectedSermons)) {
        const error = new Error('The info@ account sermon keys no longer match the reviewed two-record manifest; no records were deleted.');
        error.code = 'IBS_INFO_RECORD_DELETE_PRECONDITION';
        throw error;
      }

      let studyDeleteCount = 0;
      for (const key of UNUSED_INFO_STUDY_KEYS) {
        const request = new sql.Request(transaction);
        request
          .input('userId', sql.UniqueIdentifier, ownerId)
          .input('book', sql.NVarChar(MAX_BOOK_LENGTH), key.book)
          .input('chapter', sql.Int, key.chapter);
        const result = await request.query(
          'DELETE FROM dbo.study_records ' +
          'WHERE user_id = @userId AND book = @book AND chapter = @chapter AND deleted_at IS NULL;'
        );
        const affected = Number(result.rowsAffected?.[0] ?? 0);
        if (affected !== 1) {
          const error = new Error('A reviewed IBS study row was not deleted exactly once; the transaction was rolled back.');
          error.code = 'IBS_INFO_RECORD_DELETE_PRECONDITION';
          throw error;
        }
        studyDeleteCount += affected;
      }

      let sermonDeleteCount = 0;
      for (const sermonId of UNUSED_INFO_SERMON_KEYS) {
        const request = new sql.Request(transaction);
        request
          .input('userId', sql.UniqueIdentifier, ownerId)
          .input('sermonId', sql.NVarChar(MAX_SERMON_ID_LENGTH), sermonId);
        const result = await request.query(
          'DELETE FROM dbo.kerygma_sermons ' +
          'WHERE user_id = @userId AND sermon_id = @sermonId AND deleted_at IS NULL;'
        );
        const affected = Number(result.rowsAffected?.[0] ?? 0);
        if (affected !== 1) {
          const error = new Error('A reviewed Kerygma sermon row was not deleted exactly once; the transaction was rolled back.');
          error.code = 'IBS_INFO_RECORD_DELETE_PRECONDITION';
          throw error;
        }
        sermonDeleteCount += affected;
      }

      const remainingStudiesRequest = new sql.Request(transaction);
      remainingStudiesRequest.input('userId', sql.UniqueIdentifier, ownerId);
      const remainingStudies = await remainingStudiesRequest.query(
        'SELECT COUNT_BIG(1) AS remaining_rows FROM dbo.study_records WHERE user_id = @userId;'
      );
      const remainingSermonsRequest = new sql.Request(transaction);
      remainingSermonsRequest.input('userId', sql.UniqueIdentifier, ownerId);
      const remainingSermons = await remainingSermonsRequest.query(
        'SELECT COUNT_BIG(1) AS remaining_rows FROM dbo.kerygma_sermons WHERE user_id = @userId;'
      );
      const remainingStudyCount = Number(remainingStudies.recordset?.[0]?.remaining_rows ?? -1);
      const remainingSermonCount = Number(remainingSermons.recordset?.[0]?.remaining_rows ?? -1);
      if (remainingStudyCount !== 0 || remainingSermonCount !== 0) {
        const error = new Error('Source verification found remaining records for the info@ account; the transaction was rolled back.');
        error.code = 'IBS_INFO_RECORD_DELETE_PRECONDITION';
        throw error;
      }

      await transaction.commit();
      return {
        source: 'azure_sql',
        hardDelete: true,
        recordsChanged: true,
        ownerId,
        studiesDeleted: studyDeleteCount,
        sermonsDeleted: sermonDeleteCount,
        totalDeleted: studyDeleteCount + sermonDeleteCount,
        remainingStudies: remainingStudyCount,
        remainingSermons: remainingSermonCount
      };
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        error.rollbackFailed = true;
      }
      throw error;
    }
  }

  async function close() {
    if (!poolPromise) return;
    const pool = await poolPromise.catch(() => null);
    poolPromise = null;
    if (pool && typeof pool.close === 'function') await pool.close();
  }

  return Object.freeze({
    getMigrationAudit,
    getMigrationManifest,
    deleteUnusedInfoAccountRecords,
    listStudies,
    upsertStudies,
    listSermons,
    upsertSermons,
    close
  });
}

module.exports = {
  MAX_BATCH_SIZE,
  createCloudflareSqlConnector,
  createAzureSqlStore,
  getAzureSqlConfig,
  getLastSqlConnectionTrace,
  // Backward-compatible alias for callers using the former Workers-only name.
  getLastCloudflareSqlTrace: getLastSqlConnectionTrace,
  mapSermonRow,
  mapStudyRow,
  normalizeSermonRow,
  normalizeStudyRow
};
