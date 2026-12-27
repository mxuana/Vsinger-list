import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckSquare, Plus, Search, Sparkles, Trash2, Upload, X, Pencil } from 'lucide-react';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from '../shared/badges';
import { previewImport, sortSongsByLength } from '../shared/songs';
import type { BiliBadgeType, SongItem } from '../src/types';

const languages = { zh: '中文', ja: '日语', en: '英语' };
const pageSize = 100;
type Mode = SongItem | 'import' | 'batch' | 'add';

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={title}
    >
      <div className="modalInner">
        <div className="line">
          <h2>{title}</h2>
          <button type="button" aria-label="关闭" onClick={close}>
            <X />
          </button>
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
}: {
  mode: Mode;
  songs: SongItem[];
  selected: Set<string>;
  close: () => void;
  save: (songs: SongItem[]) => void;
}) {
  const edit = typeof mode === 'object' ? mode : undefined;
  const batch = mode === 'batch',
    importing = mode === 'import';
  const [badge, setBadge] = useState<string>(edit?.price?.type ?? (batch ? 'keep' : ''));
  const [artistAction, setArtistAction] = useState<'keep' | 'set' | 'clear'>('keep');
  const [raw, setRaw] = useState('');
  const preview = useMemo(() => previewImport(raw, songs), [raw, songs]);
  const title = batch
    ? '批量修改已选的 ' + selected.size + ' 首歌'
    : importing
      ? '批量导入'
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
  function submit(data: FormData) {
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const style = value('style');
    const patch: Partial<SongItem> = {};
    if (style) patch.style = style;
    if (badge !== 'keep')
      patch.price = badge
        ? {
            type: badge as BiliBadgeType,
            label:
              badge === 'sc'
                ? 'SC ¥' + Number(value('amount'))
                : BILI_BADGE_META[badge as BiliBadgeType].name,
          }
        : undefined;
    if (value('new') !== 'keep') patch.isNew = value('new') === 'yes';
    if (batch) {
      const langVal = value('lang');
      if (langVal && langVal !== 'keep') patch.lang = langVal as SongItem['lang'];
      if (artistAction === 'clear') patch.artist = '';
      else if (artistAction === 'set') patch.artist = value('artist');
      return save(songs.map((s) => (selected.has(s.id) ? { ...s, ...patch } : s)));
    }
    if (!style) return;
    if (importing)
      return save([
        ...songs,
        ...preview.songs.map((s) => ({ ...s, id: crypto.randomUUID(), style, ...patch })),
      ]);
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
    <Modal title={title} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(new FormData(e.currentTarget));
        }}
      >
        {importing ? (
          <>
            <label>
              每行一首，可用逗号、顿号或分号分隔
              <textarea
                autoFocus
                rows={5}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="歌名 - 原唱 / 版本"
              />
            </label>
            <section className="wash">
              将添加 {preview.songs.length} 首 · 已跳过 {preview.skipped} 首同名歌曲
              <div className="preview">
                {preview.songs.map((s) => (
                  <div key={s.title}>
                    {s.title} · {s.artist || '—'} · {languages[s.lang]}
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : batch ? (
          <>
            <div className="grid">
              <label>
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
              <label>
                原唱 / 版本
                <select
                  value={artistAction}
                  onChange={(e) => setArtistAction(e.target.value as 'keep' | 'set' | 'clear')}
                >
                  <option value="keep">保持原样</option>
                  <option value="set">统一修改为…</option>
                  <option value="clear">清空原唱标注</option>
                </select>
              </label>
            </div>
            {artistAction === 'set' && (
              <label>
                统一原唱 / 版本
                <input name="artist" maxLength={200} placeholder="例如：周杰伦 / 戏腔版" />
              </label>
            )}
          </>
        ) : (
          <>
            <label>
              歌名
              <input
                name="title"
                autoFocus
                maxLength={200}
                required
                pattern=".*\S.*"
                defaultValue={edit?.title}
              />
            </label>
            <div className="grid">
              <label>
                原唱 / 版本
                <input name="artist" maxLength={200} defaultValue={edit?.artist} />
              </label>
              <label>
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
        <label>
          风格
          <input
            list="styles"
            name="style"
            maxLength={60}
            required={!batch}
            placeholder={batch ? '留空表示保持原样' : '输入或选择风格'}
            defaultValue={edit?.style ?? (batch ? '' : '温柔抒情')}
          />
        </label>
        <datalist id="styles">
          {styles.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </datalist>
        <div>点歌礼物</div>
        <div className="row">
          {[...(batch ? ['keep'] : []), '', ...ALL_BADGE_TYPES].map((k) => {
            const meta = BILI_BADGE_META[k as BiliBadgeType];
            return (
              <button type="button" key={k} aria-pressed={k === badge} onClick={() => setBadge(k)}>
                {meta && <img src={meta.iconSrc} alt="" />}
                {meta?.name ?? (k ? '保持原样' : '免费')}
              </button>
            );
          })}
        </div>
        {badge === 'sc' && (
          <label>
            SC 金额（元）
            <input
              type="number"
              name="amount"
              required
              min={1}
              max={9999999}
              defaultValue={edit?.price?.type === 'sc' ? edit.price.label?.replace(/\D/g, '') : '30'}
            />
          </label>
        )}
        <label>
          近期新学
          <select name="new" defaultValue={batch ? 'keep' : edit && !edit.isNew ? 'no' : 'yes'}>
            {batch && <option value="keep">保持原样</option>}
            <option value="yes">标为新学</option>
            <option value="no">取消新学</option>
          </select>
        </label>
        <button className="primary" disabled={importing && !preview.songs.length}>
          {importing ? '导入预览曲目' : '应用到草稿'}
        </button>
      </form>
    </Modal>
  );
}

export function Songs({ songs, update }: { songs: SongItem[]; update: (items: SongItem[]) => void }) {
  const [q, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [lang, setLang] = useState('');
  const [selected, select] = useState(new Set<string>());
  const [batchMode, setBatchMode] = useState(false);
  const [mode, setMode] = useState<Mode>();
  const [page, setPage] = useState(1);

  const list = songs.filter(
    (s) =>
      (!lang || lang === s.lang) &&
      (!filter || (filter === 'new' ? s.isNew : (s.price?.type ?? 'free') === filter)) &&
      [s.title, s.artist, s.style].join(' ').toLowerCase().includes(q.trim().toLowerCase())
  );
  const pages = Math.max(1, Math.ceil(list.length / pageSize)),
    current = Math.min(page, pages);
  const pageItems = list.slice((current - 1) * pageSize, current * pageSize);
  const checkAll = list.length > 0 && list.every((s) => selected.has(s.id));
  const checkPage = pageItems.length > 0 && pageItems.every((s) => selected.has(s.id));

  function toggle(items: SongItem[], on: boolean) {
    const next = new Set(selected);
    for (const s of items) on ? next.add(s.id) : next.delete(s.id);
    select(next);
  }
  function invertPage() {
    const next = new Set(selected);
    for (const s of pageItems) next.has(s.id) ? next.delete(s.id) : next.add(s.id);
    select(next);
  }
  function apply(items: SongItem[]) {
    update(sortSongsByLength(items));
    select(new Set());
    setMode(undefined);
  }
  function quickPatch(patch: Partial<SongItem>) {
    apply(songs.map((s) => (selected.has(s.id) ? { ...s, ...patch } : s)));
  }
  function remove(ids: Set<string>) {
    if (confirm('从草稿移除 ' + ids.size + ' 首曲目？')) apply(songs.filter((s) => !ids.has(s.id)));
  }
  function toggleBatchMode() {
    setBatchMode((prev) => {
      if (prev) select(new Set());
      return !prev;
    });
  }

  return (
    <>
      <div className="line">
        <h2>
          曲目收藏 <small>{songs.length}</small>
        </h2>
        <div className="row">
          <button type="button" aria-pressed={batchMode} onClick={toggleBatchMode}>
            <CheckSquare />
            {batchMode ? '退出批量' : '批量修改'}
          </button>
          <button type="button" onClick={() => setMode('import')}>
            <Upload />
            批量导入
          </button>
          <button type="button" className="primary" onClick={() => setMode('add')}>
            <Plus />
            新增曲目
          </button>
        </div>
      </div>

      <div className="row filters">
        <div className="search">
          <Search />
          <input
            type="search"
            placeholder="搜索歌名、原唱或风格"
            value={q}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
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
        <select
          aria-label="筛选档位"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">全部曲目</option>
          <option value="new">近期新学</option>
          <option value="free">免费</option>
          {ALL_BADGE_TYPES.map((k) => (
            <option key={k} value={k}>
              {BILI_BADGE_META[k].name}
            </option>
          ))}
        </select>
      </div>

      <div className="line wash">
        <div className="row">
          <label className="row">
            <input type="checkbox" checked={checkAll} onChange={(e) => toggle(list, e.target.checked)} />
            全选筛选 · {list.length} 首
          </label>
          {(batchMode || selected.size > 0) && (
            <>
              <button type="button" className="chipBtn" onClick={() => toggle(pageItems, !checkPage)}>
                {checkPage ? '取消本页' : '全选本页'}
              </button>
              <button type="button" className="chipBtn" onClick={invertPage}>
                反选本页
              </button>
            </>
          )}
        </div>
        {selected.size > 0 ? (
          <div className="row">
            <button type="button" className="chipBtn" onClick={() => select(new Set())}>
              清空选择
            </button>
            <button type="button" className="primary chipBtn" onClick={() => setMode('batch')}>
              批量修改 {selected.size} 首
            </button>
            <button type="button" className="danger chipBtn" onClick={() => remove(selected)}>
              删除 {selected.size} 首
            </button>
          </div>
        ) : (
          <small>
            {batchMode
              ? '点击任意曲目卡片即可快速勾选，支持批量改档位、风格、语言、新学与删除'
              : '按中、日、英及有效长度自动排列 · 点右上角「批量修改」或勾选复选框即可批量编辑'}
          </small>
        )}
      </div>

      <div className="trackGrid">
        {pageItems.map((s) => {
          const badge = s.price && BILI_BADGE_META[s.price.type];
          const isSelected = selected.has(s.id);
          const metaParts = [s.artist, s.style, s.lang !== 'zh' ? languages[s.lang] : ''].filter(Boolean);
          return (
            <div
              className={'track' + (isSelected ? ' selected' : '') + (batchMode ? ' selectable' : '')}
              key={s.id}
              onClick={batchMode ? () => toggle([s], !isSelected) : undefined}
            >
              <div className="trackHead">
                <input
                  type="checkbox"
                  aria-label={'选择' + s.title}
                  checked={isSelected}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => toggle([s], e.target.checked)}
                />
                <div className="trackTitle" title={s.title}>
                  <strong>{s.title}</strong>
                  {s.isNew && <Sparkles aria-label="新学" />}
                </div>
                {!batchMode && (
                  <div className="trackActions">
                    <button
                      type="button"
                      aria-label={'编辑' + s.title}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMode(s);
                      }}
                    >
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      className="danger"
                      aria-label={'删除' + s.title}
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(new Set([s.id]));
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                )}
              </div>
              <div className="trackFoot">
                <small title={metaParts.join(' · ')}>{metaParts.join(' · ') || languages[s.lang]}</small>
                {badge && (
                  <span className="gift" style={{ color: badge.color, background: badge.bgTint }}>
                    <img alt="" src={badge.iconSrc} />
                    <span>{s.price?.label || badge.name}</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!list.length && <p>这里还没有曲目，试试新增歌曲或调整筛选。</p>}

      {pages > 1 && (
        <div className="row pager">
          <button type="button" disabled={current <= 1} onClick={() => setPage(current - 1)}>
            上一页
          </button>
          <span>
            {current} / {pages}
          </span>
          <button type="button" disabled={current >= pages} onClick={() => setPage(current + 1)}>
            下一页
          </button>
        </div>
      )}

      {selected.size > 0 && (
        <div className="batchDock" role="region" aria-label="批量修改工具栏">
          <strong className="batchCount">已选 {selected.size} 首</strong>
          <div className="row">
            <button type="button" className="primary chipBtn" onClick={() => setMode('batch')}>
              批量改档位 / 风格 / 语言
            </button>
            <button type="button" className="chipBtn" onClick={() => quickPatch({ price: undefined })}>
              一键设免费
            </button>
            <button type="button" className="chipBtn" onClick={() => quickPatch({ isNew: true })}>
              标为新学
            </button>
            <button type="button" className="danger chipBtn" onClick={() => remove(selected)}>
              批量删除
            </button>
            <button type="button" className="chipBtn" onClick={() => select(new Set())}>
              取消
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
        />
      )}
    </>
  );
}
