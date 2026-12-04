'use strict';

const PREVIEW_ALLOWED_PATHS = new Set([
  '/api/config',
  '/api/storage/studies',
  '/api/storage/sermons',
  '/api/sermon-ai'
]);

const EVALUATION_SQL_SERVER = 'ibs-eval-jh-2026.database.windows.net';
const EVALUATION_SQL_DATABASE = 'ibs_sql_evaluation';
const EVALUATION_SQL_USER = 'ibs_app_user';

function readHttpsUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password ||
        (parsed.pathname !== '/' && parsed.pathname !== '') || parsed.search || parsed.hash) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

/**
 * Pull-request previews must use a distinct Supabase Auth project and the
 * explicitly named Azure evaluation database. No production variables are
 * accepted as fallbacks.
 */
function getPreviewApiConfiguration(env = process.env) {
  if (env.IS_PULL_REQUEST !== 'true' || env.IBS_PREVIEW_API_ENABLED !== 'true') {
    return { enabled: false, reason: 'Preview storage is not explicitly enabled.' };
  }

  if (env.IBS_PREVIEW_STORAGE_PROVIDER !== 'azure_sql') {
    return { enabled: false, reason: 'The preview storage provider must be azure_sql.' };
  }

  const supabaseUrl = String(env.IBS_PREVIEW_SUPABASE_URL || '').trim();
  const supabaseAnonKey = String(env.IBS_PREVIEW_SUPABASE_ANON_KEY || '').trim();
  const productionSupabaseUrl = String(env.SUPABASE_URL || '').trim();
  const productionSupabaseAnonKey = String(env.SUPABASE_ANON_KEY || '').trim();

  const parsedSupabaseUrl = readHttpsUrl(supabaseUrl);
  if (!parsedSupabaseUrl || !supabaseAnonKey) {
    return { enabled: false, reason: 'Dedicated preview Supabase Auth credentials are missing or invalid.' };
  }
  const parsedProductionSupabaseUrl = readHttpsUrl(productionSupabaseUrl);
  if (parsedProductionSupabaseUrl &&
      parsedSupabaseUrl.origin.toLowerCase() === parsedProductionSupabaseUrl.origin.toLowerCase()) {
    return { enabled: false, reason: 'Preview Auth must not use the production Supabase project.' };
  }
  if (productionSupabaseAnonKey && supabaseAnonKey === productionSupabaseAnonKey) {
    return { enabled: false, reason: 'Preview Auth must use its own Supabase anon key.' };
  }

  const sqlServer = String(env.IBS_PREVIEW_AZURE_SQL_SERVER || '').trim().toLowerCase();
  const sqlDatabase = String(env.IBS_PREVIEW_AZURE_SQL_DATABASE || '').trim();
  const sqlUser = String(env.IBS_PREVIEW_AZURE_SQL_USER || '').trim();
  const sqlPassword = String(env.IBS_PREVIEW_AZURE_SQL_PASSWORD || '');
  const sqlPort = env.IBS_PREVIEW_AZURE_SQL_PORT === undefined || env.IBS_PREVIEW_AZURE_SQL_PORT === ''
    ? 1433
    : Number(env.IBS_PREVIEW_AZURE_SQL_PORT);

  if (sqlServer !== EVALUATION_SQL_SERVER ||
      sqlDatabase !== EVALUATION_SQL_DATABASE ||
      sqlUser !== EVALUATION_SQL_USER ||
      !sqlPassword ||
      !Number.isInteger(sqlPort) || sqlPort < 1 || sqlPort > 65535) {
    return { enabled: false, reason: 'Preview SQL credentials must target the approved Azure evaluation database and application login.' };
  }

  return {
    enabled: true,
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabaseAnonKey,
    storageProvider: 'azure_sql',
    sqlEnv: {
      AZURE_SQL_SERVER: sqlServer,
      AZURE_SQL_DATABASE: sqlDatabase,
      AZURE_SQL_USER: sqlUser,
      AZURE_SQL_PASSWORD: sqlPassword,
      AZURE_SQL_PORT: String(sqlPort)
    },
    clientConfig: {
      supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
      supabaseAnonKey,
      storageProvider: 'azure_sql',
      aiConfigured: Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN),
      geminiConfigured: false,
      cloudflareConfigured: Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN),
      openrouterConfigured: false,
      aiProvider: env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN ? 'cloudflare' : ''
    }
  };
}

function isPreviewApiPathAllowed(pathname) {
  return PREVIEW_ALLOWED_PATHS.has(String(pathname || ''));
}

module.exports = {
  EVALUATION_SQL_DATABASE,
  EVALUATION_SQL_SERVER,
  EVALUATION_SQL_USER,
  getPreviewApiConfiguration,
  isPreviewApiPathAllowed
};
