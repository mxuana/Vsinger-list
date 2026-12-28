export function singerSlug(id: string) {
  return id === 'koi' ? 'linsang' : id;
}

// Reserve the published editions even when a seed is imported on its own.
export function singerVolume(id: string, rowid: number) {
  if (id === 'moxy') return 1;
  if (id === 'koi') return 2;
  if (id === 'linsuyue') return 3;
  if (id === 'tangyu') return 4;
  return rowid;
}

export function canonicalSlug(raw: string) {
  const key = raw.trim().toLowerCase();
  if (key === 'suannai' || key === 'yogurt') return 'moxy';
  if (key === 'linsangkoi') return 'linsang';
  if (key === 'tangyuxiaobao') return 'tangyu';
  return singerSlug(key);
}

export function isViewerSlug(slug: string) {
  return /^(moxy|linsang|linsuyue|tangyu|v-[a-f0-9]{10})$/.test(slug);
}

export function hostSlug(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  // Even an unknown production subdomain is locked. Never fall through to a query selector.
  if (host.endsWith('.vsinglist.top')) return host.slice(0, -'.vsinglist.top'.length);
  const [label, ...domain] = host.split('.');
  const slug = canonicalSlug(label);
  if (domain.join('.') === 'localhost' || (domain.length >= 2 && isViewerSlug(slug))) return slug;
  return null;
}

export function singerHost(id: string, slug = singerSlug(id)) {
  return slug + '.vsinglist.top';
}

export function songbookUrl(id: string, slug = singerSlug(id)) {
  return 'https://' + singerHost(id, slug);
}
