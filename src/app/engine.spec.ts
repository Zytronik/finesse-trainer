import {
  drop,
  landing,
  newGame,
  press,
  release,
  routes,
  Rules,
  spawn,
  tick,
  TYPES,
} from './engine';

const rules = (o: Partial<Rules> = {}): Rules => ({
  das: 100,
  arr: 0,
  sd: 0,
  dcd: 0,
  gravity: 0,
  lock: 500,
  use180: true,
  target: false,
  retry: false,
  stack: false,
  hold: false,
  types: ['T'],
  ...o,
});
const worst = (t: (typeof TYPES)[number], use180: boolean): number =>
  Math.max(...[...routes(t, use180).values()].map((p) => p.length));

describe('finesse routes', () => {
  it('finds every placement on an empty board', () => {
    const placements = { I: 17, J: 34, L: 34, O: 9, S: 17, T: 34, Z: 17 };
    for (const t of TYPES) expect(routes(t, false).size, t).toBe(placements[t]);
  });

  it('matches the standard finesse worst cases', () => {
    const without180 = { I: 2, O: 2, S: 3, Z: 3, J: 4, L: 4, T: 4 };
    for (const t of TYPES) {
      expect(worst(t, false), t).toBe(without180[t]);
      expect(worst(t, true), t).toBeLessThanOrEqual(3);
    }
  });

  it('counts a held DAS as one key', () => {
    const o = spawn('O');
    expect(routes('O', false).get(landing(o))).toEqual([]);
    expect(routes('O', false).get(landing({ ...o, x: 0 }))).toEqual(['DL']);
    expect(routes('O', false).get(landing({ ...o, x: 1 }))?.length).toBe(2);
    expect(routes('T', true).get(landing({ ...spawn('T'), r: 2 }))?.length).toBe(1);
  });
});

describe('handling', () => {
  it('slides to the wall after DAS with ARR 0', () => {
    const g = newGame(rules(), 0);
    press(g, 'L', 0);
    expect(g.piece.x).toBe(2);
    tick(g, 50);
    expect(g.piece.x).toBe(2);
    tick(g, 100);
    expect(g.piece.x).toBe(0);
  });

  it('repeats every ARR once DAS is charged', () => {
    const g = newGame(rules({ arr: 20 }), 0);
    press(g, 'R', 0);
    tick(g, 100);
    expect(g.piece.x).toBe(5);
    tick(g, 119);
    expect(g.piece.x).toBe(5);
    tick(g, 120);
    expect(g.piece.x).toBe(6);
    tick(g, 140);
    expect(g.piece.x).toBe(7);
  });

  it('soft drops one row per interval', () => {
    const g = newGame(rules({ sd: 30 }), 0);
    press(g, 'SD', 0);
    expect(g.piece.y).toBe(1);
    tick(g, 59);
    expect(g.piece.y).toBe(2);
    tick(g, 60);
    expect(g.piece.y).toBe(3);
  });

  it('holds a charged DAS for DCD, then carries it into the next piece', () => {
    const g = newGame(rules({ dcd: 50 }), 0);
    press(g, 'L', 0);
    tick(g, 100);
    press(g, 'HD', 100);
    tick(g, 120);
    expect(g.piece.x).toBe(3);
    tick(g, 150);
    expect(g.piece.x).toBe(0);
  });

  it('locks a grounded piece after the lock delay', () => {
    const g = newGame(rules({ gravity: 100, lock: 200 }), 0);
    press(g, 'SD', 0);
    tick(g, 0);
    tick(g, 199);
    expect(g.stats.pieces).toBe(0);
    tick(g, 200);
    expect(g.stats.pieces).toBe(1);
  });
});

describe('judging', () => {
  it('judges a placement against its target', () => {
    const g = newGame(rules({ target: true }), 0);
    const hit = g.target === landing(spawn('T'));
    press(g, 'HD', 0);
    expect(g.last?.verdict).toBe(hit ? 'clean' : 'missed');
    expect(g.stats.pieces).toBe(1);
  });

  it('calls extra keys a fault', () => {
    const g = newGame(rules(), 0);
    press(g, 'L', 0);
    release(g, 'L', 10);
    press(g, 'R', 20);
    release(g, 'R', 30);
    press(g, 'HD', 40);
    expect(g.last?.verdict).toBe('fault');
    expect(g.last?.path).toEqual([]);
  });
});

describe('stacking', () => {
  const isEmpty = (g: ReturnType<typeof newGame>): boolean =>
    g.board.every((row) => row.every((c) => !c));

  it('keeps pieces and clears full rows', () => {
    const g = newGame(rules({ stack: true, types: ['O'] }), 0);
    for (const x of [0, 2, 4, 6]) {
      g.piece = { ...g.piece, x };
      press(g, 'HD', 0);
    }
    expect(g.board[21].filter(Boolean).length).toBe(8);
    g.piece = { ...g.piece, x: 8 };
    press(g, 'HD', 0);
    expect(g.stats.lines).toBe(2);
    expect(isEmpty(g)).toBe(true);
  });

  it('takes a fault back when repeat is on', () => {
    const g = newGame(rules({ stack: true, retry: true, types: ['O'] }), 0);
    press(g, 'L', 0);
    press(g, 'R', 0);
    press(g, 'HD', 0);
    expect(g.last?.verdict).toBe('fault');
    expect(isEmpty(g)).toBe(true);
  });

  it('finds the fastest route around the stack', () => {
    const g = newGame(rules({ stack: true, types: ['O'] }), 0);
    for (const row of g.board) row[0] = 'I';
    g.routes = routes('O', false, g.board);
    press(g, 'L', 0);
    press(g, 'L', 0);
    press(g, 'L', 0);
    press(g, 'HD', 0);
    expect(g.last?.verdict).toBe('fault');
    expect(g.last?.path).toEqual(['DL']);
  });

  it('does not judge a tuck under an overhang', () => {
    const g = newGame(rules({ stack: true, types: ['O'] }), 0);
    g.board[19][0] = g.board[19][1] = 'Z';
    g.routes = routes('O', false, g.board);
    g.piece = { ...g.piece, x: 0, y: 20 };
    expect(drop(g.piece, g.board).y).toBe(20);
    press(g, 'HD', 0);
    expect(g.last?.verdict).toBe('unjudged');
    expect(g.board[21][0]).toBe('O');
  });
});

describe('hold', () => {
  it('holds once per piece and swaps the held piece back in', () => {
    const g = newGame(rules({ hold: true, types: ['T', 'O', 'I'] }), 0);
    const first = g.piece.t;
    const second = g.queue[0];
    press(g, 'HOLD', 0);
    expect(g.hold).toBe(first);
    expect(g.piece.t).toBe(second);
    press(g, 'HOLD', 0);
    expect(g.piece.t).toBe(second);
    press(g, 'HD', 0);
    press(g, 'HOLD', 0);
    expect(g.piece.t).toBe(first);
  });
});
