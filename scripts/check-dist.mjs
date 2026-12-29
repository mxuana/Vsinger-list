import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const TEXT_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.map', '.svg', '.txt']);
const FORBIDDEN =
  /studio|admin|login|editMode|selectMode|\/api\/password|\/api\/studio\/|\/api\/avatar-preview|\/api\/logout|__Host-vs_|X-CSRF-Token|X-Entry|daylight:studio-draft|\/api\/(me|session)|后台|登录|管理|工作台|保存并发布/i;

function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(path);
      continue;
    }
    const nameHit = path.match(FORBIDDEN);
    if (nameHit) throw new Error(path + ' contains ' + nameHit[0]);
    if (!TEXT_EXTS.has(extname(entry.name).toLowerCase())) continue;
    const hit = readFileSync(path, 'utf8').match(FORBIDDEN);
    if (hit) throw new Error(path + ' contains ' + hit[0]);
  }
}
scan('dist');
console.log('Public bundle isolation verified');
