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

export function changedCloudStudyKeys(previousRows = [], nextRows = []) {
  const previous = new Map((Array.isArray(previousRows) ? previousRows : []).map(row => [
    String(row.book || '').trim() + '|' + Number(row.chapter),
    stableJson(row)
  ]));
  return (Array.isArray(nextRows) ? nextRows : [])
    .filter(row => previous.get(String(row.book || '').trim() + '|' + Number(row.chapter)) !== stableJson(row))
    .map(row => String(row.book || '').trim() + '|' + Number(row.chapter));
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

function mergeVersionHistory(localHistory, cloudHistory, preferredSource = null) {
  const byId = new Map();
  const collisions = new Set();
  const normalizedLocal = normalizeStudyNoteVersionHistory(localHistory);
  const normalizedCloud = normalizeStudyNoteVersionHistory(cloudHistory);
  const localById = new Map(normalizedLocal.map(entry => [entry.id, entry]));
  const cloudById = new Map(normalizedCloud.map(entry => [entry.id, entry]));

  normalizedCloud.forEach(entry => byId.set(entry.id, entry));
  normalizedLocal.forEach(entry => {
    const existing = byId.get(entry.id);
    if (existing && stableJson(existing) !== stableJson(entry)) {
      collisions.add(entry.id);
      if (preferredSource === 'local') byId.set(entry.id, entry);
      return;
    }
    if (!existing) byId.set(entry.id, entry);
  });

  const conflictingIds = Array.from(collisions).sort();
  return {
    history: conflictingIds.length && !preferredSource
      ? null
      : normalizeStudyNoteVersionHistory(Array.from(byId.values())),
    conflictingIds,
    conflictingEntries: conflictingIds.map(id => ({
      id,
      local: localById.get(id) || null,
      cloud: cloudById.get(id) || null
    }))
  };
}

function mergeStudyVerseNumbers(localValues, cloudValues) {
  if (!Array.isArray(localValues) && !Array.isArray(cloudValues)) return null;
  return Array.from(new Set([
    ...(Array.isArray(localValues) ? localValues : []),
    ...(Array.isArray(cloudValues) ? cloudValues : [])
  ].filter(value => Number.isInteger(value) && value > 0))).sort((a, b) => a - b);
}

function mergeScriptureMarkupMaps(localMap, cloudMap) {
  if (!isObject(localMap) && !isObject(cloudMap)) return null;
  const merged = {};
  const passages = new Set([
    ...Object.keys(isObject(localMap) ? localMap : {}),
    ...Object.keys(isObject(cloudMap) ? cloudMap : {})
  ]);
  passages.forEach(passage => {
    const localVerses = isObject(localMap?.[passage]) ? localMap[passage] : {};
    const cloudVerses = isObject(cloudMap?.[passage]) ? cloudMap[passage] : {};
    const verses = new Set([...Object.keys(localVerses), ...Object.keys(cloudVerses)]);
    const mergedVerses = {};
    verses.forEach(verse => {
      const localTags = Array.isArray(localVerses[verse]) ? localVerses[verse] : [];
      const cloudTags = Array.isArray(cloudVerses[verse]) ? cloudVerses[verse] : [];
      const tags = Array.from(new Set([...cloudTags, ...localTags]));
      if (tags.length) mergedVerses[verse] = tags;
    });
    if (Object.keys(mergedVerses).length) merged[passage] = mergedVerses;
  });
  return merged;
}

function mergeVisualMarkups(localMarkups, cloudMarkups, preferredSource = null) {
  const localItems = Array.isArray(localMarkups) ? localMarkups : [];
  const cloudItems = Array.isArray(cloudMarkups) ? cloudMarkups : [];
  const byKey = new Map();
  const localById = new Map(localItems.filter(item => isObject(item) && typeof item.id === 'string').map(item => [item.id, item]));
  const cloudById = new Map(cloudItems.filter(item => isObject(item) && typeof item.id === 'string').map(item => [item.id, item]));
  const collisions = new Set();

  const keyFor = item => isObject(item) && typeof item.id === 'string' && item.id.trim()
    ? 'id:' + item.id
    : 'value:' + stableJson(item);

  cloudItems.forEach(item => byKey.set(keyFor(item), item));
  localItems.forEach(item => {
    const key = keyFor(item);
    const existing = byKey.get(key);
    if (existing && stableJson(existing) !== stableJson(item)) {
      const id = isObject(item) && typeof item.id === 'string' ? item.id : key;
      collisions.add(id);
      if (preferredSource === 'local') byKey.set(key, item);
      return;
    }
    if (!existing) byKey.set(key, item);
  });

  const conflictingIds = Array.from(collisions).sort();
  return {
    markups: conflictingIds.length && !preferredSource ? null : Array.from(byKey.values()),
    conflictingIds,
    conflictingEntries: conflictingIds.map(id => ({
      id,
      local: localById.get(id) || null,
      cloud: cloudById.get(id) || null
    }))
  };
}

const MERGEABLE_METADATA_FIELDS = Object.freeze([
  'versionHistory', 'studyVerseNumbers', 'visualMarkups', 'scriptureMarkups'
]);

function mergeCompatibleStudyMetadata(localRecord, cloudRecord, preferredSource = null) {
  const history = mergeVersionHistory(
    localRecord.versionHistory,
    cloudRecord.versionHistory,
    preferredSource
  );
  const visual = mergeVisualMarkups(
    localRecord.visualMarkups,
    cloudRecord.visualMarkups,
    preferredSource
  );
  const studyVerseNumbers = mergeStudyVerseNumbers(
    localRecord.studyVerseNumbers,
    cloudRecord.studyVerseNumbers
  );
  const scriptureMarkups = mergeScriptureMarkupMaps(
    localRecord.scriptureMarkups,
    cloudRecord.scriptureMarkups
  );
  const preferredRecord = preferredSource === 'local' ? localRecord : cloudRecord;
  const record = { ...preferredRecord };

  if (history.history) record.versionHistory = history.history;
  else if (preferredSource) record.versionHistory = preferredRecord.versionHistory || [];
  if (visual.markups) record.visualMarkups = visual.markups;
  else if (preferredSource) record.visualMarkups = preferredRecord.visualMarkups || [];
  if (studyVerseNumbers) record.studyVerseNumbers = studyVerseNumbers;
  if (scriptureMarkups) record.scriptureMarkups = scriptureMarkups;

  const metadataDifferences = CLOUD_METADATA_FIELDS.filter(field =>
    stableJson(localRecord[field] ?? null) !== stableJson(cloudRecord[field] ?? null)
  );
  const unmergeableMetadataDifferences = metadataDifferences.filter(
    field => !MERGEABLE_METADATA_FIELDS.includes(field)
  );
  const mergedFields = MERGEABLE_METADATA_FIELDS.filter(field =>
    stableJson(localRecord[field] ?? null) !== stableJson(cloudRecord[field] ?? null)
  );

  return {
    record,
    history,
    visual,
    mergedFields,
    unmergeableMetadataDifferences
  };
}

function mergeActiveStudyCopies(local, remote, key, options, conflicts, now) {
  const resolution = conflictResolutionFor(options.conflictResolutions, key);
  const differences = describeRecordDifferences(local.record, remote.record);
  const preferredSource = resolution || null;
  const metadata = mergeCompatibleStudyMetadata(local.record, remote.record, preferredSource);
  const duplicateHistory = metadata.history.conflictingIds.length > 0;
  const duplicateVisual = metadata.visual.conflictingIds.length > 0;
  const requiresChoice = differences.stageDifferences.length > 0 ||
    differences.activeStageDifferent ||
    metadata.unmergeableMetadataDifferences.length > 0 ||
    ((duplicateHistory || duplicateVisual) && !resolution);

  if (requiresChoice && !resolution) {
    const reasons = [];
    if (differences.stageDifferences.length) {
      reasons.push('Study notes differ in ' + differences.stageDifferences.join(', ') + '.');
    }
    if (differences.activeStageDifferent) reasons.push('The active study stage differs.');
    if (metadata.unmergeableMetadataDifferences.length) {
      reasons.push('Some other study metadata cannot be combined automatically: ' + metadata.unmergeableMetadataDifferences.join(', ') + '.');
    }
    if (duplicateHistory) reasons.push('Some saved version-history IDs contain different snapshots.');
    if (duplicateVisual) reasons.push('Some visual markup IDs contain different saved drawings.');
    const conflict = withConflictDetails({
      passage: local.book + ' ' + local.chapter,
      reason: reasons.join(' ') + ' Choose the browser or cloud copy for those differences. Unique version-history and visual-markup entries, selected verses and compatible Scripture markups from both copies will be preserved.'
    }, local, remote);
    conflict.differences = {
      ...conflict.differences,
      conflictingVersionHistoryIds: metadata.history.conflictingIds,
      versionHistoryConflicts: metadata.history.conflictingEntries,
      conflictingVisualMarkupIds: metadata.visual.conflictingIds,
      visualMarkupConflicts: metadata.visual.conflictingEntries
    };
    conflicts.push({
      ...conflict,
      resolutionKey: key,
      canResolve: true,
      localKind: local.kind,
      cloudKind: remote.kind
    });
    return { winner: null, mergedFields: metadata.mergedFields, differences };
  }

  const preferred = resolution === 'local'
    ? local
    : resolution === 'cloud'
      ? remote
      : (time(local.record.updatedAt) !== null &&
          (time(remote.record.updatedAt) === null || time(local.record.updatedAt) > time(remote.record.updatedAt))
        ? local
        : remote);
  const mergedRecord = {
    ...metadata.record,
    sections: { ...preferred.record.sections },
    activeSection: preferred.record.activeSection,
    updatedAt: now,
    deletedAt: null
  };

  // A selected source resolves only the conflicting note/stage values and any
  // duplicate metadata IDs. Unique compatible metadata from both copies remains.
  if (preferredSource && metadata.history.conflictingIds.length) {
    mergedRecord.versionHistory = metadata.history.history || [];
  }
  if (preferredSource && metadata.visual.conflictingIds.length) {
    mergedRecord.visualMarkups = metadata.visual.markups || [];
  }

  return {
    winner: { ...preferred, record: mergedRecord },
    mergedFields: metadata.mergedFields,
    differences,
    selectedSource: resolution || null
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
    stageContentDifferences: stageDifferences.map(stage => ({
      stage,
      local: local.sections[stage] || '',
      cloud: remote.sections[stage] || ''
    })),
    activeStageDifferent: local.activeSection !== remote.activeSection,
    activeStageLocal: local.activeSection,
    activeStageCloud: remote.activeSection,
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
    let mergeDetails = null;

    if (!local) {
      winner = remote;
    } else if (!remote) {
      winner = local;
    } else if (local.kind === 'active' && remote.kind === 'active') {
      if (options.preserveDistinctMetadata === true) {
        const activeMerge = mergeActiveStudyCopies(local, remote, key, options, conflicts, now);
        winner = activeMerge.winner;
        mergeDetails = activeMerge;
      } else if (sameContent(local.record, remote.record)) {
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
    } else if (selectedResolution === 'local' && local.kind === 'active' && remote.kind === 'active') {
      decision = options.preserveDistinctMetadata === true ? {
        ...baseDecision,
        source: 'browser',
        label: 'Browser notes selected · compatible metadata combined',
        reason: 'The browser copy supplies the differing study notes and active stage. Unique version-history entries, selected verses, visual markups and compatible Scripture markups from both copies are preserved. For duplicate metadata IDs, the browser copy takes precedence.'
      } : {
        ...baseDecision,
        source: 'browser',
        label: 'Browser copy selected',
        reason: 'The complete browser study record will be retained.'
      };
    } else if (selectedResolution === 'cloud' && local.kind === 'active' && remote.kind === 'active') {
      decision = options.preserveDistinctMetadata === true ? {
        ...baseDecision,
        source: 'cloud',
        label: 'Cloud notes selected · compatible metadata combined',
        reason: 'The cloud copy supplies the differing study notes and active stage. Unique version-history entries, selected verses, visual markups and compatible Scripture markups from both copies are preserved. For duplicate metadata IDs, the cloud copy takes precedence.'
      } : {
        ...baseDecision,
        source: 'cloud',
        label: 'Cloud copy selected',
        reason: 'The complete cloud study record will be retained.'
      };
    } else if (mergeDetails?.mergedFields?.length) {
      decision = {
        ...baseDecision,
        source: 'combined',
        label: 'Compatible study metadata combined',
        reason: 'The study notes match. Distinct version-history entries, selected verses, visual markups and compatible Scripture markups from both copies are combined.'
      };
    } else if (sameContentExceptVersionHistory(local.record, remote.record) && winner !== local && winner !== remote) {
      decision = {
        ...baseDecision,
        source: 'combined',
        label: 'Version histories combined',
        reason: 'The study notes and other metadata match. Distinct local and cloud version-history entries are combined.'
      };
    } else if (sameContent(local.record, remote.record)) {
      decision = {
        ...baseDecision,
        source: winner === local ? 'browser' : 'cloud',
        label: 'Study copies match',
        reason: 'The study content and metadata match. The existing cloud record will be retained.'
      };
    } else if (winner === local) {
      decision = {
        ...baseDecision,
        source: 'browser',
        label: 'Newer browser copy selected',
        reason: 'The browser copy has the newer timestamp. No conflicting study-note changes were detected.'
      };
    } else {
      decision = {
        ...baseDecision,
        source: 'cloud',
        label: 'Newer cloud copy selected',
        reason: 'The cloud copy has the newer timestamp. No conflicting study-note changes were detected.'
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
