import { Plus, X } from 'lucide-react';
import type { SingerDossier } from '../src/types';
import { dossierLimits as limits } from '../shared/dossier';

type Props = {
  dossier?: SingerDossier;
  update: (dossier: SingerDossier | undefined) => void;
};

export function DossierEditor({ dossier = {}, update }: Props) {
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
          <h3>{title}</h3>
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
      <summary>角色档案与舰礼说明（可选）</summary>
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
