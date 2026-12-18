import test from 'node:test';
import assert from 'node:assert/strict';
import { createVisualMarkupRecord, isVisualMarkupRecord, normalizeVisualMarkupRecords } from '../next-app/src/lib/visual-scripture-markup.mjs';
import { buildStudySyncPlan } from '../next-app/src/lib/cloud-study-storage.mjs';
import { cloudRowToStudyRecord, studyRecordToCloudRow } from '../next-app/src/lib/study-records.mjs';

const USER_ID = 'c2c3f02d-0b3c-4e50-94b1-8e50ebc1e099';
const BOOK = '1 Corinthians';
const CHAPTER = 9;

function sampleMarkup() {
  return createVisualMarkupRecord({
    title: 'Paul adapts his approach',
    book: BOOK,
    chapter: CHAPTER,
    translation: 'BSB',
    width: 900,
    height: 1500,
    fontSize: 18,
    verses: [
      { number: 20, text: 'To the Jews I became like a Jew.' },
      { number: 21, text: 'To those without the law I became like one without the law.' },
      { number: 22, text: 'To the weak I became weak.' }
    ],
    verseLayouts: [
      { number: 20, numberX: 8, numberY: 10, numberWidth: 18, numberHeight: 18, textX: 38, textY: 8, textWidth: 850, textHeight: 40, textFontSize: 18, textLineHeight: 33.3 },
      { number: 21, numberX: 8, numberY: 60, numberWidth: 18, numberHeight: 18, textX: 38, textY: 58, textWidth: 850, textHeight: 40, textFontSize: 18, textLineHeight: 33.3 },
      { number: 22, numberX: 8, numberY: 110, numberWidth: 18, numberHeight: 18, textX: 38, textY: 108, textWidth: 850, textHeight: 40, textFontSize: 18, textLineHeight: 33.3 }
    ],
    strokes: [
      { id: 'circle-1', tool: 'circle', color: '#1677d2', width: 38, points: [{ x: 100, y: 220 }, { x: 5000, y: 2500 }], verseNumbers: [20, 21] },
      { id: 'arrow-1', tool: 'arrow', color: '#1677d2', width: 38, points: [{ x: 900, y: 5000 }, { x: 8000, y: 7600 }], verseNumbers: [21, 22] }
    ]
  });
}

test('visual Scripture markup retains phrase relationships and rejects malformed strokes', () => {
  const markup = sampleMarkup();
  assert.equal(isVisualMarkupRecord(markup), true);
  assert.deepEqual(markup.strokes[1].verseNumbers, [21, 22]);
  const invalid = { ...markup, strokes: [{ ...markup.strokes[0], color: 'blue' }] };
  assert.deepEqual(normalizeVisualMarkupRecords([invalid, markup]).map(item => item.id), [markup.id]);
  assert.throws(() => createVisualMarkupRecord({
    title: 'Invalid', book: BOOK, chapter: CHAPTER, translation: 'BSB',
    width: 900, height: 1500, fontSize: 18, verses: markup.verses,
    strokes: [{ id: 'bad', tool: 'unknown', color: '#1677d2', width: 20, points: [{ x: 11000, y: 4 }], verseNumbers: [20] }]
  }), /incomplete or exceeds/);
});

test('visual markup is included in study sync and restored into Active Study metadata', () => {
  const markup = sampleMarkup();
  const localDraft = {
    observe: 'Observation notes',
    interpret: '',
    doctrine: '',
    apply: '',
    activeStage: 'observe',
    cloudMetadata: { visualMarkups: [markup] }
  };
  const localPlan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: { [BOOK + '|' + CHAPTER]: localDraft },
    cloudRows: [],
    now: '2026-12-18T05:30:00.000Z'
  });
  assert.equal(localPlan.conflicts.length, 0);
  assert.deepEqual(localPlan.rows[0].sections._visualMarkups, [markup]);

  const localRecord = cloudRowToStudyRecord(localPlan.rows[0]);
  assert.deepEqual(localRecord.visualMarkups, [markup]);

  const cloudPlan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: {},
    cloudRows: [localPlan.rows[0]],
    now: '2026-12-18T05:31:00.000Z'
  });
  assert.equal(cloudPlan.conflicts.length, 0);
  assert.deepEqual(cloudPlan.drafts[BOOK + '|' + CHAPTER].cloudMetadata.visualMarkups, [markup]);
});

test('cloud study row adapter stores and restores the visual markup JSONB field', () => {
  const markup = sampleMarkup();
  const row = studyRecordToCloudRow({
    book: BOOK,
    chapter: CHAPTER,
    sections: { observe: '', interpret: '', doctrine: '', apply: '' },
    activeSection: 'observe',
    visualMarkups: [markup]
  }, USER_ID);
  assert.deepEqual(row.sections._visualMarkups, [markup]);
  assert.deepEqual(cloudRowToStudyRecord(row).visualMarkups, [markup]);
});

test('saved visual markup strokes are scaled from the drawing grid into passage preview coordinates', async () => {
  const { scaleVisualMarkupStrokeForPreview, scaleVisualMarkupStrokesForPreview } =
    await import('../next-app/src/lib/visual-scripture-markup.mjs');
  const stroke = {
    id: 'arrow-preview',
    tool: 'arrow',
    color: '#1677d2',
    width: 40,
    points: [{ x: 1000, y: 2000 }, { x: 9000, y: 8000 }],
    verseNumbers: [20, 22]
  };
  const scaled = scaleVisualMarkupStrokeForPreview(stroke, 900, 1500);
  assert.deepEqual(scaled.points, [
    { x: 90, y: 300 },
    { x: 810, y: 1200 }
  ]);
  assert.ok(Math.abs(scaled.width - 3.6) < 1e-9);
  assert.deepEqual(stroke.points, [
    { x: 1000, y: 2000 },
    { x: 9000, y: 8000 }
  ]);

  const scaledStrokes = scaleVisualMarkupStrokesForPreview([stroke], 900, 1500);
  assert.equal(scaledStrokes.length, 1);
  assert.ok(scaledStrokes[0].points.every(point =>
    point.x >= 0 && point.x <= 900 && point.y >= 0 && point.y <= 1500
  ));
});

test('saved visual markup preview scaling rejects invalid dimensions and coordinates', async () => {
  const { scaleVisualMarkupStrokeForPreview } =
    await import('../next-app/src/lib/visual-scripture-markup.mjs');
  const stroke = {
    id: 'invalid-preview',
    tool: 'circle',
    color: '#1677d2',
    width: 30,
    points: [{ x: 10, y: 20 }, { x: 80, y: 90 }],
    verseNumbers: [20]
  };
  assert.throws(() => scaleVisualMarkupStrokeForPreview(stroke, 0, 100), /preview dimensions/);
  assert.throws(() => scaleVisualMarkupStrokeForPreview({
    ...stroke, points: [{ x: 12000, y: 20 }]
  }, 900, 1500), /preview dimensions/);
});

test('visual markup preserves the actual Bible Reader verse and text bounding boxes through cloud sync', () => {
  const markup = sampleMarkup();
  assert.equal(isVisualMarkupRecord(markup), true);
  assert.deepEqual(markup.verseLayouts[1], {
    number: 21,
    numberX: 8, numberY: 60, numberWidth: 18, numberHeight: 18,
    textX: 38, textY: 58, textWidth: 850, textHeight: 40,
    textFontSize: 18, textLineHeight: 33.3
  });
  const row = studyRecordToCloudRow({
    book: BOOK, chapter: CHAPTER,
    sections: { observe: '', interpret: '', doctrine: '', apply: '' },
    activeSection: 'observe', visualMarkups: [markup]
  }, USER_ID);
  assert.deepEqual(row.sections._visualMarkups[0].verseLayouts, markup.verseLayouts);
  assert.deepEqual(cloudRowToStudyRecord(row).visualMarkups[0].verseLayouts, markup.verseLayouts);
});

test('legacy visual markup records remain valid without captured verse layout', () => {
  const legacy = sampleMarkup();
  delete legacy.verseLayouts;
  assert.equal(isVisualMarkupRecord(legacy), true);
  assert.equal(normalizeVisualMarkupRecords([legacy])[0].verseLayouts, undefined);
});

test('visual markup rejects verse-layout geometry outside the saved passage bounds', () => {
  const markup = sampleMarkup();
  const invalid = {
    ...markup,
    verseLayouts: markup.verseLayouts.map((layout, index) =>
      index === 0 ? { ...layout, textX: markup.width + 5 } : layout
    )
  };
  assert.equal(isVisualMarkupRecord(invalid), false);
  assert.deepEqual(normalizeVisualMarkupRecords([invalid]), []);
});
