import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  cells,
  drop,
  Game,
  H,
  Move,
  newGame,
  parseLanding,
  PieceType,
  press,
  release,
  tick,
  TYPES,
  Verdict,
  W,
} from './engine';
import {
  Binding,
  BINDINGS,
  CHECKS,
  Keys,
  parseKeys,
  parseSettings,
  Settings,
  SLIDERS,
} from './settings';

const COLORS: Record<PieceType, string> = {
  I: '#4fd1c5',
  J: '#5b8def',
  L: '#ff9f43',
  O: '#f6c945',
  S: '#72d572',
  T: '#c77dff',
  Z: '#ff5d73',
};
const GLYPHS: Record<Move, string> = {
  L: '←',
  R: '→',
  DL: '⇤',
  DR: '⇥',
  CW: '↻',
  CCW: '↺',
  F: '180',
};
const VERDICTS: Record<Verdict, string> = {
  clean: 'Clean',
  fault: 'Fault',
  missed: 'Missed',
  unjudged: 'Not judged',
};
const KEY_NAMES: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'Space',
};
const MINI = 0.7;

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

@Component({
  imports: [NgTemplateOutlet],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown)': 'keyDown($event)',
    '(window:keyup)': 'keyUp($event)',
    '(window:blur)': 'releaseAll()',
    '(window:resize)': 'size()',
  },
})
export class App {
  protected readonly handling = SLIDERS.filter((s) => s.group === 'handling');
  protected readonly practice = SLIDERS.filter((s) => s.group === 'practice');
  protected readonly checks = CHECKS;
  protected readonly bindings = BINDINGS;
  protected readonly types = TYPES;
  protected readonly colors = COLORS;
  protected readonly glyphs = GLYPHS;
  protected readonly verdicts = VERDICTS;

  protected readonly settings = signal<Settings>(parseSettings(read('ft.cfg')));
  protected readonly keys = signal<Keys>(parseKeys(read('ft.keys')));
  protected readonly binding = signal<Binding | null>(null);

  private readonly frame = signal(0);
  private game: Game = newGame(this.settings(), performance.now());
  private cell = 28;

  private readonly board = viewChild.required<ElementRef<HTMLCanvasElement>>('board');
  private readonly queue = viewChild.required<ElementRef<HTMLCanvasElement>>('queue');
  private readonly hold = viewChild.required<ElementRef<HTMLCanvasElement>>('hold');

  private readonly session = computed(() => {
    const s = this.settings();
    return [s.target, s.use180, s.stack, s.types.join('')].join('|');
  });

  protected readonly handlingSummary = computed(() =>
    this.handling.map((s) => `${s.label} ${s.format(this.settings()[s.key])}`).join(' · '),
  );
  protected readonly keysSummary = computed(() =>
    BINDINGS.map((b) => this.keyName(this.keys()[b.action])).join(' '),
  );

  protected readonly view = computed(() => {
    this.frame();
    const g = this.game;
    const s = g.stats;
    const secs = s.start === null ? 0 : (performance.now() - s.start) / 1000;
    const per = (n: number): string => (n / s.judged).toFixed(2);
    return {
      presses: g.presses,
      last: g.last,
      hint: this.settings().hint && g.target ? (g.routes.get(g.target) ?? []) : null,
      stats: [
        ['Pieces', `${s.pieces}`],
        ['Accuracy', s.judged ? `${Math.round((100 * (s.judged - s.faults)) / s.judged)}%` : '–'],
        ['Faults', `${s.faults}`],
        ['Streak', `${s.streak} (best ${s.best})`],
        ['Keys / piece', s.judged ? `${per(s.keys)} of ${per(s.optimal)}` : '–'],
        ['PPS', secs > 0 ? (s.pieces / secs).toFixed(2) : '–'],
        ...(this.settings().stack ? [['Lines', `${s.lines}`]] : []),
      ],
    };
  });

  constructor() {
    effect(() => write('ft.cfg', this.settings()));
    effect(() => write('ft.keys', this.keys()));
    effect(() => {
      this.session();
      untracked(() => this.restart());
    });

    let raf = 0;
    const loop = (): void => {
      this.game.rules = this.settings();
      tick(this.game, performance.now());
      this.draw();
      this.frame.update((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    afterNextRender(() => {
      this.size();
      this.board().nativeElement.focus();
      raf = requestAnimationFrame(loop);
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(raf));
  }

  protected valueOf(key: (typeof SLIDERS)[number]['key']): number {
    return this.settings()[key];
  }

  protected setNumber(key: (typeof SLIDERS)[number]['key'], value: string): void {
    this.settings.update((s) => ({ ...s, [key]: Number(value) }));
  }

  protected setFlag(key: (typeof CHECKS)[number]['key'], value: boolean): void {
    this.settings.update((s) => ({ ...s, [key]: value }));
  }

  protected togglePiece(t: PieceType, on: boolean): void {
    const types = TYPES.filter((x) => (x === t ? on : this.settings().types.includes(x)));
    if (types.length) this.settings.update((s) => ({ ...s, types }));
  }

  protected keyName(code: string): string {
    return KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, '');
  }

  protected focusBoard(): void {
    this.board().nativeElement.focus();
  }

  protected keyDown(e: KeyboardEvent): void {
    const target = this.binding();
    if (target) {
      e.preventDefault();
      if (e.code !== 'Escape') this.rebind(target, e.code);
      this.binding.set(null);
      this.focusBoard();
      return;
    }
    const action = this.actionOf(e.code);
    if (!action) return;
    e.preventDefault();
    if (document.activeElement !== this.board().nativeElement) this.focusBoard();
    if (e.repeat) return;
    if (action === 'RESET') this.restart();
    else press(this.game, action, performance.now());
  }

  protected keyUp(e: KeyboardEvent): void {
    const action = this.actionOf(e.code);
    if (action && action !== 'RESET') release(this.game, action, performance.now());
  }

  protected releaseAll(): void {
    for (const a of ['L', 'R', 'SD'] as const) release(this.game, a, performance.now());
  }

  protected size(): void {
    const dpr = devicePixelRatio || 1;
    this.cell = Math.max(
      16,
      Math.min(32, Math.floor((innerHeight - 150) / H), Math.floor((innerWidth - 64) / W)),
    );
    const mini = this.cell * MINI;
    const canvases: [HTMLCanvasElement, number, number][] = [
      [this.board().nativeElement, W * this.cell, H * this.cell],
      [this.queue().nativeElement, 4.5 * mini, 15 * mini],
      [this.hold().nativeElement, 4.5 * mini, 3 * mini],
    ];
    for (const [c, w, h] of canvases) {
      c.width = w * dpr;
      c.height = h * dpr;
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      c.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private restart(): void {
    this.game = newGame(this.settings(), performance.now());
  }

  private rebind(action: Binding, code: string): void {
    this.keys.update((keys) => {
      const next = { ...keys };
      for (const b of BINDINGS) if (next[b.action] === code) next[b.action] = keys[action];
      next[action] = code;
      return next;
    });
  }

  private actionOf(code: string): Binding | undefined {
    const keys = this.keys();
    return BINDINGS.find((b) => keys[b.action] === code)?.action;
  }

  private draw(): void {
    const g = this.game;
    const s = this.settings();
    const size = this.cell;
    const bx = this.board().nativeElement.getContext('2d');
    const qx = this.queue().nativeElement.getContext('2d');
    const hx = this.hold().nativeElement.getContext('2d');
    if (!bx || !qx || !hx) return;

    bx.clearRect(0, 0, W * size, H * size);
    bx.fillStyle = '#1a1420';
    bx.fillRect(0, 0, W * size, 2 * size);
    bx.strokeStyle = '#211a28';
    bx.lineWidth = 1;
    bx.beginPath();
    for (let i = 1; i < W; i++) bx.rect(i * size + 0.5, 0, 0, H * size);
    for (let j = 1; j < H; j++) bx.rect(0, j * size + 0.5, W * size, 0);
    bx.stroke();
    g.board.forEach((row, y) =>
      row.forEach((t, x) => t && block(bx, x * size, y * size, size, COLORS[t])),
    );
    const color = COLORS[g.piece.t];
    if (g.target) {
      for (const [x, y] of parseLanding(g.target)) {
        bx.fillStyle = `${color}33`;
        bx.fillRect(x * size, y * size, size, size);
        outline(bx, x * size, y * size, size, '#f1ecf5', [4, 3]);
      }
    }
    if (s.ghost) {
      for (const [x, y] of cells(drop(g.piece, g.board))) {
        outline(bx, x * size, y * size, size, `${color}99`, []);
      }
    }
    for (const [x, y] of cells(g.piece)) block(bx, x * size, y * size, size, color);

    const mini = size * MINI;
    qx.clearRect(0, 0, 4.5 * mini, 15 * mini);
    g.queue.slice(0, s.previews).forEach((t, i) => preview(qx, t, i, mini, COLORS[t]));
    hx.clearRect(0, 0, 4.5 * mini, 3 * mini);
    if (g.hold) preview(hx, g.hold, 0, mini, g.holdUsed ? '#5a5163' : COLORS[g.hold]);
  }
}

function block(
  x: CanvasRenderingContext2D,
  px: number,
  py: number,
  s: number,
  color: string,
): void {
  x.fillStyle = color;
  x.beginPath();
  x.roundRect(px + 1, py + 1, s - 2, s - 2, s * 0.18);
  x.fill();
  x.fillStyle = 'rgba(255,255,255,.22)';
  x.fillRect(px + 3, py + 2, s - 6, Math.max(2, s * 0.14));
}

function outline(
  x: CanvasRenderingContext2D,
  px: number,
  py: number,
  s: number,
  color: string,
  dash: number[],
): void {
  x.strokeStyle = color;
  x.lineWidth = 2;
  x.setLineDash(dash);
  x.strokeRect(px + 2, py + 2, s - 4, s - 4);
  x.setLineDash([]);
}

function preview(
  x: CanvasRenderingContext2D,
  t: PieceType,
  slot: number,
  s: number,
  color: string,
): void {
  const dx = t === 'O' ? 1.25 : t === 'I' ? 0.25 : 0.75;
  const dy = slot * 3 + (t === 'I' ? -0.5 : 0.5);
  for (const [cx, cy] of cells({ t, r: 0, x: 0, y: 0 })) {
    block(x, (cx + dx) * s, (cy + dy) * s, s, color);
  }
}
