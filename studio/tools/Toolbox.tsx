import { useMemo } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Grid3x3,
  Image as ImageIcon,
  ListMusic,
  Mail,
  Monitor,
  QrCode,
  Radio,
  Sparkles,
} from 'lucide-react';
import type { SingerProfile } from '../../src/types';
import type { AvatarRequest } from '../../shared/qrArt';
import { bingoLines } from '../../shared/liveStage';
import { ObsPanel } from './ObsPanel';
import { MarathonEditor } from './MarathonEditor';
import { BingoBoard, validBingoMask } from './BingoBoard';
import { ReleaseReport, type JustPublishedDiff } from './ReleaseReport';
import { useStage } from './useStage';
import './tools.css';
import { MallowTool } from './mallow/MallowTool';

export type ToolboxSection = 'overview' | 'obs' | 'marathon' | 'bingo' | 'release' | 'mallow';

export interface ToolboxProps {
  publishedProfile: SingerProfile;
  publishedVersion: number;
  volume?: number;
  shareUrl: string;
  apiPrefix: string;
  dirty: boolean;
  canSyncStage: boolean;
  getCsrf: () => string;
  requestAvatar: AvatarRequest;
  section: ToolboxSection;
  justPublished?: JustPublishedDiff | null;
  onSelectSection: (section: ToolboxSection) => void;
  onCatalogVersionChange: (version: string) => Promise<void>;
  onOpenQr: () => void;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

export function Toolbox({
  publishedProfile,
  publishedVersion,
  volume,
  shareUrl,
  apiPrefix,
  dirty,
  canSyncStage,
  getCsrf,
  requestAvatar,
  section,
  justPublished,
  onSelectSection,
  onCatalogVersionChange,
  onOpenQr,
  onNotify,
}: ToolboxProps) {
  const versionKey = `${publishedProfile.id}.${publishedVersion}`;
  const stage = useStage({
    singerId: publishedProfile.id,
    version: versionKey,
    canSync: canSyncStage,
    getCsrf,
    onCatalogVersionChange,
  });

  const posterDeepLink = `${shareUrl}#poster=pages`;

  const marathonMeta = useMemo(() => {
    const m = stage.snapshot.state.m;
    if (!m) return '待命 · 支持 1–200 首抽取与大字提词';
    const done = m.end !== null || m.i >= m.q.length;
    return done
      ? `已结束 · 已唱 ${m.i - m.skip.length} / ${m.q.length} 首${m.live ? ' · OBS 同步中' : ''}`
      : `进行中 ${m.i + 1} / ${m.q.length} 首${m.live ? ' · OBS 同步中' : ' · 仅本地提词'}`;
  }, [stage.snapshot.state.m]);

  const bingoMeta = useMemo(() => {
    const b = stage.snapshot.state.b;
    if (!b) return '待命 · 支持明牌与盲盒实时翻牌';
    const lines = bingoLines(validBingoMask(b)).length;
    const modeName = b.mode === 'blind' ? '盲盒' : '明牌';
    return `${modeName}模式 · 已连 ${lines} 线${b.live ? ' · OBS 同步中' : ''}`;
  }, [stage.snapshot.state.b]);

  const recentAddedCount =
    justPublished &&
    justPublished.singerId === publishedProfile.id &&
    justPublished.toVersion === publishedVersion
      ? justPublished.added.length
      : 0;

  return (
    <div className="toolboxRoot">
      {dirty && (
        <div className="toolInfoBanner" role="status">
          当前歌单存在未发布草稿；为避免草稿曲目泄露到直播间，工具箱与实时舞台统一基于线上已发布版本 v
          {publishedVersion} 运行。
        </div>
      )}

      {section !== 'overview' && (
        <div className="toolboxSubNav">
          <button
            type="button"
            className="btn sm"
            onClick={() => onSelectSection('overview')}
          >
            <ArrowLeft />
            返回工具箱
          </button>
          <div className="row" style={{ gap: 6 }}>
            {(
              [
                ['obs', 'OBS 挂件'],
                ['marathon', '百首连唱'],
                ['bingo', '3×3 宾果'],
                ['release', '上新战报'],
                ['mallow', '棉花糖'],
              ] as const
            ).filter(([key]) => key !== 'mallow' || canSyncStage).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="btn ghost sm"
                aria-pressed={section === key}
                onClick={() => onSelectSection(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'overview' && (
        <div className="toolboxOverview">
          {/* Primary Live Stage Workbench */}
          <section className="sheet">
            <div className="line" style={{ marginBottom: 4 }}>
              <div>
                <h2>直播间实时舞台</h2>
                <p className="toolLead">
                  面向开播现场的实时互动与 OBS 挂件控制，所有进度在绑定主机自动云端保存。
                </p>
              </div>
              {!canSyncStage && (
                <span className="stageDotTag">管理员跨主播预览模式</span>
              )}
            </div>

            <div className="stageHeroGrid">
              <button
                type="button"
                className="stageFeatureTile primaryTile"
                onClick={() => onSelectSection('obs')}
              >
                <div className="tileTop">
                  <span className="tileIcon">
                    <Monitor />
                  </span>
                  <span className="tileMeta">6 种透明挂件</span>
                </div>
                <h3>OBS 透明挂件中心</h3>
                <p>
                  一站式预览并复制横版水彩卡、竖版角标、轮播橱窗、今夜三选一、连唱进度与宾果翻牌地址。
                </p>
                <div className="tileAction">
                  <span>进入配置与预览</span>
                  <ArrowUpRight />
                </div>
              </button>

              <button
                type="button"
                className="stageFeatureTile"
                onClick={() => onSelectSection('marathon')}
              >
                <div className="tileTop">
                  <span className="tileIcon">
                    <ListMusic />
                  </span>
                  <span className={'stageDotTag' + (stage.snapshot.state.m?.live ? ' on' : '')}>
                    {stage.snapshot.state.m?.live && <Radio />}
                    {marathonMeta}
                  </span>
                </div>
                <h3>百首连唱与防熄屏提词台</h3>
                <p>
                  按风格与礼物条件无重复抽歌，支持必唱置顶、拖拽排序、完整预告长图导出与大字提词。
                </p>
                <div className="tileAction">
                  <span>{stage.snapshot.state.m ? '继续或调整歌单' : '开始编排连唱'}</span>
                  <ArrowUpRight />
                </div>
              </button>

              <button
                type="button"
                className="stageFeatureTile"
                onClick={() => onSelectSection('bingo')}
              >
                <div className="tileTop">
                  <span className="tileIcon">
                    <Grid3x3 />
                  </span>
                  <span className={'stageDotTag' + (stage.snapshot.state.b?.live ? ' on' : '')}>
                    {stage.snapshot.state.b?.live && <Radio />}
                    {bingoMeta}
                  </span>
                </div>
                <h3>3×3 点歌宾果翻牌台</h3>
                <p>
                  明牌与盲盒随时切换，盲盒未揭晓格子服务端脱敏防泄题，达成连线自动无声庆祝。
                </p>
                <div className="tileAction">
                  <span>{stage.snapshot.state.b ? '打开翻牌台' : '生成九宫格'}</span>
                  <ArrowUpRight />
                </div>
              </button>
            </div>
          </section>

          {canSyncStage && <section className="sheet">
            <div className="utilityRow">
              <div className="utilityMain">
                <span className="tileIcon"><Mail /></span>
                <div>
                  <h3>棉花糖 · 匿名收信箱</h3>
                  <p>为每场活动单独收信，分享二维码，精选来信并在直播时读信。</p>
                </div>
              </div>
              <button type="button" className="btn primary sm" onClick={() => onSelectSection('mallow')}>打开收信箱</button>
            </div>
          </section>}

          {/* Publishing & Share Utilities */}
          <section className="sheet">
            <h2>宣发与图册导出</h2>
            <p className="toolLead">
              歌单更新后一键产出高清图册、上新战报与扫码纪念卡，用于社交平台发布或粉丝群通知。
            </p>

            <div className="utilityList">
              <div className="utilityRow">
                <div className="utilityMain">
                  <span className="tileIcon">
                    <Sparkles />
                  </span>
                  <div>
                    <div className="row" style={{ gap: 8 }}>
                      <h3>新歌上新战报</h3>
                      {recentAddedCount > 0 && (
                        <span className="summaryPill add">刚刚新增 {recentAddedCount} 首</span>
                      )}
                    </div>
                    <p>
                      自动对比历史版本提取新曲，生成「新歌到货」封面、3:4 分页新歌单与动态文案 ZIP。
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={() => onSelectSection('release')}
                >
                  制作战报
                </button>
              </div>

              <div className="utilityRow">
                <div className="utilityMain">
                  <span className="tileIcon">
                    <QrCode />
                  </span>
                  <div>
                    <h3>专属二维码与纪念卡</h3>
                    <p>
                      水彩艺术二维码与黑胶唱片海报卡，支持直接保存高清 PNG 放入简介或置顶动态。
                    </p>
                  </div>
                </div>
                <button type="button" className="btn sm" onClick={onOpenQr}>
                  打开二维码
                </button>
              </div>

              <div className="utilityRow">
                <div className="utilityMain">
                  <span className="tileIcon">
                    <ImageIcon />
                  </span>
                  <div>
                    <h3>长图和分页套图</h3>
                    <p>
                      在公开歌单页直接唤起完整画册导出器，支持 3:4 竖版分页套图、16:9 横图与整页长图。
                    </p>
                  </div>
                </div>
                <a
                  className="btn sm"
                  href={posterDeepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  直达导出器
                  <ArrowUpRight />
                </a>
              </div>
            </div>
          </section>
        </div>
      )}

      {section === 'mallow' && canSyncStage && (
        <MallowTool key={publishedProfile.id} singer={publishedProfile} volume={volume}
          requestAvatar={requestAvatar} getCsrf={getCsrf} onNotify={onNotify} />
      )}

      {section === 'obs' && (
        <ObsPanel
          singer={publishedProfile}
          volume={volume}
          shareUrl={shareUrl}
          requestAvatar={requestAvatar}
          stageSnapshot={stage.snapshot}
          canSync={stage.canSync}
          onOpenMarathon={() => onSelectSection('marathon')}
          onOpenBingo={() => onSelectSection('bingo')}
        />
      )}

      {section === 'marathon' && (
        <MarathonEditor
          singer={publishedProfile}
          volume={volume}
          shareUrl={shareUrl}
          stage={stage}
          onNotify={onNotify}
        />
      )}

      {section === 'bingo' && (
        <BingoBoard
          singer={publishedProfile}
          stage={stage}
          onNotify={onNotify}
        />
      )}

      {section === 'release' && (
        <ReleaseReport
          singer={publishedProfile}
          currentVersion={publishedVersion}
          volume={volume}
          shareUrl={shareUrl}
          apiPrefix={apiPrefix}
          justPublished={justPublished}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
