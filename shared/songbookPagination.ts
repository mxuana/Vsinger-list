import type { SongItem } from '../src/types';

export type SongbookFormat = '3:4' | '16:9';
export interface PaginationOptions {
  format: SongbookFormat;
  mode: 'length' | 'style';
  showNotice: boolean;
}

// The renderer and paginator must share these logical pixels. Each row reserves
// two text baselines even when artist names and all annotations are hidden.
export const songbookLayouts = {
  '3:4': {
    width: 900, height: 1200, columns: 3, row: 56, heading: 42,
    cover: 158, notice: 92, continuation: 80, footer: 106,
  },
  '16:9': {
    width: 1440, height: 810, columns: 4, row: 54, heading: 40,
    cover: 138, notice: 70, continuation: 72, footer: 98,
  },
} as const;

export interface SongbookSection {
  style: string | null;
  continued: boolean;
  rows: SongItem[][];
}

export interface SongbookPage {
  sections: SongbookSection[];
  start: number;
  end: number;
  top: number;
  used: number;
}

export function paginateSongbook(songs: readonly SongItem[], options: PaginationOptions): SongbookPage[] {
  const layout = songbookLayouts[options.format];
  const cover = layout.cover + (options.showNotice ? layout.notice : 0);
  const heading = options.mode === 'style' ? layout.heading : 0;
  const groups = new Map<string | null, SongItem[]>();
  // Preserve the published order, just like the complete poster.
  for (const song of songs) {
    const key = options.mode === 'style' ? song.style : null;
    const list = groups.get(key);
    if (list) list.push(song);
    else groups.set(key, [song]);
  }

  const rows: { style: string | null; songs: SongItem[]; first: number; last: number }[] = [];
  for (const [style, tracks] of groups) {
    const first = rows.length;
    const last = first + Math.ceil(tracks.length / layout.columns) - 1;
    for (let i = 0; i < tracks.length; i += layout.columns) {
      rows.push({ style, songs: tracks.slice(i, i + layout.columns), first, last });
    }
  }

  // Dynamic programming over legal row breaks. Minimize page count first,
  // then squared unused height to avoid a nearly empty final page.
  const best: { count: number; cost: number; next: number; used: number }[] = [];
  best[rows.length] = { count: 0, cost: 0, next: rows.length, used: 0 };
  for (let i = rows.length - 1; i >= 0; i--) {
    const budget = layout.height - layout.footer - (i ? layout.continuation : cover);
    let used = 0;
    for (let j = i; j < rows.length; j++) {
      const { first, last } = rows[j];
      if (j === i || j === first) {
        // Even a one-row genre needs two rows of available space at its heading.
        if (heading && used + heading + 2 * layout.row > budget) break;
        used += heading;
      }
      used += layout.row;
      if (used > budget) break;
      if (heading && j < last && (j === Math.max(first, i) || j === last - 1)) continue;
      const tail = best[j + 1];
      if (!tail) continue;
      const count = 1 + tail.count;
      const cost = (budget - used) ** 2 + tail.cost;
      const current = best[i];
      if (!current || count < current.count || (count === current.count && cost <= current.cost)) {
        best[i] = { count, cost, next: j + 1, used };
      }
    }
  }

  const pages: SongbookPage[] = [];
  let end = 0;
  for (let i = 0; i < rows.length; i = best[i].next) {
    const start = end + 1;
    const sections: SongbookSection[] = [];
    for (let j = i; j < best[i].next; j++) {
      const row = rows[j];
      if (j === i || j === row.first) {
        sections.push({ style: row.style, continued: !!heading && j > row.first, rows: [] });
      }
      sections[sections.length - 1].rows.push(row.songs);
      end += row.songs.length;
    }
    pages.push({ sections, start, end, top: i ? layout.continuation : cover, used: best[i].used });
  }
  return pages;
}
