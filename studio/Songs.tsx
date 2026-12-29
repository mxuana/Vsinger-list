import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  CheckSquare,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { openDialogSafely, closeDialogSafely } from './dialog';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from '../shared/badges';
import { getStyleDotColor } from '../shared/styles';
import { getSongPrices, matchesPrice, priceFields, priceLabel, previewImport, songBadges, sortSongsByLength } from '../shared/songs';
import { isAsciiInitialsQuery, matchesPinyinSlots, toPinyinSlots } from '../shared/pinyin';
import type { BiliBadgeType, SongItem } from '../src/types';

const languages = { zh: '中文', ja: '日语', en: '英语' };
const pageSize = 100;
const chapterLimit = 80;
type Mode = SongItem | 'import' | 'batch' | 'add';
type ViewMode = 'all' | 'style';

export function Modal({
  title,
  children,
  close,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const dlg = ref.current;
    openDialogSafely(dlg);
    const target = dlg?.querySelector<HTMLElement>(
      '[data-autofocus], input:not([readonly]), textarea:not([readonly]), select'
    );
    target?.focus();
    return () => {
      closeDialogSafely(dlg);
      prev?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) close();
      }}
      onClick={(e) => {
        if (!locked && e.target === ref.current) close();
      }}
      aria-label={title}
    >
      <div className="modalInner">
        <div className="line">
          <h2>{title}</h2>
          {!locked && (
            <button type="button" className="btn ghost iconOnly" aria-label="关闭" onClick={close}>
              <X />
            </button>
          )}
        </div>
        {children}
      </div>
    </dialog>
  );
}

function SongForm({
  mode,
  songs,
  selected,
  close,
  save,
  onDelete,
}: {
  mode: Mode;
  songs: SongItem[];
  selected: Set<string>;
  close: () => void;
  save: (songs: SongItem[], summary?: string) => void;
  onDelete?: (id: string) => void;
}) {
  const edit = typeof mode === 'object' ? mode : undefined;
  const batch = mode === 'batch',
    importing = mode === 'import';
  const original = edit ? getSongPrices(edit) : [];
  // null is the batch-only "keep" state. An empty selection means free.
  const [badges, setBadges] = useState<BiliBadgeType[] | null>(() =>
    batch ? null : original.map((tag) => tag.type)
  );
  const [amount, setAmount] = useState(() =>
    original.find((tag) => tag.type === 'sc')?.label?.replace(/\D/g, '') ?? '30'
  );
  const [amountEdited, setAmountEdited] = useState(false);
  const [artistAction, setArtistAction] = useState<'keep' | 'set' | 'clear'>('keep');
  const [raw, setRaw] = useState('');
  const [formDirty, setFormDirty] = useState(false);
  const preview = useMemo(() => previewImport(raw, songs), [raw, songs]);
  const title = batch
    ? '批量修改已选的 ' + selected.size + ' 首歌'
    : importing
      ? '批量导入曲目'
      : edit
        ? '编辑曲目'
        : '新增曲目';
  const styles = Array.from(
    new Set([
      ...songs.map((s) => s.style),
      '温柔抒情',
      '流行热歌',
      '古风国风',
      '民谣故事',
      '日系 ACG',
      '欧美英文',
    ])
  );

  function safeClose() {
    if (formDirty && !confirm('表单内容尚未应用，确定关闭？')) return;
    close();
  }

  function submit(data: FormData) {
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const style = value('style');
    const patch: Partial<SongItem> = {};
    if (style) patch.style = style;
    if (badges) {
      Object.assign(patch, priceFields(badges.map((type) => ({
        type,
        label: type === 'sc'
          ? 'SC ¥' + Number(value('amount'))
          : original.find((tag) => tag.type === type)?.label || BILI_BADGE_META[type].name,
      }))));
    }
    if (value('new') !== 'keep') patch.isNew = value('new') === 'yes';
    if (value('featured') !== 'keep') patch.isFeatured = value('featured') === 'yes' ? true : undefined;
    if (batch) {
      const langVal = value('lang');
      if (langVal && langVal !== 'keep') patch.lang = langVal as SongItem['lang'];
      if (artistAction === 'clear') patch.artist = '';
      else if (artistAction === 'set') {
        const artistVal = value('artist');
        if (!artistVal) return;
        patch.artist = artistVal;
      }
      return save(
        songs.map((s) => {
          if (!selected.has(s.id)) return s;
          if (!badges) return { ...s, ...patch };
          const tags = getSongPrices(patch).map((tag) => {
            if (tag.type === 'sc' && amountEdited) return tag;
            const existing = getSongPrices(s).find((old) => old.type === tag.type);
            return existing?.label ? existing : tag;
          });
          return { ...s, ...patch, ...priceFields(tags) };
        }),
        '已批量修改 ' + selected.size + ' 首曲目'
      );
    }
    if (!style) return;
    if (importing)
      return save(
        [
          ...songs,
          ...preview.songs.map((s) => ({ ...s, id: crypto.randomUUID(), style, ...patch })),
        ],
        '已导入 ' + preview.songs.length + ' 首曲目到草稿'
      );
    if (!value('title')) return;
    const item: SongItem = {
      id: edit?.id ?? crypto.randomUUID(),
      title: value('title'),
      artist: value('artist'),
      lang: value('lang') as SongItem['lang'],
      style,
      ...patch,
    };
    save(edit ? songs.map((s) => (s.id === item.id ? item : s)) : [...songs, item]);
  }
  return (
    <Modal title={title} close={safeClose}>
      <form
        className="stack"
        onChange={() => setFormDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          submit(new FormData(e.currentTarget));
        }}
      >
        {importing ? (
          <>
            <label className="field">
              每行一首，歌名与原唱之间可用「 - 」或制表符分隔
              <textarea
                data-autofocus
                rows={5}
                value={raw}
                onChange={(e) => {
                  setRaw(e.target.value);
                  setFormDirty(true);
                }}
                placeholder="歌名 - 原唱 / 版本"
              />
            </label>
            <section className="wash">
              将添加 {preview.songs.length} 首 · 已跳过 {preview.skipped} 首重复歌曲
              {preview.invalid.length > 0 && (
                <p role="alert" className="loginError">
                  已忽略 {preview.invalid.length} 行无效内容（歌名和原唱各限 200 字）：
                  {preview.invalid.slice(0, 10).map(({ line, field }) =>
                    '第 ' + line + ' 行' + (field === 'title' ? '歌名' : '原唱')).join('、')}
                  {preview.invalid.length > 10 && '…'}
                </p>
              )}
              <div className="previewList">
                {preview.songs.map((s) => (
                  <div key={JSON.stringify([s.title, s.artist])}>
                    {s.title} · {s.artist || '—'} · {languages[s.lang]}
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : batch ? (
          <>
            <div className="formGrid">
              <label className="field">
                语言
                <select name="lang" defaultValue="keep">
                  <option value="keep">保持原样</option>
                  {Object.entries(languages).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                原唱 / 版本
                <select
                  value={artistAction}
                  onChange={(e) => {
                    setArtistAction(e.target.value as 'keep' | 'set' | 'clear');
                    setFormDirty(true);
                  }}
                >
                  <option value="keep">保持原样</option>
                  <option value="set">统一修改为…</option>
                  <option value="clear">清空原唱标注</option>
                </select>
              </label>
            </div>
            {artistAction === 'set' && (
              <label className="field">
                统一原唱 / 版本
                <input
                  name="artist"
                  data-autofocus
                  required
                  pattern=".*\S.*"
                  maxLength={200}
                  placeholder="请输入原唱或版本（如：周杰伦 / 戏腔版）"
                />
              </label>
            )}
          </>
        ) : (
          <>
            <label className="field">
              歌名
              <input
                name="title"
                data-autofocus
                maxLength={200}
                required
                pattern=".*\S.*"
                defaultValue={edit?.title}
              />
            </label>
            <div className="formGrid">
              <label className="field">
                原唱 / 版本
                <input name="artist" maxLength={200} defaultValue={edit?.artist} />
              </label>
              <label className="field">
                语言
                <select name="lang" defaultValue={edit?.lang}>
                  {Object.entries(languages).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}

        <div className="formGrid">
          <label className="field">
            风格
            <input
              list="styles"
              name="style"
              pattern=".*\S.*"
              maxLength={60}
              required={!batch}
              placeholder={batch ? '留空表示保持原样' : '输入或选择风格'}
              defaultValue={edit?.style ?? (batch ? '' : '温柔抒情')}
            />
          </label>
          <label className="field">
            近期新学
            <select name="new" defaultValue={batch ? 'keep' : edit && !edit.isNew ? 'no' : 'yes'}>
              {batch && <option value="keep">保持原样</option>}
              <option value="yes">标为新学</option>
              <option value="no">取消新学</option>
            </select>
          </label>
          <label className="field">
            代表作置顶
            <select
              name="featured"
              defaultValue={batch ? 'keep' : edit?.isFeatured ? 'yes' : 'no'}
            >
              {batch && <option value="keep">保持原样</option>}
              <option value="no">普通曲目</option>
              <option value="yes">标为代表作（置顶展示）</option>
            </select>
          </label>
        </div>
        <datalist id="styles">
          {styles.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </datalist>

        <div>
          <small>点歌礼物 · 可多选{batch && '（替换原有礼物）'}</small>
          <div className="row giftChoices" role="group" aria-label="点歌礼物">
            {batch && (
              <button type="button" className="btn sm" aria-pressed={badges === null}
                onClick={() => { setBadges(null); setFormDirty(true); }}>
                保持原样
              </button>
            )}
            <button type="button" className="btn sm" aria-pressed={badges?.length === 0}
              onClick={() => { setBadges([]); setFormDirty(true); }}>
              {batch ? '设为免费' : '免费'}
            </button>
            {ALL_BADGE_TYPES.map((type) => {
              const meta = BILI_BADGE_META[type];
              const active = badges?.includes(type) ?? false;
              return (
                <button
                  type="button"
                  key={type}
                  className="btn sm"
                  aria-pressed={active}
                  onClick={() => {
                    setBadges((prev) => prev?.includes(type)
                      ? prev.filter((t) => t !== type)
                      : [...(prev ?? []), type]);
                    setFormDirty(true);
                  }}
                >
                  <img src={meta.iconSrc} alt="" />
                  {meta.name}
                </button>
              );
            })}
          </div>
        </div>

        {badges?.includes('sc') && (
          <label className="field">
            SC 金额（元）{batch && !amountEdited && ' · 未修改时保留已有金额'}
            <input
              type="number"
              name="amount"
              required
              min={1}
              max={9999999}
              value={amount}
              onChange={(e) => { setAmountEdited(true); setAmount(e.target.value); }}
            />
          </label>
        )}

        <div className="modalFoot">
          {edit && onDelete ? (
            <button type="button" className="btn ghost danger sm" onClick={() => onDelete(edit.id)}>
              <Trash2 />
              删除此曲目
            </button>
          ) : (
            <span />
          )}
          <div className="row">
            <button type="button" className="btn sm" onClick={safeClose}>
              取消
            </button>
            <button className="btn primary" disabled={importing && !preview.songs.length}>
              {importing ? '导入预览曲目' : '应用到草稿'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function Songs({
  songs,
  accent,
  update,
  onDockHeight,
}: {
  songs: SongItem[];
  accent: string;
  update: (items: SongItem[], summary?: string, undoable?: boolean) => void;
  onDockHeight: (h: number) => void;
}) {
  const [q, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [lang, setLang] = useState(''),
    [styleFilter, setStyleFilter] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('all');
  const [selected, select] = useState(new Set<string>());
  const [batchMode, setBatchMode] = useState(false);
  const [dockMore, setDockMore] = useState(false);
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<Mode>();
  const [page, setPage] = useState(1);

  const anchorRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const scrollOnPageRef = useRef(false);

  const featuredCount = useMemo(() => songs.filter((s) => s.isFeatured).length, [songs]);
  const newCount = useMemo(() => songs.filter((s) => s.isNew).length, [songs]);
  const hasFreeSongs = useMemo(() => songs.some((s) => matchesPrice(s, 'free')), [songs]);
  const activeBadges = useMemo(() => songBadges(songs), [songs]);
  const styleCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of songs) map.set(s.style, (map.get(s.style) || 0) + 1);
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [songs]);

  // Auto-clear stale filters if songs changed and filter no longer matches any badge/style
  useEffect(() => {
    if (filter === 'free' && !hasFreeSongs) setFilter('');
    else if (filter === 'new' && newCount === 0) setFilter('');
    else if (filter === 'featured' && featuredCount === 0) setFilter('');
    else if (
      filter &&
      filter !== 'free' &&
      filter !== 'new' &&
      filter !== 'featured' &&
      !activeBadges.includes(filter as BiliBadgeType)
    ) {
      setFilter('');
    }
  }, [filter, newCount, featuredCount, activeBadges, hasFreeSongs]);

  useEffect(() => {
    if (styleFilter && !styleCounts.some(([st]) => st === styleFilter)) setStyleFilter('');
  }, [styleFilter, styleCounts]);

  // Keep selected set pruned to existing song IDs
  useEffect(() => {
    const valid = new Set(songs.map((s) => s.id));
    select((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [songs]);

  // Measure actual BatchDock height via ResizeObserver so pager/toast never collide
  useEffect(() => {
    const el = dockRef.current;
    if (!el || selected.size === 0) {
      onDockHeight(0);
      return;
    }
    const updateH = () => onDockHeight(Math.ceil(el.getBoundingClientRect().height));
    updateH();
    if (typeof ResizeObserver === 'undefined') return () => onDockHeight(0);
    const ro = new ResizeObserver(updateH);
    ro.observe(el);
    return () => {
      ro.disconnect();
      onDockHeight(0);
    };
  }, [selected.size, dockMore, onDockHeight]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const compact = needle.replace(/\s+/g, '');
    const tryPinyin = Boolean(compact) && isAsciiInitialsQuery(compact);
    return songs.filter((s) => {
      if (lang && lang !== s.lang) return false;
      if (styleFilter && styleFilter !== s.style) return false;
      if (filter) {
        if (filter === 'new' && !s.isNew) return false;
        if (filter === 'featured' && !s.isFeatured) return false;
        if (filter !== 'new' && filter !== 'featured' && !matchesPrice(s, filter)) return false;
      }
      if (!needle) return true;
      if ([s.title, s.artist, s.style].join(' ').toLowerCase().includes(needle)) return true;
      if (tryPinyin) {
        const titleSlots = toPinyinSlots(s.title);
        if (matchesPinyinSlots(titleSlots, compact)) return true;
        if (s.artist) {
          const artistSlots = toPinyinSlots(s.artist);
          if (
            matchesPinyinSlots(artistSlots, compact) ||
            matchesPinyinSlots([...titleSlots, ...artistSlots], compact)
          ) {
            return true;
          }
        }
      }
      return false;
    });
  }, [songs, lang, styleFilter, filter, q]);

  const styleGroups = useMemo(() => {
    const map = new Map<string, SongItem[]>();
    for (const s of list) {
      const arr = map.get(s.style) || [];
      arr.push(s);
      map.set(s.style, arr);
    }
    return Array.from(map.entries());
  }, [list]);

  const pages = Math.max(1, Math.ceil(list.length / pageSize)),
    current = Math.min(page, pages);
  const pageItems = list.slice((current - 1) * pageSize, current * pageSize);

  const visibleSelectedCount = useMemo(
    () => list.reduce((n, s) => n + (selected.has(s.id) ? 1 : 0), 0),
    [list, selected]
  );
  const hiddenSelectedCount = selected.size - visibleSelectedCount;
  const checkAll = list.length > 0 && visibleSelectedCount === list.length;
  const checkPage = pageItems.length > 0 && pageItems.every((s) => selected.has(s.id));
  const hasFilters = Boolean(q.trim() || lang || styleFilter || filter);
  const showChipBar = featuredCount > 0 || newCount > 0 || activeBadges.length > 0;

  function goPage(nextPage: number) {
    scrollOnPageRef.current = true;
    setPage(nextPage);
  }

  useEffect(() => {
    if (!scrollOnPageRef.current) return;
    scrollOnPageRef.current = false;
    const id = requestAnimationFrame(() => {
      anchorRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
    });
    return () => cancelAnimationFrame(id);
  }, [current]);
  function toggle(items: SongItem[], on: boolean) {
    select((prev) => {
      const next = new Set(prev);
      for (const s of items) on ? next.add(s.id) : next.delete(s.id);
      return next;
    });
  }
  function invertItems(items: SongItem[]) {
    const next = new Set(selected);
    for (const s of items) next.has(s.id) ? next.delete(s.id) : next.add(s.id);
    select(next);
  }
  function apply(items: SongItem[], summary?: string, undoable = Boolean(summary)) {
    update(sortSongsByLength(items), summary, undoable);
    select(new Set());
    setDockMore(false);
    setMode(undefined);
  }
  function quickPatch(patch: Partial<SongItem>, label: string) {
    const count = selected.size;
    apply(
      songs.map((s) => (selected.has(s.id) ? { ...s, ...patch } : s)),
      '已将 ' + count + ' 首曲目' + label,
      true
    );
  }
  function remove(ids: Set<string>) {
    if (confirm('从草稿移除 ' + ids.size + ' 首曲目？')) {
      apply(
        songs.filter((s) => !ids.has(s.id)),
        '已从草稿移除 ' + ids.size + ' 首曲目',
        true
      );
    }
  }
  function toggleBatchMode() {
    setBatchMode((prev) => {
      if (prev) {
        select(new Set());
        setDockMore(false);
      }
      return !prev;
    });
  }

  function renderSongRow(s: SongItem) {
    const prices = getSongPrices(s);
    const isSelected = selected.has(s.id);
    const dotColor = getStyleDotColor(s.style, accent);
    const giftLabel = priceLabel(s);
    const gifts = prices.map((tag) => {
      const badge = BILI_BADGE_META[tag.type];
      return (
        <span key={tag.type} className="gift" title={giftLabel}
          style={{ color: badge.color, background: badge.bgTint }}>
          <img alt={badge.name} src={badge.iconSrc} />
          {tag.type === 'sc' && tag.label}
        </span>
      );
    });
    const mobileMetaText = [s.artist, s.style].filter(Boolean).join(' · ') || languages[s.lang];
    return (
      <button
        type="button"
        className={'track' + (isSelected ? ' selected' : '') + (batchMode ? ' batchItem' : '')}
        aria-pressed={batchMode ? isSelected : undefined}
        key={s.id}
        onClick={() => (batchMode ? toggle([s], !isSelected) : setMode(s))}
      >
        <div className="trackMain">
          {batchMode ? (
            <span className="checkDot" aria-hidden="true">
              {isSelected && <Check />}
            </span>
          ) : (
            <span className="jewel" style={{ backgroundColor: dotColor }} aria-hidden="true" />
          )}
          <div className="trackBody">
            <span className={'trackName' + (s.artist ? '' : ' full')} title={s.title}>
              {s.title}
            </span>
            {s.artist && (
              <span className="trackArtist desktopOnly" title={s.artist}>
                {s.artist}
              </span>
            )}
          </div>
          <div className="trackRight desktopOnly">
            {s.isFeatured && (
              <span className="featuredPill" title="代表作置顶">
                <Star />
                代表作
              </span>
            )}
            {s.isNew && (
              <span className="newPill" title="近期新学">
                <i />
                新学
              </span>
            )}
            {gifts}
            {!batchMode && !prices.length && !s.isNew && !s.isFeatured && <span className="editHint">编辑</span>}
          </div>
        </div>

        {/* Dedicated 2nd line on mobile so title is never crushed */}
        <div className="mobileSub">
          <span className="mobileMeta">{mobileMetaText}</span>
          <span className="mobileBadges">
            {s.isFeatured && (
              <span className="featuredPill">
                <Star />
                代表作
              </span>
            )}
            {s.isNew && (
              <span className="newPill">
                <i />
                新学
              </span>
            )}
            {gifts}
          </span>
        </div>
      </button>
    );
  }

  return (
    <div ref={anchorRef} style={{ scrollMarginTop: 56 }}>
      <div className="songsTop">
        <div className="songsTitleGroup">
          <h2>
            曲目收藏 <small>{songs.length}</small>
          </h2>
          {hasFilters && (
            <span className="matchBadge">
              匹配 {list.length} / {songs.length}
            </span>
          )}
          <div className="segSwitch" role="group" aria-label="视图切换">
            <button type="button" aria-pressed={viewMode === 'all'} onClick={() => setViewMode('all')}>
              全部
            </button>
            <button type="button" aria-pressed={viewMode === 'style'} onClick={() => setViewMode('style')}>
              按风格
            </button>
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn sm" aria-pressed={batchMode} onClick={toggleBatchMode}>
            <CheckSquare />
            {batchMode ? '完成批量' : '批量修改'}
          </button>
          <button type="button" className="btn sm" onClick={() => setMode('import')}>
            <Upload />
            批量导入
          </button>
          <button type="button" className="btn primary sm" onClick={() => setMode('add')}>
            <Plus />
            新增曲目
          </button>
        </div>
      </div>

      <div className="filterRow">
        <div className="searchBox">
          <Search />
          <input
            type="search"
            placeholder="搜歌名 / 原唱 / 风格"
            value={q}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
          {q && (
            <button
              type="button"
              className="btn ghost iconOnly"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
            >
              <X />
            </button>
          )}
        </div>

        <select
          aria-label="筛选风格"
          value={styleFilter}
          onChange={(e) => {
            setStyleFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">全部风格</option>
          {styleCounts.map(([st, count]) => (
            <option key={st} value={st}>
              {st} ({count})
            </option>
          ))}
        </select>

        <select
          aria-label="筛选语言"
          value={lang}
          onChange={(e) => {
            setLang(e.target.value);
            setPage(1);
          }}
        >
          <option value="">全部语言</option>
          {Object.entries(languages).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {showChipBar && (
        <div className="chipBar">
          {featuredCount > 0 && (
            <button
              type="button"
              className={'filterChip featuredChip' + (filter === 'featured' ? ' active' : filter ? ' dim' : '')}
              onClick={() => {
                setFilter(filter === 'featured' ? '' : 'featured');
                setPage(1);
              }}
            >
              <Star style={{ width: 12, height: 12, fill: 'currentColor' }} />
              <span>代表作</span>
              <span>{featuredCount}</span>
            </button>
          )}
          {newCount > 0 && (
            <button
              type="button"
              className={'filterChip newChip' + (filter === 'new' ? ' active' : filter ? ' dim' : '')}
              onClick={() => {
                setFilter(filter === 'new' ? '' : 'new');
                setPage(1);
              }}
            >
              <Sparkles style={{ width: 12, height: 12 }} />
              <span>近期新学</span>
              <span>{newCount}</span>
            </button>
          )}
          {hasFreeSongs && (
            <button
              type="button"
              className={'filterChip' + (filter === 'free' ? ' active' : filter ? ' dim' : '')}
              onClick={() => {
                setFilter(filter === 'free' ? '' : 'free');
                setPage(1);
              }}
            >
              免费可点
            </button>
          )}
          {activeBadges.map((t) => {
            const meta = BILI_BADGE_META[t];
            const active = filter === t;
            return (
              <button
                key={t}
                type="button"
                className={'filterChip' + (filter && !active ? ' dim' : '')}
                style={{
                  color: meta.color,
                  background: active ? meta.bgTint : 'rgba(255,255,255,0.82)',
                  boxShadow: active ? `inset 0 0 0 1.5px ${meta.color}` : undefined,
                }}
                onClick={() => {
                  setFilter(active ? '' : t);
                  setPage(1);
                }}
              >
                <img src={meta.iconSrc} alt="" />
                <span>{meta.name}</span>
              </button>
            );
          })}
          {filter && (
            <button type="button" className="btn ghost sm" onClick={() => setFilter('')}>
              <X style={{ width: 13, height: 13 }} />
              重置
            </button>
          )}
        </div>
      )}

      {batchMode && (
        <div className="batchRibbon">
          <span>点选任意曲目即可多选</span>
          <div className="row">
            {viewMode === 'all' && (
              <>
                <button type="button" className="btn sm" onClick={() => toggle(pageItems, !checkPage)}>
                  {checkPage ? '取消本页' : '全选本页'}
                </button>
                <button type="button" className="btn sm" onClick={() => invertItems(pageItems)}>
                  反选本页
                </button>
              </>
            )}
            <button type="button" className="btn sm" onClick={() => toggle(list, !checkAll)}>
              {checkAll ? '取消本筛选' : '全选筛选 · ' + list.length + ' 首'}
            </button>
          </div>
        </div>
      )}

      {!list.length ? (
        <p style={{ textAlign: 'center', padding: '44px 0' }}>{songs.length ? '没有找到匹配的曲目，换个关键词或重置筛选试试' : '还没有曲目，点击新增或批量导入'}</p>
      ) : viewMode === 'all' ? (
        <>
          <div className={'trackGrid' + (batchMode ? ' singleCol' : '')}>
            {pageItems.map(renderSongRow)}
          </div>
          {pages > 1 && (
            <div className="pager">
              <button type="button" className="btn sm" disabled={current <= 1} onClick={() => goPage(current - 1)}>
                上一页
              </button>
              <span>
                第 {current} / {pages} 页
              </span>
              <button
                type="button"
                className="btn sm"
                disabled={current >= pages}
                onClick={() => goPage(current + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      ) : (
        <div>
          {styleGroups.map(([styleName, groupSongs]) => {
            const dotColor = getStyleDotColor(styleName, accent);
            const groupSelected = groupSongs.every((s) => selected.has(s.id));
            const expanded = expandedChapters.has(styleName);
            const shown = expanded ? groupSongs : groupSongs.slice(0, chapterLimit);
            return (
              <section className="chapter" key={styleName}>
                <div className="chapterHead">
                  <div className="chapterTitle">
                    <span className="jewel" style={{ backgroundColor: dotColor, opacity: 1 }} />
                    <h3>{styleName}</h3>
                    <span className="chapterMeta">{groupSongs.length} 首</span>
                  </div>
                  {batchMode && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => toggle(groupSongs, !groupSelected)}
                    >
                      {groupSelected ? '取消本组' : '选择本组 ' + groupSongs.length + ' 首'}
                    </button>
                  )}
                </div>
                <div className={'trackGrid' + (batchMode ? ' singleCol' : '')}>
                  {shown.map(renderSongRow)}
                </div>
                {!expanded && groupSongs.length > chapterLimit && (
                  <div style={{ textAlign: 'center', marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setExpandedChapters((prev) => new Set(prev).add(styleName))}
                    >
                      展开其余 {groupSongs.length - chapterLimit} 首「{styleName}」
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {selected.size > 0 && (
        <div ref={dockRef} className="batchDock" role="region" aria-label="批量修改工具栏">
          <div className="batchInfo">
            <span className="batchCount">已选 {selected.size} 首</span>
            {hiddenSelectedCount > 0 && (
              <span className="batchHiddenNote">（含 {hiddenSelectedCount} 首不在当前筛选）</span>
            )}
          </div>

          <div className="desktopBatchActions">
            <button type="button" className="btn primary sm" onClick={() => setMode('batch')}>
              批量改档位 / 风格 / 语言
            </button>
            <button type="button" className="btn sm" onClick={() => quickPatch(priceFields([]), '设为免费')}>
              设免费
            </button>
            <button type="button" className="btn sm" onClick={() => quickPatch({ isNew: true }, '标为新学')}>
              标新学
            </button>
            <button type="button" className="btn sm" onClick={() => quickPatch({ isFeatured: true }, '设为代表作')}>
              标代表作
            </button>
            <button type="button" className="btn danger sm" onClick={() => remove(selected)}>
              批量删除
            </button>
            <button type="button" className="btn ghost sm" onClick={() => select(new Set())}>
              清空全部
            </button>
          </div>

          <div className="mobileBatchActions">
            <button type="button" className="btn primary sm" onClick={() => setMode('batch')}>
              批量修改
            </button>
            <div className="menuWrap">
              <button
                type="button"
                className="btn sm iconOnly"
                aria-label="更多批量操作"
                aria-expanded={dockMore}
                onClick={() => setDockMore((v) => !v)}
              >
                <MoreHorizontal />
              </button>
              {dockMore && (
                <div className="popMenu up">
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => quickPatch(priceFields([]), '设为免费')}
                  >
                    一键设免费
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => quickPatch({ isNew: true }, '标为新学')}
                  >
                    标为新学
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => quickPatch({ isFeatured: true }, '设为代表作')}
                  >
                    设为代表作
                  </button>
                  <button
                    type="button"
                    className="btn ghost danger sm"
                    onClick={() => remove(selected)}
                  >
                    批量删除 {selected.size} 首
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn ghost sm iconOnly"
              aria-label="清空全部选择"
              onClick={() => {
                select(new Set());
                setDockMore(false);
              }}
            >
              <X />
            </button>
          </div>
        </div>
      )}

      {mode && (
        <SongForm
          mode={mode}
          songs={songs}
          selected={selected}
          close={() => setMode(undefined)}
          save={apply}
          onDelete={(id) => remove(new Set([id]))}
        />
      )}
    </div>
  );
}
