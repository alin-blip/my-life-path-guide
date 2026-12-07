import { getStroke } from 'perfect-freehand';

export type PenTool = 'fineliner' | 'ballpoint' | 'pencil' | 'marker' | 'highlighter' | 'calligraphy';
export type NotebookTool = PenTool | 'eraser' | 'eraser-area' | 'lasso' | 'pan';
export type PaperColor = 'white' | 'gray' | 'dark';
export type PaperPattern = 'blank' | 'lined' | 'grid' | 'dots' | 'cornell' | 'planner-day' | 'planner-week' | 'storyboard';

export type Point = [number, number, number]; // x, y, pressure
export interface Stroke { id: string; tool: PenTool; color: string; size: number; points: Point[] }
export interface Layer { id: string; name: string; visible: boolean; strokes: Stroke[] }
export interface Page { id: string; paper: PaperColor; pattern: PaperPattern; layers: Layer[]; activeLayer: number; h?: number }

export const PAGE_W = 1404;
export const PAGE_H = 1872;
export const MAX_LAYERS = 5;

/** Pages grow downward as you write near the bottom edge, up to this cap. */
export const PAGE_GROW_STEP = 936;
export const PAGE_MAX_H = 8000;

export const pageH = (p: Page) => Math.min(PAGE_MAX_H, Math.max(PAGE_H, p.h ?? PAGE_H));

/** Height a page needs so writing at `y` stays comfortably inside it. */
export const growTargetFor = (y: number) => Math.min(PAGE_MAX_H, Math.ceil((y + 400) / PAGE_GROW_STEP) * PAGE_GROW_STEP);

/** Height after a writing gesture: the page stays fixed unless infinite mode is on. */
export const nextHeightFor = (current: number, y: number, enabled: boolean) =>
  enabled ? Math.max(current, growTargetFor(y)) : current;

export const PEN_COLORS = ['#111111', '#6b6b6b', '#ffffff', '#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#db2777'];

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export const newLayer = (n: number): Layer => ({ id: uid(), name: `Strat ${n}`, visible: true, strokes: [] });
export const newPage = (pattern: PaperPattern = 'lined', paper: PaperColor = 'white'): Page => ({
  id: uid(), paper, pattern, layers: [newLayer(1)], activeLayer: 0,
});

export const PAPER_BG: Record<PaperColor, string> = { white: '#fbfaf7', gray: '#e9e7e1', dark: '#1c1d22' };
const LINE: Record<PaperColor, string> = { white: '#c9d3e0', gray: '#b9b6ad', dark: '#3a3c45' };

export function drawPaper(ctx: CanvasRenderingContext2D, paper: PaperColor, pattern: PaperPattern, height = PAGE_H) {
  const H = Math.max(PAGE_H, height);
  ctx.fillStyle = PAPER_BG[paper];
  ctx.fillRect(0, 0, PAGE_W, H);
  ctx.strokeStyle = LINE[paper];
  ctx.fillStyle = LINE[paper];
  ctx.lineWidth = 1.5;
  const line = (x1: number, y1: number, x2: number, y2: number) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  const s = 60;
  /** Plain ruled lines, used to continue a page below its template. */
  const ruled = (from: number) => { for (let y = from; y < H - 60; y += s) line(80, y, PAGE_W - 80, y); };
  switch (pattern) {
    case 'lined': ruled(160); break;
    case 'grid':
      for (let y = s; y < H; y += s) line(0, y, PAGE_W, y);
      for (let x = s; x < PAGE_W; x += s) line(x, 0, x, H); break;
    case 'dots':
      for (let y = s; y < H; y += s) for (let x = s; x < PAGE_W; x += s) { ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill(); } break;
    case 'cornell': {
      const t = Math.min(H, PAGE_H);
      for (let y = 220; y < t - 360; y += s) line(380, y, PAGE_W - 60, y);
      ctx.lineWidth = 3; line(360, 60, 360, t - 360); line(60, t - 340, PAGE_W - 60, t - 340); line(60, 180, PAGE_W - 60, 180);
      ctx.lineWidth = 1.5;
      if (H > PAGE_H) ruled(PAGE_H + 60);
      break;
    }
    case 'planner-day': {
      const t = Math.min(H, PAGE_H);
      ctx.lineWidth = 3; line(60, 200, PAGE_W - 60, 200); ctx.lineWidth = 1.5;
      for (let hh = 0; hh < 14; hh++) {
        const y = 260 + hh * 110; if (y > t - 40) break;
        line(200, y, PAGE_W - 60, y); ctx.font = '28px sans-serif'; ctx.fillText(`${String(7 + hh).padStart(2, '0')}:00`, 70, y + 10);
      }
      if (H > PAGE_H) ruled(PAGE_H + 60);
      break;
    }
    case 'planner-week': {
      const t = Math.min(H, PAGE_H);
      ctx.lineWidth = 3; const days = ['Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă', 'Duminică'];
      const rowH = (t - 140) / 7; ctx.font = '30px sans-serif';
      days.forEach((d, i) => { const y = 80 + i * rowH; line(60, y, PAGE_W - 60, y); ctx.fillText(d, 70, y + 42); });
      if (H > PAGE_H) ruled(PAGE_H + 60);
      break;
    }
    case 'storyboard': {
      ctx.lineWidth = 3; const w = (PAGE_W - 180) / 2, frameH = 380;
      for (let block = 0; block * PAGE_H < H; block++) {
        const oy = block * PAGE_H;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
          const x = 60 + c * (w + 60), y = oy + 80 + r * (frameH + 200);
          ctx.strokeRect(x, y, w, frameH); ctx.lineWidth = 1.5; line(x, y + frameH + 70, x + w, y + frameH + 70); line(x, y + frameH + 140, x + w, y + frameH + 140); ctx.lineWidth = 3;
        }
      }
      break;
    }
  }
}

const TOOL_OPTS: Record<PenTool, { thinning: number; smoothing: number; streamline: number; alpha: number; mult: number }> = {
  fineliner: { thinning: 0.1, smoothing: 0.5, streamline: 0.5, alpha: 1, mult: 1 },
  ballpoint: { thinning: 0.55, smoothing: 0.5, streamline: 0.5, alpha: 1, mult: 1 },
  pencil: { thinning: 0.7, smoothing: 0.4, streamline: 0.4, alpha: 0.7, mult: 0.9 },
  marker: { thinning: 0.2, smoothing: 0.6, streamline: 0.5, alpha: 0.95, mult: 2.4 },
  highlighter: { thinning: 0, smoothing: 0.6, streamline: 0.6, alpha: 0.35, mult: 6 },
  calligraphy: { thinning: 0.9, smoothing: 0.7, streamline: 0.6, alpha: 1, mult: 2 },
};

export function strokeOutline(s: Stroke) {
  const o = TOOL_OPTS[s.tool];
  const hasPressure = s.points.some((p) => p[2] !== 0.5);
  return getStroke(s.points, {
    size: s.size * o.mult, thinning: o.thinning, smoothing: o.smoothing, streamline: o.streamline,
    simulatePressure: !hasPressure && s.tool !== 'highlighter',
  });
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const pts = strokeOutline(s);
  if (!pts.length) return;
  ctx.save();
  ctx.globalAlpha = TOOL_OPTS[s.tool].alpha;
  if (s.tool === 'highlighter') ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = s.color;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderPage(ctx: CanvasRenderingContext2D, page: Page, extra?: Stroke | null) {
  drawPaper(ctx, page.paper, page.pattern, pageH(page));
  page.layers.forEach((l) => l.visible && l.strokes.forEach((s) => drawStroke(ctx, s)));
  if (extra) drawStroke(ctx, extra);
}

const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;

/** True when any point of the stroke lies within radius of (x,y). */
export function strokeHit(s: Stroke, x: number, y: number, r: number) {
  const rr = (r + s.size / 2) ** 2;
  return s.points.some((p) => dist2(p[0], p[1], x, y) <= rr);
}

/** Removes whole strokes touched by the eraser. */
export function eraseStrokes(strokes: Stroke[], x: number, y: number, r: number) {
  return strokes.filter((s) => !strokeHit(s, x, y, r));
}

/** Removes only the touched part of strokes, splitting them into pieces. */
export function eraseArea(strokes: Stroke[], x: number, y: number, r: number): Stroke[] {
  const out: Stroke[] = [];
  const rr = r * r;
  for (const s of strokes) {
    let cur: Point[] = []; let changed = false; const pieces: Point[][] = [];
    for (const p of s.points) {
      if (dist2(p[0], p[1], x, y) <= rr) { changed = true; if (cur.length) pieces.push(cur); cur = []; }
      else cur.push(p);
    }
    if (cur.length) pieces.push(cur);
    if (!changed) { out.push(s); continue; }
    pieces.filter((pc) => pc.length > 1).forEach((pc, i) => out.push({ ...s, id: `${s.id}-${i}-${uid().slice(0, 4)}`, points: pc }));
  }
  return out;
}

export function pointInPolygon(x: number, y: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A stroke is lassoed when at least half of its points are inside the polygon. */
export function lassoSelect(strokes: Stroke[], poly: [number, number][]) {
  if (poly.length < 3) return [];
  return strokes.filter((s) => s.points.filter((p) => pointInPolygon(p[0], p[1], poly)).length >= s.points.length / 2).map((s) => s.id);
}

export function bounds(strokes: Stroke[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  strokes.forEach((s) => s.points.forEach(([x, y]) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }));
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

export function transformStrokes(strokes: Stroke[], ids: Set<string>, fn: (x: number, y: number) => [number, number]) {
  return strokes.map((s) => (ids.has(s.id) ? { ...s, points: s.points.map(([x, y, p]) => [...fn(x, y), p] as Point) } : s));
}
