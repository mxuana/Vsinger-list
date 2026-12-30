import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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
  const reducedMotion = useReducedMotion();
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
            className="sb-overlay absolute inset-0"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="想听许愿笺"
            initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.975 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="sea-dialog sb-panel relative z-10 max-h-[92dvh] w-full max-w-[440px] overflow-y-auto overscroll-contain"
          >
            <div className="sea-dialog-inner p-5 wrap-anywhere sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-editorial flex items-center gap-1.5 text-[10.5px] tracking-[0.2em] text-[var(--sb-sub,var(--text-secondary))] uppercase">
                    <Sparkles className="sb-emphasis h-3 w-3" />
                    <span>WISH NOTE · {singer.name}</span>
                  </div>
                  <h2 className="font-display-serif mt-1 text-[19px] font-semibold text-[var(--sb-ink,var(--text-primary))]">
                    递一张想听许愿笺
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭许愿笺"
                  className="sb-round"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--sb-sub,var(--text-secondary))]">
                {singer.wishNote || `歌单里还没找到想听的歌？把歌名留给 ${singer.name}，同名许愿会自动合并计票～`}
              </p>

              {done ? (
                <div className="sb-card mt-5 p-5 text-center">
                  <div
                    className="mx-auto flex h-10 w-10 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: 'var(--control-ink)' }}
                  >
                    <Check className="h-5 w-5" />
                  </div>
                  <p className="font-display-serif mt-3 text-[16px] font-medium text-[var(--sb-ink,var(--text-primary))]">
                    已收到《{done.title}》
                  </p>
                  <p className="mt-1 text-[12.5px] text-[var(--sb-sub,var(--text-secondary))]">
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
                      className="sb-secondary min-h-10 px-4 text-[13px]"
                    >
                      再写一首
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="sb-primary min-h-10 px-4 text-[13px]"
                    >
                      返回歌单
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--sb-sub,var(--text-secondary))]">
                      想听的歌名 <span className="sb-emphasis">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="例如：群青 / 富士山下"
                      className="sb-field mt-1 w-full px-3.5 py-2 text-[16px] sm:text-[13.5px]"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--sb-sub,var(--text-secondary))]">
                      原唱 / 版本（选填）
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      placeholder="例如：YOASOBI / 戏腔版"
                      className="sb-field mt-1 w-full px-3.5 py-2 text-[16px] sm:text-[13.5px]"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[12px] font-medium text-[var(--sb-sub,var(--text-secondary))]">
                      一句话寄语（选填，仅主播可见）
                    </span>
                    <input
                      type="text"
                      maxLength={100}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="比如：这首歌副歌超适合你的声线！"
                      className="sb-field mt-1 w-full px-3.5 py-2 text-[16px] sm:text-[13.5px]"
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
                      className="sb-secondary min-h-10 px-4 text-[13px]"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="sb-primary min-h-10 px-4 text-[13px]"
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
