'use strict';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIVE_SECTIONS = new Set(['observe', 'interpret', 'apply']);
const MAX_BATCH_SIZE = 200;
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
function createCloudflareSqlConnector(options = {}) {
  const resolve4 = options.resolve4 || (host => require('node:dns').promises.resolve4(host));
  const createSocket = options.createSocket || (() => {
    const net = require('node:net');
    return new net.Socket();
  });
  const isIP = options.isIP || (value => require('node:net').isIP(value));

  return async function connectCloudflareSql(connectOptions, _lookup, signal) {
    const host = String(connectOptions && connectOptions.host || '').trim();
    const port = Number(connectOptions && connectOptions.port);
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new TypeError('A valid SQL Server host and port are required.');
    }

    let addresses;
    try {
      addresses = isIP(host) ? [host] : await resolve4(host);
    } catch (error) {
      throw new Error('Cloudflare Workers could not resolve the Azure SQL hostname: ' +
        (error && error.message ? error.message : String(error)));
    }
    if (!Array.isArray(addresses) || !addresses.length) {
      throw new Error('Cloudflare Workers DNS returned no IPv4 addresses for the Azure SQL hostname.');
    }

    let lastError = null;
    for (const address of addresses) {
      if (signal && signal.aborted) {
        throw signal.reason || new Error('Azure SQL connection was aborted.');
      }

      const socket = createSocket();
      try {
        await new Promise((resolve, reject) => {
          let settled = false;
          const cleanup = () => {
            socket.removeListener('connect', onConnect);
            socket.removeListener('error', onError);
            if (signal) signal.removeEventListener('abort', onAbort);
          };
          const finish = (error) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (error) reject(error);
            else resolve();
          };
          const onConnect = () => finish();
          const onError = error => finish(error);
          const onAbort = () => {
            try { socket.destroy(); } catch (_) {}
            finish(signal.reason || new Error('Azure SQL connection was aborted.'));
          };

          socket.once('connect', onConnect);
          socket.once('error', onError);
          if (signal) signal.addEventListener('abort', onAbort, { once: true });
          try {
            socket.connect({ host: address, port });
          } catch (error) {
            finish(error);
          }
        });
        attachCloudflareSocketTrace(socket);
        return socket;
      } catch (error) {
        lastError = error;
        try { socket.destroy(); } catch (_) {}
        if (signal && signal.aborted) {
          throw signal.reason || error;
        }
      }
    }

    throw lastError || new Error('Cloudflare Workers could not connect to Azure SQL.');
  };
}

function attachCloudflareSocketTrace(socket) {
  // Capture TCP lifecycle metadata only. Never inspect socket data buffers.
  socket.on('error', error => {
    const code = error && error.code ? String(error.code).slice(0, 32) : 'unknown';
    const name = error && error.name ? String(error.name).slice(0, 32) : 'Error';
    recordCloudflareSqlTrace('TCP socket error: ' + name + ' (' + code + ')');
  });
  socket.once('end', () => {
    const bytesRead = Number.isFinite(socket.bytesRead) ? socket.bytesRead : -1;
    const bytesWritten = Number.isFinite(socket.bytesWritten) ? socket.bytesWritten : -1;
    recordCloudflareSqlTrace('TCP peer sent EOF (bytesRead=' + bytesRead + ', bytesWritten=' + bytesWritten + ')');
  });
  socket.once('close', hadError => {
    recordCloudflareSqlTrace('TCP socket closed (hadError=' + Boolean(hadError) + ')');
  });
}

let lastCloudflareSqlTrace = [];

function recordCloudflareSqlTrace(message) {
  if (lastCloudflareSqlTrace.length >= 12) return;
  const value = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (value && !lastCloudflareSqlTrace.includes(value)) lastCloudflareSqlTrace.push(value);
}

function attachCloudflareSqlTrace(connection) {
  lastCloudflareSqlTrace = [];
  let packetDirection = '';
  connection.on('debug', message => {
    const value = String(message || '').replace(/\s+/g, ' ').trim();
    // Tedious packet debugging is configured with packet=true and all payload,
    // data and token flags false. Capture only the parsed TDS packet header.
    if (value === 'Received' || value === 'Sent') {
      packetDirection = value;
      return;
    }
    if (/^type:0x[0-9A-F]{2}\([A-Za-z0-9_ -]+\), status:0x[0-9A-F]{2}\([A-Za-z0-9_ ]*\), length:0x[0-9A-F]{4}, spid:0x[0-9A-F]{4}, packetId:0x[0-9A-F]{2}, window:0x[0-9A-F]{2}$/i.test(value)) {
      recordCloudflareSqlTrace('TDS packet ' + (packetDirection || 'unknown') + ': ' + value);
      packetDirection = '';
      return;
    }
    // Capture lifecycle events without logging payloads, data or tokens.
    if (/^State change: [A-Za-z0-9 _-]+ -> [A-Za-z0-9 _-]+$/.test(value) ||
        /^TLS negotiated \([^)]{1,100}\)$/i.test(value) ||
        /^socket ended$/i.test(value)) {
      recordCloudflareSqlTrace(value);
    }
  });
  connection.once('secure', socket => {
    let protocol = '';
    try {
      if (socket && typeof socket.getProtocol === 'function') protocol = socket.getProtocol() || '';
    } catch (_) {}
    recordCloudflareSqlTrace('TLS secure event' + (protocol ? ' (' + protocol + ')' : ''));
  });
  // Record only numeric SQL Server message metadata. Free-text server
  // messages can contain values from application data, so they are excluded.
  for (const eventName of ['errorMessage', 'infoMessage']) {
    connection.on(eventName, message => {
      const number = Number.isInteger(message && message.number) ? message.number : null;
      const state = Number.isInteger(message && message.state) ? message.state : null;
      const severity = Number.isInteger(message && message.class) ? message.class : null;
      if (number === null && state === null && severity === null) return;
      recordCloudflareSqlTrace(
        'SQL Server ' + (eventName === 'errorMessage' ? 'error' : 'info') +
        ' token: number=' + (number === null ? 'unknown' : number) +
        ', state=' + (state === null ? 'unknown' : state) +
        ', severity=' + (severity === null ? 'unknown' : severity)
      );
    });
  }
  connection.once('retry', () => recordCloudflareSqlTrace('Tedious login retry'));
  connection.once('end', () => recordCloudflareSqlTrace('Tedious connection ended'));
}

function getLastCloudflareSqlTrace() {
  return lastCloudflareSqlTrace.slice();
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
  return {
    server,
    port: portValue,
    database,
    user,
    password,
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
    ...(isCloudflareWorkers ? {
      // node-mssql calls beforeConnect before Tedious starts connecting. Attach
      // only state/TLS lifecycle listeners; do not enable payload or wire dumps.
      beforeConnect: attachCloudflareSqlTrace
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
        tdsVersion: '8_0',
        connector: createCloudflareSqlConnector(),
        // Tedious packet debug emits only the eight-byte TDS packet header.
        // Never enable data, payload or token logging in Workers.
        debug: { packet: true, data: false, payload: false, token: false }
      } : {})
    },
    connectionTimeout: 15000,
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

  async function close() {
    if (!poolPromise) return;
    const pool = await poolPromise.catch(() => null);
    poolPromise = null;
    if (pool && typeof pool.close === 'function') await pool.close();
  }

  return Object.freeze({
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
  getLastCloudflareSqlTrace,
  mapSermonRow,
  mapStudyRow,
  normalizeSermonRow,
  normalizeStudyRow
};
