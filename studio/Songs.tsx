import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Plus, Search, Sparkles, Trash2, Upload, X, Pencil } from 'lucide-react';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from '../shared/badges';
import { previewImport, sortSongsByLength } from '../shared/songs';
import type { BiliBadgeType, SongItem } from '../src/types';

const languages = { zh: '中文', ja: '日语', en: '英语' };
const pageSize = 50;
type Mode = SongItem | 'import' | 'batch' | 'add';

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="line">
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {children}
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
  const [raw, setRaw] = useState('');
  const preview = useMemo(() => previewImport(raw, songs), [raw, songs]);
  const title = batch
    ? '调整已选的 ' + selected.size + ' 首歌'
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
    if (batch) return save(songs.map((s) => (selected.has(s.id) ? { ...s, ...patch } : s)));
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
        ) : (
          !batch && (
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
            </>
          )
        )}
        <label>
          风格
          <input
            list="styles"
            name="style"
            maxLength={60}
            required={!batch}
            placeholder={batch ? '保持原样' : '输入或选择风格'}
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
  const checkAll = list.length > 0 && list.every((s) => selected.has(s.id));
  function toggle(items: SongItem[], on: boolean) {
    const next = new Set(selected);
    for (const s of items) on ? next.add(s.id) : next.delete(s.id);
    select(next);
  }
  function apply(items: SongItem[]) {
    update(sortSongsByLength(items));
    select(new Set());
    setMode(undefined);
  }
  function remove(ids: Set<string>) {
    if (confirm('从草稿移除 ' + ids.size + ' 首曲目？')) apply(songs.filter((s) => !ids.has(s.id)));
  }
  return (
    <>
      <div className="line">
        <h2>
          曲目收藏 <small>{songs.length}</small>
        </h2>
        <div className="row">
          <button onClick={() => setMode('import')}>
            <Upload />
            批量导入
          </button>
          <button className="primary" onClick={() => setMode('add')}>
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
        <label className="row">
          <input type="checkbox" checked={checkAll} onChange={(e) => toggle(list, e.target.checked)} />
          全选结果 · {list.length} 首
        </label>
        {selected.size > 0 ? (
          <div className="row">
            <button onClick={() => select(new Set())}>清空选择</button>
            <button onClick={() => setMode('batch')}>修改 {selected.size} 首</button>
            <button className="danger" onClick={() => remove(selected)}>
              删除 {selected.size} 首
            </button>
          </div>
        ) : (
          <small>按中、日、英及有效长度自动排列</small>
        )}
      </div>
      {list.slice((current - 1) * pageSize, current * pageSize).map((s) => {
        const badge = s.price && BILI_BADGE_META[s.price.type];
        return (
          <div className="track" key={s.id}>
            <input
              type="checkbox"
              aria-label={'选择' + s.title}
              checked={selected.has(s.id)}
              onChange={(e) => toggle([s], e.target.checked)}
            />
            <div className="trackName">
              <strong>{s.title}</strong>
              {s.isNew && <Sparkles />}
              <small>
                {s.artist || '—'} · {languages[s.lang]} · {s.style}
              </small>
            </div>
            {badge && (
              <span className="gift" style={{ color: badge.color, background: badge.bgTint }}>
                <img alt="" src={badge.iconSrc} />
                {s.price?.label || badge.name}
              </span>
            )}
            <button aria-label={'编辑' + s.title} onClick={() => setMode(s)}>
              <Pencil />
            </button>
            <button className="danger" aria-label={'删除' + s.title} onClick={() => remove(new Set([s.id]))}>
              <Trash2 />
            </button>
          </div>
        );
      })}
      {!list.length && <p>这里还没有曲目，试试新增歌曲或调整筛选。</p>}
      {pages > 1 && (
        <div className="row pager">
          <button disabled={current <= 1} onClick={() => setPage(current - 1)}>
            上一页
          </button>
          {current} / {pages}
          <button disabled={current >= pages} onClick={() => setPage(current + 1)}>
            下一页
          </button>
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
