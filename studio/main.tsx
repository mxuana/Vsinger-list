import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Feather,
  History,
  LogOut,
  Monitor,
  MoreHorizontal,
  Plus,
  QrCode,
  Radio,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import type { SingerProfile, SingerTheme, SongItem } from '../src/types';
import { copyToClipboard } from '../shared/clipboard';
import { detectLang, getSongPrices, priceLabel, sortSongsByLength } from '../shared/songs';
import { PRESET_THEMES } from '../shared/themes';
import {
  belongsToSinger, clearDeletedSinger, readDraft, readRecoverable, removeDraft, writeDraft,
  type Adoptions, type Draft, type SavedDraft,
} from './drafts';
import { DossierEditor, dossierError, invalidPlainText } from './DossierEditor';
import { Modal, Songs } from './Songs';
import { QrShareModal } from '../src/components/QrShareModal';
import { singerHost, songbookUrl } from '../shared/singerUrl';
import { addedSongs } from '../shared/releaseDiff';
import { Toolbox, type ToolboxSection } from './tools/Toolbox';
import type { JustPublishedDiff } from './tools/ReleaseReport';
import './style.css';

type Singer = { id: string; name: string; slug: string };
type Identity = {
  role?: 'singer' | 'admin';
  singerId?: string;
  csrf?: string;
  info?: { name: string; avatar?: string; accent?: string };
};
type RecordData = { profile: SingerProfile; version: number; slug?: string; volume?: number };
type EventRow = {
  actor: string;
  action: string;
  created_at: number;
  target?: string;
  version?: number;
  count?: number;
};
type WishRow = {
  id: number;
  title: string;
  artist: string;
  note: string;
  votes: number;
  status: 'open' | 'done' | 'hidden';
  created_at: number;
  updated_at: number;
};
type Credentials = { account?: string; url?: string; password?: string; id?: string };
type ToastState = {
  text: string;
  kind: 'ok' | 'err';
  canUndo?: boolean;
  action?: { label: string; onClick: () => void };
} | null;
type ChangeSummary = {
  added: SongItem[];
  removed: SongItem[];
  modified: SongItem[];
  priceChanged: number;
  featuredChanged: number;
  metaChanges: string[];
};

function publishError(profile: SingerProfile, expectedVersion: number) {
  if (!profile.name.trim()) return '歌手名称不能为空或仅含空格';
  if (/[\r\n]/.test((profile.spaceUrl ?? '').trim())) return '主页链接中不能包含换行，请填写单行网址';
  if (profile.wishEnabled && invalidPlainText(profile.wishNote ?? '')) return '许愿寄语不能含尖括号或控制字符';
  const error = dossierError(profile.dossier);
  if (error) return error;
  if (profile.songs.length > 5000) return '每份歌单最多 5000 首，请先精简曲目';
  if (new Blob([JSON.stringify(profile)]).size > 1_500_000 ||
      new Blob([JSON.stringify({ profile, expectedVersion })]).size > 1_800_000) {
    return '歌单数据过大（资料与歌曲合计最多 1.5 MB），请精简后再发布';
  }
  return '';
}

function songSignature(song: SongItem) {
  return JSON.stringify([
    song.title,
    song.artist ?? '',
    song.lang,
    song.style,
    Boolean(song.isNew),
    Boolean(song.isFeatured),
    getSongPrices(song),
  ]);
}

function summarizeChanges(before: SingerProfile, after: SingerProfile): ChangeSummary {
  const beforeMap = new Map(before.songs.map((s) => [s.id, s]));
  const afterMap = new Map(after.songs.map((s) => [s.id, s]));
  const added: SongItem[] = [];
  const removed: SongItem[] = [];
  const modified: SongItem[] = [];
  let priceChanged = 0;
  let featuredChanged = 0;

  for (const song of after.songs) {
    const prev = beforeMap.get(song.id);
    if (!prev) {
      added.push(song);
    } else if (songSignature(prev) !== songSignature(song)) {
      modified.push(song);
      if (JSON.stringify(getSongPrices(prev)) !== JSON.stringify(getSongPrices(song))) priceChanged++;
      if (Boolean(prev.isFeatured) !== Boolean(song.isFeatured)) featuredChanged++;
    }
  }
  for (const song of before.songs) {
    if (!afterMap.has(song.id)) removed.push(song);
  }

  const metaChanges: string[] = [];
  if (
    before.name !== after.name ||
    before.subtitle !== after.subtitle ||
    before.bio !== after.bio ||
    before.spaceUrl !== after.spaceUrl ||
    before.uid !== after.uid ||
    before.avatar !== after.avatar ||
    before.copyPrefix !== after.copyPrefix
  ) {
    metaChanges.push('基本资料');
  }
  if (before.radioLabel !== after.radioLabel || before.announcement !== after.announcement) {
    metaChanges.push('广播与公告');
  }
  if (JSON.stringify(before.dossier ?? null) !== JSON.stringify(after.dossier ?? null)) {
    metaChanges.push('角色档案与舰礼');
  }
  if (before.theme.accent !== after.theme.accent) {
    metaChanges.push('画册主题外观');
  }
  if (
    Boolean(before.wishEnabled) !== Boolean(after.wishEnabled) ||
    (before.wishNote ?? '') !== (after.wishNote ?? '')
  ) {
    metaChanges.push('想听许愿池设置');
  }
  if (Boolean(before.hideGiftIconsByDefault) !== Boolean(after.hideGiftIconsByDefault)) {
    metaChanges.push('主页礼物显示设置');
  }

  return { added, removed, modified, priceChanged, featuredChanged, metaChanges };
}

function formatClock(ms: number) {
  return new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

const challenge = document.querySelector<HTMLMetaElement>('meta[name=challenge]')!.content;
const pages = ['歌单', '歌手资料', '想听许愿', '历史快照', '修改密码', '总管理员', '工具箱'];
const date = (stamp: number) => new Date(stamp * 1000).toLocaleString('zh-CN', { hour12: false });
let csrf = challenge;

function requestAvatar(avatar: string, signal: AbortSignal) {
  return fetch('/api/avatar-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ avatar }),
    signal,
  });
}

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

function darkenHex(hex: string, factor = 0.82): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const n = parseInt(clean, 16);
  const r = Math.max(0, Math.round(((n >> 16) & 255) * factor));
  const g = Math.max(0, Math.round(((n >> 8) & 255) * factor));
  const b = Math.max(0, Math.round((n & 255) * factor));
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

function palette(theme: SingerTheme) {
  const [a, b, c] = theme.causticColors;
  const darkAccent = theme.accent.toLowerCase() === '#3b5e91' ? theme.accent : darkenHex(theme.accent, 0.8);
  return {
    '--paper': theme.bgPage,
    '--accent': theme.accent,
    '--btn-accent': darkAccent,
    '--accent-ink': darkAccent,
    '--soft': theme.accentSoft,
    '--wash': theme.noticeGradient,
    '--edge': theme.noticeBorder,
    '--disc': theme.discGradient || theme.discTint,
    '--a': a + '68',
    '--b': b + '55',
    '--c': c + '48',
  } as CSSProperties;
}

function Avatar({ avatar, name, sm }: { avatar?: string; name: string; sm?: boolean }) {
  return (
    <span className={'avatar' + (sm ? ' sm' : '')}>
      {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : name.slice(0, 1)}
    </span>
  );
}

function Details({ profile, update }: { profile: SingerProfile; update: (value: SingerProfile) => void }) {
  const field = (
    key: keyof Pick<
      SingerProfile,
      'name' | 'subtitle' | 'bio' | 'radioLabel' | 'announcement' | 'spaceUrl' | 'uid' | 'avatar' | 'copyPrefix'
    >,
    label: string,
    maxLength: number,
    multiline = false
  ) => {
    const props = {
      maxLength,
      value: profile[key] ?? '',
      onChange: (e: { target: { value: string } }) => update({ ...profile, [key]: e.target.value }),
    };
    return (
      <label className="field" key={key}>
        {label}
        {multiline || key === 'subtitle' || key === 'spaceUrl' ? (
          <textarea rows={multiline ? 3 : 1} {...props} />
        ) : <input {...props} />}
      </label>
    );
  };

  return (
    <div className="sheetGrid">
      <section className="sheet">
        <h2>基本资料</h2>
        <div className="formGrid">
          {field('name', '歌手名称', 60)}
          {field('subtitle', '副标题', 200)}
          {field('uid', '平台账号（抖音号 / B站 UID）', 40)}
          {field('spaceUrl', '主页链接（B站 / 抖音等，留空显示复制账号）', 1000)}
          {field('avatar', '头像地址（/avatars/ 或 HTTPS）', 1000)}
          {field('copyPrefix', '点歌前缀（保留尾部空格）', 100)}
        </div>
        {field('bio', '个人简介', 1000, true)}
      </section>

      <section className="sheet">
        <h2>直播间广播与公告</h2>
        <div className="formGrid">{field('radioLabel', '小广播标题', 200)}</div>
        {field('announcement', '公告内容', 2000, true)}
        <div className="wash">
          <div className="row" style={{ gap: 6 }}>
            <Radio />
            <strong>{profile.radioLabel || '直播间小广播'}</strong>
          </div>
          <p>{profile.announcement || '暂无公告'}</p>
        </div>
      </section>

      <DossierEditor
        dossier={profile.dossier}
        update={(dossier) => update({ ...profile, dossier })}
      />

      <section className="sheet">
        <h2>观众想听许愿池（默认关闭）</h2>
        <div className="wishToggleRow">
          <div>
            <strong>{profile.wishEnabled ? '已开启许愿笺入口' : '当前已关闭（观众端完全隐藏）'}</strong>
            <small>
              开启后，观众可在歌单页或搜不到歌时递交想听的歌名，同名自动合并计票，仅主播在工作台可见。
            </small>
          </div>
          <button
            type="button"
            className={'btn sm' + (profile.wishEnabled ? ' primary' : '')}
            aria-pressed={Boolean(profile.wishEnabled)}
            onClick={() => update({ ...profile, wishEnabled: !profile.wishEnabled || undefined })}
          >
            <Feather />
            {profile.wishEnabled ? '已开启 · 点击关闭' : '未开启 · 点击开启'}
          </button>
        </div>
        {(profile.wishEnabled || invalidPlainText(profile.wishNote ?? '')) && (
          <label className="field" style={{ marginTop: 12 }}>
            许愿笺欢迎寄语（选填，最多 160 字）
            {invalidPlainText(profile.wishNote ?? '') && (
              <small role="alert" className="loginError">
                请清除尖括号或控制字符。关闭许愿池后发布会清空寄语。
              </small>
            )}
            <input
              maxLength={160}
              value={profile.wishNote ?? ''}
              placeholder="歌单里没找到想听的？留下一张许愿笺，下次练歌会翻牌看看～"
              onChange={(e) => update({ ...profile, wishNote: e.target.value })}
            />
          </label>
        )}
      </section>

      <section className="sheet">
        <h2>主页礼物图标显示</h2>
        <div className="wishToggleRow">
          <div>
            <strong>
              {profile.hideGiftIconsByDefault ? '默认精简隐藏通用礼物图标' : '默认完整展示所有礼物图标'}
            </strong>
            <small>
              开启后，观众首次打开歌单将自动隐藏通用礼物图标（SC 等特殊档位仍以简洁文字保留），观众也可随时在主页一键切换显示。
            </small>
          </div>
          <button
            type="button"
            className={'btn sm' + (profile.hideGiftIconsByDefault ? ' primary' : '')}
            aria-pressed={Boolean(profile.hideGiftIconsByDefault)}
            onClick={() =>
              update({
                ...profile,
                hideGiftIconsByDefault: !profile.hideGiftIconsByDefault || undefined,
              })
            }
          >
            {profile.hideGiftIconsByDefault ? '已默认隐藏 · 点击恢复展示' : '完整展示 · 点击默认隐藏'}
          </button>
        </div>
      </section>

      <section className="sheet">
        <h2>画册主题外观</h2>
        <div className="row">
          {PRESET_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn"
              aria-pressed={t.theme.accent === profile.theme.accent}
              onClick={() => update({ ...profile, theme: t.theme })}
            >
              <span className="swatch" style={{ background: t.theme.accent }} />
              {t.name}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function App() {
  const [identity, setIdentity] = useState<Identity>({});
  const [singers, setSingers] = useState<Singer[]>([]);
  const [record, setRecord] = useState<RecordData>();
  const [serverProfile, setServerProfile] = useState<SingerProfile>();
  const [recoverable, setRecoverable] = useState<SavedDraft[]>([]);
  const [recoverableDraft] = recoverable;
  const [draftBaseVersion, setDraftBaseVersion] = useState(0);
  const [pendingAdoptedWishIds, setPendingAdoptedWishIds] = useState<Adoptions>({});
  const [historyError, setHistoryError] = useState(false);
  const [wishSyncError, setWishSyncError] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [page, setPage] = useState(0);
  const [toast, setToast] = useState<ToastState>(null);
  const [loginError, setLoginError] = useState('');
  const [events, setEvents] = useState<EventRow[]>([]);
  const [wishes, setWishes] = useState<WishRow[]>([]);
  const [preview, setPreview] = useState<RecordData>();
  const [previewSearch, setPreviewSearch] = useState('');
  const [secrets, show] = useState<Credentials>();
  const [copiedSecret, setCopiedSecret] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [toolSection, setToolSection] = useState<ToolboxSection>('overview');
  const [justPublished, setJustPublished] = useState<JustPublishedDiff | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Singer>();
  const [confirmName, setConfirmName] = useState('');
  const [dockHeight, setDockHeight] = useState(0);

  const busyRef = useRef(false);
  const autosaveEpoch = useRef(0);
  const undoRef = useRef<(Draft & { restored?: SavedDraft }) | null>(null);
  const latest = useRef({ record, dirty });
  latest.current = { record, dirty };
  const toastTimerRef = useRef<number | undefined>(undefined);

  const admin = identity.role === 'admin';
  const profile = record?.profile;
  const theme =
    profile?.theme ??
    PRESET_THEMES.find((t) => t.theme.accent === identity.info?.accent)?.theme ??
    PRESET_THEMES[0].theme;
  const base = (id: string) => (identity.role === 'admin' ? 'admin/singers/' + id + '/' : 'me/');
  const prefix = profile ? base(profile.id) : '';
  const discard = () => (!dirty && !recoverableDraft) || confirm(
    '确定放弃' + [dirty && '当前未发布修改', recoverableDraft && ('本机待恢复草稿（' + recoverable.length + ' 份）')]
      .filter(Boolean).join('和') + '？确认后将清理对应草稿。'
  );
  const host = serverProfile && singerHost(serverProfile.id, record?.slug ?? singers.find((s) => s.id === serverProfile.id)?.slug);
  const accountLabel = serverProfile && [serverProfile.name, serverProfile.id, host,
    profile?.name !== serverProfile.name && ('未发布改名：' + (profile?.name || '空白'))].filter(Boolean).join(' · ');

  function clearApprovedDrafts() {
    if (!profile) return;
    ++autosaveEpoch.current;
    removeDraft(profile.id);
    for (const draft of recoverable) removeDraft(profile.id, draft);
  }

  const notify = useCallback(
    (
      text: string,
      kind: 'ok' | 'err' = 'ok',
      canUndo = false,
      action?: { label: string; onClick: () => void }
    ) => {
      window.clearTimeout(toastTimerRef.current);
      if (!text) {
        setToast(null);
        return;
      }
      setToast({ text, kind, canUndo, action });
      if (kind === 'ok') {
        toastTimerRef.current = window.setTimeout(
          () => setToast(null),
          action ? 8000 : canUndo ? 5000 : 2600
        );
      }
    },
    []
  );

  async function run(work: () => Promise<void>, opts?: { isPublish?: boolean }) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    if (opts?.isPublish) setPublishing(true);
    setLoginError('');
    try {
      await work();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '请稍后重试';
      if (!record) setLoginError(msg);
      else notify(msg, 'err');
    } finally {
      busyRef.current = false;
      setBusy(false);
      if (opts?.isPublish) setPublishing(false);
    }
  }

  function syncLoadedRecord(result: RecordData) {
    setRecord(result);
    setServerProfile(result.profile);
    setDirty(false);
    undoRef.current = null;
    setDraftBaseVersion(result.version);
    setPendingAdoptedWishIds({});
    setRecoverable(readRecoverable(result.profile.id));
    setStorageWarning('');
    setHistoryError(false);
    setWishSyncError('');
  }

  async function load(id: string, dropLocalDraft = false) {
    const result = await api<RecordData>(base(id) + 'profile');
    if (dropLocalDraft) clearApprovedDrafts();
    syncLoadedRecord(result);
    setPage(0);
    setToolSection('overview');
    setJustPublished(null);
    setPreview(undefined);
    setMoreOpen(false);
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
      syncLoadedRecord(await api<RecordData>('admin/singers/' + list[0].id + '/profile'));
    } else syncLoadedRecord(await api<RecordData>('me/profile'));
  }

  useEffect(() => {
    void run(() => identify());
  }, []);

  useEffect(() => {
    if (!dirty || !record) return;
    const epoch = autosaveEpoch.current;
    const save = () => {
      if (epoch !== autosaveEpoch.current) return;
      if (!writeDraft({ profile: record.profile, baseVersion: draftBaseVersion, pendingAdoptedWishIds })) {
        setStorageWarning('本地暂存失败，请检查浏览器存储空间，离开前请保存并发布。');
      }
    };
    const timer = window.setTimeout(save, 350);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', save);
    };
  }, [dirty, record, draftBaseVersion, pendingAdoptedWishIds]);

  useEffect(() => {
    const id = profile?.id;
    if (!id) return;
    const changed = (event: StorageEvent) => {
      if (event.key && !belongsToSinger(event.key, id)) return;
      setStorageWarning('其他标签页已更改本机草稿。当前编辑保持不变，请核对版本后再发布。');
      setRecoverable(readRecoverable(id));
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [profile?.id]);

  useEffect(() => {
    if (!dirty) return;
    const epoch = autosaveEpoch.current;
    const guard = (e: BeforeUnloadEvent) => {
      if (epoch !== autosaveEpoch.current) return;
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, record]);

  const draftSummary = useMemo(
    () => (serverProfile && profile ? summarizeChanges(serverProfile, profile) : null),
    [serverProfile, profile]
  );

  function currentDraft(): Draft {
    return { profile: record!.profile, baseVersion: draftBaseVersion, pendingAdoptedWishIds };
  }

  function update(value: SingerProfile, summary?: string, undoable = false) {
    undoRef.current = undoable ? currentDraft() : null;
    setRecord({ ...record!, profile: value });
    if (!dirty) setDraftBaseVersion(record!.version);
    setDirty(true);
    if (value.songs !== profile?.songs && Object.keys(pendingAdoptedWishIds).length) {
      const present = new Set(value.songs.map((song) => song.id));
      setPendingAdoptedWishIds(Object.fromEntries(
        Object.entries(pendingAdoptedWishIds).filter(([, songId]) => present.has(songId))
      ));
    }
    if (summary) notify(summary, 'ok', undoable);
  }

  function restoreLocalDraft() {
    if (!record || !recoverableDraft) return;
    const id = record.profile.id;
    const saved = readDraft(id, recoverableDraft.key);
    if (!saved || saved.savedAt !== recoverableDraft.savedAt) {
      setRecoverable(readRecoverable(id));
      return notify('草稿已改变或损坏，请重新核对本机草稿', 'err');
    }
    if (dirty && !confirm('恢复该副本会替换当前未发布的修改，确定继续？')) return;
    undoRef.current = { ...currentDraft(), restored: saved };
    setRecord({ ...record, profile: saved.profile });
    setDraftBaseVersion(saved.baseVersion);
    setPendingAdoptedWishIds(saved.pendingAdoptedWishIds);
    setDirty(true);
    ++autosaveEpoch.current;
    if (writeDraft(saved)) removeDraft(id, saved);
    setRecoverable(readRecoverable(id));
    notify('已恢复本机草稿，核对无误后点击保存并发布', 'ok', true);
  }

  function discardLocalDraft() {
    if (!record || !recoverableDraft) return;
    removeDraft(record.profile.id, recoverableDraft);
    setRecoverable(readRecoverable(record.profile.id));
    notify('已清理所选本机暂存草稿');
  }

  function handleUndo() {
    const undo = undoRef.current;
    if (busyRef.current || !undo || !record) return;
    const id = record.profile.id;
    if (undo.restored) {
      const saved = undo.restored;
      if (!readDraft(id, saved.key) && !writeDraft(saved, saved.key)) {
        return notify('无法保留原草稿副本，请检查本机存储空间', 'err');
      }
      setRecoverable(readRecoverable(id));
    }
    const changed = JSON.stringify(undo.profile) !== JSON.stringify(serverProfile);
    setRecord({ ...record, profile: undo.profile });
    setDraftBaseVersion(changed ? undo.baseVersion : record.version);
    setPendingAdoptedWishIds(undo.pendingAdoptedWishIds);
    setDirty(changed);
    ++autosaveEpoch.current;
    if (!changed) removeDraft(id);
    undoRef.current = null;
    notify('已撤销上一次草稿修改');
  }

  async function refreshHistory() {
    try {
      setEvents(await api<EventRow[]>(prefix + 'history'));
      setHistoryError(false);
    } catch {
      setHistoryError(true);
    }
  }

  async function refreshCatalog() {
    const result = await api<RecordData>(prefix + 'profile');
    const current = latest.current;
    if (!current.record || current.record.profile.id !== result.profile.id ||
        current.record.version >= result.version || busyRef.current) return;
    setServerProfile(result.profile);
    setRecord(current.dirty ? { ...result, profile: current.record.profile } : result);
    if (!current.dirty) setDraftBaseVersion(result.version);
    setJustPublished(null);
  }

  function requestPublish() {
    if (!profile || !record) return;
    const error = publishError(profile, record.version);
    if (error) {
      setPage(profile.songs.length > 5000 ? 0 : 1);
      return notify(error, 'err');
    }
    setConfirmPublishOpen(true);
  }

  function publish(version?: number) {
    if (
      version &&
      !confirm('将当前歌单与资料恢复到 v' + version + '（未保存草稿将被覆盖），并发布为新版本？')
    )
      return;
    if (!version && record && draftBaseVersion !== record.version &&
        !confirm('此草稿基于 v' + draftBaseVersion + '，发布会覆盖线上 v' + record.version + ' 的歌单和档案，确认已核对？')) return;
    setConfirmPublishOpen(false);
    setPreview(undefined);
    void run(
      async () => {
        const prevPublished = serverProfile;
        const prevVersion = record!.version;
        const next = await api<RecordData>(prefix + (version ? 'restore' : 'profile'), {
          expectedVersion: prevVersion,
          ...(version ? { version } : { profile }),
        });
        ++autosaveEpoch.current;
        removeDraft(next.profile.id);
        setDraftBaseVersion(next.version);
        setPendingAdoptedWishIds({});
        setStorageWarning('');
        setRecord({ ...record, ...next });
        setServerProfile(next.profile);
        setDirty(false);
        undoRef.current = null;
        setSingers((prev) => prev.map((s) => (s.id === next.profile.id ? { ...s, name: next.profile.name } : s)));
        const newlyAdded = !version && prevPublished ? addedSongs(prevPublished.songs, next.profile.songs) : [];
        const success = version
          ? `已恢复到 v${version} 并发布为 v${next.version}`
          : '已发布到线上 · v' + next.version;
        if (newlyAdded.length > 0) {
          setJustPublished({
            singerId: next.profile.id,
            fromVersion: prevVersion,
            toVersion: next.version,
            added: newlyAdded,
          });
          notify(
            `${success} · 新增 ${newlyAdded.length} 首`,
            'ok',
            false,
            {
              label: '制作上新战报',
              onClick: () => {
                setToolSection('release');
                setPage(6);
                notify('');
              },
            }
          );
        } else {
          setJustPublished(null);
          notify(success);
        }
        if (!version) {
          const adopted = Object.keys(pendingAdoptedWishIds).map(Number);
          const done = new Set<number>();
          for (let i = 0; i < adopted.length; i += 5) {
            await Promise.allSettled(adopted.slice(i, i + 5).map(async (wishId) => {
              await api(prefix + 'wishes/action', { wishId, wishAction: 'done' });
              done.add(wishId);
            }));
          }
          if (done.size) setWishes((rows) => rows.map((w) => done.has(w.id) ? { ...w, status: 'done' } : w));
          if (done.size < adopted.length) {
            setWishSyncError('歌单已发布，有 ' + (adopted.length - done.size) + ' 条许愿未能标已学，请在想听许愿中核对。');
          }
        }
        if (page === 3) await refreshHistory();
      },
      { isPublish: true }
    );
  }

  async function open(index: number) {
    setMoreOpen(false);
    if (index === 2) {
      const data = await api<{ wishes: WishRow[] }>(prefix + 'wishes');
      setWishes(data.wishes);
      setWishSyncError('');
    }
    if (index === 3) setHistoryError(false);
    if (index === 3 || index === 5)
      setEvents(await api<EventRow[]>(index === 3 ? prefix + 'history' : 'admin/audit'));
    if (index === 6 && page !== 6) setToolSection('overview');
    setPage(index);
  }

  function wishAction(wishId: number | undefined, action: 'done' | 'reopen' | 'delete' | 'clear_all') {
    if (action === 'clear_all' && !confirm('确定清空当前主播的全部想听许愿记录？此操作不可撤销。')) return;
    void run(async () => {
      await api(prefix + 'wishes/action', { wishId, wishAction: action });
      const data = await api<{ wishes: WishRow[] }>(prefix + 'wishes');
      setWishes(data.wishes);
      if (action === 'clear_all') notify('已清空想听许愿列表');
    });
  }

  function adoptWishToDraft(wish: WishRow) {
    if (!profile || pendingAdoptedWishIds[wish.id]) return;
    const counts = new Map<string, number>();
    for (const song of profile.songs) counts.set(song.style, (counts.get(song.style) ?? 0) + 1);
    const defaultStyle = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || '流行热歌';
    const nextSong: SongItem = {
      id: crypto.randomUUID(),
      title: wish.title,
      artist: wish.artist || undefined,
      lang: detectLang(wish.title),
      style: defaultStyle,
      isNew: true,
    };
    update(
      { ...profile, songs: sortSongsByLength([...profile.songs, nextSong]) },
      `已将《${wish.title}》加入歌单草稿（标为新学），记得点击保存并发布`,
      true
    );
    setPendingAdoptedWishIds((prev) => ({ ...prev, [wish.id]: nextSong.id }));
  }

  function accountAction(path: string, name?: string) {
    const own = path === 'admin/rotate';
    if (
      name === undefined &&
      !confirm(
        own
          ? '危险操作：即将轮换总管理员本人入口！旧链接与当前登录将立即失效，确认继续？'
          : '将立即撤销「' +
              accountLabel +
              '」的所有会话并使旧' +
              (path.endsWith('reset') ? '密码' : '入口') +
              '失效，继续？'
      )
    )
      return;
    void run(async () => {
      const result = await api<Credentials>(path, { name });
      setCopiedSecret('');
      show({ ...result, account: own ? '总管理员本人' : name ?? accountLabel });
      if (result.id) setSingers(await api('admin/singers'));
      if (!own) setEvents(await api('admin/audit'));
    });
  }

  function deleteSinger(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!admin || !deleteTarget || singers.length <= 1 || confirmName !== deleteTarget.name) return;
    void run(async () => {
      try {
        await api(base(deleteTarget.id) + 'delete', { confirmName });
        ++autosaveEpoch.current;
        clearDeletedSinger(deleteTarget.id);
        setRecoverable([]);
      } finally {
        setDeleteTarget(undefined);
      }
      setDirty(false);
      undoRef.current = null;
      try {
        const remaining = await api<Singer[]>('admin/singers');
        setSingers(remaining);
        await load(remaining[0].id);
      } catch {
        // Never let a failed refresh leave the deleted profile editable.
        location.reload();
        return;
      }
      notify('已删除「' + deleteTarget.name + '」。请保留管理员入口使用的域名。');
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
      notify('密码已更新，其他设备会话已退出');
    });
  }

  const shellStyle = { '--dock-h': dockHeight + 'px' } as CSSProperties;

  return (
    <main style={{ ...palette(theme), ...shellStyle }}>
      <div className="water" />
      {toast && (
        <div role="status" className={'notice' + (toast.kind === 'err' ? ' err' : '')}>
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              className="btn primary sm"
              disabled={busy}
              onClick={toast.action.onClick}
            >
              {toast.action.label}
            </button>
          )}
          {toast.canUndo && undoRef.current && (
            <button type="button" className="btn sm" disabled={busy} onClick={handleUndo}>
              撤销
            </button>
          )}
          <button
            type="button"
            className="noticeClose"
            aria-label="关闭提示"
            onClick={() => notify('')}
          >
            ×
          </button>
        </div>
      )}

      {!record || !profile ? (
        <div className="center">
          <article className="login">
            <div className="eyebrow">
              <span className="eyebrowDot" />
              <span>DAYLIGHT RECORD · STUDIO</span>
            </div>
            <div className="vinyl">
              <Avatar name={identity.info?.name || '白'} avatar={identity.info?.avatar} />
            </div>
            <h1>{identity.info?.name || '白昼声场'}</h1>
            <p className="loginSubtitle">创作者工作台</p>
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
                {loginError && <p className="loginError">{loginError}</p>}
                <button className="btn primary" disabled={busy}>
                  {busy ? '正在验证…' : '进入工作台'}
                  <ArrowRight />
                </button>
              </form>
            ) : (
              <>
                {loginError && <p className="loginError">{loginError}</p>}
                <button type="button" className="btn" disabled={busy} onClick={() => location.reload()}>
                  {busy ? '正在载入…' : '重新载入'}
                </button>
              </>
            )}
          </article>
        </div>
      ) : (
        <div className="shell" aria-busy={busy} inert={busy || undefined}>
          {/* Layer 1: Compact Stage Header */}
          <div className="container stageHead">
            <header className="heroBar">
              <div className="heroIdentity">
                <Avatar {...profile} sm />
                <div className="heroText">
                  <div className="eyebrow">
                    <span className="eyebrowDot" />
                    <span>DAYLIGHT RECORD · STUDIO</span>
                  </div>
                  <div className="heroTitleRow">
                    <h1>{profile.name || '未命名'}</h1>
                    <span className={'statusPill' + (dirty ? ' dirty' : '')}>
                      <span className="statusDot" />
                      {dirty ? '草稿未发布' : '已同步'} · v{record.version}
                    </span>
                  </div>
                </div>
              </div>

              <div className="row">
                {admin && (
                  <select
                    aria-label="切换主播"
                    value={profile.id}
                    onChange={(e) => {
                      const id = e.target.value;
                      if (discard()) void run(() => load(id, true));
                    }}
                  >
                    {singers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.slug}
                      </option>
                    ))}
                  </select>
                )}

                <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setQrOpen(true)}>
                  <QrCode />
                  专属二维码
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setToolSection('obs');
                    setPage(6);
                  }}
                >
                  <Monitor />
                  OBS 挂件
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={!dirty || busy}
                  onClick={requestPublish}
                >
                  <Save />
                  {publishing ? '发布中…' : '保存并发布'}
                </button>

                <div className="menuWrap">
                  <button
                    type="button"
                    className="btn ghost iconOnly"
                    aria-label="更多操作"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((v) => !v)}
                  >
                    <MoreHorizontal />
                  </button>
                  {moreOpen && (
                    <div className="popMenu">
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => {
                          setMoreOpen(false);
                          if (discard()) void run(() => load(profile.id, true));
                        }}
                      >
                        <RotateCcw />
                        重新载入线上版
                      </button>
                      <button
                        type="button"
                        className="btn ghost danger sm"
                        onClick={() => {
                          setMoreOpen(false);
                          if (discard())
                            void run(async () => {
                              await api('logout', {});
                              clearApprovedDrafts();
                              setDirty(false);
                              location.replace('/');
                            });
                        }}
                      >
                        <LogOut />
                        退出工作台
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>
          </div>

          {/* Layer 2: True Sticky 44px Underline Nav */}
          <div className="stickyNav">
            <div className="container stickyInner">
              <nav className="tabs">
                {(admin ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 6]).map((i) => (
                  <button
                    key={pages[i]}
                    type="button"
                    className="tabBtn"
                    aria-pressed={page === i}
                    onClick={() => void run(() => open(i))}
                  >
                    {pages[i]}
                  </button>
                ))}
              </nav>
            </div>
          </div>

          {/* Layer 3: Main Workspace Content */}
          <div className="container contentArea">
            {justPublished &&
              justPublished.singerId === profile.id &&
              justPublished.added.length > 0 &&
              page !== 6 && (
                <div className="draftBanner releaseBanner" role="status">
                  <div>
                    <strong>
                      v{justPublished.toVersion} 已发布 · 新增 {justPublished.added.length} 首曲目
                    </strong>
                    <small>
                      可直接生成「新歌到货」封面、分页新歌单与动态宣传文案 ZIP。
                    </small>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn primary sm"
                      onClick={() => {
                        setToolSection('release');
                        setPage(6);
                      }}
                    >
                      新增 {justPublished.added.length} 首 · 制作上新战报
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setJustPublished(null)}
                    >
                      稍后再说
                    </button>
                  </div>
                </div>
              )}
            {storageWarning && <p className="loginError" role="alert">{storageWarning}</p>}
            {wishSyncError && <p className="loginError" role="alert">{wishSyncError}</p>}
            {dirty && draftBaseVersion !== record.version && (
              <div className="draftBanner" role="alert">
                当前草稿基于 v{draftBaseVersion}，线上已更新至 v{record.version}。发布前请核对歌单与角色档案。
              </div>
            )}
            {recoverableDraft && (
              <div className="draftBanner" role="status">
                <div>
                  <strong>
                    发现 {recoverable.length} 份本机未发布草稿（保存于 {formatClock(recoverableDraft.savedAt)} · 基于 v
                    {recoverableDraft.baseVersion}）
                  </strong>
                  <small>
                    {recoverableDraft.baseVersion !== record.version
                      ? `线上已更新至 v${record.version}，恢复后请核对内容再发布。`
                      : '仅保存在当前浏览器，不含密码或登录凭据。'}
                  </small>
                </div>
                <div className="row">
                  <button type="button" className="btn primary sm" onClick={restoreLocalDraft}>
                    恢复草稿
                  </button>
                  <button type="button" className="btn ghost sm" onClick={discardLocalDraft}>
                    丢弃草稿
                  </button>
                </div>
              </div>
            )}

            {page === 0 && (
              <Songs
                key={profile.id}
                songs={profile.songs}
                accent={profile.theme.accent}
                update={(songs, summary, undoable) => update({ ...profile, songs }, summary, undoable)}
                onDockHeight={setDockHeight}
              />
            )}

            {page === 1 && <Details profile={profile} update={(p) => update(p)} />}

            {page === 2 && (
              <section className="sheet">
                <div className="line" style={{ marginBottom: 14 }}>
                  <div>
                    <h2 className="row" style={{ gap: 8 }}>
                      <Feather />
                      <span>想听许愿池</span>
                    </h2>
                    <small>
                      当前草稿状态：{profile.wishEnabled ? '已开启（发布后对观众可见）' : '已关闭（默认关闭，观众端不展示）'}
                    </small>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className={'btn sm' + (profile.wishEnabled ? ' primary' : '')}
                      aria-pressed={Boolean(profile.wishEnabled)}
                      onClick={() =>
                        update(
                          { ...profile, wishEnabled: !profile.wishEnabled || undefined },
                          !profile.wishEnabled
                            ? '已在草稿中开启想听许愿池，点击「保存并发布」生效'
                            : '已在草稿中关闭想听许愿池，点击「保存并发布」生效'
                        )
                      }
                    >
                      {profile.wishEnabled ? '关闭许愿池' : '开启许愿池'}
                    </button>
                    {wishes.length > 0 && (
                      <button
                        type="button"
                        className="btn ghost danger sm"
                        onClick={() => wishAction(undefined, 'clear_all')}
                      >
                        <Trash2 />
                        清空全部
                      </button>
                    )}
                  </div>
                </div>

                {!wishes.length ? (
                  <p style={{ textAlign: 'center', padding: '36px 0' }}>
                    {profile.wishEnabled
                      ? '还没有收到观众的想听许愿笺～'
                      : '许愿池当前处于关闭状态；开启并发布后，观众递交的想听歌名会按热度汇总在这里。'}
                  </p>
                ) : (
                  <div>
                    {wishes.map((w) => (
                      <div key={w.id} className={'eventRow' + (w.status === 'done' ? ' wishDone' : '')}>
                        <div>
                          <div className="row" style={{ gap: 8 }}>
                            <strong>{w.title}</strong>
                            {w.artist && <small>· {w.artist}</small>}
                            <span className="diffTag">{w.votes} 人想听</span>
                            {w.status === 'done' && <span className="summaryPill add">已收入/已学</span>}
                          </div>
                          <small>
                            {w.note ? `「${w.note}」 · ` : ''}
                            最近投递 {date(w.updated_at)}
                          </small>
                        </div>
                        <div className="row">
                          <button
                            type="button"
                            className="btn primary sm"
                            disabled={Boolean(pendingAdoptedWishIds[w.id])}
                            onClick={() => adoptWishToDraft(w)}
                          >
                            <Plus />
                            {pendingAdoptedWishIds[w.id] ? '已加入，待发布' : '加入歌单草稿'}
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => wishAction(w.id, w.status === 'done' ? 'reopen' : 'done')}
                          >
                            {w.status === 'done' ? '重新打开' : '标已学'}
                          </button>
                          <button
                            type="button"
                            className="btn ghost danger sm"
                            aria-label={'删除许愿 ' + w.title}
                            onClick={() => wishAction(w.id, 'delete')}
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {page === 4 && (
              <section className="sheet">
                <form className="stack narrow" onSubmit={passwordForm}>
                  <h2>修改本人密码</h2>
                  <p>修改成功后，其他设备上的登录会话将自动退出。</p>
                  <label className="field">
                    当前密码
                    <input
                      name="oldPassword"
                      type="password"
                      autoComplete="current-password"
                      maxLength={256}
                      required
                    />
                  </label>
                  <label className="field">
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
                  <button className="btn primary" disabled={busy}>
                    <Check />
                    确认修改
                  </button>
                </form>
              </section>
            )}

            {admin && page === 5 && (
              <div className="sheetGrid">
                <section className="sheet">
                  <h2>当前主播账号 · {accountLabel}</h2>
                  <div className="wash">
                    <div className="line">
                      <strong>{host}</strong>
                      <div className="row">
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => accountAction(prefix + 'reset')}
                        >
                          重置主播密码
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => accountAction(prefix + 'rotate')}
                        >
                          轮换主播入口
                        </button>
                      </div>
                    </div>
                  </div>
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      accountAction('admin/singers', String(new FormData(e.currentTarget).get('name')));
                    }}
                  >
                    <label className="field" style={{ flex: '1 1 220px' }}>
                      <input
                        aria-label="新主播名称"
                        placeholder="输入新主播名称"
                        required
                        maxLength={60}
                        name="name"
                      />
                    </label>
                    <button className="btn primary">新增主播并生成入口</button>
                  </form>
                </section>

                <section className="sheet dangerZone">
                  <h3 className="row" style={{ gap: 6 }}>
                    <AlertTriangle />
                    <span>危险操作区 · 主播数据</span>
                  </h3>
                  <p>
                    {singers.length <= 1
                      ? '至少保留一位主播。'
                      : '将永久删除当前主播的歌单、历史快照、棉花糖活动及全部来信和账号，所有登录会话及入口立即失效。'}
                  </p>
                  <button
                    type="button"
                    className="btn danger sm"
                    disabled={busy || singers.length <= 1}
                    onClick={() => {
                      setConfirmName('');
                      setDeleteTarget(singers.find((s) => s.id === profile.id));
                    }}
                  >
                    删除当前主播
                  </button>
                </section>

                <section className="sheet dangerZone">
                  <h3 className="row" style={{ gap: 6 }}>
                    <AlertTriangle />
                    <span>危险操作区 · 管理员本人入口</span>
                  </h3>
                  <p style={{ margin: 0 }}>
                    轮换后旧链接与当前登录立即失效，请务必立即保存弹窗中展示的新链接。
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn danger sm"
                      onClick={() => accountAction('admin/rotate')}
                    >
                      轮换总管理员本人入口
                    </button>
                  </div>
                </section>
              </div>
            )}

            {(page === 3 || page === 5) && (
              <section className="sheet" style={page === 5 ? { marginTop: 16 } : undefined}>
                <h2 className="row" style={{ gap: 8 }}>
                  <History />
                  <span>{page === 3 ? '历史快照' : '操作审计 · 最近 200 条'}</span>
                </h2>
                {page === 3 && historyError && (
                  <div className="toolErrorBanner" role="alert">
                    历史列表刷新失败，以下列表可能已过期。
                    <button type="button" className="btn sm" onClick={() => void run(refreshHistory)}>重试刷新</button>
                  </div>
                )}
                <div>
                  {events.map((row, i) => {
                    const previous = events[i + 1];
                    const prevCount = page === 3 && previous?.version !== undefined && row.version === previous.version + 1
                      ? previous.count : undefined;
                    const delta =
                      row.count !== undefined && prevCount !== undefined ? row.count - prevCount : null;
                    return (
                      <div key={i} className="eventRow">
                        <div>
                          <strong>
                            {row.version && 'v' + row.version + ' · '}
                            {row.action}
                          </strong>
                          {delta !== null && delta !== 0 && (
                            <span className="diffTag">
                              {delta > 0 ? '+' + delta : delta} 首
                            </span>
                          )}
                          <small>
                            {date(row.created_at)} · {row.actor} · {row.target ?? row.count + ' 首'}
                          </small>
                        </div>
                        {row.version && (
                          <div className="row">
                            <button
                              type="button"
                              className="btn sm"
                              onClick={() =>
                                void run(async () => {
                                  setPreviewSearch('');
                                  setPreview(await api(prefix + 'history/' + row.version));
                                })
                              }
                            >
                              查看
                            </button>
                            <button
                              type="button"
                              className="btn sm"
                              disabled={row.version === record.version}
                              onClick={() => publish(row.version)}
                            >
                              恢复并发布
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {page === 6 && serverProfile && (
              <Toolbox
                onCatalogVersionChange={refreshCatalog}
                publishedProfile={serverProfile}
                publishedVersion={record.version}
                volume={record.volume}
                shareUrl={songbookUrl(serverProfile.id, record.slug)}
                apiPrefix={prefix}
                dirty={dirty}
                canSyncStage={
                  !admin &&
                  identity.role === 'singer' &&
                  identity.singerId === serverProfile.id
                }
                getCsrf={() => csrf}
                requestAvatar={requestAvatar}
                section={toolSection}
                justPublished={justPublished}
                onSelectSection={setToolSection}
                onOpenQr={() => setQrOpen(true)}
                onNotify={(msg, kind) => notify(msg, kind)}
              />
            )}
          </div>
        </div>
      )}

      {admin && deleteTarget && (
        <Modal title="删除当前主播" locked={busy} close={() => setDeleteTarget(undefined)}>
          <form className="stack" onSubmit={deleteSinger}>
            <p>
              即将永久删除「{deleteTarget.name}」的歌单、全部快照、棉花糖活动及全部来信、主播账号，无法撤销。管理员入口不受影响。
              {dirty && '未发布的草稿也将丢失。'}
            </p>
            <strong>{deleteTarget.slug}.vsinglist.top</strong>
            <label className="field">
              请输入已发布的完整主播名「{deleteTarget.name}」确认
              <input
                required
                name="confirmName"
                autoComplete="off"
                maxLength={60}
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
              />
            </label>
            <div className="modalFoot">
              <button type="button" className="btn" disabled={busy} onClick={() => setDeleteTarget(undefined)}>
                取消
              </button>
              <button className="btn danger" disabled={busy || confirmName !== deleteTarget.name}>
                确认永久删除
              </button>
            </div>
          </form>
        </Modal>
      )}
      {qrOpen && record && (serverProfile ?? profile) && (
        <QrShareModal
          singer={serverProfile ?? profile!}
          url={songbookUrl((serverProfile ?? profile!).id, record.slug)}
          volume={record.volume}
          requestAvatar={requestAvatar}
          onClose={() => setQrOpen(false)}
        />
      )}
      {confirmPublishOpen && profile && draftSummary && (
        <Modal
          title={'发布前变化摘要 · v' + record.version + ' → v' + (record.version + 1)}
          locked={busy}
          close={() => setConfirmPublishOpen(false)}
        >
          {draftBaseVersion !== record.version && (
            <p role="alert" className="loginError">
              草稿基于 v{draftBaseVersion}，发布会覆盖当前线上 v{record.version} 的歌单和档案。
            </p>
          )}
          <div className="summaryStats">
            <span className="summaryPill add">新增 {draftSummary.added.length} 首</span>
            <span className="summaryPill mod">修改 {draftSummary.modified.length} 首</span>
            <span className="summaryPill del">移除 {draftSummary.removed.length} 首</span>
          </div>
          {(draftSummary.priceChanged > 0 || draftSummary.featuredChanged > 0) && (
            <p style={{ margin: 0 }}>
              其中
              {draftSummary.priceChanged > 0 ? ` ${draftSummary.priceChanged} 首调整了礼物档位` : ''}
              {draftSummary.priceChanged > 0 && draftSummary.featuredChanged > 0 ? '，' : ''}
              {draftSummary.featuredChanged > 0 ? ` ${draftSummary.featuredChanged} 首变更了代表作状态` : ''}
              。
            </p>
          )}
          {draftSummary.metaChanges.length > 0 && (
            <div className="wash">
              <strong>资料与外观变更：</strong>
              {draftSummary.metaChanges.join('、')}
            </div>
          )}
          {(draftSummary.added.length > 0 || draftSummary.removed.length > 0) && (
            <div className="previewList">
              {draftSummary.added.slice(0, 6).map((s) => (
                <div key={'add-' + s.id}>
                  + {s.title}
                  {s.artist ? ` - ${s.artist}` : ''}
                </div>
              ))}
              {draftSummary.added.length > 6 && (
                <div>…及其他 {draftSummary.added.length - 6} 首新增曲目</div>
              )}
              {draftSummary.removed.slice(0, 6).map((s) => (
                <div key={'del-' + s.id} style={{ color: '#b93848' }}>
                  - {s.title}
                  {s.artist ? ` - ${s.artist}` : ''}
                </div>
              ))}
              {draftSummary.removed.length > 6 && (
                <div style={{ color: '#b93848' }}>
                  …及其他 {draftSummary.removed.length - 6} 首移除曲目
                </div>
              )}
            </div>
          )}
          {draftSummary.added.length === 0 &&
            draftSummary.modified.length === 0 &&
            draftSummary.removed.length === 0 &&
            draftSummary.metaChanges.length === 0 && (
              <p style={{ margin: 0 }}>未检测到实质字段差异，仍可直接发布为新版本。</p>
            )}
          <div className="modalFoot">
            <small>发布后所有观众页面将自动同步</small>
            <div className="row">
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                onClick={() => setConfirmPublishOpen(false)}
              >
                返回检查
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={() => publish()}>
                <Check />
                确认发布到线上
              </button>
            </div>
          </div>
        </Modal>
      )}
      {preview && (
        <Modal
          title={'v' + preview.version + ' · ' + preview.profile.name}
          locked={busy}
          close={() => setPreview(undefined)}
        >
          <p style={{ margin: 0 }}>{preview.profile.subtitle}</p>
          <div className="wash">
            <strong>{preview.profile.radioLabel}</strong>
            <p>{preview.profile.announcement}</p>
          </div>
          <div className="searchBox" style={{ maxWidth: 'none' }}>
            <Search />
            <input
              type="search"
              placeholder={'在 ' + preview.profile.songs.length + ' 首历史曲目中搜索…'}
              value={previewSearch}
              onChange={(e) => setPreviewSearch(e.target.value)}
            />
          </div>
          <div className="previewList" style={{ maxHeight: 240 }}>
            {preview.profile.songs
              .filter((s) =>
                [s.title, s.artist, s.style]
                  .join(' ')
                  .toLowerCase()
                  .includes(previewSearch.trim().toLowerCase())
              )
              .map((s) => (
                <div key={s.id} style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
                  <strong>{s.title}</strong> · {s.artist || '—'} · {s.style} · {priceLabel(s) || '免费'}
                </div>
              ))}
          </div>
          <div className="modalFoot">
            <small>共 {preview.profile.songs.length} 首曲目</small>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => setPreview(undefined)}>
                关闭
              </button>
              <button
                type="button"
                className="btn primary sm"
                disabled={busy || preview.version === record?.version}
                onClick={() => publish(preview.version)}
              >
                恢复此版本并发布
              </button>
            </div>
          </div>
        </Modal>
      )}

      {secrets && (
        <Modal title={'请立即安全保存（仅显示一次） · ' + secrets.account} close={() => show(undefined)} locked>
          <p style={{ margin: 0 }}>
            以下敏感凭据关闭后无法再次查看。若轮换了管理员本人入口，请保存新链接后使用新链接重新登录。
          </p>
          {copiedSecret === 'fail' && (
            <p className="loginError" role="alert">
              自动复制失败，请手动全选下方内容复制并保存
            </p>
          )}
          {secrets.url && (
            <label className="field">
              专属隐藏入口链接
              <div className="secretField">
                <textarea readOnly rows={2} value={secrets.url} onFocus={(e) => e.target.select()} />
                <button
                  type="button"
                  className="btn sm"
                  onClick={async (e) => {
                    const dlg = e.currentTarget.closest('dialog');
                    const ok = await copyToClipboard(secrets.url!, dlg);
                    setCopiedSecret(ok ? 'url' : 'fail');
                  }}
                >
                  <Copy />
                  {copiedSecret === 'url' ? '已复制' : '复制'}
                </button>
              </div>
            </label>
          )}
          {secrets.password && (
            <label className="field">
              新密码
              <div className="secretField">
                <input readOnly value={secrets.password} onFocus={(e) => e.target.select()} />
                <button
                  type="button"
                  className="btn sm"
                  onClick={async (e) => {
                    const dlg = e.currentTarget.closest('dialog');
                    const ok = await copyToClipboard(secrets.password!, dlg);
                    setCopiedSecret(ok ? 'pwd' : 'fail');
                  }}
                >
                  <Copy />
                  {copiedSecret === 'pwd' ? '已复制' : '复制'}
                </button>
              </div>
            </label>
          )}
          <div className="modalFoot">
            <span />
            <button type="button" className="btn primary" onClick={() => show(undefined)}>
              <Check />
              我已安全保存，关闭
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
