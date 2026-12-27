import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(path);
      continue;
    }
    const hit = (path + '\n' + readFileSync(path, 'utf8')).match(
      /studio|admin|login|editMode|selectMode|\/api\/password|__Host-vs_|X-CSRF-Token|\/api\/(me|session)|后台|登录|管理|工作台|保存并发布/i
    );
    if (hit) throw new Error(path + ' contains ' + hit[0]);
  }
}
scan('dist');
console.log('Public bundle isolation verified');
