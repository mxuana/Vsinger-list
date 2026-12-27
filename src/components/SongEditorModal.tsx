import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Trash2, Sparkles, Upload, Plus } from 'lucide-react';
import { BiliBadgeType, SingerProfile, SongItem } from '../types';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from './BiliBadge';
import { detectLang, PRESET_THEMES } from '../hooks/useSingersStore';

const BADGE_OPTIONS: Array<{ type: BiliBadgeType | 'none'; label: string }> = [
  { type: 'none', label: '无标 · 免费' },
  ...ALL_BADGE_TYPES.map((type) => ({ type, label: BILI_BADGE_META[type].name })),
];

const DEFAULT_STYLES = [
  '温柔抒情',
  '流行热歌',
  '古风国风',
  '民谣故事',
  '日系 ACG',
  '欧美英文',
  '红歌经典',
  '粤语经典',
];

/* ================= 1. ADD / EDIT SONG MODAL ================= */
interface SongFormModalProps {
  open: boolean;
  editingSong: SongItem | null;
  existingStyles: string[];
  accent: string;
  onClose: () => void;
  onSave: (data: Omit<SongItem, 'id'>, existingId?: string) => void;
  onDelete?: (songId: string) => void;
}

export const SongFormModal: React.FC<SongFormModalProps> = ({
  open,
  editingSong,
  existingStyles,
  accent,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [style, setStyle] = useState('温柔抒情');
  const [lang, setLang] = useState<'zh' | 'ja' | 'en'>('zh');
  const [badgeType, setBadgeType] = useState<BiliBadgeType | 'none'>('none');
  const [scAmount, setScAmount] = useState('¥30');
  const [isNew, setIsNew] = useState(false);

  const styleSuggestions = Array.from(new Set([...existingStyles, ...DEFAULT_STYLES]));

  useEffect(() => {
    if (!open) return;
    if (editingSong) {
      setTitle(editingSong.title);
      setArtist(editingSong.artist || '');
      setStyle(editingSong.style);
      setLang(editingSong.lang);
      setBadgeType(editingSong.price?.type || 'none');
      setScAmount(
        editingSong.price?.type === 'sc' && editingSong.price.label
          ? editingSong.price.label.replace(/^SC\s*/i, '')
          : '¥30'
      );
      setIsNew(Boolean(editingSong.isNew));
    } else {
      setTitle('');
      setArtist('');
      setStyle(existingStyles[0] || '温柔抒情');
      setLang('zh');
      setBadgeType('none');
      setScAmount('¥30');
      setIsNew(true);
    }
  }, [open, editingSong, existingStyles]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const price =
      badgeType === 'none'
        ? undefined
        : {
            type: badgeType,
            label:
              badgeType === 'sc'
                ? `SC ${scAmount.trim() || '¥30'}`
                : BILI_BADGE_META[badgeType].name,
          };

    onSave(
      {
        title: cleanTitle,
        artist: artist.trim() || undefined,
        style: style.trim() || '温柔抒情',
        lang,
        price,
        isNew: isNew || undefined,
      },
      editingSong?.id
    );
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#252A36]/25 backdrop-blur-xs"
          />
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="relative z-10 w-full max-w-md rounded-t-3xl bg-[#FAFAF7] p-6 shadow-2xl ring-1 ring-black/8 sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-3.5">
              <h3 className="font-display-serif text-[19px] font-medium text-[var(--text-primary)]">
                {editingSong ? '编辑曲目' : '添加新歌'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Song Title & Artist */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)]">歌名 *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (!editingSong) setLang(detectLang(e.target.value));
                    }}
                    placeholder="例如：晴天"
                    className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-2 text-[14px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)]">
                    原唱 / 翻唱版本（可选）
                  </label>
                  <input
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="例如：周杰伦 / 戏腔版"
                    className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-2 text-[14px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Style & Language */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[12px] text-[var(--text-secondary)]">歌曲风格</label>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {(['zh', 'ja', 'en'] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setLang(l)}
                        className="cursor-pointer rounded-full px-2 py-0.5 transition-colors"
                        style={{
                          backgroundColor: lang === l ? accent : 'rgba(37,42,54,0.06)',
                          color: lang === l ? '#fff' : 'var(--text-secondary)',
                        }}
                      >
                        {l === 'zh' ? '中文' : l === 'ja' ? '日文' : '英文'}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder="输入或点选下方风格"
                  className="mt-1.5 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {styleSuggestions.slice(0, 8).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStyle(s)}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11.5px] transition-all"
                      style={{
                        backgroundColor: style === s ? `${accent}18` : '#FFFFFF',
                        color: style === s ? accent : 'var(--text-secondary)',
                        boxShadow:
                          style === s
                            ? `inset 0 0 0 1px ${accent}`
                            : 'inset 0 0 0 1px rgba(37,42,54,0.08)',
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bilibili Price / Guard Badge */}
              <div>
                <label className="text-[12px] text-[var(--text-secondary)]">
                  B 站标识与点歌档位
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {BADGE_OPTIONS.map((opt) => {
                    const selected = badgeType === opt.type;
                    const meta = opt.type !== 'none' ? BILI_BADGE_META[opt.type] : null;
                    return (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => setBadgeType(opt.type)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] transition-all"
                        style={{
                          color: meta ? meta.color : 'var(--text-primary)',
                          boxShadow: selected
                            ? `inset 0 0 0 1.5px ${meta ? meta.color : accent}`
                            : 'inset 0 0 0 1px rgba(37,42,54,0.09)',
                          backgroundColor: selected
                            ? meta
                              ? meta.bgTint
                              : `${accent}12`
                            : '#FFFFFF',
                        }}
                      >
                        {meta && (
                          <img src={meta.iconSrc} alt="" className="h-3.5 w-3.5 object-contain" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                {badgeType === 'sc' && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[12px] text-[var(--text-secondary)]">SC 金额：</span>
                    <input
                      type="text"
                      value={scAmount}
                      onChange={(e) => setScAmount(e.target.value)}
                      placeholder="¥30"
                      className="w-24 rounded-lg border border-[var(--hairline-strong)] bg-white px-2.5 py-1 text-[13px] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* 「新学」 Toggle */}
              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-[#ECFBF3]/70 px-3.5 py-2.5 ring-1 ring-[#1D8A5E]/15">
                <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[#1D8A5E]">
                  <Sparkles className="h-4 w-4" />
                  <span>标记为「近期新学」</span>
                </span>
                <input
                  type="checkbox"
                  checked={isNew}
                  onChange={(e) => setIsNew(e.target.checked)}
                  className="h-4 w-4 accent-[#1D8A5E]"
                />
              </label>
            </div>

            {/* Footer Actions */}
            <div className="mt-6 flex items-center justify-between gap-3">
              {editingSong && onDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(editingSong.id);
                    onClose();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] text-[#C84B4B] hover:bg-[#C84B4B]/8"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>删除</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-black/5"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-full px-5 py-2 text-[13px] font-medium text-white shadow-sm transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accent }}
                >
                  {editingSong ? '保存修改' : '确认添加'}
                </button>
              </div>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
};

/* ================= 2. BATCH PASTE IMPORT MODAL ================= */
interface BatchImportModalProps {
  open: boolean;
  existingStyles: string[];
  accent: string;
  onClose: () => void;
  onImport: (rawText: string, style: string, markAsNew: boolean) => void;
}

export const BatchImportModal: React.FC<BatchImportModalProps> = ({
  open,
  existingStyles,
  accent,
  onClose,
  onImport,
}) => {
  const [text, setText] = useState('');
  const [style, setStyle] = useState(existingStyles[0] || '温柔抒情');
  const [markAsNew, setMarkAsNew] = useState(true);

  const previewCount = text
    .split(/[\n,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onImport(text, style, markAsNew);
    setText('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#252A36]/25 backdrop-blur-xs"
          />
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="relative z-10 w-full max-w-lg rounded-t-3xl bg-[#FAFAF7] p-6 shadow-2xl ring-1 ring-black/8 sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-3.5">
              <h3 className="font-display-serif text-[19px] font-medium text-[var(--text-primary)]">
                批量粘贴导入歌单
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              支持逗号、顿号或换行分隔，自动去重并按字数归位。想顺手标歌手可直接写：
              <code className="mx-1 rounded bg-black/5 px-1.5 py-0.5 text-[11.5px]">
                晴天 - 周杰伦
              </code>
            </p>

            <textarea
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'晴天 - 周杰伦，泡沫 - 邓紫棋\n探窗 - 戏腔版\n起风了'}
              className="mt-3 w-full rounded-2xl border border-[var(--hairline-strong)] bg-white p-3.5 text-[13.5px] leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[12px] text-[var(--text-secondary)]">默认风格：</span>
                <input
                  type="text"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="w-28 rounded-lg border border-[var(--hairline-strong)] bg-white px-2.5 py-1 text-[12.5px] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] text-[#1D8A5E]">
                <input
                  type="checkbox"
                  checked={markAsNew}
                  onChange={(e) => setMarkAsNew(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#1D8A5E]"
                />
                <span>全部标为「新学」</span>
              </label>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <span className="text-[12px] text-[var(--text-secondary)]">
                已识别 <strong className="text-[var(--text-primary)]">{previewCount}</strong> 条曲目
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-black/5"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={previewCount === 0}
                  className="cursor-pointer rounded-full px-5 py-2 text-[13px] font-medium text-white shadow-sm disabled:opacity-40"
                  style={{ backgroundColor: accent }}
                >
                  一键导入
                </button>
              </div>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
};

/* ================= 3. EDIT SINGER / ADD NEW VSINGER MODAL ================= */
interface SingerProfileModalProps {
  open: boolean;
  mode: 'edit' | 'create';
  singer: SingerProfile;
  canDelete: boolean;
  onClose: () => void;
  onSaveEdit: (patch: Partial<Omit<SingerProfile, 'id' | 'songs'>>) => void;
  onCreateNew: (profile: Omit<SingerProfile, 'songs'>) => void;
  onDeleteSinger: () => void;
}

export const SingerProfileModal: React.FC<SingerProfileModalProps> = ({
  open,
  mode,
  singer,
  canDelete,
  onClose,
  onSaveEdit,
  onCreateNew,
  onDeleteSinger,
}) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [bio, setBio] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [radioLabel, setRadioLabel] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [spaceUrl, setSpaceUrl] = useState('');
  const [copyPrefix, setCopyPrefix] = useState('点歌 ');
  const [avatar, setAvatar] = useState<string | undefined>(undefined);
  const [themeId, setThemeId] = useState(PRESET_THEMES[0].id);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit') {
      setName(singer.name);
      setSlug(singer.id);
      setBio(singer.bio);
      setSubtitle(singer.subtitle);
      setRadioLabel(singer.radioLabel);
      setAnnouncement(singer.announcement);
      setSpaceUrl(singer.spaceUrl);
      setCopyPrefix(singer.copyPrefix);
      setAvatar(singer.avatar);
      const matched = PRESET_THEMES.find((t) => t.theme.accent === singer.theme.accent);
      setThemeId(matched?.id || PRESET_THEMES[0].id);
    } else {
      setName('');
      setSlug('');
      setBio('把喜欢听的歌都收进这张日光唱片');
      setSubtitle('温柔歌回 · 跨语种曲库');
      setRadioLabel('直播小广播');
      setAnnouncement('欢迎来直播间听歌！点击任意歌名即可复制点歌指令。');
      setSpaceUrl('https://space.bilibili.com/');
      setCopyPrefix('点歌 ');
      setAvatar(undefined);
      setThemeId(PRESET_THEMES[2].id);
    }
  }, [open, mode, singer]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatar(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const chosenTheme = PRESET_THEMES.find((t) => t.id === themeId)?.theme || PRESET_THEMES[0].theme;

    if (mode === 'edit') {
      onSaveEdit({
        name: name.trim(),
        bio: bio.trim(),
        subtitle: subtitle.trim(),
        radioLabel: radioLabel.trim() || '小广播',
        announcement: announcement.trim(),
        spaceUrl: spaceUrl.trim() || 'https://www.bilibili.com',
        copyPrefix,
        avatar,
        avatarFallbackText: Array.from(name.trim())[0] || 'V',
        theme: chosenTheme,
      });
    } else {
      const cleanId =
        slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-_]/g, '') || `vsinger-${Date.now().toString(36)}`;
      onCreateNew({
        id: cleanId,
        name: name.trim(),
        englishTag: `VOL. NEW · DAYLIGHT RECORD`,
        avatar,
        avatarFallbackText: Array.from(name.trim())[0] || 'V',
        bio: bio.trim() || '欢迎来到我的专属歌单',
        subtitle: subtitle.trim() || '个人专属曲库',
        uid: '',
        spaceUrl: spaceUrl.trim() || 'https://www.bilibili.com',
        radioLabel: radioLabel.trim() || `${name.trim()} 的小广播`,
        announcement: announcement.trim(),
        copyPrefix,
        theme: chosenTheme,
      });
    }
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#252A36]/25 backdrop-blur-xs"
          />
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="relative z-10 max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#FAFAF7] p-6 shadow-2xl ring-1 ring-black/8 sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-3.5">
              <h3 className="font-display-serif text-[19px] font-medium text-[var(--text-primary)]">
                {mode === 'edit' ? `编辑歌手 · ${singer.name}` : '新增一位 Vsinger'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {/* Avatar Upload */}
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-white ring-2 ring-black/8">
                  {avatar ? (
                    <img src={avatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-lg text-[var(--text-secondary)]">
                      {name ? Array.from(name)[0] : <Plus className="h-5 w-5" />}
                    </div>
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] shadow-xs ring-1 ring-black/10 hover:bg-black/2">
                  <Upload className="h-3.5 w-3.5" />
                  <span>上传本地头像</span>
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)]">Vsinger 昵称 *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="例如：酸奶Moxy_"
                    className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                {mode === 'create' ? (
                  <div>
                    <label className="text-[12px] text-[var(--text-secondary)]">
                      专属链接后缀（英文/数字）
                    </label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="例如：hoshino"
                      className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-[12px] text-[var(--text-secondary)]">点歌复制前缀</label>
                    <input
                      type="text"
                      value={copyPrefix}
                      onChange={(e) => setCopyPrefix(e.target.value)}
                      placeholder="点歌 "
                      className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-[12px] text-[var(--text-secondary)]">个性签名</label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)]">副标题 / 声线标签</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[12px] text-[var(--text-secondary)]">小广播标题</label>
                  <input
                    type="text"
                    value={radioLabel}
                    onChange={(e) => setRadioLabel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[12px] text-[var(--text-secondary)]">公告与点歌说明</label>
                <textarea
                  rows={2}
                  value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-2 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[12px] text-[var(--text-secondary)]">B 站主页 / 直播间链接</label>
                <input
                  type="url"
                  value={spaceUrl}
                  onChange={(e) => setSpaceUrl(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3 py-1.5 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {/* Daylight Theme Preset Picker */}
              <div>
                <label className="text-[12px] text-[var(--text-secondary)]">专属日光唱片主题色</label>
                <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PRESET_THEMES.map((preset) => {
                    const active = themeId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setThemeId(preset.id)}
                        className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-2.5 py-2 text-[12px] transition-all"
                        style={{
                          boxShadow: active
                            ? `inset 0 0 0 1.5px ${preset.theme.accent}`
                            : 'inset 0 0 0 1px rgba(37,42,54,0.08)',
                        }}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full"
                          style={{ backgroundColor: preset.theme.accent }}
                        />
                        <span className="truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-3">
              {mode === 'edit' && canDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`确定要移除歌手「${singer.name}」的歌单吗？`)) {
                      onDeleteSinger();
                      onClose();
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-2 text-[12.5px] text-[#C84B4B] hover:bg-[#C84B4B]/8"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>移除歌手</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-full px-4 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-black/5"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-full px-5 py-2 text-[13px] font-medium text-white shadow-sm"
                  style={{ backgroundColor: singer.theme.accent }}
                >
                  {mode === 'edit' ? '保存设置' : '创建并切换'}
                </button>
              </div>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
};
