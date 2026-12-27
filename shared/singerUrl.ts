export function singerSlug(id: string) {
  return id === 'koi' ? 'linsang' : id;
}

export function songbookUrl(id: string, slug = singerSlug(id)) {
  return 'https://' + slug + '.vsinglist.top';
}
