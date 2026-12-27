import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Check, Disc3, History, LogOut, Radio, Save } from 'lucide-react';
import type { SingerProfile, SingerTheme } from '../src/types';
import { PRESET_THEMES } from '../shared/themes';
import { Modal, Songs } from './Songs';
import './style.css';

type Singer = { id: string; name: string; slug: string };
type Identity = {
  role?: 'singer' | 'admin';
  singerId?: string;
  csrf?: string;
  info?: { name: string; avatar?: string; accent?: string };
};
type RecordData = { profile: SingerProfile; version: number };
type EventRow = {
  actor: string;
  action: string;
  created_at: number;
  target?: string;
  version?: number;
  count?: number;
};
type Credentials = { url?: string; password?: string; id?: string };
const challenge = document.querySelector<HTMLMetaElement>('meta[name=challenge]')!.content;
const pages = ['歌单', '歌手资料', '历史快照', '修改密码', '总管理员'];
const date = (stamp: number) => new Date(stamp * 1000).toLocaleString('zh-CN', { hour12: false });
let csrf = challenge;
async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
      ...(path === 'session' && { 'X-Entry': location.pathname.slice(1) }),
    },
    body: body && JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || '操作失败，请稍后重试');
  return value;
}
function palette(theme: SingerTheme) {
  const [a, b, c] = theme.causticColors;
  return {
    '--paper': theme.bgPage,
    '--accent': theme.accent,
    '--soft': theme.accentSoft,
    '--wash': theme.noticeGradient,
    '--edge': theme.noticeBorder,
    '--disc': theme.discGradient || theme.discTint,
    '--a': a + '75',
    '--b': b + '60',
    '--c': c + '50',
  } as CSSProperties;
}
function Avatar({ avatar, name }: { avatar?: string; name: string }) {
  return (
    <span className="avatar">
      {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : name.slice(0, 1)}
    </span>
  );
}
function Details({ profile, update }: { profile: SingerProfile; update: (value: SingerProfile) => void }) {
  const fields = [
    ['name', '歌手名称', 60],
    ['subtitle', '副标题', 200],
    ['bio', '简介', 1000],
    ['radioLabel', '小广播标题', 200],
    ['announcement', '公告', 2000],
    ['spaceUrl', 'B 站主页链接', 1000],
    ['avatar', '头像地址（/avatars/ 或 HTTPS）', 1000],
    ['copyPrefix', '点歌前缀（保留尾部空格）', 100],
  ] as const;
  return (
    <>
      <h2>歌手资料</h2>
      <div className="grid">
        {fields.map(([key, label, maxLength]) => {
          const props = {
            maxLength,
            value: profile[key] ?? '',
            onChange: (e: { target: { value: string } }) => update({ ...profile, [key]: e.target.value }),
          };
          return (
            <label key={key}>
              {label}
              {maxLength > 200 && key !== 'spaceUrl' && key !== 'avatar' ? (
                <textarea rows={3} {...props} />
              ) : (
                <input {...props} />
              )}
            </label>
          );
        })}
      </div>
      <h3>画册主题</h3>
      <div className="row">
        {PRESET_THEMES.map((t) => (
          <button
            key={t.id}
            aria-pressed={t.theme.accent === profile.theme.accent}
            onClick={() => update({ ...profile, theme: t.theme })}
          >
            <i style={{ background: t.theme.accent }} />
            {t.name}
          </button>
        ))}
      </div>
      <div className="wash">
        <Radio /> {profile.radioLabel}
        <p>{profile.announcement}</p>
      </div>
    </>
  );
}

function App() {
  const [identity, setIdentity] = useState<Identity>({});
  const [singers, setSingers] = useState<Singer[]>([]);
  const [record, setRecord] = useState<RecordData>();
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0),
    [message, notify] = useState('');
  const [events, setEvents] = useState<EventRow[]>([]);
  const [preview, setPreview] = useState<RecordData>();
  const [secrets, show] = useState<Credentials>();
  const admin = identity.role === 'admin';
  const profile = record?.profile;
  const theme =
    profile?.theme ??
    PRESET_THEMES.find((t) => t.theme.accent === identity.info?.accent)?.theme ??
    PRESET_THEMES[0].theme;
  const base = (id: string) => (identity.role === 'admin' ? 'admin/singers/' + id + '/' : 'me/');
  const prefix = profile ? base(profile.id) : '';
  const discard = () => !dirty || confirm('当前草稿还没有发布，确定放弃修改？');

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    notify('');
    try {
      await work();
    } catch (e) {
      notify(e instanceof Error ? e.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  }
  async function load(id: string) {
    const result = await api<RecordData>(base(id) + 'profile');
    setRecord(result);
    setDirty(false);
    setPage(0);
    setPreview(undefined);
  }
  async function identify(password?: string) {
    const result = await api<Identity>('session', password === undefined ? undefined : { password });
    setIdentity(result);
    csrf = result.csrf ?? challenge;
    if (!result.role) return;
    if (result.role === 'admin') {
      const list = await api<Singer[]>('admin/singers');
      setSingers(list);
      if (!list.length) throw new Error('请先导入初始歌单');
      setRecord(await api<RecordData>('admin/singers/' + list[0].id + '/profile'));
    } else setRecord(await api<RecordData>('me/profile'));
  }
  useEffect(() => {
    void run(() => identify());
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  function update(value: SingerProfile) {
    setRecord({ version: record!.version, profile: value });
    setDirty(true);
    notify('');
  }
  function publish(version?: number) {
    if (version && !confirm('将歌单与资料恢复到 v' + version + '，替换当前草稿并发布为新版本？')) return;
    void run(async () => {
      const next = await api<RecordData>(prefix + (version ? 'restore' : 'profile'), {
        expectedVersion: record!.version,
        ...(version ? { version } : { profile }),
      });
      setRecord(next);
      setDirty(false);
      setPreview(undefined);
      setSingers(singers.map((s) => (s.id === next.profile.id ? { ...s, name: next.profile.name } : s)));
      notify('已发布 · v' + next.version);
      if (page === 2) setEvents(await api(prefix + 'history'));
    });
  }
  async function open(index: number) {
    if (index === 2 || index === 4)
      setEvents(await api<EventRow[]>(index === 2 ? prefix + 'history' : 'admin/audit'));
    setPage(index);
  }
  function accountAction(path: string, name?: string) {
    const own = path === 'admin/rotate';
    if (
      name === undefined &&
      !confirm(
        '将立即撤销' +
          (own ? '管理员本人' : profile?.name) +
          '的所有会话并使旧' +
          (path.endsWith('reset') ? '密码' : '入口') +
          '失效，继续？'
      )
    )
      return;
    void run(async () => {
      const result = await api<Credentials>(path, { name });
      show(result);
      if (result.id) setSingers(await api('admin/singers'));
      if (!own) setEvents(await api('admin/audit'));
    });
  }
  function passwordForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      data = new FormData(form);
    void run(async () => {
      if (!profile) return identify(String(data.get('password')));
      await api('password', Object.fromEntries(data));
      form.reset();
      notify('密码已更新，其他会话已退出');
    });
  }
  const notice = message && (
    <div role="status" className="notice">
      {message}
      <button aria-label="关闭提示" onClick={() => notify('')}>
        ×
      </button>
    </div>
  );
  return (
    <main style={palette(theme)}>
      <div className="water" />
      {notice}
      {!record || !profile ? (
        <div className="center">
          <article className="card login">
            <div className="eyebrow">DAYLIGHT RECORD · STUDIO</div>
            <div className="vinyl">
              <Avatar name={identity.info?.name || '白'} avatar={identity.info?.avatar} />
            </div>
            <h1>{identity.info?.name || '白昼声场'}</h1>
            <p>创作者工作台</p>
            {identity.info ? (
              <form onSubmit={passwordForm}>
                <input
                  autoFocus
                  aria-label="密码"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  placeholder="请输入密码"
                  required
                  maxLength={256}
                />
                <button className="primary" disabled={busy}>
                  {busy ? '请稍候…' : '进入工作台'}
                  <ArrowRight />
                </button>
              </form>
            ) : (
              <button disabled={busy} onClick={() => location.reload()}>
                {busy ? '正在载入…' : '重新载入'}
              </button>
            )}
          </article>
        </div>
      ) : (
        <fieldset disabled={busy} className="wrap">
          <div className="line">
            <span className="eyebrow">
              <Disc3 /> DAYLIGHT RECORD · STUDIO
            </span>
            <div className="row">
              {admin && (
                <select
                  aria-label="切换主播"
                  value={profile.id}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (discard()) void run(() => load(id));
                  }}
                >
                  {singers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.slug}
                    </option>
                  ))}
                </select>
              )}
              <button
                onClick={() => {
                  if (discard())
                    void run(async () => {
                      await api('logout', {});
                      setDirty(false);
                      location.replace('/');
                    });
                }}
              >
                <LogOut />
                退出
              </button>
            </div>
          </div>
          <header className="line">
            <div className="row">
              <Avatar {...profile} />
              <div>
                <h1>{profile.name || '未命名'}</h1>
                <small>创作者工作台 · {profile.theme.seasonLabel}</small>
              </div>
            </div>
            <div className="row">
              <span>
                {dirty ? '草稿未发布' : '已发布'} · v{record.version}
              </span>
              <button
                onClick={() => {
                  if (discard()) void run(() => load(profile.id));
                }}
              >
                重新载入
              </button>
              <button className="primary" disabled={!dirty} onClick={() => publish()}>
                <Save />
                保存并发布
              </button>
            </div>
          </header>
          <nav className="row">
            {pages.slice(0, admin ? 5 : 4).map((name, i) => (
              <button key={name} aria-pressed={page === i} onClick={() => void run(() => open(i))}>
                {name}
              </button>
            ))}
          </nav>
          <article className="card">
            {page === 0 && (
              <Songs
                key={profile.id}
                songs={profile.songs}
                update={(songs) => update({ ...profile, songs })}
              />
            )}
            {page === 1 && <Details profile={profile} update={update} />}
            {page === 3 && (
              <form className="narrow" onSubmit={passwordForm}>
                <h2>修改本人密码</h2>
                <p>成功后其他设备将自动退出。</p>
                <label>
                  当前密码
                  <input
                    name="oldPassword"
                    type="password"
                    autoComplete="current-password"
                    maxLength={256}
                    required
                  />
                </label>
                <label>
                  新密码
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="至少 12 位"
                    minLength={12}
                    maxLength={256}
                    required
                  />
                </label>
                <button className="primary">
                  <Check />
                  确认修改
                </button>
              </form>
            )}
            {page === 4 && (
              <>
                <h2>主播与入口</h2>
                <div className="wash">
                  <h3>
                    {profile.name} · {singers.find((s) => s.id === profile.id)?.slug}.vsinglist.top
                  </h3>
                  <div className="row">
                    <button onClick={() => accountAction(prefix + 'reset')}>重置主播密码</button>
                    <button onClick={() => accountAction(prefix + 'rotate')}>轮换主播入口</button>
                    <button onClick={() => accountAction('admin/rotate')}>轮换管理员本人入口</button>
                  </div>
                </div>
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    accountAction('admin/singers', String(new FormData(e.currentTarget).get('name')));
                  }}
                >
                  <input
                    aria-label="新主播名称"
                    placeholder="新主播名称"
                    required
                    maxLength={60}
                    name="name"
                  />
                  <button className="primary">新增主播并生成入口</button>
                </form>
              </>
            )}
            {(page === 2 || page === 4) && (
              <>
                <h2>
                  <History /> {page === 2 ? '历史快照' : '操作审计 · 最近 200 条'}
                </h2>
                {events.map((row, i) => (
                  <div key={i} className="line event">
                    <div>
                      <strong>
                        {row.version && 'v' + row.version + ' · '}
                        {row.action}
                      </strong>
                      <small>
                        {date(row.created_at)} · {row.actor} · {row.target ?? row.count + ' 首'}
                      </small>
                    </div>
                    {row.version && (
                      <div className="row">
                        <button
                          onClick={() =>
                            void run(async () => setPreview(await api(prefix + 'history/' + row.version)))
                          }
                        >
                          查看
                        </button>
                        <button
                          disabled={row.version === record.version}
                          onClick={() => publish(row.version)}
                        >
                          恢复并发布
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </article>
        </fieldset>
      )}
      {preview && (
        <Modal
          title={'v' + preview.version + ' · ' + preview.profile.name}
          close={() => setPreview(undefined)}
        >
          <p>{preview.profile.subtitle}</p>
          <p>{preview.profile.bio}</p>
          <div className="wash">
            {preview.profile.radioLabel} · {preview.profile.announcement}
          </div>
          <p>
            {preview.profile.spaceUrl} · {preview.profile.theme.seasonLabel} · 点歌前缀「
            {preview.profile.copyPrefix}」
          </p>
          {preview.profile.songs.map((s) => (
            <p key={s.id}>
              {s.title} · {s.artist} · {s.style} · {s.price?.label || '免费'}
            </p>
          ))}
        </Modal>
      )}
      {secrets && (
        <Modal title="请立即安全保存" close={() => show(undefined)}>
          <p>以下信息只显示一次。轮换管理员入口后请使用新链接重新登录。</p>
          {secrets.url && (
            <label>
              专属入口
              <textarea readOnly rows={2} value={secrets.url} onFocus={(e) => e.target.select()} />
            </label>
          )}
          {secrets.password && (
            <label>
              新密码
              <input readOnly value={secrets.password} onFocus={(e) => e.target.select()} />
            </label>
          )}
        </Modal>
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
