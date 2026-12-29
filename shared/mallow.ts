import { canonicalSlug, hostSlug } from './singerUrl';

export const boxStates = { draft: '草稿', open: '开启', paused: '暂停', ended: '结束', archived: '归档' };
export type BoxStatus = keyof typeof boxStates;
export interface BoxFields {
  title: string;
  description: string;
  status: BoxStatus;
  deadline: number | null;
  max_length: number;
}
export interface PublicBox extends BoxFields {
  name: string;
  full: number;
  expired: number;
}
export interface Box extends BoxFields {
  id: number;
  rev: number;
  public_code: string;
  total: number;
  unread: number;
  featured: number;
}
export interface Letter {
  id: number;
  body: string;
  author_name: string;
  is_read: number;
  featured: number;
  archived: number;
  created_at: number;
  expires_at: number;
}

export function mallowSlug(url: URL) {
  const host = url.hostname.replace(/\.$/, '');
  if (host === 'localhost' || host === '127.0.0.1') {
    return canonicalSlug(url.searchParams.get('slug') || url.searchParams.get('singer') || '');
  }
  if (!host.endsWith('.vsinglist.top') && !host.endsWith('.localhost')) return '';
  return hostSlug(host) ?? '';
}

export function deliveryIssue(box: PublicBox) {
  if (box.status === 'paused') return '收信暂时暂停，请稍后再来。';
  if (box.status !== 'open') return '这场活动已结束，感谢你的关注。';
  if (box.expired) return '本次收信已截止。';
  return box.full ? '收信箱已满，请等主播整理后再来。' : '';
}

export function plainText(value: string, multiline = false) {
  return !/[<>\x00-\x09\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u206f\ufeff\p{Cs}]/u.test(value)
    && (multiline || !/[\r\n\u2028\u2029]/.test(value));
}
