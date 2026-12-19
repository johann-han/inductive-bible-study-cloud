import {
  cloudRowToStudyRecord,
  normalizeLocalStudyRecord,
  studyRecordKey,
  studyRecordToCloudRow
} from './study-records.mjs';
import { normalizeStudyNoteVersionHistory } from './study-note-history.mjs';

const STAGES = Object.freeze(['observe', 'interpret', 'doctrine', 'apply']);
const CLOUD_METADATA_FIELDS = Object.freeze([
  'scriptureMarkups', 'crossReferences', 'relatedPassages', 'verseMaps',
  'passageOutline', 'versionHistory', 'evidenceLinks', 'studyClaims', 'stageReviews',
  'studyVerseNumbers', 'visualMarkups', 'cloudSectionExtras'
]);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function iso(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function time(value) {
  const normalized = iso(value);
  return normalized ? Date.parse(normalized) : null;
}

function parseLocalKey(key) {
  const index = String(key).lastIndexOf('|');
  if (index <= 0) return null;
  const book = String(key).slice(0, index);
  const chapter = Number(String(key).slice(index + 1));
  if (!book.trim() || !Number.isInteger(chapter) || chapter < 1) return null;
  return { book, chapter, key: book + '|' + chapter };
}

function metadataForDraft(draft) {
  const metadata = isObject(draft && draft.cloudMetadata) ? { ...draft.cloudMetadata } : {};
  if (Array.isArray(draft && draft.versionHistory)) metadata.versionHistory = draft.versionHistory;
  if (Array.isArray(draft && draft.studyVerseNumbers)) metadata.studyVerseNumbers = draft.studyVerseNumbers;
  return metadata;
}

function recordFromDraft(book, chapter, draft, deletedAt = null, fallbackUpdatedAt = null) {
  const metadata = metadataForDraft(draft);
  return normalizeLocalStudyRecord({
    ...metadata,
    book,
    chapter,
    sections: Object.fromEntries(STAGES.map(stage => [stage, typeof draft[stage] === 'string' ? draft[stage] : ''])),
    activeSection: STAGES.includes(draft.activeStage) ? draft.activeStage : 'observe',
    updatedAt: iso(draft.updatedAt) || iso(fallbackUpdatedAt),
    deletedAt: iso(deletedAt),
    cloudSectionExtras: isObject(metadata.cloudSectionExtras) ? metadata.cloudSectionExtras : {}
  });
}

function draftFromRecord(record) {
  const cloudMetadata = {};
  CLOUD_METADATA_FIELDS.forEach(field => {
    // Study focus is a first-class PreviewStudyDraft field, not cloudMetadata.
    // Keeping it only in cloudMetadata makes Active Study lose the range after sync.
    if (field === 'studyVerseNumbers') return;
    if (Object.prototype.hasOwnProperty.call(record, field)) cloudMetadata[field] = record[field];
  });
  const draft = {
    observe: record.sections.observe,
    interpret: record.sections.interpret,
    doctrine: record.sections.doctrine,
    apply: record.sections.apply,
    activeStage: record.activeSection,
    updatedAt: record.updatedAt
  };
  if (Array.isArray(record.versionHistory)) draft.versionHistory = record.versionHistory;
  // Active Study reads the saved focus from the top-level draft field.
  // Keep that contract when rebuilding drafts from cloud records; the value
  // also remains in cloudMetadata for lossless cloud-record round trips.
  if (Array.isArray(record.studyVerseNumbers)) draft.studyVerseNumbers = [...record.studyVerseNumbers];
  if (Object.keys(cloudMetadata).length) draft.cloudMetadata = cloudMetadata;
  return draft;
}

function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (isObject(value)) {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function recordContent(record) {
  return {
    sections: record.sections,
    activeSection: record.activeSection,
    ...Object.fromEntries(CLOUD_METADATA_FIELDS.map(field => [field, record[field] ?? null]))
  };
}

function sameContent(left, right) {
  return stableJson(recordContent(left)) === stableJson(recordContent(right));
}

function sameContentExceptVersionHistory(left, right) {
  const metadataFields = CLOUD_METADATA_FIELDS.filter(field => field !== 'versionHistory');
  const contentForComparison = record => ({
    sections: record.sections,
    activeSection: record.activeSection,
    ...Object.fromEntries(metadataFields.map(field => [field, record[field] ?? null]))
  });
  return stableJson(contentForComparison(left)) === stableJson(contentForComparison(right));
}

function mergeVersionHistory(localHistory, cloudHistory) {
  const byId = new Map();
  const collisions = [];
  const normalizedLocal = normalizeStudyNoteVersionHistory(localHistory);
  const normalizedCloud = normalizeStudyNoteVersionHistory(cloudHistory);
  const localById = new Map(normalizedLocal.map(entry => [entry.id, entry]));
  const cloudById = new Map(normalizedCloud.map(entry => [entry.id, entry]));
  const entries = [...normalizedCloud, ...normalizedLocal];
  for (const entry of entries) {
    const existing = byId.get(entry.id);
    if (existing && stableJson(existing) !== stableJson(entry)) {
      collisions.push(entry.id);
      continue;
    }
    if (!existing) byId.set(entry.id, entry);
  }
  if (collisions.length) {
    const conflictingIds = Array.from(new Set(collisions)).sort();
    return {
      history: null,
      conflictingIds,
      conflictingEntries: conflictingIds.map(id => ({
        id,
        local: localById.get(id) || null,
        cloud: cloudById.get(id) || null
      }))
    };
  }
  return {
    history: normalizeStudyNoteVersionHistory(Array.from(byId.values())),
    conflictingIds: [],
    conflictingEntries: []
  };
}

function describeRecordDifferences(local, remote) {
  const stageDifferences = STAGES.filter(stage => local.sections[stage] !== remote.sections[stage]);
  const metadataDifferences = CLOUD_METADATA_FIELDS.filter(field =>
    stableJson(local[field] ?? null) !== stableJson(remote[field] ?? null)
  );
  const localHistory = normalizeStudyNoteVersionHistory(local.versionHistory);
  const cloudHistory = normalizeStudyNoteVersionHistory(remote.versionHistory);
  const localHistoryIds = new Set(localHistory.map(entry => entry.id));
  const cloudHistoryIds = new Set(cloudHistory.map(entry => entry.id));
  return {
    stageDifferences,
    activeStageDifferent: local.activeSection !== remote.activeSection,
    metadataDifferences,
    versionHistory: {
      localCount: localHistory.length,
      cloudCount: cloudHistory.length,
      localOnlyCount: localHistory.filter(entry => !cloudHistoryIds.has(entry.id)).length,
      cloudOnlyCount: cloudHistory.filter(entry => !localHistoryIds.has(entry.id)).length,
      newestLocalAt: localHistory[0]?.savedAt || null,
      newestCloudAt: cloudHistory[0]?.savedAt || null
    }
  };
}

function withConflictDetails(conflict, local, remote) {
  if (!conflict) return conflict;
  return {
    ...conflict,
    differences: describeRecordDifferences(local.record, remote.record),
    localUpdatedAt: local.record.updatedAt || null,
    cloudUpdatedAt: remote.record.updatedAt || null
  };
}

function conflictResolutionFor(resolutions, key) {
  if (!isObject(resolutions)) return null;
  const choice = resolutions[key];
  return choice === 'local' || choice === 'cloud' ? choice : null;
}

function resolveOrQueueConflict(conflicts, conflict, local, remote, key, resolutions, extraDifferences = null) {
  const choice = conflictResolutionFor(resolutions, key);
  if (choice === 'local') return local;
  if (choice === 'cloud') return remote;

  const enriched = withConflictDetails(conflict, local, remote);
  if (extraDifferences) {
    enriched.differences = { ...enriched.differences, ...extraDifferences };
  }
  conflicts.push({
    ...enriched,
    resolutionKey: key,
    canResolve: true,
    localKind: local.kind,
    cloudKind: remote.kind
  });
  return null;
}

function chooseByTimestamp(local, remote, localTimestamp, remoteTimestamp, passage, conflictLabel) {
  const localTime = time(localTimestamp);
  const remoteTime = time(remoteTimestamp);
  if (localTime === null || remoteTime === null || localTime === remoteTime) {
    return {
      conflict: {
        passage,
        reason: conflictLabel + ' have different content but no unambiguous newer timestamp. No data was changed.'
      }
    };
  }
  return { winner: localTime > remoteTime ? local : remote };
}

function makeDeletedEntry(book, chapter, record, deletedAt, existingId) {
  const slug = book.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    id: existingId || 'cloud-deleted-' + slug + '-' + chapter + '-' + Date.parse(deletedAt),
    book,
    chapter,
    deletedAt: iso(deletedAt),
    record: draftFromRecord(record)
  };
}

/**
 * Build a non-mutating merge plan between browser drafts and owner-scoped cloud rows.
 * Conflicts are reported rather than silently choosing a potentially destructive winner.
 */
export function buildStudySyncPlan(options = {}) {
  const userId = String(options.userId || '').trim();
  if (!userId) throw new TypeError('A signed-in preview user is required before planning cloud sync.');

  const now = iso(options.now) || new Date().toISOString();
  const localDrafts = isObject(options.localDrafts) ? options.localDrafts : {};
  const localDeleted = Array.isArray(options.localDeletedStudies) ? options.localDeletedStudies : [];
  const cloudRows = Array.isArray(options.cloudRows) ? options.cloudRows : [];
  const localByKey = new Map();
  const cloudByKey = new Map();
  const conflicts = [];

  Object.entries(localDrafts).forEach(([rawKey, draft]) => {
    const identity = parseLocalKey(rawKey);
    if (!identity || !isObject(draft)) return;
    const record = recordFromDraft(identity.book, identity.chapter, draft, null, null);
    localByKey.set(identity.key, { kind: 'active', book: identity.book, chapter: identity.chapter, record, draft });
  });

  localDeleted.forEach(entry => {
    if (!isObject(entry) || !isObject(entry.record)) return;
    const book = String(entry.book || entry.record.book || '').trim();
    const chapter = Number(entry.chapter || entry.record.chapter);
    if (!book || !Number.isInteger(chapter) || chapter < 1 || !iso(entry.deletedAt)) return;
    const key = book + '|' + chapter;
    const record = recordFromDraft(book, chapter, entry.record, entry.deletedAt, null);
    localByKey.set(key, {
      kind: 'deleted', book, chapter, record,
      deletedAt: iso(entry.deletedAt), id: String(entry.id || '')
    });
  });

  cloudRows.forEach(row => {
    try {
      const record = cloudRowToStudyRecord(row);
      const key = record.book + '|' + record.chapter;
      cloudByKey.set(key, {
        kind: record.deletedAt ? 'deleted' : 'active',
        book: record.book,
        chapter: record.chapter,
        record,
        deletedAt: record.deletedAt
      });
    } catch (_) {
      conflicts.push({ passage: 'Unknown study', reason: 'A cloud row has an invalid study identity or payload. No data was changed.' });
    }
  });

  const mergedDrafts = Object.create(null);
  const mergedDeleted = [];
  const outputRows = [];
  const allKeys = new Set([...localByKey.keys(), ...cloudByKey.keys()]);
  const decisions = [];

  allKeys.forEach(key => {
    const local = localByKey.get(key);
    const remote = cloudByKey.get(key);
    let winner;

    if (!local) {
      winner = remote;
    } else if (!remote) {
      winner = local;
    } else if (local.kind === 'active' && remote.kind === 'active') {
      if (sameContent(local.record, remote.record)) {
        winner = remote;
      } else if (sameContentExceptVersionHistory(local.record, remote.record)) {
        const mergedHistory = mergeVersionHistory(local.record.versionHistory, remote.record.versionHistory);
        if (mergedHistory.conflictingIds.length) {
          winner = resolveOrQueueConflict(conflicts, {
            passage: local.book + ' ' + local.chapter,
            reason: 'The local and cloud note histories reuse an ID for different snapshots. Choose which complete study copy to keep.',
          }, local, remote, key, options.conflictResolutions, {
            conflictingVersionHistoryIds: mergedHistory.conflictingIds,
            versionHistoryConflicts: mergedHistory.conflictingEntries
          });
        } else {
          const localTime = time(local.record.updatedAt);
          const remoteTime = time(remote.record.updatedAt);
          const latestUpdatedAt = localTime !== null && (remoteTime === null || localTime > remoteTime)
            ? local.record.updatedAt
            : remote.record.updatedAt;
          winner = {
            ...remote,
            record: {
              ...remote.record,
              versionHistory: mergedHistory.history,
              updatedAt: latestUpdatedAt
            }
          };
        }
      } else {
        const result = chooseByTimestamp(local, remote, local.record.updatedAt, remote.record.updatedAt,
          local.book + ' ' + local.chapter, 'Local and cloud copies');
        winner = result.winner || (result.conflict
          ? resolveOrQueueConflict(conflicts, result.conflict, local, remote, key, options.conflictResolutions)
          : null);
      }
    } else if (local.kind === 'deleted' && remote.kind === 'deleted') {
      if (sameContent(local.record, remote.record)) {
        winner = time(local.deletedAt) > time(remote.deletedAt) ? local : remote;
        winner.deletedAt = winner.deletedAt || winner.record.deletedAt;
      } else {
        const result = chooseByTimestamp(local, remote, local.record.updatedAt, remote.record.updatedAt,
          local.book + ' ' + local.chapter, 'Deleted local and cloud copies');
        winner = result.winner || (result.conflict
          ? resolveOrQueueConflict(conflicts, result.conflict, local, remote, key, options.conflictResolutions)
          : null);
        if (winner) winner.deletedAt = time(local.deletedAt) > time(remote.deletedAt) ? local.deletedAt : remote.deletedAt;
      }
    } else if (local.kind === 'active' && remote.kind === 'deleted') {
      const result = chooseByTimestamp(local, remote, local.record.updatedAt, remote.deletedAt,
        local.book + ' ' + local.chapter, 'Local active copy and cloud deletion');
      winner = result.winner || (result.conflict
        ? resolveOrQueueConflict(conflicts, result.conflict, local, remote, key, options.conflictResolutions)
        : null);
    } else {
      const result = chooseByTimestamp(local, remote, local.deletedAt, remote.record.updatedAt,
        local.book + ' ' + local.chapter, 'Local deletion and cloud active copy');
      winner = result.winner || (result.conflict
        ? resolveOrQueueConflict(conflicts, result.conflict, local, remote, key, options.conflictResolutions)
        : null);
    }

    const selectedResolution = conflictResolutionFor(options.conflictResolutions, key);
    const baseDecision = {
      key,
      book: local?.book || remote?.book || 'Unknown',
      chapter: local?.chapter || remote?.chapter || 0,
      localKind: local?.kind || null,
      cloudKind: remote?.kind || null,
      localUpdatedAt: local?.record.updatedAt || null,
      cloudUpdatedAt: remote?.record.updatedAt || null,
      differences: local && remote ? describeRecordDifferences(local.record, remote.record) : null
    };

    if (!winner) {
      decisions.push({
        ...baseDecision,
        source: 'conflict',
        label: 'Requires review',
        reason: 'The local and cloud copies cannot be selected safely without resolving this conflict.'
      });
      return;
    }

    let decision;
    if (!local) {
      decision = {
        ...baseDecision,
        source: 'cloud',
        label: 'Cloud-only study',
        reason: 'No browser copy exists. The existing cloud record will be retained and brought into this workspace.'
      };
    } else if (!remote) {
      decision = {
        ...baseDecision,
        source: 'browser',
        label: 'Browser-only study',
        reason: 'No cloud copy exists. The browser study will be uploaded as a new cloud record.'
      };
    } else if (sameContent(local.record, remote.record)) {
      decision = {
        ...baseDecision,
        source: winner === local ? 'browser' : 'cloud',
        label: 'Study copies match',
        reason: winner === local
          ? 'The study content and metadata match. The browser copy has the later deletion timestamp and will be retained.'
          : 'The study content and metadata match. The cloud copy will be retained.'
      };
    } else if (sameContentExceptVersionHistory(local.record, remote.record) && winner !== local && winner !== remote) {
      decision = {
        ...baseDecision,
        source: 'combined',
        label: 'Version histories combined',
        reason: 'The four study stages and other metadata match. Distinct local and cloud version-history entries will be combined.'
      };
    } else if (selectedResolution === 'local') {
      decision = {
        ...baseDecision,
        source: 'browser',
        label: 'Browser copy selected',
        reason: 'The browser copy will be authoritative for this passage. The cloud copy’s different fields will be replaced.'
      };
    } else if (selectedResolution === 'cloud') {
      decision = {
        ...baseDecision,
        source: 'cloud',
        label: 'Cloud copy selected',
        reason: 'The cloud copy will be authoritative for this passage. The browser copy’s different fields will be replaced.'
      };
    } else if (winner === local) {
      decision = {
        ...baseDecision,
        source: 'browser',
        label: 'Newer browser copy selected',
        reason: 'The browser copy has the newer timestamp. Its complete study record will be saved; differing fields from the cloud copy are not merged individually.'
      };
    } else {
      decision = {
        ...baseDecision,
        source: 'cloud',
        label: 'Newer cloud copy selected',
        reason: 'The cloud copy has the newer timestamp. Its complete study record will be retained; differing fields from the browser copy are not merged individually.'
      };
    }
    decisions.push(decision);

    if (winner.kind === 'active') {
      const draft = draftFromRecord(winner.record);
      if (!draft.updatedAt) draft.updatedAt = now;
      mergedDrafts[key] = draft;
      winner.record = recordFromDraft(winner.book, winner.chapter, draft, null, now);
    } else {
      const deletedAt = iso(winner.deletedAt || winner.record.deletedAt) || now;
      winner.record = recordFromDraft(winner.book, winner.chapter, draftFromRecord(winner.record), deletedAt, now);
      mergedDeleted.push(makeDeletedEntry(winner.book, winner.chapter, winner.record, deletedAt, winner.id));
    }
    outputRows.push(studyRecordToCloudRow(winner.record, userId));
  });

  mergedDeleted.sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt));
  outputRows.sort((a, b) => a.book.localeCompare(b.book) || a.chapter - b.chapter);
  decisions.sort((a, b) => a.book.localeCompare(b.book) || a.chapter - b.chapter);

  return {
    drafts: mergedDrafts,
    deletedStudies: mergedDeleted,
    rows: outputRows,
    decisions,
    conflicts,
    summary: {
      localActive: Object.keys(localDrafts).length,
      localDeleted: localDeleted.length,
      cloudActive: cloudRows.filter(row => !row.deleted_at).length,
      cloudDeleted: cloudRows.filter(row => Boolean(row.deleted_at)).length,
      mergedActive: Object.keys(mergedDrafts).length,
      mergedDeleted: mergedDeleted.length,
      rowsToSave: outputRows.length
    }
  };
}

export async function requestStudyRows(options = {}) {
  const accessToken = String(options.accessToken || '').trim();
  if (!accessToken) throw new TypeError('A valid signed-in preview session is required.');
  const fetcher = options.fetcher || fetch;
  const rows = options.rows;
  const isWrite = Array.isArray(rows);
  const response = await fetcher('/api/storage/studies', {
    method: isWrite ? 'PUT' : 'GET',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      ...(isWrite ? { 'Content-Type': 'application/json' } : {})
    },
    ...(isWrite ? { body: JSON.stringify({ rows }) } : {}),
    cache: 'no-store'
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || 'The cloud study-storage request failed.');
  }
  if (isWrite) return { saved: Number(payload.saved) || 0 };
  if (!Array.isArray(payload.rows)) throw new Error('Cloud storage returned an invalid study-record response.');
  return { rows: payload.rows };
}

export async function saveStudyRowsInBatches(options = {}) {
  const accessToken = String(options.accessToken || '').trim();
  const rows = Array.isArray(options.rows) ? options.rows : [];
  const batchSize = Math.max(1, Math.min(200, Number(options.batchSize) || 200));
  const fetcher = options.fetcher || fetch;
  let saved = 0;
  for (let index = 0; index < rows.length; index += batchSize) {
    const result = await requestStudyRows({
      accessToken,
      rows: rows.slice(index, index + batchSize),
      fetcher
    });
    saved += result.saved;
  }
  return { saved };
}

export function draftFromCloudStudyRow(row) {
  const record = cloudRowToStudyRecord(row);
  return {
    book: record.book,
    chapter: record.chapter,
    draft: draftFromRecord(record),
    deletedAt: record.deletedAt
  };
}
