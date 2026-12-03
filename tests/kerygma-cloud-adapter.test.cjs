'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { KerygmaCloudAdapter } = require('../sermon-preview/cloud-adapter');
const CloudSync = require('../sermon/cloud-sync');

function storageFixture(initial = {}) {
  const values = new Map(Object.entries(initial));
  const writes = [];
  const removals = [];
  return {
    values,
    writes,
    removals,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { writes.push(key); values.set(key, String(value)); },
    removeItem(key) { removals.push(key); values.delete(key); }
  };
}

function sermon(id, title, updatedAt = '2026-11-20T08:00:00.000Z') {
  return {
    id,
    title,
    passage: 'Romans 2:1-16',
    text: 'Therefore you have no excuse.',
    outline: [],
    illustrations: [],
    manuscript: '',
    updated_at: updatedAt,
    inductiveStudySource: {
      format: 'inductive-bible-study-sermon-source',
      version: 1,
      sections: { observe: 'Observe', interpret: 'Interpret', doctrine: 'Doctrine', discipleship: 'Discipleship' }
    }
  };
}

function createSupabaseMock({ session = null, rows = [], upsertError = null, queryError = null } = {}) {
  let activeSession = session;
  const upserts = [];
  const calls = [];
  const authListeners = [];
  const client = {
    auth: {
      async getSession() { return { data: { session: activeSession }, error: null }; },
      onAuthStateChange(callback) {
        authListeners.push(callback);
        return { data: { subscription: { unsubscribe() {} } } };
      }
    },
    from(table) {
      calls.push({ method: 'from', table });
      return {
        select(columns) {
          calls.push({ method: 'select', table, columns });
          return {
            async eq(column, value) {
              calls.push({ method: 'eq', table, column, value });
              return { data: rows, error: queryError };
            }
          };
        },
        async upsert(values, options) {
          upserts.push({ table, values, options });
          if (upsertError) return { error: upsertError };
          // Model Supabase's persisted upsert result so later merge logic sees
          // the refreshed row, including a newly written deletion tombstone.
          for (const value of values) {
            const index = rows.findIndex(row =>
              String(row.user_id || '') === String(value.user_id || '') &&
              String(row.sermon_id || '') === String(value.sermon_id || '')
            );
            if (index >= 0) rows[index] = { ...rows[index], ...value };
            else rows.push({ ...value });
          }
          return { error: null };
        }
      };
    }
  };
  return {
    client, upserts, calls,
    setSession(nextSession) { activeSession = nextSession; },
    emitAuthEvent(event, session) { authListeners.forEach(callback => callback(event, session)); },
    authListeners
  };
}

function createAdapter({ storage, supabase, sermons = [], currentId = null, onChange, onStatus } = {}) {
  return new KerygmaCloudAdapter({
    storage,
    ensureSupabaseClient: async () => {},
    getSupabaseClient: () => supabase.client,
    getSermons: () => sermons,
    getCurrentSermonId: () => currentId,
    onSermonsChanged: onChange || (() => {}),
    onStatus: onStatus || (() => {}),
    cloudSync: CloudSync
  });
}

test('cloud adapter keeps local sermons and claim-review statuses when no session exists', async () => {
  const local = sermon('sermon-1', 'Saved local sermon');
  const statuses = { 'sermon-1': { 'p1-claim': 'needs-research' } };
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_claim_review_status_v1: JSON.stringify(statuses)
  });
  const supabase = createSupabaseMock({ session: null });
  let changed = 0;
  const messages = [];
  const adapter = createAdapter({
    storage,
    supabase,
    sermons: [local],
    currentId: local.id,
    onChange: () => { changed += 1; },
    onStatus: (message, tone) => messages.push({ message, tone })
  });

  assert.equal(await adapter.syncCloudSermons(), false);
  assert.equal(adapter.cloudSyncReady, false);
  assert.equal(storage.getItem('kerygma_sermons'), JSON.stringify([local]));
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_claim_review_status_v1')), statuses);
  assert.equal(supabase.calls.some(call => call.method === 'from'), false);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(changed, 0);
  assert.equal(messages.at(-1).tone, 'warning');
});

test('cloud adapter merges newer local data and upserts only the existing Kerygma table contract', async () => {
  const local = sermon('sermon-a', 'Local newer', '2026-11-20T09:00:00.000Z');
  local.manuscriptPreparationGuide = {
    version: 1,
    generatedAt: '2026-12-03T08:00:00.000Z',
    preparationGaps: ['Check the literary context.'],
    passageMovements: [],
    outlineChecks: [],
    claimsToVerify: [],
    writerQuestions: ['What does the text establish?'],
    researchGaps: []
  };
  const cloudRow = {
    sermon_id: local.id,
    sermon_data: { ...local, title: 'Older cloud title' },
    updated_at: '2026-11-19T09:00:00.000Z',
    deleted_at: null
  };
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a',
    kerygma_claim_review_status_v1: JSON.stringify({ [local.id]: { claim: 'reviewed' } })
  });
  const supabase = createSupabaseMock({ session: { user: { id: 'user-a' } }, rows: [cloudRow] });
  let merged = [];
  const adapter = createAdapter({
    storage, supabase, sermons: [local], currentId: local.id,
    onChange: sermons => { merged = sermons; }
  });

  assert.equal(await adapter.syncCloudSermons(), true);
  assert.equal(adapter.cloudSyncReady, true);
  assert.equal(adapter.cloudUserId, 'user-a');
  assert.equal(merged[0].title, 'Local newer');
  assert.deepEqual(merged[0].manuscriptPreparationGuide, local.manuscriptPreparationGuide);
  assert.equal(JSON.parse(storage.getItem('kerygma_sermons'))[0].title, 'Local newer');
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-a');
  assert.ok(supabase.calls.some(call => call.method === 'from' && call.table === 'kerygma_sermons'));
  const saved = supabase.upserts.find(call => call.values.some(row => row.deleted_at === null));
  assert.ok(saved);
  assert.equal(saved.values[0].user_id, 'user-a');
  assert.equal(saved.values[0].sermon_id, local.id);
  assert.deepEqual(saved.values[0].sermon_data.manuscriptPreparationGuide, local.manuscriptPreparationGuide);
  assert.equal(saved.options.onConflict, 'user_id,sermon_id');
  assert.equal(JSON.parse(storage.getItem('kerygma_claim_review_status_v1'))[local.id].claim, 'reviewed');
});

test('cloud sync metadata persists the last successful sync and remains isolated by account', async () => {
  const local = sermon('metadata-sermon', 'Metadata sermon');
  const previousSync = '2026-12-02T08:00:00.000Z';
  const pendingAt = '2026-12-03T08:10:00.000Z';
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a',
    kerygma_cloud_sync_state_v1: JSON.stringify({
      'user-a': { lastSuccessfulSyncAt: previousSync, pendingSyncAt: pendingAt },
      'user-b': { lastSuccessfulSyncAt: '2026-11-30T12:00:00.000Z', pendingSyncAt: null }
    })
  });
  const supabase = createSupabaseMock({ session: { user: { id: 'user-a' } } });
  const adapter = createAdapter({ storage, supabase, sermons: [local], currentId: local.id });

  assert.deepEqual(adapter.getSyncMetadata('user-a'), {
    userId: 'user-a',
    lastSuccessfulSyncAt: previousSync,
    pendingSyncAt: pendingAt,
    pending: true
  });
  assert.equal(await adapter.syncCloudSermons(), true);

  const accountA = adapter.getSyncMetadata('user-a');
  assert.equal(accountA.pending, false);
  assert.equal(accountA.pendingSyncAt, null);
  assert.ok(Date.parse(accountA.lastSuccessfulSyncAt) > Date.parse(previousSync));
  assert.deepEqual(adapter.getSyncMetadata('user-b'), {
    userId: 'user-b',
    lastSuccessfulSyncAt: '2026-11-30T12:00:00.000Z',
    pendingSyncAt: null,
    pending: false
  });
  const persisted = JSON.parse(storage.getItem('kerygma_cloud_sync_state_v1'));
  assert.equal(persisted['user-a'].pendingSyncAt, null);
  assert.equal(persisted['user-a'].lastSuccessfulSyncAt, accountA.lastSuccessfulSyncAt);
  assert.equal(persisted['user-b'].lastSuccessfulSyncAt, '2026-11-30T12:00:00.000Z');
});

test('local edits after refresh persist a pending cloud marker without auto-starting sync', () => {
  const local = sermon('offline-edit', 'Offline edit');
  const previousSync = '2026-12-02T08:00:00.000Z';
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a',
    kerygma_cloud_sync_state_v1: JSON.stringify({
      'user-a': { lastSuccessfulSyncAt: previousSync, pendingSyncAt: null }
    })
  });
  const supabase = createSupabaseMock({ session: null });
  const messages = [];
  const adapter = createAdapter({
    storage, supabase, sermons: [local],
    onStatus: (message, tone) => messages.push({ message, tone })
  });

  assert.equal(adapter.cloudSyncReady, false);
  adapter.scheduleCloudSync();
  const metadata = adapter.getSyncMetadata('user-a');
  assert.equal(metadata.pending, true);
  assert.equal(metadata.lastSuccessfulSyncAt, previousSync);
  assert.ok(Date.parse(metadata.pendingSyncAt));
  assert.equal(adapter.cloudSyncTimer, null);
  assert.equal(supabase.calls.some(call => call.method === 'from'), false);
  assert.equal(messages.at(-1).tone, 'warning');
  assert.match(messages.at(-1).message, /waiting for cloud connection/i);
  adapter.destroy();
});

test('cloud adapter backs up a prior owner cache and never uploads it to another account', async () => {
  const previous = sermon('private-a', 'Account A private sermon');
  const accountB = sermon('private-b', 'Account B cloud sermon');
  const cloudRows = [{
    sermon_id: accountB.id,
    sermon_data: accountB,
    updated_at: accountB.updated_at,
    deleted_at: null
  }];
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([previous]),
    kerygma_local_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({ session: { user: { id: 'user-b' } }, rows: cloudRows });
  let resulting = [];
  const adapter = createAdapter({
    storage, supabase, sermons: [previous], currentId: previous.id,
    onChange: sermons => { resulting = sermons; }
  });

  await adapter.syncCloudSermons();
  assert.equal(JSON.parse(storage.getItem('kerygma_sermons_backup_user-a'))[0].id, 'private-a');
  assert.deepEqual(resulting.map(item => item.id), ['private-b']);
  const uploadedIds = supabase.upserts.flatMap(call => call.values.map(row => row.sermon_id));
  assert.ok(!uploadedIds.includes('private-a'));
  assert.ok(uploadedIds.includes('private-b'));
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-b');
});

test('cloud adapter blocks an unmatched deletion before any cloud write', async () => {
  const unrelatedLocal = sermon('unrelated-local', 'Keep this local sermon');
  const orphanedDeletion = sermon('orphaned-delete', 'New Expository Sermon');
  const unrelatedCloud = sermon('unrelated-cloud', 'Keep this cloud sermon');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([unrelatedLocal]),
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{
      sermon_id: orphanedDeletion.id,
      sermon_data: orphanedDeletion
    }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    rows: [{
      sermon_id: unrelatedCloud.id,
      sermon_data: unrelatedCloud,
      updated_at: unrelatedCloud.updated_at,
      deleted_at: null
    }]
  });
  const adapter = createAdapter({ storage, supabase, sermons: [unrelatedLocal] });
  const before = new Map(storage.values);

  await assert.rejects(
    adapter.syncCloudSermons(),
    /pending deletion does not match any local sermon or cloud record/i
  );
  for (const [key, value] of before) {
    assert.equal(storage.getItem(key), value, key + ' must remain unchanged');
  }
  assert.deepEqual(adapter.getSyncMetadata('user-a').pending, true);
  assert.equal(supabase.upserts.length, 0, 'an orphaned tombstone must never be uploaded');
  assert.equal(adapter.cloudSyncReady, false);
  adapter.destroy();
});

test('cloud adapter uploads a queued tombstone only after finding its active cloud record', async () => {
  const deleted = sermon('deleted-sermon', 'Deleted sermon');
  const storage = storageFixture({
    kerygma_sermons: '[]',
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: deleted.id, sermon_data: deleted }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    rows: [{ sermon_id: deleted.id, sermon_data: deleted, updated_at: deleted.updated_at, deleted_at: null }]
  });
  const adapter = createAdapter({ storage, supabase });

  await adapter.syncCloudSermons();
  assert.equal(supabase.upserts.length, 1);
  assert.equal(supabase.upserts[0].values[0].sermon_id, deleted.id);
  assert.ok(supabase.upserts[0].values[0].deleted_at);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions')), []);
  assert.equal(storage.getItem('kerygma_pending_cloud_deletions_owner_id'), null);
  assert.deepEqual(
    supabase.calls.filter(call => call.method === 'from').map(call => call.table),
    ['kerygma_sermons', 'kerygma_sermons']
  );
});

test('cloud adapter retains pending tombstones when Supabase rejects their upsert', async () => {
  const deleted = sermon('pending-sermon', 'Pending deletion');
  const storage = storageFixture({
    kerygma_sermons: '[]',
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: deleted.id, sermon_data: deleted }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    rows: [{ sermon_id: deleted.id, sermon_data: deleted, updated_at: deleted.updated_at, deleted_at: null }],
    upsertError: new Error('Network unavailable')
  });
  const adapter = createAdapter({ storage, supabase });

  await assert.rejects(adapter.syncCloudSermons(), /Network unavailable/);
  assert.equal(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions'))[0].sermon_id, deleted.id);
  assert.equal(storage.getItem('kerygma_pending_cloud_deletions_owner_id'), 'user-a');
  assert.equal(adapter.cloudSyncReady, false);
});

test('cloud deletion queue can be cancelled if the local sermon write fails', () => {
  const storage = storageFixture();
  const adapter = createAdapter({ storage, supabase: createSupabaseMock() });
  const target = sermon('queued-delete', 'Queued delete');

  assert.equal(adapter.queueCloudDeletion(target), true);
  assert.equal(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions'))[0].sermon_id, target.id);
  assert.equal(adapter.cancelCloudDeletion(target.id), true);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions')), []);
  assert.equal(storage.getItem('kerygma_pending_cloud_deletions_owner_id'), null);
});

test('cloud adapter coalesces concurrent sync requests', async () => {
  const local = sermon('sermon-concurrent', 'Concurrent sync');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({ session: { user: { id: 'user-a' } }, rows: [] });
  let resolveSession;
  let sessionCalls = 0;
  const sessionPromise = new Promise(resolve => { resolveSession = resolve; });
  supabase.client.auth.getSession = async () => {
    sessionCalls += 1;
    if (sessionCalls === 1) return await sessionPromise;
    return { data: { session: { user: { id: 'user-a' } } }, error: null };
  };
  const adapter = createAdapter({ storage, supabase, sermons: [local], currentId: local.id });

  const first = adapter.syncCloudSermons();
  const second = adapter.syncCloudSermons();
  resolveSession({ data: { session: { user: { id: 'user-a' } } }, error: null });
  await Promise.all([first, second]);
  assert.equal(sessionCalls, 1);
  assert.equal(adapter.cloudSyncReady, true);
  adapter.destroy();
});

test('redesigned app exposes explicit sign-in and a confirmed manual sync without auto-starting cloud writes', () => {
  const path = require('node:path');
  const fs = require('node:fs');
  const root = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'sermon-preview', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'sermon-preview', 'index.html'), 'utf8');
  const adapter = fs.readFileSync(path.join(root, 'sermon-preview', 'cloud-adapter.js'), 'utf8');
  assert.ok(app.includes('async function ensureAppSupabaseClient()'));
  assert.ok(app.includes('async function getAIClientToken()'));
  assert.ok(app.includes('ensureSupabaseClient: ensureAppSupabaseClient'));
  assert.ok(app.includes('getSupabaseClient: () => supabaseClient'));
  assert.ok(app.includes('new Cloud.KerygmaCloudAdapter'));
  assert.ok(app.includes('cloudAdapter.initializeCloudSermons()'));
  assert.ok(app.includes('supabaseClient.auth.signInWithPassword'));
  assert.ok(app.includes('window.confirm('));
  assert.ok(app.includes('The read-only preview then reads the local and cloud sermon records to calculate the merge; it does not write or change records.'));
  assert.ok(app.includes('Cloud sync not connected · open Account & Sync to sign in'));
  assert.ok(adapter.includes('allowAccountSwitch: false'));
  assert.ok(html.includes('/sermon/cloud-sync.js?v=298b222'));
  assert.ok(html.includes('/sermon-preview/cloud-adapter.js?v=cloud-sync-metadata-20261203'));
  assert.ok(html.includes('/sermon-preview/app.js?v=cloud-sync-metadata-20261203'));
  assert.ok(app.includes('cloudAdapter.queueCloudDeletion(sermon)'));
  assert.ok(app.includes('cloudAdapter.cancelCloudDeletion(sermonId)'));
  assert.ok(app.includes('cloudAdapter.previewCloudSermons()'));
  assert.ok(app.includes('Confirm and sync sermons'));
  assert.ok(app.includes('Read-only preview · no records changed'));
  assert.ok(app.includes('PENDING DELETION REVIEW'));
  assert.ok(app.includes('Remove obsolete deletion request'));
  assert.ok(app.includes('unmatchedPendingDeletionCount'));
  assert.ok(app.includes('Matches local: '));
  assert.ok(app.includes('Matches active cloud sermon: '));
  assert.ok(adapter.includes('pendingDeletionPreviews'));
  assert.ok(adapter.includes('matchesLocalSermon'));
  assert.ok(adapter.includes('matchesCloudSermon'));
  assert.ok(adapter.includes('matchesCloudRecord'));
  assert.ok(adapter.includes('unmatchedDeletionIds'));
  assert.ok(adapter.includes('CLAIM_REVIEW_BACKUP_PREFIX'));
});


test('cloud initialisation is explicit; subsequent sign-in events do not auto-sync another account', async () => {
  const local = sermon('explicit-sync-sermon', 'Local preview sermon');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({ session: { user: { id: 'user-a', email: 'a@example.com' } }, rows: [] });
  const adapter = createAdapter({ storage, supabase, sermons: [local] });
  let syncCount = 0;
  const originalSync = adapter.syncCloudSermons.bind(adapter);
  adapter.syncCloudSermons = async options => {
    syncCount += 1;
    return originalSync(options);
  };

  assert.equal(adapter.cloudSyncReady, false);
  assert.equal(syncCount, 0);
  assert.equal(await adapter.initializeCloudSermons(), true);
  assert.equal(syncCount, 1);
  assert.equal(adapter.cloudSyncReady, true);

  const upsertsBeforeAccountChange = supabase.upserts.length;
  supabase.emitAuthEvent('SIGNED_OUT', null);
  assert.equal(adapter.cloudSyncReady, false);
  supabase.setSession({ user: { id: 'user-b', email: 'b@example.com' } });
  supabase.emitAuthEvent('SIGNED_IN', { user: { id: 'user-b', email: 'b@example.com' } });
  assert.equal(adapter.cloudSyncReady, false);
  assert.equal(syncCount, 1, 'a new sign-in requires a separate explicit sync action');
  assert.equal(supabase.upserts.length, upsertsBeforeAccountChange);
  adapter.destroy();
});

test('background sync refuses an account switch until the user explicitly confirms Sync', async () => {
  const local = sermon('account-a-local', 'Account A local sermon');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-b' } },
    rows: [{ sermon_id: 'account-b-cloud', sermon_data: { id: 'account-b-cloud', title: 'B cloud sermon' }, deleted_at: null }]
  });
  const adapter = createAdapter({ storage, supabase, sermons: [local] });
  adapter.cloudSyncReady = true;
  adapter.cloudUserId = 'user-a';
  adapter.localSermonOwnerId = 'user-a';

  assert.equal(await adapter.syncCloudSermons({ allowAccountSwitch: false }), false);
  assert.equal(adapter.cloudSyncReady, false);
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-a');
  assert.equal(storage.getItem('kerygma_sermons_backup_user-a'), null);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(supabase.calls.some(call => call.method === 'from'), false);

  assert.equal(await adapter.syncCloudSermons({ allowAccountSwitch: true }), true);
  assert.ok(storage.getItem('kerygma_sermons_backup_user-a'));
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-b');
  adapter.destroy();
});

test('read-only cloud preview reports merge counts without writing local or remote records', async () => {
  const local = sermon('preview-local', 'Local preview sermon');
  const cloud = sermon('preview-cloud', 'Existing cloud sermon');
  const pendingDelete = sermon('preview-deleted', 'Previously deleted sermon');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a',
    kerygma_claim_review_status_v1: JSON.stringify({ 'preview-local': { claim: 'reviewed' } }),
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: pendingDelete.id, sermon_data: pendingDelete }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const cloudRows = [{
    sermon_id: cloud.id,
    sermon_data: cloud,
    updated_at: cloud.updated_at,
    deleted_at: null
  }];
  const supabase = createSupabaseMock({ session: { user: { id: 'user-a', email: 'a@example.com' } }, rows: cloudRows });
  const adapter = createAdapter({ storage, supabase, sermons: [local] });
  const before = new Map(storage.values);

  const preview = await adapter.previewCloudSermons();
  assert.equal(preview.readOnly, true);
  assert.equal(preview.userId, 'user-a');
  assert.equal(preview.localSermonCount, 1);
  assert.equal(preview.cloudSermonCount, 1);
  assert.equal(preview.mergedSermonCount, 2);
  assert.equal(preview.cloudSermonPreviews[0].title, 'Existing cloud sermon');
  assert.equal(preview.pendingDeletesForThisAccount, 1);
  assert.deepEqual(preview.localSermonPreviews, [{
    sermonId: local.id,
    title: 'Local preview sermon',
    passage: local.passage
  }]);
  assert.deepEqual(preview.pendingDeletionPreviews, [{
    sermonId: pendingDelete.id,
    title: 'Previously deleted sermon',
    passage: pendingDelete.passage || 'Passage not recorded',
    matchesLocalSermon: false,
    matchesCloudSermon: false,
    matchesCloudRecord: false,
    alreadyDeletedInCloud: false
  }]);
  assert.equal(preview.unmatchedPendingDeletionCount, 1);
  assert.deepEqual([...storage.values], [...before]);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(adapter.cloudSyncReady, false);
  adapter.destroy();
});

test('read-only cloud preview subtracts owned pending deletions from the projected merged count', async () => {
  const localDeleted = sermon('preview-local-deleted', 'Local sermon pending deletion');
  const cloudKept = sermon('preview-cloud-kept', 'Cloud sermon retained');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([localDeleted]),
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{
      sermon_id: localDeleted.id,
      sermon_data: localDeleted
    }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a', email: 'a@example.com' } },
    rows: [{
      sermon_id: cloudKept.id,
      sermon_data: cloudKept,
      updated_at: cloudKept.updated_at,
      deleted_at: null
    }]
  });
  const adapter = createAdapter({ storage, supabase, sermons: [localDeleted] });
  const before = new Map(storage.values);

  const preview = await adapter.previewCloudSermons();
  assert.equal(preview.localSermonCount, 1);
  assert.equal(preview.cloudSermonCount, 1);
  assert.equal(preview.pendingDeletesForThisAccount, 1);
  assert.equal(preview.pendingDeletionPreviews[0].matchesLocalSermon, true);
  assert.equal(preview.pendingDeletionPreviews[0].matchesCloudSermon, false);
  assert.equal(preview.pendingDeletionPreviews[0].matchesCloudRecord, false);
  assert.equal(preview.unmatchedPendingDeletionCount, 0);
  assert.equal(preview.mergedSermonCount, 1, 'the pending local deletion must not be counted in the post-sync library');
  assert.deepEqual([...storage.values], [...before]);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(adapter.cloudSyncReady, false);
  adapter.destroy();
});

test('read-only preview withholds another account deletion targets and keeps that queue untouched', async () => {
  const deletedA = sermon('preview-deleted-a', 'Private Account A deletion');
  const cloudB = sermon('preview-cloud-b', 'Account B cloud sermon');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([]),
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: deletedA.id, sermon_data: deletedA }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-b', email: 'b@example.com' } },
    rows: [{ sermon_id: cloudB.id, sermon_data: cloudB, updated_at: cloudB.updated_at, deleted_at: null }]
  });
  const adapter = createAdapter({ storage, supabase, sermons: [] });
  const before = new Map(storage.values);

  const preview = await adapter.previewCloudSermons();
  assert.equal(preview.accountSwitch, true);
  assert.equal(preview.pendingDeletesForThisAccount, 0);
  assert.equal(preview.pendingDeletesHeldForAnotherAccount, 1);
  assert.deepEqual(preview.pendingDeletionPreviews, []);
  assert.deepEqual([...storage.values], [...before]);
  assert.equal(supabase.upserts.length, 0);
  adapter.destroy();
});

test('account switching backs up and restores separate Claim Review status stores by user', async () => {
  const localA = sermon('shared-id', 'Account A sermon');
  const cloudB = sermon('shared-id', 'Account B sermon', '2026-11-20T09:00:00.000Z');
  const statusesA = { 'shared-id': { claimA: 'needs-research' } };
  const statusesB = { 'shared-id': { claimB: 'reviewed' } };
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([localA]),
    kerygma_local_owner_id: 'user-a',
    kerygma_claim_review_status_v1: JSON.stringify(statusesA),
    'kerygma_claim_review_status_backup_user-b': JSON.stringify(statusesB)
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-b' } },
    rows: [{ sermon_id: cloudB.id, sermon_data: cloudB, updated_at: cloudB.updated_at, deleted_at: null }]
  });
  const adapter = createAdapter({ storage, supabase, sermons: [localA] });

  assert.equal(await adapter.syncCloudSermons({ allowAccountSwitch: true }), true);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_claim_review_status_backup_user-a')), statusesA);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_claim_review_status_v1')), statusesB);
  assert.equal(JSON.parse(storage.getItem('kerygma_sermons'))[0].title, 'Account B sermon');
  adapter.destroy();
});

test('cloud adapter preserves an account A deletion queue while account B synchronises', async () => {
  const deletedA = sermon('private-deleted-a', 'Account A deletion');
  const cloudB = sermon('account-b-sermon', 'Account B saved sermon');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([deletedA]),
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: deletedA.id, sermon_data: deletedA }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-b' } },
    rows: [{
      sermon_id: cloudB.id,
      sermon_data: cloudB,
      updated_at: cloudB.updated_at,
      deleted_at: null
    }]
  });
  let resulting = [];
  const adapter = createAdapter({
    storage, supabase, sermons: [deletedA], currentId: deletedA.id,
    onChange: rows => { resulting = rows; }
  });

  assert.equal(await adapter.syncCloudSermons(), true);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions')).map(row => row.sermon_id), [deletedA.id]);
  assert.equal(storage.getItem('kerygma_pending_cloud_deletions_owner_id'), 'user-a');
  assert.deepEqual(resulting.map(row => row.id), [cloudB.id]);
  assert.equal(supabase.upserts.length, 1);
  assert.ok(supabase.upserts[0].values.every(row => row.user_id === 'user-b'));
  assert.ok(!supabase.upserts.flatMap(call => call.values).some(row => row.sermon_id === deletedA.id));
  assert.equal(adapter.cloudUserId, 'user-b');
  assert.equal(adapter.cloudSyncReady, true);
  adapter.destroy();
});

test('cloud adapter refuses to mix a new account deletion into another account pending queue', () => {
  const oldDeletion = sermon('old-account-delete', 'Account A deletion');
  const newDeletion = sermon('new-account-delete', 'Account B deletion');
  const storage = storageFixture({
    kerygma_local_owner_id: 'user-b',
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: oldDeletion.id, sermon_data: oldDeletion }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const adapter = createAdapter({ storage, supabase: createSupabaseMock(), sermons: [] });
  adapter.cloudUserId = 'user-b';

  assert.equal(adapter.queueCloudDeletion(newDeletion), false);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions')).map(row => row.sermon_id), [oldDeletion.id]);
  assert.equal(storage.getItem('kerygma_pending_cloud_deletions_owner_id'), 'user-a');
});

test('cloud adapter retains deletion queue ownership if Supabase succeeds but local queue clearing fails', async () => {
  const deleted = sermon('delete-after-cloud-save', 'Deletion recorded remotely');
  const storage = storageFixture({
    kerygma_sermons: '[]',
    kerygma_local_owner_id: 'user-a',
    kerygma_pending_cloud_deletions: JSON.stringify([{ sermon_id: deleted.id, sermon_data: deleted }]),
    kerygma_pending_cloud_deletions_owner_id: 'user-a'
  });
  const setItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === 'kerygma_pending_cloud_deletions' && JSON.parse(String(value)).length === 0) {
      throw new Error('quota exceeded');
    }
    setItem(key, value);
  };
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    rows: [{ sermon_id: deleted.id, sermon_data: deleted, updated_at: deleted.updated_at, deleted_at: null }]
  });
  const adapter = createAdapter({ storage, supabase });

  await assert.rejects(adapter.syncCloudSermons(), /local deletion queue could not be cleared/i);
  assert.equal(supabase.upserts.length, 1);
  assert.equal(supabase.upserts[0].values[0].deleted_at != null, true);
  assert.equal(JSON.parse(storage.getItem('kerygma_pending_cloud_deletions'))[0].sermon_id, deleted.id);
  assert.equal(storage.getItem('kerygma_pending_cloud_deletions_owner_id'), 'user-a');
  assert.equal(adapter.pendingCloudDeletions[0].sermon_id, deleted.id);
  assert.equal(adapter.cloudSyncReady, false);
});

test('cloud adapter reports a bounded timeout without mutating local records', async () => {
  const local = sermon('timeout-local', 'Keep local on timeout');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const adapter = createAdapter({
    storage,
    supabase: createSupabaseMock({ session: { user: { id: 'user-a' } } })
  });

  await assert.rejects(
    adapter.withCloudTimeout(new Promise(() => {}), 'Mock database request', 5),
    /Mock database request timed out after 0 seconds/i
  );
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_sermons')), [local]);
  adapter.destroy();
});

test('cloud adapter does not merge local records when the user-scoped cloud query fails', async () => {
  const local = sermon('query-error-local', 'Keep local after query error');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    queryError: new Error('RLS or network query failure')
  });
  let changed = 0;
  const adapter = createAdapter({
    storage, supabase, sermons: [local],
    onChange: () => { changed += 1; }
  });

  await assert.rejects(adapter.syncCloudSermons(), /RLS or network query failure/);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_sermons')), [local]);
  assert.equal(changed, 0);
  assert.equal(adapter.cloudSyncReady, false);
  assert.ok(supabase.calls.some(call => call.method === 'eq' && call.column === 'user_id' && call.value === 'user-a'));
});


test('cloud adapter stops account switching when the previous owner backup cannot be written', async () => {
  const previous = sermon('backup-protected-a', 'Previous account data');
  const next = sermon('backup-protected-b', 'New account data');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([previous]),
    kerygma_local_owner_id: 'user-a'
  });
  const setItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === 'kerygma_sermons_backup_user-a') throw new Error('quota exceeded');
    setItem(key, value);
  };
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-b' } },
    rows: [{
      sermon_id: next.id,
      sermon_data: next,
      updated_at: next.updated_at,
      deleted_at: null
    }]
  });
  let changed = 0;
  const adapter = createAdapter({
    storage, supabase, sermons: [previous],
    onChange: () => { changed += 1; }
  });

  await assert.rejects(adapter.syncCloudSermons(), /Could not back up the previous account/i);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_sermons')), [previous]);
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-a');
  assert.equal(changed, 0);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(adapter.cloudSyncReady, false);
});

test('cloud adapter retains the prior local cache when the merged cache cannot be written', async () => {
  const local = sermon('cache-write-protected', 'Keep the existing local cache');
  const cloud = sermon('cache-write-new', 'Cloud record');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const setItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === 'kerygma_sermons') throw new Error('quota exceeded');
    setItem(key, value);
  };
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    rows: [{ sermon_id: cloud.id, sermon_data: cloud, updated_at: cloud.updated_at, deleted_at: null }]
  });
  let changed = 0;
  const adapter = createAdapter({ storage, supabase, sermons: [local], onChange: () => { changed += 1; } });

  await assert.rejects(adapter.syncCloudSermons(), /Could not save the merged Kerygma sermon cache/i);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_sermons')), [local]);
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-a');
  assert.equal(changed, 0);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(adapter.cloudSyncReady, false);
});

test('cloud adapter rolls back the sermon cache if the account-owner marker cannot be saved', async () => {
  const local = sermon('owner-write-local', 'Prior local record');
  const cloud = sermon('owner-write-cloud', 'Cloud record');
  const storage = storageFixture({
    kerygma_sermons: JSON.stringify([local]),
    kerygma_local_owner_id: 'user-a'
  });
  const setItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === 'kerygma_local_owner_id') throw new Error('quota exceeded');
    setItem(key, value);
  };
  const supabase = createSupabaseMock({
    session: { user: { id: 'user-a' } },
    rows: [{ sermon_id: cloud.id, sermon_data: cloud, updated_at: cloud.updated_at, deleted_at: null }]
  });
  let changed = 0;
  const adapter = createAdapter({ storage, supabase, sermons: [local], onChange: () => { changed += 1; } });

  await assert.rejects(adapter.syncCloudSermons(), /account-owner marker/i);
  assert.deepEqual(JSON.parse(storage.getItem('kerygma_sermons')), [local]);
  assert.equal(storage.getItem('kerygma_local_owner_id'), 'user-a');
  assert.equal(changed, 0);
  assert.equal(supabase.upserts.length, 0);
  assert.equal(adapter.cloudSyncReady, false);
});
