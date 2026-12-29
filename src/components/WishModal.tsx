import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Send, Sparkles, X } from 'lucide-react';
import type { SingerProfile } from '../types';

interface WishModalProps {
  open: boolean;
  singer: SingerProfile;
  slug: string;
  lockedByHost: boolean;
  initialTitle?: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function WishModal({
  open,
  singer,
  slug,
  lockedByHost,
  initialTitle = '',
  onClose,
  onNotify,
}: WishModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [artist, setArtist] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ title: string; votes: number; merged: boolean } | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setArtist('');
      setNote('');
      setError('');
      setDone(null);
    }
  }, [open, initialTitle]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('请填写想听的歌名');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const suffix = lockedByHost ? '' : '?slug=' + encodeURIComponent(slug);
      const res = await fetch('/api/wishes' + suffix, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          artist: artist.trim(),
          note: note.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || '暂时无法递交许愿笺，请稍后再试');
        return;
      }
      setDone({ title: data.title || cleanTitle, votes: data.votes || 1, merged: Boolean(data.merged) });
      onNotify(`已递交想听许愿笺《${data.title || cleanTitle}》`);
    } catch {
      setError('网络连接异常，请稍后再试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#191F2B]/38"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="想听许愿笺"
            initial={{ opacity: 0, y: 10, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.975 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="sea-dialog relative z-10 max-h-[92dvh] w-full max-w-[440px] overflow-y-auto overscroll-contain rounded-3xl p-6 shadow-2xl ring-1 ring-black/10"
            style={{ background: singer.theme.bgPage }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-65"
              style={{ background: singer.theme.noticeGradient }}
            />
            <div className="relative z-10">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-editorial flex items-center gap-1.5 text-[10.5px] tracking-[0.2em] text-[var(--text-secondary)] uppercase">
                    <Sparkles className="h-3 w-3" style={{ color: singer.theme.accent }} />
                    <span>WISH NOTE · {singer.name}</span>
                  </div>
                  <h2 className="font-display-serif mt-1 text-[20px] font-medium text-[var(--text-primary)]">
                    递一张想听许愿笺
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭许愿笺"
                  className="cursor-pointer rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                {singer.wishNote || `歌单里还没找到想听的歌？把歌名留给 ${singer.name}，同名许愿会自动合并计票～`}
              </p>

              {done ? (
                <div className="mt-5 rounded-2xl bg-white/85 p-5 text-center ring-1 ring-black/6">
                  <div
                    className="mx-auto flex h-10 w-10 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: singer.theme.accent }}
                  >
                    <Check className="h-5 w-5" />
                  </div>
                  <p className="font-display-serif mt-3 text-[16px] font-medium text-[var(--text-primary)]">
                    已收到《{done.title}》
                  </p>
                  <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                    {done.merged
                      ? `和大家想到一块去啦，目前已有 ${done.votes} 人想听这首歌`
                      : `已夹进 ${singer.name} 的许愿册（目前 ${done.votes} 人想听）`}
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDone(null);
                        setTitle('');
                        setArtist('');
                        setNote('');
                      }}
                      className="cursor-pointer rounded-full bg-black/[0.05] px-4 py-1.5 text-[12.5px] text-[var(--text-primary)] hover:bg-black/[0.09]"
                    >
                      再写一首
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="cursor-pointer rounded-full px-4 py-1.5 text-[12.5px] font-medium text-white"
                      style={{ backgroundColor: singer.theme.accent }}
                    >
                      返回歌单
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      想听的歌名 <span style={{ color: singer.theme.accent }}>*</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="例如：群青 / 富士山下"
                      className="mt-1 w-full rounded-xl bg-white/90 px-3.5 py-2 text-[13.5px] text-[var(--text-primary)] ring-1 ring-black/10 focus:ring-2 focus:ring-[var(--accent)] focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      原唱 / 版本（选填）
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      placeholder="例如：YOASOBI / 戏腔版"
                      className="mt-1 w-full rounded-xl bg-white/90 px-3.5 py-2 text-[13.5px] text-[var(--text-primary)] ring-1 ring-black/10 focus:ring-2 focus:ring-[var(--accent)] focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      一句话寄语（选填，仅主播可见）
                    </span>
                    <input
                      type="text"
                      maxLength={100}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="比如：这首歌副歌超适合你的声线！"
                      className="mt-1 w-full rounded-xl bg-white/90 px-3.5 py-2 text-[13.5px] text-[var(--text-primary)] ring-1 ring-black/10 focus:ring-2 focus:ring-[var(--accent)] focus:outline-none"
                    />
                  </label>

                  {error && (
                    <p role="alert" className="rounded-xl bg-[#FDF2F2] px-3 py-2 text-[12px] text-[#B93848]">
                      {error}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] text-[var(--text-secondary)] hover:bg-black/5"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
                      style={{ backgroundColor: singer.theme.accent }}
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{submitting ? '递交中…' : '递交许愿笺'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
