import { useEffect } from 'react';
import {
  parseObsLayout,
  type ObsLayout,
  type PublicStageSnapshot,
} from '../../shared/liveStage';
import type { AvatarRequest } from '../../shared/qrArt';
import { songbookUrl } from '../../shared/singerUrl';
import type { SingerProfile } from '../types';
import { BingoWidget } from './obs/BingoWidget';
import { CardWidget } from './obs/CardWidget';
import { MarathonWidget } from './obs/MarathonWidget';
import { ShowcaseWidget } from './obs/ShowcaseWidget';
import { TrioWidget } from './obs/TrioWidget';
import { usePublicStage } from './obs/usePublicStage';
import './obs/obs.css';

export type { ObsLayout } from '../../shared/liveStage';

export const OBS_SIZES: Record<ObsLayout, { width: number; height: number }> = {
  card: { width: 524, height: 210 },
  compact: { width: 276, height: 360 },
  showcase: { width: 560, height: 220 },
  trio: { width: 600, height: 320 },
  marathon: { width: 600, height: 200 },
  bingo: { width: 540, height: 600 },
};

export interface ObsWidgetProps {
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

export function ObsWidget({
  singer,
  volume,
  url = songbookUrl(singer.id),
  layout = 'card',
  requestAvatar,
  standalone = false,
  catalogVersion,
  onCatalogMismatch,
  previewStage,
}: ObsWidgetProps): React.ReactElement | null {
  const safeLayout = parseObsLayout(layout ?? null);
  const needsLiveStage = safeLayout === 'marathon' || safeLayout === 'bingo';
  const liveStage = usePublicStage(
    standalone && needsLiveStage,
    catalogVersion,
    onCatalogMismatch
  );

  // Only standalone OBS pages touch document background & title, and cleanly restore on unmount.
  useEffect(() => {
    if (!standalone) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.background;
    const prevBodyBg = body.style.background;
    const prevTitle = document.title;
    html.dataset.obsStandalone = 'true';
    html.style.background = 'transparent';
    body.style.background = 'transparent';
    document.title = `${singer.name} · OBS 挂件`;
    return () => {
      delete html.dataset.obsStandalone;
      html.style.background = prevHtmlBg;
      body.style.background = prevBodyBg;
      document.title = prevTitle;
    };
  }, [standalone, singer.name]);

  const effectiveStage = standalone ? liveStage : (previewStage ?? null);
  const versionMismatch = Boolean(
    catalogVersion &&
      effectiveStage?.version &&
      effectiveStage.version !== catalogVersion
  );

  let content: React.ReactElement | null = null;
  switch (safeLayout) {
    case 'compact':
      content = (
        <CardWidget
          singer={singer}
          volume={volume}
          url={url}
          compact
          requestAvatar={requestAvatar}
        />
      );
      break;
    case 'showcase':
      content = (
        <ShowcaseWidget
          singer={singer}
          volume={volume}
          url={url}
          requestAvatar={requestAvatar}
        />
      );
      break;
    case 'trio':
      content = (
        <TrioWidget
          singer={singer}
          volume={volume}
          url={url}
          requestAvatar={requestAvatar}
        />
      );
      break;
    case 'marathon':
      content = (
        <MarathonWidget
          singer={singer}
          marathon={effectiveStage?.state.m ?? null}
          standalone={standalone}
          versionMismatch={versionMismatch}
        />
      );
      break;
    case 'bingo':
      content = (
        <BingoWidget
          singer={singer}
          bingo={effectiveStage?.state.b ?? null}
          standalone={standalone}
          versionMismatch={versionMismatch}
        />
      );
      break;
    case 'card':
    default:
      content = (
        <CardWidget
          singer={singer}
          volume={volume}
          url={url}
          compact={false}
          requestAvatar={requestAvatar}
        />
      );
      break;
  }

  if (!standalone) return content;
  if (!content) return null;

  return <div className="obs-standalone-shell">{content}</div>;
}
