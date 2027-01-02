import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles.css';
import { DAILY_VERSE_STORAGE_KEY, getDailyVerseReference, getLocalDateKey } from './lib/daily-verse.mjs';
import './evidence-manager.css';
import CloudSyncPanel from './CloudSyncPanel';
import { getIbsSupabaseClient } from './lib/ibs-auth';
import AccountPage from './AccountPage';
import FeedbackPage from './FeedbackPage';
import AiStudyGuidePage from './AiStudyGuidePage';
import GlobalSearchPage from './GlobalSearchPage';
import { VisualMarkupEditor, VisualMarkupCard } from './VisualScriptureMarkup';
import type { VisualMarkupRecord } from './lib/visual-scripture-markup.mjs';
import { normalizeVisualMarkupRecords } from './lib/visual-scripture-markup.mjs';
import { conversationKey, listUserConversations, readLastWorkspaceView, writeLastWorkspaceView } from './lib/ai-guide-storage.mjs';
import type { AiGuideConversationArchiveRecord } from './lib/ai-guide-storage.mjs';
import {
  BIBLE_BOOKS,
  BIBLE_TRANSLATIONS,
  fetchBibleChapter,
  fetchStrongsLexicon,
  getBibleBook,
  getPreviewStageEvidence,
  getPreviewStageSearchMatches,
  getPreviewWrittenStages,
  listPreviewDraftEntries,
  readPreviewDrafts,
  readSavedPassage,
  summarizePreviewDraftEntries,
  writePreviewDrafts,
  writeSavedPassage
} from './lib/bible.mjs';
import { getBibleBookOverview } from './lib/bible-book-overviews.mjs';
import type { BibleChapter, BibleTranslation, PreviewDraftEntry, PreviewDrafts, PreviewStudyDraft, StrongLexiconEntry, StudyStage, WordAnnotation } from './lib/bible.mjs';
import { readPreviewMarkup, SCRIPTURE_MARKUP_TYPES, toggleVerseMarkup, writePreviewMarkup } from './lib/scripture-markup.mjs';
import { readPreviewWordMarkup, toggleWordMarkup, writePreviewWordMarkup } from './lib/scripture-word-markup.mjs';
import type { WordMarkupRange } from './lib/scripture-word-markup.mjs';
import { explainMorphology } from './lib/morphology-explainer.mjs';
import { addPreviewCrossReference, deletePreviewCrossReference, formatCrossReference, readPreviewCrossReferences, writePreviewCrossReferences } from './lib/cross-references.mjs';
import type { PreviewCrossReference } from './lib/cross-references.mjs';
import { selectVerseRange, toggleVerseSelection } from './lib/verse-selection.mjs';
import { formatCopiedVerses, formatVerseReference } from './lib/verse-copy-format.mjs';
import { loadStandardCrossReferences, STANDARD_XREF_SOURCE, parseStandardReference } from './lib/standard-cross-references.mjs';
import type { StandardCrossReferenceRow } from './lib/standard-cross-references.mjs';
import { buildComparisonPassageImport, filterTheologicalTensionRecords, listTheologicalTensionRecords } from './lib/theological-tensions.mjs';
import { appendTheologicalTensionHistory, buildTheologicalTensionDossier, appendTheologicalDossierVersion, compareTheologicalDossierVersions, exportTheologicalDossierMarkdown, exportTheologicalDossierArchive } from './lib/theological-tensions.mjs';
import { buildWorkspaceArchive, validateWorkspaceArchive, planWorkspaceArchiveImport, applyWorkspaceArchiveImport, WORKSPACE_ARCHIVE_STORES } from './lib/workspace-archive.mjs';
import { persistWorkspaceArchiveWrites } from './lib/workspace-archive-storage.mjs';
import { readWordStudies, writeWordStudies, searchWordStudies, isWordStudyRecord } from './lib/word-studies.mjs';
import type { WordStudyRecord } from './lib/word-studies.mjs';
import { buildWordStudyEvidenceDraft } from './lib/word-study-evidence.mjs';
import { extractLexiconStrongReferences, splitLexiconDefinition } from './lib/lexicon-references.mjs';
import { fetchStrongsOccurrences } from './lib/strongs-occurrences.mjs';
import type { StrongOccurrence } from './lib/strongs-occurrences.mjs';
import { appendStudyNoteVersionSnapshot, countStudyNoteVersionWords, normalizeStudyNoteVersionHistory, restoreStudyNoteVersion } from './lib/study-note-history.mjs';
import { insertStructuredPromptAtSelection } from './lib/structured-study-prompts.mjs';
import { auditStudyRecoveryState, listDeletedStudies, softDeleteStudy, restoreDeletedStudy, permanentlyDeleteStudy } from './lib/study-recovery.mjs';
import type { DeletedStudyEntry } from './lib/study-recovery.mjs';
import { assertWorkspaceOwner, isWorkspaceOwnerBound, WORKSPACE_OWNER_STORAGE_KEY } from './lib/workspace-owner.mjs';
import { activateWorkspaceAccount, getWorkspaceStorage, setActiveWorkspaceUserId } from './lib/workspace-storage.mjs';
import { getWorkspaceStorageCopy } from './lib/workspace-storage-copy.mjs';
import { listPassageObservations } from './lib/study-observations.mjs';
import type { IndexedTheologicalTension, TensionHistoryEventType, TheologicalTensionHistoryEntry, TheologicalDossierVersion } from './lib/theological-tensions.mjs';

type Stage = 'observe' | 'interpret' | 'doctrine' | 'apply';
type EvidenceKind = 'Scripture' | 'Cross-reference' | 'Lexicon / Strong’s' | 'Original-language research' | 'Historical / contextual source';
type EvidenceRelationship = 'supports' | 'challenges' | 'qualifies' | 'context';
type EvidenceQuality = 'unassessed' | 'strong' | 'moderate' | 'limited';
type EvidenceVerification = 'not_checked' | 'source_opened' | 'content_checked' | 'corroborated';
type ClaimSynthesisStatus = 'under_review' | 'provisional' | 'ready_for_doctrine' | 'revisit';
type ClaimSynthesis = { status: ClaimSynthesisStatus; conclusion: string; reasoning: string; updatedAt: string };
type DoctrineReview = { claimLevel: 'explicit' | 'necessary_implication' | 'broader_inference' | ''; supportingPassages: string; tensions: string; formulation: string; unresolved: string; approved: boolean; updatedAt: string };
type TheologicalTension = { id: string; passageA: string; contextA: string; passageB: string; contextB: string; issue: string; analysis: string; uncertainty: string; resolution?: string; resolutionRationale?: string; assessment: 'unclassified' | 'apparent_tension' | 'complementary' | 'unresolved' | 'perceived_contradiction'; status: 'open' | 'under_review' | 'provisionally_addressed' | 'researcher_resolved'; history?: TheologicalTensionHistoryEntry[]; updatedAt: string };
type TensionHistoryDraft = { eventType: TensionHistoryEventType; researcherPosition: string; rationale: string; evidenceConsidered: string };
const THEOLOGICAL_TENSION_STORAGE_KEY = 'ibs-next-generation-preview-theological-tensions-v1';
function readTheologicalTensions(): Record<string, TheologicalTension[]> { try { const parsed = JSON.parse(getWorkspaceStorage().getItem(THEOLOGICAL_TENSION_STORAGE_KEY) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; } }
const THEOLOGICAL_DOSSIER_VERSION_STORAGE_KEY = 'ibs-next-generation-preview-theological-dossier-versions-v1';
function readTheologicalDossierVersions(): TheologicalDossierVersion[] {
  try {
    const parsed = JSON.parse(getWorkspaceStorage().getItem(THEOLOGICAL_DOSSIER_VERSION_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is TheologicalDossierVersion =>
      item && typeof item === 'object' && typeof item.id === 'string' &&
      typeof item.tensionKey === 'string' && typeof item.versionNumber === 'number' &&
      item.dossier && typeof item.dossier === 'object'
    );
  } catch { return []; }
}
const DOCTRINE_REVIEW_STORAGE_KEY = 'ibs-next-generation-preview-doctrine-reviews-v1';
function readDoctrineReviews(): Record<string, DoctrineReview> { try { const parsed = JSON.parse(getWorkspaceStorage().getItem(DOCTRINE_REVIEW_STORAGE_KEY) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; } }
const CLAIM_SYNTHESIS_STORAGE_KEY = 'ibs-next-generation-preview-claim-synthesis-v1';
function readClaimSynthesis(): Record<string, ClaimSynthesis> {
  try { const parsed = JSON.parse(getWorkspaceStorage().getItem(CLAIM_SYNTHESIS_STORAGE_KEY) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
}
function claimSynthesisKey(passage: string, claim: string) { return passage + '::' + claim.trim().toLocaleLowerCase(); }
type EvidenceRecord = { id: string; passageKey: string; stage: Stage; claim: string; relationship?: EvidenceRelationship; sourceQuality?: EvidenceQuality; sourceQualityRationale?: string; verificationStatus?: EvidenceVerification; verificationRationale?: string; assessmentRationale?: string; kind: EvidenceKind; reference: string; detail: string; source: string; sourceUrl?: string; sourceId?: string; createdAt: string };
const EVIDENCE_STORAGE_KEY = 'ibs-next-generation-preview-evidence-v1';
function readPreviewEvidence(): EvidenceRecord[] {
  try {
    const parsed = JSON.parse(getWorkspaceStorage().getItem(EVIDENCE_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is EvidenceRecord => item && typeof item.id === 'string' && typeof item.passageKey === 'string' && ['observe','interpret','doctrine','apply'].includes(item.stage) && typeof item.claim === 'string' && typeof item.reference === 'string' && typeof item.detail === 'string');
  } catch { return []; }
}

const stages: { id: Stage; number: string; label: string; question: string; hint: string }[] = [
  { id: 'observe', number: '01', label: 'Observe', question: 'What does the passage say?', hint: 'Notice what is present before deciding what it means.' },
  { id: 'interpret', number: '02', label: 'Interpret', question: 'What does the passage mean?', hint: 'Use context, structure, words and the author’s flow of thought.' },
  { id: 'doctrine', number: '03', label: 'Doctrine', question: 'What does this teach about God and truth?', hint: 'Form theological conclusions from the meaning established in the text.' },
  { id: 'apply', number: '04', label: 'Discipleship', question: 'How should I respond?', hint: 'Move from the meaning of the passage to faithful, specific obedience.' }
];

const stageMethod: Record<Stage, { title: string; steps: string[]; review: string[] }> = {
  observe: {
    title: 'Read closely before explaining',
    steps: [
      'Read the whole passage in its paragraph and chapter context. Notice where the passage begins and ends, who is speaking, and who is being addressed.',
      'Identify the details the author includes: people, groups, actions, places, time references, events, commands, promises and questions. Ask who, what, when, where and how.',
      'Notice significant words and connections: repeated words or ideas, contrasts, comparisons, questions, and connecting words such as for, therefore, but, if and so that. Record them before explaining their meaning.',
      'Trace the structure: changes in speaker or subject, sequence of events, paragraph divisions, repeated patterns, and how statements or actions are placed in relation to one another.',
      'Write each observation in your own words and attach a verse reference. Describe what is present in the text; leave explanations of meaning and theological conclusions for Interpretation and Doctrine.'
    ],
    review: [
      'Can I point to the verse or phrase that supports each observation?',
      'Have I noticed the people, actions, words, connections and structure in the passage?',
      'Have I recorded what the text says without explaining its meaning or moving into application?'
    ]
  },
  interpret: {
    title: 'Follow the author’s line of thought',
    steps: [
      'Begin with your observations. Read the passage together with the verses before and after it, and consider its place in the whole book. Identify the author, original audience, occasion and literary setting where these are known.',
      'Trace the author’s argument or account. Find the main statement or movement, then notice how each sentence, paragraph, event or supporting reason develops it.',
      'Examine important words and grammar in their sentences. Ask what a word means here, who is acting, what is being said about whom, and how the clauses fit together. Use word-study tools as aids, not substitutes for context.',
      'Follow the connections and background. Explain what linking words connect and what relationship they express; consult relevant historical information and cross-references, reading every supporting passage in its own context.',
      'State the meaning in your own words. Explain the author’s main point and how the details support it. Refer to the verses and evidence that lead you to this interpretation, and acknowledge genuine uncertainty where it remains.'
    ],
    review: [
      'Have I explained how the clauses, paragraphs and parts of the passage relate to one another?',
      'Does my interpretation fit the immediate context, the book and the original audience?',
      'Can I point to the words and verses that support each major conclusion?',
      'Have I kept interpretation distinct from doctrinal conclusions and personal application?'
    ]
  },
  doctrine: {
    title: 'Draw theological conclusions from established meaning',
    steps: [
      'Start with the interpretation you have established. Summarise what the author meant before asking what theological truth follows; do not build doctrine on an isolated word or verse.',
      'Ask what the passage teaches about God and his works, and about humanity, creation, sin, salvation, the people of God or faithful living where the passage addresses these subjects.',
      'Separate levels of certainty. Identify what the passage states directly, what necessarily follows from that teaching, and what is a broader theological inference. Do not present an inference as an explicit statement.',
      'Compare your conclusion with relevant Scripture. Read each supporting passage in its own context and consider how the passages fit together. A cross-reference should clarify the teaching, not be used to cancel or bypass the passage you are studying.',
      'Write a concise doctrinal statement in your own words. Include the supporting verse references, explain the basis for the conclusion, and note any limits or qualifications the text requires.'
    ],
    review: [
      'Does this doctrinal conclusion follow from the meaning established in Interpretation?',
      'Have I distinguished direct teaching, necessary implication and broader inference?',
      'Have I read supporting passages in their own contexts and represented them fairly?',
      'Have I avoided claiming more than the biblical evidence establishes?'
    ]
  },
  apply: {
    title: 'Respond faithfully to the meaning of the passage',
    steps: [
      'Begin with the meaning and doctrinal truth established in the earlier stages. Summarise the biblical truth that should shape your response before deciding what to do.',
      'Consider what the passage reveals about God, his purposes and the response of faith or obedience it calls for. Look for the principle that follows from the text rather than a lesson you wish were there.',
      'Consider the original audience and your own situation. Identify the enduring truth, and take care not to apply a cultural detail or a description as though it were automatically a direct command to every reader.',
      'Choose a specific response. Ask whether you need to believe a truth, change an attitude, obey a command, seek forgiveness, repair a relationship, serve someone or continue a faithful practice. Make the response proportionate to what the passage teaches.',
      'Write a practical next step: what you will do, when you will do it and, where helpful, with whom you will follow through. Bring the response to God in prayer and consider how it should shape life with other believers.'
    ],
    review: [
      'Does this response arise from the passage’s meaning and doctrinal truth rather than personal preference?',
      'Is it specific, realistic and proportionate to what the text teaches?',
      'Have I considered the original audience and the difference between their situation and mine?',
      'Have I avoided turning a description into a command without textual warrant?'
    ]
  }
};

const stageGuide: Record<Stage, {
  eyebrow: string;
  heading: string;
  intro: string;
  boundaryTitle: string;
  boundaryText: string;
  noteHelp: string;
  notePlaceholder: (passage: string) => string;
}> = {
  observe: {
    eyebrow: 'HOW TO OBSERVE',
    heading: 'Work through the passage in five steps',
    intro: 'Observation is careful reading. Your task is to notice and record what the author has included before deciding what it means.',
    boundaryTitle: 'Keep Observation separate from Interpretation.',
    boundaryText: 'Observation asks, “What does the text say?” Interpretation asks, “What does the text mean?” Record the textual details now; explain their meaning in the next stage.',
    noteHelp: 'Write in your own words. Give a verse reference for each finding and describe only what you can establish from the passage.',
    notePlaceholder: passage => 'Record what you observe in ' + passage + '. Include verse references and describe what the text says; leave explanations of meaning for Interpretation…'
  },
  interpret: {
    eyebrow: 'HOW TO INTERPRET',
    heading: 'Work out what the passage means in five steps',
    intro: 'Interpretation seeks the meaning the original author communicated to the original audience. Build that meaning from the text in its literary, historical and biblical context.',
    boundaryTitle: 'Keep Interpretation grounded in the text.',
    boundaryText: 'Ask, “What did the author mean in this context?” Use your observations, grammar and context to explain the passage. Do not turn the interpretation into a doctrinal summary or a personal response yet.',
    noteHelp: 'Explain the author’s meaning in your own words. Support each major conclusion with verse references and relevant contextual evidence.',
    notePlaceholder: passage => 'Explain what ' + passage + ' means in its context. Include the author’s main point, how the passage develops it, and the textual reasons for your interpretation…'
  },
  doctrine: {
    eyebrow: 'HOW TO FORM DOCTRINE',
    heading: 'Move from the passage’s meaning to biblical truth in five steps',
    intro: 'Doctrine identifies what the passage teaches about God and truth, based on the meaning established through Interpretation.',
    boundaryTitle: 'Distinguish what the text states from what you infer.',
    boundaryText: 'State explicit teaching clearly, identify necessary implications, and label broader inferences. Do not claim that the passage teaches more than its context establishes. Discipleship asks how you will respond; that comes next.',
    noteHelp: 'State the theological truth established by the passage. Include verse references and distinguish explicit teaching from necessary implication or broader inference.',
    notePlaceholder: passage => 'Record the doctrinal truth established by ' + passage + '. Include verse references, and distinguish what the passage states explicitly from what you infer…'
  },
  apply: {
    eyebrow: 'HOW TO RESPOND IN DISCIPLESHIP',
    heading: 'Move from biblical truth to faithful response in five steps',
    intro: 'Discipleship considers how a believer should respond to the meaning and truth established in the passage. Application should flow from the text, not personal preference.',
    boundaryTitle: 'Make the response specific, but keep it tied to the passage.',
    boundaryText: 'Ask, “In light of what this passage teaches, how should I think, believe or live?” Identify a faithful response that follows the established meaning. Do not turn a descriptive detail into a command without textual warrant.',
    noteHelp: 'Describe a specific response to the passage. Explain the biblical truth behind it and identify what you will believe, change, do, pray or put into practice.',
    notePlaceholder: passage => 'Record a specific discipleship response to ' + passage + '. Explain the biblical truth behind it and identify what you will believe, change, do or pray…'
  }
};

const stagePromptTemplates: Record<Stage, { label: string; text: string }[]> = {
  observe: [
    { label: 'Repeated words', text: 'Repeated words and phrases:\nGuiding question: Which words or phrases recur, where do they recur, and what pattern or emphasis can you observe?\n\n' },
    { label: 'Commands', text: 'Commands and instructions:\nGuiding question: Who gives each command, to whom is it directed, and what response or result does the passage record?\n\n' },
    { label: 'Contrasts', text: 'Contrasts and comparisons:\nGuiding question: Which people, actions, ideas or outcomes are contrasted or compared, and what differences does the text state?\n\n' },
    { label: 'Connections', text: 'Connecting words (therefore, for, but, so that):\nGuiding question: Which connecting words occur, what statements do they link, and what relationship does the wording signal?\n\n' },
    { label: 'People and actions', text: 'People, actions and responses:\nGuiding question: Who is present, what does each person say or do, and how do others respond?\n\n' },
    { label: 'Structure', text: 'Paragraph structure and flow:\nGuiding question: Where do the main sections begin and end, and what sequence, repeated pattern or turning point is visible?\n\n' }
  ],
  interpret: [
    { label: 'Context', text: 'Immediate and wider context:\nGuiding question: What do the surrounding verses and the book’s setting reveal about the speaker, audience, occasion and purpose?\n\n' },
    { label: 'Key words', text: 'Key words and phrases:\nGuiding question: What do the important words mean in this context, and how does their use in the passage help establish that meaning?\n\n' },
    { label: 'Grammar', text: 'Grammar and sentence relationships:\nGuiding question: How do the grammatical forms, clauses and sentence relationships shape the author’s meaning?\n\n' },
    { label: 'Author’s purpose', text: 'Author’s purpose and line of thought:\nGuiding question: What main point is the author communicating, and how does each part of the passage develop or support it?\n\n' },
    { label: 'Cross-references', text: 'Relevant cross-references:\nGuiding question: Which other passages address this subject, and how do they clarify or qualify the meaning when read in their own contexts?\n\n' },
    { label: 'Meaning', text: 'Meaning supported by the text:\nGuiding question: What interpretation best accounts for the whole passage in context, and what details in the text support your conclusion?\n\n' }
  ],
  doctrine: [
    { label: 'Truth about God', text: 'What this passage reveals about God:\nGuiding question: What does the passage explicitly reveal about God’s character, actions or purposes?\n\n' },
    { label: 'Truth about people', text: 'What this passage teaches about humanity:\nGuiding question: What does the passage teach about human nature, condition, responsibility or response?\n\n' },
    { label: 'Biblical principles', text: 'Biblical principles established by the passage:\nGuiding question: What enduring theological truth follows from the meaning of this passage, and what are its textual grounds?\n\n' },
    { label: 'Supporting texts', text: 'Supporting Scripture passages:\nGuiding question: Which passages teach or illuminate the same truth, and how does each one support or qualify the conclusion in its context?\n\n' },
    { label: 'Conclusion', text: 'Doctrinal conclusion grounded in the text:\nGuiding question: How would you state the doctrinal conclusion clearly, and which parts are explicit teaching rather than inference?\n\n' }
  ],
  apply: [
    { label: 'Personal response', text: 'Personal response:\nGuiding question: In light of the passage’s meaning, what belief, attitude or decision should change in your life?\n\n' },
    { label: 'Obedience', text: 'A specific step of obedience:\nGuiding question: What concrete action can you take in faithful response to this passage, and when will you take it?\n\n' },
    { label: 'Character', text: 'Attitudes or character to cultivate or change:\nGuiding question: What attitude or character quality should you cultivate, correct or surrender in response to this truth?\n\n' },
    { label: 'Relationships', text: 'Implications for relationships and community:\nGuiding question: How should the truth of this passage shape the way you treat, serve or relate to other people?\n\n' },
    { label: 'Prayer', text: 'Prayer in response to this passage:\nGuiding question: What response of confession, thanksgiving, trust or request should you bring to God because of this passage?\n\n' }
  ]
};

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    home: 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6',
    back: 'M19 12H5m7 7-7-7 7-7',
    book: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM4 4.5v17M8 6h8M8 10h8',
    search: 'm20 20-4.5-4.5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
    library: 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h5',
    spark: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
    chevron: 'm9 18 6-6-6-6',
    panel: 'M3 4h18v16H3zM14 4v16',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.8.2l-.1.1h-3.4l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2.1-2.9-1.7.1-.2a1.7 1.7 0 0 0-.2-1.8l-.1-.1v-3.4l.2-.1a1.7 1.7 0 0 0 1-1.5l-.1-.2 1.7-2.9.2.1a1.7 1.7 0 0 0 1.8-.2l.1-.1h3.4l.1.2a1.7 1.7 0 0 0 1.5 1l.2-.1 2.9 1.7-.1.2a1.7 1.7 0 0 0 .2 1.8l.1.1v3.4z'
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] || paths.book} /></svg>;
}

function getSelectedTextOffsets(root: HTMLElement, selection: Selection | null): { start: number; end: number } | null {
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest('sup, .verse-markup-tags')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let cursor = 0;
  let start: number | null = null;
  let end: number | null = null;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const length = node.textContent?.length || 0;
    if (node === range.startContainer) start = cursor + Math.min(range.startOffset, length);
    if (node === range.endContainer) end = cursor + Math.min(range.endOffset, length);
    cursor += length;
  }
  if (start === null || end === null || start === end) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

function scriptureMarkupLabel(tag: string): string {
  const type = SCRIPTURE_MARKUP_TYPES.find(item => item.id === tag);
  if (!type) return tag;
  return type.group === 'relationship' ? type.label + ' · connector' : type.label;
}

function renderMarkedText(text: string, offset: number, ranges: WordMarkupRange[], onRemove?: (start: number, end: number) => void): React.ReactNode[] {
  const boundaries = new Set<number>([0, text.length]);
  ranges.forEach(range => {
    const start = Math.max(0, Math.min(text.length, range.start - offset));
    const end = Math.max(0, Math.min(text.length, range.end - offset));
    if (end > start) { boundaries.add(start); boundaries.add(end); }
  });
  const points = [...boundaries].sort((a, b) => a - b);
  return points.slice(0, -1).map((start, index) => {
    const end = points[index + 1];
    const value = text.slice(start, end);
    const tags = ranges.filter(range => range.start <= offset + start && range.end >= offset + end).flatMap(range => range.tags);
    if (!tags.length) return <Fragment key={offset + start}>{value}</Fragment>;
    return <mark key={offset + start} className={'word-markup ' + [...new Set(tags)].map(tag => 'word-markup-' + tag).join(' ')} title={'Marked: ' + [...new Set(tags)].join(', ') + ' · Click to remove highlight'} onClick={event => { event.preventDefault(); event.stopPropagation(); onRemove?.(offset + start, offset + end); }}>{value}</mark>;
  });
}

function renderVerseWithAnnotations(
  text: string,
  annotations: WordAnnotation[],
  enabled: boolean,
  wordMarks: WordMarkupRange[] = [],
  onRemoveWordMark?: (start: number, end: number) => void,
  onWordClick?: (id: string, word: string, annotation: WordAnnotation) => void
) {
  if (!enabled || !Array.isArray(annotations) || annotations.length === 0) return renderMarkedText(text, 0, wordMarks, onRemoveWordMark);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  const valid = annotations
    .filter(item => Array.isArray(item.strongs) && item.strongs.length > 0 &&
      Number.isInteger(item.start) && Number.isInteger(item.end) &&
      item.start >= 0 && item.end > item.start && item.end <= text.length)
    .slice()
    .sort((a, b) => a.start - b.start || a.end - b.end);

  for (const item of valid) {
    if (item.start < cursor) continue;
    const id = item.strongs.find(Boolean);
    if (!id) continue;
    if (item.start > cursor) parts.push(...renderMarkedText(text.slice(cursor, item.start), cursor, wordMarks, onRemoveWordMark));
    const word = text.slice(item.start, item.end);
    const detail = [item.originalText, item.transliteration, item.parsingFull || item.parsing].filter(Boolean).join(' · ');
    const researchAction = item.parsingFull || item.parsing
      ? 'Open Strong’s word study and grammar explanation'
      : 'Open Strong’s word study';
    parts.push(
      <button className="strongs-token" type="button" key={item.start + '-' + item.end}
        data-strongs-id={id} data-word={word} data-start={item.start} data-end={item.end}
        data-original-text={item.originalText} data-transliteration={item.transliteration}
        data-parsing={item.parsing} data-parsing-full={item.parsingFull}
        data-language={item.language} data-gloss={item.gloss}
        onClickCapture={event => { event.preventDefault(); event.stopPropagation(); onWordClick?.(id, word, item); }}
        title={(detail ? detail + ' · ' : '') + researchAction} aria-label={researchAction + ' for ' + word + ', ' + id}>
        {renderMarkedText(word, item.start, wordMarks, onRemoveWordMark)}<sup>{id}</sup>
      </button>
    );
    cursor = item.end;
  }
  if (cursor < text.length) parts.push(...renderMarkedText(text.slice(cursor), cursor, wordMarks, onRemoveWordMark));
  return <>{parts}</>;
}


const WORKSPACE_INTRODUCTION_STEPS = [
  {
    label: 'WELCOME',
    title: 'Welcome to your IBS workspace',
    intro: 'The Inductive Bible Study workspace helps you study Scripture carefully and systematically. It brings the Bible text, your study notes and research tools together while keeping the passage itself at the centre.',
    items: [
      { heading: 'Begin with Scripture', text: 'Read the passage in its context before drawing conclusions. Record what the text says, examine what it means, identify its theological teaching, and consider a faithful response.' },
      { heading: 'Work at your own pace', text: 'You can move between the Bible Reader, your active study and research tools. Return to a passage whenever you need to check an observation or interpretation.' },
      { heading: 'Use the guide as a companion', text: 'The workspace provides prompts and study guidance. These tools support your own careful reading; they do not replace the biblical text or your responsibility to evaluate conclusions.' }
    ],
    tip: 'A helpful starting point is to choose a short passage and work through all four study stages.'
  },
  {
    label: 'NAVIGATION',
    title: 'Find your way around',
    intro: 'The left-hand navigation gives access to the main workspace areas. The top toolbar provides quick access to common actions and account status.',
    items: [
      { heading: 'Overview', text: 'Return to the workspace starting point and see your study activity.' },
      { heading: 'Study Library and Active Study', text: 'The Library is where you organise and reopen studies. Active Study is where you work through the current passage and its study stages.' },
      { heading: 'Search and Bible Reader', text: 'Search helps you find Scripture and saved study material. Bible Reader is where you read a passage, select verses and use verse-level tools.' },
      { heading: 'Research and Support', text: 'The Research area contains word studies, cross-references, theological research and dossiers. Backup & restore, AI Study Guide, feedback and account tools are also available from the navigation.' }
    ],
    tip: 'The Help / Introduction control in the toolbar and the Workspace Introduction item in the side navigation reopen this guide whenever you need it.'
  },
  {
    label: 'STUDY METHOD',
    title: 'Follow the four stages of inductive study',
    intro: 'An inductive study moves from the details of the passage to its meaning, theological teaching and practical response. Keep the stages connected, but do not confuse their purposes.',
    items: [
      { heading: '01 · Observation — What does the text say?', text: 'Read closely. Notice people, actions, repeated words, contrasts, connecting words, structure and the details the author includes. Record what is present in the passage.' },
      { heading: '02 · Interpretation — What does the text mean?', text: 'Use your observations, context, the author’s flow of thought, literary setting and reliable background information to establish the meaning intended in the passage.' },
      { heading: '03 · Doctrine — What truth does the passage teach?', text: 'Form theological conclusions from the meaning established in the text. Compare relevant passages carefully and distinguish what the passage states from wider theological deductions.' },
      { heading: '04 · Discipleship — How should I respond?', text: 'Consider how the truth should shape belief, character, relationships, worship and obedience. Make responses specific and grounded in the passage.' }
    ],
    tip: 'Use the guidance and review questions within each stage. They help you keep observation, interpretation, doctrine and application in their proper place.'
  },
  {
    label: 'BIBLE READER',
    title: 'Read, select and work with Bible verses',
    intro: 'The Bible Reader is the starting point for close examination of a passage. Choose a book, chapter and available translation, then select a verse to reveal the actions available for it.',
    items: [
      { heading: 'Select and use verses', text: 'Select a verse to copy it, add it to a study, create a passage link or open its cross-references. A reference can take you to the related passage in the Reader.' },
      { heading: 'Mark the text', text: 'Use the verse and word-markup tools to mark significant words, phrases and textual observations. These markings help you see patterns when you return to the passage.' },
      { heading: 'Explore words', text: 'Word-study and Strong’s tools can help investigate original-language terms and available lexical information. Check the contextual word and the source information; a gloss alone does not establish the meaning of a passage.' },
      { heading: 'Keep the passage in view', text: 'Use verse notes and the study actions to carry relevant textual evidence into your work. Cross-references are links for further examination, not conclusions in themselves.' }
    ],
    tip: 'Read the surrounding paragraph and chapter context before relying on an individual verse or word study.'
  },
  {
    label: 'STUDY LIBRARY',
    title: 'Organise and continue your studies',
    intro: 'Your Study Library helps you keep studies organised so that you can return to your work rather than starting again each time.',
    items: [
      { heading: 'Create and open studies', text: 'Create a study for the passage you are examining, open an existing study and continue working in its stages. The Active Study area provides the working space for the selected study.' },
      { heading: 'Keep your work together', text: 'Use passage references, stage notes, observations and linked research to keep the reasoning and supporting evidence together.' },
      { heading: 'Recently Deleted', text: 'Deleted studies can be recovered from the Recently Deleted area where recovery is available. Check the study details before permanently deleting anything.' },
      { heading: 'Workspace integrity', text: 'The Library includes an integrity check to identify damaged or incomplete study records. It is a read-only check and does not repair or change records by itself.' }
    ],
    tip: 'Check the cloud-sync status in the top toolbar and make sure your workspace is connected before relying on cloud-saved work.'
  },
  {
    label: 'RESEARCH',
    title: 'Use research tools to examine the evidence',
    intro: 'Research tools help you investigate words, compare passages and organise evidence. Use them to test and support conclusions reached through the biblical text.',
    items: [
      { heading: 'Search and Word Studies', text: 'Search Scripture and saved study material. Word Studies lets you collect and revisit research on significant biblical words.' },
      { heading: 'Cross-references', text: 'Examine standard Scripture links and your own passage links. Read each related passage in its context and assess how it relates to the passage under study.' },
      { heading: 'Evidence and Theological Tensions', text: 'Record sources and evidence, assess how they relate to a claim, and examine apparent tensions between passages or theological conclusions. Distinguish supporting evidence from challenges and unresolved questions.' },
      { heading: 'Research Dossiers', text: 'Bring related theological research together in a dossier. Saved versions and history help preserve the development of your analysis.' }
    ],
    tip: 'Record the source and explain how it supports, challenges or qualifies a conclusion. Do not treat a research tool or reference list as proof by itself.'
  },
  {
    label: 'AI STUDY GUIDE',
    title: 'Use AI as an assistant, not an authority',
    intro: 'The AI Study Guide can help you ask questions about the passage and organise your thinking. It is most useful when you give it a clear question and then evaluate the response against Scripture.',
    items: [
      { heading: 'Ask focused questions', text: 'Ask about the passage’s structure, words, connections, context or interpretive questions. Keep the question tied to the text you are studying.' },
      { heading: 'Continue a study conversation', text: 'Use the conversation to clarify questions and explore the evidence. Return to the passage and verify quotations, references and claims.' },
      { heading: 'Evaluate every response', text: 'AI output may be incomplete or mistaken. Check the biblical text and reliable sources yourself. Do not accept an interpretation merely because the AI presents it confidently.' }
    ],
    tip: 'The final interpretation must be supported by the passage and its context, not by the AI response.'
  },
  {
    label: 'SAVING & SUPPORT',
    title: 'Save, protect and get help with your work',
    intro: 'The workspace provides cloud-sync status, account controls and backup tools. These help you keep access to your studies and understand where your work is stored.',
    items: [
      { heading: 'Cloud sync and account', text: 'Use the Cloud Sync panel to connect the workspace to its configured storage. Watch the status in the top toolbar and open Account & Registration for account-related actions.' },
      { heading: 'Export and restore', text: 'Export a workspace archive as an independent backup. The Backup & Restore area lets you inspect a supported archive before you explicitly restore it.' },
      { heading: 'Feedback', text: 'Use Test-user Feedback to report a problem or suggest an improvement while testing the workspace.' },
      { heading: 'Administrator applications', text: 'Some applications and administrative controls are available only to authorised administrators. If an option is not shown in your account, it may not be enabled for your role.' }
    ],
    tip: 'Before restoring an archive or permanently deleting research, review what will be affected. A backup is an additional safeguard, not a substitute for checking sync status.'
  },
  {
    label: 'FIRST STUDY',
    title: 'A practical way to begin',
    intro: 'A short, focused passage is a good way to become familiar with the workspace. You do not need to use every research tool in your first session.',
    items: [
      { heading: '1 · Choose a passage', text: 'Open the Bible Reader, choose a book and chapter, and read the passage in its wider context.' },
      { heading: '2 · Create or open a study', text: 'Open the Study Library and create a study for the passage, or continue an existing study.' },
      { heading: '3 · Complete the four stages', text: 'Work through Observation, Interpretation, Doctrine and Discipleship. Use the stage guidance and record your findings with verse references.' },
      { heading: '4 · Add evidence as needed', text: 'Use Bible Reader selections, word studies and cross-references when they help answer a specific question. Save useful research with the study.' }
    ],
    tip: 'You can close this guide now and reopen it at any time from Help / Introduction in the top toolbar or Workspace Introduction in the side navigation.'
  }
] as const;

function WorkspaceApp() {
  // Read the latest persisted reading when this workspace mounts. The module may
  // remain loaded while the access gate temporarily remounts the workspace.
  const [initialPassage] = useState(() => readSavedPassage() || {
    book: 'Genesis',
    chapter: 1,
    translation: 'BSB' as BibleTranslation
  });
  const [stage, setStage] = useState<Stage>('observe');
  const [storageProvider, setStorageProvider] = useState<'supabase' | 'azure_sql' | ''>('');
  const [draftsByPassage, setDraftsByPassageState] = useState<PreviewDrafts>(() => readPreviewDrafts());
  const setDraftsByPassage = (update: PreviewDrafts | ((previous: PreviewDrafts) => PreviewDrafts)) => {
    setDraftsByPassageState(previous => {
      const next = typeof update === 'function' ? update(previous) : update;
      if (next === previous) return previous;
      const stamped: PreviewDrafts = { ...next };
      Object.entries(next).forEach(([key, draft]) => {
        if (JSON.stringify(previous[key] ?? null) !== JSON.stringify(draft ?? null)) {
          stamped[key] = { ...draft, updatedAt: new Date().toISOString() };
        }
      });
      return stamped;
    });
  };
  const [deletedStudies, setDeletedStudies] = useState<DeletedStudyEntry[]>(() => { try { return typeof window === 'undefined' ? [] : listDeletedStudies(getWorkspaceStorage()); } catch { return []; } });
  const [cloudSyncStatus, setCloudSyncStatus] = useState('Checking cloud storage…');
  const [kerygmaAdminAccess, setKerygmaAdminAccess] = useState(false);
  const [cloudWorkspaceBound, setCloudWorkspaceBound] = useState(() => {
    try { return typeof window !== 'undefined' && isWorkspaceOwnerBound(getWorkspaceStorage()); } catch { return false; }
  });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { cache: 'no-store' })
      .then(response => response.json())
      .then(config => {
        if (!cancelled && (config.storageProvider === 'supabase' || config.storageProvider === 'azure_sql')) {
          setStorageProvider(config.storageProvider);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    let cancelled = false;
    let requestVersion = 0;
    let unsubscribe: (() => void) | null = null;

    const checkKerygmaAdminAccess = async (accessToken: string | null) => {
      const version = ++requestVersion;
      if (!accessToken) {
        if (!cancelled) setKerygmaAdminAccess(false);
        return;
      }
      try {
        const response = await fetch('/api/admin/status', {
          cache: 'no-store',
          headers: { Authorization: 'Bearer ' + accessToken }
        });
        const status = await response.json().catch(() => ({}));
        if (cancelled || version !== requestVersion) return;
        setKerygmaAdminAccess(
          response.ok && status.isAdmin === true && status.passwordAuthenticated === true
        );
      } catch {
        if (!cancelled && version === requestVersion) setKerygmaAdminAccess(false);
      }
    };

    const initialiseKerygmaAccess = async () => {
      try {
        const response = await fetch('/api/config', { cache: 'no-store' });
        const config = await response.json().catch(() => ({}));
        if (!response.ok || !config.supabaseUrl || !config.supabaseAnonKey) {
          throw new Error('Account configuration unavailable');
        }
        if (cancelled) return;
        const client = getIbsSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
        const listener = client.auth.onAuthStateChange((_event, session) => {
          void checkKerygmaAdminAccess(session?.access_token || null);
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();
        const session = await client.auth.getSession();
        if (session.error) throw session.error;
        await checkKerygmaAdminAccess(session.data.session?.access_token || null);
      } catch {
        if (!cancelled) setKerygmaAdminAccess(false);
      }
    };

    void initialiseKerygmaAccess();
    return () => {
      cancelled = true;
      requestVersion += 1;
      unsubscribe?.();
    };
  }, []);

  const [libraryNotice, setLibraryNotice] = useState(() => { try { if (typeof window !== 'undefined') listDeletedStudies(getWorkspaceStorage()); return ''; } catch (error) { return error instanceof Error ? error.message : 'Recently Deleted could not be read.'; } });
  const [librarySection, setLibrarySection] = useState<'active' | 'deleted'>('active');
  const [libraryAudit, setLibraryAudit] = useState<ReturnType<typeof auditStudyRecoveryState> | null>(null);
  const [previewMarkup, setPreviewMarkup] = useState(() => readPreviewMarkup());
  const [previewWordMarkup, setPreviewWordMarkup] = useState(() => readPreviewWordMarkup());
  const [showMarkupReview, setShowMarkupReview] = useState(false);
  const [showObservationIndex, setShowObservationIndex] = useState(false);
  const [showRelationshipPanel, setShowRelationshipPanel] = useState(() =>
    typeof window === 'undefined' || window.matchMedia('(min-width: 901px)').matches
  );
  const [observationIndexChapters, setObservationIndexChapters] = useState<Record<string, BibleChapter>>({});
  const [observationIndexStatus, setObservationIndexStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [observationIndexSearch, setObservationIndexSearch] = useState('');
  const [observationIndexCategory, setObservationIndexCategory] = useState('all');
  const [observationIndexKind, setObservationIndexKind] = useState<'all' | 'Phrase' | 'Verse'>('all');
  const [observationIndexNotice, setObservationIndexNotice] = useState('');
  const [markupSearch, setMarkupSearch] = useState('');
  const [markupColors, setMarkupColors] = useState<Record<string, string>>(() => {
    const defaults: Record<string, string> = {
      'key-word':'#f5e7b9', 'repeated-idea':'#dcece0', contrast:'#f3dfd7', command:'#e6e1f1', promise:'#f6edc9', question:'#dce9f2',
      'relationship-cause-reason':'#f0d5c5', 'relationship-comparison':'#d7e7f4', 'relationship-conditional':'#e4dcf2',
      'relationship-continuation':'#d8eee5', 'relationship-contrast':'#f2d8d4', 'relationship-emphasis':'#f6e7ac',
      'relationship-explanation':'#e5e8d8', 'relationship-location-position':'#d6e9ec',
      'relationship-purpose-result':'#e1e5c6', 'relationship-time':'#e8dfd1'
    };
    try { return { ...defaults, ...JSON.parse(getWorkspaceStorage().getItem('ibs-preview-markup-colors-v1') || '{}') }; } catch { return defaults; }
  });
  const [selectedTextMarkup, setSelectedTextMarkup] = useState<{ verse: number; start: number; end: number; text: string } | null>(null);
  const [draftSaveStatus, setDraftSaveStatus] = useState<'saving' | 'saved' | 'unavailable'>('saving');
  const [notesFontSize, setNotesFontSize] = useState(17);
  const [showNoteHistory, setShowNoteHistory] = useState(false);
  const [noteHistoryNotice, setNoteHistoryNotice] = useState('');
  const [book, setBook] = useState(initialPassage.book);
  const [showBookOverview, setShowBookOverview] = useState(false);
  const [chapter, setChapter] = useState(initialPassage.chapter);
  const [translation, setTranslation] = useState<BibleTranslation>(initialPassage.translation);
  const [bible, setBible] = useState<BibleChapter | null>(null);
  const [loadingBible, setLoadingBible] = useState(true);
  const [bibleError, setBibleError] = useState('');
  const [readerReload, setReaderReload] = useState(0);
  const [selectedVerseNumbers, setSelectedVerseNumbers] = useState<number[]>([]);
  const verseSelectionAnchorRef = useRef<number | null>(null);
  const [readerNotice, setReaderNotice] = useState('');
  const [showStrongs, setShowStrongs] = useState(false);
  const [lexicon, setLexicon] = useState<StrongLexiconEntry | null>(null);
  const [lexiconWord, setLexiconWord] = useState('');
  const [lexiconHistory, setLexiconHistory] = useState<Array<{ entry: StrongLexiconEntry; wordLabel: string; morphology: WordAnnotation | null }>>([]);
  const [lexiconPassage, setLexiconPassage] = useState<{ book: string; chapter: number; verse: number; translation: BibleTranslation } | null>(null);
  const [wordStudies, setWordStudies] = useState<WordStudyRecord[]>(() => typeof window === 'undefined' ? [] : readWordStudies());
  const [wordStudyQuery, setWordStudyQuery] = useState('');
  const [wordStudyNotice, setWordStudyNotice] = useState('');
  const pendingWordStudyNavigationRef = useRef<WordStudyRecord['reference'] | null>(null);
  const [selectedMorphology, setSelectedMorphology] = useState<WordAnnotation | null>(null);
  const [lexiconLoading, setLexiconLoading] = useState(false);
  const [lexiconExpanded, setLexiconExpanded] = useState(false);
  const [lexiconError, setLexiconError] = useState('');
  const [lexiconOccurrences, setLexiconOccurrences] = useState<StrongOccurrence[]>([]);
  const [lexiconOccurrencesStatus, setLexiconOccurrencesStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [lexiconOccurrencesError, setLexiconOccurrencesError] = useState('');
  const [lexiconOccurrencesVisibleCount, setLexiconOccurrencesVisibleCount] = useState(30);
  const lexiconRequestRef = useRef(0);
  const lexiconOccurrencesRequestRef = useRef(0);
  const pendingLexiconOccurrenceNavigationRef = useRef<{
    book: string; chapter: number; verse: number; entry: StrongLexiconEntry;
  } | null>(null);
  const [showGuidance, setShowGuidance] = useState(true);
  const [dailyVerseOpen, setDailyVerseOpen] = useState(false);
  const [dailyVerseDate, setDailyVerseDate] = useState('');
  const [dailyVerseReference, setDailyVerseReference] = useState<{ book: string; chapter: number; verse: number } | null>(null);
  const [dailyVerseText, setDailyVerseText] = useState('');
  const [dailyVerseLoading, setDailyVerseLoading] = useState(false);
  const [dailyVerseError, setDailyVerseError] = useState('');
  const [showWorkspaceIntroduction, setShowWorkspaceIntroduction] = useState(() => {
    try {
      return typeof window !== 'undefined' &&
        getWorkspaceStorage().getItem('ibs-workspace-introduction-completed-v1') !== 'completed';
    } catch {
      return false;
    }
  });
  const [workspaceIntroductionStep, setWorkspaceIntroductionStep] = useState(0);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const studyNoteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const studyNoteSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const [showEvidence, setShowEvidence] = useState(false);
  const [evidenceRecords, setEvidenceRecords] = useState<EvidenceRecord[]>(() => typeof window === 'undefined' ? [] : readPreviewEvidence());
  const [claimSyntheses, setClaimSyntheses] = useState<Record<string, ClaimSynthesis>>(() => typeof window === 'undefined' ? {} : readClaimSynthesis());
  const [doctrineReviews, setDoctrineReviews] = useState<Record<string, DoctrineReview>>(() => typeof window === 'undefined' ? {} : readDoctrineReviews());
  const [theologicalTensions, setTheologicalTensions] = useState<Record<string, TheologicalTension[]>>(() => typeof window === 'undefined' ? {} : readTheologicalTensions());
  const [tensionImportSelections, setTensionImportSelections] = useState<Record<string, { a: string; b: string }>>({});
  const [tensionHistoryDrafts, setTensionHistoryDrafts] = useState<Record<string, TensionHistoryDraft>>({});
  const [tensionHistoryErrors, setTensionHistoryErrors] = useState<Record<string, string>>({});
  const [selectedTensionDossierKey, setSelectedTensionDossierKey] = useState('');
  const [dossierGeneratedAt, setDossierGeneratedAt] = useState('');
  const [savedDossierVersions, setSavedDossierVersions] = useState<TheologicalDossierVersion[]>(() => typeof window === 'undefined' ? [] : readTheologicalDossierVersions());
  const [selectedSavedDossierId, setSelectedSavedDossierId] = useState<string | null>(null);
  const [dossierNotice, setDossierNotice] = useState('');
  const [workspaceExportNotice, setWorkspaceExportNotice] = useState('');
  const [dossierSearch, setDossierSearch] = useState('');
  const [dossierCompareLeftId, setDossierCompareLeftId] = useState('');
  const [dossierCompareRightId, setDossierCompareRightId] = useState('');
  const [tensionSearch, setTensionSearch] = useState('');
  const [tensionAssessmentFilter, setTensionAssessmentFilter] = useState<TheologicalTension['assessment'] | 'all'>('all');
  const [tensionStatusFilter, setTensionStatusFilter] = useState<TheologicalTension['status'] | 'all'>('all');
  const [pendingTensionFocusId, setPendingTensionFocusId] = useState<string | null>(null);
  const [doctrineCompareInput, setDoctrineCompareInput] = useState('');
  const [doctrineCompareResults, setDoctrineCompareResults] = useState<{ reference: string; text: string; related: string[]; source: string }[]>([]);
  const [doctrineCompareStatus, setDoctrineCompareStatus] = useState<'idle'|'loading'|'ready'|'error'>('idle');
  const [doctrineCompareError, setDoctrineCompareError] = useState('');
  const [evidenceClaim, setEvidenceClaim] = useState('');
  const [evidenceKind, setEvidenceKind] = useState<EvidenceKind>('Scripture');
  const [evidenceRelationship, setEvidenceRelationship] = useState<EvidenceRelationship>('context');
  const [evidenceSourceQuality, setEvidenceSourceQuality] = useState<EvidenceQuality>('unassessed');
  const [evidenceSourceQualityRationale, setEvidenceSourceQualityRationale] = useState('');
  const [evidenceVerification, setEvidenceVerification] = useState<EvidenceVerification>('not_checked');
  const [evidenceVerificationRationale, setEvidenceVerificationRationale] = useState('');
  const [evidenceAssessmentRationale, setEvidenceAssessmentRationale] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [evidenceDetail, setEvidenceDetail] = useState('');
  const [evidenceDetailExpanded, setEvidenceDetailExpanded] = useState(false);
  const [evidenceSource, setEvidenceSource] = useState('');
  const [evidenceNotice, setEvidenceNotice] = useState('');
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | 'needs_review' | EvidenceRelationship>('all');
  const [evidenceSourceUrl, setEvidenceSourceUrl] = useState('');
  const [evidenceSourceId, setEvidenceSourceId] = useState('');
  const [view, setView] = useState<'overview' | 'search' | 'library' | 'reader' | 'study' | 'word-studies' | 'references' | 'tensions' | 'archive' | 'dossiers' | 'dossier' | 'account' | 'feedback' | 'ai'>(() => typeof window === 'undefined' ? 'overview' : readLastWorkspaceView(getWorkspaceStorage()) as 'overview' | 'search' | 'library' | 'reader' | 'study' | 'word-studies' | 'references' | 'tensions' | 'archive' | 'dossiers' | 'dossier' | 'account' | 'feedback' | 'ai');
  useEffect(() => { writeLastWorkspaceView(getWorkspaceStorage(), view); }, [view]);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [fontSize, setFontSize] = useState(19);
  const [previewCrossReferences, setPreviewCrossReferences] = useState<PreviewCrossReference[]>(() => readPreviewCrossReferences());
  const [standardCrossReferences, setStandardCrossReferences] = useState<StandardCrossReferenceRow[]>([]);
  const [standardReferencesStatus, setStandardReferencesStatus] = useState<'idle'|'loading'|'loaded'|'error'>('idle');
  const [standardReferencesError, setStandardReferencesError] = useState('');
  const [referencePreview, setReferencePreview] = useState<{ key: string; book: string; chapter: number; verse: number | null; endVerse: number | null } | null>(null);
  const [referencePreviewBible, setReferencePreviewBible] = useState<BibleChapter | null>(null);
  const [referencePreviewStatus, setReferencePreviewStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [referencePreviewError, setReferencePreviewError] = useState('');
  const referenceNavigationRef = useRef<{ book: string; chapter: number; start: number; end: number } | null>(null);
  const [referenceTargetBook, setReferenceTargetBook] = useState('John');
  const [referenceTargetChapter, setReferenceTargetChapter] = useState(1);
  const [referenceSourceVerse, setReferenceSourceVerse] = useState<number | ''>('');
  const [referenceTargetVerse, setReferenceTargetVerse] = useState<number | ''>('');
  const [referenceNote, setReferenceNote] = useState('');
  const [referenceNotice, setReferenceNotice] = useState('');
  const [showAddToStudy, setShowAddToStudy] = useState(false);
  const [showFullChapterInStudy, setShowFullChapterInStudy] = useState(false);
  const [readerCrossReferenceRows, setReaderCrossReferenceRows] = useState<StandardCrossReferenceRow[]>([]);
  const [readerCrossReferenceStatus, setReaderCrossReferenceStatus] = useState<'idle'|'loading'|'loaded'|'error'>('idle');
  const [showReaderCrossReferences, setShowReaderCrossReferences] = useState(false);
  const [addToStudyTarget, setAddToStudyTarget] = useState('current');
  const [archiveFile, setArchiveFile] = useState<File | null>(null);
  const [archivePreview, setArchivePreview] = useState<ReturnType<typeof validateWorkspaceArchive> | null>(null);
  const [archiveReport, setArchiveReport] = useState<Record<string, { incomingCount: number; identical: number; conflicting: number; newItems: number; conflicts: Array<{ id: string; store: string; description: string }> }> | null>(null);
  const [archiveDecisions, setArchiveDecisions] = useState<Record<string, 'keep' | 'replace' | 'duplicate'>>({});
  const [archiveMode, setArchiveMode] = useState<'merge' | 'replace'>('merge');
  const [archiveNotice, setArchiveNotice] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [archiveWorking, setArchiveWorking] = useState(false);
  const [archiveWarningsAcknowledged, setArchiveWarningsAcknowledged] = useState(false);
  const [archiveOwnerAcknowledged, setArchiveOwnerAcknowledged] = useState(false);
  const [observationCategory, setObservationCategory] = useState('General observation');


  const current = stages.find(s => s.id === stage)!;
  const observationMarkupTypes = SCRIPTURE_MARKUP_TYPES.filter(type => type.group === 'observation');
  const relationshipMarkupTypes = SCRIPTURE_MARKUP_TYPES.filter(type => type.group === 'relationship');
  const passageDraftKey = book + '|' + chapter;
  const emptyNotes: PreviewStudyDraft = { observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe' };
  const notesByStage = draftsByPassage[passageDraftKey] || emptyNotes;
  const note = notesByStage[stage];
  const studyFocusVerseNumbers = Array.isArray(notesByStage.studyVerseNumbers) ? notesByStage.studyVerseNumbers : [];
  const studyFocusVerses = bible?.verses.filter(verse => studyFocusVerseNumbers.includes(verse.number)) || [];
  const hasStudyFocus = studyFocusVerses.length > 0;
  const studyFocusCitation = hasStudyFocus ? formatVerseReference(studyFocusVerses.map(verse => verse.number)) : '';
  const activeStudyPassage = hasStudyFocus ? book + ' ' + chapter + ':' + studyFocusCitation : book + ' ' + chapter;
  const sourceVersesForStudy = hasStudyFocus && !showFullChapterInStudy ? studyFocusVerses : (bible?.verses || []);
  const noteVersionHistory = useMemo(() => normalizeStudyNoteVersionHistory(notesByStage.versionHistory), [notesByStage.versionHistory]);
  const selectedVerse = selectedVerseNumbers.length ? selectedVerseNumbers[selectedVerseNumbers.length - 1] : null;
  const earlierStageEvidence = useMemo(() => getPreviewStageEvidence(notesByStage, stage), [notesByStage, stage]);
  const stagesWithNotes = useMemo(() => new Set(getPreviewWrittenStages(notesByStage)), [notesByStage]);
  const wordCount = useMemo(() => note.trim() ? note.trim().split(/\s+/).length : 0, [note]);
  const passageVisualMarkups = normalizeVisualMarkupRecords(notesByStage.cloudMetadata?.visualMarkups);
  const passageObservations = useMemo(() => listPassageObservations({
    passageKey: passageDraftKey,
    verses: bible?.verses || [],
    scriptureMarkup: previewMarkup,
    wordMarkup: previewWordMarkup
  }), [passageDraftKey, bible, previewMarkup, previewWordMarkup]);
  const bookInfo = getBibleBook(book)!;
  const bookOverview = getBibleBookOverview(book);
  const allPreviewLibraryEntries = useMemo(() => listPreviewDraftEntries(draftsByPassage), [draftsByPassage]);
  const dashboardStats = useMemo(() => summarizePreviewDraftEntries(allPreviewLibraryEntries), [allPreviewLibraryEntries]);
  const visiblePreviewLibraryEntries = useMemo(() => {
    const query = libraryQuery.trim().toLocaleLowerCase();
    if (!query) return allPreviewLibraryEntries;
    return allPreviewLibraryEntries.filter(entry =>
      (entry.book + ' ' + entry.chapter).toLocaleLowerCase().includes(query) ||
      entry.searchText.toLocaleLowerCase().includes(query) ||
      entry.writtenStages.some(item => stages.find(candidate => candidate.id === item)?.label.toLocaleLowerCase().includes(query))
    );
  }, [allPreviewLibraryEntries, libraryQuery]);
  const visibleWordStudies = useMemo(() => searchWordStudies(wordStudies, wordStudyQuery), [wordStudies, wordStudyQuery]);
  const lexiconReferencedStrongNumbers = useMemo(() => lexicon ? extractLexiconStrongReferences(lexicon.senses, lexicon.id) : [], [lexicon]);
  const lexiconOccurrencePassageCount = useMemo(() => new Set(lexiconOccurrences.map(item => item.bookId + '|' + item.chapter + '|' + item.verse)).size, [lexiconOccurrences]);
  const currentWordStudySaved = Boolean(lexicon && lexiconPassage && wordStudies.some(item => item.strongsId === lexicon.id.toUpperCase() && item.reference.book === lexiconPassage.book && item.reference.chapter === lexiconPassage.chapter && item.reference.verse === lexiconPassage.verse && item.reference.translation === lexiconPassage.translation && item.wordStart === selectedMorphology?.start && item.wordEnd === selectedMorphology?.end));
  const selectedOccurrenceVerseText = lexiconPassage && bible?.book === lexiconPassage.book &&
    bible.chapter === lexiconPassage.chapter && bible.translation === lexiconPassage.translation
    ? bible.verses.find(item => item.number === lexiconPassage.verse)?.text || '' : '';
  const hasCompleteOccurrenceMorphology = Boolean(selectedMorphology &&
    selectedMorphology.originalText.trim() && selectedMorphology.language.trim() &&
    (selectedMorphology.parsingFull.trim() || selectedMorphology.parsing.trim()) &&
    Number.isInteger(selectedMorphology.start) && selectedMorphology.start >= 0 &&
    Number.isInteger(selectedMorphology.end) && selectedMorphology.end > selectedMorphology.start &&
    selectedMorphology.end <= selectedOccurrenceVerseText.length);
  const canSaveCurrentWordStudy = Boolean(lexicon && lexiconPassage &&
    selectedOccurrenceVerseText && hasCompleteOccurrenceMorphology);


  useEffect(() => {
    setStage(draftsByPassage[passageDraftKey]?.activeStage || 'observe');
  }, [passageDraftKey]);
  
  useEffect(() => {
    if (view !== 'study' || stage !== 'doctrine' || !pendingTensionFocusId) return;
    const record = Array.from(document.querySelectorAll<HTMLElement>('[data-tension-record-id]'))
      .find(element => element.dataset.tensionRecordId === pendingTensionFocusId);
    if (!record) return;
    record.scrollIntoView({ behavior: 'smooth', block: 'center' });
    record.focus({ preventScroll: true });
    setPendingTensionFocusId(null);
  }, [view, stage, passageDraftKey, pendingTensionFocusId, theologicalTensions]);

  useEffect(() => {
    setObservationIndexChapters({});
    setObservationIndexStatus('idle');
  }, [translation]);

  useEffect(() => {
    if (!showObservationIndex) return;
    const passageKeys = Array.from(new Set([
      ...Object.keys(previewWordMarkup),
      ...Object.keys(previewMarkup)
    ])).filter(key => key !== passageDraftKey && !observationIndexChapters[key]);
    if (!passageKeys.length) {
      setObservationIndexStatus('ready');
      return;
    }
    const controller = new AbortController();
    setObservationIndexStatus('loading');
    Promise.all(passageKeys.map(async key => {
      const [targetBook, chapterText] = key.split('|');
      const result = await fetchBibleChapter(targetBook, Number(chapterText), translation, { signal: controller.signal });
      return [key, result] as const;
    })).then(results => {
      if (controller.signal.aborted) return;
      setObservationIndexChapters(previous => ({ ...previous, ...Object.fromEntries(results) }));
      setObservationIndexStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setObservationIndexStatus('ready');
    });
    return () => controller.abort();
  }, [showObservationIndex, previewWordMarkup, previewMarkup, passageDraftKey, translation, observationIndexChapters]);

  useEffect(() => {
    writePreviewMarkup(previewMarkup);
  }, [previewMarkup]);

  useEffect(() => {
    writePreviewWordMarkup(previewWordMarkup);
  }, [previewWordMarkup]);

  // Mobile browsers update native text selection without reliably dispatching mouseup.
  // Listen for selectionchange so long-press and drag selection open the same word-markup
  // controls that desktop users receive after selecting text with a mouse.
  useEffect(() => {
    if (view !== 'reader') return;
    const captureVerseTextSelection = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      const paragraphs = document.querySelectorAll<HTMLElement>('.verse-list .verse p');
      for (const paragraph of Array.from(paragraphs)) {
        if (!paragraph.contains(range.startContainer) || !paragraph.contains(range.endContainer)) continue;
        const offsets = getSelectedTextOffsets(paragraph, selection);
        const selectedText = selection.toString().trim();
        const verseNumber = Number(paragraph.closest<HTMLElement>('.verse')?.dataset.verseNumber);
        if (!offsets || !selectedText || !Number.isInteger(verseNumber) || verseNumber < 1) return;
        setSelectedVerseNumbers(current => current.length ? [] : current);
        verseSelectionAnchorRef.current = null;
        setShowAddToStudy(false);
        setSelectedTextMarkup(current =>
          current?.verse === verseNumber &&
          current.start === offsets.start &&
          current.end === offsets.end &&
          current.text === selectedText
            ? current
            : { verse: verseNumber, ...offsets, text: selectedText }
        );
        return;
      }
    };
    document.addEventListener('selectionchange', captureVerseTextSelection);
    return () => document.removeEventListener('selectionchange', captureVerseTextSelection);
  }, [view, passageDraftKey]);
  useEffect(() => {
    try { getWorkspaceStorage().setItem('ibs-preview-markup-colors-v1', JSON.stringify(markupColors)); } catch { /* Optional preview preference. */ }
  }, [markupColors]);

  useEffect(() => {
    setSelectedTextMarkup(null);
    setShowNoteHistory(false);
    setNoteHistoryNotice('');
  }, [passageDraftKey]);

  useEffect(() => { try { getWorkspaceStorage().setItem(EVIDENCE_STORAGE_KEY, JSON.stringify(evidenceRecords)); } catch { setEvidenceNotice('Evidence could not be saved in this browser.'); } }, [evidenceRecords]);
  useEffect(() => { try { getWorkspaceStorage().setItem(CLAIM_SYNTHESIS_STORAGE_KEY, JSON.stringify(claimSyntheses)); } catch { setEvidenceNotice('Claim synthesis could not be saved in this browser.'); } }, [claimSyntheses]);
  useEffect(() => { try { getWorkspaceStorage().setItem(DOCTRINE_REVIEW_STORAGE_KEY, JSON.stringify(doctrineReviews)); } catch { setEvidenceNotice('Doctrine review could not be saved in this browser.'); } }, [doctrineReviews]);
  useEffect(() => { try { getWorkspaceStorage().setItem(THEOLOGICAL_TENSION_STORAGE_KEY, JSON.stringify(theologicalTensions)); } catch { setEvidenceNotice('Theological tension register could not be saved in this browser.'); } }, [theologicalTensions]);
  useEffect(() => { try { getWorkspaceStorage().setItem(THEOLOGICAL_DOSSIER_VERSION_STORAGE_KEY, JSON.stringify(savedDossierVersions)); } catch { setDossierNotice('Dossier versions could not be saved in this browser. Export important versions to keep your own copy.'); } }, [savedDossierVersions]);
  useEffect(() => { writePreviewCrossReferences(previewCrossReferences); }, [previewCrossReferences]);
  useEffect(() => { writeWordStudies(wordStudies); }, [wordStudies]);

  useEffect(() => {
    const pending = pendingWordStudyNavigationRef.current;
    if (!pending || !bible || bible.book !== pending.book || bible.chapter !== pending.chapter || bible.translation !== pending.translation) return;
    if (bible.verses.some(verse => verse.number === pending.verse)) {
      setSelectedVerseNumbers([pending.verse]);
      verseSelectionAnchorRef.current = pending.verse;
      setReaderNotice('Opened ' + pending.book + ' ' + pending.chapter + ':' + pending.verse + ' from Word Studies.');
      pendingWordStudyNavigationRef.current = null;
    }
  }, [bible]);
  useEffect(() => {
    if (view !== 'references') return;
    const controller = new AbortController();
    const sourceTranslation = translation === 'KJV' ? 'KJV' : 'BSB';
    setStandardReferencesStatus('loading');
    setStandardReferencesError('');
    loadStandardCrossReferences(sourceTranslation, { signal: controller.signal, book, chapter })
      .then(rows => {
        if (controller.signal.aborted) return;
        setStandardCrossReferences(rows);
        setStandardReferencesStatus('loaded');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setStandardReferencesError(error instanceof Error ? error.message : 'Unable to load standard cross-references.');
        setStandardReferencesStatus('error');
      });
    return () => controller.abort();
  }, [view, book, chapter, translation]);


  useEffect(() => {
    if (!referencePreview) {
      setReferencePreviewBible(null);
      setReferencePreviewStatus('idle');
      setReferencePreviewError('');
      return;
    }
    const controller = new AbortController();
    setReferencePreviewBible(null);
    setReferencePreviewStatus('loading');
    setReferencePreviewError('');
    fetchBibleChapter(referencePreview.book, referencePreview.chapter, translation, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setReferencePreviewBible(result);
        setReferencePreviewStatus('loaded');
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setReferencePreviewError(error instanceof Error ? error.message : 'The referenced passage could not be loaded.');
        setReferencePreviewStatus('error');
      });
    return () => controller.abort();
  }, [referencePreview, translation]);

  useEffect(() => {
    setDraftSaveStatus('saving');
    const timer = window.setTimeout(() => {
      setDraftSaveStatus(writePreviewDrafts(draftsByPassage) ? 'saved' : 'unavailable');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draftsByPassage]);

  useEffect(() => {
    const controller = new AbortController();
    const pendingOccurrence = pendingLexiconOccurrenceNavigationRef.current;
    const preserveLexiconForOccurrence = Boolean(
      pendingOccurrence && pendingOccurrence.book === book &&
      pendingOccurrence.chapter === chapter && translation === 'BSB'
    );
    if (!preserveLexiconForOccurrence) pendingLexiconOccurrenceNavigationRef.current = null;
    setLoadingBible(true);
    setBibleError('');
    setReaderNotice('');
    setSelectedVerseNumbers([]);
    verseSelectionAnchorRef.current = null;
    if (!preserveLexiconForOccurrence) {
      lexiconRequestRef.current += 1;
      lexiconOccurrencesRequestRef.current += 1;
      setLexicon(null);
      setLexiconHistory([]);
      setLexiconError('');
      setLexiconLoading(false);
      setLexiconWord('');
      setLexiconOccurrences([]);
      setLexiconOccurrencesStatus('idle');
      setLexiconOccurrencesError('');
    }
    writeSavedPassage({ book, chapter, translation });

    fetchBibleChapter(book, chapter, translation, { signal: controller.signal })
      .then(result => {
        setBible(result);
        const occurrenceNavigation = pendingLexiconOccurrenceNavigationRef.current;
        if (occurrenceNavigation && occurrenceNavigation.book === result.book &&
            occurrenceNavigation.chapter === result.chapter && result.translation === 'BSB' &&
            result.verses.some(verse => verse.number === occurrenceNavigation.verse)) {
          const annotation = (result.annotations[String(occurrenceNavigation.verse)] || [])
            .find(item => item.strongs.includes(occurrenceNavigation.entry.id)) || null;
          setSelectedVerseNumbers([occurrenceNavigation.verse]);
          verseSelectionAnchorRef.current = occurrenceNavigation.verse;
          setSelectedMorphology(annotation);
          setLexiconPassage({
            book: occurrenceNavigation.book,
            chapter: occurrenceNavigation.chapter,
            verse: occurrenceNavigation.verse,
            translation: 'BSB'
          });
          setLexiconWord(occurrenceNavigation.entry.lemma || occurrenceNavigation.entry.id);
          setLexiconExpanded(true);
          setReaderNotice('Opened ' + occurrenceNavigation.book + ' ' + occurrenceNavigation.chapter + ':' + occurrenceNavigation.verse + ' from the in-app Scripture occurrences.');
          pendingLexiconOccurrenceNavigationRef.current = null;
        }
        const pending = referenceNavigationRef.current;
        if (pending && pending.book === result.book && pending.chapter === result.chapter) {
          setSelectedVerseNumbers(selectVerseRange(pending.start, pending.end));
          verseSelectionAnchorRef.current = pending.start;
          referenceNavigationRef.current = null;
        }
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (pendingLexiconOccurrenceNavigationRef.current &&
            pendingLexiconOccurrenceNavigationRef.current.book === book &&
            pendingLexiconOccurrenceNavigationRef.current.chapter === chapter) {
          pendingLexiconOccurrenceNavigationRef.current = null;
        }
        setBible(null);
        setBibleError(error instanceof Error ? error.message : 'The Scripture chapter could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingBible(false);
      });

    return () => controller.abort();
  }, [book, chapter, translation, readerReload]);

  const changeStage = (nextStage: Stage) => {
    setShowEvidence(false);
    setStage(nextStage);
    setDraftsByPassage(previous => ({
      ...previous,
      [passageDraftKey]: {
        ...emptyNotes,
        ...(previous[passageDraftKey] || {}),
        activeStage: nextStage
      }
    }));
  };

  const move = (direction: number) => {
    const index = stages.findIndex(s => s.id === stage);
    changeStage(stages[Math.max(0, Math.min(3, index + direction))].id);
  };

  const updateStudyNoteForPassage = (targetKey: string, targetStage: Stage, value: string) => {
    setDraftsByPassage(previous => {
      const currentDraft = { ...emptyNotes, ...(previous[targetKey] || {}) };
      const withHistory = appendStudyNoteVersionSnapshot(currentDraft);
      return { ...previous, [targetKey]: { ...withHistory, activeStage: targetStage, [targetStage]: value } };
    });
  };

  const updateStudyNote = (value: string) => updateStudyNoteForPassage(passageDraftKey, stage, value);

  const restoreStudyNoteVersionFromHistory = (snapshotId: string) => {
    const selected = noteVersionHistory.find(item => item.id === snapshotId);
    if (!selected) {
      setNoteHistoryNotice('That note version is no longer available. Refresh the history and try again.');
      return;
    }
    const restoredAt = new Date(selected.savedAt).toLocaleString();
    const accepted = window.confirm(
      'Restore the note sections saved on ' + restoredAt + '?\n\nThis replaces Observe, Interpretation, Doctrine and Discipleship notes for ' +
      book + ' ' + chapter + '. A snapshot of the current notes will be kept first. Other study and research records will remain unchanged.'
    );
    if (!accepted) return;

    setDraftsByPassage(previous => {
      const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || {}) };
      const result = restoreStudyNoteVersion(currentDraft, snapshotId);
      return result.restored ? { ...previous, [passageDraftKey]: result.draft } : previous;
    });
    setStage(selected.activeStage);
    setShowNoteHistory(false);
    setNoteHistoryNotice('Restored the selected note version. The previous notes were saved as a new history snapshot.');
  };

  const deletePreviewDraft = (entry: PreviewDraftEntry) => {
    const confirmed = window.confirm('Move ' + entry.book + ' ' + entry.chapter + ' to Recently Deleted?\\n\\nAll four study stages and note history will be retained. You can restore it later.');
    if (!confirmed) return;
    try {
      softDeleteStudy(getWorkspaceStorage(), entry.book, entry.chapter);
      setDraftsByPassage(readPreviewDrafts());
      setDeletedStudies(listDeletedStudies(getWorkspaceStorage()));
      setLibraryAudit(null);
      setLibraryNotice(entry.book + ' ' + entry.chapter + ' was moved to Recently Deleted.');
    } catch (error) {
      setLibraryNotice(error instanceof Error ? error.message : 'The study could not be deleted.');
    }
  };

  const restorePreviewDraft = (id: string) => {
    try {
      const restored = restoreDeletedStudy(getWorkspaceStorage(), id);
      setDraftsByPassage(readPreviewDrafts());
      setDeletedStudies(listDeletedStudies(getWorkspaceStorage()));
      setLibrarySection('active');
      setLibraryQuery('');
      setLibraryAudit(null);
      setLibraryNotice(restored.book + ' ' + restored.chapter + ' was restored with its notes and history.');
    } catch (error) {
      setLibraryNotice(error instanceof Error ? error.message : 'The study could not be restored.');
    }
  };

  const permanentlyDeletePreviewDraft = (id: string, bookName: string, chapterNumber: number) => {
    if (cloudWorkspaceBound) {
      setLibraryNotice('Permanent deletion is not available for cloud-linked studies in this preview. The cloud record remains in Recently Deleted so it can still be restored.');
      return;
    }
    const confirmed = window.confirm('Permanently delete ' + bookName + ' ' + chapterNumber + '?\\n\\nThis cannot be undone. Make sure you have a workspace backup if you may need this study again.');
    if (!confirmed) return;
    try {
      permanentlyDeleteStudy(getWorkspaceStorage(), id);
      setDeletedStudies(listDeletedStudies(getWorkspaceStorage()));
      setLibraryAudit(null);
      setLibraryNotice(bookName + ' ' + chapterNumber + ' was permanently deleted from this preview browser.');
    } catch (error) {
      setLibraryNotice(error instanceof Error ? error.message : 'The study could not be permanently deleted.');
    }
  };

  const openPreviewDraftStage = (entry: PreviewDraftEntry, targetStage: Stage) => {
    setBook(entry.book);
    setChapter(entry.chapter);
    setStage(targetStage);
    setView('study');
  };

  const resumePreviewDraft = (entry: PreviewDraftEntry) => {
    openPreviewDraftStage(entry, entry.activeStage);
  };

  const changeChapter = (direction: number) => {
    const bookIndex = BIBLE_BOOKS.findIndex(entry => entry.name === book);
    let nextBook = book;
    let nextChapter = chapter + direction;
    if (nextChapter < 1 && bookIndex > 0) {
      nextBook = BIBLE_BOOKS[bookIndex - 1].name;
      nextChapter = BIBLE_BOOKS[bookIndex - 1].chapters;
    } else if (nextChapter > bookInfo.chapters && bookIndex < BIBLE_BOOKS.length - 1) {
      nextBook = BIBLE_BOOKS[bookIndex + 1].name;
      nextChapter = 1;
    }
    if (nextBook !== book || nextChapter !== chapter) {
      // Write synchronously in the navigation event as well as in the reader
      // effect below, so switching apps immediately cannot beat the save.
      writeSavedPassage({ book: nextBook, chapter: nextChapter, translation });
      setBook(nextBook);
      setChapter(nextChapter);
    }
  };

  const openBookOutlineSection = (startChapter: number) => {
    writeSavedPassage({ book, chapter: startChapter, translation });
    setChapter(startChapter);
    setSelectedVerseNumbers([]);
    verseSelectionAnchorRef.current = null;
    setSelectedTextMarkup(null);
    setShowBookOverview(false);
    document.getElementById('scripture-reader-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openLexicon = async (id: string, word: string, annotation: WordAnnotation, verseNumber: number) => {
    const requestId = ++lexiconRequestRef.current;
    lexiconOccurrencesRequestRef.current += 1;
    setLexiconOccurrences([]);
    setLexiconOccurrencesStatus('idle');
    setLexiconOccurrencesError('');
    setLexiconOccurrencesVisibleCount(30);
    setLexiconPassage({ book, chapter, verse: verseNumber, translation });
    setLexiconHistory([]);
    setLexicon(null);
    setSelectedMorphology(annotation);
    setLexiconExpanded(false);
    setLexiconWord(word);
    setWordStudyNotice('');
    setLexiconError('');
    setLexiconLoading(true);
    try {
      const entry = await fetchStrongsLexicon(id);
      if (requestId === lexiconRequestRef.current) setLexicon(entry);
    } catch (error) {
      if (requestId === lexiconRequestRef.current) {
        setLexiconError(error instanceof Error ? error.message : 'The lexicon entry could not be loaded.');
      }
    } finally {
      if (requestId === lexiconRequestRef.current) setLexiconLoading(false);
    }
  };

  const openReferencedLexicon = async (id: string) => {
    if (!lexicon) return;
    const requestId = ++lexiconRequestRef.current;
    lexiconOccurrencesRequestRef.current += 1;
    setLexiconOccurrences([]);
    setLexiconOccurrencesStatus('idle');
    setLexiconOccurrencesError('');
    setLexiconOccurrencesVisibleCount(30);
    setLexiconHistory(previous => [...previous, {
      entry: lexicon,
      wordLabel: lexiconWord,
      morphology: selectedMorphology
    }]);
    setLexicon(null);
    setLexiconWord('');
    setSelectedMorphology(null);
    setLexiconError('');
    setWordStudyNotice('');
    setLexiconLoading(true);
    try {
      const entry = await fetchStrongsLexicon(id);
      if (requestId === lexiconRequestRef.current) {
        setLexicon(entry);
        setLexiconWord(entry.lemma || entry.id);
        setLexiconExpanded(true);
      }
    } catch (error) {
      if (requestId === lexiconRequestRef.current) {
        setLexiconWord(id);
        setLexiconError(error instanceof Error ? error.message : 'The referenced lexicon entry could not be loaded.');
      }
    } finally {
      if (requestId === lexiconRequestRef.current) setLexiconLoading(false);
    }
  };

  const returnToPreviousLexicon = () => {
    const previous = lexiconHistory[lexiconHistory.length - 1];
    if (!previous) return;
    lexiconRequestRef.current += 1;
    lexiconOccurrencesRequestRef.current += 1;
    setLexiconHistory(history => history.slice(0, -1));
    setLexicon(previous.entry);
    setLexiconWord(previous.wordLabel);
    setSelectedMorphology(previous.morphology);
    setLexiconError('');
    setLexiconLoading(false);
    setLexiconOccurrences([]);
    setLexiconOccurrencesStatus('idle');
    setLexiconOccurrencesError('');
    setLexiconOccurrencesVisibleCount(30);
    setWordStudyNotice('');
  };

  const findLexiconOccurrences = async () => {
    if (!lexicon) return;
    const requestId = ++lexiconOccurrencesRequestRef.current;
    setLexiconOccurrencesStatus('loading');
    setLexiconOccurrencesError('');
    setLexiconOccurrences([]);
    setLexiconOccurrencesVisibleCount(30);
    try {
      const result = await fetchStrongsOccurrences(lexicon.id);
      if (requestId !== lexiconOccurrencesRequestRef.current) return;
      setLexiconOccurrences(result.occurrences);
      setLexiconOccurrencesStatus('loaded');
    } catch (error) {
      if (requestId !== lexiconOccurrencesRequestRef.current) return;
      setLexiconOccurrencesError(error instanceof Error ? error.message : 'The in-app Scripture occurrences could not be loaded.');
      setLexiconOccurrencesStatus('error');
    }
  };

  const openLexiconOccurrence = (occurrence: StrongOccurrence) => {
    if (!lexicon) return;
    const targetBook = BIBLE_BOOKS.find(item => item.helloAoId === occurrence.bookId);
    if (!targetBook) {
      setLexiconOccurrencesError('This occurrence refers to a book that is not available in the IBS Bible Reader.');
      return;
    }
    const pending = { book: targetBook.name, chapter: occurrence.chapter, verse: occurrence.verse, entry: lexicon };
    setView('reader');
    setShowStrongs(true);
    setLexiconPassage({ book: pending.book, chapter: pending.chapter, verse: pending.verse, translation: 'BSB' });

    if (bible && !loadingBible && bible.book === pending.book && bible.chapter === pending.chapter && bible.translation === 'BSB') {
      const annotation = (bible.annotations[String(occurrence.verse)] || []).find(item => item.strongs.includes(lexicon.id)) || null;
      setSelectedVerseNumbers([occurrence.verse]);
      verseSelectionAnchorRef.current = occurrence.verse;
      setSelectedMorphology(annotation);
      setLexiconExpanded(true);
      setReaderNotice('Opened ' + pending.book + ' ' + pending.chapter + ':' + pending.verse + ' from the in-app Scripture occurrences.');
      return;
    }

    pendingLexiconOccurrenceNavigationRef.current = pending;
    setSelectedMorphology(null);
    setBook(pending.book);
    setChapter(pending.chapter);
    setTranslation('BSB');
    setReaderNotice('Opening ' + pending.book + ' ' + pending.chapter + ':' + pending.verse + ' in the Bible Reader…');
  };

  const selectedVerseRecords = bible?.verses.filter(item => selectedVerseNumbers.includes(item.number)).sort((a, b) => a.number - b.number) || [];
  const selectedVerseRecord = selectedVerseRecords.find(item => item.number === selectedVerse) || selectedVerseRecords[selectedVerseRecords.length - 1];
  const selectedVerseCitation = selectedVerseRecords.length ? book + ' ' + chapter + ':' + formatVerseReference(selectedVerseRecords.map(item => item.number)) : '';
  const selectedMorphologyLabel = selectedMorphology?.parsingFull || selectedMorphology?.parsing || '';
  const selectedMorphologyExplanation = selectedMorphologyLabel
    ? explainMorphology(selectedMorphologyLabel, selectedMorphology?.language)
    : [];


  const prepareEvidenceRecord = (input: { kind: EvidenceKind; reference: string; detail: string; source: string; sourceUrl?: string; sourceId?: string }) => {
    setEvidenceKind(input.kind);
    setEvidenceReference(input.reference);
    setEvidenceDetail(input.detail);
    setEvidenceSource(input.source);
    setEvidenceSourceUrl(input.sourceUrl || '');
    setEvidenceSourceId(input.sourceId || '');
    setEvidenceNotice('Research attached to the form. Add or revise the claim, then save the evidence record.');
    setShowEvidence(true);
    setView('study');
  };

  const saveCurrentWordStudy = () => {
    if (!lexicon || !selectedMorphology || !lexiconPassage) {
      setWordStudyNotice('Select a Strong’s-tagged word and wait for its lexicon entry to load before saving.');
      return;
    }
    if (!canSaveCurrentWordStudy) {
      setWordStudyNotice('This source has not supplied a complete occurrence-level form, language, grammatical parsing and verse alignment. Open the passage in BSB interlinear and select the word there.');
      return;
    }
    const now = new Date().toISOString();
    const existing = wordStudies.find(item => item.strongsId === lexicon.id.toUpperCase() &&
      item.reference.book === lexiconPassage.book && item.reference.chapter === lexiconPassage.chapter &&
      item.reference.verse === lexiconPassage.verse && item.reference.translation === lexiconPassage.translation && item.wordStart === selectedMorphology?.start && item.wordEnd === selectedMorphology?.end);
    if (existing) {
      setWordStudyQuery(lexicon.id);
      setWordStudyNotice('This exact word occurrence is already saved in Word Studies.');
      setView('word-studies');
      return;
    }
    const verseText = selectedOccurrenceVerseText;
    const record: WordStudyRecord = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
      strongsId: lexicon.id.toUpperCase(), englishWord: lexiconWord, lemma: lexicon.lemma,
      transliteration: lexicon.transliteration, partOfSpeech: lexicon.partOfSpeech, gloss: lexicon.gloss,
      senses: lexicon.senses.map(sense => ({ gloss: sense.gloss, definition: sense.definition })),
      originalText: selectedMorphology.originalText, wordStart: selectedMorphology.start, wordEnd: selectedMorphology.end, language: selectedMorphology.language,
      parsing: selectedMorphology.parsing, parsingFull: selectedMorphology.parsingFull,
      reference: { ...lexiconPassage }, verseText, source: lexicon.source, sourceUrl: lexicon.sourceUrl,
      notes: '', createdAt: now, updatedAt: now
    };
    if (!isWordStudyRecord(record)) {
      setWordStudyNotice('The selected source data is incomplete or invalid. Nothing was added to Word Studies.');
      return;
    }
    const nextWordStudies = [record, ...wordStudies];
    if (!writeWordStudies(nextWordStudies)) {
      setWordStudyNotice('Word Studies could not be written to this browser’s storage. Nothing was added; check available browser storage and try again.');
      return;
    }
    const persistedWordStudies = readWordStudies();
    if (!persistedWordStudies.some(item => item.id === record.id)) {
      setWordStudyNotice('The save could not be verified after writing to browser storage. Nothing was added to the library.');
      return;
    }
    setWordStudies(persistedWordStudies);
    setWordStudyQuery('');
    setWordStudyNotice('Saved ' + record.strongsId + ' at ' + record.reference.book + ' ' + record.reference.chapter + ':' + record.reference.verse + '. The record was verified in browser storage.');
    setView('word-studies');
  };

  const updateWordStudyNotes = (id: string, notes: string, markUpdated = false) => {
    setWordStudies(previous => previous.map(item => item.id === id
      ? { ...item, notes, ...(markUpdated ? { updatedAt: new Date().toISOString() } : {}) } : item));
  };

  const removeWordStudy = (record: WordStudyRecord) => {
    if (!window.confirm('Remove the saved word study for ' + record.strongsId + ' at ' + record.reference.book + ' ' + record.reference.chapter + ':' + record.reference.verse + '?')) return;
    setWordStudies(previous => previous.filter(item => item.id !== record.id));
  };

  const attachSavedWordStudyEvidence = (record: WordStudyRecord) => {
    const draft = buildWordStudyEvidenceDraft(record);
    const targetPassageKey = record.reference.book + '|' + record.reference.chapter;
    setBook(record.reference.book);
    setChapter(record.reference.chapter);
    setTranslation(record.reference.translation);
    setStage(draftsByPassage[targetPassageKey]?.activeStage || 'observe');
    setEvidenceClaim('');
    setEvidenceKind(draft.kind);
    setEvidenceRelationship('context');
    setEvidenceSourceQuality('unassessed');
    setEvidenceSourceQualityRationale('');
    setEvidenceVerification('not_checked');
    setEvidenceVerificationRationale('');
    setEvidenceAssessmentRationale('');
    setEvidenceReference(draft.reference);
    setEvidenceDetail(draft.detail);
    setEvidenceSource(draft.source);
    setEvidenceSourceUrl(draft.sourceUrl || '');
    setEvidenceSourceId(draft.sourceId || '');
    setEvidenceNotice('Saved word-study details loaded. Formulate the claim you are assessing, then classify this source relationship. Verification remains not checked.');
    setShowEvidence(true);
    setView('study');
  };

  const openSavedWordStudyPassage = (record: WordStudyRecord) => {
    const target = record.reference;
    setView('reader');
    setShowStrongs(true);
    if (bible?.book === target.book && bible.chapter === target.chapter && bible.translation === target.translation) {
      if (bible.verses.some(verse => verse.number === target.verse)) {
        setSelectedVerseNumbers([target.verse]);
        verseSelectionAnchorRef.current = target.verse;
        setReaderNotice('Opened ' + target.book + ' ' + target.chapter + ':' + target.verse + ' from Word Studies.');
      }
      return;
    }
    pendingWordStudyNavigationRef.current = { ...target };
    setBook(target.book);
    setChapter(target.chapter);
    setTranslation(target.translation);
  };

  const attachLexiconEvidence = () => {
    if (!lexicon) return;
    const context = [
      'Selected English rendering: ' + lexiconWord,
      'Lemma: ' + lexicon.lemma,
      'Transliteration: ' + lexicon.transliteration,
      'Part of speech: ' + lexicon.partOfSpeech,
      'Lexicon glosses: ' + lexicon.gloss,
      ...lexicon.senses.map((sense, index) => 'Sense ' + (index + 1) + ' — ' + sense.gloss + ': ' + sense.definition)
    ].join('\\n');
    prepareEvidenceRecord({
      kind: 'Lexicon / Strong’s',
      reference: lexicon.id + ' · ' + (lexiconPassage ? lexiconPassage.book + ' ' + lexiconPassage.chapter + ':' + lexiconPassage.verse : book + ' ' + chapter) + ' · ' + lexiconWord,
      detail: context,
      source: lexicon.source,
      sourceUrl: lexicon.sourceUrl,
      sourceId: lexicon.id
    });
  };

  const attachStandardCrossReference = (row: StandardCrossReferenceRow, ref: StandardCrossReferenceRow['references'][number]) => {
    const sourceReference = row.book + ' ' + row.chapter + ':' + row.verse;
    prepareEvidenceRecord({
      kind: 'Cross-reference',
      reference: sourceReference + ' → ' + ref.label,
      detail: 'Source passage anchor: “' + row.anchor + '”\\nTarget Scripture reference: ' + ref.label + '\\nThe cross-reference dataset records this textual connection; inspect both passages in context before treating it as support for the claim.',
      source: STANDARD_XREF_SOURCE.name + ' · ' + STANDARD_XREF_SOURCE.license + ' · revision ' + STANDARD_XREF_SOURCE.revision,
      sourceUrl: STANDARD_XREF_SOURCE.url,
      sourceId: row.id
    });
  };

  const attachUserCrossReference = (item: PreviewCrossReference) => {
    const names = formatCrossReference(item);
    prepareEvidenceRecord({
      kind: 'Cross-reference',
      reference: names.source + ' → ' + names.target,
      detail: item.note || 'User-created Scripture connection. No explanatory rationale was recorded; review both passages before relying on this link.',
      source: 'User-created cross-reference · browser preview',
      sourceId: item.id
    });
  };

  const addEvidenceRecord = () => {
    if (!evidenceClaim.trim() || !evidenceReference.trim() || !evidenceDetail.trim()) {
      setEvidenceNotice('Add a claim, a source reference and supporting evidence before saving.');
      return;
    }
    const record: EvidenceRecord = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
      passageKey: passageDraftKey, stage, claim: evidenceClaim.trim(), relationship: evidenceRelationship, sourceQuality: evidenceSourceQuality, verificationStatus: evidenceVerification, ...(evidenceVerificationRationale.trim() ? { verificationRationale: evidenceVerificationRationale.trim() } : {}), ...(evidenceSourceQualityRationale.trim() ? { sourceQualityRationale: evidenceSourceQualityRationale.trim() } : {}), ...(evidenceAssessmentRationale.trim()? { assessmentRationale: evidenceAssessmentRationale.trim() } : {}), kind: evidenceKind,
      reference: evidenceReference.trim(), detail: evidenceDetail.trim(), source: evidenceSource.trim(),
      ...(evidenceSourceUrl.trim() ? { sourceUrl: evidenceSourceUrl.trim() } : {}),
      ...(evidenceSourceId.trim() ? { sourceId: evidenceSourceId.trim() } : {}),
      createdAt: new Date().toISOString()
    };
    setEvidenceRecords(previous => [record, ...previous]);
    setEvidenceClaim(''); setEvidenceReference(''); setEvidenceDetail(''); setEvidenceSource(''); setEvidenceSourceUrl(''); setEvidenceSourceId(''); setEvidenceRelationship('context'); setEvidenceSourceQuality('unassessed'); setEvidenceSourceQualityRationale(''); setEvidenceVerification('not_checked'); setEvidenceVerificationRationale(''); setEvidenceAssessmentRationale('');
    setEvidenceNotice('Evidence record saved in this browser preview.');
  };
  const currentPassageEvidence = evidenceRecords.filter(item => item.passageKey === passageDraftKey);
  const evidenceVerifiedCount = currentPassageEvidence.filter(item => item.verificationStatus === 'content_checked' || item.verificationStatus === 'corroborated').length;
  const evidenceNeedsReviewCount = currentPassageEvidence.length - evidenceVerifiedCount;
  const visibleEvidenceRecords = currentPassageEvidence.filter(item => evidenceFilter === 'all'
    || (evidenceFilter === 'needs_review' && item.verificationStatus !== 'content_checked' && item.verificationStatus !== 'corroborated')
    || (['supports', 'challenges', 'qualifies', 'context'].includes(evidenceFilter) && (item.relationship || 'context') === evidenceFilter));

  const evidenceByClaim = currentPassageEvidence.reduce((groups, item) => {
    const key = item.claim.trim().toLocaleLowerCase();
    const group = groups.get(key) || { claim: item.claim, records: [] as EvidenceRecord[] };
    group.records.push(item);
    groups.set(key, group);
    return groups;
  }, new Map<string, { claim: string; records: EvidenceRecord[] }>());
  const claimEvidenceGroups = [...evidenceByClaim.values()].map(group => ({
    ...group,
    supports: group.records.filter(item => item.relationship === 'supports').length,
    challenges: group.records.filter(item => item.relationship === 'challenges').length,
    qualifies: group.records.filter(item => item.relationship === 'qualifies').length,
    context: group.records.filter(item => !item.relationship || item.relationship === 'context').length,
    qualityUnassessed: group.records.filter(item => !item.sourceQuality || item.sourceQuality === 'unassessed').length,
    qualityStrong: group.records.filter(item => item.sourceQuality === 'strong').length,
    qualityModerate: group.records.filter(item => item.sourceQuality === 'moderate').length,
    qualityLimited: group.records.filter(item => item.sourceQuality === 'limited').length,
    verificationNotChecked: group.records.filter(item => !item.verificationStatus || item.verificationStatus === 'not_checked').length,
    verificationOpened: group.records.filter(item => item.verificationStatus === 'source_opened').length,
    verificationContent: group.records.filter(item => item.verificationStatus === 'content_checked').length,
    verificationCorroborated: group.records.filter(item => item.verificationStatus === 'corroborated').length
  }));

  const doctrineReviewGroups = claimEvidenceGroups.filter(group => {
    const key = claimSynthesisKey(passageDraftKey, group.claim);
    const isReady = (claimSyntheses[key]?.status || 'under_review') === 'ready_for_doctrine';
    return isReady || (theologicalTensions[key] || []).length > 0;
  });
  const indexedTheologicalTensions = useMemo(() => listTheologicalTensionRecords(theologicalTensions).map(record => ({
    ...record,
    claimDisplay: evidenceRecords.find(item =>
      item.passageKey === record.studyKey &&
      item.claim.trim().toLocaleLowerCase() === record.claimKey
    )?.claim || record.claimKey
  })), [theologicalTensions, evidenceRecords]);
  const visibleTheologicalTensions = useMemo(() => filterTheologicalTensionRecords(indexedTheologicalTensions, {
    search: tensionSearch,
    assessment: tensionAssessmentFilter,
    status: tensionStatusFilter
  }), [indexedTheologicalTensions, tensionSearch, tensionAssessmentFilter, tensionStatusFilter]);
  const tensionOpenCount = indexedTheologicalTensions.filter(item => item.status === 'open' || item.status === 'under_review').length;
  const tensionUnresolvedCount = indexedTheologicalTensions.filter(item => item.assessment === 'unresolved' || item.assessment === 'perceived_contradiction').length;
  const tensionResolvedCount = indexedTheologicalTensions.filter(item => item.status === 'researcher_resolved').length;

  const selectedDossierRecord = indexedTheologicalTensions.find(record => record.reviewKey + '::' + record.id === selectedTensionDossierKey) || null;
  const selectedTensionDossier = useMemo(() => {
    if (!selectedDossierRecord) return null;
    const linkedEvidence = evidenceRecords.filter(item =>
      item.passageKey === selectedDossierRecord.studyKey &&
      item.claim.trim().toLocaleLowerCase() === selectedDossierRecord.claimKey
    );
    return buildTheologicalTensionDossier(selectedDossierRecord, {
      generatedAt: dossierGeneratedAt,
      doctrineReview: doctrineReviews[selectedDossierRecord.reviewKey],
      claimSynthesis: claimSyntheses[selectedDossierRecord.reviewKey],
      evidenceRecords: linkedEvidence
    });
  }, [selectedDossierRecord, evidenceRecords, doctrineReviews, claimSyntheses, dossierGeneratedAt]);

  const selectedSavedDossierVersion = savedDossierVersions.find(version => version.id === selectedSavedDossierId) || null;
  const activeTensionDossier = selectedSavedDossierVersion?.dossier || selectedTensionDossier;
  const visibleDossierVersions = useMemo(() => {
    const search = dossierSearch.trim().toLocaleLowerCase();
    return [...savedDossierVersions]
      .sort((left, right) => Date.parse(right.savedAt) - Date.parse(left.savedAt))
      .filter(version => !search || [
        version.studyPassage,
        version.doctrinalClaim,
        version.dossier.researchConclusion,
        version.dossier.assessmentLabel,
        version.dossier.statusLabel
      ].filter(Boolean).join(' ').toLocaleLowerCase().includes(search));
  }, [savedDossierVersions, dossierSearch]);
  const dossierCompareLeft = savedDossierVersions.find(version => version.id === dossierCompareLeftId) || null;
  const dossierCompareCandidates = dossierCompareLeft
    ? savedDossierVersions.filter(version => version.tensionKey === dossierCompareLeft.tensionKey)
    : savedDossierVersions;
  const dossierCompareRight = savedDossierVersions.find(version => version.id === dossierCompareRightId) || null;
  const dossierVersionComparison = useMemo(() => {
    if (!dossierCompareLeft || !dossierCompareRight) return null;
    try { return compareTheologicalDossierVersions(dossierCompareLeft, dossierCompareRight); }
    catch { return null; }
  }, [dossierCompareLeft, dossierCompareRight]);

  const prepareTheologicalDossier = (record: IndexedTheologicalTension) => {
    setSelectedTensionDossierKey(record.reviewKey + '::' + record.id);
    setSelectedSavedDossierId(null);
    setDossierGeneratedAt(new Date().toISOString());
    setDossierNotice('');
    setView('dossier');
  };

  const openSavedDossierVersion = (version: TheologicalDossierVersion) => {
    setSelectedTensionDossierKey(version.tensionKey);
    setSelectedSavedDossierId(version.id);
    setDossierNotice('Viewing saved dossier version ' + version.versionNumber + '. This archived snapshot is read-only.');
    setView('dossier');
  };

  const saveCurrentDossierVersion = () => {
    if (!selectedTensionDossier || !selectedDossierRecord) return;
    try {
      const updated = appendTheologicalDossierVersion(savedDossierVersions, {
        tensionKey: selectedDossierRecord.reviewKey + '::' + selectedDossierRecord.id,
        tensionId: selectedDossierRecord.id,
        dossier: selectedTensionDossier
      }, {
        id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'dossier-' + Date.now().toString(36) + Math.random().toString(36).slice(2,8),
        savedAt: new Date().toISOString()
      });
      const created = updated[updated.length - 1];
      setSavedDossierVersions(updated);
      setSelectedSavedDossierId(created.id);
      setDossierNotice('Dossier version ' + created.versionNumber + ' saved in this browser.');
    } catch (error) {
      setDossierNotice(error instanceof Error ? error.message : 'The dossier version could not be saved.');
    }
  };

  const getCurrentArchiveUserId = async (): Promise<string> => {
    const response = await fetch('/api/config', { cache: 'no-store' });
    const config = await response.json().catch(() => ({}));
    if (!response.ok || !config.supabaseUrl || !config.supabaseAnonKey) {
      throw new Error(config.error || 'The signed-in IBS account could not be verified for workspace backup.');
    }
    const client = getIbsSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
    const result = await client.auth.getUser();
    if (result.error || !result.data.user?.id) {
      throw new Error('Sign in again before exporting or restoring an account-specific workspace archive.');
    }
    // Browser-local studies are read from the verified account's namespace.
    // Stop any archive action if the active browser namespace does not match the signed-in account.
    assertWorkspaceOwner(getWorkspaceStorage(), result.data.user.id);
    return result.data.user.id;
  };

  const readCurrentArchiveStores = (userId: string) => ({
    drafts: readPreviewDrafts(), scriptureMarkup: readPreviewMarkup(), wordMarkup: readPreviewWordMarkup(),
    markupColors, crossReferences: readPreviewCrossReferences(), evidence: readPreviewEvidence(),
    claimSynthesis: readClaimSynthesis(), doctrineReviews: readDoctrineReviews(),
    theologicalTensions: readTheologicalTensions(), dossierVersions: readTheologicalDossierVersions(), wordStudies,
    deletedStudies: listDeletedStudies(getWorkspaceStorage()),
    aiGuideConversations: listUserConversations(getWorkspaceStorage(), userId)
  });

  const downloadWorkspaceArchive = async () => {
    let objectUrl = '';
    let anchor: HTMLAnchorElement | null = null;
    try {
      const userId = await getCurrentArchiveUserId();
      const archive = buildWorkspaceArchive(readCurrentArchiveStores(userId), { exportedAt: new Date().toISOString(), ownerUserId: userId });
      const payload = JSON.stringify(archive, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      if (!blob.size) throw new Error('The workspace archive is empty.');
      objectUrl = URL.createObjectURL(blob);
      anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = 'ibs-workspace-archive-' + new Date().toISOString().slice(0, 10) + '.json';
      anchor.rel = 'noopener';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      anchor = null;
      const sizeKb = Math.max(1, Math.ceil(blob.size / 1024));
      setWorkspaceExportNotice('Archive download started · ' + Object.keys(WORKSPACE_ARCHIVE_STORES).length + ' data stores · ' + sizeKb + ' KB.');
      setArchiveNotice('Workspace archive download started. Check your browser Downloads folder. AI Guide conversations for the signed-in account are included.');
      setArchiveError('');
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
      objectUrl = '';
    } catch (error) {
      anchor?.remove();
      const message = error instanceof Error ? error.message : 'The workspace archive could not be created.';
      setWorkspaceExportNotice('Export failed: ' + message);
      setArchiveNotice('');
      setArchiveError(message);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  };

  const inspectArchiveFile = async (file: File | null) => {
    setArchiveFile(file);
    setArchivePreview(null);
    setArchiveReport(null);
    setArchiveDecisions({});
    setArchiveWarningsAcknowledged(false);
    setArchiveOwnerAcknowledged(false);
    setArchiveNotice('');
    setArchiveError('');
    if (!file) return;
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error('The archive exceeds the 25 MB import limit.');
      const userId = await getCurrentArchiveUserId();
      const validated = validateWorkspaceArchive(await file.text());
      if (validated.ownerUserId && validated.ownerUserId !== userId) {
        throw new Error('This archive belongs to a different IBS account. Sign in with the account that exported it. No local or cloud records have been changed.');
      }
      setArchiveOwnerAcknowledged(Boolean(validated.ownerUserId));
      const incomingConversations = (validated.stores.aiGuideConversations || []) as AiGuideConversationArchiveRecord[];
      if (incomingConversations.some(conversation => conversation.userId !== userId)) {
        throw new Error('This archive contains AI Study Guide conversations belonging to a different signed-in account. Sign in with the account that created the archive; no data has been changed.');
      }
      const report = planWorkspaceArchiveImport(validated, readCurrentArchiveStores(userId));
      setArchiveDecisions(Object.fromEntries(
        Object.entries(report).flatMap(([store, item]) =>
          item.conflicts.map(conflict => [store + ':' + conflict.id, 'keep'])
        )
      ) as Record<string, 'keep' | 'replace' | 'duplicate'>);
      setArchiveReport(report);
      setArchivePreview(validated);
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : 'The archive could not be validated.');
    }
  };

  const applyArchiveRestore = async () => {
    if (!archivePreview || !archiveReport || (archivePreview.warnings?.length && !archiveWarningsAcknowledged) || (!archivePreview.ownerUserId && !archiveOwnerAcknowledged)) return;
    setArchiveWorking(true);
    setArchiveError('');
    try {
      const userId = await getCurrentArchiveUserId();
      const incomingConversations = (archivePreview.stores.aiGuideConversations || []) as AiGuideConversationArchiveRecord[];
      if (incomingConversations.some(conversation => conversation.userId !== userId)) {
        throw new Error('The signed-in account changed after archive review. Re-open the archive preview using the correct account; nothing was restored.');
      }

      const workspaceOwner = assertWorkspaceOwner(getWorkspaceStorage(), userId);
      const currentStores = readCurrentArchiveStores(userId);
      const planned = applyWorkspaceArchiveImport(archivePreview, currentStores, archiveDecisions, archiveMode);
      const writes: Array<[string, string | null]> = Object.entries(archivePreview.stores).flatMap(([store]) => {
        if (store === 'aiGuideConversations') {
          const current = currentStores.aiGuideConversations as AiGuideConversationArchiveRecord[];
          const next = planned.aiGuideConversations as AiGuideConversationArchiveRecord[];
          const nextById = new Map(next.map(item => [item.id, item]));
          const allById = new Map([...current, ...next].map(item => [item.id, item]));
          return Array.from(allById.values()).map(item => {
            const retained = nextById.get(item.id);
            const key = conversationKey(item.userId, item.book, item.chapter, item.translation);
            return [key, retained ? JSON.stringify(retained.messages) : null] as [string, string | null];
          });
        }
        const key = WORKSPACE_ARCHIVE_STORES[store as keyof typeof WORKSPACE_ARCHIVE_STORES];
        if (!key) throw new Error('The archive contains an unsupported storage destination: ' + store + '.');
        return [[key, JSON.stringify(planned[store as keyof typeof planned])] as [string, string | null]];
      });

      if (workspaceOwner.isUnowned) writes.unshift([WORKSPACE_OWNER_STORAGE_KEY, userId]);
      persistWorkspaceArchiveWrites(getWorkspaceStorage(), writes);
      if (Object.hasOwn(planned, 'drafts')) setDraftsByPassage(planned.drafts as PreviewDrafts);
      if (Object.hasOwn(planned, 'scriptureMarkup')) setPreviewMarkup(planned.scriptureMarkup as ReturnType<typeof readPreviewMarkup>);
      if (Object.hasOwn(planned, 'wordMarkup')) setPreviewWordMarkup(planned.wordMarkup as ReturnType<typeof readPreviewWordMarkup>);
      if (Object.hasOwn(planned, 'markupColors')) setMarkupColors(previous => ({ ...previous, ...(planned.markupColors as Record<string, string>) }));
      if (Object.hasOwn(planned, 'crossReferences')) setPreviewCrossReferences(planned.crossReferences as PreviewCrossReference[]);
      if (Object.hasOwn(planned, 'evidence')) setEvidenceRecords(planned.evidence as EvidenceRecord[]);
      if (Object.hasOwn(planned, 'claimSynthesis')) setClaimSyntheses(planned.claimSynthesis as Record<string, ClaimSynthesis>);
      if (Object.hasOwn(planned, 'doctrineReviews')) setDoctrineReviews(planned.doctrineReviews as Record<string, DoctrineReview>);
      if (Object.hasOwn(planned, 'theologicalTensions')) setTheologicalTensions(planned.theologicalTensions as Record<string, TheologicalTension[]>);
      if (Object.hasOwn(planned, 'dossierVersions')) setSavedDossierVersions(planned.dossierVersions as TheologicalDossierVersion[]);
      if (Object.hasOwn(planned, 'wordStudies')) setWordStudies(planned.wordStudies as WordStudyRecord[]);
      if (Object.hasOwn(planned, 'deletedStudies')) setDeletedStudies(listDeletedStudies(getWorkspaceStorage()));
      if (Object.hasOwn(planned, 'aiGuideConversations')) window.dispatchEvent(new Event('ibs-ai-guide-conversations-updated'));
      if (Object.hasOwn(planned, 'drafts') || Object.hasOwn(planned, 'deletedStudies')) setLibraryAudit(null);
      setArchiveNotice('Archive restored successfully. Local records and any included AI Guide conversations were handled according to the selected conflict decisions.');
      setArchiveFile(null);
      setArchivePreview(null);
      setArchiveReport(null);
      setArchiveDecisions({});
      setArchiveWarningsAcknowledged(false);
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : 'The archive could not be restored.');
    } finally {
      setArchiveWorking(false);
    }
  };

  const downloadDossierArchive = () => {
    if (!savedDossierVersions.length) return;
    const content = exportTheologicalDossierArchive(savedDossierVersions, { exportedAt: new Date().toISOString() });
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'ibs-theological-dossier-archive-' + new Date().toISOString().slice(0,10) + '.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadDossierFile = (
    dossier: typeof selectedTensionDossier,
    format: 'json' | 'markdown',
    archiveVersion: TheologicalDossierVersion | null = selectedSavedDossierVersion
  ) => {
    if (!dossier) return;
    const stem = (dossier.studyPassage + '-' + dossier.doctrinalClaim)
      .toLocaleLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 70) || 'theological-research-dossier';
    const content = format === 'json'
      ? JSON.stringify(archiveVersion ? {
          archive: {
            id: archiveVersion.id,
            tensionKey: archiveVersion.tensionKey,
            tensionId: archiveVersion.tensionId,
            versionNumber: archiveVersion.versionNumber,
            savedAt: archiveVersion.savedAt
          },
          dossier
        } : dossier, null, 2)
      : exportTheologicalDossierMarkdown(dossier, archiveVersion ? {
          versionNumber: archiveVersion.versionNumber,
          savedAt: new Date(archiveVersion.savedAt).toLocaleString()
        } : {});
    const blob = new Blob([content], { type: format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = stem + (archiveVersion ? '-v' + archiveVersion.versionNumber : '') + (format === 'json' ? '.json' : '.md');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };


  const openTheologicalTension = (record: IndexedTheologicalTension) => {
    const [targetBook, chapterText] = record.studyKey.split('|');
    const targetChapter = Number(chapterText);
    const targetBookInfo = getBibleBook(targetBook);
    if (!targetBookInfo || !Number.isInteger(targetChapter) || targetChapter < 1 || targetChapter > targetBookInfo.chapters) return;
    setPendingTensionFocusId(record.id);
    setDraftsByPassage(previous => ({
      ...previous,
      [record.studyKey]: {
        ...emptyNotes,
        ...(previous[record.studyKey] || {}),
        activeStage: 'doctrine'
      }
    }));
    setBook(targetBook);
    setChapter(targetChapter);
    setStage('doctrine');
    setView('study');
  };

  const compareDoctrinePassages = async () => {
    const raw = doctrineCompareInput.split(/[;,\n]+/).map(value => value.trim()).filter(Boolean);
    const parsed = raw.map(parseStandardReference);
    const invalid = raw.filter((value,index) => !parsed[index]);
    if (!raw.length || invalid.length) {
      setDoctrineCompareStatus('error');
      setDoctrineCompareError(invalid.length ? 'Check these references: ' + invalid.join(', ') + '. Use formats such as John 1:1-5 or Romans 8.' : 'Enter at least one Scripture reference.');
      return;
    }
    const unique = [...new Map(parsed.filter(Boolean).map(item => [item!.book + '|' + item!.chapter + '|' + item!.verse + '|' + item!.endVerse, item!])).values()];
    if (unique.length > 8) {
      setDoctrineCompareStatus('error');
      setDoctrineCompareError('Compare up to eight references at a time so each passage can be examined carefully.');
      return;
    }
    setDoctrineCompareStatus('loading');
    setDoctrineCompareError('');
    try {
      const results = await Promise.all(unique.map(async reference => {
        const chapterData = await fetchBibleChapter(reference.book, reference.chapter, translation);
        const verses = chapterData.verses.filter(item => reference.verse === null || (item.number >= reference.verse! && item.number <= (reference.endVerse || reference.verse!)));
        const rows = await loadStandardCrossReferences('BSB', { book: reference.book, chapter: reference.chapter });
        const related = rows.filter(row => reference.verse === null || (row.verse >= reference.verse! && row.verse <= (reference.endVerse || reference.verse!)))
          .flatMap(row => row.references.map(item => item.label)).slice(0, 12);
        return { reference: reference.label, text: verses.map(item => item.number + '. ' + item.text).join(' '), related: [...new Set(related)], source: chapterData.source };
      }));
      setDoctrineCompareResults(results);
      setDoctrineCompareStatus('ready');
    } catch (error) {
      setDoctrineCompareStatus('error');
      setDoctrineCompareError(error instanceof Error ? error.message : 'Could not load one or more Scripture passages.');
    }
  };

  const appendVerseToStudy = (targetKey: string, targetStage: Stage = 'observe') => {
    if (!selectedVerseRecords.length) return;
    const [targetBook, targetChapterText] = targetKey.split('|');
    const targetChapter = Number(targetChapterText);
    const currentDraft = draftsByPassage[targetKey] || { observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe' as const };
    const existing = currentDraft[targetStage] || '';
    const additions = selectedVerseRecords.filter(item => !existing.includes(book + ' ' + chapter + ':' + item.number + ' — ' + translation));
    if (!additions.length) {
      setReaderNotice('The selected verses are already included in that study stage.');
      return;
    }
    const addition = additions.map(item => book + ' ' + chapter + ':' + item.number + ' — ' + translation + '\n' + item.text).join('\n\n');
    setDraftsByPassage(previous => {
      const current = { ...emptyNotes, ...(previous[targetKey] || currentDraft) };
      const withHistory = appendStudyNoteVersionSnapshot(current);
      const currentText = current[targetStage] || '';
      return {
        ...previous,
        [targetKey]: { ...withHistory, [targetStage]: currentText.trim() ? currentText + '\n\n' + addition : addition.trim(), activeStage: targetStage }
      };
    });
    setStage(targetStage);
    if (targetBook !== book || targetChapter !== chapter) {
      setBook(targetBook);
      setChapter(targetChapter);
    }
    setShowAddToStudy(false);
    setReaderNotice(additions.length + ' selected verse' + (additions.length === 1 ? '' : 's') + ' added to ' + targetBook + ' ' + targetChapter + ' · ' + targetStage + '.');
  };

  const setStudyFocusFromSelection = () => {
    if (!selectedVerseRecords.length) return;
    const verseNumbers = selectedVerseRecords.map(item => item.number);
    setDraftsByPassage(previous => {
      const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || emptyNotes) };
      return {
        ...previous,
        [passageDraftKey]: { ...currentDraft, studyVerseNumbers: verseNumbers }
      };
    });
    setShowFullChapterInStudy(false);
    setShowAddToStudy(false);
    setStage(notesByStage.activeStage || 'observe');
    setView('study');
    setReaderNotice(
      'Study focus saved: ' + book + ' ' + chapter + ':' + formatVerseReference(verseNumbers) +
      '. The full chapter remains available for context.'
    );
  };

  const editStudyFocusInReader = () => {
    if (!studyFocusVerseNumbers.length) return;
    setSelectedVerseNumbers(studyFocusVerseNumbers);
    verseSelectionAnchorRef.current = studyFocusVerseNumbers[studyFocusVerseNumbers.length - 1];
    setShowAddToStudy(false);
    setView('reader');
    setReaderNotice('Your saved study-focus verses are selected. Adjust the selection and set the focus again when ready.');
  };

  const clearStudyFocus = () => {
    setDraftsByPassage(previous => {
      const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || emptyNotes) };
      delete currentDraft.studyVerseNumbers;
      if (currentDraft.cloudMetadata && typeof currentDraft.cloudMetadata === 'object') {
        const cloudMetadata = { ...currentDraft.cloudMetadata };
        delete cloudMetadata.studyVerseNumbers;
        if (Object.keys(cloudMetadata).length) currentDraft.cloudMetadata = cloudMetadata;
        else delete currentDraft.cloudMetadata;
      }
      return { ...previous, [passageDraftKey]: currentDraft };
    });
    setShowFullChapterInStudy(false);
  };

  const saveVisualMarkup = (record: VisualMarkupRecord) => {
    setDraftsByPassage(previous => {
      const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || {}) };
      const withHistory = appendStudyNoteVersionSnapshot(currentDraft);
      const metadata = currentDraft.cloudMetadata && typeof currentDraft.cloudMetadata === 'object' && !Array.isArray(currentDraft.cloudMetadata) ? { ...currentDraft.cloudMetadata } : {};
      const markups = normalizeVisualMarkupRecords(metadata.visualMarkups);
      return { ...previous, [passageDraftKey]: { ...withHistory, activeStage: 'observe', cloudMetadata: { ...metadata, visualMarkups: [...markups, record].slice(-40) } } };
    });
    setStage('observe');
    setView('study');
    setReaderNotice('Visual markup saved to the Observation stage of ' + book + ' ' + chapter + '.');
  };

  const removeVisualMarkup = (markupId: string) => {
    setDraftsByPassage(previous => {
      const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || {}) };
      const withHistory = appendStudyNoteVersionSnapshot(currentDraft);
      const metadata = currentDraft.cloudMetadata && typeof currentDraft.cloudMetadata === 'object' && !Array.isArray(currentDraft.cloudMetadata) ? { ...currentDraft.cloudMetadata } : {};
      const markups = normalizeVisualMarkupRecords(metadata.visualMarkups).filter(item => item.id !== markupId);
      if (markups.length) metadata.visualMarkups = markups;
      else delete metadata.visualMarkups;
      return { ...previous, [passageDraftKey]: { ...withHistory, cloudMetadata: metadata } };
    });
  };

  const openVisualMarkupPassage = (record: VisualMarkupRecord) => {
    setBook(record.book);
    setChapter(record.chapter);
    setTranslation(record.translation);
    setView('reader');
    setReaderNotice('Opened ' + record.book + ' ' + record.chapter + ' for review of its saved visual markup.');
  };

  const addVerseAsObservation = () => {
    if (!selectedVerseRecords.length) return;
    const existing = notesByStage.observe || '';
    const additions = selectedVerseRecords.filter(item => !existing.includes(book + ' ' + chapter + ':' + item.number + ' — ' + translation));
    if (!additions.length) {
      setReaderNotice('The selected verses are already included in your observations.');
      return;
    }
    const addition = additions.map(item => '[' + observationCategory + '] ' + book + ' ' + chapter + ':' + item.number + ' — ' + translation + '\n' + item.text).join('\n\n');
    setDraftsByPassage(previous => {
      const current = { ...emptyNotes, ...(previous[passageDraftKey] || emptyNotes) };
      const withHistory = appendStudyNoteVersionSnapshot(current);
      const currentText = current.observe || '';
      return {
        ...previous,
        [passageDraftKey]: { ...withHistory, observe: currentText.trim() ? currentText + '\n\n' + addition : addition, activeStage: 'observe' }
      };
    });
    setStage('observe');
    setReaderNotice(additions.length + ' selected verse' + (additions.length === 1 ? '' : 's') + ' added to your Observation notes.');
  };

  const openVerseCrossReference = () => {
    if (selectedVerse === null) return;
    setReferenceSourceVerse(selectedVerse);
    setReferenceNotice('');
    setView('references');
  };

  const openReaderCrossReferences = async () => {
    if (!selectedVerseRecord) return;
    if (showReaderCrossReferences) { setShowReaderCrossReferences(false); return; }
    setShowReaderCrossReferences(true);
    setReaderCrossReferenceStatus('loading');
    try {
      const sourceTranslation = translation === 'KJV' ? 'KJV' : 'BSB';
      const rows = await loadStandardCrossReferences(sourceTranslation, { book, chapter });
      setReaderCrossReferenceRows(rows.filter(row => row.verse === selectedVerseRecord.number));
      setReaderCrossReferenceStatus('loaded');
    } catch {
      setReaderCrossReferenceStatus('error');
    }
  };

  const copySelectedVerse = async () => {
    if (!selectedVerseRecords.length) return;
    const text = formatCopiedVerses(book, chapter, translation, selectedVerseRecords);
    try {
      await navigator.clipboard.writeText(text);
      setReaderNotice('Verse copied.');
    } catch {
      setReaderNotice('Copy is unavailable in this browser. Select the verse text to copy it manually.');
    }
  };

  const handleCloudApply = useCallback((nextDrafts: PreviewDrafts, nextDeletedStudies: DeletedStudyEntry[]) => {
    setDraftsByPassageState(nextDrafts);
    setDeletedStudies(nextDeletedStudies);
    setLibraryAudit(null);
    setLibraryNotice('Cloud study records were merged successfully.');

    // If the browser's remembered reading position was soft-deleted, resume
    // the most recently updated active study restored from the account's cloud.
    const currentPassageWasDeleted = nextDeletedStudies.some(entry => entry.book === book && entry.chapter === chapter);
    if (currentPassageWasDeleted) {
      const latestActiveStudy = Object.entries(nextDrafts)
        .filter(([, draft]) => getPreviewWrittenStages(draft).length > 0)
        .sort((left, right) => {
          const leftTime = Date.parse(left[1].updatedAt || '') || 0;
          const rightTime = Date.parse(right[1].updatedAt || '') || 0;
          return rightTime - leftTime;
        })[0];
      if (latestActiveStudy) {
        const separator = latestActiveStudy[0].lastIndexOf('|');
        const latestBook = latestActiveStudy[0].slice(0, separator);
        const latestChapter = Number(latestActiveStudy[0].slice(separator + 1));
        if (getBibleBook(latestBook) && Number.isInteger(latestChapter) && latestChapter > 0) {
          const latestStage = latestActiveStudy[1].activeStage;
          setBook(latestBook);
          setChapter(latestChapter);
          if (latestStage === 'observe' || latestStage === 'interpret' || latestStage === 'doctrine' || latestStage === 'apply') {
            setStage(latestStage);
          } else {
            setStage('observe');
          }
          writeSavedPassage({ book: latestBook, chapter: latestChapter, translation });
        }
      }
    }
  }, [book, chapter, translation]);

  const openWorkspaceIntroduction = () => {
    setWorkspaceIntroductionStep(0);
    setShowWorkspaceIntroduction(true);
  };
  const closeWorkspaceIntroduction = () => {
    try { getWorkspaceStorage().setItem('ibs-workspace-introduction-completed-v1', 'completed'); } catch { /* Introduction remains manually available. */ }
    setShowWorkspaceIntroduction(false);
  };
  const activeWorkspaceIntroductionStep = WORKSPACE_INTRODUCTION_STEPS[workspaceIntroductionStep];

  useEffect(() => {
    if (!showWorkspaceIntroduction) return;
    const handleIntroductionEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeWorkspaceIntroduction();
    };
    window.addEventListener('keydown', handleIntroductionEscape);
    return () => window.removeEventListener('keydown', handleIntroductionEscape);
  }, [showWorkspaceIntroduction]);

  useEffect(() => {
    // Show the daily verse once per local calendar day, after the first-use guide
    // has been completed so the two dialogs never compete for attention.
    if (showWorkspaceIntroduction) return;
    const today = getLocalDateKey(new Date());
    try {
      if (getWorkspaceStorage().getItem(DAILY_VERSE_STORAGE_KEY) === today) return;
    } catch {
      // Still show the verse if browser storage is temporarily unavailable.
    }
    const reference = getDailyVerseReference(new Date());
    const controller = new AbortController();
    setDailyVerseDate(today);
    setDailyVerseReference(reference);
    setDailyVerseText('');
    setDailyVerseError('');
    setDailyVerseLoading(true);
    setDailyVerseOpen(true);
    fetchBibleChapter(reference.book, reference.chapter, 'BSB', { signal: controller.signal })
      .then(chapter => {
        const verse = chapter.verses.find(item => item.number === reference.verse);
        if (!verse) throw new Error('The selected verse was not returned by the BSB source.');
        setDailyVerseText(verse.text);
      })
      .catch(error => {
        if (!controller.signal.aborted) setDailyVerseError(error instanceof Error ? error.message : 'The verse could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setDailyVerseLoading(false);
      });
    return () => controller.abort();
  }, [showWorkspaceIntroduction]);

  const closeDailyVerse = () => {
    try {
      if (dailyVerseDate) getWorkspaceStorage().setItem(DAILY_VERSE_STORAGE_KEY, dailyVerseDate);
    } catch {
      // The dialog can still be closed; it may reappear if storage remains unavailable.
    }
    setDailyVerseOpen(false);
  };

  const openDailyVerseInReader = () => {
    if (!dailyVerseReference) return;
    const target = dailyVerseReference;
    closeDailyVerse();
    setSelectedTextMarkup(null);
    setShowAddToStudy(false);
    setShowReaderCrossReferences(false);
    setReaderNotice('Opening ' + target.book + ' ' + target.chapter + ':' + target.verse + ' in the Bible Reader…');
    referenceNavigationRef.current = {
      book: target.book,
      chapter: target.chapter,
      start: target.verse,
      end: target.verse
    };
    setBook(target.book);
    setChapter(target.chapter);
    setTranslation('BSB');
    if (book === target.book && chapter === target.chapter && translation === 'BSB') {
      if (bible && !loadingBible && bible.verses.some(verse => verse.number === target.verse)) {
        setSelectedVerseNumbers([target.verse]);
        verseSelectionAnchorRef.current = target.verse;
        referenceNavigationRef.current = null;
      } else if (!loadingBible) {
        setReaderReload(value => value + 1);
      }
    }
    setView('reader');
  };



  const storageCopy = getWorkspaceStorageCopy(storageProvider, cloudWorkspaceBound);

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">W</div><div><strong>IBS</strong><span>WORD OF LIFE</span></div></div>
      <nav className="sidebar-navigation" aria-label="Workspace navigation">
      <div className="workspace-label">WORKSPACE</div>
      <button className={view === 'overview' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('overview')}><Icon name="home"/>Overview</button>
      <button className={view === 'library' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('library')}><Icon name="library"/>Study library</button>
      <button className={view === 'search' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('search')}><Icon name="search"/>Search</button>
      <button className={view === 'reader' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('reader')}><Icon name="book"/>Bible reader</button>
      <button className={view === 'study' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('study')}><Icon name="library"/>Active study</button>
      {kerygmaAdminAccess && <>
        <div className="sidebar-divider"/>
        <div className="workspace-label">ADMINISTRATOR APPLICATIONS</div>
        <a className="nav-item kerygma-app-link" href="/sermon-preview/index.html"><Icon name="file-text"/>Kerygma · Sermon Studio</a>
      </>}
      <div className="sidebar-divider"/>
      <div className="workspace-label">RESEARCH</div>
      <button className={view === 'word-studies' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('word-studies')}><Icon name="search"/>Word studies<span className="nav-count">{wordStudies.length}</span></button>
      <button className={view === 'references' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('references')}><Icon name="panel"/>Cross-references<span className="nav-count">{previewCrossReferences.length}</span></button>
      <button className={view === 'tensions' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('tensions')}><Icon name="panel"/>Theological tensions<span className="nav-count">{indexedTheologicalTensions.length}</span></button>
      <button className={view === 'archive' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('archive')}><Icon name="file-text"/>Backup &amp; restore</button>
      <button className={view === 'dossiers' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('dossiers')}><Icon name="file-text"/>Research dossiers<span className="nav-count">{savedDossierVersions.length}</span></button>
      <button className={view === 'ai' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('ai')}><Icon name="spark"/>AI study guide</button>
      <div className="sidebar-divider"/>
      <div className="workspace-label">SUPPORT</div>
      <button className="nav-item workspace-intro-nav" type="button" onClick={openWorkspaceIntroduction}><Icon name="book"/>Workspace introduction</button>
      <button className={view === 'feedback' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => setView('feedback')}><Icon name="message-square"/>Test-user feedback</button>
      </nav>
      <div className="sidebar-account-area">
        <div className="workspace-label">ACCOUNT</div>
        <button className={view === 'account' ? 'nav-item sidebar-account-link active' : 'nav-item sidebar-account-link'} type="button" onClick={() => setView('account')}><Icon name="user-round"/>Account &amp; registration</button>
      </div>
      <div className="sidebar-bottom"><div className="avatar">J</div><div><strong>Study workspace</strong><span>{storageProvider === 'supabase' ? 'Approved test programme' : 'Isolated preview environment'}</span></div><button className="icon-button" aria-label="Settings" type="button" disabled><Icon name="settings"/></button></div>
    </aside>
    <main className="main-area">
      <header className="topbar">
        {view !== 'overview' && <button className="back-home-button" type="button" onClick={() => setView('overview')} aria-label="Back to start screen" title="Back to start screen"><Icon name="back"/><span>Home</span></button>}
        <div className="crumbs"><span>Workspace</span><Icon name="chevron"/><strong>{view === 'overview' ? 'Overview' : view === 'search' ? 'Search' : view === 'library' ? 'Study library' : view === 'word-studies' ? 'Word studies' : view === 'references' ? 'Cross-references' : view === 'tensions' ? 'Theological tensions' : view === 'archive' ? 'Backup & restore' : view === 'dossiers' ? 'Research dossiers' : view === 'dossier' ? 'Research dossier' : view === 'account' ? 'Account & registration' : view === 'feedback' ? 'Test-user feedback' : view === 'ai' ? 'AI Study Guide' : view === 'study' ? 'Active study' : book + ' ' + chapter}</strong></div>
        <div className="top-actions"><button className="soft-button" type="button" onClick={() => setView('search')} title="Search Scripture and saved study content"><Icon name="search"/> Search</button>{kerygmaAdminAccess && <button className="soft-button" type="button" onClick={() => window.location.assign('/sermon-preview/index.html')} title="Open Kerygma Expository Sermon Studio"><Icon name="file-text"/> Kerygma</button>}<CloudSyncPanel drafts={draftsByPassage} deletedStudies={deletedStudies} onOpenAccount={() => setView('account')} onWorkspaceBound={() => setCloudWorkspaceBound(true)} onStatusChange={setCloudSyncStatus} onApply={handleCloudApply}/><span className={'cloud-sync-live-status' + (cloudSyncStatus.toLowerCase().includes('paused') || cloudSyncStatus.toLowerCase().includes('stopped') ? ' is-error' : cloudSyncStatus.toLowerCase().includes('saving') || cloudSyncStatus.toLowerCase().includes('unsaved') ? ' is-pending' : '')} role="status" aria-live="polite" title={cloudSyncStatus}>{cloudSyncStatus}</span>{workspaceExportNotice && <span className="workspace-export-status" role="status">{workspaceExportNotice}</span>}<button className="soft-button workspace-export-button" type="button" onClick={downloadWorkspaceArchive} title="Download a validated version-2 archive of the supported browser-local research data">Export workspace</button><button className="soft-button topbar-ai-guide-button" type="button" onClick={() => setView('ai')} aria-label="Open AI Study Guide" title="Open the AI Study Guide"><Icon name="spark"/> AI Guide</button><button className="soft-button workspace-intro-trigger" type="button" onClick={openWorkspaceIntroduction} title="Open the IBS workspace introduction">Help / Introduction</button><button className="profile account-profile-link" type="button" onClick={() => setView('account')} aria-label="Open account and registration" title="Account and registration"><Icon name="user-round"/></button></div>
      </header>
      {view === 'archive' ? <section className="archive-workspace">
        <div className="archive-page-heading"><span className="eyebrow">PORTABILITY &amp; RECOVERY</span><h1>Backup &amp; restore</h1><p>Export or restore a saved IBS workspace archive. No data changes until you explicitly restore.</p></div>
        <section className="archive-card">
          <div><h2>Full workspace backup</h2><p>Studies and notes, Scripture and word markups, saved word studies, user cross-references, evidence, claim synthesis, doctrine reviews, theological tensions and dossier history.</p></div>
          <button type="button" className="primary-button" onClick={downloadWorkspaceArchive}>Download full archive</button>
          <button type="button" className="outline-button" onClick={downloadDossierArchive} disabled={!savedDossierVersions.length}>Download dossier-only archive</button>
        </section>
        <section className="archive-card">
          <div><h2>Restore from archive</h2><p>JSON only · Maximum 25 MB · Supports full workspace and existing dossier-only archives.</p></div>
          <label className="archive-file-picker">Choose archive file<input type="file" accept="application/json,.json" onChange={event => void inspectArchiveFile(event.target.files?.[0] || null)}/></label>
          {archiveFile && <p className="archive-file-name">{archiveFile.name} · {(archiveFile.size / 1024).toFixed(1)} KB</p>}
          {archiveError && <p className="archive-error" role="alert">{archiveError}</p>}
          {archivePreview && archiveReport && <>
            <div className="archive-preflight"><strong>Archive validated</strong><span>{archivePreview.kind === 'dossier' ? 'Dossier-only archive' : 'Full workspace archive'} · Version {archivePreview.archiveVersion}</span><span>Exported: {archivePreview.exportedAt ? new Date(archivePreview.exportedAt).toLocaleString() : 'Date not supplied'}</span></div>
            {!archivePreview.ownerUserId && <>
              <section className="archive-integrity-warnings" role="alert">
                <strong>Archive account owner is not recorded</strong>
                <p>This older archive does not identify the IBS account that exported it. Confirm that you are authorised to import its study and research data into the currently signed-in account. No data has been changed.</p>
              </section>
              <label className="archive-warning-ack">
                <input type="checkbox" checked={archiveOwnerAcknowledged} onChange={event => setArchiveOwnerAcknowledged(event.target.checked)}/>
                <span>I confirm that I own this legacy archive or am authorised to transfer its contents into this account.</span>
              </label>
            </>}
            {archivePreview.warnings?.length > 0 && <>
              <section className="archive-integrity-warnings" role="alert">
                <strong>Historical study-integrity warnings</strong>
                <p>The archive is structurally valid, but some saved history entries appear to duplicate notes from another passage. No data has been changed.</p>
                <ul>{archivePreview.warnings.map((warning, index) => <li key={warning.code + ':' + warning.passageKey + ':' + warning.historyId + ':' + index}>{warning.message}</li>)}</ul>
              </section>
              <label className="archive-warning-ack">
                <input type="checkbox" checked={archiveWarningsAcknowledged} onChange={event => setArchiveWarningsAcknowledged(event.target.checked)}/>
                <span>I have reviewed these historical integrity warnings and want to continue with the selected restore decisions.</span>
              </label>
            </>}
            <div className="archive-summary-table"><table><thead><tr><th>Data group</th><th>Incoming</th><th>New</th><th>Identical</th><th>Conflicts</th></tr></thead><tbody>{Object.entries(archiveReport).map(([store, report])=><tr key={store}><td>{store}</td><td>{report.incomingCount}</td><td>{report.newItems}</td><td>{report.identical}</td><td>{report.conflicting}</td></tr>)}</tbody></table></div>
            {Object.values(archiveReport).some(report=>report.conflicts.length>0) && <section className="archive-conflict-list"><h3>Conflicting records</h3>{Object.entries(archiveReport).flatMap(([store,report])=>report.conflicts.map(conflict=><div className="archive-conflict" key={store+':'+conflict.id}><span><strong>{store}</strong> · {conflict.description || conflict.id}</span><select aria-label={'Conflict handling for '+store+' '+conflict.id} value={archiveDecisions[store+':'+conflict.id] || 'keep'} onChange={event=>setArchiveDecisions(previous=>({...previous,[store+':'+conflict.id]:event.target.value as 'keep'|'replace'|'duplicate'}))}><option value="keep">Keep local copy</option><option value="replace">Replace with archive copy</option>{!['drafts', 'markupColors', 'claimSynthesis', 'doctrineReviews', 'deletedStudies', 'aiGuideConversations'].includes(store) && <option value="duplicate">Import a separate copy</option>}</select></div>))}</section>}
            <div className="archive-mode"><label>Restore strategy<select value={archiveMode} onChange={event=>setArchiveMode(event.target.value as 'merge'|'replace')}><option value="merge">Merge (recommended — keep local by default)</option><option value="replace">Replace imported data groups</option></select></label><p>Merge preserves unrelated records. Replace affects only groups in this archive and requires explicit duplicate decisions.</p></div>
            <button type="button" className="primary-button" onClick={applyArchiveRestore} disabled={archiveWorking || Boolean(archivePreview.warnings?.length && !archiveWarningsAcknowledged) || Boolean(!archivePreview.ownerUserId && !archiveOwnerAcknowledged)}>{archiveWorking?'Restoring…':'Restore validated archive'}</button>
          </>}
          {archiveNotice && <p className="archive-success" role="status">{archiveNotice}</p>}
        </section>
      </section> : null}
      {view === 'overview' ? <section className="dashboard-view">
        <div className="dashboard-hero">
          <div className="dashboard-hero-copy">
            <div className="dashboard-eyebrow">INDUCTIVE BIBLE STUDY · TEST WORKSPACE</div>
            <h1>Study the text.<br/><em>Follow the evidence.</em></h1>
            <p>A focused place to read Scripture, record observations, examine meaning, establish doctrine and respond faithfully.</p>
            <div className="dashboard-actions">
              <button className="dashboard-primary" type="button" onClick={() => setView('reader')}>Open Bible reader <Icon name="chevron"/></button>
              <button className="dashboard-secondary" type="button" onClick={() => setView('library')}>Browse study library</button>
            </div>
          </div>
          <aside className="dashboard-passage-card">
            <span className="dashboard-card-kicker">LAST OPENED PASSAGE</span>
            <strong>{book} {chapter}</strong>
            <span>{translation} · Your reading position is saved in this browser</span>
            <button type="button" onClick={() => setView('reader')}>Continue reading <Icon name="chevron"/></button>
          </aside>
        </div>

        <div className="dashboard-stat-grid" aria-label="Study workspace summary">
          <article className="dashboard-stat"><span>Studies</span><strong>{dashboardStats.studyCount}</strong><small>Passages in this workspace</small></article>
          <article className="dashboard-stat"><span>Stage notes</span><strong>{dashboardStats.stageNoteCount}</strong><small>Across the four study stages</small></article>
          <article className="dashboard-stat"><span>Words recorded</span><strong>{dashboardStats.wordCount.toLocaleString()}</strong><small>In saved study notes</small></article>
          <article className="dashboard-stat stage-stat">
            <span>Stage coverage</span>
            <div className="dashboard-stage-counts">
              {stages.map(item => <div key={item.id}><b>{dashboardStats.stageCounts[item.id]}</b><small>{item.label}</small></div>)}
            </div>
          </article>
        </div>

        <section className="dashboard-studies">
          <div className="dashboard-section-heading">
            <div><span className="eyebrow">YOUR WORKSPACE</span><h2>{storageCopy.sectionTitle}</h2><p>{storageCopy.sectionDescription}</p></div>
            <button className="dashboard-link" type="button" onClick={() => setView('library')}>View study library <Icon name="chevron"/></button>
          </div>
          {allPreviewLibraryEntries.length > 0 ? <div className="dashboard-draft-grid">
            {allPreviewLibraryEntries.slice(0, 3).map(entry => <article className="dashboard-draft-card" key={entry.book + '|' + entry.chapter}>
              <div className="dashboard-draft-top"><span>{storageCopy.studyCardLabel}</span><span>{entry.stageCount === 0 ? 'Not started' : entry.wordCount + ' words'}</span></div>
              <h3>{entry.book} {entry.chapter}</h3>
              <p>{entry.stageCount === 0 ? 'No notes yet · Begin in Observe' : entry.stageCount + ' of 4 stages with notes · Continue in ' + (stages.find(item => item.id === entry.activeStage)?.label || 'Observe')}</p>
              <div className="dashboard-draft-chips">{entry.writtenStages.length ? entry.writtenStages.map(item => <span key={item}>{stages.find(candidate => candidate.id === item)?.label}</span>) : <span>Not started</span>}</div>
              <button type="button" onClick={() => resumePreviewDraft(entry)}>{entry.stageCount === 0 ? 'Start study' : 'Open study workspace'} <Icon name="chevron"/></button>
            </article>)}
          </div> : <div className="dashboard-empty">
            <div className="dashboard-empty-mark"><Icon name="book"/></div>
            <div><h3>Begin your first study</h3><p>Choose a passage in the Bible reader and start recording notes. Your study will appear here as soon as you write in a study stage.</p></div>
            <button type="button" onClick={() => setView('reader')}>Choose a passage <Icon name="chevron"/></button>
          </div>}
        </section>
        <p className="dashboard-preview-note"><strong>Study storage:</strong> {storageCopy.dashboardNote}</p>
      </section> : view === 'search' ? <GlobalSearchPage
        drafts={draftsByPassage}
        wordStudies={wordStudies}
        initialTranslation={translation}
        onOpenVerse={(targetBook, targetChapter, targetVerse, targetTranslation) => {
          if (targetBook !== book || targetChapter !== chapter || targetTranslation !== translation) {
            referenceNavigationRef.current = { book: targetBook, chapter: targetChapter, start: targetVerse, end: targetVerse };
            setBook(targetBook);
            setChapter(targetChapter);
            setTranslation(targetTranslation);
          } else {
            setSelectedVerseNumbers([targetVerse]);
          }
          setView('reader');
        }}
        onOpenStudy={(targetBook, targetChapter, targetStage) => {
          setBook(targetBook);
          setChapter(targetChapter);
          setStage(targetStage);
          setView('study');
        }}
      /> : view === 'library' ? <section className="library-view">
        <div className="library-header"><div><div className="eyebrow">{storageCopy.sectionEyebrow}</div><h1>Study library</h1><p>{storageCopy.libraryDescription}</p></div><button className="outline-button" type="button" onClick={() => setView('reader')}>Return to Scripture</button></div>
        <div className="library-recovery-tabs" role="tablist" aria-label="Study library sections">
          <button type="button" role="tab" aria-selected={librarySection === 'active'} className={librarySection === 'active' ? 'active' : ''} onClick={() => {setLibrarySection('active');setLibraryNotice('');}}>Active studies <span>{allPreviewLibraryEntries.length}</span></button>
          <button type="button" role="tab" aria-selected={librarySection === 'deleted'} className={librarySection === 'deleted' ? 'active' : ''} onClick={() => {setLibrarySection('deleted');try {setDeletedStudies(listDeletedStudies(getWorkspaceStorage()));setLibraryNotice('');} catch(error) {setLibraryNotice(error instanceof Error ? error.message : 'Recently Deleted could not be read.');}}}>Recently Deleted <span>{deletedStudies.length}</span></button>
        </div>
        {libraryNotice && <p className="library-recovery-notice" role="status">{libraryNotice}</p>}
        <section className="library-integrity-panel" aria-label="Workspace data integrity">
          <div className="library-integrity-heading">
            <div><strong>Workspace integrity</strong><p>Check the active Study Library and Recently Deleted stores for damaged or incomplete records. This check is read-only and never changes your data.</p></div>
            <button className="outline-button" type="button" onClick={() => {
              try {
                setLibraryAudit(auditStudyRecoveryState(getWorkspaceStorage()));
                setLibraryNotice('');
              } catch (error) {
                setLibraryNotice(error instanceof Error ? error.message : 'The integrity check could not run.');
              }
            }}>Run integrity check</button>
          </div>
          {libraryAudit && <div className="library-integrity-report">
            <div className="library-integrity-summary">
              <div><span className="eyebrow">RESULT</span><strong className={'library-integrity-status ' + libraryAudit.status}>{libraryAudit.status === 'healthy' ? 'No issues found' : libraryAudit.status === 'review' ? 'Review recommended' : libraryAudit.status === 'unreadable' ? 'Store could not be read' : 'Attention required'}</strong></div>
              <div><span className="eyebrow">ACTIVE</span><strong>{libraryAudit.activeStudyCount}</strong></div>
              <div><span className="eyebrow">RECENTLY DELETED</span><strong>{libraryAudit.deletedStudyCount}</strong></div>
              <div><span className="eyebrow">ISSUES</span><strong>{libraryAudit.issueCount} · {libraryAudit.errorCount} errors · {libraryAudit.warningCount} warnings</strong></div>
            </div>
            <p className="library-integrity-timestamp">Inspected {new Date(libraryAudit.inspectedAt).toLocaleString()} · Read-only audit</p>
            {libraryAudit.issues.length === 0 ? <p className="library-integrity-empty">The two recovery stores passed the available structural checks. Keep regular workspace exports; this check does not verify records in other research stores or external backups.</p> : <div className="library-integrity-issues">
              {libraryAudit.issues.slice(0, 20).map((issue, index) => <article className="library-integrity-issue" key={issue.code + ':' + issue.location + ':' + index}>
                <div><span className={'library-integrity-severity ' + issue.severity}>{issue.severity}</span><strong>{issue.store} · {issue.location}</strong></div>
                <p>{issue.message}</p><small>{issue.recommendedAction}</small>
              </article>)}
              {libraryAudit.issues.length > 20 && <p className="library-integrity-more">Showing the first 20 of {libraryAudit.issues.length} reported issues.</p>}
              <p className="library-integrity-caution">No automatic repair has been attempted. Export the workspace and review each issue before making changes.</p>
            </div>}
          </div>}
        </section>
        {librarySection === 'active' ? <>
          <div className="library-toolbar"><div className="library-result-count"><strong>{allPreviewLibraryEntries.length}</strong> {allPreviewLibraryEntries.length === 1 ? 'study' : 'studies'}</div><input className="library-search" type="search" value={libraryQuery} onChange={event => setLibraryQuery(event.target.value)} placeholder="Search passage, stage or notes…" aria-label="Search preview studies"/></div>
          {visiblePreviewLibraryEntries.length > 0 ? <div className="preview-study-list">
            {visiblePreviewLibraryEntries.map(entry => {
              const searchQuery = libraryQuery.trim().toLocaleLowerCase();
              const searchMatches = searchQuery
                ? getPreviewStageSearchMatches(entry.searchTextByStage, searchQuery)
                : [];
              return <article className="preview-study-card" key={entry.book + '|' + entry.chapter}>
                <div className="preview-study-content"><div className="preview-study-meta"><span className="tag">{storageCopy.studyCardLabel}</span><span>{entry.stageCount === 0 ? 'New draft' : entry.wordCount + ' words'}</span></div><h2>{entry.book} {entry.chapter}</h2><p className="preview-study-progress">{entry.stageCount === 0 ? 'No notes recorded yet · Ready to begin in Observe' : entry.stageCount + ' of 4 stages have notes · Current stage: ' + (stages.find(item => item.id === entry.activeStage)?.label || 'Observe')}</p><p className="preview-study-excerpt">{entry.preview || 'This passage is saved as a draft, but no study notes have been recorded yet.'}</p>
                  {searchMatches.length > 0 && <>
                    <p className="preview-study-search-match"><strong>Search matched in:</strong> {searchMatches.map(match => stages.find(item => item.id === match.stage)?.label || match.stage).join(', ')}</p>
                    <div className="preview-study-search-excerpts" aria-label="Matching note excerpts">
                      {searchMatches.map(match => {
                        const stageLabel = stages.find(item => item.id === match.stage)?.label || match.stage;
                        return <div className="preview-study-search-excerpt-row" key={match.stage}>
                          <p className="preview-study-search-excerpt">
                            <strong>{stageLabel} excerpt:</strong>{' '}
                            {match.hasLeadingEllipsis ? '…' : ''}
                            {match.excerpt.slice(0, match.matchStart)}
                            <mark className="preview-search-highlight">{match.excerpt.slice(match.matchStart, match.matchEnd)}</mark>
                            {match.excerpt.slice(match.matchEnd)}
                            {match.hasTrailingEllipsis ? '…' : ''}
                          </p>
                          <button className="preview-search-open-stage" type="button" onClick={() => openPreviewDraftStage(entry, match.stage)}>
                            Open {stageLabel} <Icon name="chevron"/>
                          </button>
                        </div>;
                      })}
                    </div>
                  </>}
                  <div className="preview-stage-chips">{entry.writtenStages.length ? entry.writtenStages.map(item => <span key={item}>{stages.find(candidate => candidate.id === item)?.label}</span>) : <span>Not started</span>}</div></div>
                <div className="preview-study-actions"><button className="primary-button preview-resume" type="button" onClick={() => resumePreviewDraft(entry)}>{entry.stageCount === 0 ? 'Start study' : 'Resume study'} <Icon name="chevron"/></button><button className="outline-button" type="button" onClick={() => deletePreviewDraft(entry)}>Move to Recently Deleted</button></div>
              </article>;
            })}
          </div> : <div className="library-empty"><div className="library-empty-mark"><Icon name="library"/></div><h2>{allPreviewLibraryEntries.length ? 'No matching studies' : 'Your study workspace is ready'}</h2><p>{allPreviewLibraryEntries.length ? 'Try a different passage, stage or note keyword.' : 'Choose a Bible passage and begin recording notes. Your studies will appear here automatically as you work.'}</p>{allPreviewLibraryEntries.length ? <button className="text-button" type="button" onClick={() => setLibraryQuery('')}>Clear search</button> : <button className="primary-button" type="button" onClick={() => setView('reader')}>Open Bible reader <Icon name="chevron"/></button>}</div>}
        </> : <section className="recently-deleted-list" aria-label="Recently deleted studies">
          <div className="recently-deleted-intro"><div><h2>Recently Deleted</h2><p>Deleted studies remain here until you restore them or permanently remove them. Their original passage and all four note stages are preserved.</p></div></div>
          {deletedStudies.length ? deletedStudies.map(entry => <article className="preview-study-card recently-deleted-card" key={entry.id}>
            <div className="preview-study-content"><div className="preview-study-meta"><span className="tag">DELETED PREVIEW STUDY</span><span>Deleted {new Date(entry.deletedAt).toLocaleString()}</span></div><h2>{entry.book} {entry.chapter}</h2><p className="preview-study-progress">{['observe','interpret','doctrine','apply'].filter(stage => typeof entry.record[stage] === 'string' && String(entry.record[stage]).trim()).length} of 4 stages contain notes · Active stage: {stages.find(item => item.id === entry.record.activeStage)?.label || 'Observe'}</p><p className="preview-study-excerpt">{['observe','interpret','doctrine','apply'].map(stage => typeof entry.record[stage] === 'string' ? String(entry.record[stage]) : '').find(value => value.trim())?.trim().slice(0,220) || 'This study contains no stage notes.'}</p></div>
            <div className="preview-study-actions"><button className="primary-button" type="button" onClick={() => restorePreviewDraft(entry.id)}>Restore study</button><button className="outline-button danger-button" type="button" disabled={cloudWorkspaceBound} title={cloudWorkspaceBound ? 'Permanent deletion is not yet supported for cloud-linked studies.' : 'Permanently delete this browser-only study'} onClick={() => permanentlyDeletePreviewDraft(entry.id,entry.book,entry.chapter)}>Permanently delete</button></div>
          </article>) : <div className="library-empty"><div className="library-empty-mark"><Icon name="library"/></div><h2>Nothing in Recently Deleted</h2><p>When you remove a study from the library, it will appear here so that it can be restored.</p></div>}
        </section>}
        <p className="library-recovery-footnote">{cloudWorkspaceBound ? 'Cloud-connected workspace: active and recently deleted study records sync to ' + (storageProvider === 'supabase' ? 'the production Supabase database' : storageProvider === 'azure_sql' ? 'the isolated Azure SQL evaluation database' : 'the configured cloud database') + '. Restore is available; permanent deletion of cloud records is not yet supported. The full workspace backup still includes Recently Deleted items.' : 'Storage: active and recently deleted studies are stored in this browser until cloud synchronisation is connected. The full workspace backup includes Recently Deleted items.'}</p>
      </section> : view === 'account' ? <AccountPage onFeedback={() => setView('feedback')}/> : view === 'feedback' ? <FeedbackPage/> : view === 'ai' ? <AiStudyGuidePage book={book} chapter={chapter} translation={translation} stage={stage} passageReference={activeStudyPassage} selectedVerses={hasStudyFocus ? studyFocusVerseNumbers : []} passageText={(hasStudyFocus ? studyFocusVerses : (bible?.verses || [])).map(verse => verse.number + '. ' + verse.text).join('\\n')} notes={note} onStageChange={changeStage}/> : view === 'word-studies' ? <section className="word-studies-view">
        <div className="library-header"><div><div className="eyebrow">RESEARCH · ORIGINAL-LANGUAGE WORD STUDIES</div><h1>Word studies</h1><p>Save source-backed Strong’s entries and their occurrence-level morphology so you can search, revisit and annotate them alongside passage research. A lexical gloss is not, by itself, an interpretation of how a word functions in context.</p></div><button className="outline-button" type="button" onClick={() => setView('reader')}>Open Bible reader</button></div>
        {wordStudyNotice && <p className="library-recovery-notice" role="status">{wordStudyNotice}</p>}
        <div className="library-toolbar"><div className="library-result-count"><strong>{visibleWordStudies.length}</strong> of {wordStudies.length} saved {wordStudies.length === 1 ? 'word study' : 'word studies'}</div><input className="library-search" type="search" value={wordStudyQuery} onChange={event => setWordStudyQuery(event.target.value)} placeholder="Search Strong’s ID, lemma, passage, parsing or notes…" aria-label="Search saved word studies"/></div>
        {visibleWordStudies.length ? <div className="word-study-results">{visibleWordStudies.map(record => <article className="word-study-card" key={record.id}>
          <div className="word-study-card-heading"><div><span className="word-study-id">{record.strongsId}</span><span className="word-study-reference">{record.reference.book} {record.reference.chapter}:{record.reference.verse} · {record.reference.translation}</span><h2>{record.lemma} <span>{record.transliteration}</span></h2><p>{record.englishWord} · {record.partOfSpeech || 'Part of speech not supplied'}</p></div><div className="word-study-card-actions"><button type="button" className="primary-button" onClick={() => openSavedWordStudyPassage(record)}>Open verse</button><button type="button" className="outline-button" onClick={() => attachSavedWordStudyEvidence(record)}>Attach to evidence</button><button type="button" className="text-button" onClick={() => removeWordStudy(record)}>Remove</button></div></div>
          <div className="word-study-detail-grid"><div><span className="eyebrow">LEXICON GLOSS</span><p>{record.gloss || 'No gloss supplied by source.'}</p>{record.senses.map((sense,index)=><div className="word-study-sense" key={index}><strong>{sense.gloss}</strong><p>{sense.definition}</p></div>)}</div><div><span className="eyebrow">OCCURRENCE MORPHOLOGY</span><p>{record.originalText || 'Original form not supplied'} · {record.language}</p><strong>{record.parsingFull || record.parsing || 'No parsing supplied by source'}</strong></div></div>
          {record.verseText && <blockquote className="word-study-verse">“{record.verseText}”</blockquote>}
          <label className="word-study-notes">Researcher’s contextual notes<textarea defaultValue={record.notes} onChange={event => updateWordStudyNotes(record.id,event.target.value)} onBlur={event => updateWordStudyNotes(record.id,event.currentTarget.value,true)} placeholder="Record how this word functions in this occurrence. Distinguish observation from lexical possibility and interpretation." rows={3}/></label>
          <div className="word-study-source"><a href={record.sourceUrl} target="_blank" rel="noopener noreferrer">{record.source} · Open source record</a><span>Saved {new Date(record.createdAt).toLocaleString()}</span></div>
        </article>)}</div> : <div className="library-empty"><div className="library-empty-mark"><Icon name="search"/></div><h2>{wordStudies.length ? 'No matching word studies' : 'Build your word-study collection'}</h2><p>{wordStudies.length ? 'Try searching by Strong’s ID, lemma, Scripture reference, morphology or your notes.' : 'In the Bible reader, enable Strong’s annotations, select a tagged word, inspect its lexicon entry and morphology, then choose “Save to Word Studies”. Your saved entries will be searchable here.'}</p>{wordStudies.length > 0 ? <button className="text-button" type="button" onClick={() => setWordStudyQuery('')}>Clear search</button> : <button className="primary-button" type="button" onClick={() => { setShowStrongs(true); setView('reader'); }}>Open Bible reader <Icon name="chevron"/></button>}</div>}
      </section> : view === 'references' ? <section className="references-view">
        <div className="library-header"><div><div className="eyebrow">RESEARCH · PASSAGE CONNECTIONS</div><h1>Cross-references</h1><p>Explore standard Scripture connections alongside the links you have recorded in your own studies.</p></div><button className="outline-button" type="button" onClick={() => setView('reader')}>Return to Scripture</button></div>
        
        <section className="reference-list-card standard-reference-card">
          <div className="reference-list-heading"><div><span className="eyebrow">STANDARD BIBLE REFERENCES · {translation === 'KJV' ? 'KJV' : 'BSB'} ANCHORS</span><h2>{book} {chapter}</h2></div><strong>{standardReferencesStatus === 'loaded' ? standardCrossReferences.length : '—'}</strong></div>
          {standardReferencesStatus === 'loading' ? <p className="reference-help">Loading the licensed standard cross-reference collection…</p> : standardReferencesStatus === 'error' ? <p className="reference-help" role="alert">{standardReferencesError} You can still use your saved study links below.</p> : standardCrossReferences.length ? <div className="reference-list">{standardCrossReferences.map(row => <article className="reference-item" key={row.id}><div className="reference-pair"><strong>{row.book} {row.chapter}:{row.verse}</strong><span>{row.anchor}</span></div><div className="standard-reference-links">{row.references.map((ref,index)=>{
            const previewKey=row.id+'-'+index;
            const isPreviewOpen=referencePreview?.key===previewKey;
            const previewReference={key:previewKey,book:ref.book,chapter:ref.chapter,verse:ref.verse,endVerse:ref.endVerse};
            const openPreview=()=>setReferencePreview(previewReference);
            const closePreview=()=>setReferencePreview(current=>current?.key===previewKey?null:current);
            return <span className="standard-reference-action" key={previewKey} onMouseLeave={closePreview} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))closePreview();}}>
              <button type="button" className={isPreviewOpen?'standard-reference-link active':''} aria-expanded={isPreviewOpen} aria-haspopup="true" onMouseEnter={openPreview} onFocus={openPreview} onClick={openPreview} title={'Hover to preview '+ref.label+' · Select to open in Scripture Reader'}>{ref.label}</button>
              <button type="button" className="reference-attach-button" onClick={()=>attachStandardCrossReference(row,ref)} aria-label={'Attach '+row.book+' '+row.chapter+':'+row.verse+' to '+ref.label+' as evidence'} title="Attach this reference pair to Evidence Manager">＋ Evidence</button>
              {isPreviewOpen && <div className="reference-verse-popover" role="region" aria-label={'Scripture preview of '+referencePreview.book+' '+referencePreview.chapter}>
                <div className="reference-verse-popover-heading"><div><span className="eyebrow">SCRIPTURE PREVIEW · {translation}</span><strong>{referencePreview.book} {referencePreview.chapter}{referencePreview.verse ? ':'+referencePreview.verse+(referencePreview.endVerse && referencePreview.endVerse!==referencePreview.verse?'-'+referencePreview.endVerse:'') : ''}</strong></div><button type="button" className="tool-button" onClick={closePreview} aria-label="Close verse preview">×</button></div>
                {referencePreviewStatus==='loading' && <p className="reference-preview-status" role="status">Loading Scripture…</p>}
                {referencePreviewStatus==='error' && <p className="reference-preview-error" role="alert">{referencePreviewError}</p>}
                {referencePreviewStatus==='loaded' && referencePreviewBible && <div className="reference-preview-verses">{referencePreviewBible.verses.filter(item=>referencePreview.verse===null || (item.number>=referencePreview.verse && item.number<=(referencePreview.endVerse || referencePreview.verse))).map(item=><button type="button" className="reference-preview-verse" key={item.number} onClick={()=>{if(book===referencePreview.book&&chapter===referencePreview.chapter){setSelectedVerseNumbers([item.number]);verseSelectionAnchorRef.current=item.number;}else{referenceNavigationRef.current={book:referencePreview.book,chapter:referencePreview.chapter,start:item.number,end:item.number};setBook(referencePreview.book);setChapter(referencePreview.chapter);}setView('reader');setReferencePreview(null);}}><span>{item.number}</span><span>{item.text}</span><span className="reference-preview-open">Open <Icon name="chevron"/></span></button>)}</div>}
                {referencePreviewStatus==='loaded' && <p className="reference-preview-hint">Select a verse to open it in the Bible Reader.</p>}
              </div>}
            </span>;
          })}</div><div className="reference-item-footer"><span>STANDARD REFERENCE · {STANDARD_XREF_SOURCE.name}</span></div></article>)}</div> : <div className="library-empty"><h2>No standard references listed for this chapter</h2><p>Try a different chapter or translation.</p></div>}
          <p className="reference-storage-note">Source: {STANDARD_XREF_SOURCE.attribution} <a href={STANDARD_XREF_SOURCE.url} target="_blank" rel="noreferrer">Dataset and licence details</a>.</p>
        </section>
        <div className="reference-workspace">
          <section className="reference-form-card"><span className="tag">CREATE A PASSAGE LINK</span><h2>Connect two passages</h2><p className="reference-help">The source passage is taken from your current Bible Reader location.</p>
            <div className="reference-source"><span>FROM</span><strong>{book} {chapter}</strong><label htmlFor="reference-source-verse">Verse (optional)</label><input id="reference-source-verse" type="number" min="1" max="300" value={referenceSourceVerse} onChange={event => setReferenceSourceVerse(event.target.value ? Number(event.target.value) : '')} placeholder="Whole chapter"/></div>
            <div className="reference-target"><span>TO</span><label htmlFor="reference-target-book">Book</label><select id="reference-target-book" className="reading-select" value={referenceTargetBook} onChange={event => {setReferenceTargetBook(event.target.value);setReferenceTargetChapter(1);}}>{BIBLE_BOOKS.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select><label htmlFor="reference-target-chapter">Chapter</label><select id="reference-target-chapter" className="reading-select" value={referenceTargetChapter} onChange={event => setReferenceTargetChapter(Number(event.target.value))}>{Array.from({length:getBibleBook(referenceTargetBook)?.chapters || 1},(_,index)=>index+1).map(value=><option key={value} value={value}>{value}</option>)}</select><label htmlFor="reference-target-verse">Verse (optional)</label><input id="reference-target-verse" type="number" min="1" max="300" value={referenceTargetVerse} onChange={event => setReferenceTargetVerse(event.target.value ? Number(event.target.value) : '')} placeholder="Whole chapter"/></div>
            <label className="reference-note-label" htmlFor="reference-note">Why are these passages connected? (optional)</label><textarea id="reference-note" value={referenceNote} onChange={event=>setReferenceNote(event.target.value)} maxLength={1200} placeholder="Record the shared theme, quotation, parallel, fulfilment or other textual connection…"/>
            <button className="primary-button" type="button" onClick={()=>{const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'ref-' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);const created = addPreviewCrossReference(previewCrossReferences,{id,sourceBook:book,sourceChapter:chapter,sourceVerse:referenceSourceVerse || null,targetBook:referenceTargetBook,targetChapter:referenceTargetChapter,targetVerse:referenceTargetVerse || null,note:referenceNote.trim(),createdAt:new Date().toISOString()});if(created.length === previewCrossReferences.length){setReferenceNotice('This reference could not be saved. Check the passage details.');return;}setPreviewCrossReferences(created);setReferenceSourceVerse('');setReferenceTargetVerse('');setReferenceNote('');setReferenceNotice('Passage connection saved in this browser preview.');}}>Save cross-reference</button><p className="reference-storage-note" role="status">{referenceNotice || 'Saved locally in this browser preview only.'}</p>
          </section>
          <section className="reference-list-card"><div className="reference-list-heading"><div><span className="eyebrow">YOUR RESEARCH</span><h2>Saved connections</h2></div><strong>{previewCrossReferences.length}</strong></div>
            {previewCrossReferences.length ? <div className="reference-list">{previewCrossReferences.map(item=>{const names=formatCrossReference(item);return <article className="reference-item" key={item.id}><div className="reference-pair"><button type="button" onClick={()=>{setBook(item.sourceBook);setChapter(item.sourceChapter);setView('reader');}}>{names.source}</button><span aria-hidden="true">↔</span><button type="button" onClick={()=>{setBook(item.targetBook);setChapter(item.targetChapter);setView('reader');}}>{names.target}</button></div>{item.note ? <p>{item.note}</p> : <p className="reference-muted">No connection note recorded.</p>}<div className="reference-item-footer"><span>USER-CREATED PREVIEW REFERENCE</span><div className="reference-item-actions"><button type="button" className="text-button" onClick={()=>attachUserCrossReference(item)}>＋ Attach evidence</button><button type="button" className="text-button" onClick={()=>setPreviewCrossReferences(previous=>deletePreviewCrossReference(previous,item.id))}>Remove</button></div></div></article>})}</div> : <div className="library-empty"><div className="library-empty-mark"><Icon name="panel"/></div><h2>No saved connections yet</h2><p>Create a link between the current passage and another Scripture reference. You can return to either passage from your saved list.</p><button className="primary-button" type="button" onClick={()=>setView('reader')}>Open Bible reader <Icon name="chevron"/></button></div>}
          </section>
        </div><p className="reference-disclaimer">Standard references and user-created study connections are shown separately. Standard references are sourced from the licensed Treasury of Scripture Knowledge dataset; your own links remain local to this browser preview.</p>
      </section> : view === 'tensions' ? <section className="tensions-overview-view">
        <div className="library-header"><div><div className="eyebrow">RESEARCH · THEOLOGICAL CONSISTENCY</div><h1>Theological Tension Register</h1><p>Review apparent tensions recorded across your preview studies. This register organises researcher assessments; it does not decide whether passages agree or contradict.</p></div><button className="outline-button" type="button" onClick={() => setView('study')}>Return to active study</button></div>
        <div className="tension-overview-stat-grid" aria-label="Tension register summary">
          <article><span>Total records</span><strong>{indexedTheologicalTensions.length}</strong><small>Across saved preview studies</small></article>
          <article><span>Open / under review</span><strong>{tensionOpenCount}</strong><small>Still requiring examination</small></article>
          <article><span>Unresolved assessments</span><strong>{tensionUnresolvedCount}</strong><small>Includes perceived contradictions</small></article>
          <article><span>Resolved by researcher</span><strong>{tensionResolvedCount}</strong><small>Recorded researcher judgement</small></article>
        </div>
        <div className="tension-overview-toolbar">
          <label className="tension-overview-search">Search register<input type="search" value={tensionSearch} onChange={event=>setTensionSearch(event.target.value)} placeholder="Search passage, claim, issue or analysis…"/></label>
          <label>Research assessment<select value={tensionAssessmentFilter} onChange={event=>setTensionAssessmentFilter(event.target.value as typeof tensionAssessmentFilter)}>
            <option value="all">All assessments</option>
            <option value="unclassified">Not yet classified</option>
            <option value="apparent_tension">Apparent tension</option>
            <option value="complementary">Complementary perspectives</option>
            <option value="unresolved">Unresolved relationship</option>
            <option value="perceived_contradiction">Perceived contradiction</option>
          </select></label>
          <label>Research status<select value={tensionStatusFilter} onChange={event=>setTensionStatusFilter(event.target.value as typeof tensionStatusFilter)}>
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="under_review">Under review</option>
            <option value="provisionally_addressed">Provisionally addressed</option>
            <option value="researcher_resolved">Resolved by researcher</option>
          </select></label>
          <button className="text-button tension-clear-filters" type="button" onClick={()=>{setTensionSearch('');setTensionAssessmentFilter('all');setTensionStatusFilter('all');}}>Clear filters</button>
        </div>
        <div className="tension-overview-results-heading"><strong>{visibleTheologicalTensions.length}</strong> {visibleTheologicalTensions.length === 1 ? 'record' : 'records'} shown <span>Sorted by most recently updated</span></div>
        {visibleTheologicalTensions.length ? <div className="tension-overview-list">
          {visibleTheologicalTensions.map(record=><article className="tension-overview-card" key={record.reviewKey + '::' + record.id}>
            <div className="tension-overview-card-top"><div><span className="eyebrow">{record.studyPassage} · DOCTRINE REVIEW</span><h2>{record.claimDisplay}</h2></div><div className="tension-overview-badges"><span>{record.assessment.replaceAll('_',' ')}</span><span>{record.status.replaceAll('_',' ')}</span></div></div>
            <div className="tension-overview-passage-pair"><div><small>PASSAGE A</small><strong>{record.passageA || 'Reference not recorded'}</strong><p>{record.contextA || 'Context not yet recorded'}</p></div><div><small>PASSAGE B</small><strong>{record.passageB || 'Reference not recorded'}</strong><p>{record.contextB || 'Context not yet recorded'}</p></div></div>
            {record.issue && <p className="tension-overview-issue"><strong>Issue examined:</strong> {record.issue}</p>}
            {record.analysis && <p className="tension-overview-analysis">{record.analysis}</p>}
            {record.uncertainty && <p className="tension-overview-uncertainty"><strong>Remaining uncertainty:</strong> {record.uncertainty}</p>}
            <div className="tension-overview-card-footer"><small>Updated {record.updatedAt ? new Date(record.updatedAt).toLocaleString() : 'date not recorded'} · {(record.history || []).length} history {(record.history || []).length === 1 ? 'checkpoint' : 'checkpoints'}</small><button className="primary-button" type="button" onClick={()=>openTheologicalTension(record)}>Open Doctrine review <Icon name="chevron"/></button></div>
          </article>)}
        </div> : <div className="library-empty"><div className="library-empty-mark"><Icon name="panel"/></div><h2>{indexedTheologicalTensions.length ? 'No matching tension records' : 'No theological tensions recorded yet'}</h2><p>{indexedTheologicalTensions.length ? 'Adjust or clear your filters to see other records.' : 'Open a study, move to Doctrine review and add a record when two passages or interpretations appear to be in tension.'}</p>{indexedTheologicalTensions.length > 0 && <button className="text-button" type="button" onClick={()=>{setTensionSearch('');setTensionAssessmentFilter('all');setTensionStatusFilter('all');}}>Clear filters</button>}</div>}
        <p className="tension-overview-disclaimer">The register is a research index, not an automated judgement. “Resolved by researcher” records the researcher’s conclusion and does not independently establish that a perceived contradiction has been disproved. All entries remain in this browser preview.</p>
      </section> : view === 'dossiers' ? <section className="dossier-management-view">
        <div className="library-header"><div><div className="eyebrow">RESEARCH ARCHIVE · LOCAL PREVIEW</div><h1>Research Dossiers</h1><p>Manage saved, dated dossier snapshots independently of active studies. Each version preserves the research record as it stood when that dossier was saved.</p></div><div className="dossier-management-header-actions"><button className="outline-button" type="button" disabled={!savedDossierVersions.length} onClick={downloadDossierArchive}>Export all versions (JSON)</button><button className="outline-button" type="button" onClick={()=>setView('tensions')}>Open Tension Register</button></div></div>
        <div className="dossier-management-stats">
          <article><small>SAVED DOSSIER VERSIONS</small><strong>{savedDossierVersions.length}</strong></article>
          <article><small>RESEARCH QUESTIONS WITH DOSSIERS</small><strong>{new Set(savedDossierVersions.map(version=>version.tensionKey)).size}</strong></article>
          <article><small>MOST RECENTLY SAVED</small><strong>{savedDossierVersions.length ? new Date([...savedDossierVersions].sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt))[0].savedAt).toLocaleDateString() : '—'}</strong></article>
        </div>
        <div className="dossier-management-toolbar">
          <label>Search saved dossiers<input type="search" value={dossierSearch} onChange={event=>setDossierSearch(event.target.value)} placeholder="Search study, claim or conclusion…"/></label>
          <span>{visibleDossierVersions.length} {visibleDossierVersions.length===1?'saved version':'saved versions'} shown</span>
          <button type="button" className="text-button" onClick={()=>setDossierSearch('')}>Clear search</button>
        </div>
        {visibleDossierVersions.length ? <div className="dossier-management-list">
          {visibleDossierVersions.map(version=><article className="dossier-management-card" key={version.id}>
            <div className="dossier-management-card-heading"><div><span className="eyebrow">{version.studyPassage} · DOSSIER VERSION {version.versionNumber}</span><h2>{version.doctrinalClaim}</h2></div><span className="dossier-version-date">{new Date(version.savedAt).toLocaleString()}</span></div>
            <div className="dossier-management-badges"><span>{version.dossier.assessmentLabel}</span><span>{version.dossier.statusLabel}</span><span>{version.dossier.history.length} history {version.dossier.history.length===1?'checkpoint':'checkpoints'}</span></div>
            <p className="dossier-management-conclusion">{version.dossier.researchConclusion}</p>
            <div className="dossier-management-card-footer">
              <small>{version.dossier.evidence.length} linked evidence records · {version.dossier.history.length} recorded checkpoints · Saved locally</small>
              <div><button type="button" className="primary-button" onClick={()=>openSavedDossierVersion(version)}>Open saved version</button><button type="button" className="outline-button" onClick={()=>downloadDossierFile(version.dossier,'markdown',version)}>Export Markdown</button><button type="button" className="text-button" onClick={()=>downloadDossierFile(version.dossier,'json',version)}>Export JSON</button></div>
            </div>
          </article>)}
        </div> : <div className="library-empty"><div className="library-empty-mark"><Icon name="file-text"/></div><h2>{savedDossierVersions.length?'No matching dossier versions':'No saved dossiers yet'}</h2><p>{savedDossierVersions.length?'Change your search to find saved dossiers.':'Open a tension record in Doctrine review, prepare its dossier and choose Save dossier version. The archive keeps each dated snapshot separately.'}</p>{savedDossierVersions.length>0 && <button type="button" className="text-button" onClick={()=>setDossierSearch('')}>Clear search</button>}</div>}

        {savedDossierVersions.length>1 && <section className="dossier-version-comparison">
          <div className="dossier-version-comparison-heading"><div><span className="eyebrow">VERSION CONTROL</span><h2>Compare successive conclusions</h2><p>Choose two saved versions of the same tension record. The comparison highlights which research fields changed between snapshots.</p></div></div>
          <div className="dossier-version-comparison-selectors">
            <label>Earlier / baseline version<select value={dossierCompareLeftId} onChange={event=>{setDossierCompareLeftId(event.target.value);setDossierCompareRightId('');}}><option value="">Choose a dossier version</option>{[...savedDossierVersions].sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt)).map(version=><option key={version.id} value={version.id}>{version.studyPassage} · {version.doctrinalClaim} · Version {version.versionNumber}</option>)}</select></label>
            <label>Later / comparison version<select value={dossierCompareRightId} disabled={!dossierCompareLeft} onChange={event=>setDossierCompareRightId(event.target.value)}><option value="">Choose a later or earlier version</option>{dossierCompareCandidates.filter(version=>version.id!==dossierCompareLeftId).sort((a,b)=>a.versionNumber-b.versionNumber).map(version=><option key={version.id} value={version.id}>{version.studyPassage} · Version {version.versionNumber} · {new Date(version.savedAt).toLocaleDateString()}</option>)}</select></label>
          </div>
          {dossierCompareLeft && dossierCompareRight && dossierVersionComparison ? <div className="dossier-version-diff">
            <div className="dossier-version-diff-heading"><strong>Version {dossierVersionComparison.leftVersion}</strong><span>compared with</span><strong>Version {dossierVersionComparison.rightVersion}</strong><small>{dossierVersionComparison.changedFields.length} changed fields</small></div>
            {dossierVersionComparison.changes.map(change=><article className={change.changed?'dossier-diff-row changed':'dossier-diff-row'} key={change.label}>
              <strong>{change.label}</strong><div><small>Version {dossierVersionComparison.leftVersion}</small><p>{String(change.before || '—')}</p></div><div><small>Version {dossierVersionComparison.rightVersion}</small><p>{String(change.after || '—')}</p></div>
              <span>{change.changed?'Changed':'Unchanged'}</span>
            </article>)}
          </div> : <p className="dossier-version-comparison-hint">{dossierCompareLeft ? 'Choose another saved version of the same research question to compare it with this baseline.' : 'Select a baseline version to begin comparing the research record.'}</p>}
          <p className="dossier-version-archive-note">Version snapshots are append-only in this preview archive. The comparison reports differences in recorded fields; it does not judge whether a later interpretation is theologically correct.</p>
        </section>}
        <p className="dossier-management-storage-note">Storage: these dossier versions are held in this browser’s local storage. They are not yet synced to Supabase or the production Study Library. Export Markdown or JSON to retain independent copies before clearing browser data.</p>
      </section> : view === 'dossier' ? <section className="tension-dossier-view">
        {activeTensionDossier ? <>
          <div className="tension-dossier-toolbar">
            <button className="outline-button dossier-screen-action" type="button" onClick={() => setView('dossiers')}>← Back to Dossier Management</button>
            <div className="tension-dossier-toolbar-actions">
              <span className="tension-dossier-preview-label">{selectedSavedDossierVersion ? 'ARCHIVED VERSION ' + selectedSavedDossierVersion.versionNumber : 'CURRENT RESEARCH · UNSAVED DOSSIER'}</span>
              {selectedSavedDossierVersion ? <button className="outline-button dossier-screen-action" type="button" onClick={()=>{setSelectedSavedDossierId(null);setDossierGeneratedAt(new Date().toISOString());setDossierNotice('Current research loaded. Save it as a new dossier version to preserve the updated state.');}}>Prepare current research state</button> : <button className="outline-button dossier-screen-action" type="button" disabled={!selectedTensionDossier || !selectedDossierRecord} onClick={saveCurrentDossierVersion}>Save dossier version</button>}
              <button className="outline-button dossier-screen-action" type="button" disabled={!activeTensionDossier} onClick={()=>activeTensionDossier && downloadDossierFile(activeTensionDossier,'markdown')}>Export Markdown</button>
              <button className="outline-button dossier-screen-action" type="button" disabled={!activeTensionDossier} onClick={()=>activeTensionDossier && downloadDossierFile(activeTensionDossier,'json')}>Export JSON</button>
              <button className="primary-button dossier-screen-action" type="button" onClick={() => window.print()}>Print / Save as PDF</button>
            </div>
          </div>
          {dossierNotice && <p className="dossier-management-notice" role="status">{dossierNotice}</p>}
          <header className="tension-dossier-header">
            <span className="eyebrow">INDUCTIVE BIBLE STUDY · THEOLOGICAL RESEARCH</span>
            <h1>{activeTensionDossier.title}</h1>
            <p>A structured account of the passages examined, the interpretation reached, the evidence considered and the history of the researcher’s reasoning.</p>
            <div className="tension-dossier-document-meta"><span>Prepared {new Date(activeTensionDossier.generatedAt).toLocaleString()}</span><span>Study: {activeTensionDossier.studyPassage}</span><span>Updated: {activeTensionDossier.recordUpdatedAt}</span>{selectedSavedDossierVersion && <span>Archived version {selectedSavedDossierVersion.versionNumber} · Saved {new Date(selectedSavedDossierVersion.savedAt).toLocaleString()}</span>}</div>
          </header>

          <section className="tension-dossier-summary-grid" aria-label="Dossier summary">
            <article><small>DOCTRINAL CLAIM</small><strong>{activeTensionDossier.doctrinalClaim}</strong></article>
            <article><small>CLAIM LEVEL</small><strong>{activeTensionDossier.claimLevel.replaceAll('_', ' ')}</strong></article>
            <article><small>RESEARCH ASSESSMENT</small><strong>{activeTensionDossier.assessmentLabel}</strong></article>
            <article><small>RESEARCH STATUS</small><strong>{activeTensionDossier.statusLabel}</strong></article>
          </section>

          <section className="tension-dossier-section">
            <div className="tension-dossier-section-heading"><span>01</span><h2>Research question and scope</h2></div>
            <div className="tension-dossier-callout"><small>POINT OF APPARENT TENSION</small><p>{activeTensionDossier.issue}</p></div>
            <h3>Original claim synthesis</h3><p>{activeTensionDossier.originalSynthesis}</p>
            <h3>Research reasoning</h3><p>{activeTensionDossier.synthesisReasoning}</p>
            <h3>Refined doctrinal formulation</h3><p>{activeTensionDossier.refinedDoctrinalFormulation}</p>
            <div className="tension-dossier-review-meta"><span>Doctrine review: {activeTensionDossier.doctrineReviewApproved ? 'Approved by researcher' : 'Not marked approved'}</span><span>Last review update: {activeTensionDossier.doctrineReviewUpdatedAt}</span><span>Claim synthesis status: {activeTensionDossier.claimSynthesisStatus}</span></div>
          </section>

          <section className="tension-dossier-section">
            <div className="tension-dossier-section-heading"><span>02</span><h2>Scripture passages examined</h2></div>
            <div className="tension-dossier-scripture-grid">{activeTensionDossier.passages.map(passage=><article className="tension-dossier-scripture-card" key={passage.label}>
              <small>{passage.label.toUpperCase()}</small><h3>{passage.reference}</h3><p>{passage.context}</p>
            </article>)}</div>
            <h3>Supporting Scripture recorded in Doctrine review</h3><p>{activeTensionDossier.doctrineSupportingPassages}</p>
            <h3>Counter-texts, tensions and qualifications recorded in Doctrine review</h3><p>{activeTensionDossier.doctrineCounterTexts}</p>
          </section>

          <section className="tension-dossier-section">
            <div className="tension-dossier-section-heading"><span>03</span><h2>Interpretive analysis</h2></div>
            <p>{activeTensionDossier.interpretiveAnalysis}</p>
            <h3>Current researcher position</h3><p>{activeTensionDossier.currentResearcherPosition}</p>
          </section>

          <section className="tension-dossier-section">
            <div className="tension-dossier-section-heading"><span>04</span><h2>Evidence reviewed</h2></div>
            {activeTensionDossier.evidence.length ? <div className="tension-dossier-evidence-list">{activeTensionDossier.evidence.map((entry,index)=><article className="tension-dossier-evidence-card" key={entry.reference+'-'+index}>
              <div className="tension-dossier-evidence-top"><div><small>{entry.kind}</small><h3>{entry.reference}</h3></div><span>{entry.relationship.replaceAll('_',' ')}</span></div>
              <p>{entry.detail}</p>
              <div className="tension-dossier-evidence-meta"><span>Source: {entry.source}</span><span>Quality: {entry.sourceQuality.replaceAll('_',' ')}</span><span>Verification: {entry.verificationStatus.replaceAll('_',' ')}</span>{entry.createdAt && <span>Recorded: {new Date(entry.createdAt).toLocaleString()}</span>}</div>
              {entry.assessmentRationale && <p><b>Assessment rationale:</b> {entry.assessmentRationale}</p>}
              {entry.sourceQualityRationale && <p><b>Source-quality rationale:</b> {entry.sourceQualityRationale}</p>}
              {entry.verificationRationale && <p><b>Verification rationale:</b> {entry.verificationRationale}</p>}
              {entry.sourceUrl && <p className="tension-dossier-source-url"><b>Source link:</b> {entry.sourceUrl}</p>}
            </article>)}</div> : <p>No linked evidence records were attached to this doctrinal claim when the dossier was prepared.</p>}
          </section>

          <section className="tension-dossier-section tension-dossier-conclusion">
            <div className="tension-dossier-section-heading"><span>05</span><h2>Research conclusion and proposed resolution</h2></div>
            <p>{activeTensionDossier.researchConclusion}</p>
            <h3>Rationale for the conclusion</h3><p>{activeTensionDossier.resolutionRationale}</p>
            <h3>Remaining uncertainty and open questions</h3><p>{activeTensionDossier.remainingUncertainty}</p>
            <h3>Outstanding Doctrine review questions</h3><p>{activeTensionDossier.doctrineReviewQuestions}</p>
          </section>

          <section className="tension-dossier-section">
            <div className="tension-dossier-section-heading"><span>06</span><h2>Interpretation and resolution history</h2></div>
            {activeTensionDossier.history.length ? <div className="tension-dossier-history">{activeTensionDossier.history.map((entry,index)=><article className="tension-dossier-history-entry" key={entry.id}>
              <div className="tension-dossier-history-top"><strong>Checkpoint {index+1} · {entry.eventType.replaceAll('_',' ')}</strong><time dateTime={entry.recordedAt}>{new Date(entry.recordedAt).toLocaleString()}</time></div>
              <p><b>Assessment:</b> {entry.previousAssessment ? entry.previousAssessment.replaceAll('_',' ')+' → ' : 'Initial position → '}{entry.assessment.replaceAll('_',' ')}</p>
              <p><b>Status:</b> {entry.previousStatus ? entry.previousStatus.replaceAll('_',' ')+' → ' : 'Initial position → '}{entry.status.replaceAll('_',' ')}</p>
              {entry.previousResearcherPosition && <p><b>Previous position:</b> {entry.previousResearcherPosition}</p>}
              <p><b>Recorded position:</b> {entry.researcherPosition}</p>
              <p><b>Reason recorded:</b> {entry.rationale}</p>
              {entry.evidenceConsidered && <p><b>Evidence considered:</b> {entry.evidenceConsidered}</p>}
              {entry.previousAnalysisSnapshot && <p><b>Previous analysis:</b> {entry.previousAnalysisSnapshot}</p>}
              {entry.analysisSnapshot && <p><b>Analysis at checkpoint:</b> {entry.analysisSnapshot}</p>}
              {entry.previousResolution && <p><b>Previous proposed resolution:</b> {entry.previousResolution}</p>}
              {entry.resolutionSnapshot && <p><b>Proposed resolution at checkpoint:</b> {entry.resolutionSnapshot}</p>}
              {entry.resolutionRationaleSnapshot && <p><b>Resolution rationale at checkpoint:</b> {entry.resolutionRationaleSnapshot}</p>}
              {entry.previousUncertaintySnapshot && <p><b>Previous uncertainty:</b> {entry.previousUncertaintySnapshot}</p>}
              {entry.uncertaintySnapshot && <p><b>Remaining uncertainty:</b> {entry.uncertaintySnapshot}</p>}
              <div className="tension-dossier-history-passages"><p><b>{entry.passageA || 'Passage A not recorded'}</b><br/>{entry.contextA || 'Context not recorded'}</p><p><b>{entry.passageB || 'Passage B not recorded'}</b><br/>{entry.contextB || 'Context not recorded'}</p></div>
            </article>)}</div> : <p>No formal interpretation-history checkpoints had been recorded when this dossier was prepared.</p>}
          </section>

          <footer className="tension-dossier-footer">
            <p><b>Research method and limitations</b></p>
            <p>{activeTensionDossier.methodNote}</p>
            <p>This dossier is a snapshot of the researcher’s locally saved preview record, generated {new Date(activeTensionDossier.generatedAt).toLocaleString()}. It is not a cloud-synchronised or independently verified theological finding.</p>
            <div className="tension-dossier-signoff"><span>Researcher’s final review</span><span>Signature / initials: __________________________</span><span>Date: __________________</span></div>
          </footer>
          <div className="tension-dossier-print-footer">Inductive Bible Study · Research Conclusion and Resolution Dossier · {activeTensionDossier.studyPassage}</div>
        </> : <div className="library-empty"><h2>Dossier record is unavailable</h2><p>The selected tension record may have been removed from this preview. Return to the register and select an existing record.</p><button className="primary-button" type="button" onClick={()=>setView('tensions')}>Return to Tension Register</button></div>}
      </section> :
      view === 'study' ? <section className="active-study-view">
        <div className="active-study-header"><div><div className="eyebrow">ACTIVE INDUCTIVE STUDY</div><h1>{book} <em>{chapter}{hasStudyFocus ? ':' + studyFocusCitation : ''}</em></h1><p>{hasStudyFocus ? 'Study focus: ' + book + ' ' + chapter + ':' + studyFocusCitation + '. The full chapter remains available for contextual reading.' : 'Work through the passage systematically. Your notes remain attached to this passage and stage.'}</p>{!hasStudyFocus && selectedVerseRecords.length > 0 && <div className="active-study-focus-prompt" role="status"><span>Selected verses are not yet the study focus: <strong>{selectedVerseCitation}</strong>.</span><button className="text-button" type="button" onClick={setStudyFocusFromSelection}>Set {selectedVerseCitation} as study focus</button></div>}</div><button className="outline-button" type="button" onClick={() => setView('reader')}><Icon name="book"/> Open Bible reader</button></div>
        <div className="active-study-progress"><div><strong>Study progress</strong><span>{stagesWithNotes.size} of 4 stages have notes</span></div><div className="active-study-progress-track">{stages.map(item => <i key={item.id} className={stagesWithNotes.has(item.id) ? 'complete' : ''}/>)}</div></div>
        <nav className="stage-nav" aria-label="Study stages">{stages.map(item => <button key={item.id} className={stage===item.id?'stage-tab selected':'stage-tab'} type="button" onClick={() => changeStage(item.id)}><span className="stage-number">{item.number}</span><span>{item.label}</span>{stagesWithNotes.has(item.id) && <span className="stage-done">✓</span>}</button>)}</nav>
        <div className="active-study-grid"><section className={notesExpanded ? "active-study-editor notes-expanded" : "active-study-editor"}><div className="notes-topline"><div><span className="stage-counter">STAGE {current.number} OF 04</span><h2>{current.label}</h2></div><span className="draft-status">{draftSaveStatus === 'saved' ? 'Saved locally' : draftSaveStatus === 'saving' ? 'Saving…' : 'Local save unavailable'}</span></div><div className="question-copy"><strong>{current.question}</strong><p>{current.hint}</p></div>
          {showGuidance && <div className="guidance-content"><p>{stage === 'observe' ? 'Stay with what the passage actually says. Record details and verse references first; do not explain their meaning, formulate doctrine or move to application yet.' : 'Work from the passage itself. Record what the text supports, keep your work distinct from unsupported conclusions, and refer to specific verses wherever possible.'}</p></div>}
          <section className="stage-method-guide" aria-labelledby="stage-method-title" data-stage={stage}>
            <div className="stage-method-heading">
              <div><span className="eyebrow">{stageGuide[stage].eyebrow}</span><h3 id="stage-method-title">{stageGuide[stage].heading}</h3><p><strong>{stageMethod[stage].title}.</strong> {stageGuide[stage].intro}</p></div>
            </div>
            <ol className="stage-method-steps">
              {stageMethod[stage].steps.map((step,index) => <li key={index}><span className="stage-method-number">{String(index + 1).padStart(2,'0')}</span><p>{step}</p></li>)}
            </ol>
            <div className="stage-method-boundary"><strong>{stageGuide[stage].boundaryTitle}</strong><span>{stageGuide[stage].boundaryText}</span></div>
            <div className="stage-method-review"><strong>Before moving on, check:</strong>{stageMethod[stage].review.map((question,index)=><span key={index}>• {question}</span>)}</div>
          </section>
          <div className="active-study-notes-toolbar">
            <label className="active-study-notes-label" htmlFor="active-study-notes">{stage === 'observe' ? 'YOUR OBSERVATION NOTES' : 'YOUR ' + current.label.toUpperCase() + ' NOTES'}</label>
            <div className="active-study-note-controls">
              <button className="tool-button" type="button" onClick={() => setNotesFontSize(value => Math.max(15,value-1))} aria-label="Decrease notes text size" title="Decrease text size">A−</button>
              <button className="tool-button" type="button" onClick={() => setNotesFontSize(value => Math.min(26,value+1))} aria-label="Increase notes text size" title="Increase text size">A+</button>
              <button className="tool-button" type="button" onClick={() => {setShowNoteHistory(value=>!value);setNoteHistoryNotice('');}} aria-expanded={showNoteHistory} aria-controls="study-note-history-panel" title="View and restore earlier versions of all four stage notes">History{noteVersionHistory.length ? ' ('+noteVersionHistory.length+')' : ''}</button>
              <button className="outline-button notes-expand-button" type="button" onClick={() => setNotesExpanded(value => !value)} aria-expanded={notesExpanded}>{notesExpanded ? 'Collapse editor' : 'Expand editor'}</button>
            </div>
          </div>
          <p className="active-study-note-help">{stageGuide[stage].noteHelp}</p>
          {showNoteHistory && <section id="study-note-history-panel" className="study-note-history" aria-label="Study note history">
            <div className="study-note-history-heading"><div><strong>Study Note History · {activeStudyPassage}</strong><p>Earlier snapshots of Observe, Interpretation, Doctrine and Discipleship. Up to eight versions are retained for this passage.</p></div><button type="button" className="text-button" onClick={()=>setShowNoteHistory(false)}>Close</button></div>
            {noteHistoryNotice && <p className="study-note-history-notice" role="status">{noteHistoryNotice}</p>}
            {noteVersionHistory.length ? <div className="study-note-history-list">{noteVersionHistory.map((snapshot,index)=>{
              const counts=countStudyNoteVersionWords(snapshot);
              return <article className="study-note-history-item" key={snapshot.id}>
                <div className="study-note-history-item-heading"><div><strong>{new Date(snapshot.savedAt).toLocaleString()}</strong><span>Version {noteVersionHistory.length-index} · Active stage: {stages.find(item=>item.id===snapshot.activeStage)?.label || 'Observe'}</span></div><button type="button" className="outline-button" onClick={()=>restoreStudyNoteVersionFromHistory(snapshot.id)}>Restore this version</button></div>
                <div className="study-note-history-counts">{Object.values(counts).map(item=><span key={item.label}>{item.label}: {item.words} words</span>)}</div>
                <details className="study-note-history-preview"><summary>Preview saved notes</summary>{stages.map(item=><section key={item.id}><strong>{item.label}</strong><p>{snapshot.sections[item.id] || 'No notes in this section.'}</p></section>)}</details>
              </article>;
            })}</div> : <p className="study-note-history-empty">No earlier note versions have been saved for this passage yet. A dated snapshot is created as you edit; the current notes are also protected before any restoration.</p>}
            <p className="study-note-history-footnote">History is stored with this passage in the browser preview and is included in full workspace backups. Restoring changes only the four stage notes and active stage; Scripture markup, evidence, claims, cross-references and research dossiers are left unchanged.</p>
          </section>}<details className="study-prompt-picker"><summary>Insert a structured study prompt</summary><p className="study-prompt-hint">Choose a prompt to add a stage-specific heading and guiding question to your notes. Write your own answer beneath the question; your existing notes are preserved.</p><div className="study-prompt-options">{stagePromptTemplates[stage].map(prompt => <button key={prompt.label} type="button" onClick={() => {
              const existing = notesByStage[stage] || '';
              const selection = studyNoteSelectionRef.current;
              const start = selection ? selection.start : existing.length;
              const end = selection ? selection.end : start;
              const insertion = insertStructuredPromptAtSelection(existing, start, end, prompt.text);
              studyNoteSelectionRef.current = { start: insertion.caret, end: insertion.caret };
              updateStudyNote(insertion.value);
              window.requestAnimationFrame(() => {
                const textarea = studyNoteTextareaRef.current;
                if (!textarea) return;
                textarea.focus({ preventScroll: true });
                textarea.setSelectionRange(insertion.caret, insertion.caret);
              });
            }}>{prompt.label}</button>)}</div></details>
          <textarea ref={studyNoteTextareaRef} id="active-study-notes" className={notesExpanded ? 'active-study-notes-expanded' : ''} style={{fontSize:notesFontSize}} value={note} onChange={event => { updateStudyNote(event.target.value); studyNoteSelectionRef.current = { start: event.target.selectionStart, end: event.target.selectionEnd }; }} onSelect={event => { studyNoteSelectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} onClick={event => { studyNoteSelectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} onKeyUp={event => { studyNoteSelectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} onBlur={event => { studyNoteSelectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} placeholder={stageGuide[stage].notePlaceholder(activeStudyPassage)}/><div className="active-study-editor-footer"><span>{wordCount} words</span><span>Auto-saved in this preview · {notesFontSize}px</span></div>
          {stage === 'observe' && <section className="observations-made-panel" aria-label="Bible Reader verse and phrase markups">
            <div className="observations-made-heading">
              <div><span className="eyebrow">VERSE MARKUPS</span><h3>Marked verses and phrases</h3><p>These are the verses and phrases you highlighted in the Bible Reader. Use them as reference points when writing your observations in your own words; the markings do not replace your notes.</p></div>
              <span className="observations-made-count">{passageObservations.length} markings</span>
            </div>
            {passageObservations.length > 0 ? <ul className="observations-made-list">
              {passageObservations.map(entry => <li key={entry.id}>
                <div className="observations-made-entry">
                  <div className="observations-made-entry-top"><strong>{book} {chapter}:{entry.verse}</strong><span>{entry.kind === 'phrase' ? 'Highlighted phrase' : 'Marked verse'}</span></div>
                  <p>{entry.text}</p>
                  <div className="observations-made-tags">{entry.tags.map(tag => <span key={tag}>{scriptureMarkupLabel(tag)}</span>)}</div>
                  <button type="button" className="text-button" onClick={() => {setSelectedVerseNumbers([entry.verse]);verseSelectionAnchorRef.current=entry.verse;setView('reader');}}>View in Bible reader</button>
                </div>
              </li>)}
            </ul> : <div className="observations-made-empty">
              <p>No verse or phrase markings have been recorded for this passage yet.</p>
              <p>In the Bible Reader, select a verse or highlight a phrase and assign an observation category. You can still write your observations below without making any markups.</p>
              <button type="button" className="outline-button" onClick={() => setView('reader')}>Open Bible reader to mark the text</button>
            </div>}
          </section>}
          {stage === 'observe' && <section className="observations-made-panel visual-markups-study-panel" aria-label="Saved visual passage markups">
            <div className="observations-made-heading">
              <div><span className="eyebrow">VISUAL SCRIPTURE MARKUP</span><h3>Passage diagrams and connections</h3><p>Drawn circles, underlines and arrows saved from Bible Reader. Each item remains attached to this study and is included in cloud sync and workspace backup.</p></div>
              <span className="observations-made-count">{passageVisualMarkups.length} saved</span>
            </div>
            {passageVisualMarkups.length ? <div className="visual-markup-cards">{passageVisualMarkups.map(record => <VisualMarkupCard key={record.id} record={record} onOpen={() => openVisualMarkupPassage(record)} onDelete={() => removeVisualMarkup(record.id)} />)}</div>
              : <div className="observations-made-empty"><p>No visual passage diagrams have been added to this study.</p><p>Use the drawing tools in Bible Reader to circle, underline or connect significant phrases, then save the result here.</p><button type="button" className="outline-button" onClick={() => setView('reader')}>Open Bible Reader</button></div>}
          </section>}
          {earlierStageEvidence.length > 0 && <div className="evidence-strip"><div><i className="evidence-dot"/>Earlier-stage notes available</div><button className="text-button" type="button" onClick={() => setShowEvidence(v=>!v)}>{showEvidence ? 'Hide' : 'Review'}</button></div>}
          {showEvidence && <div className="guidance-content">{earlierStageEvidence.map(item => <p key={item.stage}><strong>{stages.find(stageItem => stageItem.id === item.stage)?.label || item.stage}:</strong> {item.text}</p>)}</div>}
          <details className="advanced-study-tools">
            <summary><span><strong>Advanced research and evidence tools</strong><small>Source records, claim synthesis, evidence balance and verification</small></span><b>{currentPassageEvidence.length} saved record{currentPassageEvidence.length === 1 ? '' : 's'}</b></summary>
          <section className="evidence-manager" aria-label="Evidence manager">
            <div className="evidence-manager-heading"><div><strong>Evidence manager</strong><p>Connect a statement in your study to the Scripture or research that supports it.</p></div><span>{currentPassageEvidence.length} saved</span></div>
            <div className="evidence-manager-form">
              <label>Claim or statement<input value={evidenceClaim} onChange={event=>setEvidenceClaim(event.target.value)} placeholder="What statement are you evaluating?"/></label>
              <div className="evidence-manager-row">
                <label>Evidence relationship<select value={evidenceRelationship} onChange={event=>setEvidenceRelationship(event.target.value as EvidenceRelationship)}><option value="context">Context / background</option><option value="supports">Supports the claim</option><option value="challenges">Challenges the claim</option><option value="qualifies">Qualifies the claim</option></select></label>
                <label>Source quality<select value={evidenceSourceQuality} onChange={event=>setEvidenceSourceQuality(event.target.value as EvidenceQuality)}><option value="unassessed">Not assessed</option><option value="strong">Strong</option><option value="moderate">Moderate</option><option value="limited">Limited</option></select></label>
                <label>Evidence type<select value={evidenceKind} onChange={event=>setEvidenceKind(event.target.value as EvidenceKind)}><option>Scripture</option><option>Cross-reference</option><option>Lexicon / Strong’s</option><option>Original-language research</option><option>Historical / contextual source</option></select></label>
              </div>
              <label>Reference<input value={evidenceReference} onChange={event=>setEvidenceReference(event.target.value)} placeholder="e.g. Leviticus 26:3–5"/></label>
              <div className="evidence-detail-editor">
                <div className="evidence-detail-editor-heading">
                  <label htmlFor="evidence-supporting-detail">Supporting evidence</label>
                  <button type="button" className="outline-button notes-expand-button" onClick={() => setEvidenceDetailExpanded(value => !value)} aria-expanded={evidenceDetailExpanded} aria-controls="evidence-supporting-detail">{evidenceDetailExpanded ? 'Collapse editor' : 'Expand editor'}</button>
                </div>
                <textarea id="evidence-supporting-detail" className={evidenceDetailExpanded ? 'evidence-supporting-detail-expanded' : ''} rows={3} value={evidenceDetail} onChange={event=>setEvidenceDetail(event.target.value)} placeholder="Record the relevant wording, lexical detail, grammatical observation or source finding."/>
              </div>
              <label>Source verification<select value={evidenceVerification} onChange={event=>setEvidenceVerification(event.target.value as EvidenceVerification)}><option value="not_checked">Not checked</option><option value="source_opened">Source opened</option><option value="content_checked">Content checked against the cited claim</option><option value="corroborated">Independently corroborated</option></select></label>
              <label>Verification notes<textarea rows={2} value={evidenceVerificationRationale} onChange={event=>setEvidenceVerificationRationale(event.target.value)} placeholder="Record what you checked, where, and any independent source used."/></label>
              <label>Reason for source-quality assessment<textarea rows={2} value={evidenceSourceQualityRationale} onChange={event=>setEvidenceSourceQualityRationale(event.target.value)} placeholder="Consider expertise, proximity to the evidence, method, date and corroboration."/></label>
              <label>Reason for this assessment<textarea rows={2} value={evidenceAssessmentRationale} onChange={event=>setEvidenceAssessmentRationale(event.target.value)} placeholder="Explain briefly why this source supports, challenges, qualifies or contextualises the claim."/></label>
              <label>Source / provenance<input value={evidenceSource} onChange={event=>setEvidenceSource(event.target.value)} placeholder="e.g. BSB · STEPBible lexicon · publication details"/></label>
              {evidenceSourceUrl && <div className="evidence-source-provenance"><span>Source record</span><a href={evidenceSourceUrl} target="_blank" rel="noopener noreferrer">Open original source ↗</a>{evidenceSourceId && <code>{evidenceSourceId}</code>}</div>}
              {selectedVerseRecords.length>0 && <button type="button" className="text-button" onClick={()=>{setEvidenceKind('Scripture');setEvidenceReference(selectedVerseCitation+' · '+translation);setEvidenceDetail(selectedVerseRecords.map(item=>item.number+'. '+item.text).join('\n'));setEvidenceSource('Bible text displayed in this preview · '+translation);}}>Use selected verses from Reader</button>}
              <div className="evidence-manager-actions"><button type="button" className="primary-button" onClick={addEvidenceRecord}>Save evidence record</button><span role="status">{evidenceNotice}</span></div>
            </div>
            <section className="claim-synthesis-workspace" aria-label="Claim synthesis workspace">
              <div className="claim-synthesis-heading"><div><span className="eyebrow">RESEARCH SYNTHESIS</span><h3>Claim synthesis</h3><p>Bring the evidence together, weigh competing readings and record a reasoned conclusion before carrying it into Doctrine.</p></div><span>{claimEvidenceGroups.length} claim{claimEvidenceGroups.length===1?'':'s'}</span></div>
              {claimEvidenceGroups.length===0 ? <p className="evidence-manager-empty">Save at least one evidence record linked to a clearly worded claim. Its supporting, challenging and qualifying material will appear here.</p> : claimEvidenceGroups.map(group => {
                const synthesisKey = claimSynthesisKey(passageDraftKey, group.claim);
                const synthesis = claimSyntheses[synthesisKey] || { status: 'under_review' as ClaimSynthesisStatus, conclusion: '', reasoning: '', updatedAt: '' };
                const updateSynthesis = (patch: Partial<ClaimSynthesis>) => setClaimSyntheses(previous => ({ ...previous, [synthesisKey]: { ...synthesis, ...patch, updatedAt: new Date().toISOString() } }));
                const hasChallenge = group.challenges > 0;
                const hasQualification = group.qualifies > 0;
                const unresolvedVerification = group.verificationNotChecked + group.verificationOpened > 0;
                const handoff = () => {
                  setDraftsByPassage(previous => {
                    const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || {}) };
                    const withHistory = appendStudyNoteVersionSnapshot(currentDraft);
                    const existing = currentDraft.doctrine;
                    const block = '[Claim synthesis · ' + group.claim + ']\\n' + synthesis.conclusion.trim() + (synthesis.reasoning.trim() ? '\\nReasoning: ' + synthesis.reasoning.trim() : '') + '\\nResearch status: Ready for Doctrine review';
                    return { ...previous, [passageDraftKey]: { ...withHistory, activeStage: 'doctrine', doctrine: existing.trimEnd() + (existing.trim() ? '\\n\\n' : '') + block } };
                  });
                  setStage('doctrine');
                };
                return <article className="claim-synthesis-card" key={synthesisKey}>
                  <div className="claim-synthesis-card-top"><strong>{group.claim}</strong><span>{group.records.length} linked source{group.records.length===1?'':'s'}</span></div>
                  <div className="claim-synthesis-evidence-grid">
                    <div className="synthesis-support"><strong>{group.supports} Supporting</strong><small>{group.supports ? 'Evidence recorded as supporting this claim' : 'No supporting evidence recorded'}</small></div>
                    <div className="synthesis-challenge"><strong>{group.challenges} Challenging</strong><small>{group.challenges ? 'Counter-evidence requires a response' : 'No challenging evidence recorded'}</small></div>
                    <div className="synthesis-qualify"><strong>{group.qualifies} Qualifying</strong><small>{group.qualifies ? 'Evidence limits or refines the claim' : 'No qualifying evidence recorded'}</small></div>
                    <div className="synthesis-context"><strong>{group.context} Context</strong><small>Contextual material, not counted as direct support</small></div>
                  </div>
                  {(hasChallenge || hasQualification || unresolvedVerification) && <p className="claim-synthesis-caution">{hasChallenge ? 'Counter-evidence is present. Address it explicitly rather than treating the supporting count as decisive. ' : ''}{hasQualification ? 'Qualifying evidence may require narrowing or refining the wording of the claim. ' : ''}{unresolvedVerification ? 'Some sources have not yet been checked at content level or independently corroborated.' : ''}</p>}
                  <div className="claim-synthesis-quality"><span>Researcher-assessed source quality: {group.qualityStrong} strong · {group.qualityModerate} moderate · {group.qualityLimited} limited · {group.qualityUnassessed} unassessed</span><span>Verification: {group.verificationContent} content checked · {group.verificationCorroborated} corroborated · {group.verificationOpened} opened · {group.verificationNotChecked} unchecked</span></div>
                  <div className="claim-synthesis-source-list">
                    <strong>Evidence considered</strong>
                    {group.records.map(record => <div className="claim-synthesis-source" key={record.id}>
                      <div className="claim-synthesis-source-heading"><b>{record.reference}</b><span className={'evidence-relationship-label relationship-'+(record.relationship || 'context')}>{record.relationship || 'context'}</span></div>
                      <p>{record.detail}</p>
                      <small>{record.kind} · {record.sourceQuality || 'unassessed'} quality · {record.verificationStatus || 'not_checked'}{record.assessmentRationale ? ' · '+record.assessmentRationale : ''}</small>
                      {record.sourceUrl && <a href={record.sourceUrl} target="_blank" rel="noopener noreferrer">Open cited source ↗</a>}
                    </div>)}
                  </div>
                  <label className="claim-synthesis-field">Synthesis / reasoned conclusion<textarea rows={3} value={synthesis.conclusion} onChange={event=>updateSynthesis({conclusion:event.target.value})} placeholder="State what the evidence, considered together, warrants. Distinguish what is explicit, what is inferred, and what remains uncertain."/></label>
                  <label className="claim-synthesis-field">Reasoning and treatment of counter-evidence<textarea rows={3} value={synthesis.reasoning} onChange={event=>updateSynthesis({reasoning:event.target.value})} placeholder="Explain why the evidence is weighed this way. Address challenging or qualifying material and note any unresolved questions."/></label>
                  <div className="claim-synthesis-footer">
                    <label>Research assessment<select value={synthesis.status} onChange={event=>updateSynthesis({status:event.target.value as ClaimSynthesisStatus})}><option value="under_review">Under review</option><option value="provisional">Provisional conclusion</option><option value="ready_for_doctrine">Ready for Doctrine review</option><option value="revisit">Revisit / insufficient evidence</option></select></label>
                    <button type="button" className="outline-button" disabled={!synthesis.conclusion.trim() || synthesis.status!=='ready_for_doctrine'} onClick={handoff}>Add to Doctrine notes</button>
                  </div>
                  <small className="claim-synthesis-saved">{synthesis.updatedAt ? 'Saved in this browser preview · '+new Date(synthesis.updatedAt).toLocaleString() : 'Not yet assessed'} · This is your research judgement, not an automated verdict.</small>
                </article>;
              })}
            </section>
            <div className="evidence-claim-register">
              <div className="evidence-claim-register-heading"><strong>Evidence balance</strong><span>{claimEvidenceGroups.length} claim{claimEvidenceGroups.length===1?'':'s'} · {currentPassageEvidence.length} evidence records</span></div>
              {claimEvidenceGroups.length===0 ? <p className="evidence-manager-empty">Claim evidence summaries will appear when you add source records.</p> : claimEvidenceGroups.map(group=><article className="evidence-claim-summary" key={group.claim.toLocaleLowerCase()}>
                <strong>{group.claim}</strong>
                <div className="evidence-relationship-counts"><span className="relationship-supports">{group.supports} supports</span><span className="relationship-challenges">{group.challenges} challenges</span><span className="relationship-qualifies">{group.qualifies} qualifies</span><span className="relationship-context">{group.context} context</span></div>
                <small>{group.records.length} linked sources · Counts describe how you classified the records; they are not a measure of proof.</small>
              </article>)}
            </div>
            <div className="evidence-audit-summary" role="status">
              <div><strong>Source verification</strong><span>{evidenceVerifiedCount} of {currentPassageEvidence.length} checked against the claim</span></div>
              <p>{evidenceNeedsReviewCount ? evidenceNeedsReviewCount + ' source record(s) still need content-level review or independent corroboration.' : currentPassageEvidence.length ? 'Every saved source has been marked as content-checked or corroborated by the researcher.' : 'Verification progress will appear when you add evidence.'} Opening a source alone does not establish that it supports the claim.</p>
            </div>
            <div className="evidence-filter-bar" aria-label="Filter evidence records">
              <span>Show</span>
              <button type="button" className={evidenceFilter==='all'?'active':''} aria-pressed={evidenceFilter==='all'} onClick={()=>setEvidenceFilter('all')}>All ({currentPassageEvidence.length})</button>
              <button type="button" className={evidenceFilter==='needs_review'?'active':''} aria-pressed={evidenceFilter==='needs_review'} onClick={()=>setEvidenceFilter('needs_review')}>Needs review ({evidenceNeedsReviewCount})</button>
              <button type="button" className={evidenceFilter==='supports'?'active':''} aria-pressed={evidenceFilter==='supports'} onClick={()=>setEvidenceFilter('supports')}>Supports</button>
              <button type="button" className={evidenceFilter==='challenges'?'active':''} aria-pressed={evidenceFilter==='challenges'} onClick={()=>setEvidenceFilter('challenges')}>Challenges</button>
              <button type="button" className={evidenceFilter==='qualifies'?'active':''} aria-pressed={evidenceFilter==='qualifies'} onClick={()=>setEvidenceFilter('qualifies')}>Qualifies</button>
              <button type="button" className={evidenceFilter==='context'?'active':''} aria-pressed={evidenceFilter==='context'} onClick={()=>setEvidenceFilter('context')}>Context</button>
            </div>
            <div className="evidence-manager-list" aria-live="polite">
              {currentPassageEvidence.length===0 ? <p className="evidence-manager-empty">No evidence records yet. Add a claim and connect it to its supporting source.</p> : visibleEvidenceRecords.length===0 ? <p className="evidence-manager-empty">No records match this filter. Choose another filter to see the remaining evidence.</p> : visibleEvidenceRecords.map(item=><article className="evidence-manager-item" key={item.id}>
                <div className="evidence-manager-item-top"><span>{stages.find(value=>value.id===item.stage)?.label} · {item.kind}</span><div className="evidence-manager-item-controls"><label className="evidence-record-relationship">Source quality<select aria-label={'Assess source quality for '+item.reference} value={item.sourceQuality||'unassessed'} onChange={event=>setEvidenceRecords(previous=>previous.map(record=>record.id===item.id?{...record,sourceQuality:event.target.value as EvidenceQuality}:record))}><option value="unassessed">Not assessed</option><option value="strong">Strong</option><option value="moderate">Moderate</option><option value="limited">Limited</option></select></label><label className="evidence-record-relationship">Verification<select aria-label={'Set source verification for '+item.reference} value={item.verificationStatus||'not_checked'} onChange={event=>setEvidenceRecords(previous=>previous.map(record=>record.id===item.id?{...record,verificationStatus:event.target.value as EvidenceVerification}:record))}><option value="not_checked">Not checked</option><option value="source_opened">Source opened</option><option value="content_checked">Content checked</option><option value="corroborated">Corroborated</option></select></label><label className="evidence-record-relationship">Claim relationship<select aria-label={'Classify evidence relationship for '+item.reference} value={item.relationship||'context'} onChange={event=>setEvidenceRecords(previous=>previous.map(record=>record.id===item.id?{...record,relationship:event.target.value as EvidenceRelationship}:record))}><option value="context">Context / background</option><option value="supports">Supports claim</option><option value="challenges">Challenges claim</option><option value="qualifies">Qualifies claim</option></select></label><button type="button" className="text-button" onClick={()=>setEvidenceRecords(previous=>previous.filter(record=>record.id!==item.id))} aria-label={'Delete evidence record '+item.reference}>Remove</button></div></div>
                <strong>{item.claim}</strong><b>{item.reference}</b><p>{item.detail}</p><label className="evidence-record-rationale">Assessment rationale<textarea rows={2} aria-label={'Assessment rationale for '+item.reference} value={item.assessmentRationale||''} onChange={event=>setEvidenceRecords(previous=>previous.map(record=>record.id===item.id?{...record,assessmentRationale:event.target.value}:record))} placeholder="Explain why this source has this relationship to the claim."/></label><label className="evidence-record-rationale">Source-quality rationale<textarea rows={2} aria-label={'Source-quality rationale for '+item.reference} value={item.sourceQualityRationale||''} onChange={event=>setEvidenceRecords(previous=>previous.map(record=>record.id===item.id?{...record,sourceQualityRationale:event.target.value}:record))} placeholder="Explain the basis for this source-quality judgement."/></label><label className="evidence-record-rationale">Verification notes<textarea rows={2} aria-label={'Verification notes for '+item.reference} value={item.verificationRationale||''} onChange={event=>setEvidenceRecords(previous=>previous.map(record=>record.id===item.id?{...record,verificationRationale:event.target.value}:record))} placeholder="What did you check, and against which source?"/></label>{item.source && <small>Source: {item.source}</small>}{item.sourceUrl && <a className="evidence-record-source" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Open source record ↗</a>}{item.sourceId && <small>Source identifier: {item.sourceId}</small>}
              </article>)}
            </div>
            <small className="evidence-manager-disclaimer">Preview only: records are stored in this browser, separately from production study data. Source accuracy and interpretation remain the researcher’s responsibility.</small>
          </section>
          </details>
          <div className="stage-footer"><button className="outline-button" type="button" onClick={() => move(-1)} disabled={stage==='observe'}>Previous stage</button><button className="primary-button" type="button" onClick={() => move(1)} disabled={stage==='apply'}>Next stage <Icon name="chevron"/></button></div>
        </section><aside className="active-study-source">
          <span className="eyebrow">{hasStudyFocus ? 'STUDY FOCUS' : 'SOURCE SCRIPTURE'}</span>
          <h2>{book} {chapter}{hasStudyFocus ? ':' + studyFocusCitation : ''}</h2>
          <p>{translation} · {hasStudyFocus ? studyFocusVerses.length + ' selected of ' + (bible?.verses.length || 0) + ' chapter verses' : (bible?.verses.length || 0) + ' verses'}</p>
          {hasStudyFocus && <div className="active-study-focus-actions" aria-label="Study focus controls">
            <button type="button" className="text-button" onClick={() => setShowFullChapterInStudy(value => !value)}>
              {showFullChapterInStudy ? 'Show selected verses only' : 'Show full chapter context'}
            </button>
            <button type="button" className="text-button" onClick={editStudyFocusInReader}>Edit selection</button>
            <button type="button" className="text-button" onClick={clearStudyFocus}>Clear focus</button>
          </div>}
          <div className="active-study-source-preview" role="group" aria-label={book + ' ' + chapter + (hasStudyFocus && !showFullChapterInStudy ? ' selected study verses' : ' full Scripture passage')}>
            {sourceVersesForStudy.length ? sourceVersesForStudy.map(verse => {
              const verseTags = previewMarkup[passageDraftKey]?.[String(verse.number)] || [];
              const selected = selectedVerseNumbers.includes(verse.number);
              const inStudyFocus = hasStudyFocus && studyFocusVerseNumbers.includes(verse.number);
              const classNames = [
                'active-study-source-verse',
                inStudyFocus ? 'study-focus' : '',
                selected ? 'selected' : ''
              ].filter(Boolean).join(' ');
              return <button key={verse.number} type="button" className={classNames} aria-pressed={selected} onClick={() => {
                setSelectedVerseNumbers([verse.number]);
                verseSelectionAnchorRef.current = verse.number;
                setReaderNotice('Selected ' + book + ' ' + chapter + ':' + verse.number + ' from the study passage.');
              }}>
                <b>{verse.number}</b>
                <span>{verse.text}</span>
                {inStudyFocus && <small className="active-study-focus-flag">Study focus</small>}
                {verseTags.length > 0 && <small>{verseTags.map(tag => scriptureMarkupLabel(tag)).join(' · ')}</small>}
              </button>;
            }) : <p>Scripture passage loading…</p>}
          </div>
          {selectedVerseRecords.length > 0 && <div className="active-study-source-selection" role="status">
            <strong>Selected {selectedVerseCitation}</strong>
            <button type="button" className="text-button" onClick={() => {setEvidenceKind('Scripture');setEvidenceReference(selectedVerseCitation + ' · ' + translation);setEvidenceDetail(selectedVerseRecords.map(item => item.number + '. ' + item.text).join('\n'));setEvidenceSource('Bible text displayed in this preview · ' + translation);}}>Use selected verses as evidence</button>
          </div>}
          <button className="primary-button" type="button" onClick={() => setView('reader')}>Open Bible reader <Icon name="chevron"/></button>
        </aside></div>
      </section> : <div className="study-page">
        <section className="study-heading">
          <div><div className="eyebrow">INDUCTIVE STUDY <span>•</span> {bookInfo.testament === 'OT' ? 'OLD TESTAMENT' : 'NEW TESTAMENT'}</div><h1>{book} <em>{chapter}</em></h1><p>{book === 'Genesis' && chapter === 1 ? 'Creation · The beginning of all things' : 'Read the passage carefully before recording your study.'}</p></div>
          <div className="heading-actions">
            <label className="control-label" htmlFor="translation-select">TRANSLATION</label>
            <select id="translation-select" className="reading-select" value={translation} onChange={event => {
              const nextTranslation = event.target.value as BibleTranslation;
              writeSavedPassage({ book, chapter, translation: nextTranslation });
              setTranslation(nextTranslation);
            }}>
              {BIBLE_TRANSLATIONS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            <label className="control-label" htmlFor="book-select">BOOK</label>
            <select id="book-select" className="reading-select book-select" value={book} onChange={event => {
              const nextBook = event.target.value;
              writeSavedPassage({ book: nextBook, chapter: 1, translation });
              setBook(nextBook);
              setChapter(1);
            }}>
              <optgroup label="Old Testament">{BIBLE_BOOKS.filter(item => item.testament === 'OT').map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</optgroup>
              <optgroup label="New Testament">{BIBLE_BOOKS.filter(item => item.testament === 'NT').map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</optgroup>
            </select>
            <label className="control-label" htmlFor="chapter-select">CHAPTER</label>
            <select id="chapter-select" className="reading-select chapter-select" value={chapter} onChange={event => {
              const nextChapter = Number(event.target.value);
              writeSavedPassage({ book, chapter: nextChapter, translation });
              setChapter(nextChapter);
            }}>
              {Array.from({ length: bookInfo.chapters }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            <button className={showBookOverview ? 'soft-button book-overview-trigger active' : 'soft-button book-overview-trigger'} type="button" aria-expanded={showBookOverview} aria-controls="book-overview-panel" onClick={() => setShowBookOverview(value => !value)}>Book overview</button>
            <button className="primary-button open-study-workspace" type="button" onClick={() => setView('study')}>Open study workspace <Icon name="chevron"/></button>
          </div>
        </section>
        {showBookOverview && bookOverview && <section className="book-overview-panel" id="book-overview-panel" aria-label={book + ' book overview and outline'}>
          <div className="book-overview-top">
            <div>
              <span className="eyebrow">BOOK OVERVIEW · {bookInfo.testament === 'OT' ? 'OLD TESTAMENT' : 'NEW TESTAMENT'}</span>
              <h2>{book}</h2>
              <p>{bookOverview.overview}</p>
            </div>
            <button type="button" className="text-button book-overview-close" onClick={() => setShowBookOverview(false)} aria-label="Close book overview">Close ×</button>
          </div>
          <div className="book-overview-facts">
            <div><span>Literary type</span><strong>{bookOverview.genre}</strong></div>
            <div><span>Chapters</span><strong>{bookInfo.chapters}</strong></div>
            <div><span>Central theme</span><strong>{bookOverview.centralTheme}</strong></div>
          </div>
          <div className="book-overview-body">
            <article className="book-overview-purpose">
              <h3>Purpose and message</h3>
              <p>{bookOverview.purpose}</p>
            </article>
            <article className="book-overview-themes">
              <h3>Key themes</h3>
              <div>{bookOverview.keyThemes.map(theme => <span key={theme}>{theme}</span>)}</div>
            </article>
          </div>
          <div className="book-outline-heading">
            <div><h3>Book outline</h3><p>Use an outline section to open its starting chapter in the Bible reader.</p></div>
            <span>{bookOverview.outline.length} sections</span>
          </div>
          <ol className="book-outline-list">
            {bookOverview.outline.map((section, index) => <li key={section.startChapter}>
              <article className="book-outline-item">
                <div className="book-outline-title">
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div><strong>{section.title}</strong><small>Chapters {section.range}</small></div>
                </div>
                <p>{section.summary}</p>
                <button type="button" className="book-outline-open" onClick={() => openBookOutlineSection(section.startChapter)}>Open chapter {section.startChapter} <Icon name="chevron"/></button>
              </article>
            </li>)}
          </ol>
        </section>}
        <div className="workspace">
          <section className="scripture-panel" id="scripture-reader-panel">
            <div className="panel-heading"><div><span className="eyebrow">SCRIPTURE</span><h2>{book} {chapter}</h2></div></div>
            <div className="reader-sticky-tools" role="toolbar" aria-label="Bible reading tools">
              <div className="reader-sticky-copy"><strong>Reading tools</strong><span>Adjust text size and original-language word links</span></div>
              <div className="reader-tools">
                <button className="tool-button" type="button" onClick={() => setFontSize(v=>Math.max(16,v-1))} aria-label="Decrease Scripture text size" title="Decrease Scripture text size">A−</button>
                <button className="tool-button" type="button" onClick={() => setFontSize(v=>Math.min(25,v+1))} aria-label="Increase Scripture text size" title="Increase Scripture text size">A+</button>
                <button className={showStrongs ? 'tool-button strongs-toggle active' : 'tool-button strongs-toggle'} type="button" aria-label="Toggle Strong’s word links" title="Show or hide Strong’s word links" aria-pressed={showStrongs} onClick={() => setShowStrongs(value => !value)}>Strong’s words {showStrongs ? 'On' : 'Off'}</button>
              </div>
            </div>
            <div className="reading-meta"><span>{translation === 'KJV' ? 'King James Version' : translation === 'BSB' ? 'Berean Standard Bible' : translation}</span><span>{chapter} of {bookInfo.chapters}</span></div>{showStrongs && <p className="strongs-instruction">Click an underlined Strong’s word in the passage to open its dictionary entry and plain-language grammar explanation.</p>}
            <div className="reader-navigation">
              <button type="button" className="outline-button" onClick={() => changeChapter(-1)} disabled={book === BIBLE_BOOKS[0].name && chapter === 1}>← Previous</button>
              <span>{book} {chapter}</span>
              <button type="button" className="outline-button" onClick={() => changeChapter(1)} disabled={book === BIBLE_BOOKS[BIBLE_BOOKS.length - 1].name && chapter === bookInfo.chapters}>Next →</button>
            </div>
            <div className="markup-toolbar" aria-label="Scripture observation markup">
              <div className="markup-toolbar-heading"><strong>Observation markup</strong><span>{selectedTextMarkup ? 'Selected text: “' + selectedTextMarkup.text + '”' : selectedVerse === null ? 'Select a verse or highlight words in the text.' : 'Selected verse: ' + book + ' ' + chapter + ':' + selectedVerse}</span></div>
              <div className="markup-options" aria-label="General observation categories">
                {observationMarkupTypes.map(type => {
                  const active = selectedTextMarkup ? (previewWordMarkup[passageDraftKey]?.[String(selectedTextMarkup.verse)] || []).some(range => range.start === selectedTextMarkup.start && range.end === selectedTextMarkup.end && range.tags.includes(type.id)) : selectedVerseNumbers.length > 0 && selectedVerseNumbers.every(verseNumber => (previewMarkup[passageDraftKey]?.[String(verseNumber)] || []).includes(type.id));
                  return <button key={type.id} type="button" className={active ? 'markup-chip active' : 'markup-chip'} aria-pressed={active} title={type.label + (active ? ' · remove from verse' : ' · add to verse')} disabled={selectedTextMarkup === null && selectedVerseNumbers.length === 0} onClick={() => { if (selectedTextMarkup) setPreviewWordMarkup(previous => toggleWordMarkup(previous, passageDraftKey, selectedTextMarkup.verse, selectedTextMarkup.start, selectedTextMarkup.end, type.id)); else if (selectedVerseNumbers.length) setPreviewMarkup(previous => selectedVerseNumbers.reduce((next, verseNumber) => toggleVerseMarkup(next, passageDraftKey, verseNumber, type.id), previous)); }}>
                    <span className="markup-symbol">{type.symbol}</span>{type.label}
                  </button>;
                })}
              </div>
              <p className="markup-storage-note">{selectedTextMarkup ? 'These markings apply to the highlighted words or phrase. Clear the text selection to mark whole verses.' : 'Highlight a word or phrase to mark only that text, or select whole verses to mark the complete verses. Markings are saved in this browser preview only.'}</p>
              
              <div className="markup-tools-row">
                <button className="text-button relationship-panel-toggle" type="button" onClick={() => setShowRelationshipPanel(value => !value)} aria-expanded={showRelationshipPanel} aria-controls="relationship-markup-sidebar">{showRelationshipPanel ? 'Hide connecting words panel' : 'Show connecting words panel'}</button>
                <button className="text-button" type="button" onClick={() => setShowObservationIndex(value => !value)} aria-expanded={showObservationIndex}>{showObservationIndex ? 'Hide observation index' : 'Open observation index'}</button>
                <div className="markup-legend" aria-label="General observation markup legend">{observationMarkupTypes.map(type => <span key={type.id}><i style={{backgroundColor:markupColors[type.id]}} />{type.label}</span>)}</div>
                <button className="text-button" type="button" onClick={() => setShowMarkupReview(value => !value)} aria-expanded={showMarkupReview}>{showMarkupReview ? 'Hide markup review' : 'Review passage markings'}</button>
              </div>
              <div className="markup-color-settings"><strong>Category colours</strong>{SCRIPTURE_MARKUP_TYPES.map(type => <label key={type.id}>{scriptureMarkupLabel(type.id)}<input aria-label={scriptureMarkupLabel(type.id) + ' markup colour'} type="color" value={markupColors[type.id]} onChange={event => setMarkupColors(previous => ({...previous,[type.id]:event.target.value}))} /></label>)}</div>
              {showObservationIndex && <section className="markup-review observation-index" aria-label="Study observation index">
                <div className="markup-review-heading"><strong>Observation index · All saved passages</strong><span>Review, search and revisit observations across your study</span></div>
                {(() => {
                  const phraseEntries = Object.entries(previewWordMarkup).flatMap(([passage, verses]) => Object.entries(verses).flatMap(([verse, ranges]) => ranges.map((range,index) => {
                    const chapterData = passage === passageDraftKey ? bible : observationIndexChapters[passage];
                    const verseText = chapterData?.verses.find(item => item.number === Number(verse))?.text || '';
                    return { passage, verse:Number(verse), start:range.start, end:range.end, text:verseText ? verseText.slice(range.start,range.end) : 'Scripture text unavailable', tags:range.tags, key:'w-'+passage+'-'+verse+'-'+index, kind:'Phrase' as const };
                  })));
                  const verseEntries = Object.entries(previewMarkup).flatMap(([passage, verses]) => Object.entries(verses).map(([verse,tags]) => {
                    const chapterData = passage === passageDraftKey ? bible : observationIndexChapters[passage];
                    const verseText = chapterData?.verses.find(item => item.number === Number(verse))?.text || '';
                    return {passage,verse:Number(verse),text:verseText || 'Scripture text unavailable',tags,key:'v-'+passage+'-'+verse,kind:'Verse' as const};
                  }));
                  const entries = [...phraseEntries,...verseEntries];
                  const bibleBookOrder = new Map(BIBLE_BOOKS.map((book,index) => [book.name,index]));
                  const query = observationIndexSearch.trim().toLocaleLowerCase();
                  const categoryCounts = SCRIPTURE_MARKUP_TYPES.reduce((counts,type) => {
                    counts[type.id] = entries.filter(entry => entry.tags.includes(type.id)).length;
                    return counts;
                  }, {} as Record<string,number>);
                  const filtered = entries.filter(entry =>
                    (observationIndexKind === 'all' || entry.kind === observationIndexKind) &&
                    (observationIndexCategory === 'all' || entry.tags.includes(observationIndexCategory as WordMarkupRange['tags'][number])) &&
                    (!query || (entry.passage.replace('|',' ') + ':' + entry.verse + ' ' + entry.text + ' ' + entry.tags.join(' ') + ' ' + entry.kind).toLocaleLowerCase().includes(query))
                  ).sort((a,b) => {
                    const [ab,ac] = a.passage.split('|'); const [bb,bc] = b.passage.split('|');
                    const aPosition = a.kind === 'Phrase' ? a.start : Number.MAX_SAFE_INTEGER;
                    const bPosition = b.kind === 'Phrase' ? b.start : Number.MAX_SAFE_INTEGER;
                    return (bibleBookOrder.get(ab) ?? Number.MAX_SAFE_INTEGER) - (bibleBookOrder.get(bb) ?? Number.MAX_SAFE_INTEGER) || Number(ac)-Number(bc) || a.verse-b.verse || aPosition-bPosition || a.kind.localeCompare(b.kind);
                  });
                  const uniqueVerses = new Set(filtered.map(entry => entry.passage+'|'+entry.verse)).size;
                   const phraseCount = filtered.filter(entry => entry.kind === 'Phrase').length;
                   const wholeVerseCount = filtered.length - phraseCount;
                  const groups = filtered.reduce((map,entry) => {
                    const existing = map.get(entry.passage);
                    if (existing) existing.push(entry);
                    else map.set(entry.passage,[entry]);
                    return map;
                  }, new Map<string, typeof filtered>());
                  return <>
                    <div className="observation-index-summary"><span><strong>{filtered.length}</strong> markings</span><span><strong>{phraseCount}</strong> phrases</span><span><strong>{wholeVerseCount}</strong> whole verses</span><span><strong>{uniqueVerses}</strong> verses</span><span><strong>{groups.size}</strong> chapters</span></div>
                    <div className="observation-index-controls">
                      <label className="markup-search-label">Search observations<input type="search" value={observationIndexSearch} onChange={event => setObservationIndexSearch(event.target.value)} placeholder="Search words, verses or passages…" /></label>
                      <label className="markup-search-label">Observation category<select value={observationIndexCategory} onChange={event => setObservationIndexCategory(event.target.value)}><option value="all">All categories</option>{SCRIPTURE_MARKUP_TYPES.map(type => <option key={type.id} value={type.id}>{scriptureMarkupLabel(type.id)} ({categoryCounts[type.id] || 0})</option>)}</select></label>
                      <label className="markup-search-label">Marking type<select value={observationIndexKind} onChange={event => setObservationIndexKind(event.target.value as typeof observationIndexKind)}><option value="all">Phrases and whole verses</option><option value="Phrase">Highlighted phrases</option><option value="Verse">Whole-verse markings</option></select></label>
                    </div>
                    {(observationIndexSearch || observationIndexCategory !== 'all' || observationIndexKind !== 'all') && <div className="observation-index-clear-row"><button type="button" onClick={() => {setObservationIndexSearch('');setObservationIndexCategory('all');setObservationIndexKind('all');}}>Clear search and filters</button></div>}
                    <div className="observation-index-export-row"><button type="button" className="text-button" disabled={!filtered.length} onClick={() => {const content=filtered.map(entry => entry.passage.replace('|',' ') + ':' + entry.verse + ' (' + translation + ') · ' + entry.kind + ' · ' + entry.text + ' · ' + entry.tags.map(tag=>scriptureMarkupLabel(tag)).join(', ')).join('\n\n');void (async()=>{try{await navigator.clipboard.writeText(content);setObservationIndexNotice(filtered.length+' observation '+(filtered.length===1?'copied':'entries copied')+'.');}catch{setObservationIndexNotice('Copy is unavailable in this browser.');}})();}}>Copy {filtered.length} filtered {filtered.length===1?'observation':'observations'}</button>{observationIndexNotice && <span role="status">{observationIndexNotice}</span>}</div>
                    {observationIndexStatus === 'loading' && <p className="markup-review-empty">Loading Scripture text for marked passages…</p>}
                    {groups.size ? <div className="observation-index-groups">{Array.from(groups.entries()).map(([passage,groupEntries]) => <section className="observation-index-group" key={passage}>
                      <div className="observation-index-group-heading"><strong>{passage.replace('|',' ')}</strong><span>{groupEntries.length} {groupEntries.length===1?'marking':'markings'}</span></div>
                      <ul className="markup-review-list observation-index-list">{groupEntries.map(entry => <li key={entry.key}><button type="button" className="observation-index-entry" onClick={() => {const [targetBook,targetChapter]=entry.passage.split('|');setBook(targetBook);setChapter(Number(targetChapter));setView('reader');setSelectedVerseNumbers([entry.verse]);verseSelectionAnchorRef.current=entry.verse;setShowObservationIndex(false);}}><strong>{entry.verse} <small>{entry.kind}</small></strong><span>{entry.text}</span><small>{entry.tags.map(tag=>SCRIPTURE_MARKUP_TYPES.find(type=>type.id===tag)?.label||tag).join(' · ')}</small></button><button type="button" className="observation-index-remove" aria-label={'Remove '+entry.kind.toLowerCase()+' marking from '+entry.passage.replace('|',' ')+':'+entry.verse} onClick={() => {if(entry.kind==='Phrase'){setPreviewWordMarkup(previous=>{const verses={...(previous[entry.passage]||{})};const remaining=(verses[String(entry.verse)]||[]).filter(range=>range.start!==entry.start||range.end!==entry.end);if(remaining.length)verses[String(entry.verse)]=remaining;else delete verses[String(entry.verse)];const next={...previous};if(Object.keys(verses).length)next[entry.passage]=verses;else delete next[entry.passage];return next;});}else{setPreviewMarkup(previous=>{const verses={...(previous[entry.passage]||{})};delete verses[String(entry.verse)];const next={...previous};if(Object.keys(verses).length)next[entry.passage]=verses;else delete next[entry.passage];return next;});}setReaderNotice('Observation marking removed.');}} title="Remove this marking">×</button>{entry.tags.length > 1 && <div className="observation-index-tag-actions" aria-label="Remove individual observation categories">{entry.tags.map(tag => {const type=SCRIPTURE_MARKUP_TYPES.find(item=>item.id===tag);return <button key={tag} type="button" title={'Remove '+(type?.label||tag)+' only'} aria-label={'Remove only '+(type?.label||tag)+' from '+entry.kind.toLowerCase()+' marking at '+entry.passage.replace('|',' ')+':'+entry.verse} onClick={() => {if(entry.kind==='Phrase'){setPreviewWordMarkup(previous=>{const verses={...(previous[entry.passage]||{})};const ranges=(verses[String(entry.verse)]||[]).flatMap(range=>{if(range.start!==entry.start||range.end!==entry.end)return [range];const tags=range.tags.filter(item=>item!==tag);return tags.length?[{...range,tags}]:[];});if(ranges.length)verses[String(entry.verse)]=ranges;else delete verses[String(entry.verse)];const next={...previous};if(Object.keys(verses).length)next[entry.passage]=verses;else delete next[entry.passage];return next;});}else{setPreviewMarkup(previous=>{const verses={...(previous[entry.passage]||{})};const tags=(verses[String(entry.verse)]||[]).filter(item=>item!==tag);if(tags.length)verses[String(entry.verse)]=tags;else delete verses[String(entry.verse)];const next={...previous};if(Object.keys(verses).length)next[entry.passage]=verses;else delete next[entry.passage];return next;});}setReaderNotice((type?.label||'Category')+' removed.');}}>{type?.label||tag} ×</button>;})}</div>}</li>)}</ul>
                    </section>)}</div> : <p className="markup-review-empty">{entries.length ? 'No observations match these filters.' : 'No observations have been marked in your saved preview studies yet.'}</p>}
                  </>;
                })()}
              </section>}
              {showMarkupReview && <section className="markup-review" aria-label="Passage markup review">
                <div className="markup-review-heading"><strong>{book} {chapter} · Markup review</strong><span>Find occurrences and revisit marked verses</span></div>
                <label className="markup-search-label">Find a marked word or phrase<input type="search" value={markupSearch} onChange={event => setMarkupSearch(event.target.value)} placeholder="Search within this chapter…" /></label>
                {(() => {
                  const rows = (bible?.verses || []).flatMap(verse => {
                    const wholeTags = previewMarkup[passageDraftKey]?.[String(verse.number)] || [];
                    const ranges = previewWordMarkup[passageDraftKey]?.[String(verse.number)] || [];
                    const snippets = ranges.map(range => ({text:verse.text.slice(range.start,range.end),tags:range.tags}));
                    const matches = snippets.filter(item => !markupSearch.trim() || item.text.toLocaleLowerCase().includes(markupSearch.trim().toLocaleLowerCase()));
                    const wholeMatch = wholeTags.length && (!markupSearch.trim() || verse.text.toLocaleLowerCase().includes(markupSearch.trim().toLocaleLowerCase()));
                    return [...matches.map(item => ({verse:verse.number,text:item.text,tags:item.tags})), ...(wholeMatch ? [{verse:verse.number,text:verse.text,tags:wholeTags}] : [])];
                  });
                  return rows.length ? <ul className="markup-review-list">{rows.map((row,index)=><li key={row.verse+'-'+index}><button type="button" onClick={() => {setSelectedVerseNumbers([row.verse]);verseSelectionAnchorRef.current=row.verse;setShowMarkupReview(false);}}><strong>{book} {chapter}:{row.verse}</strong><span>{row.text}</span><small>{row.tags.map(tag => scriptureMarkupLabel(tag)).join(' · ')}</small></button></li>)}</ul> : <p className="markup-review-empty">No markings match this search in the current chapter.</p>;
                })()}
              </section>}
            </div>
            <div className="reader-content-layout">
              {showRelationshipPanel && <aside id="relationship-markup-sidebar" className="markup-relationship-sidebar" aria-label="Relationship conjunction and connecting word categories">
                <div className="markup-relationship-sidebar-heading">
                  <div><span className="eyebrow">OBSERVATION TOOL</span><h3>Connecting words</h3><p>Relationship conjunctions and connecting-word functions</p></div>
                  <button type="button" className="markup-sidebar-close" onClick={() => setShowRelationshipPanel(false)} aria-label="Hide connecting words panel">×</button>
                </div>
                {selectedTextMarkup ? <div className="markup-selected-connector" aria-live="polite">
                  <span className="eyebrow">SELECTED CONNECTING WORD</span>
                  <strong>“{selectedTextMarkup.text}”</strong>
                  <small>{book} {chapter}:{selectedTextMarkup.verse}</small>
                  <button type="button" className="text-button" onClick={() => {setSelectedTextMarkup(null);window.getSelection()?.removeAllRanges();}}>Clear text selection</button>
                </div> : selectedVerseNumbers.length ? <div className="markup-selected-connector" aria-live="polite">
                  <span className="eyebrow">{selectedVerseNumbers.length === 1 ? 'SELECTED VERSE' : 'SELECTED VERSES'}</span>
                  <strong>{selectedVerseCitation}</strong>
                  <small>Select a connecting word in the passage to apply a phrase-level category.</small>
                </div> : <p className="markup-relationship-help">Select a connecting word or phrase in the passage. Then choose the function it serves in its sentence. The same word can serve different functions depending on its context.</p>}
                <div className="markup-relationship-grid">
                  {relationshipMarkupTypes.map(type => {
                    const active = selectedTextMarkup ? (previewWordMarkup[passageDraftKey]?.[String(selectedTextMarkup.verse)] || []).some(range => range.start === selectedTextMarkup.start && range.end === selectedTextMarkup.end && range.tags.includes(type.id)) : selectedVerseNumbers.length > 0 && selectedVerseNumbers.every(verseNumber => (previewMarkup[passageDraftKey]?.[String(verseNumber)] || []).includes(type.id));
                    return <button key={type.id} type="button" className={active ? 'markup-relationship-chip active' : 'markup-relationship-chip'} aria-pressed={active} aria-label={type.label + '. Examples: ' + (type.examples || '') + (type.explanation ? '. ' + type.explanation : '')} title={type.label + ': ' + (type.examples || '')} disabled={selectedTextMarkup === null && selectedVerseNumbers.length === 0} onClick={() => { if (selectedTextMarkup) setPreviewWordMarkup(previous => toggleWordMarkup(previous, passageDraftKey, selectedTextMarkup.verse, selectedTextMarkup.start, selectedTextMarkup.end, type.id)); else if (selectedVerseNumbers.length) setPreviewMarkup(previous => selectedVerseNumbers.reduce((next, verseNumber) => toggleVerseMarkup(next, passageDraftKey, verseNumber, type.id), previous)); }}>
                      <span className="markup-relationship-swatch" style={{backgroundColor:markupColors[type.id]}}>{type.symbol}</span>
                      <span className="markup-relationship-copy"><em>{type.label}</em><small>{type.examples}</small>{type.explanation && <small className="markup-relationship-explanation">{type.explanation}</small>}</span>
                    </button>;
                  })}
                </div>
              </aside>}
              <div className="reader-content-main">
                <p className="verse-selection-hint">Click verses to add or remove them. Hold Shift and click another verse to select the entire passage between them.</p>
            <VisualMarkupEditor book={book} chapter={chapter} translation={translation} verses={bible?.verses || []} fontSize={fontSize} onSave={saveVisualMarkup}>
            <div className="verse-list" style={{fontSize, ...Object.fromEntries(SCRIPTURE_MARKUP_TYPES.map(type => ['--markup-'+type.id, markupColors[type.id]])) as React.CSSProperties}} aria-live="polite" aria-label="Bible verses. Click to select individual verses; Shift-click another verse to select a continuous passage.">
              {loadingBible && <div className="reader-message" role="status">Loading {book} {chapter}…</div>}
              {!loadingBible && bibleError && <div className="reader-error" role="alert"><strong>Scripture could not be loaded.</strong><p>{bibleError}</p><button className="outline-button" type="button" onClick={() => setReaderReload(value => value + 1)}>Try again</button></div>}
              {!loadingBible && !bibleError && bible?.verses.map(verse => {
                const tags = previewMarkup[passageDraftKey]?.[String(verse.number)] || [];
                return <div key={verse.number} className={selectedVerseNumbers.includes(verse.number)?'verse selected-verse':'verse'} data-verse-number={verse.number}><button type="button" className="verse-number" aria-label={'Select verse ' + verse.number} aria-pressed={selectedVerseNumbers.includes(verse.number)} onClick={event=>{if(event.shiftKey && verseSelectionAnchorRef.current !== null){setSelectedVerseNumbers(selectVerseRange(verseSelectionAnchorRef.current,verse.number));}else{setSelectedVerseNumbers(current => toggleVerseSelection(current,verse.number));verseSelectionAnchorRef.current=verse.number;}setSelectedTextMarkup(null);window.getSelection()?.removeAllRanges();setShowAddToStudy(false);setReaderNotice('');}}>{verse.number}</button><p onMouseUp={event=>{const offsets=getSelectedTextOffsets(event.currentTarget, window.getSelection());if(offsets){const selected=window.getSelection()?.toString().trim();if(selected){setSelectedVerseNumbers([]);verseSelectionAnchorRef.current=null;setShowAddToStudy(false);setSelectedTextMarkup({verse:verse.number,...offsets,text:selected});}}}} onKeyUp={event=>{const offsets=getSelectedTextOffsets(event.currentTarget, window.getSelection());if(offsets){const selected=window.getSelection()?.toString().trim();if(selected){setSelectedVerseNumbers([]);verseSelectionAnchorRef.current=null;setShowAddToStudy(false);setSelectedTextMarkup({verse:verse.number,...offsets,text:selected});}}}}>{renderVerseWithAnnotations(verse.text, bible?.annotations?.[String(verse.number)] || [], showStrongs, previewWordMarkup[passageDraftKey]?.[String(verse.number)] || [], (start, end) => {
                  setPreviewWordMarkup(previous => {
                    const passage = { ...(previous[passageDraftKey] || {}) };
                    const remaining = (passage[String(verse.number)] || []).filter(range => range.end <= start || range.start >= end);
                    if (remaining.length) passage[String(verse.number)] = remaining; else delete passage[String(verse.number)];
                    const next = { ...previous };
                    if (Object.keys(passage).length) next[passageDraftKey] = passage; else delete next[passageDraftKey];
                    return next;
                  });
                  setSelectedTextMarkup(null);
                  setReaderNotice('Highlight removed.');
                }, (id, word, annotation) => { void openLexicon(id, word, annotation, verse.number); })}{tags.length > 0 && <span className="verse-markup-tags" aria-label={'Observation tags: ' + tags.map(tag => scriptureMarkupLabel(tag)).join(', ')}>{tags.map(tag => { const type = SCRIPTURE_MARKUP_TYPES.find(item => item.id === tag); return <span className="verse-markup-tag" key={tag}>{type?.symbol} {type ? scriptureMarkupLabel(type.id) : tag}</span>; })}</span>}</p></div>;
              })}
              {!loadingBible && !bibleError && !bible?.verses.length && <div className="reader-message">No verse text was returned for this passage.</div>}
            </div>
            </VisualMarkupEditor>
            {selectedVerseNumbers.length > 0 && selectedVerseRecords.length > 0 && <div className="verse-action-dock" aria-label="Actions for selected verses">
              <div className="verse-action-context"><div className="verse-action-context-heading"><span className="eyebrow">{selectedVerseRecords.length === 1 ? 'SELECTED VERSE' : 'SELECTED VERSES · ' + selectedVerseRecords.length}</span><button type="button" className="text-button clear-verse-selection" onClick={() => {setSelectedVerseNumbers([]);verseSelectionAnchorRef.current=null;setShowAddToStudy(false);setReaderNotice('Verse selection cleared.');}} aria-label="Clear selected verses">Clear selection ×</button></div><strong>{selectedVerseCitation}</strong><span>{selectedVerseRecords.map(item => item.text).join(' ')}</span></div>
              <div className="verse-action-buttons">
                <button type="button" className="verse-action primary" onClick={() => void copySelectedVerse()}><span aria-hidden="true">▢</span>{selectedVerseRecords.length === 1 ? "Copy verse" : "Copy verses"}</button>
                <button type="button" className="verse-action" onClick={() => setShowAddToStudy(value => !value)} disabled={!selectedVerseRecord}><span aria-hidden="true">＋</span>Add to study</button>
                <button type="button" className="verse-action" onClick={setStudyFocusFromSelection} disabled={!selectedVerseRecords.length} title="Save the selected verses as the focus of this chapter study"><span aria-hidden="true">◎</span>Set study focus</button>
                <button type="button" className="verse-action" onClick={() => void openReaderCrossReferences()} disabled={!selectedVerseRecord || selectedVerseRecords.length > 1} aria-expanded={showReaderCrossReferences} title="Show standard Scripture references for the selected verse"><span aria-hidden="true">↔</span>Cross references</button>
                <button type="button" className="verse-action" onClick={openVerseCrossReference} disabled={!selectedVerseRecord || selectedVerseRecords.length > 1} title={selectedVerseRecords.length > 1 ? "Link passage is available when one verse is selected." : "Link selected verse to another passage"}><span aria-hidden="true">↗</span>{selectedVerseRecords.length > 1 ? "Link one verse" : "Link passage"}</button>
                <label className="observation-category-control">Observation type<select className="reading-select" value={observationCategory} onChange={event => setObservationCategory(event.target.value)}><option>General observation</option><option>Repeated word or phrase</option><option>Command or instruction</option><option>Promise</option><option>Contrast or comparison</option><option>Question</option><option>Cause and effect</option><option>Connecting word</option><option>Person, action or response</option><option>Structure</option></select></label><button type="button" className="verse-action" onClick={addVerseAsObservation} disabled={!selectedVerseRecord}><span aria-hidden="true">✎</span>Add observation</button>
              </div>
              {showReaderCrossReferences && <section className="add-to-study-panel reader-cross-reference-panel" aria-label={'Cross references for '+selectedVerseCitation}>
                <div><strong>Cross references · {selectedVerseCitation}</strong><button type="button" className="text-button" onClick={() => setShowReaderCrossReferences(false)}>Close</button></div>
                {readerCrossReferenceStatus === 'loading' && <p role="status">Loading related Scripture passages…</p>}
                {readerCrossReferenceStatus === 'error' && <p role="alert">Cross references could not be loaded. You can try again.</p>}
                {readerCrossReferenceStatus === 'loaded' && (() => {
                  const rows = readerCrossReferenceRows;
                  const links = rows.flatMap(row => row.references.map(ref => ({row,ref})));
                  return links.length ? <><div className="standard-reference-links">{links.map(({row,ref},index)=><button type="button" key={row.id+'-'+index} onClick={() => {
                    if (ref.book === book && ref.chapter === chapter) {
                      if (ref.verse !== null) { setSelectedVerseNumbers(Array.from({length:(ref.endVerse || ref.verse)-ref.verse+1},(_,i)=>ref.verse!+i)); verseSelectionAnchorRef.current=ref.verse; }
                    } else {
                      referenceNavigationRef.current={book:ref.book,chapter:ref.chapter,start:ref.verse || 1,end:ref.endVerse || ref.verse || 1};
                      setBook(ref.book); setChapter(ref.chapter);
                    }
                    setShowReaderCrossReferences(false);
                  }}>{ref.label}</button>)}</div><p>These are textual links, not conclusions. Read each passage in its own context.</p></> : <p>No standard cross-references are listed for this verse.</p>;
                })()}
              </section>}
              {showAddToStudy && <div className="add-to-study-panel">
                <div><strong>Add {selectedVerseRecords.length === 1 ? 'verse' : selectedVerseRecords.length + ' verses'} · {selectedVerseCitation} to a study</strong><button type="button" className="text-button" onClick={() => setShowAddToStudy(false)}>Close</button></div>
                <label htmlFor="add-verse-study-target">Choose a study</label>
                <select id="add-verse-study-target" className="reading-select" value={addToStudyTarget} onChange={event => setAddToStudyTarget(event.target.value)}>
                  <option value="current">Current study · {book} {chapter}</option>
                  {allPreviewLibraryEntries.filter(entry => entry.book + '|' + entry.chapter !== passageDraftKey).map(entry => <option key={entry.book + '|' + entry.chapter} value={entry.book + '|' + entry.chapter}>{entry.book} {entry.chapter}</option>)}
                </select>
                <div className="add-to-study-actions"><button type="button" className="primary-button" onClick={() => appendVerseToStudy(addToStudyTarget === 'current' ? passageDraftKey : addToStudyTarget)}>Add to selected study</button><button type="button" className="outline-button" onClick={() => appendVerseToStudy(passageDraftKey)}>Create study for this passage</button></div>
                <p>Preview studies are saved in this browser only. The verse will be added to the Observation stage.</p>
              </div>}
              {readerNotice && <p className="verse-action-notice" role="status">{readerNotice}</p>}
            </div>}
            <div className="reader-footer"><span>Text source: {bible?.source || 'Bible text provider'} · Strong’s annotations are {showStrongs ? 'on' : 'off'}.</span></div>
              </div>
            </div>
            {selectedTextMarkup && <div className="selected-text-markup-dock" role="region" aria-label="Quick markup for selected Scripture text">
              <div className="selected-text-markup-heading">
                <div className="selected-text-markup-context">
                  <span className="eyebrow">SELECTED TEXT · {book} {chapter}:{selectedTextMarkup.verse}</span>
                  <strong>“{selectedTextMarkup.text}”</strong>
                  <small>Choose a category to mark these words without leaving the passage.</small>
                </div>
                <button type="button" className="selected-text-markup-clear" onClick={() => { setSelectedTextMarkup(null); window.getSelection()?.removeAllRanges(); }} aria-label="Clear selected text">Clear ×</button>
              </div>
              <div className="selected-text-markup-options" role="toolbar" aria-label="Observation markup categories">
                {observationMarkupTypes.map(type => {
                  const active = (previewWordMarkup[passageDraftKey]?.[String(selectedTextMarkup.verse)] || []).some(range =>
                    range.start === selectedTextMarkup.start && range.end === selectedTextMarkup.end && range.tags.includes(type.id)
                  );
                  return <button key={type.id} type="button"
                    className={active ? 'selected-text-markup-chip active' : 'selected-text-markup-chip'}
                    aria-pressed={active}
                    title={type.label + (active ? ' · remove from selected text' : ' · apply to selected text')}
                    onClick={() => {
                      setPreviewWordMarkup(previous =>
                        toggleWordMarkup(previous, passageDraftKey, selectedTextMarkup.verse, selectedTextMarkup.start, selectedTextMarkup.end, type.id)
                      );
                      setReaderNotice(type.label + (active ? ' markup removed.' : ' markup applied.'));
                      setSelectedTextMarkup(null);
                      window.getSelection()?.removeAllRanges();
                    }}>
                    <span className="markup-symbol">{type.symbol}</span>{type.label}
                  </button>;
                })}
              </div>
            </div>}
            {selectedMorphology || lexiconLoading || lexiconError || lexicon ? <section className={lexiconExpanded ? 'lexicon-panel word-study-sheet expanded' : 'lexicon-panel word-study-sheet'} aria-live="polite" aria-label="Strong's lexicon entry">
              <button type="button" className="word-study-handle" onClick={() => setLexiconExpanded(value => !value)} aria-expanded={lexiconExpanded}><span aria-hidden="true"/><span>{lexiconExpanded ? 'Show less' : 'Expand word study'}</span></button>
              <div className="lexicon-heading"><div><span className="eyebrow">WORD STUDY · {lexicon?.id || 'LOADING'}</span><h3>{lexiconWord}</h3></div><div className="word-study-heading-actions"><button className="word-study-expand-button" type="button" onClick={() => setLexiconExpanded(value => !value)} aria-expanded={lexiconExpanded}>{lexiconExpanded ? 'Collapse' : 'Expand'}</button><button className="tool-button" type="button" onClick={() => { lexiconRequestRef.current += 1; lexiconOccurrencesRequestRef.current += 1; pendingLexiconOccurrenceNavigationRef.current = null; setLexicon(null); setLexiconHistory([]); setSelectedMorphology(null); setLexiconError(''); setLexiconWord(''); setLexiconLoading(false); setLexiconOccurrences([]); setLexiconOccurrencesStatus('idle'); setLexiconOccurrencesError(''); setLexiconOccurrencesVisibleCount(30); setLexiconExpanded(false); }} aria-label="Close lexicon entry">×</button></div></div>
              {lexiconHistory.length > 0 && <button type="button" className="lexicon-back-link" onClick={returnToPreviousLexicon}>← Back to {lexiconHistory[lexiconHistory.length - 1].entry.id} · {lexiconHistory[lexiconHistory.length - 1].entry.lemma}</button>}
              {lexiconLoading && <p className="lexicon-status">Loading verified lexicon data…</p>}
              {lexiconError && <p className="lexicon-error" role="alert">{lexiconError}</p>}
              {selectedMorphologyLabel && <section className="morphology-explainer" aria-label="Grammar and morphology explanation"><div className="morphology-explainer-heading"><div><span className="eyebrow">WORD FORM · PLAIN-LANGUAGE GUIDE</span><h4>Understanding the grammar</h4></div><span className="morphology-language">{selectedMorphology?.language || 'Original language'}</span></div><p className="morphology-raw">{selectedMorphologyLabel}</p>{selectedMorphologyExplanation.length ? <div className="morphology-term-list">{selectedMorphologyExplanation.map((item,index)=><article className="morphology-term" key={item.title + index}><strong>{item.term} <span>— {item.title}</span></strong><p>{item.explanation}</p></article>)}</div> : <p className="morphology-unavailable">A plain-language explanation is not yet available for this particular parsing label. The original morphology label is shown above.</p>}<p className="morphology-caution">Grammar identifies the form; it does not by itself settle the meaning of the verse. Check the verb, clause, author’s argument and wider context before drawing an interpretation.</p></section>}{selectedMorphology && !selectedMorphologyLabel && <div className="morphology-unavailable">This KJV source provides a Strong’s number for the selected word, but not its occurrence morphology. <button type="button" className="text-button" onClick={() => { lexiconRequestRef.current += 1; setTranslation('BSB'); setLexicon(null); setSelectedMorphology(null); setLexiconWord(''); setLexiconError(''); setLexiconLoading(false); }}>Open this passage in BSB interlinear</button> to inspect source-backed word morphology.</div>}{lexicon && <><div className="lexicon-meta"><strong>{lexicon.lemma}</strong><span>{lexicon.transliteration}</span><span>{lexicon.partOfSpeech}</span>{lexicon.language && <span className="lexicon-language-label">{lexicon.language}</span>}</div><p className="lexicon-gloss">{lexicon.gloss}</p>{lexicon.senses.map((sense,index)=><div className="lexicon-sense" key={index}><strong>{sense.gloss}</strong><p>{splitLexiconDefinition(sense.definition, lexicon.id).map((segment,segmentIndex) => segment.type === 'strongs' && segment.id ? <button type="button" className="lexicon-reference-inline" key={segmentIndex} onClick={() => void openReferencedLexicon(segment.id!)} title={'Open lexicon entry ' + segment.id}>{segment.id}</button> : <Fragment key={segmentIndex}>{segment.text}</Fragment>)}</p></div>)}{lexiconReferencedStrongNumbers.length > 0 && <section className="lexicon-related-references" aria-label="Strong's entries cited in this definition"><div><strong>Other Strong’s entries cited</strong><span>Open a cited dictionary entry</span></div><div className="lexicon-related-reference-list">{lexiconReferencedStrongNumbers.map(id => <button key={id} type="button" onClick={() => void openReferencedLexicon(id)}>{id}</button>)}</div></section>}<section className="lexicon-occurrences" aria-label="Scripture occurrences">
                <div className="lexicon-occurrences-heading">
                  <div><strong>Scripture occurrences</strong><span>Find this Strong’s entry throughout the Bible without leaving IBS.</span></div>
                  {lexiconOccurrencesStatus === 'idle' && <button type="button" className="outline-button" onClick={() => void findLexiconOccurrences()}>Find occurrences</button>}
                  {lexiconOccurrencesStatus === 'error' && <button type="button" className="outline-button" onClick={() => void findLexiconOccurrences()}>Try again</button>}
                </div>
                {lexiconOccurrencesStatus === 'loading' && <p className="lexicon-status">Loading verified occurrences from the BSB interlinear index…</p>}
                {lexiconOccurrencesError && <p className="lexicon-error" role="alert">{lexiconOccurrencesError}</p>}
                {lexiconOccurrencesStatus === 'loaded' && (lexiconOccurrences.length ? <>
                  <p className="lexicon-occurrences-count">{lexiconOccurrences.length.toLocaleString()} tagged word occurrences in {lexiconOccurrencePassageCount.toLocaleString()} verses.</p>
                  <ul className="lexicon-occurrence-list">
                    {lexiconOccurrences.slice(0, lexiconOccurrencesVisibleCount).map((occurrence, index) => {
                      const occurrenceBook = BIBLE_BOOKS.find(item => item.helloAoId === occurrence.bookId)?.name || occurrence.bookId;
                      const isRtl = occurrence.language === 'hebrew' || occurrence.language === 'aramaic';
                      return <li key={occurrence.bookId + '-' + occurrence.chapter + '-' + occurrence.verse + '-' + (occurrence.position ?? index)}>
                        <button type="button" onClick={() => openLexiconOccurrence(occurrence)}>
                          <strong>{occurrenceBook} {occurrence.chapter}:{occurrence.verse}</strong>
                          <span className={isRtl ? 'lexicon-occurrence-original rtl' : 'lexicon-occurrence-original'} dir={isRtl ? 'rtl' : 'ltr'}>{occurrence.originalText || 'Original form not supplied'}</span>
                          <small>{[occurrence.transliteration, occurrence.language, occurrence.parsing].filter(Boolean).join(' · ')}</small>
                        </button>
                      </li>;
                    })}
                  </ul>
                  {lexiconOccurrencesVisibleCount < lexiconOccurrences.length && <button type="button" className="text-button lexicon-occurrences-more" onClick={() => setLexiconOccurrencesVisibleCount(count => Math.min(count + 30, lexiconOccurrences.length))}>Show {Math.min(30, lexiconOccurrences.length - lexiconOccurrencesVisibleCount)} more occurrences</button>}
                </> : <p className="lexicon-status">No matching Strong’s occurrences were found in the published BSB interlinear index.</p>)}
                <p className="lexicon-occurrences-source">Occurrence data: Berean Standard Bible Interlinear · Public domain. The list follows the Strong’s identifiers supplied by that source and does not replace contextual interpretation.</p>
              </section>{selectedMorphology && !canSaveCurrentWordStudy && <p className="lexicon-status" role="status">Saving requires the original-language word form, language, grammatical parsing and matching verse offsets. For a Strong’s tag without these details, open this passage in BSB interlinear and select the word there.</p>}{wordStudyNotice && <p className="lexicon-status" role="status">{wordStudyNotice}</p>}<div className="lexicon-evidence-actions"><a href={lexicon.sourceUrl} target="_blank" rel="noopener noreferrer">{lexicon.source} · Open source record</a><button type="button" className="outline-button" onClick={saveCurrentWordStudy} disabled={!canSaveCurrentWordStudy || currentWordStudySaved}>{currentWordStudySaved ? 'Saved to Word Studies' : 'Save to Word Studies'}</button><button type="button" className="outline-button" onClick={attachLexiconEvidence}>Attach to Evidence Manager</button></div></>}
            </section> : null}

            <div className="reader-notice" role="status" aria-live="polite">{readerNotice}</div>
            <div className="reader-source">Text source: {bible?.source || 'Awaiting Scripture source'}. {showStrongs ? 'Showing only source-verified Strong’s annotations; unmatched words remain untagged.' : 'Strong’s annotations are switched off.'}</div>
          </section>
          <section className={notesExpanded ? "notes-panel notes-expanded" : "notes-panel"}>
            <div className="notes-topline"><div><span className="eyebrow">YOUR STUDY</span><h2>{current.label}</h2></div><span className="stage-counter">STAGE {current.number} / 04</span></div>
            <div className="stage-question"><div className="question-icon">?</div><div className="question-copy"><strong>{current.question}</strong><p>{current.hint}</p></div><button className="collapse-button" type="button" onClick={()=>setShowGuidance(!showGuidance)}>{showGuidance?'Hide':'Show'} guidance</button></div>
            {showGuidance && <div className="guidance-content"><p>{stage==='observe'?'Record what the text explicitly states. Trace repeated words, people, places, time markers, contrasts, commands and linking words. Avoid explaining meaning or moving to application.':stage==='interpret'?'Examine context, structure, grammar, keywords and linking words. Explain how the author develops the thought and support conclusions from the text.':stage==='doctrine'?'Synthesize what the passage teaches about God, humanity, creation and the wider biblical witness. Distinguish explicit teaching from inference.':'Identify a faithful response grounded in the passage. Make it specific, considered and connected to the meaning established in the earlier stages.'}</p></div>}
            <details className="stage-method">
              <summary>Stage method · {stageMethod[stage].title}</summary>
              <div className="stage-method-content">
                <strong>Work through these steps</strong>
                <ol>{stageMethod[stage].steps.map((step,index)=><li key={index}>{step}</li>)}</ol>
                <strong>Review your work before moving on</strong>
                <ul>{stageMethod[stage].review.map((question,index)=><li key={index}>{question}</li>)}</ul>
              </div>
            </details>
            <section className="evidence-handoff" aria-label="Earlier-stage study evidence">
              <div className="evidence-strip">
                <div><span className="evidence-dot"/> <strong>Earlier-stage notes</strong></div>
                <button className="evidence-toggle" type="button" onClick={() => setShowEvidence(value => !value)} aria-expanded={showEvidence} disabled={stage === 'observe' || earlierStageEvidence.length === 0}>
                  {stage === 'observe' ? 'First stage' : earlierStageEvidence.length === 0 ? 'No earlier notes yet' : earlierStageEvidence.length + ' stage' + (earlierStageEvidence.length === 1 ? '' : 's') + ' available'}
                  {earlierStageEvidence.length > 0 ? <span aria-hidden="true">{showEvidence ? '−' : '+'}</span> : null}
                </button>
              </div>
              {showEvidence && earlierStageEvidence.length > 0 ? <div className="evidence-handoff-content">
                {earlierStageEvidence.map(item => <article className="evidence-note" key={item.stage}>
                  <div><strong>{stages.find(candidate => candidate.id === item.stage)?.label}</strong><span>{item.wordCount} words · earlier-stage notes</span></div>
                  <p>{item.text}</p>
                </article>)}
                <p className="evidence-handoff-caption">These are your saved notes from earlier stages of this passage. They are shown as study context; source-linked claims and evidence references will be reconnected in a later integration phase.</p>
              </div> : null}
            </section>
            {stage === 'doctrine' && <section className="doctrine-review-workspace" aria-label="Doctrine review and theological consistency">
              <div className="doctrine-review-heading"><div><span className="eyebrow">THEOLOGICAL REVIEW</span><h3>Doctrine review &amp; consistency</h3><p>Review conclusions marked ready for Doctrine. Preserve the original research, classify the level of claim, compare Scripture in context and record unresolved tensions before approval.</p></div><span>{doctrineReviewGroups.length} ready</span></div>
              <div className="doctrine-canonical-compare">
                <div><strong>Scripture-wide comparison</strong><p>Examine relevant passages alongside the current claim. Enter up to eight references, separated by commas or new lines. Chapter references and verse ranges are supported.</p></div>
                <label htmlFor="doctrine-compare-references">Passages to compare</label>
                <textarea id="doctrine-compare-references" rows={2} value={doctrineCompareInput} onChange={event=>setDoctrineCompareInput(event.target.value)} placeholder="e.g. John 1:1-5, Colossians 1:15-20, Hebrews 1:1-4"/>
                <div className="doctrine-compare-actions"><button type="button" className="outline-button" disabled={doctrineCompareStatus==='loading' || !doctrineCompareInput.trim()} onClick={compareDoctrinePassages}>{doctrineCompareStatus==='loading'?'Loading Scripture…':'Compare Scripture passages'}</button><span>Translation: {translation} · Cross-reference index: BSB / Treasury of Scripture Knowledge</span></div>
                {doctrineCompareStatus==='error' && <p className="doctrine-compare-error" role="alert">{doctrineCompareError}</p>}
                {doctrineCompareResults.length>0 && <div className="doctrine-compare-results">{doctrineCompareResults.map(item=><article key={item.reference}><strong>{item.reference}</strong><p>{item.text}</p><small>Text source: {item.source}</small>{item.related.length>0 && <div><b>Associated cross-references</b><span>{item.related.join(' · ')}</span></div>}<small>Cross-reference links indicate possible textual connections, not proof of doctrinal agreement. Read each passage in its own context.</small></article>)}</div>}
              </div>
              {doctrineReviewGroups.length === 0 ? <p className="evidence-manager-empty">No claim synthesis is ready for Doctrine review and no saved tension records are attached to this passage. Complete the research assessment in the Evidence Manager or add evidence to a claim first.</p> : doctrineReviewGroups.map(group => {
                const key = claimSynthesisKey(passageDraftKey, group.claim);
                const synthesis = claimSyntheses[key] || { status: 'under_review' as ClaimSynthesisStatus, conclusion: '', reasoning: '', updatedAt: '' };
                const review = doctrineReviews[key] || { claimLevel: '', supportingPassages: '', tensions: '', formulation: synthesis.conclusion, unresolved: '', approved: false, updatedAt: '' } as DoctrineReview;
                const tensionRecords = theologicalTensions[key] || [];
                const resetApprovalIfNeeded = () => setDoctrineReviews(previous => {
                  const currentReview = previous[key];
                  if (!currentReview?.approved) return previous;
                  return { ...previous, [key]: { ...currentReview, approved: false, updatedAt: new Date().toISOString() } };
                });
                const updateReview = (patch: Partial<DoctrineReview>) => setDoctrineReviews(previous => ({ ...previous, [key]: { ...review, ...patch, approved: patch.approved ?? false, updatedAt: new Date().toISOString() } }));
                const approve = () => {
                  const finalText = review.formulation.trim();
                  if (!finalText || !review.claimLevel || review.approved) return;
                  setDraftsByPassage(previous => {
                    const currentDraft = { ...emptyNotes, ...(previous[passageDraftKey] || {}) };
                    const withHistory = appendStudyNoteVersionSnapshot(currentDraft);
                    const existing = currentDraft.doctrine;
                    const marker = '[Approved doctrinal formulation · ' + group.claim + ' · ' + new Date().toISOString() + ']';
                    const historyNotes = tensionRecords.flatMap((record, index) => {
                      const entries = Array.isArray(record.history) ? record.history : [];
                      if (!entries.length) return [];
                      return ['Research question ' + (index + 1) + ' — interpretation and resolution history', ...entries.map((entry, entryIndex) => [
                        'Checkpoint ' + (entryIndex + 1) + ' · ' + entry.recordedAt,
                        'Event: ' + entry.eventType.replaceAll('_', ' '),
                        'Assessment: ' + (entry.previousAssessment ? entry.previousAssessment.replaceAll('_', ' ') + ' → ' : '') + entry.assessment.replaceAll('_', ' '),
                        'Status: ' + (entry.previousStatus ? entry.previousStatus.replaceAll('_', ' ') + ' → ' : '') + entry.status.replaceAll('_', ' '),
                        'Previous recorded position: ' + (entry.previousResearcherPosition || 'No earlier checkpoint'),
                        'Researcher position: ' + entry.researcherPosition,
                        'Passage A: ' + (entry.passageA || 'Not recorded'),
                        'Passage A context: ' + (entry.contextA || 'Not recorded'),
                        'Passage B: ' + (entry.passageB || 'Not recorded'),
                        'Passage B context: ' + (entry.contextB || 'Not recorded'),
                        'Issue: ' + (entry.issue || 'Not recorded'),
                        'Reason for recording: ' + entry.rationale,
                        'Evidence considered: ' + (entry.evidenceConsidered || 'Not recorded'),
                        'Previous analysis: ' + (entry.previousAnalysisSnapshot || 'No earlier checkpoint'),
                        'Analysis at checkpoint: ' + (entry.analysisSnapshot || 'Not recorded'),
                        'Previous uncertainty: ' + (entry.previousUncertaintySnapshot || 'No earlier checkpoint'),
                        'Remaining uncertainty: ' + (entry.uncertaintySnapshot || 'None recorded')
                      ].join('\n'))].join('\n');
                    });
                    const tensionNotes = tensionRecords.map((record, index) => [
                      'Research question ' + (index + 1),
                      'Passage A: ' + (record.passageA || 'Not recorded'),
                      'Passage A context and meaning: ' + (record.contextA || 'Not recorded'),
                      'Passage B: ' + (record.passageB || 'Not recorded'),
                      'Passage B context and meaning: ' + (record.contextB || 'Not recorded'),
                      'Issue examined: ' + (record.issue || 'Not recorded'),
                      'Interpretive analysis: ' + (record.analysis || 'Not recorded'),
                      'Remaining uncertainty: ' + (record.uncertainty || 'None recorded'),
                      'Research assessment: ' + record.assessment.replaceAll('_', ' '),
                      'Research status: ' + record.status.replaceAll('_', ' ')
                    ].join('\n')).join('\n\n');
                    const block = marker + '\n' + finalText + '\nClaim level: ' + review.claimLevel.replaceAll('_', ' ') + '\nSupporting passages reviewed: ' + (review.supportingPassages.trim() || 'Not recorded') + (review.tensions.trim() ? '\nTensions / qualifications: ' + review.tensions.trim() : '') + (tensionNotes ? '\n\nTheological tension analysis register:\n' + tensionNotes : '') + (historyNotes.length ? '\n\nInterpretation and resolution history:\n' + historyNotes.join('\n\n') : '') + (review.unresolved.trim() ? '\nOpen questions: ' + review.unresolved.trim() : '');
                    return { ...previous, [passageDraftKey]: { ...withHistory, activeStage: 'doctrine', doctrine: existing.trimEnd() + (existing.trim() ? '\\n\\n' : '') + block } };
                  });
                  updateReview({ approved: true });
                };
                return <article className="doctrine-review-card" key={key}>
                  <div className="doctrine-review-source"><span className="eyebrow">ORIGINAL RESEARCH CLAIM</span><strong>{group.claim}</strong><p>{synthesis.conclusion}</p>{synthesis.reasoning && <small>Research reasoning: {synthesis.reasoning}</small>}<span className="doctrine-review-preserve">Original synthesis and linked evidence remain unchanged.</span></div>
                  <label>What level of claim is warranted?
                    <select value={review.claimLevel} onChange={event=>updateReview({claimLevel:event.target.value as DoctrineReview['claimLevel']})}>
                      <option value="">Select classification</option><option value="explicit">Explicit biblical teaching — directly stated in the passage</option><option value="necessary_implication">Necessary implication — follows from the text’s teaching</option><option value="broader_inference">Broader theological inference — synthesis beyond a single explicit statement</option>
                    </select>
                  </label>
                  <label>Supporting Scripture passages<textarea rows={2} value={review.supportingPassages} onChange={event=>updateReview({supportingPassages:event.target.value})} placeholder="List references and briefly explain how each passage contributes. Check each in its own literary and historical context."/></label>
                  <label>Apparent tensions, counter-texts or qualifications<textarea rows={3} value={review.tensions} onChange={event=>updateReview({tensions:event.target.value})} placeholder="Record passages or teachings that appear to challenge, qualify or create tension with this formulation. Explain rather than harmonise prematurely."/></label>
                  <section className="tension-register" aria-label="Theological tension analysis register">
                    <div className="tension-register-heading"><div><strong>Theological tension analysis register</strong><p>Record each apparent tension as a separate research question. Examine both passages in context before assessing their relationship.</p><small className="tension-register-summary">{tensionRecords.length} record{tensionRecords.length === 1 ? '' : 's'} · {tensionRecords.filter(record => record.status === 'open' || record.status === 'under_review').length} open / under review</small></div><button type="button" className="outline-button" onClick={() => { resetApprovalIfNeeded(); setTheologicalTensions(previous => ({ ...previous, [key]: [...(previous[key] || []), { id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2), passageA: '', contextA: '', passageB: '', contextB: '', issue: '', analysis: '', uncertainty: '', assessment: 'unclassified', status: 'open', updatedAt: new Date().toISOString() }] })); }}>Add tension record</button></div>
                    {(theologicalTensions[key] || []).length === 0 ? <p className="tension-register-empty">No tension records have been added to this doctrinal claim.</p> : (theologicalTensions[key] || []).map((item, index) => {
                      const updateTension = (patch: Partial<TheologicalTension>) => { setTheologicalTensions(previous => ({ ...previous, [key]: (previous[key] || []).map(record => record.id === item.id ? { ...record, ...patch, updatedAt: new Date().toISOString() } : record) })); resetApprovalIfNeeded(); };
                      const tensionHistory = Array.isArray(item.history) ? item.history : [];
                      const historyDraft = tensionHistoryDrafts[item.id] || {
                        eventType: (tensionHistory.length ? 'interpretive_revision' : 'initial_position') as TensionHistoryEventType,
                        researcherPosition: item.analysis || '',
                        rationale: '',
                        evidenceConsidered: ''
                      };
                      const saveHistoryCheckpoint = () => {
                        try {
                          const updated = appendTheologicalTensionHistory(item, historyDraft, {
                            id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'history-' + Date.now().toString(36) + Math.random().toString(36).slice(2,8),
                            recordedAt: new Date().toISOString()
                          });
                          setTheologicalTensions(previous => ({
                            ...previous,
                            [key]: (previous[key] || []).map(record => record.id === item.id ? updated : record)
                          }));
                          setTensionHistoryDrafts(previous => ({
                            ...previous,
                            [item.id]: {
                              eventType: 'interpretive_revision',
                              researcherPosition: historyDraft.researcherPosition,
                              rationale: '',
                              evidenceConsidered: ''
                            }
                          }));
                          setTensionHistoryErrors(previous => ({ ...previous, [item.id]: '' }));
                          resetApprovalIfNeeded();
                        } catch (error) {
                          setTensionHistoryErrors(previous => ({
                            ...previous,
                            [item.id]: error instanceof Error ? error.message : 'The history checkpoint could not be saved.'
                          }));
                        }
                      };
                      return <article className="tension-register-card" key={item.id} data-tension-record-id={item.id} tabIndex={-1}>
                        <div className="tension-register-card-heading"><strong>Research question {index + 1}</strong><button type="button" className="text-button" onClick={() => { resetApprovalIfNeeded(); setTheologicalTensions(previous => ({ ...previous, [key]: (previous[key] || []).filter(record => record.id !== item.id) })); }}>Remove</button></div>
                        <div className="tension-register-passages">
                          <label>Passage A reference<input value={item.passageA} onChange={event=>updateTension({passageA:event.target.value})} placeholder="e.g. Romans 3:28"/></label>
                          <label>Passage B reference<input value={item.passageB} onChange={event=>updateTension({passageB:event.target.value})} placeholder="e.g. James 2:24"/></label>
                        </div>
                        <div className="tension-register-imports">
                          <p>Bring in text already examined above. Import is explicit and will replace the selected side’s reference and context fields.</p>
                          <div className="tension-register-import-grid">
                            <label>Comparison result for Passage A
                              <select value={(tensionImportSelections[item.id] || {a:'',b:''}).a} onChange={event=>setTensionImportSelections(previous=>({...previous,[item.id]:{...(previous[item.id] || {a:'',b:''}),a:event.target.value}}))}>
                                <option value="">Choose a loaded comparison passage</option>
                                {doctrineCompareResults.map(result=><option key={result.reference} value={result.reference}>{result.reference}</option>)}
                              </select>
                              <button type="button" className="outline-button" disabled={!(tensionImportSelections[item.id] || {a:'',b:''}).a} onClick={() => {
                                const selected = doctrineCompareResults.find(result => result.reference === (tensionImportSelections[item.id] || {a:'',b:''}).a);
                                if (!selected) return;
                                const imported = buildComparisonPassageImport(selected);
                                updateTension({passageA: imported.reference, contextA: imported.context});
                              }}>Import into Passage A</button>
                            </label>
                            <label>Comparison result for Passage B
                              <select value={(tensionImportSelections[item.id] || {a:'',b:''}).b} onChange={event=>setTensionImportSelections(previous=>({...previous,[item.id]:{...(previous[item.id] || {a:'',b:''}),b:event.target.value}}))}>
                                <option value="">Choose a loaded comparison passage</option>
                                {doctrineCompareResults.map(result=><option key={result.reference} value={result.reference}>{result.reference}</option>)}
                              </select>
                              <button type="button" className="outline-button" disabled={!(tensionImportSelections[item.id] || {a:'',b:''}).b} onClick={() => {
                                const selected = doctrineCompareResults.find(result => result.reference === (tensionImportSelections[item.id] || {a:'',b:''}).b);
                                if (!selected) return;
                                const imported = buildComparisonPassageImport(selected);
                                updateTension({passageB: imported.reference, contextB: imported.context});
                              }}>Import into Passage B</button>
                            </label>
                          </div>
                          {doctrineCompareResults.length === 0 ? <small>Load passages with Scripture-wide comparison above to enable direct import.</small> : <small>Imported wording retains the comparison translation/source label. It does not classify the relationship between the passages.</small>}
                        </div>
                        <label>Passage A — context and meaning<textarea rows={2} value={item.contextA} onChange={event=>updateTension({contextA:event.target.value})} placeholder="Record speaker, audience, literary setting, argument and what this passage asserts."/></label>
                        <label>Passage B — context and meaning<textarea rows={2} value={item.contextB} onChange={event=>updateTension({contextB:event.target.value})} placeholder="Examine the second passage independently in its own context."/></label>
                        <label>What exactly appears to be in tension?<textarea rows={2} value={item.issue} onChange={event=>updateTension({issue:event.target.value})} placeholder="State the precise propositions or interpretive claims being compared."/></label>
                        <label>Interpretive analysis and reasoning<textarea rows={3} value={item.analysis} onChange={event=>updateTension({analysis:event.target.value})} placeholder="Explain similarities, differences, genre, context, terminology and the reasoning for your assessment. Do not force a resolution."/></label>
                        <label>Remaining uncertainty<textarea rows={2} value={item.uncertainty} onChange={event=>updateTension({uncertainty:event.target.value})} placeholder="What evidence, context or interpretive question remains unresolved?"/></label>
                        <label>Research conclusion / proposed resolution<textarea rows={3} value={item.resolution || ''} onChange={event=>updateTension({resolution:event.target.value})} placeholder="State the conclusion you currently judge the evidence to support. Mark it as provisional where appropriate; do not claim more certainty than the research warrants."/></label>
                        <label>Rationale for the conclusion<textarea rows={2} value={item.resolutionRationale || ''} onChange={event=>updateTension({resolutionRationale:event.target.value})} placeholder="Explain how the contextual readings, evidence and interpretive reasoning support this conclusion."/></label>
                        <div className="tension-register-classification">
                          <label>Research assessment<select value={item.assessment} onChange={event=>updateTension({assessment:event.target.value as TheologicalTension['assessment']})}><option value="unclassified">Not yet classified</option><option value="apparent_tension">Apparent tension</option><option value="complementary">Complementary perspectives</option><option value="unresolved">Unresolved relationship</option><option value="perceived_contradiction">Perceived contradiction — further examination required</option></select></label>
                          <label>Research status<select value={item.status} onChange={event=>updateTension({status:event.target.value as TheologicalTension['status']})}><option value="open">Open</option><option value="under_review">Under review</option><option value="provisionally_addressed">Provisionally addressed</option><option value="researcher_resolved">Resolved by researcher</option></select></label>
                        </div>
                        <section className="tension-history" aria-label="Interpretation and resolution history">
                          <div className="tension-history-heading"><div><strong>Interpretation &amp; resolution history</strong><p>Save a dated checkpoint when your interpretation, assessment or resolution changes. Earlier checkpoints are retained and cannot be edited or removed.</p></div><span>{tensionHistory.length} {tensionHistory.length === 1 ? 'checkpoint' : 'checkpoints'}</span></div>
                          <div className="tension-history-form">
                            <label>Checkpoint type<select value={historyDraft.eventType} onChange={event=>setTensionHistoryDrafts(previous=>({...previous,[item.id]:{...historyDraft,eventType:event.target.value as TensionHistoryEventType}}))}>
                              <option value="initial_position">Initial research position</option>
                              <option value="interpretive_revision">Revised interpretation</option>
                              <option value="assessment_change">Changed assessment</option>
                              <option value="resolution_proposed">Proposed resolution</option>
                              <option value="resolution_revised">Revised resolution</option>
                              <option value="reopened">Reopened for further study</option>
                              <option value="other">Other research development</option>
                            </select></label>
                            <label>Current interpretive position<textarea rows={3} value={historyDraft.researcherPosition} onChange={event=>setTensionHistoryDrafts(previous=>({...previous,[item.id]:{...historyDraft,researcherPosition:event.target.value}}))} placeholder="State your current understanding of how the two passages relate. Be precise about what is established and what remains tentative."/></label>
                            <label>Why is this checkpoint being recorded?<textarea rows={2} value={historyDraft.rationale} onChange={event=>setTensionHistoryDrafts(previous=>({...previous,[item.id]:{...historyDraft,rationale:event.target.value}}))} placeholder="Explain what changed, what prompted a review, or why this position needs to be preserved."/></label>
                            <label>New evidence or considerations examined<textarea rows={2} value={historyDraft.evidenceConsidered} onChange={event=>setTensionHistoryDrafts(previous=>({...previous,[item.id]:{...historyDraft,evidenceConsidered:event.target.value}}))} placeholder="Record passages, context, language findings, historical sources or arguments considered since the previous checkpoint."/></label>
                            {tensionHistoryErrors[item.id] && <p className="tension-history-error" role="alert">{tensionHistoryErrors[item.id]}</p>}
                            <button type="button" className="outline-button" disabled={!historyDraft.researcherPosition.trim() || !historyDraft.rationale.trim()} onClick={saveHistoryCheckpoint}>Save dated history checkpoint</button>
                          </div>
                          <div className="tension-history-timeline">
                            <strong>Recorded history</strong>
                            {tensionHistory.length ? [...tensionHistory].reverse().map((entry, entryIndex) => <details className="tension-history-entry" key={entry.id}>
                              <summary><span>Checkpoint {tensionHistory.length - entryIndex} · {entry.eventType.replaceAll('_',' ')}</span><time dateTime={entry.recordedAt}>{new Date(entry.recordedAt).toLocaleString()}</time></summary>
                              <div className="tension-history-entry-body">
                                <p><b>Assessment:</b> {entry.previousAssessment ? entry.previousAssessment.replaceAll('_',' ') + ' → ' : 'Initial position → '}{entry.assessment.replaceAll('_',' ')}</p>
                                <p><b>Status:</b> {entry.previousStatus ? entry.previousStatus.replaceAll('_',' ') + ' → ' : 'Initial position → '}{entry.status.replaceAll('_',' ')}</p>
                                {entry.previousResearcherPosition && <p><b>Previous recorded position:</b> {entry.previousResearcherPosition}</p>}
                                <p><b>Interpretive position:</b> {entry.researcherPosition}</p>
                                <p><b>Reason recorded:</b> {entry.rationale}</p>
                                {entry.evidenceConsidered && <p><b>Evidence considered:</b> {entry.evidenceConsidered}</p>}
                                {entry.previousAnalysisSnapshot && <p><b>Previous analysis:</b> {entry.previousAnalysisSnapshot}</p>}
                                {entry.analysisSnapshot && <p><b>Analysis at checkpoint:</b> {entry.analysisSnapshot}</p>}
                                {entry.previousUncertaintySnapshot && <p><b>Previous uncertainty:</b> {entry.previousUncertaintySnapshot}</p>}
                                {entry.uncertaintySnapshot && <p><b>Remaining uncertainty:</b> {entry.uncertaintySnapshot}</p>}
                                <div className="tension-history-passage-snapshot"><small>PASSAGE A · {entry.passageA || 'Reference not recorded'}</small><p>{entry.contextA || 'Context not recorded'}</p><small>PASSAGE B · {entry.passageB || 'Reference not recorded'}</small><p>{entry.contextB || 'Context not recorded'}</p></div>
                              </div>
                            </details>) : <p className="tension-history-empty">No formal history checkpoints yet. Save the initial research position to begin the record.</p>}
                          </div>
                          <p className="tension-history-caution">A checkpoint is a dated snapshot of the research record at this point in time. Editing the live fields does not rewrite earlier checkpoints; save a new checkpoint to document a significant change.</p>
                        </section>
                        <small>Saved in this browser · {item.updatedAt ? new Date(item.updatedAt).toLocaleString() : 'Not yet saved'}. “Resolved by researcher” records your assessment; it does not certify that a contradiction has been disproved.</small>
                        <div className="tension-record-dossier-action"><button type="button" className="outline-button" onClick={() => prepareTheologicalDossier({
                          ...item,
                          reviewKey: key,
                          studyKey: passageDraftKey,
                          claimKey: group.claim.trim().toLocaleLowerCase(),
                          claimDisplay: group.claim,
                          studyPassage: book + ' ' + chapter
                        })}>Prepare research dossier</button></div>
                      </article>;
                    })}
                    <p className="tension-register-caution">Methodological safeguard: do not assume that every difference is a contradiction, and do not assume that every apparent tension has an easy harmonisation. Preserve unresolved evidence and explain the grounds for any conclusion.</p>
                  </section>
                  <label>Unresolved questions<textarea rows={2} value={review.unresolved} onChange={event=>updateReview({unresolved:event.target.value})} placeholder="What still requires examination? Leave genuine uncertainties visible."/></label>
                  <label>Refined doctrinal formulation<textarea rows={3} value={review.formulation} onChange={event=>updateReview({formulation:event.target.value})} placeholder="Write a concise statement no broader than the textual and canonical evidence warrants."/></label>
                  <div className="doctrine-review-actions"><span>{review.approved ? 'Approved and added to Doctrine notes' : review.updatedAt ? 'Review saved in this browser' : 'Awaiting theological review'}</span><button type="button" className="primary-button" disabled={!review.claimLevel || !review.formulation.trim() || review.approved} onClick={approve}>{review.approved ? 'Approved' : 'Approve formulation & add to notes'}</button></div>
                  <small className="doctrine-review-caution">Approval records your judgement; it is not an automated doctrinal verdict. Counts, source ratings and cross-reference links do not establish theological truth by themselves.</small>
                </article>;
              })}
            </section>}
            <section className="research-evidence-panel" aria-label="Research and Scripture evidence">
              <div><strong>Research &amp; Scripture evidence</strong><span>Attach the selected Bible text to support the notes you are recording.</span></div>
              <div className="research-evidence-actions">
                <button type="button" className="outline-button" disabled={!selectedVerseRecords.length} onClick={() => {
                  const citation = selectedVerseCitation;
                  const source = selectedVerseRecords.map(item => citation + ' · ' + translation + '\n' + item.text).join('\n\n');
                  const heading = '\n\n[Scripture evidence — ' + citation + ']\n' + source;
                  updateStudyNote(note.trimEnd()+heading);
                }}>＋ Insert selected verse evidence</button>
                <button type="button" className="outline-button" onClick={() => {setView('reader');setShowStrongs(true);}}>Open word research</button>
                <button type="button" className="outline-button" onClick={() => setView('references')}>Explore cross-references</button>
              </div>
              <small>{selectedVerseRecords.length ? selectedVerseCitation + ' · ' + selectedVerseRecords.length + ' selected verse' + (selectedVerseRecords.length===1?'':'s') : 'Select one or more verses in the Bible Reader to attach their wording here.'} Scripture text is inserted with its reference and current translation.</small>
            </section>
            {showNoteHistory && <section id="study-note-history-panel" className="study-note-history" aria-label="Study note history">
              <div className="study-note-history-heading"><div><strong>Study Note History · {book} {chapter}</strong><p>Earlier snapshots of Observe, Interpretation, Doctrine and Discipleship. Up to eight versions are retained for this passage.</p></div><button type="button" className="text-button" onClick={()=>setShowNoteHistory(false)}>Close</button></div>
              {noteHistoryNotice && <p className="study-note-history-notice" role="status">{noteHistoryNotice}</p>}
              {noteVersionHistory.length ? <div className="study-note-history-list">{noteVersionHistory.map((snapshot,index)=>{
                const counts=countStudyNoteVersionWords(snapshot);
                return <article className="study-note-history-item" key={snapshot.id}>
                  <div className="study-note-history-item-heading"><div><strong>{new Date(snapshot.savedAt).toLocaleString()}</strong><span>Version {noteVersionHistory.length-index} · Active stage: {stages.find(item=>item.id===snapshot.activeStage)?.label || 'Observe'}</span></div><button type="button" className="outline-button" onClick={()=>restoreStudyNoteVersionFromHistory(snapshot.id)}>Restore this version</button></div>
                  <div className="study-note-history-counts">{Object.values(counts).map(item=><span key={item.label}>{item.label}: {item.words} words</span>)}</div>
                  <details className="study-note-history-preview"><summary>Preview saved notes</summary>{stages.map(item=><section key={item.id}><strong>{item.label}</strong><p>{snapshot.sections[item.id] || 'No notes in this section.'}</p></section>)}</details>
                </article>;
              })}</div> : <p className="study-note-history-empty">No earlier note versions have been saved for this passage yet. A dated snapshot is created as you edit; the current notes are also protected before any restoration.</p>}
              <p className="study-note-history-footnote">History is stored with this passage in the browser preview and is included in full workspace backups. Restoring changes only the four stage notes and active stage; Scripture markup, evidence, claims, cross-references and research dossiers are left unchanged.</p>
            </section>}
            <div className="editor-heading"><label htmlFor="study-notes">STUDY NOTES</label><div className="editor-tools"><button className="tool-button" type="button" onClick={()=>setNotesFontSize(v=>Math.max(15,v-1))} aria-label="Decrease notes text size">A−</button><button className="tool-button" type="button" onClick={()=>setNotesFontSize(v=>Math.min(24,v+1))} aria-label="Increase notes text size">A+</button><button className="tool-button" type="button" onClick={()=>{setShowNoteHistory(value=>!value);setNoteHistoryNotice('');}} aria-expanded={showNoteHistory} aria-controls="study-note-history-panel" title="View and restore earlier versions of all four stage notes">History{noteVersionHistory.length ? ' ('+noteVersionHistory.length+')' : ''}</button><button className="tool-button notes-expand-button" type="button" onClick={()=>setNotesExpanded(value=>!value)} aria-expanded={notesExpanded}>{notesExpanded?'Collapse editor':'Expand editor'}</button><span>{wordCount} words</span></div></div>
            <textarea id="study-notes" className={notesExpanded?'notes-textarea-expanded':''} style={{fontSize: notesFontSize}} value={note} onChange={e=>updateStudyNote(e.target.value)} placeholder={'Begin your '+current.label.toLowerCase()+' notes here…\n\nUse Cloud sync to connect this study workspace to your secure cloud storage.'}/>
            <div className="editor-footer"><span>{draftSaveStatus === 'saving' ? 'Saving study notes…' : draftSaveStatus === 'saved' ? 'Auto-saved in this browser · cloud status shown above' : 'Browser storage unavailable · draft not saved'}</span><span>Text size {notesFontSize}px</span></div>
            <div className="stage-footer"><button className="outline-button" type="button" onClick={()=>move(-1)} disabled={stage==='observe'}>Previous stage</button><button className="primary-button" type="button" onClick={()=>move(1)} disabled={stage==='apply'}>Continue to next stage <Icon name="chevron"/></button></div>
          </section>
        </div>
      </div>}
      {dailyVerseOpen && dailyVerseReference && <div className="daily-verse-overlay">
        <section className="daily-verse-dialog" role="dialog" aria-modal="true" aria-labelledby="daily-verse-title" aria-describedby="daily-verse-text">
          <div className="daily-verse-decoration" aria-hidden="true">“</div>
          <span className="daily-verse-kicker">WORD OF LIFE · VERSE OF THE DAY</span>
          <h1 id="daily-verse-title">A moment in Scripture</h1>
          <p className="daily-verse-date">{new Date(dailyVerseDate + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
          <blockquote id="daily-verse-text">{dailyVerseLoading ? 'Loading today’s Scripture…' : dailyVerseText || (dailyVerseError ? 'Today’s verse is temporarily unavailable. You can continue to IBS and read it later.' : '')}</blockquote>
          <button
            className="daily-verse-reference daily-verse-reference-link"
            type="button"
            onClick={openDailyVerseInReader}
            aria-label={`Open ${dailyVerseReference.book} ${dailyVerseReference.chapter}:${dailyVerseReference.verse} in Bible Reader`}
            title="Open this verse in the Bible Reader"
          >{dailyVerseReference.book} {dailyVerseReference.chapter}:{dailyVerseReference.verse} · BSB</button>
          {dailyVerseError && <p className="daily-verse-error" role="status">{dailyVerseError}</p>}
          <p className="daily-verse-note">Read the verse in its biblical context and consider what the passage teaches.</p>
          <button className="primary-button daily-verse-continue" type="button" onClick={closeDailyVerse}>Continue to IBS <Icon name="chevron"/></button>
        </section>
      </div>}
      {showWorkspaceIntroduction && <div className="ibs-intro-overlay">
        <section className="ibs-intro-dialog" role="dialog" aria-modal="true" aria-labelledby="ibs-intro-title" aria-describedby="ibs-intro-description">
          <header className="ibs-intro-header">
            <div>
              <span className="ibs-intro-kicker">INDUCTIVE BIBLE STUDY · WORKSPACE INTRODUCTION</span>
              <div className="ibs-intro-heading-row"><span className="ibs-intro-step-count">{String(workspaceIntroductionStep + 1).padStart(2, '0')}</span><div><h1 id="ibs-intro-title">{activeWorkspaceIntroductionStep.title}</h1><p id="ibs-intro-description">{activeWorkspaceIntroductionStep.intro}</p></div></div>
            </div>
            <button className="ibs-intro-close" type="button" onClick={closeWorkspaceIntroduction} aria-label="Close introduction">×</button>
          </header>
          <div className="ibs-intro-progress" role="progressbar" aria-label="Introduction progress" aria-valuemin={1} aria-valuemax={WORKSPACE_INTRODUCTION_STEPS.length} aria-valuenow={workspaceIntroductionStep + 1}>
            <span style={{ width: ((workspaceIntroductionStep + 1) / WORKSPACE_INTRODUCTION_STEPS.length * 100) + '%' }} />
          </div>
          <div className="ibs-intro-body">
            <nav className="ibs-intro-step-selector" aria-label="Introduction sections">
              {WORKSPACE_INTRODUCTION_STEPS.map((item, index) => <button key={item.label} type="button" className={index === workspaceIntroductionStep ? 'active' : index < workspaceIntroductionStep ? 'completed' : ''} aria-current={index === workspaceIntroductionStep ? 'step' : undefined} aria-label={'Go to section ' + (index + 1) + ': ' + item.label} onClick={() => setWorkspaceIntroductionStep(index)}><span>{String(index + 1).padStart(2, '0')}</span><small>{item.label}</small></button>)}
            </nav>
            <div className="ibs-intro-content">
              <div className="ibs-intro-content-kicker">{activeWorkspaceIntroductionStep.label} · SECTION {workspaceIntroductionStep + 1} OF {WORKSPACE_INTRODUCTION_STEPS.length}</div>
              <div className="ibs-intro-feature-grid">
                {activeWorkspaceIntroductionStep.items.map((item, index) => <article className="ibs-intro-feature" key={item.heading}>
                  <span className="ibs-intro-feature-number">{String(index + 1).padStart(2, '0')}</span>
                  <div><h2>{item.heading}</h2><p>{item.text}</p></div>
                </article>)}
              </div>
              <aside className="ibs-intro-tip"><strong>Helpful reminder</strong><p>{activeWorkspaceIntroductionStep.tip}</p></aside>
            </div>
          </div>
          <footer className="ibs-intro-footer">
            <button className="ibs-intro-skip" type="button" onClick={closeWorkspaceIntroduction}>Close introduction</button>
            <div className="ibs-intro-footer-actions">
              <button className="outline-button" type="button" onClick={() => setWorkspaceIntroductionStep(step => Math.max(0, step - 1))} disabled={workspaceIntroductionStep === 0}>Previous</button>
              {workspaceIntroductionStep < WORKSPACE_INTRODUCTION_STEPS.length - 1
                ? <button className="primary-button" type="button" onClick={() => setWorkspaceIntroductionStep(step => Math.min(WORKSPACE_INTRODUCTION_STEPS.length - 1, step + 1))}>Next section <Icon name="chevron"/></button>
                : <button className="primary-button" type="button" onClick={closeWorkspaceIntroduction}>Finish introduction</button>}
            </div>
          </footer>
        </section>
      </div>}
    </main>
  </div>;
}


/**
 * Application-wide access boundary. Account and access-request screens remain
 * available to visitors; the study workspace is mounted only after server
 * verification confirms an approved tester or configured administrator.
 */
function IbsAccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'signed_out' | 'verifying' | 'pending' | 'approved' | 'recovery' | 'password_required' | 'unavailable'>('checking');
  const [message, setMessage] = useState('');
  const [recoveryPurpose, setRecoveryPurpose] = useState<'invite' | 'reset'>('reset');
  const [passwordLoginRequired, setPasswordLoginRequired] = useState(false);
  // Supabase may refresh its access token while the user is working. Keep an
  // already-approved workspace mounted during that routine recheck so its
  // reader state and other in-memory UI state are not destroyed.
  const hasVerifiedAccessRef = useRef(false);
  const verifiedUserIdRef = useRef<string | null>(null);

  const verifyAccess = async (accessToken: string, userId: string) => {
    const normalizedUserId = String(userId || '').trim();
    if (!normalizedUserId) throw new Error('The signed-in IBS account could not be identified.');
    if (verifiedUserIdRef.current !== normalizedUserId) {
      hasVerifiedAccessRef.current = false;
      setActiveWorkspaceUserId(null);
      setStatus('verifying');
    }
    setMessage('');
    try {
      const adminResponse = await fetch('/api/admin/status', {
        headers: { Authorization: 'Bearer ' + accessToken },
        cache: 'no-store'
      });
      if (!adminResponse.ok) throw new Error('Your sign-in session could not be verified. Please sign in again.');
      const admin = await adminResponse.json();
      if (admin.passwordAuthenticated === false) {
        hasVerifiedAccessRef.current = false;
        verifiedUserIdRef.current = null;
        setActiveWorkspaceUserId(null);
        setPasswordLoginRequired(true);
        setStatus('password_required');
        return;
      }
      setPasswordLoginRequired(false);
      if (admin.isAdmin === true) {
        activateWorkspaceAccount(window.localStorage, normalizedUserId);
        setActiveWorkspaceUserId(normalizedUserId);
        verifiedUserIdRef.current = normalizedUserId;
        hasVerifiedAccessRef.current = true;
        setStatus('approved');
        return;
      }
      const activationResponse = await fetch('/api/account/activate', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken },
        cache: 'no-store'
      });
      const activation = await activationResponse.json().catch(() => ({}));
      if (!activationResponse.ok) {
        if (activationResponse.status === 403) {
          hasVerifiedAccessRef.current = false;
          verifiedUserIdRef.current = null;
          setActiveWorkspaceUserId(null);
          setMessage(activation.error || 'Your account has not yet been approved for the IBS test programme.');
          setStatus('pending');
          return;
        }
        throw new Error(activation.error || 'Access could not be verified. Please try again.');
      }
      activateWorkspaceAccount(window.localStorage, normalizedUserId);
      setActiveWorkspaceUserId(normalizedUserId);
      verifiedUserIdRef.current = normalizedUserId;
      hasVerifiedAccessRef.current = true;
      setStatus('approved');
    } catch (reason) {
      hasVerifiedAccessRef.current = false;
      verifiedUserIdRef.current = null;
      setActiveWorkspaceUserId(null);
      setMessage(reason instanceof Error ? reason.message : 'Access could not be verified.');
      setStatus('unavailable');
    }
  };

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    setActiveWorkspaceUserId(null);
    verifiedUserIdRef.current = null;
    // Capture the recovery type before Supabase processes the one-time URL
    // and removes its hash fragment from the browser address.
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const initialAuthType = hashParams.get('type') || queryParams.get('ibs_auth') || queryParams.get('type');
    const initialRecoveryPurpose = initialAuthType === 'invite' ? 'invite' : ['recovery', 'reset'].includes(initialAuthType || '') ? 'reset' : null;
    const recoveryLinkDetected = initialRecoveryPurpose !== null;
    let skipInitialRecoverySession = recoveryLinkDetected;
    if (initialRecoveryPurpose) {
      setRecoveryPurpose(initialRecoveryPurpose || 'reset');
      setStatus('recovery');
    }

    fetch('/api/config', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.supabaseUrl || !data.supabaseAnonKey) {
          throw new Error(data.error || 'The IBS sign-in service is not configured.');
        }
        if (cancelled) return;
        const supabase = getIbsSupabaseClient(data.supabaseUrl, data.supabaseAnonKey);

        // Subscribe before getSession(): processing a recovery URL can emit
        // PASSWORD_RECOVERY during Supabase initialisation.
        const listener = supabase.auth.onAuthStateChange((event, session) => {
          if (cancelled) return;
          if (event === 'PASSWORD_RECOVERY') {
            hasVerifiedAccessRef.current = false;
            verifiedUserIdRef.current = null;
            setActiveWorkspaceUserId(null);
            setRecoveryPurpose('reset');
            setStatus('recovery');
            return;
          }
          // A successful updateUser call emits USER_UPDATED. Keep the recovery
          // screen mounted so AccountPage can complete a password-authenticated
          // sign-in, activate the reserved tester seat, and offer Continue to IBS.
          if (recoveryLinkDetected && event === 'USER_UPDATED') return;
          if (event === 'INITIAL_SESSION') return;
          if (session?.access_token) {
            if (skipInitialRecoverySession) return;
            void verifyAccess(session.access_token, session.user.id);
          } else {
            skipInitialRecoverySession = false;
            hasVerifiedAccessRef.current = false;
            verifiedUserIdRef.current = null;
            setActiveWorkspaceUserId(null);
            setStatus('signed_out');
            setMessage('');
          }
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();

        const result = await supabase.auth.getSession();
        if (result.error) throw new Error(result.error.message);
        if (cancelled) return;
        if (recoveryLinkDetected) {
          setRecoveryPurpose(initialRecoveryPurpose);
          setStatus('recovery');
        } else if (result.data.session?.access_token) {
          await verifyAccess(result.data.session.access_token, result.data.session.user.id);
        } else {
          setActiveWorkspaceUserId(null);
          verifiedUserIdRef.current = null;
          setStatus('signed_out');
        }
      })
      .catch(reason => {
        if (!cancelled) {
          setMessage(reason instanceof Error ? reason.message : 'The IBS sign-in service is unavailable.');
          setStatus('unavailable');
        }
      });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  if (status === 'approved') return <>{children}</>;
  if (status === 'recovery') return <main className="release-page account-page"><AccountPage initialRecoveryPurpose={recoveryPurpose} onContinueToWorkspace={acceptedSession => { void verifyAccess(acceptedSession.access_token, acceptedSession.user.id); }}/></main>;
  if (status === 'checking' || status === 'verifying') {
    return <main className="release-page account-page"><section className="release-card account-auth-card"><h1>Verifying IBS access</h1><p>Please wait while your account and test-programme approval are checked.</p></section></main>;
  }
  return <main className="release-page account-page">
    {status === 'pending' && <section className="release-card account-auth-card" role="status">
      <div className="eyebrow">TEST USER ACCESS</div><h1>Access pending approval</h1>
      <p>{message || 'Your account is signed in, but it is not approved to use the IBS workspace.'}</p>
      <p>The study workspace remains locked until an administrator approves your test account.</p>
    </section>}
    {status === 'unavailable' && <section className="release-card account-auth-card" role="alert">
      <div className="eyebrow">ACCOUNT VERIFICATION</div><h1>IBS access could not be verified</h1>
      <p>{message}</p><p>Please refresh the page or sign in again. The workspace will remain locked.</p>
    </section>}
    {passwordLoginRequired && <section className="release-card account-auth-card" role="status"><div className="eyebrow">PASSWORD SIGN-IN REQUIRED</div><h1>Use your email and password</h1><p>The IBS workspace does not accept magic-link or email-code sign-ins. Sign out, then sign in with your email address and password. If you have not set a password, use Reset password first.</p></section>}
    <AccountPage />
  </main>;
}

export default function App() {
  return <IbsAccessGate><WorkspaceApp /></IbsAccessGate>;
}
