'use strict';

const PREVIEW_ALLOWED_PATHS = new Set([
  '/api/config',
  // Read-only identity check needed to unlock the isolated PR preview for configured admins.
  // Tester management and all other production account/admin APIs remain disabled.
  '/api/admin/status',
  '/api/account/activate',
  '/api/kerygma/bible-passage',
  '/api/storage/studies',
  '/api/storage/sermons',
  '/api/storage/diagnostics',
  // Administrator-only metadata inventory; never returns row content or mutates source records.
  '/api/storage/migration-audit',
  // Record keys and timestamps only; no source payloads are selected or returned.
  '/api/storage/migration-manifest',
  // One fixed-owner, admin-only cleanup for the reviewed unused info@ source records.
  '/api/storage/delete-unused-info-account-records',
  // One-time admin-only transfer of the five reviewed IBS records to isolated Supabase.
  '/api/storage/migrate-remaining-ibs-studies',
  // Authenticated RLS read-path verification for the two reviewed migration owners; metadata only.
  '/api/storage/test-supabase-study-read-path',
  // Authenticated synthetic Supabase write-path probe; production study and sermon tables are untouched.
  '/api/storage/test-supabase-study-write-path',
  // Internal Worker-to-Node authorization gate used before Kerygma assets are served.
  '/api/cloudflare/kerygma-asset-access'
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

  const storageProvider = String(env.IBS_PREVIEW_STORAGE_PROVIDER || '').trim().toLowerCase();
  if (!['azure_sql', 'supabase'].includes(storageProvider)) {
    return { enabled: false, reason: 'The preview storage provider must be azure_sql or supabase.' };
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

  let sqlEnv = null;
  if (storageProvider === 'azure_sql') {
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

    sqlEnv = {
      AZURE_SQL_SERVER: sqlServer,
      AZURE_SQL_DATABASE: sqlDatabase,
      AZURE_SQL_USER: sqlUser,
      AZURE_SQL_PASSWORD: sqlPassword,
      AZURE_SQL_PORT: String(sqlPort)
    };
  }

  const previewAiRequested = env.IBS_PREVIEW_AI_ENABLED === 'true';
  const previewCloudflareAccountId = String(env.IBS_PREVIEW_CLOUDFLARE_ACCOUNT_ID || '').trim();
  const previewCloudflareApiToken = String(env.IBS_PREVIEW_CLOUDFLARE_API_TOKEN || '').trim();
  const previewCloudflareModel = String(env.IBS_PREVIEW_CLOUDFLARE_AI_MODEL || '@cf/google/gemma-4-26b-a4b-it').trim();
  const productionCloudflareApiToken = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  const previewAiEnabled = previewAiRequested &&
    /^[a-f0-9]{32}$/i.test(previewCloudflareAccountId) &&
    !!previewCloudflareApiToken &&
    previewCloudflareApiToken !== productionCloudflareApiToken &&
    /^@cf\/[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(previewCloudflareModel);

  return {
    enabled: true,
    ai: previewAiEnabled ? { enabled: true, accountId: previewCloudflareAccountId, apiToken: previewCloudflareApiToken, model: previewCloudflareModel } : { enabled: false },
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabaseAnonKey,
    storageProvider,
    sqlEnv,
    clientConfig: {
      supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
      supabaseAnonKey,
      storageProvider,
      aiConfigured: previewAiEnabled,
      geminiConfigured: false,
      openrouterConfigured: false,
      aiProvider: previewAiEnabled ? 'cloudflare' : '',
      previewAiMode: previewAiEnabled,
      testerProgrammeConfigured: true,
      previewTesterProgramme: true
    }
  };
}

function isPreviewApiPathAllowed(pathname, previewAiEnabled = false) {
  const path = String(pathname || '');
  return PREVIEW_ALLOWED_PATHS.has(path) || (previewAiEnabled === true && ['/api/ibs/ai', '/api/kerygma/sermon-ai'].includes(path));
}

module.exports = {
  EVALUATION_SQL_DATABASE,
  EVALUATION_SQL_SERVER,
  EVALUATION_SQL_USER,
  getPreviewApiConfiguration,
  isPreviewApiPathAllowed
};
