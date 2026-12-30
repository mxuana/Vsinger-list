import { useEffect, useState, type FormEvent } from 'react';
import { copyToClipboard } from '../../../shared/clipboard';
import { boxStates, type Box } from '../../../shared/mallow';
import type { AvatarRequest } from '../../../shared/qrArt';
import { QrShareModal } from '../../../src/components/QrShareModal';
import type { SingerProfile } from '../../../src/types';
import { Inbox } from './Inbox';
import './mallow.css';

export interface ToolProps {
  singer: SingerProfile;
  requestAvatar: AvatarRequest;
  volume?: number;
  getCsrf: () => string;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

export type RequestBox = <T>(path: string, data?: object, signal?: AbortSignal) => Promise<T>;
const message = (error: unknown) => error instanceof Error ? error.message : '请稍后再试';

function localTime(deadline?: number | null) {
  if (!deadline) return '';
  const date = new Date(deadline * 1000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function MallowTool({ singer, requestAvatar, volume, getCsrf, onNotify }: ToolProps) {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [id, setId] = useState<number>();
  const [edit, setEdit] = useState<'create' | 'update'>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [qr, setQr] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const box = boxes.find(b => b.id === id);
  const url = location.origin + '/mallow/' + box?.public_code;

  const api: RequestBox = async (path, data, signal) => {
    const res = await fetch('/api/studio/mallow/boxes' + path, {
      method: data ? 'POST' : 'GET', signal, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
      body: data && JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      if ((res.status === 401 || res.status === 403) && !signal?.aborted) {
        setBoxes([]);
        setEdit(undefined);
        setError(result.error || '会话已失效，请重新打开入口');
      }
      throw new Error(result.error || '收信箱暂时不可用');
    }
    return result;
  };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setBusy(true);
    setError('');
    void api<{ boxes: Box[] }>('', undefined, signal).then(({ boxes }) => {
      if (signal.aborted) return;
      setBoxes(boxes);
      setId(prev => boxes.some(b => b.id === prev) ? prev : boxes[0]?.id);
      setEdit(boxes.length ? undefined : 'create');
    }).catch(e => { if (!signal.aborted) setError(message(e)); })
      .finally(() => { if (!signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [refresh]);

  function reload() {
    // Unmount the previous inbox before fetching a replacement revision or code.
    setBoxes([]);
    setBusy(true);
    setEdit(undefined);
    setQr(false);
    setRefresh(n => n + 1);
  }

  async function save(action: 'create' | 'update' | 'reset' | 'delete', data: object = {}) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await api<{ box?: Box }>(action === 'create' ? '' : '/' + box!.id,
        { ...data, action, rev: action === 'create' ? undefined : box?.rev });
      setId(result.box?.id);
      onNotify(action === 'delete' ? '活动与全部来信已删除' : action === 'reset' ? '新链接已生成，旧二维码已失效' : '活动已保存');
      reload();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    void save(edit!, {
      ...data, max_length: Number(data.max_length),
      deadline: data.deadline ? Math.floor(new Date(String(data.deadline)).getTime() / 1000) : null,
    });
  }

  const initial = edit === 'update' ? box : undefined;
  return <div className="sheetGrid mallowTool">
    <section className="sheet mallowActivity">
      <div className="line">
        <h2>棉花糖 · 匿名收信箱</h2>
        <div className="row">
          <button className="btn sm" disabled={busy} onClick={reload}>刷新</button>
          <button className="btn primary sm" disabled={busy || !!edit} onClick={() => setEdit('create')}>新建活动</button>
        </div>
      </div>
      {busy && !boxes.length && <small role="status">正在读取活动…</small>}
      {error && <p className="toolErrorBanner" role="alert">{error}</p>}
      {!!boxes.length && <div className="row mallowPicker">
        <select aria-label="切换活动" value={id ?? ''} disabled={busy || !!edit}
          onChange={e => { setId(Number(e.target.value)); setError(''); setQr(false); }}>
          {boxes.map(b => <option key={b.id} value={b.id}>{b.title} · {boxStates[b.status]} · {b.unread} 未读</option>)}
        </select>
        {box && !edit && <button className="btn sm" disabled={busy} onClick={() => setEdit('update')}>编辑活动</button>}
      </div>}
      {edit && <form key={edit + id} className="stack" onSubmit={submit}>
        <label className="field">活动标题（最多 48 字）
          <input required name="title" defaultValue={initial?.title} placeholder="例如，满月纪念读信会" />
        </label>
        <label className="field">活动描述与引导文案（最多 1,000 字）
          <textarea rows={4} name="description" defaultValue={initial?.description} placeholder="告诉大家想听哪些故事、什么时候读信…" />
        </label>
        <div className="formGrid">
          <label className="field">收信状态
            <select name="status" defaultValue={initial?.status ?? 'draft'}>
              {Object.entries(boxStates).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
          <label className="field">截止时间（本地时间，可留空）
            <input type="datetime-local" name="deadline" defaultValue={localTime(initial?.deadline)} />
          </label>
          <label className="field">单封字数上限
            <input type="number" required name="max_length" min={1} max={500} defaultValue={initial?.max_length ?? 500} />
          </label>
        </div>
        <div className="row">
          <button className="btn primary" disabled={busy}>{initial ? '保存活动' : '创建收信箱'}</button>
          {!!boxes.length && <button type="button" className="btn" disabled={busy}
            onClick={() => { setEdit(undefined); setError(''); }}>取消</button>}
          {initial && <button type="button" className="btn danger" disabled={busy} onClick={() => {
            const confirmTitle = prompt(`将永久删除活动和全部来信。请输入「${initial.title}」确认`);
            if (confirmTitle === null) return;
            if (confirmTitle !== initial.title) return setError('活动标题不匹配，未删除');
            void save('delete', { confirmTitle });
          }}>永久删除整箱</button>}
        </div>
      </form>}
      {box && !edit && <>
        <p className="mallowDescription">{box.description || '暂无活动描述'}</p>
        <small>每封最多 {box.max_length} 字 · {box.deadline ? new Date(box.deadline * 1000).toLocaleString('zh-CN') + ' 截止' : '不限时间'}
          {box.status === 'draft' && ' · 草稿仅自己可见，开启后链接生效'}</small>
        <div className="row mallowShare">
          <button className="btn sm" disabled={busy} onClick={async () => {
            if (await copyToClipboard(url)) onNotify('活动链接已复制');
            else prompt('请手动复制活动链接', url);
          }}>复制活动链接</button>
          <button className="btn sm" disabled={busy} onClick={() => setQr(true)}>下载二维码 / 宣传卡</button>
          {box.status !== 'draft' && <a className="btn sm" href={url} target="_blank" rel="noopener noreferrer">预览投递页 ↗</a>}
          <button className="btn ghost danger sm" disabled={busy} onClick={() => {
            if (confirm('重置后旧链接和二维码立即失效，已收来信保留。确认重置？')) void save('reset');
          }}>重置链接</button>
        </div>
        {qr && <QrShareModal singer={singer} volume={volume} requestAvatar={requestAvatar}
          activity={box.title} url={url} onClose={() => setQr(false)} />}
      </>}
    </section>
    {box && !edit && <Inbox key={box.id + ':' + refresh} singer={singer} box={box} api={api}
      requestAvatar={requestAvatar} reload={reload} disabled={busy}
      update={next => setBoxes(list => list.map(b => b.id === next.id ? next : b))} />}
  </div>;
}
