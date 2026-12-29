import React, { useMemo } from 'react';
import { Check, Copy, Image as ImageIcon } from 'lucide-react';
import type { MatchHit, MatchResult } from '../../../shared/songMatch';
import { getUniversalGiftSignature, priceLabel, songPriceSignature } from '../../../shared/songs';
import type { SingerProfile, SongItem } from '../../types';

interface MatchResultsProps {
  singer: SingerProfile;
  result: MatchResult;
  selectedIds: ReadonlySet<string>;
  copiedId?: string | null;
  onToggleSelect: (songId: string) => void;
  onSelectAllExact: () => void;
  onClearSelection: () => void;
  onCopySong: (song: SongItem) => void;
  onOpenCard: () => void;
}

const REASON_LABELS: Record<NonNullable<MatchHit['reason']>, string> = {
  version: '版本差异',
  artist: '原唱待核对',
  ambiguous: '同名多曲',
};

export const MatchResults: React.FC<MatchResultsProps> = ({
  singer,
  result,
  selectedIds,
  copiedId = null,
  onToggleSelect,
  onSelectAllExact,
  onClearSelection,
  onCopySong,
  onOpenCard,
}) => {
  const { exact, possible, inputCount } = result;
  const pct = inputCount > 0 ? Math.min(100, Math.round((exact.length / inputCount) * 100)) : null;
  const brandColor = `var(--ty-rose, ${singer.theme.accent})`;
  const universalGiftSignature = useMemo(
    () => (singer.hideGiftIconsByDefault ? getUniversalGiftSignature(singer.songs) : null),
    [singer.hideGiftIconsByDefault, singer.songs]
  );

  const renderHitRow = (hit: MatchHit) => {
    const checked = selectedIds.has(hit.song.id);
    const isCopied = copiedId === hit.song.id;
    const isUniversal = Boolean(
      universalGiftSignature && songPriceSignature(hit.song) === universalGiftSignature
    );
    const tierLabel = isUniversal ? '' : priceLabel(hit.song);

    return (
      <li
        key={hit.song.id}
        className="flex items-center gap-2.5 rounded-2xl bg-white/90 px-3 py-2 ring-1 ring-black/[0.06]"
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={`勾选 ${hit.song.title}`}
          onClick={() => onToggleSelect(hit.song.id)}
          className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors"
          style={{
            borderColor: checked ? brandColor : 'rgba(35,40,52,0.22)',
            backgroundColor: checked ? brandColor : '#FFFFFF',
            color: checked ? '#FFFFFF' : 'transparent',
          }}
        >
          <Check className="h-3.5 w-3.5" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
              {hit.song.title}
            </span>
            {hit.song.artist && (
              <span
                className="truncate text-[11.5px]"
                style={{ color: `var(--ty-sub, ${singer.theme.artistTint})` }}
              >
                {hit.song.artist}
              </span>
            )}
            {tierLabel && (
              <span className="rounded-full bg-black/[0.05] px-1.5 py-[1px] text-[10px] font-medium text-[var(--text-secondary)]">
                {tierLabel}
              </span>
            )}
            {hit.reason && (
              <span className="rounded-full bg-black/[0.05] px-2 py-[1px] text-[10.5px] text-[var(--text-secondary)]">
                {REASON_LABELS[hit.reason]}
              </span>
            )}
          </div>
          {hit.kind === 'possible' && (
            <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
              来自：{hit.source}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onCopySong(hit.song)}
          aria-label={`复制点歌指令 ${hit.song.title}`}
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors"
          style={{
            backgroundColor: isCopied ? brandColor : singer.theme.accentSoft,
            color: isCopied ? '#FFFFFF' : brandColor,
          }}
        >
          {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          <span>{isCopied ? '已复制' : '复制'}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/90 px-4 py-3.5 ring-1 ring-black/[0.06]">
        <div>
          {pct !== null ? (
            <div className="flex items-baseline gap-2.5">
              <span
                className="font-editorial text-[34px] leading-none font-semibold"
                style={{ color: brandColor }}
              >
                {pct}%
              </span>
              <span className="text-[13px] text-[var(--text-primary)]">
                精准命中 <strong className="font-mono-num">{exact.length}</strong> /{' '}
                <span className="font-mono-num">{inputCount}</span> 首
              </span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2">
              <span
                className="font-editorial text-[32px] leading-none font-semibold"
                style={{ color: brandColor }}
              >
                {exact.length}
              </span>
              <span className="text-[13.5px] font-medium text-[var(--text-primary)]">
                首共同收录曲目
              </span>
            </div>
          )}
          {possible.length > 0 && (
            <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
              另有 {possible.length} 首疑似版本或同名曲目，默认未勾选
            </p>
          )}
        </div>

        {exact.length > 0 && (
          <button
            type="button"
            onClick={onOpenCard}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium ring-1 ring-black/10 transition-colors hover:bg-black/[0.02]"
            style={{ color: brandColor }}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>生成契合度小卡</span>
          </button>
        )}
      </div>

      {exact.length === 0 && possible.length === 0 ? (
        <div className="rounded-2xl bg-white/75 px-4 py-8 text-center text-[13px] text-[var(--text-secondary)]">
          这段歌单里暂时没有找到共同曲目，可以换一份歌单文本或粘贴更多歌名再试试。
        </div>
      ) : (
        <>
          {exact.length > 0 && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-secondary)]">
                <span className="font-display-serif text-[14px] font-semibold text-[var(--text-primary)]">
                  精准命中（{exact.length} 首）
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onSelectAllExact}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[11.5px] hover:bg-black/[0.05] hover:text-[var(--text-primary)]"
                  >
                    全选精准
                  </button>
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[11.5px] hover:bg-black/[0.05] hover:text-[var(--text-primary)]"
                  >
                    清空勾选
                  </button>
                </div>
              </div>
              <ul className="space-y-1.5">{exact.map(renderHitRow)}</ul>
            </section>
          )}

          {possible.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
                <span className="font-display-serif text-[14px] font-semibold text-[var(--text-primary)]">
                  疑似版本 / 同名待确认（{possible.length} 首）
                </span>
                <span>请按需手动勾选</span>
              </div>
              <ul className="space-y-1.5">{possible.map(renderHitRow)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
};
