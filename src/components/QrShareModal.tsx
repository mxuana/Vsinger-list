import { useEffect, useRef, useState } from 'react';
import { Check, Download, Link2, X } from 'lucide-react';
import type { AvatarRequest, createQrArt } from '../../shared/qrArt';
import { songbookUrl } from '../../shared/singerUrl';
import type { SingerProfile } from '../types';
import './qrShare.css';

type Props = {
  singer: SingerProfile;
  onClose: () => void;
  requestAvatar?: AvatarRequest;
  url?: string;
  volume?: number;
};

export function QrShareModal({ singer, onClose, requestAvatar, url = songbookUrl(singer.id), volume }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const closingRef = useRef<number | undefined>(undefined);
  const [design, setDesign] = useState<Awaited<ReturnType<typeof createQrArt>>>();
  const [card, setCard] = useState(false);
  const [png, setPng] = useState('');
  const [error, setError] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'done' | 'manual'>('idle');

  function requestClose() {
    if (closingRef.current) return;
    const el = dialog.current;
    if (el?.open) el.close();
    closingRef.current = window.setTimeout(() => {
      closingRef.current = undefined;
      onClose();
    }, 190);
  }

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      window.clearTimeout(closingRef.current);
      if (el.open) el.close();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setDesign(undefined);
    setError(false);
    setCopy('idle');
    import('../../shared/qrArt')
      .then(({ createQrArt }) => createQrArt(singer, { url, signal, requestAvatar, volume }))
      .then(result => { if (!signal.aborted) setDesign(result); })
      .catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [singer, url, requestAvatar, volume]);

  useEffect(() => {
    const host = preview.current!;
    if (!design) {
      setPng('');
      host.replaceChildren();
      return;
    }
    let disposed = false, href = '';
    async function draw() {
      if (card) {
        // The page may still be fetching the CJK webfont. Keep offline export bounded.
        await Promise.race([
          document.fonts.load('600 74px "Noto Serif SC"', '白昼声场扫码打开专属点歌册' + singer.name).catch(() => {}),
          new Promise(resolve => setTimeout(resolve, 1200)),
        ]);
      }
      if (disposed) return;
      const canvas = card ? design!.card() : design!.art;
      canvas.toBlob(blob => {
        if (disposed) return;
        if (!blob) return setError(true);
        href = URL.createObjectURL(blob);
        host.replaceChildren(canvas);
        setPng(href);
      }, 'image/png');
    }
    void draw().catch(() => { if (!disposed) setError(true); });
    return () => {
      disposed = true;
      if (href) URL.revokeObjectURL(href);
    };
  }, [design, card, singer.name]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopy('done');
    } catch {
      setCopy('manual');
    }
  }

  return (
    <dialog className="qr-share" ref={dialog} aria-labelledby="qr-heading"
      onCancel={(event) => { event.preventDefault(); requestClose(); }}
      onClick={event => { if (event.target === dialog.current) requestClose(); }}>
      <div style={{ background: singer.theme.noticeGradient }}>
        <header>
          <div>
            <small>DAYLIGHT SOUND FIELD</small>
            <h2 id="qr-heading">{singer.name || '未命名'} · 专属二维码</h2>
          </div>
          <button aria-label="关闭二维码" onClick={requestClose}><X /></button>
        </header>
        <div className="qr-formats" role="group" aria-label="选择图片样式">
          <button aria-pressed={!card} onClick={() => setCard(false)}>OBS 头像二维码（1:1）</button>
          <button aria-pressed={card} onClick={() => setCard(true)}>画册扫码纪念卡（3:4）</button>
        </div>
        <div className="qr-stage" aria-busy={!png && !error}>
          <div ref={preview} role="img" aria-label={singer.name + (card ? '画册扫码纪念卡' : '头像二维码')} />
          {error ? <span role="alert">生成失败，请关闭后重试</span> : !png && <span>正在绘制…</span>}
        </div>
        {copy === 'manual' ?
          <input aria-label="请手动复制歌单链接" autoFocus readOnly value={url} onFocus={e => e.target.select()} /> :
          <p>{card ? '1080 × 1440' : '1200 × 1200'} px　·　{new URL(url).host}</p>}
        <div className="qr-actions">
          <a href={png || undefined} aria-disabled={!png} download={singer.id + (card ? '_qr_card.png' : '_avatar_qr.png')}>
            <Download />下载高清 PNG
          </a>
          <button onClick={copyLink}>
            {copy === 'done' ? <><Check />链接已复制</> : <><Link2 />复制歌单链接</>}
          </button>
        </div>
      </div>
    </dialog>
  );
}
