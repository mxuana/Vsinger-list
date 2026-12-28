import { useRef, useState } from 'react';
import { BookOpen, Check, Copy, Dice1, Dice2, Dice3, Dice4, Dice5, Dice6, X } from 'lucide-react';
import { copyToClipboard } from '../../shared/clipboard';
import type { SingerDossier, SingerProfile } from '../types';
import type { SingerVisualAsset } from '../data/presentation';

const dice = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];

interface DossierCardProps {
  singer: SingerProfile;
  dossier: SingerDossier;
  standingArt?: SingerVisualAsset;
  catMotifs?: boolean;
  onOpenChange?: (open: boolean) => void;
  onTriggerHoverChange?: (hovered: boolean) => void;
}

export function DossierCard({
  singer,
  dossier,
  standingArt,
  catMotifs = false,
  onOpenChange,
  onTriggerHoverChange,
}: DossierCardProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const [openedOnce, setOpenedOnce] = useState(false);
  const { fanGroup, musicAccount, profileFacts, lore, guardPerks, bonusTitle, bonusNote, bonusItems } = dossier;
  const { accent, accentSoft, bgPage, noticeBorder } = singer.theme;
  const tint = { color: accent, background: accentSoft };
  const heading = 'font-display-serif text-lg font-semibold tracking-wide';
  const section = 'mt-5 border-t border-black/[.08] pt-4';
  const hasStanding = Boolean(standingArt);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-white/85 px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 hover:bg-white active:scale-[0.97]"
        style={{ color: accent, borderColor: noticeBorder }}
        onPointerEnter={() => onTriggerHoverChange?.(true)}
        onPointerLeave={() => onTriggerHoverChange?.(false)}
        onFocus={() => onTriggerHoverChange?.(true)}
        onBlur={() => onTriggerHoverChange?.(false)}
        onClick={() => {
          setCopyStatus('');
          setOpenedOnce(true);
          onOpenChange?.(true);
          ref.current?.showModal();
          ref.current?.scrollTo(0, 0);
        }}
      >
        <BookOpen size={14} />{guardPerks?.length ? '角色档案 · 舰礼' : '主播档案'}
      </button>
      <dialog
        ref={ref}
        aria-labelledby="dossier-title"
        className={`dossier m-auto max-h-[90dvh] ${hasStanding ? 'w-[min(760px,94vw)]' : 'w-[min(640px,94vw)]'} max-w-none overscroll-contain rounded-3xl text-[var(--text-primary)] shadow-2xl`}
        style={{ background: bgPage }}
        onClose={() => onOpenChange?.(false)}
        onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
      >
        <article className="relative isolate overflow-hidden p-5 wrap-anywhere text-[13px] leading-relaxed sm:p-8">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-52"
            style={{ background: 'linear-gradient(155deg, ' + accentSoft + ', transparent 70%)' }} />
          <div aria-hidden="true" className="absolute -top-44 -right-16 -z-10 size-80 rounded-full opacity-[.09]"
            style={{ background: 'repeating-radial-gradient(circle, ' + accent + ' 0 1px, transparent 1px 6px)' }} />
          {catMotifs && (
            <svg
              viewBox="0 0 120 84"
              aria-hidden="true"
              className="pointer-events-none absolute right-6 bottom-5 -z-10 h-16 w-24 opacity-[0.12]"
              style={{ color: accent }}
            >
              <g transform="translate(14 38) rotate(-14)">
                <ellipse cx="14" cy="18" rx="9" ry="7.5" fill="currentColor" />
                <circle cx="5" cy="9" r="3.4" fill="currentColor" />
                <circle cx="11.5" cy="5.5" r="3.5" fill="currentColor" />
                <circle cx="18.5" cy="6.2" r="3.4" fill="currentColor" />
                <circle cx="24" cy="11" r="3.1" fill="currentColor" />
              </g>
              <g transform="translate(64 16) rotate(12) scale(0.82)">
                <ellipse cx="14" cy="18" rx="9" ry="7.5" fill="currentColor" />
                <circle cx="5" cy="9" r="3.4" fill="currentColor" />
                <circle cx="11.5" cy="5.5" r="3.5" fill="currentColor" />
                <circle cx="18.5" cy="6.2" r="3.4" fill="currentColor" />
                <circle cx="24" cy="11" r="3.1" fill="currentColor" />
              </g>
            </svg>
          )}
          <button type="button" aria-label="关闭档案" onClick={() => ref.current?.close()}
            className="absolute top-4 right-4 z-10 grid size-9 cursor-pointer place-items-center rounded-full border border-black/5 bg-white/85 transition-colors duration-150 hover:bg-white active:scale-95">
            <X size={16} />
          </button>

          <div className={hasStanding ? 'grid gap-5 sm:grid-cols-[248px_1fr] sm:items-center sm:gap-7' : ''}>
            {hasStanding && standingArt && (
              <div className="relative flex flex-col items-center justify-center pt-1 sm:pt-0">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-4 rounded-full opacity-60 blur-2xl"
                  style={{ background: accentSoft }}
                />
                {openedOnce && (
                  <img
                    src={standingArt.src}
                    alt={standingArt.alt}
                    className="relative z-10 max-h-[260px] w-auto object-contain drop-shadow-[0_14px_24px_rgba(92,58,82,0.12)] sm:max-h-[450px]"
                    draggable={false}
                  />
                )}
                <div
                  aria-hidden="true"
                  className="-mt-2 h-3.5 w-28 rounded-full opacity-35 blur-md sm:w-36"
                  style={{ background: `radial-gradient(ellipse at center, ${accent} 0%, transparent 72%)` }}
                />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-4 pr-10">
                {!hasStanding && singer.avatar && (
                  <img className="size-16 shrink-0 rounded-full border-[3px] border-white object-cover shadow-md sm:size-20"
                    src={singer.avatar} alt="" />
                )}
                <div>
                  <p className="text-[10px] font-semibold tracking-[.22em]" style={{ color: accent }}>
                    {guardPerks?.length ? '角色档案 · PROFILE' : '主播档案 · PROFILE'}
                  </p>
                  <h2 id="dossier-title" className="font-display-serif mt-1 text-2xl font-semibold sm:text-3xl">{singer.name}</h2>
                </div>
              </div>
              {!!profileFacts?.length && (
                <dl className="mt-4 flex flex-wrap gap-1.5">
                  {profileFacts.map(({ label, value }, i) => (
                    <div key={i} className="flex items-baseline gap-1.5 rounded-2xl bg-white/80 px-2.5 py-1 text-xs">
                      <dt className="text-[var(--text-secondary)]">{label}</dt>
                      <dd className="font-medium" style={{ color: accent }}>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {lore && (
                <blockquote className="font-display-serif mt-4 border-l-2 pl-3.5 text-[14px] leading-[1.9] whitespace-pre-wrap"
                  style={{ borderColor: accent }}>{lore}</blockquote>
              )}
              {(fanGroup || musicAccount) && (
                <section aria-label="社群与音乐" className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  {fanGroup && (
                    <button type="button" aria-label={'复制粉丝群号 ' + fanGroup}
                      className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 transition-transform duration-150 active:scale-[0.97]" style={tint}
                      onClick={async () => setCopyStatus(await copyToClipboard(fanGroup, ref.current) ? '已复制' : '请手动复制')}>
                      粉丝群 <strong className="font-mono-num select-text">{fanGroup}</strong>
                      {copyStatus === '已复制' ? <Check size={14} className="check-pop" /> : <Copy size={14} />}
                      <span role="status" hidden={!copyStatus}>{copyStatus}</span>
                    </button>
                  )}
                  {musicAccount && <p>网易云 ID　<strong className="font-medium">{musicAccount}</strong></p>}
                </section>
              )}
            </div>
          </div>

          {!!guardPerks?.length && (
            <section className={section}>
              <h3 className={heading}>本月舰礼</h3>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {guardPerks.map(({ tier, items }, i) => (
                  <div key={i} className="rounded-2xl border border-white bg-white/65 px-4 py-3">
                    <dt className="font-semibold tracking-wide" style={{ color: accent }}>{tier}</dt>
                    <dd className="mt-1 text-balance leading-6 whitespace-pre-wrap">{items}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {(bonusTitle || bonusNote || !!bonusItems?.length) && (
            <section className={section}>
              <h3 className={heading}>{bonusTitle || '活动奖励'}</h3>
              {bonusNote && <p className="mt-1 text-pretty text-xs leading-5 whitespace-pre-wrap text-[var(--text-secondary)]">{bonusNote}</p>}
              {!!bonusItems?.length && (
                <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {bonusItems.map(({ label, reward }, i) => {
                    const match = /^([1-6])\s*点$/.exec(label);
                    const Die = match && dice[Number(match[1]) - 1];
                    return (
                      <div key={i} className="rounded-xl px-3 py-2.5" style={{ background: accentSoft }}>
                        <dt className="flex items-center gap-1.5 text-xs font-medium" style={{ color: accent }}>
                          {Die && <Die size={16} aria-hidden="true" />}{label}
                        </dt>
                        <dd className="mt-1 font-medium">{reward}</dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </section>
          )}
        </article>
      </dialog>
    </>
  );
}
