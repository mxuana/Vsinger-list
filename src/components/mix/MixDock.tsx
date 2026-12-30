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

  const palette = { '--mix-accent': accent, '--mix-soft': accentSoft } as React.CSSProperties;

  if (count <= 0 && picking) {
    return (
      <div className="mix-dock mix-dock--picking" style={palette} role="status" aria-live="polite">
        <span
          className="sb-tag flex size-7 shrink-0 items-center justify-center"
        >
          <Disc3 className="h-4 w-4" />
        </span>

        <span className="flex min-w-0 items-baseline gap-2 text-[13px] font-medium whitespace-nowrap">
          <span>正在挑歌</span>
          <span className="sb-tag font-mono-num px-1.5 py-0.5 text-[12px] font-semibold">
            0/{MIX_MAX_SONGS}
          </span>
          <span className="hidden text-[12px] font-normal text-[var(--sb-sub,var(--text-secondary))] sm:inline">
            点行尾加号收进待点夹
          </span>
        </span>

        {onExitPicking && (
          <button
            type="button"
            onClick={onExitPicking}
            className="sb-primary min-h-8 shrink-0 px-3 text-[12px]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>完成挑歌</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mix-dock" style={palette}>
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`打开待点夹，已选 ${count} 首`}
        className="mix-dock-main"
      >
        <span
          className="sb-tag flex size-7 shrink-0 items-center justify-center"
        >
          <Disc3 className="h-4 w-4" />
        </span>

        <span className="flex min-w-0 items-baseline gap-1.5 text-[13.5px] font-medium whitespace-nowrap sm:gap-2">
          <span>{picking ? '挑歌中' : '待点夹'}</span>
          <span
            key={count}
            className="sea-mix-count sb-tag font-mono-num px-1.5 py-0.5 text-[12px] font-semibold"
          >
            {count}/{MIX_MAX_SONGS}
          </span>
          {requestedCount > 0 && (
            <span className="mix-dock-requested font-mono-num text-[11.5px] text-[var(--sb-sub,var(--text-secondary))]">
              已点 {requestedCount}
            </span>
          )}
        </span>

        <span
          className="mix-dock-cta sb-primary min-h-8 shrink-0 px-2.5 text-[12px]"
        >
          <span>查看磁带</span>
          <ChevronUp className="mix-dock-chevron h-3.5 w-3.5" />
        </span>
      </button>

      {picking && onExitPicking && (
        <button
          type="button"
          onClick={onExitPicking}
          className="sb-secondary min-h-8 shrink-0 px-2.5 text-[12px] whitespace-nowrap"
        >
          <span>完成</span>
        </button>
      )}
    </div>
  );
};
