import type { SongItem } from '../src/types';

export interface MatchHit {
  song: SongItem;
  kind: 'exact' | 'possible';
  source: string;
  position: number;
  reason?: 'artist' | 'version' | 'ambiguous';
}

export interface MatchResult {
  exact: MatchHit[];
  possible: MatchHit[];
  inputCount: number;
}

export interface SongMatchIndex {
  match(text: string): MatchResult;
}

interface IndexedEntry {
  song: SongItem;
  key: string;
  effectiveLen: number;
  isShort: boolean;
  isAsciiStart: boolean;
  isAsciiEnd: boolean;
  catalogVersionTags: string[];
  artistTokens: string[];
}

interface TrieNode {
  children: Map<number, TrieNode>;
  entries?: IndexedEntry[];
}

const DASH_RE = /[‐‑‒–—―－]/g;
const SPACE_RE = /[\u00A0\u3000\t ]+/g;
const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
const LEAD_INDEX_RE = /^\s*(?:(?:no\.?\s*|#)?\d{1,4}\s*[.、)）\]】:·]\s*|[①-⑳•·▪▫▶►*]\s*)+/i;
const TRAIL_META_RE = /\s*(?:\[?(?:flac|sq|hq|vip|mv|hi-res|无损|付费)\]?|\b\d{1,2}:\d{2}\b)\s*$/gi;

// Platform share boilerplate phrases (stripped before matching)
const PLATFORM_NOISE_RE =
  /分享([^《「『\n]{0,36}?)的(?:单曲|歌曲|音乐)|分享[^《「『\n]{0,36}?的(?:歌单|电台)|(?:来自)?@?(?:网易云音乐|QQ音乐|酷狗音乐|酷我音乐|汽水音乐|Apple\s*Music|Spotify|哔哩哔哩|B站|云村)|(?:网易云音乐|QQ音乐)分享|查看歌词|立即收听|免费听歌?/gi;

// Version / arrangement tag definitions (canonical tag -> detection regex)
const VERSION_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['live', /(?:\blive\b|现场版?|演唱会版?)/i],
  ['cover', /(?:\bcover\b|翻唱版?)/i],
  ['inst', /(?:\binstrumental\b|\binst\.?\b|伴奏版?|纯音乐|消音版?)/i],
  ['remix', /(?:\bremix\b|\bdj\b|dj版|混音版?|电音版?)/i],
  ['acoustic', /(?:\bacoustic\b|\bunplugged\b|弹唱版?|清唱版?|吉他版|钢琴版)/i],
  ['demo', /(?:\bdemo\b|小样)/i],
  ['alt', /(?:加快版|降调版?|升调版?|戏腔版|女声版|女生版|男声版|男生版|合唱版|粤语版|国语版|日文版|完整版)/i],
];

const PAREN_BLOCK_RE = /[（(【\[][^）)\]】]{1,40}[）)\]】]/g;
const BRACKET_TITLE_RE = /《([^《》\n]{1,80})》|「([^「」\n]{1,80})」|『([^『』\n]{1,80})』/g;
const NON_EFFECTIVE_RE = /[\s\-_.,!?;:'"“”‘’()（）\[\]【】《》「」『』·•/\\|｜~～、。！？：；]/g;

function isAsciiAlnum(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) // a-z
  );
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(DASH_RE, '-')
    .replace(SPACE_RE, ' ')
    .trim();
}

function effectiveLength(norm: string): number {
  const compact = norm.replace(NON_EFFECTIVE_RE, '');
  return Array.from(compact).length;
}

function extractVersionTags(norm: string): string[] {
  const tags: string[] = [];
  for (let i = 0; i < VERSION_PATTERNS.length; i++) {
    const [tag, re] = VERSION_PATTERNS[i];
    if (re.test(norm)) tags.push(tag);
  }
  return tags;
}

function stripVersionSuffixes(norm: string): string {
  // Remove parenthetical blocks that contain version tags or subtitles
  let out = norm.replace(PAREN_BLOCK_RE, ' ');
  // Remove trailing bare version markers like " - live", " live", " 翻唱", " remix"
  out = out.replace(
    /(?:\s*[-/]\s*|\s+)(?:live|cover|remix|dj|dj版|demo|acoustic|unplugged|instrumental|inst\.?|现场版?|翻唱版?|伴奏版?|纯音乐|弹唱版?|清唱版?|完整版|钢琴版|吉他版)\s*$/gi,
    ''
  );
  return out.replace(SPACE_RE, ' ').trim();
}

function buildArtistTokens(artist?: string): string[] {
  if (!artist) return [];
  const norm = normalizeText(artist);
  if (!norm) return [];
  const tokens = new Set<string>();
  tokens.add(norm);
  // Split by common multi-artist delimiters and parenthetical aliases
  const parts = norm.split(/[\/\\|｜、,&＆+（）()\[\]【】]+/);
  for (const rawPart of parts) {
    const p = rawPart.trim();
    if (p && effectiveLength(p) >= 2) tokens.add(p);
    // Also handle "g.e.m.邓紫棋" or "faye 詹雯婷" or "蔡明希-不才"
    for (const sub of p.split(/[\s\-·]+/)) {
      const s = sub.trim();
      if (s && effectiveLength(s) >= 2) tokens.add(s);
    }
    // Separate CJK segment from leading Latin prefix (e.g. "g.e.m.邓紫棋" -> "邓紫棋")
    const cjkRuns = p.match(/[\u4e00-\u9fff\u3040-\u30ff]{2,}/g);
    if (cjkRuns) {
      for (const run of cjkRuns) tokens.add(run);
    }
  }
  return Array.from(tokens);
}

function insertReverse(root: TrieNode, key: string, entry: IndexedEntry) {
  let node = root;
  for (let i = key.length - 1; i >= 0; i--) {
    const code = key.charCodeAt(i);
    let next = node.children.get(code);
    if (!next) {
      next = { children: new Map() };
      node.children.set(code, next);
    }
    node = next;
  }
  if (!node.entries) node.entries = [];
  if (!node.entries.some((e) => e.song.id === entry.song.id)) {
    node.entries.push(entry);
  }
}

function hasArtistMatch(normContext: string, tokens: readonly string[]): boolean {
  if (!normContext || !tokens.length) return false;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const idx = normContext.indexOf(tok);
    if (idx === -1) continue;
    // Word boundary check if token is ASCII alphanumeric
    const startAscii = isAsciiAlnum(tok.charCodeAt(0));
    const endAscii = isAsciiAlnum(tok.charCodeAt(tok.length - 1));
    if (startAscii && idx > 0 && isAsciiAlnum(normContext.charCodeAt(idx - 1))) continue;
    if (endAscii && idx + tok.length < normContext.length && isAsciiAlnum(normContext.charCodeAt(idx + tok.length))) {
      continue;
    }
    return true;
  }
  return false;
}

function hasVersionMismatch(inputTags: readonly string[], catalogTags: readonly string[]): boolean {
  if (inputTags.length === 0 && catalogTags.length === 0) return false;
  if (inputTags.length !== catalogTags.length) return true;
  for (let i = 0; i < inputTags.length; i++) {
    if (!catalogTags.includes(inputTags[i])) return true;
  }
  return false;
}

interface FieldSpan {
  norm: string;
  bracketed: boolean;
  isWholeField: boolean;
  otherNorm: string;
  hasExplicitArtistField: boolean;
  versionTags: string[];
}

function splitStructuredFields(cleaned: string): string[] {
  // Primary structured field splitters: " - ", " / ", " | ", tab, or tight "-" around title brackets
  const spaced = cleaned.replace(/([》」』])\s*[-—–/]\s*/g, '$1|')
    .split(/\s*[\t|｜]\s*|\s+[-—–/]\s+|\s*[-—–/]\s*(?=[《「『])/);
  if (spaced.length > 1) {
    return spaced.map((s) => s.trim()).filter(Boolean);
  }
  // Handle single tight slash or dash like "天后-陈势安" or "陈势安/天后"
  const tight = cleaned.split(/\s*[/—–]\s*/);
  if (tight.length > 1) {
    return tight.map((s) => s.trim()).filter(Boolean);
  }
  const dashIdx = cleaned.indexOf('-');
  if (dashIdx > 0 && dashIdx < cleaned.length - 1) {
    const left = cleaned.slice(0, dashIdx).trim();
    const right = cleaned.slice(dashIdx + 1).trim();
    // Avoid breaking hyphenated English words like "A-Lin" or "Re-Zero" unless CJK is involved
    const leftCode = left.charCodeAt(left.length - 1);
    const rightCode = right.charCodeAt(0);
    if (!isAsciiAlnum(leftCode) || !isAsciiAlnum(rightCode) || left.includes(' ') || right.includes(' ')) {
      return [left, right].filter(Boolean);
    }
  }
  return [cleaned];
}

function stripNonVersionBrackets(s: string): string {
  return s.replace(/[《》「」『』]/g, '').trim();
}

export function buildSongMatchIndex(songs: readonly SongItem[]): SongMatchIndex {
  const punctuatedTitles = new Set<string>();
  const root: TrieNode = { children: new Map() };

  for (let i = 0; i < songs.length; i++) {
    const song = songs[i];
    const normFull = normalizeText(song.title);
    if (!normFull) continue;

    const catalogVersionTags = extractVersionTags(normFull);
    const artistTokens = buildArtistTokens(song.artist);

    const keys = new Set<string>();
    keys.add(normFull);

    const base = stripVersionSuffixes(normFull);
    if (base && base !== normFull) {
      keys.add(base);
    }

    for (const key of keys) {
      const effLen = effectiveLength(key);
      if (effLen === 0) continue;
      const entry: IndexedEntry = {
        song,
        key,
        effectiveLen: effLen,
        isShort: effLen <= 2,
        isAsciiStart: isAsciiAlnum(key.charCodeAt(0)),
        isAsciiEnd: isAsciiAlnum(key.charCodeAt(key.length - 1)),
        catalogVersionTags,
        artistTokens,
      };
      if (/[,、;]/.test(key)) punctuatedTitles.add(key);
      insertReverse(root, key, entry);
    }
  }

  function scanSegment(
    seg: string,
    opts: {
      bracketed: boolean;
      isWholeField: boolean;
      otherNorm: string;
      hasExplicitArtistField: boolean;
      lineVersionTags: string[];
      source: string;
      position: number;
    },
    onHit: (hit: MatchHit) => void
  ) {
    let end = seg.length;
    while (end > 0) {
      let node: TrieNode | undefined = root;
      let bestStart = -1;
      let bestEntries: IndexedEntry[] | undefined;

      for (let i = end - 1; i >= 0; i--) {
        node = node.children.get(seg.charCodeAt(i));
        if (!node) break;
        if (node.entries) {
          // Validate boundary & short-title rules for this candidate span [i, end)
          const first = node.entries[0];
          if (first.isAsciiStart && i > 0 && isAsciiAlnum(seg.charCodeAt(i - 1))) {
            continue;
          }
          if (first.isAsciiEnd && end < seg.length && isAsciiAlnum(seg.charCodeAt(end))) {
            continue;
          }

          if (first.isShort) {
            const coversWhole =
              opts.isWholeField &&
              i === 0 &&
              (end === seg.length ||
                stripVersionSuffixes(seg.slice(end)).replace(/[\s()（）\[\]【】\-]+/g, '').length === 0);
            const isBracketedMatch = opts.bracketed && i === 0 && end === seg.length;
            const boundedInSeg =
              (i === 0 || /[\s《「『【(\[\/\-、，,;；]/.test(seg[i - 1])) &&
              (end === seg.length || /[\s》」』】)\]\/\-、，,;；]/.test(seg[end]));
            const artistSupported =
              boundedInSeg &&
              node.entries.some((e) => hasArtistMatch(`${seg.slice(0, i)} ${seg.slice(end)} ${opts.otherNorm}`, e.artistTokens));

            if (!coversWhole && !isBracketedMatch && !artistSupported) {
              continue;
            }
          }

          // Longest valid match wins (i decreases as we walk backwards)
          bestStart = i;
          bestEntries = node.entries;
        }
      }

      if (bestEntries && bestStart >= 0) {
        // Combine line version tags + any trailing version tag right after [bestStart, end)
        const trailing = seg.slice(end);
        const segVersionTags = trailing ? extractVersionTags(trailing) : [];
        const inputTags =
          segVersionTags.length > 0
            ? Array.from(new Set([...opts.lineVersionTags, ...segVersionTags]))
            : opts.lineVersionTags;

        // Context outside the matched title on this line for artist matching
        const localOutside = `${seg.slice(0, bestStart)} ${trailing} ${opts.otherNorm}`.trim();

        // Filter out artist-conflicting/disambiguating logic
        if (bestEntries.length === 1) {
          const entry = bestEntries[0];
          const artistHit = hasArtistMatch(localOutside, entry.artistTokens);
          const versionDiff = hasVersionMismatch(inputTags, entry.catalogVersionTags);

          // Check if an explicit artist field was provided and clearly specifies a different artist
          const explicitOtherArtist =
            opts.hasExplicitArtistField &&
            !artistHit &&
            entry.artistTokens.length > 0 &&
            effectiveLength(stripVersionSuffixes(opts.otherNorm)) >= 2;

          if (explicitOtherArtist) {
            onHit({
              song: entry.song,
              kind: 'possible',
              source: opts.source,
              position: opts.position,
              reason: 'artist',
            });
          } else if (versionDiff) {
            onHit({
              song: entry.song,
              kind: 'possible',
              source: opts.source,
              position: opts.position,
              reason: 'version',
            });
          } else {
            onHit({
              song: entry.song,
              kind: 'exact',
              source: opts.source,
              position: opts.position,
            });
          }
        } else {
          // Multiple catalog songs share this exact title: disambiguate via artist
          const artistMatched = bestEntries.filter((e) => hasArtistMatch(localOutside, e.artistTokens));
          if (artistMatched.length === 1) {
            const entry = artistMatched[0];
            const versionDiff = hasVersionMismatch(inputTags, entry.catalogVersionTags);
            onHit({
              song: entry.song,
              kind: versionDiff ? 'possible' : 'exact',
              source: opts.source,
              position: opts.position,
              reason: versionDiff ? 'version' : undefined,
            });
          } else {
            const explicitOtherArtist =
              opts.hasExplicitArtistField &&
              artistMatched.length === 0 &&
              effectiveLength(stripVersionSuffixes(opts.otherNorm)) >= 2;
            const pool = artistMatched.length > 1 ? artistMatched : bestEntries;
            const reason: 'artist' | 'ambiguous' = explicitOtherArtist ? 'artist' : 'ambiguous';
            for (let k = 0; k < pool.length; k++) {
              onHit({
                song: pool[k].song,
                kind: 'possible',
                source: opts.source,
                position: opts.position,
                reason,
              });
            }
          }
        }

        end = bestStart;
      } else {
        end--;
      }
    }
  }

  // Split only outside quoted titles and catalog names such as “明天，你好”.
  function splitList(line: string): string[] {
    if (!/[，,、;；]/.test(line)) return [line];
    const norm = normalizeText(line);
    const protectedEnds = new Map<number, number>();
    for (const m of norm.matchAll(BRACKET_TITLE_RE)) protectedEnds.set(m.index, m.index + m[0].length);
    for (const title of punctuatedTitles) {
      for (let i = norm.indexOf(title); i >= 0; i = norm.indexOf(title, i + title.length)) {
        protectedEnds.set(i, Math.max(protectedEnds.get(i) ?? 0, i + title.length));
      }
    }
    const parts: string[] = [];
    let start = 0;
    for (let i = 0; i < norm.length; i++) {
      const end = protectedEnds.get(i);
      if (end) i = end - 1;
      else if (/[,、;]/.test(norm[i])) {
        parts.push(norm.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(norm.slice(start));
    return parts.map((part) => part.trim()).filter(Boolean);
  }

  function match(text: string): MatchResult {
    if (!text || !text.trim()) {
      return { exact: [], possible: [], inputCount: 0 };
    }

    const exactMap = new Map<string, MatchHit>();
    const possibleMap = new Map<string, MatchHit>();

    const recordHit = (hit: MatchHit) => {
      const id = hit.song.id;
      if (hit.kind === 'exact') {
        possibleMap.delete(id);
        const prev = exactMap.get(id);
        if (!prev || hit.position < prev.position) {
          exactMap.set(id, hit);
        }
      } else if (!exactMap.has(id)) {
        const prev = possibleMap.get(id);
        if (!prev || hit.position < prev.position) {
          possibleMap.set(id, hit);
        }
      }
    };

    const lines = text.split(/\r?\n/);
    let offset = 0;
    let reliableEntries = 0;

    for (let li = 0; li < lines.length; li++) {
      const rawLine = lines[li];
      const linePos = offset;
      offset += rawLine.length + 1;

      const trimmedRaw = rawLine.trim();
      if (!trimmedRaw) continue;

      // Strip URLs, platform share copy, leading numbers, trailing audio badges
      const line = trimmedRaw
        .replace(URL_RE, ' ')
        .replace(PLATFORM_NOISE_RE, ' $1 ')
        .replace(LEAD_INDEX_RE, '')
        .replace(TRAIL_META_RE, '')
        .trim();

      if (!line) continue;
      const chunks = splitList(line);
      const sourceSnippet = trimmedRaw.length > 80 ? trimmedRaw.slice(0, 80) + '…' : trimmedRaw;
      for (const cleaned of chunks) {
        // 1. Check explicit bracketed titles like 《天后》, 「泡沫」
        BRACKET_TITLE_RE.lastIndex = 0;
        const bracketedTitles: { inner: string; start: number }[] = [];
        let bm: RegExpExecArray | null;
        while ((bm = BRACKET_TITLE_RE.exec(cleaned)) !== null) {
          const inner = (bm[1] ?? bm[2] ?? bm[3] ?? '').trim();
          if (inner) bracketedTitles.push({ inner, start: bm.index });
        }

        // Remove bracketed titles to build "other text" for artist hints
        const outsideBracketsNorm = bracketedTitles.length ? normalizeText(cleaned.replace(BRACKET_TITLE_RE, ' ')) : '';
        const fullLineNorm = normalizeText(cleaned);
        const lineVersionTags = extractVersionTags(fullLineNorm);

        // Estimate parseable entry count accurately
        const hasListDelimiter =
          lines.length > 1 || chunks.length > 1 ||
          bracketedTitles.length > 0 ||
          LEAD_INDEX_RE.test(trimmedRaw) ||
          /[、，,;；]/.test(cleaned) ||
          /\s[-—–/|｜]\s/.test(cleaned) ||
          cleaned.length <= 42;

        if (bracketedTitles.length > 0) {
          reliableEntries += bracketedTitles.length;
        } else if (hasListDelimiter && cleaned.length <= 120) {
          reliableEntries++;
        }

        // 2. Match explicit bracketed titles first (highest confidence)
        const matchedSpansInLine = new Set<number>();
        for (let bi = 0; bi < bracketedTitles.length; bi++) {
          const { inner: rawInner, start } = bracketedTitles[bi];
          const normInner = normalizeText(rawInner);
          if (!normInner) continue;

          const innerTags = extractVersionTags(normInner);
          const combinedTags =
            innerTags.length > 0 ? Array.from(new Set([...lineVersionTags, ...innerTags])) : lineVersionTags;
          const strippedArtistCandidate = outsideBracketsNorm.replace(/^[\s\-—–/|｜:：]+|[\s\-—–/|｜:：]+$/g, '');
          const hasExplicitArtist =
            /[-\—–/|｜]/.test(cleaned) && effectiveLength(stripVersionSuffixes(strippedArtistCandidate)) >= 2;

          // Try full normalized inner first, and if inner has version suffix, also scan stripped base
          let gotHit = false;
          scanSegment(
            normInner,
            {
              bracketed: true,
              isWholeField: true,
              otherNorm: strippedArtistCandidate,
              hasExplicitArtistField: hasExplicitArtist,
              lineVersionTags: combinedTags,
              source: sourceSnippet,
              position: linePos,
            },
            (hit) => {
              gotHit = true;
              matchedSpansInLine.add(start);
              recordHit(hit);
            }
          );

          if (!gotHit) {
            const baseInner = stripVersionSuffixes(normInner);
            if (baseInner && baseInner !== normInner) {
              scanSegment(
                baseInner,
                {
                  bracketed: true,
                  isWholeField: true,
                  otherNorm: strippedArtistCandidate,
                  hasExplicitArtistField: hasExplicitArtist,
                  lineVersionTags: combinedTags,
                  source: sourceSnippet,
                  position: linePos,
                },
                (hit) => {
                  matchedSpansInLine.add(start);
                  recordHit(hit);
                }
              );
            }
          }
        }

        // Do not reinterpret a matched title as multiple fields (e.g. 《A / B》).
        const chunk = matchedSpansInLine.size
          ? cleaned.replace(BRACKET_TITLE_RE, (raw, _a, _b, _c, start) =>
              matchedSpansInLine.has(start) ? ' ' : raw).trim()
          : cleaned;
        if (!chunk || (matchedSpansInLine.size && /^[-—–/|｜]|[-—–/|｜]$/.test(chunk))) continue;
        const fields = splitStructuredFields(chunk);
        const spans: FieldSpan[] = [];

        if (fields.length > 1) {
          for (let fi = 0; fi < fields.length; fi++) {
            const rawField = stripNonVersionBrackets(fields[fi]);
            const normField = normalizeText(rawField);
            if (!normField) continue;
            const otherFields = fields
              .filter((_, idx) => idx !== fi)
              .map((f) => normalizeText(stripNonVersionBrackets(f)))
              .join(' ');
            const fieldTags = extractVersionTags(normField);
            const combinedTags =
              fieldTags.length > 0 ? Array.from(new Set([...lineVersionTags, ...fieldTags])) : lineVersionTags;

            spans.push({
              norm: normField,
              bracketed: false,
              isWholeField: true,
              otherNorm: otherFields,
              hasExplicitArtistField: effectiveLength(stripVersionSuffixes(otherFields)) >= 2,
              versionTags: combinedTags,
            });
          }
        } else {
          const rawField = stripNonVersionBrackets(chunk);
          const normField = normalizeText(rawField);
          if (normField) {
            spans.push({
              norm: normField,
              bracketed: false,
              isWholeField: true,
              otherNorm: '',
              hasExplicitArtistField: false,
              versionTags: lineVersionTags,
            });
          }
        }

        for (let si = 0; si < spans.length; si++) {
          const sp = spans[si];
          let fieldMatched = false;
          scanSegment(
            sp.norm,
            {
              bracketed: sp.bracketed,
              isWholeField: sp.isWholeField,
              otherNorm: sp.otherNorm,
              hasExplicitArtistField: sp.hasExplicitArtistField,
              lineVersionTags: sp.versionTags,
              source: sourceSnippet,
              position: linePos,
            },
            (hit) => {
              fieldMatched = true;
              recordHit(hit);
            }
          );

          // If field contains version suffix (e.g. "Love Story (Live)") and full string didn't match, try stripped base
          if (!fieldMatched) {
            const stripped = stripVersionSuffixes(sp.norm);
            if (stripped && stripped !== sp.norm) {
              scanSegment(
                stripped,
                {
                  bracketed: sp.bracketed,
                  isWholeField: sp.isWholeField,
                  otherNorm: sp.otherNorm,
                  hasExplicitArtistField: sp.hasExplicitArtistField,
                  lineVersionTags: sp.versionTags,
                  source: sourceSnippet,
                  position: linePos,
                },
                recordHit
              );
            }
          }
        }
      }
    }

    const exact = Array.from(exactMap.values()).sort((a, b) => a.position - b.position);
    const possible = Array.from(possibleMap.values()).sort((a, b) => a.position - b.position);

    const inputCount = Math.max(reliableEntries, exact.length);
    return { exact, possible, inputCount };
  }

  return { match };
}
