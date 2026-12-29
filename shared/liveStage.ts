import type { SongItem } from '../src/types';

export type ObsLayout =
  | 'card'
  | 'compact'
  | 'showcase'
  | 'trio'
  | 'marathon'
  | 'bingo';

export type BingoMode = 'open' | 'blind';

export interface MarathonState {
  q: number[];
  i: number;
  skip: number[];
  start: number;
  end: number | null;
  live: boolean;
}

export interface BingoState {
  q: number[];
  mask: number;
  mode: BingoMode;
  live: boolean;
}

export interface LiveStage {
  m: MarathonState | null;
  b: BingoState | null;
}

export interface StageSnapshot {
  version: string;
  rev: number;
  updatedAt: number;
  state: LiveStage;
}

export interface PublicBingoState extends Omit<BingoState, 'q'> {
  q: Array<number | null>;
}

export interface PublicStageSnapshot {
  version: string;
  rev: number;
  updatedAt: number;
  state: {
    m: MarathonState | null;
    b: PublicBingoState | null;
  };
}

export interface StageWrite {
  expectedRev: number;
  version: string;
  state: LiveStage;
}

export const BINGO_LINES = [
  0b000000111,
  0b000111000,
  0b111000000,
  0b001001001,
  0b010010010,
  0b100100100,
  0b100010001,
  0b001010100,
] as const;

export function bingoLines(mask: number): number[] {
  const m = Number.isInteger(mask) ? mask & 0x1ff : 0;
  const out: number[] = [];
  for (let idx = 0; idx < BINGO_LINES.length; idx++) {
    if ((m & BINGO_LINES[idx]) === BINGO_LINES[idx]) {
      out.push(BINGO_LINES[idx]);
    }
  }
  return out;
}

const VALID_OBS_LAYOUTS: ReadonlySet<ObsLayout> = new Set<ObsLayout>([
  'card',
  'compact',
  'showcase',
  'trio',
  'marathon',
  'bingo',
]);

export function parseObsLayout(raw: string | null): ObsLayout {
  if (!raw) return 'card';
  const normalized = raw.trim().toLowerCase() as ObsLayout;
  return VALID_OBS_LAYOUTS.has(normalized) ? normalized : 'card';
}

export function publicStage(snapshot: StageSnapshot): PublicStageSnapshot {
  const m = snapshot.state.m && snapshot.state.m.live ? snapshot.state.m : null;
  let b: PublicBingoState | null = null;
  if (snapshot.state.b && snapshot.state.b.live) {
    const rawB = snapshot.state.b;
    const maskedQ: Array<number | null> = rawB.q.map((songIdx, cellIdx) => {
      if (rawB.mode === 'blind' && ((rawB.mask >> cellIdx) & 1) === 0) {
        return null;
      }
      return songIdx;
    });
    b = {
      q: maskedQ,
      mask: rawB.mask,
      mode: rawB.mode,
      live: true,
    };
  }
  return {
    version: snapshot.version,
    rev: snapshot.rev,
    updatedAt: snapshot.updatedAt,
    state: { m, b },
  };
}

export function resolveStageSong(
  songs: readonly SongItem[],
  index: number | null
): SongItem | null {
  if (index === null || !Number.isInteger(index) || index < 0 || index >= songs.length) {
    return null;
  }
  return songs[index] ?? null;
}
