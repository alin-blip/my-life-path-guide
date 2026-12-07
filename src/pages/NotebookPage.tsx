import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, PenLine, Pen, Pencil, Highlighter, Brush, Feather, Eraser, Lasso, Hand, Undo2, Redo2,
  Plus, Trash2, Copy, Layers, Eye, EyeOff, Maximize2, Minimize2, Download, FileText, ScanText,
  ChevronUp, ChevronDown, ZoomIn, ZoomOut, RotateCw, Scaling, BookOpen, LayoutGrid, Loader2,
} from 'lucide-react';
import jsPDF from 'jspdf';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { doorUserTasksService } from '@/services/doorUserTasksService';
import { getActiveWeekKey } from '@/utils/weekUtils';
import {
  PAGE_W, PEN_COLORS, MAX_LAYERS, newLayer, newPage, renderPage, uid, eraseStrokes, eraseArea,
  pageH, PAGE_MAX_H, nextHeightFor, PAPER_BG,
  lassoSelect, bounds, transformStrokes, type NotebookTool, type Page, type PaperColor, type PaperPattern,
  type PenTool, type Point, type Stroke,
} from '@/lib/notebook/model';

interface NotebookRow { id: string; title: string; pages: Page[]; updated_at: string }

const PEN_TOOLS: { id: PenTool; label: string; icon: React.ElementType }[] = [
  { id: 'fineliner', label: 'Fineliner', icon: PenLine },
  { id: 'ballpoint', label: 'Pix', icon: Pen },
  { id: 'pencil', label: 'Creion', icon: Pencil },
  { id: 'marker', label: 'Marker', icon: Brush },
  { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
  { id: 'calligraphy', label: 'Caligrafie', icon: Feather },
];
const OTHER_TOOLS: { id: NotebookTool; label: string; icon: React.ElementType }[] = [
  { id: 'eraser', label: 'Radieră (traseu)', icon: Eraser },
  { id: 'eraser-area', label: 'Radieră (zonă)', icon: Eraser },
  { id: 'lasso', label: 'Lasou', icon: Lasso },
  { id: 'pan', label: 'Derulează', icon: Hand },
];
const PATTERNS: { id: PaperPattern; label: string }[] = [
  { id: 'blank', label: 'Gol' }, { id: 'lined', label: 'Linii' }, { id: 'grid', label: 'Pătrățele' },
  { id: 'dots', label: 'Puncte' }, { id: 'cornell', label: 'Cornell notes' }, { id: 'planner-day', label: 'Planner zilnic' },
  { id: 'planner-week', label: 'Planner săptămânal' }, { id: 'storyboard', label: 'Storyboard' },
];
const PAPERS: { id: PaperColor; label: string }[] = [{ id: 'white', label: 'Alb' }, { id: 'gray', label: 'Gri hârtie' }, { id: 'dark', label: 'Întunecat' }];
const SIZES = [2, 4, 7, 11];

const clone = (p: Page[]) => JSON.parse(JSON.stringify(p)) as Page[];

function PageThumb({ page, active, index, onClick }: { page: Page; active: boolean; index: number; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const h = pageH(page);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAPER_BG[page.paper]; ctx.fillRect(0, 0, c.width, c.height);
    const k = Math.min(c.width / PAGE_W, c.height / h);
    ctx.translate((c.width - PAGE_W * k) / 2, (c.height - h * k) / 2);
    ctx.scale(k, k);
    renderPage(ctx, page);
  }, [page, h]);
  return (
    <button onClick={onClick} className={cn('relative shrink-0 rounded-md border-2 overflow-hidden', active ? 'border-primary' : 'border-border')}>
      <canvas ref={ref} width={90} height={120} className="block w-[72px] h-[96px]" />
      <span className="absolute bottom-0.5 right-1 text-[10px] text-muted-foreground">{index + 1}</span>
    </button>
  );
}

const NotebookPage: React.FC = () => {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const [notebooks, setNotebooks] = useState<NotebookRow[]>([]);
  const [nbId, setNbId] = useState<string | null>(null);
  const [title, setTitle] = useState('Caiet nou');
  const [pages, setPages] = useState<Page[]>([newPage()]);
  const [pi, setPi] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');

  const [tool, setTool] = useState<NotebookTool>('ballpoint');
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [size, setSize] = useState(4);
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState(false);
  const [panel, setPanel] = useState<'pages' | 'layers' | 'paper' | null>(null);
  const [penOnly, setPenOnly] = useState(false);
  /** Extra: pages keep extending downward while writing. Off = the fixed page as before. */
  const [infinite, setInfinite] = useState(() => typeof window !== 'undefined' && localStorage.getItem('vibe-canvas-infinite') === '1');

  const [undo, setUndo] = useState<Page[][]>([]);
  const [redo, setRedo] = useState<Page[][]>([]);

  const [selected, setSelected] = useState<string[]>([]);
  const [lasso, setLasso] = useState<[number, number][]>([]);

  const [ocrOpen, setOcrOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrText, setOcrText] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveStroke = useRef<Stroke | null>(null);
  const drag = useRef<{ mode: 'draw' | 'erase' | 'lasso' | 'move'; last?: [number, number]; snap?: Page[] } | null>(null);
  const raf = useRef<number>();

  const page = pages[pi] ?? pages[0];
  const layer = page.layers[page.activeLayer] ?? page.layers[0];
  const pageHeight = pageH(page);

  // ---------- infinite downward page ----------
  const growRef = useRef(0);
  useEffect(() => { growRef.current = pageH(page); }, [page]);
  useEffect(() => { try { localStorage.setItem('vibe-canvas-infinite', infinite ? '1' : '0'); } catch { /* storage unavailable */ } }, [infinite]);

  const growFor = (y: number) => {
    const target = nextHeightFor(growRef.current, y, infinite);
    if (target <= growRef.current) return;
    growRef.current = target;
    setPages((cur) => {
      const next = clone(cur); const pg = next[pi];
      if (pageH(pg) >= target) return cur;
      pg.h = target; return next;
    });
    setSaveState('dirty');
  };

  const onScroll = (e: React.UIEvent<HTMLElement>) => {
    if (!infinite || tool === 'pan') return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) growFor(pageH(page) - 100);
  };

  // ---------- load ----------
  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.from('canvas_notebooks').select('id,title,pages,updated_at').eq('user_id', user.id).order('updated_at', { ascending: false });
      const rows = (data ?? []) as unknown as NotebookRow[];
      setNotebooks(rows);
      if (rows[0]) { setNbId(rows[0].id); setTitle(rows[0].title); setPages(rows[0].pages?.length ? rows[0].pages : [newPage()]); }
      setLoading(false);
    })();
  }, [user]);

  // ---------- autosave ----------
  useEffect(() => {
    if (loading || !user || saveState !== 'dirty') return;
    const t: ReturnType<typeof setTimeout> = setTimeout(async () => {
      setSaveState('saving');
      const payload = { title, pages: pages as unknown as never, user_id: user.id };
      if (nbId) {
        const { error } = await supabase.from('canvas_notebooks').update({ title, pages: payload.pages }).eq('id', nbId);
        if (error) { setSaveState('dirty'); return; }
      } else {
        const { data, error } = await supabase.from('canvas_notebooks').insert(payload).select('id').single();
        if (error || !data) { setSaveState('dirty'); return; }
        setNbId(data.id);
      }
      setSaveState('saved');
    }, 1200);
    return () => clearTimeout(t);
  }, [pages, title, saveState, loading, user, nbId]);

  const commit = useCallback((next: Page[], prev?: Page[]) => {
    setUndo((u) => [...u.slice(-49), prev ?? clone(pages)]);
    setRedo([]);
    setPages(next);
    setSaveState('dirty');
  }, [pages]);

  const updatePage = (fn: (p: Page) => Page) => {
    const next = clone(pages); next[pi] = fn(next[pi]); commit(next);
  };
  const updateLayerStrokes = (src: Page[], fn: (s: Stroke[]) => Stroke[]) => {
    const next = clone(src); const pg = next[pi]; pg.layers[pg.activeLayer].strokes = fn(pg.layers[pg.activeLayer].strokes); return next;
  };

  // ---------- render ----------
  const draw = useCallback(() => {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    renderPage(ctx, page, liveStroke.current);
    if (selected.length) {
      const sel = layer.strokes.filter((s) => selected.includes(s.id));
      if (sel.length) {
        const b = bounds(sel); ctx.save(); ctx.setLineDash([12, 8]); ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2;
        ctx.strokeRect(b.minX - 16, b.minY - 16, b.maxX - b.minX + 32, b.maxY - b.minY + 32); ctx.restore();
      }
    }
    if (lasso.length > 1) {
      ctx.save(); ctx.setLineDash([10, 8]); ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2; ctx.beginPath();
      lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
    }
  }, [page, layer, selected, lasso]);
  useEffect(() => { draw(); }, [draw]);
  const schedule = () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(draw); };

  // ---------- pointer ----------
  const toPage = (e: React.PointerEvent): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    const pr = e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5;
    return [((e.clientX - r.left) / r.width) * PAGE_W, ((e.clientY - r.top) / r.height) * pageH(page), pr];
  };
  const ignore = (e: React.PointerEvent) => tool === 'pan' || (penOnly && e.pointerType === 'touch');

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'pen' && !penOnly) setPenOnly(true);
    if (ignore(e)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toPage(e);
    if (tool === 'lasso') {
      const sel = layer.strokes.filter((s) => selected.includes(s.id));
      if (sel.length) {
        const b = bounds(sel);
        if (p[0] > b.minX - 20 && p[0] < b.maxX + 20 && p[1] > b.minY - 20 && p[1] < b.maxY + 20) {
          drag.current = { mode: 'move', last: [p[0], p[1]], snap: clone(pages) }; return;
        }
      }
      setSelected([]); setLasso([[p[0], p[1]]]); drag.current = { mode: 'lasso' }; return;
    }
    if (tool === 'eraser' || tool === 'eraser-area') {
      drag.current = { mode: 'erase', snap: clone(pages) }; eraseAt(p); return;
    }
    if (p[1] > pageH(page) - 200) growFor(p[1]);
    liveStroke.current = { id: uid(), tool: tool as PenTool, color, size, points: [p] };
    drag.current = { mode: 'draw' }; schedule();
  };

  const eraseAt = (p: Point) => {
    const r = tool === 'eraser' ? 14 : 22;
    setPages((cur) => updateLayerStrokes(cur, (s) => (tool === 'eraser' ? eraseStrokes(s, p[0], p[1], r) : eraseArea(s, p[0], p[1], r))));
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || ignore(e)) return;
    const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    if (d.mode === 'draw' && liveStroke.current) {
      const r = canvasRef.current!.getBoundingClientRect();
      const hh = pageH(page);
      let maxY = 0;
      events.forEach((ev) => {
        const y = ((ev.clientY - r.top) / r.height) * hh;
        maxY = Math.max(maxY, y);
        liveStroke.current!.points.push([((ev.clientX - r.left) / r.width) * PAGE_W, y, ev.pointerType === 'pen' ? (ev.pressure || 0.5) : 0.5]);
      });
      if (maxY > hh - 200) growFor(maxY);
      schedule(); return;
    }
    const p = toPage(e);
    if (d.mode === 'erase') eraseAt(p);
    else if (d.mode === 'lasso') setLasso((l) => [...l, [p[0], p[1]]]);
    else if (d.mode === 'move' && d.last) {
      const dx = p[0] - d.last[0], dy = p[1] - d.last[1]; d.last = [p[0], p[1]];
      const ids = new Set(selected);
      setPages((cur) => updateLayerStrokes(cur, (s) => transformStrokes(s, ids, (x, y) => [x + dx, y + dy])));
    }
  };

  const onUp = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (d.mode === 'draw' && liveStroke.current) {
      const s = liveStroke.current; liveStroke.current = null;
      if (s.points.length === 1) s.points.push([s.points[0][0] + 0.5, s.points[0][1] + 0.5, s.points[0][2]]);
      commit(updateLayerStrokes(pages, (st) => [...st, s]));
    } else if ((d.mode === 'erase' || d.mode === 'move') && d.snap) {
      setUndo((u) => [...u.slice(-49), d.snap!]); setRedo([]); setSaveState('dirty');
    } else if (d.mode === 'lasso') {
      setSelected(lassoSelect(layer.strokes, lasso)); setLasso([]);
    }
  };

  // ---------- actions ----------
  const doUndo = () => { if (!undo.length) return; setRedo((r) => [...r, clone(pages)]); setPages(undo[undo.length - 1]); setUndo((u) => u.slice(0, -1)); setSelected([]); setSaveState('dirty'); };
  const doRedo = () => { if (!redo.length) return; setUndo((u) => [...u, clone(pages)]); setPages(redo[redo.length - 1]); setRedo((r) => r.slice(0, -1)); setSaveState('dirty'); };

  const selIds = useMemo(() => new Set(selected), [selected]);
  const selDelete = () => { commit(updateLayerStrokes(pages, (s) => s.filter((x) => !selIds.has(x.id)))); setSelected([]); };
  const selDuplicate = () => {
    const copies = layer.strokes.filter((s) => selIds.has(s.id)).map((s) => ({ ...s, id: uid(), points: s.points.map(([x, y, p]) => [x + 40, y + 40, p] as Point) }));
    commit(updateLayerStrokes(pages, (s) => [...s, ...copies])); setSelected(copies.map((c) => c.id));
  };
  const selColor = (c: string) => commit(updateLayerStrokes(pages, (s) => s.map((x) => (selIds.has(x.id) ? { ...x, color: c } : x))));
  const selTransform = (kind: 'rotate' | 'grow' | 'shrink') => {
    const b = bounds(layer.strokes.filter((s) => selIds.has(s.id)));
    const a = Math.PI / 12, k = kind === 'grow' ? 1.15 : 1 / 1.15;
    commit(updateLayerStrokes(pages, (s) => transformStrokes(s, selIds, (x, y) => {
      const dx = x - b.cx, dy = y - b.cy;
      return kind === 'rotate' ? [b.cx + dx * Math.cos(a) - dy * Math.sin(a), b.cy + dx * Math.sin(a) + dy * Math.cos(a)] : [b.cx + dx * k, b.cy + dy * k];
    })));
  };

  const addPage = () => { const next = clone(pages); next.splice(pi + 1, 0, newPage(page.pattern, page.paper)); commit(next); setPi(pi + 1); };
  const deletePage = () => { if (pages.length < 2) return; const next = clone(pages); next.splice(pi, 1); commit(next); setPi(Math.max(0, pi - 1)); };
  const movePage = (dir: -1 | 1) => { const j = pi + dir; if (j < 0 || j >= pages.length) return; const next = clone(pages); [next[pi], next[j]] = [next[j], next[pi]]; commit(next); setPi(j); };

  const addLayer = () => { if (page.layers.length >= MAX_LAYERS) return; updatePage((p) => ({ ...p, layers: [...p.layers, newLayer(p.layers.length + 1)], activeLayer: p.layers.length })); };
  const setActiveLayer = (i: number) => { const next = clone(pages); next[pi].activeLayer = i; setPages(next); setSelected([]); };
  const toggleLayer = (i: number) => updatePage((p) => ({ ...p, layers: p.layers.map((l, j) => (j === i ? { ...l, visible: !l.visible } : l)) }));
  const deleteLayer = (i: number) => { if (page.layers.length < 2) return; updatePage((p) => { const layers = p.layers.filter((_, j) => j !== i); return { ...p, layers, activeLayer: Math.min(p.activeLayer, layers.length - 1) }; }); };

  const newNotebook = () => { setNbId(null); setTitle('Caiet nou'); setPages([newPage()]); setPi(0); setUndo([]); setRedo([]); setSaveState('dirty'); };
  const openNotebook = (n: NotebookRow) => { setNbId(n.id); setTitle(n.title); setPages(n.pages?.length ? n.pages : [newPage()]); setPi(0); setUndo([]); setRedo([]); setSelected([]); };
  const deleteNotebook = async () => {
    if (!nbId || !confirm('Ștergi acest caiet?')) return;
    await supabase.from('canvas_notebooks').delete().eq('id', nbId);
    setNotebooks((n) => n.filter((x) => x.id !== nbId)); newNotebook(); setSaveState('saved');
  };
  useEffect(() => {
    if (saveState === 'saved' && nbId) setNotebooks((list) => {
      const row = { id: nbId, title, pages, updated_at: new Date().toISOString() };
      return [row, ...list.filter((x) => x.id !== nbId)];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState]);

  const pageImage = (pg: Page, scale = 1, type = 'image/png') => {
    const c = document.createElement('canvas'); c.width = PAGE_W * scale; c.height = pageH(pg) * scale;
    const ctx = c.getContext('2d')!; ctx.scale(scale, scale); renderPage(ctx, pg); return c.toDataURL(type, 0.85);
  };
  const download = (url: string, name: string) => { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); };
  const exportPng = () => download(pageImage(page), `${title}-p${pi + 1}.png`);
  const exportPdf = () => {
    const pdf = new jsPDF({ unit: 'px', format: [PAGE_W / 2, pageH(pages[0]) / 2] });
    pages.forEach((pg, i) => { const hh = pageH(pg) / 2; if (i) pdf.addPage([PAGE_W / 2, hh]); pdf.addImage(pageImage(pg, 0.75, 'image/jpeg'), 'JPEG', 0, 0, PAGE_W / 2, hh); });
    pdf.save(`${title}.pdf`);
  };

  const runOcr = async () => {
    setOcrOpen(true); setOcrBusy(true); setOcrText('');
    try {
      let img: string;
      const sel = layer.strokes.filter((s) => selIds.has(s.id));
      if (sel.length) {
        const b = bounds(sel); const pad = 30; const w = b.maxX - b.minX + pad * 2, h = b.maxY - b.minY + pad * 2;
        const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d')!;
        ctx.translate(-b.minX + pad, -b.minY + pad); renderPage(ctx, { ...page, layers: [{ ...layer, strokes: sel }] }); img = c.toDataURL('image/jpeg', 0.85);
      } else img = pageImage(page, 0.6, 'image/jpeg');
      const { data, error } = await supabase.functions.invoke('notebook-ocr', { body: { image: img } });
      if (error || data?.error) throw new Error(data?.error || error?.message);
      setOcrText(data.text || '');
      if (!data.text) toast({ title: 'Nu am găsit text scris pe pagină.' });
    } catch (e) {
      const m = String((e as Error).message);
      toast({ title: 'Conversia nu a reușit', description: m.includes('credits') ? 'Creditele AI s-au terminat.' : 'Încearcă din nou peste câteva secunde.', variant: 'destructive' });
    } finally { setOcrBusy(false); }
  };
  const ocrToNote = async () => {
    if (!user || !ocrText.trim()) return;
    const { error } = await supabase.from('notes').insert({ user_id: user.id, title: `${title} – p${pi + 1}`, content: ocrText, category: 'notebook' });
    toast(error ? { title: 'Nu am putut salva notița', variant: 'destructive' } : { title: 'Salvat în Notes' });
  };
  const ocrToHit = async () => {
    const lines = ocrText.split('\n').map((l) => l.replace(/^[\s\-•*\d.)\]]+/, '').trim()).filter(Boolean);
    try {
      for (const text of lines) await doorUserTasksService.addIdeaToWeek(getActiveWeekKey(), { id: uid(), text, category: 'hit', priority: 'none' });
      toast({ title: `${lines.length} task-uri adăugate în HIT List` });
    } catch { toast({ title: 'Nu am putut adăuga task-urile', variant: 'destructive' }); }
  };

  // keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea')) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length) selDelete();
      if (e.key === 'Escape') { setFocus(false); setSelected([]); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  if (params.get('project')) return <Navigate to={`/vibe-canvas/board?${params.toString()}`} replace />;

  const ToolBtn = ({ active, label, onClick, children }: { active?: boolean; label: string; onClick: () => void; children: React.ReactNode }) => (
    <button aria-label={label} title={label} onClick={onClick}
      className={cn('h-10 w-10 shrink-0 rounded-lg flex items-center justify-center transition-colors', active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-foreground')}>
      {children}
    </button>
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-muted/60 text-foreground" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      {/* Header */}
      {!focus && (
        <header className="flex items-center gap-2 px-2 sm:px-4 h-14 border-b border-border bg-background shrink-0">
          <Link to="/tools" aria-label="Înapoi la Tools" className="h-10 w-10 flex items-center justify-center rounded-lg hover:bg-muted"><ArrowLeft className="h-5 w-5" /></Link>
          <Input value={title} onChange={(e) => { setTitle(e.target.value); setSaveState('dirty'); }} className="max-w-[180px] sm:max-w-xs h-9 font-medium" aria-label="Titlu caiet" />
          <span className="hidden sm:inline text-xs text-muted-foreground min-w-[70px]">{saveState === 'saved' ? 'Salvat' : 'Se salvează…'}</span>
          <div className="ml-auto flex items-center gap-1">
            <ToolBtn label="Anulează" onClick={doUndo}><Undo2 className="h-5 w-5" /></ToolBtn>
            <ToolBtn label="Refă" onClick={doRedo}><Redo2 className="h-5 w-5" /></ToolBtn>
            <Button variant="outline" size="sm" onClick={runOcr} className="gap-1.5"><ScanText className="h-4 w-4" /><span className="hidden md:inline">Scris → text</span></Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="gap-1.5"><BookOpen className="h-4 w-4" /><span className="hidden md:inline">Caiete</span></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem onClick={newNotebook}><Plus className="h-4 w-4 mr-2" />Caiet nou</DropdownMenuItem>
                <DropdownMenuItem onClick={exportPng}><Download className="h-4 w-4 mr-2" />Export pagină PNG</DropdownMenuItem>
                <DropdownMenuItem onClick={exportPdf}><FileText className="h-4 w-4 mr-2" />Export caiet PDF</DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/vibe-canvas/board"><LayoutGrid className="h-4 w-4 mr-2" />Tablă liberă (forme, sticky notes)</Link></DropdownMenuItem>
                {nbId && <DropdownMenuItem onClick={deleteNotebook} className="text-destructive"><Trash2 className="h-4 w-4 mr-2" />Șterge caietul</DropdownMenuItem>}
                {notebooks.length > 0 && <DropdownMenuSeparator />}
                {notebooks.map((n) => (
                  <DropdownMenuItem key={n.id} onClick={() => openNotebook(n)} className={cn(n.id === nbId && 'font-semibold')}>
                    <BookOpen className="h-4 w-4 mr-2" />{n.title} <span className="ml-auto text-xs text-muted-foreground">{n.pages?.length ?? 1}p</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <ToolBtn label="Mod focus" onClick={() => setFocus(true)}><Maximize2 className="h-5 w-5" /></ToolBtn>
          </div>
        </header>
      )}

      <div className="flex-1 flex min-h-0 relative">
        {/* Tool rail: left on tablet/desktop, bottom on phone */}
        {!focus && (
          <aside className="z-10 bg-background border-border flex gap-1 p-1.5 overflow-auto
            fixed bottom-0 inset-x-0 border-t flex-row items-center
            md:static md:border-t-0 md:border-r md:flex-col md:w-14"
            style={{ paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))' }}>
            {PEN_TOOLS.map((t) => <ToolBtn key={t.id} label={t.label} active={tool === t.id} onClick={() => { setTool(t.id); setSelected([]); }}><t.icon className="h-5 w-5" /></ToolBtn>)}
            <div className="w-px h-8 md:w-8 md:h-px bg-border shrink-0" />
            {OTHER_TOOLS.map((t) => (
              <ToolBtn key={t.id} label={t.label} active={tool === t.id} onClick={() => setTool(t.id)}>
                <t.icon className={cn('h-5 w-5', t.id === 'eraser-area' && 'opacity-60 scale-75')} />
              </ToolBtn>
            ))}
            <div className="w-px h-8 md:w-8 md:h-px bg-border shrink-0" />
            <ToolBtn label="Pagini" active={panel === 'pages'} onClick={() => setPanel(panel === 'pages' ? null : 'pages')}><FileText className="h-5 w-5" /></ToolBtn>
            <ToolBtn label="Straturi" active={panel === 'layers'} onClick={() => setPanel(panel === 'layers' ? null : 'layers')}><Layers className="h-5 w-5" /></ToolBtn>
            <ToolBtn label="Hârtie" active={panel === 'paper'} onClick={() => setPanel(panel === 'paper' ? null : 'paper')}><LayoutGrid className="h-5 w-5" /></ToolBtn>
          </aside>
        )}

        {/* Page area */}
        <main className="flex-1 overflow-auto pb-24 md:pb-6" style={{ touchAction: 'pan-x pan-y pinch-zoom' }} onScroll={onScroll}>
          {!focus && (
            <div className="sticky top-0 z-[5] flex flex-wrap items-center justify-center gap-2 py-2 px-2 bg-muted/80 backdrop-blur">
              {PEN_COLORS.map((c) => (
                <button key={c} aria-label={`Culoare ${c}`} onClick={() => (selected.length ? selColor(c) : setColor(c))}
                  className={cn('h-7 w-7 rounded-full border-2', color === c ? 'border-primary scale-110' : 'border-border')} style={{ background: c }} />
              ))}
              <div className="w-px h-6 bg-border" />
              {SIZES.map((s) => (
                <button key={s} aria-label={`Grosime ${s}`} onClick={() => setSize(s)} className={cn('h-8 w-8 rounded-md flex items-center justify-center', size === s ? 'bg-background shadow' : '')}>
                  <span className="rounded-full bg-foreground" style={{ width: s + 2, height: s + 2 }} />
                </button>
              ))}
              <div className="w-px h-6 bg-border" />
              <ToolBtn label="Micșorează" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}><ZoomOut className="h-4 w-4" /></ToolBtn>
              <span className="text-xs w-10 text-center">{Math.round(zoom * 100)}%</span>
              <ToolBtn label="Mărește" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}><ZoomIn className="h-4 w-4" /></ToolBtn>
              <label className="flex items-center gap-1.5 text-xs ml-1 cursor-pointer select-none" title="Bifat: degetul derulează pagina, stylus-ul scrie. Debifat: scrii și cu degetul.">
                <input type="checkbox" checked={penOnly} onChange={(e) => setPenOnly(e.target.checked)} /> Doar stylus
              </label>
              <label className="flex items-center gap-1.5 text-xs ml-1 cursor-pointer select-none" title="Bifat: pagina se prelungește singură când scrii spre jos. Debifat: pagina rămâne fixă, ca înainte.">
                <input type="checkbox" checked={infinite} onChange={(e) => setInfinite(e.target.checked)} /> Pagină infinită
              </label>
            </div>
          )}

          {selected.length > 0 && (
            <div className="sticky top-12 z-[6] mx-auto w-fit flex items-center gap-1 rounded-xl bg-background border border-border shadow-lg p-1 my-2">
              <span className="text-xs px-2">{selected.length} selectate</span>
              <ToolBtn label="Rotește" onClick={() => selTransform('rotate')}><RotateCw className="h-4 w-4" /></ToolBtn>
              <ToolBtn label="Mărește selecția" onClick={() => selTransform('grow')}><Scaling className="h-4 w-4" /></ToolBtn>
              <ToolBtn label="Micșorează selecția" onClick={() => selTransform('shrink')}><Scaling className="h-3 w-3" /></ToolBtn>
              <ToolBtn label="Duplică" onClick={selDuplicate}><Copy className="h-4 w-4" /></ToolBtn>
              <ToolBtn label="Convertește în text" onClick={runOcr}><ScanText className="h-4 w-4" /></ToolBtn>
              <ToolBtn label="Șterge selecția" onClick={selDelete}><Trash2 className="h-4 w-4" /></ToolBtn>
            </div>
          )}

          <div className="mx-auto my-3 px-2" style={{ width: `min(${zoom * 100}%, ${zoom * 900}px)`, minWidth: zoom > 1 ? `${zoom * 100}%` : undefined }}>
            {loading ? (
              <div className="aspect-[3/4] flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : (
              <canvas ref={canvasRef} width={PAGE_W} height={pageHeight} aria-label="Pagină caiet"
                className="block w-full h-auto rounded-sm shadow-xl bg-background"
                style={{ touchAction: tool === 'pan' || penOnly ? 'pan-x pan-y pinch-zoom' : 'none', cursor: tool === 'pan' ? 'grab' : 'crosshair' }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
            )}
            <p className="text-center text-xs text-muted-foreground mt-2">
              Pagina {pi + 1} din {pages.length}
              {infinite && (
                <>
                  <span className="hidden sm:inline"> · </span>
                  <span className="block sm:inline">{pageHeight >= PAGE_MAX_H ? 'pagina a ajuns la limită — adaugă o pagină nouă' : 'scrie spre jos și pagina se prelungește singură'}</span>
                </>
              )}
            </p>
          </div>
        </main>

        {/* Side panel */}
        {panel && !focus && (
          <aside className="absolute right-0 top-0 bottom-16 md:bottom-0 z-20 w-64 bg-background border-l border-border p-3 overflow-auto shadow-xl">
            {panel === 'pages' && (
              <div className="space-y-3">
                <div className="flex gap-1">
                  <Button size="sm" onClick={addPage} className="gap-1"><Plus className="h-4 w-4" />Pagină</Button>
                  <Button size="icon" variant="outline" aria-label="Mută sus" onClick={() => movePage(-1)}><ChevronUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="outline" aria-label="Mută jos" onClick={() => movePage(1)}><ChevronDown className="h-4 w-4" /></Button>
                  <Button size="icon" variant="outline" aria-label="Șterge pagina" onClick={deletePage} disabled={pages.length < 2}><Trash2 className="h-4 w-4" /></Button>
                </div>
                {infinite && (
                  <Button size="sm" variant="outline" className="w-full gap-1" onClick={() => growFor(pageH(page) - 100)} disabled={pageH(page) >= PAGE_MAX_H}>
                    <ChevronDown className="h-4 w-4" />Extinde pagina
                  </Button>
                )}
                <div className="grid grid-cols-3 gap-2">
                  {pages.map((pg, i) => <PageThumb key={pg.id} page={pg} index={i} active={i === pi} onClick={() => { setPi(i); setSelected([]); }} />)}
                </div>
              </div>
            )}
            {panel === 'layers' && (
              <div className="space-y-2">
                <Button size="sm" onClick={addLayer} disabled={page.layers.length >= MAX_LAYERS} className="gap-1"><Plus className="h-4 w-4" />Strat ({page.layers.length}/{MAX_LAYERS})</Button>
                {[...page.layers].map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
                  <div key={l.id} className={cn('flex items-center gap-1 rounded-lg border p-1.5', i === page.activeLayer ? 'border-primary bg-primary/10' : 'border-border')}>
                    <button className="flex-1 text-left text-sm" onClick={() => setActiveLayer(i)}>{l.name} <span className="text-xs text-muted-foreground">({l.strokes.length})</span></button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Arată/ascunde" onClick={() => toggleLayer(i)}>{l.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Șterge stratul" onClick={() => deleteLayer(i)} disabled={page.layers.length < 2}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
              </div>
            )}
            {panel === 'paper' && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold mb-1.5 text-muted-foreground">Culoare hârtie</p>
                  <div className="flex flex-wrap gap-1">{PAPERS.map((p) => <Button key={p.id} size="sm" variant={page.paper === p.id ? 'default' : 'outline'} onClick={() => updatePage((pg) => ({ ...pg, paper: p.id }))}>{p.label}</Button>)}</div>
                </div>
                <div>
                  <p className="text-xs font-semibold mb-1.5 text-muted-foreground">Model</p>
                  <div className="grid grid-cols-2 gap-1">{PATTERNS.map((p) => <Button key={p.id} size="sm" variant={page.pattern === p.id ? 'default' : 'outline'} onClick={() => updatePage((pg) => ({ ...pg, pattern: p.id }))}>{p.label}</Button>)}</div>
                </div>
              </div>
            )}
          </aside>
        )}

        {focus && (
          <button aria-label="Ieși din modul focus" onClick={() => setFocus(false)}
            className="fixed z-50 right-3 h-11 w-11 rounded-full bg-background/90 border border-border shadow flex items-center justify-center"
            style={{ top: 'calc(env(safe-area-inset-top) + 0.75rem)' }}>
            <Minimize2 className="h-5 w-5" />
          </button>
        )}
      </div>

      <Dialog open={ocrOpen} onOpenChange={setOcrOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Scris de mână → text</DialogTitle></DialogHeader>
          {ocrBusy ? (
            <div className="flex items-center gap-2 py-8 justify-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Citesc scrisul…</div>
          ) : (
            <>
              <Textarea value={ocrText} onChange={(e) => setOcrText(e.target.value)} rows={10} placeholder="Textul convertit apare aici" />
              <div className="flex flex-wrap gap-2 justify-end">
                <Button variant="outline" onClick={() => { navigator.clipboard.writeText(ocrText); toast({ title: 'Copiat' }); }} disabled={!ocrText}>Copiază</Button>
                <Button variant="outline" onClick={ocrToNote} disabled={!ocrText}>Salvează în Notes</Button>
                <Button onClick={ocrToHit} disabled={!ocrText}>Adaugă în HIT List</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default NotebookPage;
