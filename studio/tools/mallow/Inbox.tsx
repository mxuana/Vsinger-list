import { useEffect, useRef, useState } from 'react';
import { Download, MailOpen } from 'lucide-react';
import type { Box, Letter } from '../../../shared/mallow';
import { closeModalDialog, openModalDialog } from '../../../src/utils/dialog';
import { useWakeLock } from '../useWakeLock';
import { downloadLetter, signature } from './letterCanvas';
import type { RequestBox, ToolProps } from './MallowTool';

const message = (error: unknown) => error instanceof Error ? error.message : '请稍后再试';

interface Props extends Pick<ToolProps, 'singer' | 'requestAvatar'> {
  box: Box;
  api: RequestBox;
  update: (box: Box) => void;
  reload: () => void;
  disabled: boolean;
}
type Page = { letters: Letter[]; more: boolean; rev: number };
const filters = { all: '全部', unread: '未读', featured: '精选', read: '已读', archived: '归档' };
const actions = {
  read: '标为已读', unread: '标为未读', feature: '精选', unfeature: '取消精选',
  archive: '归档', unarchive: '取消归档', delete: '永久删除',
};
type Action = keyof typeof actions;
const flags: Record<Exclude<Action, 'delete'>, Partial<Letter>> = {
  read: { is_read: 1 }, unread: { is_read: 0 }, feature: { featured: 1 }, unfeature: { featured: 0 },
  archive: { archived: 1 }, unarchive: { archived: 0 },
};

function matches(row: Letter, filter: string) {
  switch (filter) {
    case 'read': return row.is_read;
    case 'unread': return !row.is_read;
    case 'featured': return row.featured;
    case 'archived': return row.archived;
    case 'picks': return row.featured && !row.archived;
    default: return true;
  }
}

function received(row: Letter) {
  const days = Math.ceil((row.expires_at * 1000 - Date.now()) / 86400000);
  return new Date(row.created_at * 1000).toLocaleString('zh-CN') + ' 收到 · ' + days + ' 天后自动删除';
}

type Controls = {
  act: (action: Action, rows: Letter[]) => void;
  download: (row: Letter) => void;
  busy: boolean;
};

function LetterActions({ row, act, download, busy }: Controls & { row: Letter }) {
  const options: Action[] = [row.is_read ? 'unread' : 'read', row.featured ? 'unfeature' : 'feature',
    row.archived ? 'unarchive' : 'archive'];
  return <>
    {options.map(action => <button key={action} className="btn sm" disabled={busy}
      onClick={() => act(action, [row])}>{actions[action]}</button>)}
    <button className="btn sm primary" disabled={busy} onClick={() => download(row)}><Download aria-hidden="true" />导出图片</button>
  </>;
}

function Preview({ title, rows, index, setIndex, picks, switchScope, more, nextPage, close, error, ...controls }:
  Controls & {
    title: string; rows: Letter[]; index: number; setIndex: (i: number) => void; picks: boolean;
    switchScope: () => void; more: boolean; nextPage: () => void; close: () => void; error: string;
  }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(24);
  const wake = useWakeLock();
  const row = rows[index];
  const prev = () => { if (index > 0) setIndex(index - 1); };
  const next = () => {
    if (index + 1 < rows.length) setIndex(index + 1);
    else if (more && !controls.busy) nextPage();
  };
  useEffect(() => {
    const el = dialog.current;
    openModalDialog(el);
    return () => closeModalDialog(el);
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return <dialog ref={dialog} className="mallowReader" aria-label="预览读信"
    onCancel={close} onClick={e => { if (e.target === dialog.current) close(); }}>
    <div className="readerLayout">
      <div className="line readerHeader">
        <MailOpen aria-hidden="true" />
        <strong>{title}</strong>
        <button className="btn sm" onClick={close}>关闭</button>
      </div>
      <div className="line readerTools">
        <div className="row readerScope">
          <button className="btn sm" aria-pressed={!picks} disabled={controls.busy || !picks} onClick={switchScope}>当前列表</button>
          <button className="btn sm" aria-pressed={picks} disabled={controls.busy || picks} onClick={switchScope}>仅精选未归档</button>
        </div>
        <div className="row">
          <button className="btn sm" aria-label="减小字号" disabled={size <= 16} onClick={() => setSize(size - 2)}>A−</button>
          <button className="btn sm" aria-label="增大字号" disabled={size >= 48} onClick={() => setSize(size + 2)}>A+</button>
          <button className="btn sm" aria-pressed={wake.active} onClick={() => void (wake.active ? wake.release() : wake.acquire())}>
            {wake.active ? '常亮中' : '防熄屏'}</button>
        </div>
      </div>
      {wake.message && <small>{wake.message}</small>}
      {error && <small role="alert">{error}</small>}
      <div className="readerBody" tabIndex={0} key={row?.id} style={{ fontSize: size }}>
        {row ? row.body : controls.busy ? '正在取信…' : '这个范围还没有来信'}
      </div>
      {row && <>
        <div className="line readerSignature"><b>—— {signature(row)}</b><small>{received(row)}</small></div>
        <div className="row readerActions"><LetterActions row={row} {...controls} /></div>
      </>}
      <div className="line readerPager">
        <button className="btn sm" disabled={index <= 0} onClick={prev}>← 上一封</button>
        <small>{row ? index + 1 : 0} / {rows.length}{more ? '+' : ''}</small>
        <button className="btn sm" disabled={index + 1 >= rows.length && (!more || controls.busy)} onClick={next}>下一封 →</button>
      </div>
    </div>
  </dialog>;
}

export function Inbox({ singer, requestAvatar, api, box, update, reload, disabled }: Props) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [picks, setPicks] = useState(false);
  const [index, setIndex] = useState<number>();
  const [selected, setSelected] = useState<number[]>([]);
  const [rows, setRows] = useState<Letter[]>([]);
  const [more, setMore] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState(0);
  const [advance, setAdvance] = useState(false);
  const busy = working || disabled;
  const path = '/' + box.id + '/letters';
  const scope = picks ? 'picks' : filter;
  const chosen = rows.filter(row => selected.includes(row.id));

  function resetPage() {
    setCursor(0);
    setRows([]);
    setMore(false);
    setSelected([]);
    setAdvance(false);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams({ filter: scope, q: picks ? '' : query });
    if (cursor) params.set('before', String(cursor));
    setWorking(true);
    setError('');
    void api<Page>(path + '?' + params, undefined, signal).then(page => {
      if (signal.aborted) return;
      if (page.rev !== box.rev) throw new Error('活动已在其他设备上更新，请刷新');
      if (advance && page.letters.length) setIndex(current => current === undefined ? undefined : rows.length);
      setRows(prev => cursor ? [...prev, ...page.letters] : page.letters);
      setMore(page.more);
    }).catch(e => { if (!signal.aborted) setError(message(e)); })
      .finally(() => { if (!signal.aborted) setWorking(false); });
    return () => controller.abort();
  }, [path, scope, query, cursor]);

  // Expire already rendered letters too, including an unattended reading window.
  useEffect(() => {
    if (!rows.length) return;
    const delay = Math.min(...rows.map(row => row.expires_at)) * 1000 - Date.now();
    let timer: number;
    const schedule = (remaining: number) => {
      timer = window.setTimeout(() => {
        const left = remaining - 2_000_000_000;
        if (left > 0) schedule(left);
        else reload();
      }, Math.max(0, Math.min(remaining, 2_000_000_000)));
    };
    schedule(delay);
    return () => window.clearTimeout(timer);
  }, [rows, reload]);

  async function act(action: Action, letters: Letter[]) {
    if (busy || !letters.length) return;
    if (action === 'delete' && !confirm(`永久删除所选 ${letters.length} 封来信？删除后无法找回。`)) return;
    setWorking(true);
    setError('');
    const ids = letters.map(row => row.id);
    try {
      const { rev } = await api<{ rev: number }>(path + '/action', { action, ids, rev: box.rev });
      const next = { ...box, rev };
      const touched = new Set(ids);
      const list: Letter[] = [];
      for (const row of rows) {
        if (!touched.has(row.id)) { list.push(row); continue; }
        next.unread -= 1 - row.is_read;
        next.featured -= row.featured;
        if (action === 'delete') { next.total--; continue; }
        const updated = { ...row, ...flags[action] };
        next.unread += 1 - updated.is_read;
        next.featured += updated.featured;
        if (matches(updated, scope)) list.push(updated);
      }
      update(next);
      setRows(list);
      setSelected([]);
      if (index !== undefined) setIndex(Math.max(0, Math.min(index, list.length - 1)));
      if (!list.length && more) setCursor(rows.at(-1)!.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setWorking(false);
    }
  }

  async function download(row: Letter) {
    setWorking(true);
    setError('');
    try {
      // Revalidate the session, ownership and expiry before generating any image.
      const page = await api<Page>(path + '?id=' + row.id);
      if (page.rev !== box.rev || page.letters[0]?.id !== row.id) throw new Error('来信已变化或到期，请刷新');
      await downloadLetter(singer, box.title, page.letters[0], requestAvatar);
    } catch (e) {
      setError(message(e));
    } finally {
      setWorking(false);
    }
  }

  const controls = { act, download, busy };
  const moreRows = (move: boolean) => {
    setAdvance(move);
    setCursor(rows.at(-1)!.id);
  };
  return <section className="sheet mallowInbox">
    <div className="line">
      <h2>来信 · {box.total} / 2,000</h2>
      <small>未读 {box.unread} · 精选 {box.featured} · 所有来信在收到 90 天后自动删除</small>
    </div>
    <div className="line mallowToolbar">
      <div className="row mallowFilters">
        {Object.entries(filters).map(([key, label]) =>
          <button className="btn sm" key={key} aria-pressed={filter === key} disabled={busy}
            onClick={() => { if (key !== filter) { resetPage(); setFilter(key); } }}>{label}</button>)}
      </div>
      <form className="row" onSubmit={e => {
        e.preventDefault();
        const value = String(new FormData(e.currentTarget).get('q')).trim();
        if (query !== value) { resetPage(); setQuery(value); }
      }}>
        <label className="field"><input type="search" name="q" aria-label="搜索正文或署名" placeholder="搜索正文或署名" maxLength={500} /></label>
        <button className="btn sm" disabled={busy}>搜索</button>
      </form>
    </div>
    {error && <div role="alert" className="toolErrorBanner">{error}<button className="btn sm" onClick={reload}>刷新收信箱</button></div>}
    {!!rows.length && <div className="row">
      <label><input type="checkbox" checked={chosen.length === rows.length} disabled={busy}
        onChange={e => setSelected(e.target.checked ? rows.map(r => r.id) : [])} /> 全选已加载（{chosen.length}）</label>
      {!!chosen.length && (Object.keys(actions) as Action[]).map(action =>
        <button key={action} className={'btn sm' + (action === 'delete' ? ' danger' : '')}
          disabled={busy} onClick={() => act(action, chosen)}>{actions[action]}</button>)}
    </div>}
    {!rows.length && !error && <p className="toolEmptyBox" role="status">{working ? '正在取信…' : '这里还没有来信。'}</p>}
    {rows.map((row, i) => <article className="mallowRow" key={row.id}>
      <input type="checkbox" aria-label={'选择第 ' + (i + 1) + ' 封'} checked={selected.includes(row.id)} disabled={busy}
        onChange={e => setSelected(e.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} />
      <button className="mallowSnippet" onClick={() => setIndex(i)}>
        <span className="mallowMeta">
          <strong>{signature(row)}</strong>
          <span className={row.is_read ? 'mallowTag' : 'mallowTag unread'}>{row.is_read ? '已读' : '未读'}</span>
          {!!row.featured && <span className="mallowTag featured">★ 精选</span>}
          {!!row.archived && <span className="mallowTag archived">归档</span>}
          <small>{received(row)}</small>
        </span>
        <span className="mallowExcerpt">{row.body}</span>
      </button>
      <div className="row">
        <button className="btn sm" onClick={() => setIndex(i)}>预览读信</button>
        <LetterActions row={row} {...controls} />
        <button className="btn sm danger ghost" disabled={busy} onClick={() => act('delete', [row])}>永久删除</button>
      </div>
    </article>)}
    {more && <button className="btn" disabled={busy} onClick={() => moreRows(false)}>加载更多</button>}
    {index !== undefined && <Preview title={box.title} rows={rows} index={index} setIndex={setIndex}
      picks={picks} more={more} nextPage={() => moreRows(true)} error={error} {...controls}
      switchScope={() => { resetPage(); setIndex(0); setPicks(!picks); }}
      close={() => { setIndex(undefined); if (picks) { resetPage(); setPicks(false); } }} />}
  </section>;
}
