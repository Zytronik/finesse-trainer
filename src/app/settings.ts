import { Action, PieceType, Rules, TYPES } from './engine';

export interface Settings extends Rules {
  previews: number;
  hint: boolean;
  ghost: boolean;
}

type NumberKey = 'das' | 'arr' | 'sd' | 'dcd' | 'gravity' | 'lock' | 'previews';
type FlagKey = 'target' | 'stack' | 'hold' | 'use180' | 'retry' | 'hint' | 'ghost';
export type Binding = Action | 'RESET';
export type Keys = Record<Binding, string>;

export const DEFAULT_SETTINGS: Settings = {
  das: 133,
  arr: 10,
  sd: 25,
  dcd: 0,
  gravity: 0,
  lock: 500,
  previews: 5,
  use180: true,
  target: true,
  retry: true,
  stack: false,
  hold: true,
  hint: false,
  ghost: true,
  types: TYPES,
};

export const DEFAULT_KEYS: Keys = {
  L: 'ArrowLeft',
  R: 'ArrowRight',
  SD: 'ArrowDown',
  HD: 'Space',
  CW: 'ArrowUp',
  CCW: 'KeyZ',
  F: 'KeyA',
  HOLD: 'KeyC',
  RESET: 'KeyR',
};

const ms = (v: number): string => `${v} ms`;
export const SLIDERS: readonly {
  key: NumberKey;
  group: 'handling' | 'practice';
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}[] = [
  { key: 'das', group: 'handling', label: 'DAS', min: 0, max: 400, step: 1, format: ms },
  {
    key: 'arr',
    group: 'handling',
    label: 'ARR',
    min: 0,
    max: 100,
    step: 1,
    format: (v) => (v ? ms(v) : 'instant'),
  },
  {
    key: 'sd',
    group: 'handling',
    label: 'Soft drop speed',
    min: 0,
    max: 200,
    step: 1,
    format: (v) => (v ? `${v} ms per row` : 'instant'),
  },
  { key: 'dcd', group: 'handling', label: 'DCD', min: 0, max: 200, step: 1, format: ms },
  {
    key: 'gravity',
    group: 'practice',
    label: 'Gravity',
    min: 0,
    max: 2000,
    step: 10,
    format: (v) => (v ? `${v} ms per row` : 'off'),
  },
  {
    key: 'lock',
    group: 'practice',
    label: 'Lock delay',
    min: 100,
    max: 3000,
    step: 10,
    format: ms,
  },
  {
    key: 'previews',
    group: 'handling',
    label: 'Next pieces',
    min: 0,
    max: 5,
    step: 1,
    format: String,
  },
];

export const CHECKS: readonly { key: FlagKey; label: string }[] = [
  { key: 'target', label: 'Show a target to hit' },
  { key: 'stack', label: 'Keep the stack: pieces stay and lines clear' },
  { key: 'hold', label: 'Hold' },
  { key: 'use180', label: '180° rotation' },
  { key: 'retry', label: 'Repeat a piece after a fault' },
  { key: 'hint', label: 'Show the fastest keys before placing' },
  { key: 'ghost', label: 'Ghost piece' },
];

export const BINDINGS: readonly { action: Binding; label: string }[] = [
  { action: 'L', label: 'Move left' },
  { action: 'R', label: 'Move right' },
  { action: 'SD', label: 'Soft drop' },
  { action: 'HD', label: 'Hard drop' },
  { action: 'CW', label: 'Rotate right' },
  { action: 'CCW', label: 'Rotate left' },
  { action: 'F', label: 'Rotate 180' },
  { action: 'HOLD', label: 'Hold' },
  { action: 'RESET', label: 'Restart' },
];

const isNumberKey = (k: string): k is NumberKey => SLIDERS.some((s) => s.key === k);
const isFlagKey = (k: string): k is FlagKey => CHECKS.some((c) => c.key === k);
const isBinding = (k: string): k is Binding => BINDINGS.some((b) => b.action === k);
const isPieceType = (v: unknown): v is PieceType => TYPES.some((t) => t === v);

export function parseSettings(raw: unknown): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (isNumberKey(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (isFlagKey(k) && typeof v === 'boolean') out[k] = v;
    else if (k === 'types' && Array.isArray(v) && v.some(isPieceType))
      out.types = TYPES.filter((t) => v.includes(t));
  }
  return out;
}

export function parseKeys(raw: unknown): Keys {
  const out: Keys = { ...DEFAULT_KEYS };
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [k, v] of Object.entries(raw)) if (isBinding(k) && typeof v === 'string') out[k] = v;
  return out;
}
