import ipaddr from 'ipaddr.js';
import { check, field, isAvatarTarget } from './profile';

const limit = 5 * 1024 * 1024;

function imageHeader(type: string, bytes: Uint8Array) {
  const header = String.fromCharCode(...bytes);
  switch (type) {
    case 'image/jpeg': return header.startsWith('\xff\xd8\xff');
    case 'image/png':
    case 'image/apng': return header.startsWith('\x89PNG\r\n\x1a\n');
    case 'image/webp': return header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
    case 'image/gif': return /^GIF8[79]a/.test(header);
    case 'image/avif': return /^ftyp(avi[fs]|mif1)/.test(header.slice(4));
    case 'image/bmp': return header.startsWith('BM');
    case 'image/x-icon': return header.startsWith('\x00\x00\x01\x00');
    default: return false;
  }
}

function publicAddress(value: string) {
  if (!ipaddr.isValid(value)) return false;
  const address = ipaddr.parse(value);
  return address.range() === 'unicast' &&
    (address.kind() === 'ipv4' || (address.toByteArray()[0] & 0xe0) === 0x20);
}

// Check both families, including mixed public/private answers. Keep the actual
// HTTPS request on the Worker's public Internet fetch path (no private bindings).
async function checkTarget(url: URL, signal: AbortSignal) {
  check(isAvatarTarget(url));
  const host = url.hostname.replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(host)) {
    check(publicAddress(host));
    return;
  }
  check(host.includes('.') && /^[\w.-]+$/.test(host) && !/(^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(host));
  const answers = await Promise.all(['A', 'AAAA'].map(async type => {
    const res = await fetch('https://cloudflare-dns.com/dns-query?name=' + host + '&type=' + type, {
      headers: { Accept: 'application/dns-json' }, redirect: 'manual', signal,
    });
    check(res.ok, '无法解析头像域名', 502);
    const data: { Status: number; Answer?: { type: number; data: string }[] } = await res.json();
    check(data.Status === 0);
    return (data.Answer ?? []).filter(a => a.type === 1 || a.type === 28);
  }));
  const addresses = answers.flat();
  check(addresses.length && addresses.every(a => publicAddress(a.data)));
}

export async function proxyAvatar(value: string, draft: boolean) {
  const src = field(value, 1000, true).trim();
  check(/^https:\/\//i.test(src) && !/[\s\\]/.test(src) && URL.canParse(src));
  let url = new URL(src);
  const signal = AbortSignal.timeout(7000);
  for (let hop = 0; ; hop++) {
    await checkTarget(url, signal);
    const res = await fetch(url, { redirect: 'manual', headers: { Accept: 'image/*' }, signal });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel();
      const next = res.headers.get('location');
      check(hop < 3 && next && URL.canParse(next, url));
      url = new URL(next, url);
      continue;
    }
    const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    // Serve only passive raster formats on the same origin as the application.
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      check(false, '无法读取头像', 502);
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    try {
      check(type && /^image\/(png|jpeg|webp|gif|avif|bmp|apng|x-icon)$/.test(type), '不支持的图片', 415);
      check(Number(res.headers.get('content-length')) <= limit, '头像过大', 413);
      // Count decoded bytes too, before committing a successful cacheable response.
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        check(size <= limit, '头像过大', 413);
        chunks.push(chunk.value);
      }
      const blob = new Blob(chunks, { type });
      check(imageHeader(type, new Uint8Array(await blob.slice(0, 12).arrayBuffer())), '图片格式不符', 415);
      return new Response(blob.stream(), {
        headers: {
          'Content-Type': type,
          'Cache-Control': draft ? 'private, no-store' : 'public, max-age=3600',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } finally {
      await reader.cancel();
    }
  }
}
