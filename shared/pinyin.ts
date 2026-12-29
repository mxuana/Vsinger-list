// Lightweight zero-dependency Chinese pinyin initials matcher backed by Intl.Collator.
// Only CJK characters whose common readings start with different letters need overrides.
const POLYPHONIC_INITIALS: Record<string, string> = {
  阿: 'ae', 泊: 'bp', 藏: 'cz', 曾: 'cz', 查: 'cz', 刹: 'cs', 颤: 'cz', 长: 'cz',
  朝: 'cz', 澄: 'cd', 仇: 'cq', 传: 'cz', 单: 'ds', 弹: 'dt', 调: 'dt', 恶: 'ew',
  给: 'gj', 还: 'hx', 巷: 'hx', 行: 'xh', 会: 'hk', 降: 'jx', 解: 'jx', 卡: 'kq',
  乐: 'ly', 率: 'ls', 秘: 'bm', 弄: 'ln', 朴: 'bp', 栖: 'qx', 奇: 'qj', 强: 'jq',
  区: 'oq', 圈: 'jq', 省: 'sx', 盛: 'cs', 属: 'sz', 宿: 'sx', 提: 'dt', 蔚: 'wy',
  尉: 'wy', 系: 'jx', 纤: 'qx', 削: 'sx', 叶: 'xy', 翟: 'dz', 粘: 'nz', 折: 'sz',
  重: 'cz', 晟: 'cs', 靓: 'jl', 参: 'cs', 裳: 'sc', 乾: 'qg',
};

const BOUNDARIES: ReadonlyArray<readonly [string, string]> = [
  ['阿', 'a'], ['八', 'b'], ['嚓', 'c'], ['搭', 'd'], ['妸', 'e'], ['发', 'f'],
  ['旮', 'g'], ['哈', 'h'], ['丌', 'j'], ['咔', 'k'], ['垃', 'l'], ['妈', 'm'],
  ['拿', 'n'], ['噢', 'o'], ['妑', 'p'], ['七', 'q'], ['呥', 'r'], ['撒', 's'],
  ['他', 't'], ['屲', 'w'], ['夕', 'x'], ['丫', 'y'], ['帀', 'z'],
];

let collator: Intl.Collator | null | undefined;
const charCache = new Map<string, string>();

function getCollator() {
  if (collator !== undefined) return collator;
  try {
    collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
  } catch {
    collator = null;
  }
  return collator;
}

function charInitialOptions(ch: string): string {
  const cached = charCache.get(ch);
  if (cached !== undefined) return cached;

  let result = '';
  if (/[a-zA-Z0-9]/.test(ch)) {
    result = ch.toLowerCase();
  } else if (/[\u4e00-\u9fff]/.test(ch)) {
    const poly = POLYPHONIC_INITIALS[ch];
    if (poly) {
      result = poly;
    } else {
      const c = getCollator();
      if (c) {
        let letter = 'a';
        for (const [boundary, initial] of BOUNDARIES) {
          if (c.compare(ch, boundary) >= 0) letter = initial;
          else break;
        }
        result = letter;
      }
    }
  }
  charCache.set(ch, result);
  return result;
}

export type PinyinSlots = readonly string[];

export function toPinyinSlots(text: string): PinyinSlots {
  const slots: string[] = [];
  for (const ch of text) {
    const opts = charInitialOptions(ch);
    if (opts) slots.push(opts);
  }
  return slots;
}

/**
 * Check whether an ASCII query (e.g. "th", "csa", "qfl") matches any contiguous slice
 * of pinyin initials in `slots`.
 */
export function matchesPinyinSlots(slots: PinyinSlots, asciiQuery: string): boolean {
  const m = asciiQuery.length;
  if (!m || m > slots.length) return false;
  const last = slots.length - m;
  outer: for (let i = 0; i <= last; i++) {
    for (let j = 0; j < m; j++) {
      if (!slots[i + j].includes(asciiQuery[j])) continue outer;
    }
    return true;
  }
  return false;
}

export function isAsciiInitialsQuery(query: string): boolean {
  return /^[a-z0-9]+$/.test(query);
}

/**
 * Find exact [start, end) UTF-16 ranges in `text` that match `query`,
 * supporting both direct case-insensitive substring match and pinyin initials match
 * (correctly skipping spaces/punctuation between matched characters).
 */
export function findHighlightRanges(text: string, rawQuery: string): Array<[number, number]> {
  const q = rawQuery.trim().toLowerCase();
  if (!q || !text) return [];

  const lower = text.toLowerCase();
  const directIdx = lower.indexOf(q);
  if (directIdx !== -1) {
    return [[directIdx, directIdx + q.length]];
  }

  const compact = q.replace(/\s+/g, '');
  if (!compact || !isAsciiInitialsQuery(compact)) return [];

  const indexed: Array<{ opts: string; start: number; end: number }> = [];
  let offset = 0;
  for (const ch of text) {
    const end = offset + ch.length;
    const opts = charInitialOptions(ch);
    if (opts) indexed.push({ opts, start: offset, end });
    offset = end;
  }

  const m = compact.length;
  if (m > indexed.length) return [];
  const last = indexed.length - m;
  outer: for (let i = 0; i <= last; i++) {
    for (let j = 0; j < m; j++) {
      if (!indexed[i + j].opts.includes(compact[j])) continue outer;
    }
    const ranges: Array<[number, number]> = [];
    for (let j = 0; j < m; j++) {
      const seg = indexed[i + j];
      const prev = ranges[ranges.length - 1];
      if (prev && prev[1] === seg.start) prev[1] = seg.end;
      else ranges.push([seg.start, seg.end]);
    }
    return ranges;
  }
  return [];
}

/** UTF-16 ranges relative to each field, including queries spanning both. */
export function findSongHighlightRanges(title: string, artist = '', query: string) {
  const titleRanges = findHighlightRanges(title, query);
  const artistRanges = findHighlightRanges(artist, query);
  if (!titleRanges.length && !artistRanges.length) {
    const boundary = title.length;
    for (const [start, end] of findHighlightRanges(title + ' ' + artist, query)) {
      if (start < boundary) titleRanges.push([start, Math.min(boundary, end)]);
      if (end > boundary + 1) artistRanges.push([Math.max(0, start - boundary - 1), end - boundary - 1]);
    }
  }
  return { title: titleRanges, artist: artistRanges };
}
