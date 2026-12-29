import React from 'react';
import { Disc3, ChevronUp, Check } from 'lucide-react';
import { MIX_MAX_SONGS } from '../../../shared/mixLink';

interface MixDockProps {
  count: number;
  requestedCount: number;
  accent: string;
  accentSoft: string;
  picking?: boolean;
  onExitPicking?: () => void;
  onOpen: () => void;
}

export const MixDock: React.FC<MixDockProps> = ({
  count,
  requestedCount,
  accent,
  accentSoft,
  picking = false,
  onExitPicking,
  onOpen,
}) => {
  if (count <= 0 && !picking) return null;

  const brandColor = `var(--ty-rose, ${accent})`;

  if (count <= 0 && picking) {
    return (
      <div className="mix-dock mix-dock--picking" role="status" aria-live="polite">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: accentSoft, color: brandColor }}
        >
          <Disc3 className="h-4 w-4" />
        </span>

        <span className="flex min-w-0 items-baseline gap-2 text-[13px] font-medium whitespace-nowrap">
          <span>正在挑歌</span>
          <span className="font-mono-num text-[12.5px] font-semibold" style={{ color: brandColor }}>
            0/{MIX_MAX_SONGS}
          </span>
          <span className="hidden text-[12px] font-normal text-[var(--text-secondary)] sm:inline">
            点行尾加号收进待点夹
          </span>
        </span>

        {onExitPicking && (
          <button
            type="button"
            onClick={onExitPicking}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium text-white transition-opacity hover:opacity-92"
            style={{ backgroundColor: brandColor }}
          >
            <Check className="h-3.5 w-3.5" />
            <span>完成挑歌</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mix-dock">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`打开待点夹，已选 ${count} 首`}
        className="mix-dock-main"
      >
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: accentSoft, color: brandColor }}
        >
          <Disc3 className="h-4 w-4" />
        </span>

        <span className="flex min-w-0 items-baseline gap-1.5 text-[13.5px] font-medium whitespace-nowrap sm:gap-2">
          <span>{picking ? '挑歌中' : '待点夹'}</span>
          <span
            key={count}
            className="sea-mix-count font-mono-num text-[13px] font-semibold"
            style={{ color: brandColor }}
          >
            {count}/{MIX_MAX_SONGS}
          </span>
          {requestedCount > 0 && (
            <span className="mix-dock-requested font-mono-num text-[11.5px] text-[var(--text-secondary)]">
              已点 {requestedCount}
            </span>
          )}
        </span>

        <span
          className="mix-dock-cta inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium text-white"
          style={{ backgroundColor: brandColor }}
        >
          <span>查看磁带</span>
          <ChevronUp className="mix-dock-chevron h-3.5 w-3.5" />
        </span>
      </button>

      {picking && onExitPicking && (
        <button
          type="button"
          onClick={onExitPicking}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap text-[var(--text-primary)] transition-colors hover:bg-black/[0.1]"
        >
          <span>完成</span>
        </button>
      )}
    </div>
  );
};
