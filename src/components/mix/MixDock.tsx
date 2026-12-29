import React from 'react';
import { Disc3, ChevronUp } from 'lucide-react';
import { MIX_MAX_SONGS } from '../../../shared/mixLink';

interface MixDockProps {
  count: number;
  requestedCount: number;
  accent: string;
  accentSoft: string;
  onOpen: () => void;
}

export const MixDock: React.FC<MixDockProps> = ({
  count,
  requestedCount,
  accent,
  accentSoft,
  onOpen,
}) => {
  if (count <= 0) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`打开待点夹，已选 ${count} 首`}
      className="mix-dock"
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: accentSoft, color: accent }}
      >
        <Disc3 className="h-4 w-4" />
      </span>

      <span className="flex items-baseline gap-2 text-[13.5px] font-medium whitespace-nowrap">
        <span>待点夹</span>
        <span className="font-mono-num text-[13px] font-semibold" style={{ color: accent }}>
          {count}/{MIX_MAX_SONGS}
        </span>
        {requestedCount > 0 && (
          <span className="font-mono-num text-[11.5px] text-[var(--text-secondary)]">
            已点 {requestedCount}
          </span>
        )}
      </span>

      <span
        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium text-white"
        style={{ backgroundColor: accent }}
      >
        <span>查看磁带</span>
        <ChevronUp className="h-3.5 w-3.5" />
      </span>
    </button>
  );
};
