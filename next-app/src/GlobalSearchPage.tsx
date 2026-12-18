import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { BIBLE_BOOKS } from './lib/bible.mjs';
import type { BibleTranslation, PreviewDrafts } from './lib/bible.mjs';
import type { WordStudyRecord } from './lib/word-studies.mjs';
import { searchWordStudies } from './lib/word-studies.mjs';
import { loadBibleSearchIndex, searchBibleIndex, searchStudyNotes } from './lib/global-search.mjs';
import type { BibleSearchVerse } from './lib/global-search.mjs';

type SearchScope = 'all' | 'scripture' | 'studies' | 'word-studies';
type Props = {
  drafts: PreviewDrafts;
  wordStudies: WordStudyRecord[];
  initialTranslation: BibleTranslation;
  onOpenVerse: (book: string, chapter: number, verse: number, translation: 'BSB' | 'KJV') => void;
  onOpenStudy: (book: string, chapter: number, stage: 'observe' | 'interpret' | 'doctrine' | 'apply') => void;
};

export default function GlobalSearchPage({
  drafts,
  wordStudies,
  initialTranslation,
  onOpenVerse,
  onOpenStudy
}: Props) {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [searchTranslation, setSearchTranslation] = useState<'BSB' | 'KJV'>(initialTranslation === 'KJV' ? 'KJV' : 'BSB');
  const [testamentFilter, setTestamentFilter] = useState<'all' | 'OT' | 'NT'>('all');
  const [bibleIndex, setBibleIndex] = useState<BibleSearchVerse[] | null>(null);
  const [loadedTranslation, setLoadedTranslation] = useState('');
  const [scriptureStatus, setScriptureStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [scriptureError, setScriptureError] = useState('');
  const [validationNotice, setValidationNotice] = useState('');

  const searchesScripture = scope === 'all' || scope === 'scripture';
  const searchesStudies = scope === 'all' || scope === 'studies';
  const searchesWordStudies = scope === 'all' || scope === 'word-studies';

  useEffect(() => {
    if (!submittedQuery || !searchesScripture) {
      setScriptureStatus('idle');
      setScriptureError('');
      return;
    }
    let active = true;
    setScriptureStatus('loading');
    setScriptureError('');
    loadBibleSearchIndex(searchTranslation)
      .then(index => {
        if (!active) return;
        setBibleIndex(index);
        setLoadedTranslation(searchTranslation);
        setScriptureStatus('ready');
      })
      .catch(error => {
        if (!active) return;
        setScriptureError(error instanceof Error ? error.message : 'The Bible search index could not be loaded.');
        setScriptureStatus('error');
      });
    return () => { active = false; };
  }, [submittedQuery, searchesScripture, searchTranslation]);

  const bibleResponse = useMemo(() => {
    if (!searchesScripture || !submittedQuery || !bibleIndex || loadedTranslation !== searchTranslation) {
      return { results: [], total: 0, truncated: false };
    }
    return searchBibleIndex(bibleIndex, submittedQuery, {
      testament: testamentFilter === 'all' ? undefined : testamentFilter,
      limit: 100
    });
  }, [bibleIndex, loadedTranslation, searchTranslation, searchesScripture, submittedQuery, testamentFilter]);

  const studyResults = useMemo(() => (
    searchesStudies && submittedQuery ? searchStudyNotes(drafts, submittedQuery, { limit: 100 }) : []
  ), [drafts, searchesStudies, submittedQuery]);

  const wordStudyResults = useMemo(() => {
    if (!searchesWordStudies || !submittedQuery) return [];
    const quotedPhrase = submittedQuery.length >= 2 &&
      submittedQuery.startsWith('"') && submittedQuery.endsWith('"');
    if (quotedPhrase) return searchWordStudies(wordStudies, submittedQuery.slice(1, -1)).slice(0, 50);
    const terms = submittedQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return terms.reduce(
      (records, term) => searchWordStudies(records, term),
      wordStudies
    ).slice(0, 50);
  }, [wordStudies, searchesWordStudies, submittedQuery]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = query.trim();
    if (value.replace(/^"|"$/g, '').trim().length < 2) {
      setValidationNotice('Enter at least two characters to search.');
      return;
    }
    setValidationNotice('');
    setSubmittedQuery(value);
  };

  const clearSearch = () => {
    setQuery('');
    setSubmittedQuery('');
    setValidationNotice('');
    setScriptureStatus('idle');
    setScriptureError('');
  };

  const hasStudyResults = searchesStudies && studyResults.length > 0;
  const hasWordStudyResults = searchesWordStudies && wordStudyResults.length > 0;
  const hasScriptureResults = searchesScripture && scriptureStatus === 'ready' && bibleResponse.results.length > 0;
  const isLoading = searchesScripture && scriptureStatus === 'loading';
  const isReadyForEmptyState = submittedQuery && !isLoading &&
    (!searchesScripture || scriptureStatus === 'ready' || scriptureStatus === 'error') &&
    !hasStudyResults && !hasWordStudyResults && !hasScriptureResults && !scriptureError;

  return <section className="global-search-page">
    <div className="global-search-heading">
      <div>
        <span className="eyebrow">WORKSPACE SEARCH</span>
        <h1>Search IBS</h1>
        <p>Search Scripture, your saved study notes and your word-study collection.</p>
      </div>
    </div>

    <form className="global-search-form" onSubmit={handleSubmit}>
      <label className="global-search-input-label" htmlFor="ibs-global-search-query">Search term or phrase</label>
      <div className="global-search-input-row">
        <input
          id="ibs-global-search-query"
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="e.g. creation, grace, covenant, love…"
          autoComplete="off"
          autoFocus
        />
        <button className="primary-button" type="submit">Search <span aria-hidden="true">⌕</span></button>
        {query && <button className="outline-button" type="button" onClick={clearSearch}>Clear</button>}
      </div>
      <div className="global-search-options">
        <div className="global-search-scope" role="group" aria-label="Search scope">
          {([
            ['all', 'All'],
            ['scripture', 'Bible'],
            ['studies', 'Study notes'],
            ['word-studies', 'Word studies']
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={scope === value ? 'active' : ''}
              aria-pressed={scope === value}
              onClick={() => setScope(value)}
            >{label}</button>
          ))}
        </div>
        {searchesScripture && <div className="global-search-filters">
          <label>Translation
            <select value={searchTranslation} onChange={event => setSearchTranslation(event.target.value as 'BSB' | 'KJV')}>
              <option value="BSB">BSB</option>
              <option value="KJV">KJV</option>
            </select>
          </label>
          <label>Testament
            <select value={testamentFilter} onChange={event => setTestamentFilter(event.target.value as 'all' | 'OT' | 'NT')}>
              <option value="all">Both Testaments</option>
              <option value="OT">Old Testament</option>
              <option value="NT">New Testament</option>
            </select>
          </label>
        </div>}
      </div>
      <p className="global-search-hint">Use quotation marks for an exact phrase, for example <strong>"in the beginning"</strong>. Otherwise, every search word must appear in the same verse or note.</p>
      {validationNotice && <p className="global-search-validation" role="alert">{validationNotice}</p>}
    </form>

    {submittedQuery && <div className="global-search-results">
      <div className="global-search-results-heading">
        <div><h2>Results</h2><p>Search: <strong>{submittedQuery}</strong></p></div>
        <span className="global-search-result-count">
          {(searchesScripture && scriptureStatus === 'ready' ? bibleResponse.total : 0) +
            studyResults.length + wordStudyResults.length} shown or found
        </span>
      </div>

      {isLoading && <div className="global-search-loading" role="status">
        <span className="global-search-spinner" aria-hidden="true"/>
        <div><strong>Preparing Scripture search</strong><p>The complete {searchTranslation} text is being downloaded from the Bible source. This happens once per app session and is reused for later searches.</p></div>
      </div>}
      {scriptureError && searchesScripture && <p className="global-search-error" role="alert">{scriptureError}</p>}

      {hasScriptureResults && <section className="global-search-group">
        <div className="global-search-group-heading"><h3>Bible verses</h3><span>{bibleResponse.total}{bibleResponse.truncated ? '+' : ''} matches · {searchTranslation}</span></div>
        <div className="global-search-result-list">
          {bibleResponse.results.map(result => <article className="global-search-result-card" key={result.id}>
            <div className="global-search-result-meta"><span className="global-search-kind scripture">SCRIPTURE</span><strong>{result.book} {result.chapter}:{result.verse}</strong><span>{result.testament === 'OT' ? 'Old Testament' : 'New Testament'}</span></div>
            <p>{result.excerpt}</p>
            <div className="global-search-result-actions"><button type="button" className="text-button" onClick={() => onOpenVerse(result.book, result.chapter, result.verse, searchTranslation)}>Open in Bible reader →</button></div>
          </article>)}
        </div>
        {bibleResponse.truncated && <p className="global-search-more">Showing the first 100 matches. Narrow the search by testament or use a more specific phrase.</p>}
      </section>}

      {hasStudyResults && <section className="global-search-group">
        <div className="global-search-group-heading"><h3>Study notes</h3><span>{studyResults.length}{studyResults.length === 100 ? '+' : ''} matches</span></div>
        <div className="global-search-result-list">
          {studyResults.map(result => <article className="global-search-result-card" key={result.id}>
            <div className="global-search-result-meta"><span className="global-search-kind notes">STUDY NOTE</span><strong>{result.book} {result.chapter}</strong><span>{result.stageLabel}</span></div>
            <p>{result.excerpt}</p>
            <div className="global-search-result-actions"><button type="button" className="text-button" onClick={() => onOpenStudy(result.book, result.chapter, result.stage)}>Open study →</button></div>
          </article>)}
        </div>
      </section>}

      {hasWordStudyResults && <section className="global-search-group">
        <div className="global-search-group-heading"><h3>Saved word studies</h3><span>{wordStudyResults.length}{wordStudyResults.length === 50 ? '+' : ''} matches</span></div>
        <div className="global-search-result-list">
          {wordStudyResults.map(record => <article className="global-search-result-card" key={record.id}>
            <div className="global-search-result-meta"><span className="global-search-kind words">WORD STUDY</span><strong>{record.lemma} · {record.strongsId}</strong><span>{record.reference.book} {record.reference.chapter}:{record.reference.verse}</span></div>
            <p>{record.gloss || record.englishWord || record.notes || 'Saved word-study entry'}</p>
            <div className="global-search-result-actions"><button type="button" className="text-button" onClick={() => onOpenVerse(record.reference.book, record.reference.chapter, record.reference.verse, searchTranslation)}>Open verse →</button></div>
          </article>)}
        </div>
      </section>}

      {isReadyForEmptyState && <div className="global-search-empty">
        <div className="global-search-empty-icon">⌕</div>
        <h3>No matches found</h3>
        <p>Try another word, phrase, testament or search section.</p>
      </div>}
    </div>}

    {!submittedQuery && <div className="global-search-welcome">
      <strong>What can you search?</strong>
      <div><span>Scripture</span><p>Find words and phrases across the full BSB or KJV text.</p></div>
      <div><span>Study notes</span><p>Find content in Observation, Interpretation, Doctrine and Application notes for active studies.</p></div>
      <div><span>Word studies</span><p>Find Strong’s IDs, lemmas, glosses, morphology and your contextual notes.</p></div>
    </div>}

    <p className="global-search-privacy-note">Your saved study notes are searched in this browser. They are not uploaded to the Bible text provider or another search service.</p>
    <div className="global-search-footer"><span>Scripture data: Free Use Bible API</span><span>{BIBLE_BOOKS.length} Bible books</span></div>
  </section>;
}
