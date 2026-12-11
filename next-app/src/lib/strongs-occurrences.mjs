const LANGUAGE_NAMES = Object.freeze(['hebrew', 'aramaic', 'greek', 'language not supplied']);
const manifestCache = new Map();
const shardCache = new Map();

function normalizeStrongId(value) {
  const match = String(value || '').trim().toUpperCase().match(/^([HG])(\d{1,5})[A-Z]?$/);
  if (!match) return null;
  const number = Number(match[2]);
  if (!Number.isInteger(number) || number <= 0 || number > 99999) return null;
  return match[1] + match[2].padStart(4, '0');
}

function getBaseUrl(options) {
  if (options && typeof options.baseUrl === 'string' && options.baseUrl.trim()) return options.baseUrl;
  const viteBase = typeof import.meta.env === 'object' && import.meta.env ? import.meta.env.BASE_URL : '/';
  return viteBase || '/';
}

function getAssetUrl(baseUrl, filename) {
  return baseUrl.replace(/\/?$/, '/') + 'strongs-occurrences/' + filename;
}

async function loadJson(url, fetcher, signal) {
  const response = await fetcher(url, {
    headers: { accept: 'application/json' },
    ...(signal ? { signal } : {})
  });
  if (!response || !response.ok) {
    const status = response && Number(response.status);
    if (status === 404) {
      throw new Error('The in-app Scripture occurrence index has not been built for this deployment yet.');
    }
    throw new Error('The in-app Scripture occurrence index could not be loaded.');
  }
  return response.json();
}

async function cachedJson(cache, key, url, fetcher, signal) {
  if (fetcher !== fetch) return loadJson(url, fetcher, signal);
  if (!cache.has(key)) {
    const pending = loadJson(url, fetcher, signal).catch(error => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
  }
  return cache.get(key);
}

/**
 * Retrieve exact Strong-tagged occurrences from the locally served BSB
 * interlinear index. Language is taken only from each source word record.
 */
export async function fetchStrongsOccurrences(strongsId, options = {}) {
  const id = normalizeStrongId(strongsId);
  if (!id) throw new Error('The selected Strong’s number is invalid.');
  const fetcher = options.fetcher || fetch;
  const baseUrl = getBaseUrl(options);
  const signal = options.signal;
  const manifestUrl = getAssetUrl(baseUrl, 'manifest.json');
  const manifest = await cachedJson(manifestCache, manifestUrl, manifestUrl, fetcher, signal);

  if (!manifest || manifest.schemaVersion !== 1 || manifest.dataset !== 'bsb-interlinear' ||
      !Array.isArray(manifest.books) || !Array.isArray(manifest.shards)) {
    throw new Error('The Scripture occurrence index has an unsupported or incomplete format.');
  }

  const shardId = id.slice(0, 2);
  if (!manifest.shards.includes(shardId)) {
    return {
      id,
      occurrences: [],
      coverage: manifest.coverage || null,
      source: manifest.source || null
    };
  }

  const shardUrl = getAssetUrl(baseUrl, shardId + '.json');
  const shard = await cachedJson(shardCache, shardUrl, shardUrl, fetcher, signal);
  if (!shard || shard.schemaVersion !== 1 || shard.shard !== shardId ||
      !shard.entries || typeof shard.entries !== 'object') {
    throw new Error('The Scripture occurrence data for ' + shardId + ' is malformed.');
  }

  const rows = Array.isArray(shard.entries[id]) ? shard.entries[id] : [];
  const occurrences = rows.flatMap(row => {
    if (!Array.isArray(row) || row.length < 8) return [];
    const bookIndex = Number(row[0]);
    const chapter = Number(row[1]);
    const verse = Number(row[2]);
    const languageIndex = Number(row[3]);
    if (!Number.isInteger(bookIndex) || bookIndex < 0 || bookIndex >= manifest.books.length ||
        !Number.isInteger(chapter) || chapter < 1 ||
        !Number.isInteger(verse) || verse < 1) return [];
    return [{
      bookId: String(manifest.books[bookIndex]),
      chapter,
      verse,
      language: LANGUAGE_NAMES[languageIndex] || 'language not supplied',
      originalText: String(row[4] || ''),
      transliteration: String(row[5] || ''),
      parsing: String(row[6] || ''),
      position: Number.isInteger(Number(row[7])) ? Number(row[7]) : null
    }];
  });

  return {
    id,
    occurrences,
    coverage: manifest.coverage || null,
    source: manifest.source || null
  };
}

export function clearStrongsOccurrenceCache() {
  manifestCache.clear();
  shardCache.clear();
}
