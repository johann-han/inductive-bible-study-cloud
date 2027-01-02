import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createVisualMarkupRecord, scaleVisualMarkupStrokesForPreview } from './lib/visual-scripture-markup.mjs';
import type { BibleVerse, BibleTranslation } from './lib/bible.mjs';
import type { VisualMarkupPoint, VisualMarkupRecord, VisualMarkupStroke, VisualMarkupTool } from './lib/visual-scripture-markup.mjs';

type EditorProps = {
  book: string;
  chapter: number;
  translation: BibleTranslation;
  verses: BibleVerse[];
  fontSize: number;
  children: ReactNode;
  onSave: (record: VisualMarkupRecord) => void;
};

const TOOL_LABELS: Array<{ value: VisualMarkupTool; label: string }> = [
  { value: 'pen', label: 'Freehand pen' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'circle', label: 'Circle / oval' },
  { value: 'underline', label: 'Underline' }
];

function makeId() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'stroke-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

function captureVerseLayouts(container: HTMLElement, expectedVerses: BibleVerse[]): Array<{
  number: number;
  numberX: number; numberY: number; numberWidth: number; numberHeight: number;
  textX: number; textY: number; textWidth: number; textHeight: number;
  textFontSize: number; textLineHeight: number;
}> {
  const stageRect = container.getBoundingClientRect();
  const rows = Array.from(container.querySelectorAll<HTMLElement>('.verse[data-verse-number]'));
  const layouts = rows.map(row => {
    const numberElement = row.querySelector<HTMLElement>('.verse-number');
    const textElement = row.querySelector<HTMLElement>('p');
    if (!numberElement || !textElement) return null;
    const numberRect = numberElement.getBoundingClientRect();
    const textRect = textElement.getBoundingClientRect();
    const textStyle = window.getComputedStyle(textElement);
    const fontSize = Number.parseFloat(textStyle.fontSize);
    const lineHeightValue = Number.parseFloat(textStyle.lineHeight);
    const textLineHeight = Number.isFinite(lineHeightValue) ? lineHeightValue : fontSize * 1.85;
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      number: Number(row.dataset.verseNumber),
      numberX: round(numberRect.left - stageRect.left),
      numberY: round(numberRect.top - stageRect.top),
      numberWidth: round(numberRect.width),
      numberHeight: round(numberRect.height),
      textX: round(textRect.left - stageRect.left),
      textY: round(textRect.top - stageRect.top),
      textWidth: round(textRect.width),
      textHeight: round(textRect.height),
      textFontSize: round(fontSize),
      textLineHeight: round(textLineHeight)
    };
  }).filter((layout): layout is NonNullable<typeof layout> => layout !== null);
  if (layouts.length !== expectedVerses.length ||
      layouts.some((layout, index) => layout.number !== expectedVerses[index]?.number)) {
    throw new Error('The Bible Reader verse layout could not be captured completely. Reload the passage and try saving again.');
  }
  return layouts;
}

function strokePath(points: VisualMarkupPoint[]) {
  if (!points.length) return '';
  return points.map((point, index) => (index ? 'L' : 'M') + point.x + ' ' + point.y).join(' ');
}

function renderStroke(stroke: VisualMarkupStroke, key: string, markerId?: string) {
  const points = stroke.points;
  if (!points.length) return null;
  if (stroke.tool === 'circle') {
    const first = points[0];
    const last = points[points.length - 1];
    return <ellipse key={key} cx={(first.x + last.x) / 2} cy={(first.y + last.y) / 2}
      rx={Math.max(1, Math.abs(last.x - first.x) / 2)} ry={Math.max(1, Math.abs(last.y - first.y) / 2)}
      fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeLinecap="round" />;
  }
  const path = points.length === 1 ? 'M' + points[0].x + ' ' + points[0].y + ' l1 1' : strokePath(points);
  return <path key={key} d={path} fill="none" stroke={stroke.color} strokeWidth={stroke.width}
    strokeLinecap="round" strokeLinejoin="round" markerEnd={stroke.tool === 'arrow' && markerId ? 'url(#' + markerId + ')' : undefined} />;
}

export function VisualMarkupEditor({ book, chapter, translation, verses, fontSize, children, onSave }: EditorProps) {
  const [enabled, setEnabled] = useState(false);
  const [tool, setTool] = useState<VisualMarkupTool>('pen');
  const [color, setColor] = useState('#1677d2');
  const [lineWidth, setLineWidth] = useState(3);
  const [title, setTitle] = useState('');
  const [strokes, setStrokes] = useState<VisualMarkupStroke[]>([]);
  const [liveStroke, setLiveStroke] = useState<VisualMarkupStroke | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });
  const containerRef = useRef<HTMLDivElement>(null);
  const activeStrokeRef = useRef<VisualMarkupStroke | null>(null);
  const markerId = 'visual-arrow-' + useId().replace(/:/g, '');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      // The SVG drawing layer is stretched to this exact rendered rectangle.
      // Save the same dimensions used by pointer coordinates, not scrollHeight.
      setCanvasSize({
        width: Math.max(100, Math.round(rect.width)),
        height: Math.max(100, Math.round(rect.height))
      });
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(container);
    if (container.firstElementChild) observer?.observe(container.firstElementChild);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [book, chapter, verses.length]);

  useEffect(() => {
    setStrokes([]);
    setLiveStroke(null);
    setEnabled(false);
    setTitle('');
    activeStrokeRef.current = null;
  }, [book, chapter]);

  const pointAt = (event: PointerEvent<SVGSVGElement>): VisualMarkupPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(10000, ((event.clientX - rect.left) / rect.width) * 10000)),
      y: Math.max(0, Math.min(10000, ((event.clientY - rect.top) / rect.height) * 10000))
    };
  };

  const verseAt = (clientY: number) => {
    const container = containerRef.current;
    if (!container) return [];
    const rows = Array.from(container.querySelectorAll<HTMLElement>('.verse[data-verse-number]'));
    if (!rows.length) return [];
    let best: { number: number; distance: number } | null = null;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const distance = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
      if (!best || distance < best.distance) best = { number: Number(row.dataset.verseNumber), distance };
    }
    return best && Number.isInteger(best.number) && best.number > 0 ? [best.number] : [];
  };

  const startStroke = (event: PointerEvent<SVGSVGElement>) => {
    if (!enabled || !verses.length || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const stroke: VisualMarkupStroke = {
      id: makeId(), tool, color,
      width: Math.max(1, lineWidth * 10000 / canvasSize.width),
      points: [pointAt(event)],
      verseNumbers: verseAt(event.clientY)
    };
    activeStrokeRef.current = stroke;
    setLiveStroke(stroke);
  };

  const moveStroke = (event: PointerEvent<SVGSVGElement>) => {
    const current = activeStrokeRef.current;
    if (!current) return;
    event.preventDefault();
    const point = pointAt(event);
    const last = current.points[current.points.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) < 18) return;
    const points = current.tool === 'arrow' || current.tool === 'circle'
      ? [current.points[0], point]
      : [...current.points.slice(-999), point];
    const verseNumbers = Array.from(new Set([...current.verseNumbers, ...verseAt(event.clientY)])).sort((a, b) => a - b);
    const next = { ...current, points, verseNumbers };
    activeStrokeRef.current = next;
    setLiveStroke(next);
  };

  const finishStroke = (event: PointerEvent<SVGSVGElement>) => {
    const current = activeStrokeRef.current;
    if (!current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const point = pointAt(event);
    const points = current.tool === 'arrow' || current.tool === 'circle' ? [current.points[0], point] : current.points;
    const verseNumbers = Array.from(new Set([...current.verseNumbers, ...verseAt(event.clientY)])).sort((a, b) => a - b);
    const completed = { ...current, points, verseNumbers };
    activeStrokeRef.current = null;
    setLiveStroke(null);
    if (completed.points.length && completed.verseNumbers.length) setStrokes(previous => [...previous, completed].slice(-120));
  };

  const save = () => {
    try {
      const container = containerRef.current;
      if (!container) throw new Error('The Bible Reader passage is not ready to be saved.');
      const rect = container.getBoundingClientRect();
      const width = Math.max(100, Math.round(rect.width));
      const height = Math.max(100, Math.round(rect.height));
      const verseLayouts = captureVerseLayouts(container, verses);
      const record = createVisualMarkupRecord({
        title: title.trim() || book + ' ' + chapter + ' · Visual markup',
        book, chapter, translation, width, height, fontSize,
        verses: verses.map(verse => ({ number: verse.number, text: verse.text })),
        verseLayouts,
        strokes
      });
      onSave(record);
      setEnabled(false);
      setStrokes([]);
      setLiveStroke(null);
      setTitle('');
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'The visual markup could not be saved.');
    }
  };

  return <>
    <div className="visual-markup-controls">
      <div className="visual-markup-controls-heading">
        <div><strong>Visual passage markup</strong><small>Draw circles, underlines, arrows and freehand connections over the Scripture text.</small></div>
        <button type="button" className={enabled ? 'outline-button visual-markup-toggle active' : 'outline-button visual-markup-toggle'}
          aria-pressed={enabled} onClick={() => setEnabled(value => !value)} disabled={!verses.length}>
          {enabled ? 'Finish drawing' : 'Draw on passage'}
        </button>
      </div>
      {enabled && <div className="visual-markup-tools" role="toolbar" aria-label="Visual markup drawing tools">
        <label>Tool<select value={tool} onChange={event => setTool(event.target.value as VisualMarkupTool)}>
          {TOOL_LABELS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select></label>
        <label>Colour<input aria-label="Drawing colour" type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
        <label>Line width<select aria-label="Drawing line width" value={lineWidth} onChange={event => setLineWidth(Number(event.target.value))}>
          <option value={2}>Fine</option><option value={3}>Medium</option><option value={5}>Thick</option>
        </select></label>
        <label className="visual-markup-title">Title (optional)<input value={title} maxLength={100} onChange={event => setTitle(event.target.value)} placeholder="e.g. Paul's response to different groups" /></label>
        <button type="button" className="text-button" onClick={() => setStrokes(previous => previous.slice(0, -1))} disabled={!strokes.length}>Undo</button>
        <button type="button" className="text-button" onClick={() => { setStrokes([]); setLiveStroke(null); activeStrokeRef.current = null; }} disabled={!strokes.length && !liveStroke}>Clear</button>
        <button type="button" className="primary-button" onClick={save} disabled={!strokes.length}>Save to Active Study</button>
        <span className="visual-markup-instruction">Draw directly over the text. On a phone or tablet, use your finger.</span>
      </div>}
    </div>
    <div className="visual-markup-stage" ref={containerRef}>
      {children}
      <svg className={enabled ? 'visual-markup-overlay drawing' : 'visual-markup-overlay'} viewBox="0 0 10000 10000"
        preserveAspectRatio="none" role={enabled ? 'application' : 'img'}
        aria-label={enabled ? 'Drawing layer. Use pointer or touch to mark the Scripture text.' : 'Visual markup overlay'}
        onPointerDown={startStroke} onPointerMove={moveStroke} onPointerUp={finishStroke}
        onPointerCancel={finishStroke}>
        <defs><marker id={markerId} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth">
          <path d="M0,0 L0,6 L6,3 z" fill={liveStroke?.color || color} />
        </marker></defs>
        {strokes.map(stroke => renderStroke(stroke, stroke.id, markerId))}
        {liveStroke && renderStroke(liveStroke, 'live-stroke', markerId)}
      </svg>
    </div>
  </>;
}

export function VisualMarkupCard({ record, onOpen, onDelete }: {
  record: VisualMarkupRecord;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const markerId = 'visual-card-arrow-' + record.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const previewStrokes = scaleVisualMarkupStrokesForPreview(record.strokes, record.width, record.height);
  return <article className="visual-markup-card">
    <div className="visual-markup-card-heading">
      <div><strong>{record.title}</strong><span>{record.book} {record.chapter} · {record.translation} · {record.verses[0]?.number || 1}–{record.verses[record.verses.length - 1]?.number || 1}</span></div>
      <time dateTime={record.savedAt}>{new Date(record.savedAt).toLocaleString()}</time>
    </div>
    <div className="visual-markup-preview">
      <svg viewBox={'0 0 ' + record.width + ' ' + record.height} preserveAspectRatio="xMidYMin meet" role="img" aria-label={'Saved visual markup for ' + record.book + ' ' + record.chapter}>
        <defs><marker id={markerId} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,6 L6,3 z" fill="#1677d2" /></marker></defs>
        <foreignObject x="0" y="0" width={record.width} height={record.height}>
          <div style={{ position: 'relative', boxSizing: 'border-box', width: record.width + 'px', height: record.height + 'px', overflow: 'hidden', background: '#fff', color: '#28362e', fontFamily: 'Libre Baskerville, Georgia, serif', fontSize: record.fontSize + 'px' }}>
            {record.verseLayouts
              ? record.verses.map(verse => {
                  const layout = record.verseLayouts?.find(item => item.number === verse.number);
                  if (!layout) return null;
                  return <div key={verse.number}>
                    <span style={{ position: 'absolute', left: layout.numberX + 'px', top: layout.numberY + 'px', width: layout.numberWidth + 'px', height: layout.numberHeight + 'px', boxSizing: 'border-box', display: 'block', paddingTop: '4px', color: '#a17a40', fontFamily: 'DM Sans, Arial, sans-serif', fontSize: '12px', fontWeight: 700, lineHeight: 1.4, textAlign: 'right' }}>{verse.number}</span>
                    <p style={{ position: 'absolute', left: layout.textX + 'px', top: layout.textY + 'px', width: layout.textWidth + 'px', height: layout.textHeight + 'px', boxSizing: 'border-box', margin: 0, color: '#28362e', fontFamily: 'Libre Baskerville, Georgia, serif', fontSize: layout.textFontSize + 'px', lineHeight: layout.textLineHeight + 'px', whiteSpace: 'normal', overflowWrap: 'normal', wordBreak: 'normal' }}>{verse.text}</p>
                  </div>;
                })
              : <div className="verse-list visual-markup-legacy-layout" style={{ position: 'relative', width: record.width + 'px', height: record.height + 'px', fontSize: record.fontSize + 'px' }}>
                  {record.verses.map(verse => <div key={verse.number} className="verse">
                    <span className="verse-number">{verse.number}</span>
                    <p>{verse.text}</p>
                  </div>)}
                </div>}
          </div>
        </foreignObject>
        {previewStrokes.map(stroke => renderStroke(stroke, stroke.id, markerId))}
      </svg>
    </div>
    <div className="visual-markup-card-actions">
      <button type="button" className="text-button" onClick={onOpen}>Open passage in Bible Reader</button>
      <button type="button" className="text-button visual-markup-delete" onClick={onDelete}>Remove markup</button>
    </div>
  </article>;
}
