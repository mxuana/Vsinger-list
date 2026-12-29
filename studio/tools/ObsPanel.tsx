import { useMemo, useState, type ComponentType } from 'react';
import { Check, Copy, ExternalLink, Monitor, Radio } from 'lucide-react';
import type { SingerProfile } from '../../src/types';
import type { AvatarRequest } from '../../shared/qrArt';
import {
  publicStage,
  type ObsLayout,
  type PublicStageSnapshot,
  type StageSnapshot,
} from '../../shared/liveStage';
import { copyToClipboard } from '../../shared/clipboard';
import * as ObsMod from '../../src/components/ObsWidget';

interface ObsWidgetCompatProps {
  singer: SingerProfile;
  volume?: number;
  url?: string;
  layout?: ObsLayout;
  requestAvatar?: AvatarRequest;
  standalone?: boolean;
  catalogVersion?: string;
  onCatalogMismatch?: () => void;
  previewStage?: PublicStageSnapshot;
}

const FALLBACK_OBS_SIZES: Record<ObsLayout, { width: number; height: number }> = {
  card: { width: 524, height: 210 },
  compact: { width: 276, height: 360 },
  showcase: { width: 560, height: 220 },
  trio: { width: 600, height: 320 },
  marathon: { width: 600, height: 200 },
  bingo: { width: 540, height: 600 },
};

const LAYOUT_ITEMS: Array<{
  id: ObsLayout;
  label: string;
  summary: string;
  realtime?: boolean;
}> = [
  { id: 'card', label: '横版水彩卡', summary: '常驻歌单二维码与统计，适合画面角落' },
  { id: 'compact', label: '竖版角标', summary: '紧凑竖版布局，兼容旧版 OBS 浏览器源' },
  { id: 'showcase', label: '轮播橱窗', summary: '每 6 秒轮播代表作、新学与免费曲目' },
  { id: 'trio', label: '今夜三选一', summary: '每 5 分钟换一轮三首推荐，扫码直达当轮' },
  { id: 'marathon', label: '连唱进度', summary: '同步展示当前曲目、进度条与下一首', realtime: true },
  { id: 'bingo', label: '3×3 宾果', summary: '直播间实时翻牌、盖章与连线展示', realtime: true },
];

export interface ObsPanelProps {
  singer: SingerProfile;
  volume?: number;
  shareUrl: string;
  requestAvatar: AvatarRequest;
  stageSnapshot: StageSnapshot;
  canSync: boolean;
  onOpenMarathon?: () => void;
  onOpenBingo?: () => void;
}

export function ObsPanel({
  singer,
  volume,
  shareUrl,
  requestAvatar,
  stageSnapshot,
  canSync,
  onOpenMarathon,
  onOpenBingo,
}: ObsPanelProps) {
  const [layout, setLayout] = useState<ObsLayout>('card');
  const [copied, setCopied] = useState<'idle' | 'done' | 'fail'>('idle');

  const sizes = useMemo(() => {
    const exported = (ObsMod as unknown as { OBS_SIZES?: Record<ObsLayout, { width: number; height: number }> })
      .OBS_SIZES;
    return exported ?? FALLBACK_OBS_SIZES;
  }, []);

  const LiveObsWidget = ObsMod.ObsWidget as unknown as ComponentType<ObsWidgetCompatProps>;

  const obsBase = `${shareUrl}/obs`;
  const obsUrl = layout === 'card' ? obsBase : `${obsBase}?layout=${layout}`;
  const size = sizes[layout] ?? FALLBACK_OBS_SIZES[layout];
  const currentMeta = LAYOUT_ITEMS.find((item) => item.id === layout)!;

  // For Studio preview, construct a sample PublicStageSnapshot if the real mode is not active yet.
  const previewStage = useMemo<PublicStageSnapshot>(() => {
    const real = publicStage(stageSnapshot);
    if (layout === 'marathon' && !real.state.m) {
      const sampleLen = Math.min(singer.songs.length, 100);
      const q = Array.from({ length: sampleLen }, (_, i) => i);
      return {
        ...real,
        state: {
          ...real.state,
          m: sampleLen
            ? { q, i: 0, skip: [], start: Date.now(), end: null, live: true }
            : null,
        },
      };
    }
    if (layout === 'bingo' && !real.state.b) {
      const sampleLen = Math.min(singer.songs.length, 9);
      const q = Array.from({ length: sampleLen }, (_, i) => i);
      return {
        ...real,
        state: {
          ...real.state,
          b: sampleLen === 9
            ? { q, mask: 0b000010101, mode: 'open', live: true }
            : null,
        },
      };
    }
    return real;
  }, [stageSnapshot, layout, singer.songs.length]);

  const isRealtimeActive =
    layout === 'marathon'
      ? Boolean(stageSnapshot.state.m?.live)
      : layout === 'bingo'
        ? Boolean(stageSnapshot.state.b?.live)
        : true;

  return (
    <section className="sheet toolWorkspace">
      <div className="toolHeader">
        <div>
          <h2 className="row" style={{ gap: 8 }}>
            <Monitor />
            <span>OBS 透明挂件中心</span>
          </h2>
          <p className="toolLead">
            选择挂件样式后复制地址到 OBS「浏览器」源，画布默认透明且仅加载当前主播已发布歌单。
          </p>
        </div>
        <a
          className="btn sm"
          href={obsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink />
          新窗口打开
        </a>
      </div>

      <div className="obsLayoutTabs" role="group" aria-label="OBS 挂件样式">
        {LAYOUT_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="obsLayoutBtn"
            aria-pressed={layout === item.id}
            onClick={() => {
              setLayout(item.id);
              setCopied('idle');
            }}
          >
            <span className="obsLayoutName">
              {item.label}
              {item.realtime && <Radio className="obsLiveIcon" aria-hidden="true" />}
            </span>
            <span className="obsLayoutDim">
              {(sizes[item.id] ?? FALLBACK_OBS_SIZES[item.id]).width} ×{' '}
              {(sizes[item.id] ?? FALLBACK_OBS_SIZES[item.id]).height}
            </span>
          </button>
        ))}
      </div>

      <div className="obsDescBar">
        <span>{currentMeta.summary}</span>
        {currentMeta.realtime && (
          <div className="row" style={{ gap: 8 }}>
            <span className={'stageDotTag' + (isRealtimeActive ? ' on' : '')}>
              {isRealtimeActive ? '已开启 OBS 实时同步' : '当前未同步（预览为示例）'}
            </span>
            {layout === 'marathon' && onOpenMarathon && (
              <button type="button" className="btn sm" onClick={onOpenMarathon}>
                前往百首连唱
              </button>
            )}
            {layout === 'bingo' && onOpenBingo && (
              <button type="button" className="btn sm" onClick={onOpenBingo}>
                前往 3×3 宾果
              </button>
            )}
          </div>
        )}
      </div>

      {currentMeta.realtime && !canSync && (
        <div className="toolInfoBanner" role="status">
          当前为管理员跨主播预览视图。此地址可直接复制到 OBS 使用，但实时舞台控制需在主播专属入口主机操作。
        </div>
      )}

      <div className="obsPreviewStage obsPreviewLarge" tabIndex={0} role="region" aria-label="OBS 挂件预览，可横向滚动">
        <LiveObsWidget
          singer={singer}
          volume={volume}
          url={shareUrl}
          layout={layout}
          requestAvatar={requestAvatar}
          standalone={false}
          catalogVersion={stageSnapshot.version}
          previewStage={previewStage}
        />
      </div>

      <label className="field">
        OBS 浏览器源地址（建议设置：宽 {size.width} × 高 {size.height}）
        <div className="secretField">
          <input readOnly value={obsUrl} onFocus={(e) => e.target.select()} />
          <button
            type="button"
            className="btn primary"
            onClick={async (e) => {
              const ok = await copyToClipboard(obsUrl, e.currentTarget.closest('dialog'));
              setCopied(ok ? 'done' : 'fail');
            }}
          >
            {copied === 'done' ? <Check /> : <Copy />}
            {copied === 'done' ? '已复制' : '复制地址'}
          </button>
        </div>
      </label>

      {copied === 'fail' && (
        <p className="loginError" role="alert">
          自动复制失败，请手动全选上方地址复制。
        </p>
      )}
    </section>
  );
}
