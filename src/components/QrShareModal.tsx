import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, Download, Link2, X } from 'lucide-react';
import { safeLoadFonts } from '../../shared/abort';
import { sanitizeFilename } from '../../shared/canvasUtils';
import type { AvatarRequest, createQrArt } from '../../shared/qrArt';
import { songbookUrl } from '../../shared/singerUrl';
import type { SingerProfile } from '../types';
import { closeModalDialog, openModalDialog } from '../utils/dialog';
import './qrShare.css';

type Props = {
  singer: SingerProfile;
  onClose: () => void;
  requestAvatar?: AvatarRequest;
  url?: string;
  volume?: number;
  activity?: string;
};

export function QrShareModal(props: Props) {
  // Reset both the canvas and any pending PNG encoding before a different link can be downloaded.
  return <QrDesign key={JSON.stringify([props.url, props.activity, props.singer.id])} {...props} />;
}

function QrDesign({ singer, activity, onClose, requestAvatar, url = songbookUrl(singer.id), volume }: Props) {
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
    closeModalDialog(dialog.current);
    closingRef.current = window.setTimeout(() => {
      closingRef.current = undefined;
      onClose();
    }, 190);
  }

  useEffect(() => {
    const el = dialog.current;
    openModalDialog(el);
    return () => {
      window.clearTimeout(closingRef.current);
      closeModalDialog(el);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setDesign(undefined);
    setPng('');
    setError(false);
    setCopy('idle');
    import('../../shared/qrArt')
      .then(({ createQrArt }) => createQrArt(singer, { url, signal, requestAvatar, volume, activity }))
      .then(result => { if (!signal.aborted) setDesign(result); })
      .catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [singer, url, requestAvatar, volume, activity]);

  useEffect(() => {
    const host = preview.current!;
    // Immediately invalidate stale PNG URL before redrawing the newly selected format.
    setPng('');
    setError(false);
    if (!design) {
      host.replaceChildren();
      return;
    }
    let disposed = false, href = '';
    async function draw() {
      if (card) {
        // The page may still be fetching the CJK webfont. Keep offline export bounded.
        await Promise.race([
          safeLoadFonts(['600 74px "Noto Serif SC"'], [(activity ? '棉花糖匿名收信箱扫码写一封信' + activity : '白昼声场扫码打开专属点歌册') + singer.name]),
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
  }, [design, card, singer.name, activity]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopy('done');
    } catch {
      setCopy('manual');
    }
  }

  const downloadFile = `${sanitizeFilename(activity || singer.id, 'songlist')}${card ? '_qr_card.png' : '_avatar_qr.png'}`;

  return (
    <dialog className="qr-share share-panel sea-dialog" ref={dialog} aria-labelledby="qr-heading"
      style={{ '--share-accent': singer.theme.accent, '--share-wash': singer.theme.noticeGradient } as CSSProperties}
      onCancel={(event) => { event.preventDefault(); requestClose(); }}
      onClick={event => { if (event.target === dialog.current) requestClose(); }}>
      <div className="sea-dialog-inner">
        <header>
          <div>
            <small>DAYLIGHT SOUND FIELD</small>
            <h2 id="qr-heading">{activity || singer.name || '未命名'} · 专属二维码</h2>
          </div>
          <button className="share-close" aria-label="关闭二维码" onClick={requestClose}><X /></button>
        </header>
        <div className="qr-formats share-segments" role="group" aria-label="选择图片样式">
          <button aria-pressed={!card} onClick={() => { if (card) { setPng(''); setCard(false); } }}>{activity ? '艺术二维码' : 'OBS 头像二维码'}（1:1）</button>
          <button aria-pressed={card} onClick={() => { if (!card) { setPng(''); setCard(true); } }}>{activity ? '活动宣传卡' : '画册扫码纪念卡'}（3:4）</button>
        </div>
        <div className="qr-stage" aria-busy={!png && !error}>
          <div ref={preview} role="img" aria-label={activity ? activity + (card ? '活动宣传卡' : '艺术二维码') : singer.name + (card ? '画册扫码纪念卡' : '头像二维码')} />
          {error ? <span role="alert">生成失败，请关闭后重试</span> : !png && <span>正在绘制…</span>}
        </div>
        {copy === 'manual' ?
          <input aria-label={activity ? '请手动复制活动链接' : '请手动复制歌单链接'} autoFocus readOnly value={url} onFocus={e => e.target.select()} /> :
          <p>{card ? '1080 × 1440' : '1200 × 1200'} px　·　{new URL(url).host}</p>}
        <div className="qr-actions">
          <a
            className="share-action share-primary"
            href={png || undefined}
            aria-disabled={!png}
            tabIndex={png ? undefined : -1}
            onClick={(e) => { if (!png) e.preventDefault(); }}
            download={downloadFile}
          >
            <Download />下载高清 PNG
          </a>
          <button className="share-action" onClick={copyLink}>
            {copy === 'done' ? <><Check />链接已复制</> : <><Link2 />{activity ? '复制活动链接' : '复制歌单链接'}</>}
          </button>
        </div>
      </div>
    </dialog>
  );
}
