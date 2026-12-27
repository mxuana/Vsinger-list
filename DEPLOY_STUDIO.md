# 白昼声场 · 创作者工作台

使用 Node.js 22.19+ 和 pnpm。在仓库根目录执行。以下带 `--remote` 的命令及正式部署只用于上线。

## 首次上线

1. 确认 Cloudflare 已登录。让 `vsinglist.top`、`moxy.vsinglist.top`、`linsang.vsinglist.top`、`linsuyue.vsinglist.top` 通过 HTTPS 指向同一个 Worker。若要自动接入新增歌手，还需配置代理通配 DNS 记录和 Worker 路由 `*.vsinglist.top/*`，先检查是否会影响已有子域名。工作台只分配别名，不修改 DNS。避免缓存 HTML、API 或记录完整入口路径。
2. 创建数据库。

```sh
pnpm install --frozen-lockfile
pnpm exec wrangler d1 create vsinger-catalog
```

3. 将输出的数据库 ID 填入 [wrangler.jsonc](./wrangler.jsonc) 中已有的 `DB` 绑定，替换 `REPLACE_WITH_D1_ID`。如 CLI 已代写，检查只保留一个同名绑定。然后在可信的本地交互终端执行。

```sh
pnpm run build
pnpm exec wrangler d1 migrations apply DB --remote
pnpm run bootstrap --accounts
```

4. 立即将终端显示的四组链接与密码保存到密码管理器。默认总管理员 `root` 挂载在 `moxy.vsinglist.top` 下的独立隐藏路径（避免冲突仍占用主域名的旧站，如需改到其他已绑定域名可传 `--admin-host=xxx.vsinglist.top`），`moxy`、`koi`、`linsuyue` 分别用 `moxy.vsinglist.top`、`linsang.vsinglist.top`、`linsuyue.vsinglist.top`。不要重定向输出、录屏或在 CI 生成凭据。两个 SQL 文件均位于被忽略的 `.wrangler/` 下，账号 SQL 只含哈希及账号、域名信息。

```sh
pnpm exec wrangler d1 execute DB --remote --file .wrangler/catalog.sql
pnpm exec wrangler d1 execute DB --remote --file .wrangler/accounts.sql
npx wrangler deploy
```

5. 确认观众页和四个入口正常后，清理本地账号 SQL，首次登录修改密码。管理员重置密码、轮换入口均撤销目标账号全部会话，轮换本人入口后请保存新链接并重新登录。会话有效期 12 小时。连续失败 5 次后冷却 30 秒，后续失败时间翻倍，上限 64 分钟。

## 已有数据库仅增量接入林粟月sky

已完成现有迁移时无需重建数据库。先确认 `linsuyue.vsinglist.top` 的 HTTPS 与 Worker 路由，核实数据库内没有同名或占用该 slug 的其他主播。以下命令仅在正式上线时使用。

```sh
pnpm test
pnpm run bootstrap --only=linsuyue --accounts
```

在本地交互终端安全保存唯一一组新凭据。两个专用文件只包含林粟月sky 的种子数据，账号入口绑定 `linsuyue.vsinglist.top`。先更新 Worker 以支持第五套主题，再依次导入歌单和账号。

```sh
pnpm exec wrangler deploy
pnpm exec wrangler d1 execute DB --remote --file .wrangler/catalog-linsuyue.sql
pnpm exec wrangler d1 execute DB --remote --file .wrangler/accounts-linsuyue.sql
```

歌单、账号和入口均使用 `INSERT OR IGNORE`。重试时沿用原文件，重新生成的密码和链接对已存在的账号无效。核对观众页、工作台及已有主播的入口后，清理账号 SQL 并首次改密。

## 删除主播

总管理员在「总管理员 → 危险操作区」选择「删除当前主播」，核对域名并输入已发布的完整主播名。此操作永久移除该主播的 D1 歌单、历史、账号、入口和会话，保留管理员及审计记录。至少保留一位主播。删除不会自动解绑 Cloudflare 域名。移除子域名前请核实管理员入口是否共用该域名，尤其是默认挂载管理员入口的 `moxy.vsinglist.top`。

若删除的是内置主播，还需从静态种子和资源中移除对应资料后重新构建发布，否则离线回退仍可显示内置歌单，全量初始化也会重新添加该主播。日常增量导入请用 `--only=主播ID`。

## 维护与验证

- 日常发布执行 `pnpm run build` 和 `npx wrangler deploy`。新增迁移时先应用迁移。代码更新无需重新生成账号。`pnpm run bootstrap` 只导出歌单，重复导入不会覆盖已发布数据或历史。已有账号不会被初始化 SQL 重置，脚本拒绝覆盖已有账号文件。
- `pnpm test` 会构建、扫描公开包、执行 Wrangler dry-run，并在临时 Miniflare D1、DOM 环境中验证。无需 Cloudflare 登录。手工本地联调可把上面的 D1 命令换成 `--local` 并运行 `pnpm exec wrangler dev --local`，无需创建远程数据库。使用独立测试凭据，将域名分别替换为 `http://localhost:8787`、`http://moxy.localhost:8787` 和 `http://linsang.localhost:8787`，保留原路径。请勿复用本地测试凭据上线。`pnpm dev` 仅提供静态观众端。
- 观众首次请求完整歌单，前台每 45 秒和重新可见时检查版本。无数据时使用内置歌单，临时失败时保留上次成功内容。每次发布和恢复都会新增完整快照。并发冲突时草稿仍保留在当前标签页，先复制改动再重新载入。
- 登录使用 PBKDF2-SHA256（100,000 次，16 字节随机盐）。本地 dry-run 无法保证线上 CPU 时间。上线后检查登录、改密、千曲发布的 CPU 时间，以及轮询产生的请求量和快照存储，参考 [Workers 限额](https://developers.cloudflare.com/workers/platform/limits/) 和 [D1 限额](https://developers.cloudflare.com/d1/platform/limits/)。
