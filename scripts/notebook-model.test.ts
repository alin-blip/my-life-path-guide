import { describe, it, expect } from 'bun:test';
import {
  eraseStrokes, eraseArea, lassoSelect, drawPaper, pageH, growTargetFor, newPage,
  PAGE_H, PAGE_MAX_H, PAGE_GROW_STEP, type PaperPattern, type Stroke,
} from '../src/lib/notebook/model';

const line = (id: string, y: number): Stroke => ({ id, tool: 'ballpoint', color: '#000', size: 4, points: Array.from({ length: 11 }, (_, i) => [i * 10, y, 0.5]) });

describe('notebook eraser & lasso', () => {
  it('stroke eraser removes the whole touched stroke only', () => {
    const out = eraseStrokes([line('a', 0), line('b', 200)], 50, 0, 5);
    expect(out.map((s) => s.id)).toEqual(['b']);
  });
  it('area eraser splits a stroke into two pieces', () => {
    const out = eraseArea([line('a', 0)], 50, 0, 5);
    expect(out.length).toBe(2);
    expect(out.every((s) => s.points.every((p) => Math.abs(p[0] - 50) > 5))).toBe(true);
  });
  it('lasso selects strokes inside the loop', () => {
    const ids = lassoSelect([line('a', 0), line('b', 200)], [[-10, -10], [120, -10], [120, 10], [-10, 10]]);
    expect(ids).toEqual(['a']);
  });
});

/** Counts paper lines drawn below the original page bottom, using a stub 2D context. */
function linesBelow(height: number, pattern: PaperPattern) {
  let below = 0;
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    fillRect() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {}, strokeRect() {},
    arc() {}, fillText() {}, setLineDash() {}, translate() {}, scale() {}, save() {}, restore() {},
    moveTo(_x: number, y: number) { if (y > PAGE_H) below++; },
    lineTo() {}, quadraticCurveTo() {},
  } as unknown as CanvasRenderingContext2D;
  drawPaper(ctx, 'white', pattern, height);
  return below;
}

describe('infinite downward page', () => {
  it('a fresh page keeps the standard height, and an old saved page without height too', () => {
    expect(pageH(newPage())).toBe(PAGE_H);
    expect(pageH({ ...newPage(), h: undefined })).toBe(PAGE_H);
  });
  it('writing near the bottom asks for a taller page, in whole steps', () => {
    const target = growTargetFor(PAGE_H - 10);
    expect(target).toBeGreaterThan(PAGE_H);
    expect(target % PAGE_GROW_STEP).toBe(0);
  });
  it('a page never grows past the cap', () => {
    expect(growTargetFor(999999)).toBe(PAGE_MAX_H);
    expect(pageH({ ...newPage(), h: 999999 })).toBe(PAGE_MAX_H);
  });
  it('the paper keeps ruling lines below the old bottom once the page is taller', () => {
    expect(linesBelow(PAGE_H, 'lined')).toBe(0);
    expect(linesBelow(PAGE_H + PAGE_GROW_STEP, 'lined')).toBeGreaterThan(0);
    expect(linesBelow(PAGE_H + PAGE_GROW_STEP, 'grid')).toBeGreaterThan(0);
  });
});
