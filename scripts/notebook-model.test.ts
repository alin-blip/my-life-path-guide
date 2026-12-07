import { describe, it, expect } from 'bun:test';
import { eraseStrokes, eraseArea, lassoSelect, type Stroke } from '../src/lib/notebook/model';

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
