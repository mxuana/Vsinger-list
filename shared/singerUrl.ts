export function singerSlug(id: string) {
  return id === 'koi' ? 'linsang' : id;
}

export function singerHost(id: string, slug = singerSlug(id)) {
  return slug + '.vsinglist.top';
}

export function songbookUrl(id: string, slug = singerSlug(id)) {
  return 'https://' + singerHost(id, slug);
}
