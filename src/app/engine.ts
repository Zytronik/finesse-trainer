export const W = 10;
export const H = 22;

export const TYPES = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'] as const;
export type PieceType = (typeof TYPES)[number];
type Rotation = 0 | 1 | 2 | 3;
type Xy = readonly [number, number];

export interface Piece {
  readonly t: PieceType;
  readonly r: Rotation;
  readonly x: number;
  readonly y: number;
}

export type Board = (PieceType | null)[][];
export type Landing = string & { readonly __brand: 'Landing' };
export type Move = 'L' | 'R' | 'DL' | 'DR' | 'CW' | 'CCW' | 'F';
export type Action = 'L' | 'R' | 'SD' | 'HD' | 'CW' | 'CCW' | 'F' | 'HOLD';
export type Verdict = 'clean' | 'fault' | 'missed' | 'unjudged';
export type Routes = ReadonlyMap<Landing, readonly Move[]>;

export interface Rules {
  das: number;
  arr: number;
  sd: number;
  dcd: number;
  gravity: number;
  lock: number;
  use180: boolean;
  target: boolean;
  retry: boolean;
  stack: boolean;
  hold: boolean;
  types: readonly PieceType[];
}

export interface Placement {
  readonly t: PieceType;
  readonly verdict: Verdict;
  readonly presses: number;
  readonly path: readonly Move[];
}

export interface Stats {
  pieces: number;
  judged: number;
  faults: number;
  streak: number;
  best: number;
  keys: number;
  optimal: number;
  lines: number;
  start: number | null;
}

type Shift = 'L' | 'R';

export interface Game {
  rules: Rules;
  readonly next: () => PieceType;
  readonly queue: PieceType[];
  readonly held: { L: boolean; R: boolean; SD: boolean };
  readonly stats: Stats;
  board: Board;
  piece: Piece;
  routes: Routes;
  target: Landing | null;
  hold: PieceType | null;
  holdUsed: boolean;
  presses: number;
  dir: Shift | null;
  shiftAt: number;
  sdAt: number;
  gravAt: number;
  lockAt: number | null;
  resets: number;
  retry: { t: PieceType; target: Landing | null } | null;
  last: Placement | null;
}

const SHAPES: Record<PieceType, readonly [number, readonly Xy[]]> = {
  I: [
    4,
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
  ],
  J: [
    3,
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  ],
  L: [
    3,
    [
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  ],
  O: [
    2,
    [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
  ],
  S: [
    3,
    [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
    ],
  ],
  T: [
    3,
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  ],
  Z: [
    3,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  ],
};

function rotations([n, base]: readonly [number, readonly Xy[]]): (readonly Xy[])[] {
  const states = [base];
  for (let r = 1; r < 4; r++) states.push(states[r - 1].map(([x, y]): Xy => [n - 1 - y, x]));
  return states;
}

const STATES: Record<PieceType, readonly (readonly Xy[])[]> = {
  I: rotations(SHAPES.I),
  J: rotations(SHAPES.J),
  L: rotations(SHAPES.L),
  O: rotations(SHAPES.O),
  S: rotations(SHAPES.S),
  T: rotations(SHAPES.T),
  Z: rotations(SHAPES.Z),
};

const pair = (s: string): Xy => {
  const [x, y] = s.split(',').map(Number);
  return [x, y];
};
const K = (s: string): Xy[] => s.split(' ').map(pair);
const ONE_EIGHTY = {
  '02': K('0,0 0,1 1,1 -1,1 1,0 -1,0'),
  '13': K('0,0 1,0 1,2 1,1 0,2 0,1'),
  '20': K('0,0 0,-1 -1,-1 1,-1 -1,0 1,0'),
  '31': K('0,0 -1,0 -1,2 -1,1 0,2 0,1'),
};
const KICKS: Record<'I' | 'JLSTZ', Record<string, Xy[]>> = {
  JLSTZ: {
    ...ONE_EIGHTY,
    '01': K('0,0 -1,0 -1,1 0,-2 -1,-2'),
    '10': K('0,0 1,0 1,-1 0,2 1,2'),
    '12': K('0,0 1,0 1,-1 0,2 1,2'),
    '21': K('0,0 -1,0 -1,1 0,-2 -1,-2'),
    '23': K('0,0 1,0 1,1 0,-2 1,-2'),
    '32': K('0,0 -1,0 -1,-1 0,2 -1,2'),
    '30': K('0,0 -1,0 -1,-1 0,2 -1,2'),
    '03': K('0,0 1,0 1,1 0,-2 1,-2'),
  },
  I: {
    ...ONE_EIGHTY,
    '01': K('0,0 -2,0 1,0 -2,-1 1,2'),
    '10': K('0,0 2,0 -1,0 2,1 -1,-2'),
    '12': K('0,0 -1,0 2,0 -1,2 2,-1'),
    '21': K('0,0 1,0 -2,0 1,-2 -2,1'),
    '23': K('0,0 2,0 -1,0 2,1 -1,-2'),
    '32': K('0,0 -2,0 1,0 -2,-1 1,2'),
    '30': K('0,0 1,0 -2,0 1,-2 -2,1'),
    '03': K('0,0 -1,0 2,0 -1,2 2,-1'),
  },
};

export const emptyBoard = (): Board =>
  Array.from({ length: H }, () => Array<PieceType | null>(W).fill(null));
const EMPTY = emptyBoard();

export const cells = (p: Piece): Xy[] => STATES[p.t][p.r].map(([x, y]): Xy => [p.x + x, p.y + y]);
const fits = (p: Piece, b: Board): boolean =>
  cells(p).every(([x, y]) => x >= 0 && x < W && y >= 0 && y < H && !b[y][x]);
export const spawn = (t: PieceType): Piece => ({ t, r: 0, x: t === 'O' ? 4 : 3, y: 0 });

function move(p: Piece, dx: number, dy: number, b: Board): Piece | null {
  const q = { ...p, x: p.x + dx, y: p.y + dy };
  return fits(q, b) ? q : null;
}

function rotate(p: Piece, turn: 1 | 2 | 3, b: Board): Piece | null {
  const to = ((p.r + turn) % 4) as Rotation;
  const kicks = p.t === 'O' ? [[0, 0] as const] : KICKS[p.t === 'I' ? 'I' : 'JLSTZ'][`${p.r}${to}`];
  for (const [dx, dy] of kicks) {
    const q = { ...p, r: to, x: p.x + dx, y: p.y - dy };
    if (fits(q, b)) return q;
  }
  return null;
}

function slide(p: Piece, dx: number, b: Board): Piece {
  let q = p;
  for (let n; (n = move(q, dx, 0, b));) q = n;
  return q;
}

export function drop(p: Piece, b: Board = EMPTY): Piece {
  let q = p;
  for (let n; (n = move(q, 0, 1, b));) q = n;
  return q;
}

export const landing = (p: Piece, b: Board = EMPTY): Landing =>
  cells(drop(p, b))
    .map((c) => c.join(','))
    .sort()
    .join(' ') as Landing;
export const parseLanding = (k: Landing): Xy[] => k.split(' ').map(pair);

const MOVES: Record<Move, (p: Piece, b: Board) => Piece | null> = {
  L: (p, b) => move(p, -1, 0, b),
  R: (p, b) => move(p, 1, 0, b),
  DL: (p, b) => slide(p, -1, b),
  DR: (p, b) => slide(p, 1, b),
  CW: (p, b) => rotate(p, 1, b),
  CCW: (p, b) => rotate(p, 3, b),
  F: (p, b) => rotate(p, 2, b),
};

const routeCache = new Map<string, Routes>();
export function routes(t: PieceType, use180: boolean, b: Board = EMPTY): Routes {
  const id = t + use180;
  const cached = b === EMPTY ? routeCache.get(id) : undefined;
  if (cached) return cached;
  const moves = (Object.keys(MOVES) as Move[]).filter((m) => use180 || m !== 'F');
  const sid = (p: Piece): string => `${p.r},${p.x},${p.y}`;
  const start = spawn(t);
  const seen = new Set([sid(start)]);
  const out = new Map<Landing, Move[]>();
  const queue: [Piece, Move[]][] = [[start, []]];
  for (let i = 0; i < queue.length; i++) {
    const [p, path] = queue[i];
    const k = landing(p, b);
    if (!out.has(k)) out.set(k, path);
    for (const m of moves) {
      const n = MOVES[m](p, b);
      if (!n || seen.has(sid(n))) continue;
      seen.add(sid(n));
      queue.push([n, [...path, m]]);
    }
  }
  if (b === EMPTY) routeCache.set(id, out);
  return out;
}

function makesHole(k: Landing, b: Board): boolean {
  const own = new Set(k.split(' '));
  return parseLanding(k).some(([x, y]) => y + 1 < H && !own.has(`${x},${y + 1}`) && !b[y + 1][x]);
}

function pickTarget(r: Routes, b: Board): Landing {
  const all = [...r.keys()];
  const clean = all.filter((k) => !makesHole(k, b));
  const pool = clean.length ? clean : all;
  return pool[Math.floor(Math.random() * pool.length)];
}

function lockPiece(b: Board, cs: Xy[], t: PieceType): [Board, number] {
  const next = b.map((row) => [...row]);
  for (const [x, y] of cs) next[y][x] = t;
  const kept = next.filter((row) => row.some((c) => !c));
  const lines = H - kept.length;
  return [[...emptyBoard().slice(0, lines), ...kept], lines];
}

function makeBag(types: readonly PieceType[]): () => PieceType {
  let bag: PieceType[] = [];
  return () => {
    if (!bag.length) {
      bag = [...types];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop()!;
  };
}

const MAX_LOCK_RESETS = 15;
const QUEUE_LENGTH = 6;

export function newGame(rules: Rules, now: number): Game {
  const next = makeBag(rules.types);
  const queue = Array.from({ length: QUEUE_LENGTH + 1 }, next);
  const first = queue.shift()!;
  const g: Game = {
    rules,
    next,
    queue,
    held: { L: false, R: false, SD: false },
    stats: {
      pieces: 0,
      judged: 0,
      faults: 0,
      streak: 0,
      best: 0,
      keys: 0,
      optimal: 0,
      lines: 0,
      start: null,
    },
    board: rules.stack ? emptyBoard() : EMPTY,
    piece: spawn(first),
    routes: new Map(),
    target: null,
    hold: null,
    holdUsed: false,
    presses: 0,
    dir: null,
    shiftAt: 0,
    sdAt: 0,
    gravAt: 0,
    lockAt: null,
    resets: 0,
    retry: null,
    last: null,
  };
  spawnNext(g, now, first);
  return g;
}

function spawnNext(g: Game, now: number, swapIn: PieceType | null = null): void {
  let t = swapIn;
  let target: Landing | null = null;
  if (!t && g.retry) {
    ({ t, target } = g.retry);
    g.retry = null;
  } else if (!t) {
    t = g.queue.shift()!;
    g.queue.push(g.next());
  }
  if (!fits(spawn(t), g.board)) g.board = emptyBoard();
  g.piece = spawn(t);
  g.routes = routes(t, g.rules.use180, g.board);
  g.target = g.rules.target ? (target ?? pickTarget(g.routes, g.board)) : null;
  g.presses = 0;
  g.lockAt = null;
  g.resets = 0;
  g.gravAt = now;
  g.sdAt = now;
  g.shiftAt = Math.max(g.shiftAt, now + g.rules.dcd);
}

function step(g: Game, q: Piece | null, now: number): boolean {
  if (!q) return false;
  g.piece = q;
  if (g.lockAt !== null && g.resets < MAX_LOCK_RESETS) {
    g.lockAt = now + g.rules.lock;
    g.resets++;
  }
  return true;
}

function judge(g: Game, k: Landing): Placement {
  const goal = g.target ?? k;
  const path = g.routes.get(goal);
  const base = { t: g.piece.t, presses: g.presses };
  if (!path) return { ...base, verdict: 'unjudged', path: [] };
  if (goal !== k) return { ...base, verdict: 'missed', path };
  return { ...base, verdict: g.presses <= path.length ? 'clean' : 'fault', path };
}

function place(g: Game, now: number): void {
  const p = g.piece;
  const k = landing(p, g.board);
  const result = judge(g, k);
  const s = g.stats;
  s.start ??= now;
  s.pieces++;
  g.holdUsed = false;
  g.last = result;
  if (result.verdict !== 'unjudged') {
    s.judged++;
    s.keys += result.presses;
    s.optimal += result.path.length;
    if (result.verdict === 'clean') {
      s.streak++;
      s.best = Math.max(s.best, s.streak);
    } else {
      s.faults++;
      s.streak = 0;
      if (g.rules.retry) {
        g.retry = { t: p.t, target: g.target };
        spawnNext(g, now);
        return;
      }
    }
  }
  if (g.rules.stack) {
    const [board, lines] = lockPiece(g.board, cells(drop(p, g.board)), p.t);
    g.board = board;
    s.lines += lines;
  }
  spawnNext(g, now);
}

const TURNS = { CW: 1, F: 2, CCW: 3 } as const;

export function press(g: Game, a: Action, now: number): void {
  const c = g.rules;
  const b = g.board;
  g.stats.start ??= now;
  switch (a) {
    case 'L':
    case 'R':
      g.held[a] = true;
      g.dir = a;
      g.shiftAt = now + c.das;
      g.presses++;
      step(g, move(g.piece, a === 'L' ? -1 : 1, 0, b), now);
      return;
    case 'SD':
      g.held.SD = true;
      g.sdAt = now;
      step(g, c.sd === 0 ? drop(g.piece, b) : move(g.piece, 0, 1, b), now);
      return;
    case 'HD':
      place(g, now);
      return;
    case 'HOLD': {
      if (!c.hold || g.holdUsed) return;
      const swapIn = g.hold;
      g.hold = g.piece.t;
      spawnNext(g, now, swapIn);
      g.holdUsed = true;
      return;
    }
    case 'CW':
    case 'CCW':
    case 'F':
      if (a === 'F' && !c.use180) return;
      g.presses++;
      if (step(g, rotate(g.piece, TURNS[a], b), now)) g.shiftAt = Math.max(g.shiftAt, now + c.dcd);
  }
}

export function release(g: Game, a: Action, now: number): void {
  if (a !== 'L' && a !== 'R' && a !== 'SD') return;
  g.held[a] = false;
  if (a !== g.dir) return;
  const other = a === 'L' ? 'R' : 'L';
  g.dir = g.held[other] ? other : null;
  if (g.dir) g.shiftAt = now + g.rules.das;
}

export function tick(g: Game, now: number): void {
  const c = g.rules;
  const b = g.board;
  if (g.dir && now >= g.shiftAt) {
    const dx = g.dir === 'L' ? -1 : 1;
    if (c.arr === 0) {
      const q = slide(g.piece, dx, b);
      if (q.x !== g.piece.x) step(g, q, now);
    } else {
      while (now >= g.shiftAt) {
        if (!step(g, move(g.piece, dx, 0, b), now)) {
          g.shiftAt = now + c.arr;
          break;
        }
        g.shiftAt += c.arr;
      }
    }
  }
  if (g.held.SD) {
    if (c.sd === 0) {
      const q = drop(g.piece, b);
      if (q.y !== g.piece.y) step(g, q, now);
    } else {
      while (now >= g.sdAt + c.sd) {
        g.sdAt += c.sd;
        if (!step(g, move(g.piece, 0, 1, b), now)) {
          g.sdAt = now;
          break;
        }
      }
    }
  }
  if (c.gravity > 0) {
    while (now >= g.gravAt + c.gravity) {
      g.gravAt += c.gravity;
      if (!step(g, move(g.piece, 0, 1, b), now)) {
        g.gravAt = now;
        break;
      }
    }
    if (move(g.piece, 0, 1, b)) g.lockAt = null;
    else if (g.lockAt === null) g.lockAt = now + c.lock;
    else if (now >= g.lockAt) place(g, now);
  }
}
