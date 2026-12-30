import { Plus, X } from 'lucide-react';
import type { SingerDossier } from '../src/types';
import { dossierLimits as limits } from '../shared/dossier';

type Props = {
  dossier?: SingerDossier;
  update: (dossier: SingerDossier | undefined) => void;
};

export const invalidPlainText = (value: string) => /[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value);

export function dossierError(dossier?: SingerDossier) {
  if (!dossier) return '';
  const values = Object.values(dossier).flatMap((value) => Array.isArray(value)
    ? value.flatMap((row) => Object.values(row)) : [value]);
  if (values.some((value) => typeof value === 'string' && invalidPlainText(value))) {
    return '角色档案不能含尖括号或控制字符，请使用纯文本';
  }
  const incomplete = (a: string, b: string) => Boolean(a?.trim()) !== Boolean(b?.trim());
  if (dossier.profileFacts?.some((r) => incomplete(r.label, r.value)) ||
      dossier.guardPerks?.some((r) => incomplete(r.tier, r.items)) ||
      dossier.bonusItems?.some((r) => incomplete(r.label, r.reward))) {
    return '请成对填写档案属性、舰礼和活动奖励，或清空对应行';
  }
  return '';
}

export function DossierEditor({ dossier = {}, update }: Props) {
  const error = dossierError(dossier);
  function field(
    key: 'fanGroup' | 'musicAccount' | 'lore' | 'bonusTitle' | 'bonusNote',
    label: string,
    rows?: number
  ) {
    const props = {
      value: dossier[key] ?? '',
      maxLength: limits[key],
      onChange: (e: { target: { value: string } }) => update({ ...dossier, [key]: e.target.value }),
    };
    return (
      <label className="field">
        {label}
        {rows ? <textarea rows={rows} {...props} /> : <input {...props} />}
      </label>
    );
  }

  function pairs<K extends string, V extends string>(
    title: string, rows: Record<K | V, string>[] = [],
    left: K, leftLabel: string, right: V, rightLabel: string,
    bounds: Record<K | V | 'count', number>, change: (rows: Record<K | V, string>[]) => void
  ) {
    return (
      <div className="dossierRows">
        <div className="line">
          <h3>{title} <small className="dossierCount">{rows.length} / {bounds.count}</small></h3>
          <button type="button" className="btn sm" disabled={rows.length >= bounds.count}
            onClick={() => change([...rows, { [left]: '', [right]: '' } as Record<K | V, string>])}>
            <Plus />添加{title}
          </button>
        </div>
        {rows.map((row, i) => {
          const props = (key: K | V) => ({
            value: row[key],
            maxLength: bounds[key],
            onChange: (e: { target: { value: string } }) =>
              change(rows.map((item, j) => j === i ? { ...item, [key]: e.target.value } : item)),
          });
          return (
            <div key={i} className="dossierRow">
              <label className="field">{leftLabel}<input {...props(left)} /></label>
              <label className="field">
                {rightLabel}
                {right === 'items' ? <textarea rows={2} {...props(right)} /> : <input {...props(right)} />}
              </label>
              <button type="button" className="btn ghost iconOnly" aria-label={'移除' + title + (i + 1)}
                onClick={() => change(rows.filter((_, j) => i !== j))}>
                <X />
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <details className="sheet dossierEditor">
      <summary>
        角色档案与舰礼说明<small>（可选）</small>
        {error && <span role="alert" className="loginError">{error}</span>}
      </summary>
      <div className="line">
        <small>仅展示已填写的内容。全部留空并发布后，观众页将隐藏入口。</small>
        {Object.keys(dossier).length > 0 && (
          <button type="button" className="btn sm ghost danger" onClick={() => {
            if (confirm('清空草稿中的角色档案、社群信息、舰礼和奖励？')) update(undefined);
          }}>清空档案</button>
        )}
      </div>
      <div className="formGrid">
        {field('fanGroup', '粉丝群号')}
        {field('musicAccount', '网易云 / 音乐主页 ID')}
      </div>
      {pairs('档案属性', dossier.profileFacts, 'label', '属性名', 'value', '属性值',
        limits.profileFacts, (profileFacts) => update({ ...dossier, profileFacts }))}
      {field('lore', '背景故事', 4)}
      {pairs('舰礼', dossier.guardPerks, 'tier', '身份', 'items', '本月舰礼内容',
        limits.guardPerks, (guardPerks) => update({ ...dossier, guardPerks }))}
      {field('bonusTitle', '活动标题')}
      {field('bonusNote', '活动说明', 2)}
      {pairs('活动奖励', dossier.bonusItems, 'label', '条件 / 点数', 'reward', '奖励内容',
        limits.bonusItems, (bonusItems) => update({ ...dossier, bonusItems }))}
    </details>
  );
}
