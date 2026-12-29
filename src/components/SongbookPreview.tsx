import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIsPresent } from 'framer-motion';
import { Archive, ChevronLeft, ChevronRight, Copy, Download, Loader2 } from 'lucide-react';
import { throwIfSignalAborted } from '../../shared/abort';
import { sanitizeFilename } from '../../shared/canvasUtils';
import { MiniZip } from '../../shared/miniZip';
import { paginateSongbook, songbookLayouts } from '../../shared/songbookPagination';
import { drawSongbookPage, loadSongbookAssets, songbookPng, type SongbookOptions } from '../../shared/songbookCanvas';

type Assets = Awaited<ReturnType<typeof loadSongbookAssets>>;

function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

interface Props {
  options: SongbookOptions;
  shareUrl: string;
  onBusy: (busy: boolean) => void;
}

const action = 'inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors enabled:cursor-pointer disabled:opacity-50 sm:px-4';
const secondary = action + ' bg-white ring-1 ring-black/10 enabled:hover:bg-black/[0.04]';
const nav = 'inline-flex h-8 min-w-8 items-center justify-center rounded-full enabled:cursor-pointer enabled:hover:bg-black/5 disabled:opacity-35';

export function SongbookPreview({ options, shareUrl, onBusy }: Props) {
  const present = useIsPresent();
  const { songs, singer, format, mode, showNotice } = options;
  const pages = useMemo(() => paginateSongbook(songs, { format, mode, showNotice }),
    [songs, format, mode, showNotice]);
  const layout = songbookLayouts[format];
  const [selected, setSelected] = useState(0);
  const total = pages.length;
  const index = Math.max(0, Math.min(selected, total - 1));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [assets, setAssets] = useState<Assets>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [job, setJob] = useState<'copy' | 'page' | 'all' | null>(null);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState('');
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const controller = new AbortController();
    let loaded: Assets | undefined;
    setAssets(undefined);
    setFailed(false);
    loadSongbookAssets(singer, shareUrl, controller.signal).then(result => {
      if (controller.signal.aborted) result.avatar?.close();
      else {
        loaded = result;
        setAssets(result);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      loaded?.avatar?.close();
    };
  }, [singer, shareUrl, retry]);

  useLayoutEffect(() => {
    setSelected(0);
  }, [pages]);

  useLayoutEffect(() => {
    if (!canvas.current || !total || !assets) return;
    try {
      drawSongbookPage(canvas.current, options, pages, index, assets);
    } catch {
      setFailed(true);
    }
  }, [assets, options, pages, index, total]);

  useLayoutEffect(() => () => {
    running.current?.abort();
    onBusy(false);
  }, [options, onBusy, present, shareUrl]);

  async function save(kind: NonNullable<typeof job>) {
    const preview = canvas.current;
    if (!preview || !assets || running.current || !total || failed) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setNotice('');
    setJob(kind);
    setProgress(1);
    onBusy(true);
    const base = sanitizeFilename(singer.name, singer.id) + '_歌单套图';
    const pad = (n: number) => String(n).padStart(Math.max(2, String(total).length), '0');
    const filename = (n: number) => `${base}_${pad(n)}of${pad(total)}.png`;
    try {
      if (kind === 'copy') {
        // Start the clipboard write inside the click gesture, including on WebKit.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': songbookPng(preview) })]);
        if (!signal.aborted) setNotice('本页已复制到剪贴板');
      } else if (kind === 'page' || total === 1) {
        const blob = await songbookPng(preview);
        throwIfSignalAborted(signal);
        download(blob, filename(index + 1));
        setNotice('本页 PNG 已下载');
      } else {
        const zip = new MiniZip();
        const buffer = document.createElement('canvas');
        try {
          for (let i = 0; i < total; i++) {
            throwIfSignalAborted(signal);
            setProgress(i + 1);
            await new Promise(resolve => window.setTimeout(resolve, 0));
            throwIfSignalAborted(signal);
            drawSongbookPage(buffer, options, pages, i, assets);
            const blob = await songbookPng(buffer);
            throwIfSignalAborted(signal);
            await zip.add(filename(i + 1), blob);
          }
          throwIfSignalAborted(signal);
          download(zip.finish(), `${base}_共${total}页.zip`);
          setNotice(`已打包下载 ${total} 页歌单`);
        } finally {
          buffer.width = buffer.height = 0;
        }
      }
    } catch {
      if (!signal.aborted) setNotice(kind === 'copy'
        ? '浏览器无法复制图片，请下载本页 PNG'
        : '生成失败，请重试或分页面下载');
    } finally {
      running.current = null;
      setJob(null);
      onBusy(false);
    }
  }

  if (!total) return (
    <p role="status" className="my-auto p-8 text-center text-sm text-[var(--text-secondary)]">
      {singer.songs.length ? '暂无新学歌曲，取消「仅导出新学」即可查看全部曲目。' : '歌单暂无曲目'}
    </p>
  );

  const visible = Math.min(total, 5);
  const start = Math.min(total - visible, Math.max(0, index - 2));
  const disabled = !!job || !assets || failed;
  const primary = { backgroundColor: `color-mix(in srgb, ${singer.theme.accent} 74%, #182034)`, color: 'white' };
  return (
    <>
      <div className="relative flex min-h-36 flex-1 items-center justify-center overflow-hidden bg-[#E6E5E0] p-3 sm:p-4">
        {failed ? (
          <div role="alert" className="flex items-center gap-3 text-sm">
            套图绘制失败
            <button type="button" className={secondary} onClick={() => setRetry(n => n + 1)}>重试</button>
          </div>
        ) : !assets ? (
          <p role="status" className="flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" />正在绘制歌单…
          </p>
        ) : (
          <canvas ref={canvas} role="img" aria-label={`${singer.name} 歌单第 ${index + 1} 页，第 ${pages[index].start} 至 ${pages[index].end} 首`}
            className="max-h-full max-w-full object-contain shadow-[0_8px_24px_rgba(35,40,52,0.14)]"
            style={{ aspectRatio: `${layout.width} / ${layout.height}` }} />
        )}
        {notice && (
          <span role="status" className="pointer-events-none absolute bottom-4 max-w-[95%] rounded-full bg-white px-4 py-2 text-center text-xs shadow-md">
            {notice}
          </span>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[var(--hairline)] bg-white px-2 py-2 sm:justify-between sm:px-5">
        <nav aria-label="套图翻页" className="flex items-center gap-0.5 text-xs tabular-nums">
          <button type="button" aria-label="上一页" className={nav} disabled={!index || !!job}
            onClick={() => setSelected(index - 1)}>
            <ChevronLeft className="size-4" /><span className="hidden sm:inline">上一页</span>
          </button>
          {Array.from({ length: visible }, (_, i) => start + i).map(n => (
            <button type="button" key={n} aria-current={n === index ? 'page' : undefined}
              aria-label={`第 ${n + 1} 页`} className={nav} disabled={!!job}
              style={n === index ? primary : undefined} onClick={() => setSelected(n)}>
              {n + 1}
            </button>
          ))}
          <button type="button" aria-label="下一页" className={nav} disabled={index >= total - 1 || !!job}
            onClick={() => setSelected(index + 1)}>
            <span className="hidden sm:inline">下一页</span><ChevronRight className="size-4" />
          </button>
          <span aria-live="polite" className="ml-1 text-[var(--text-secondary)]">
            <span className="sr-only">第 {index + 1} 页，</span>共 {total} 页
          </span>
        </nav>
        {job === 'all' ? (
          <div className="flex items-center gap-3">
            <div className="flex min-w-44 flex-col gap-1 text-xs tabular-nums">
              <span role="status">正在生成 {progress} / {total}…</span>
              <progress aria-label="套图导出进度" max={total} value={progress} className="h-1.5 w-full" style={{ accentColor: singer.theme.accent }} />
            </div>
            <button type="button" className={secondary} onClick={() => running.current?.abort()}>取消</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <button type="button" className={secondary} disabled={disabled} onClick={() => save('copy')}>
              <Copy className="hidden size-3.5 sm:block" />复制本页
            </button>
            <button type="button" className={secondary} style={total === 1 ? primary : undefined}
              disabled={disabled} onClick={() => save('page')}>
              <Download className="hidden size-3.5 sm:block" />下载本页 PNG
            </button>
            {total > 1 && (
              <button type="button" className={action + ' hover:opacity-90'} style={primary} disabled={disabled} onClick={() => save('all')}>
                <Archive className="hidden size-3.5 sm:block" />打包全部 ZIP
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
