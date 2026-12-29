# 白昼声场 · 四套导出优先高定歌单与多模存图架构规格书

> **核心铁律：「网页 & 存图 100% 同源」**  
> 禁止左侧固定侧边栏、禁止单曲假封面缩略图、禁止 1–2 列大卡片。四套风格统一采用 **顶部高定画幅 Hero + 高信息密度 3–4 列无冗余边框曲目排版**（桌面网页 4 列，完整长图 3/4 列，3:4 分页套图 3 列），单屏可扫视 40–60 首歌，且 100% 全主播通用（兼容有/无头像、全免费 / 通用付费+SC / 混合多档、50–1,000+ 曲库、多平台与缺原唱降级）。

---

## 1. 四套风格设计 Token、字体栈与结构差异表

### 1.1 共享字体栈（统一通过 `fonts.loli.net` 标准 CSS2 加载，严禁 `&text=` 参数）

```html
<link rel="stylesheet" href="https://fonts.loli.net/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..700;1,6..96,400..700&family=JetBrains+Mono:wght@400;500;600&family=Noto+Sans+SC:wght@400;500;600;700&family=Noto+Serif+SC:wght@400;500;600;700&family=ZCOOL+XiaoWei&display=swap" />
```

### 1.2 四套体系核心规格对比

| 维度 | ① `atelier` 琉璃水彩画册（默认） | ② `nocturne` 星夜丝绒剧场 | ③ `editorial` 晴空绢纸诗册 | ④ `prism` 棱镜亚克力唱片屋 |
|---|---|---|---|---|
| **目标场景** | 白昼系 / 治愈 / 樱雾 / 梅雨等通用主播 | 深夜歌回 / 冷艳 / 暗黑 / 古风戏腔主播 | 文艺 / 民谣 / 古风 / 独立音乐人主播 | 现代流行 / 跨语种 / ACG / 潮流点唱厅 |
| **画布底色** | `var(--s-bg-page)`（宣纸白昼 + 柔光天光斑） | `#0E121E → #161C2E`（深靛蓝丝绒 + 暖金舞台光） | `#F6F1E8 → #F1EAE0`（温润京都绢纸） | `#F4F7FB`（冷白微点阵 Drafting Canvas） |
| **正文 / 辅字色** | `#222733` / `#595566` / `#6C697A` | `#F3EEE3` / `#C2CBE0` / `#98A6C4`（严禁死灰） | `#1E1B18` / `#544D46` / `#6C635A` | `#0F172A` / `#475569` / `#5B6B82` |
| **高亮与 SC 徽章** | 歌手主色 `var(--s-accent)`；SC 绯红轻描边胶囊 | 香槟金 `#E2C185`；SC 暖金描边暗底胶囊 | 歌手主色印泥红/蓝；SC 3px 方角书签印 | 歌手主色 + 顶部 5px 虹彩棱镜帽；SC 玫红胶囊 |
| **主标题字体** | `Noto Serif SC` 600 + `Bodoni Moda` italic | `Noto Serif SC` 600 + `Bodoni Moda` italic | `ZCOOL XiaoWei` 400 + `Bodoni Moda` italic | `Noto Sans SC` 700 + `JetBrains Mono` |
| **Hero 构图差异** | 磨砂琉璃名片 + 右侧悬浮旋转珠光唱片与圆角肖像 | 丝绒双线金框舞台 + 左侧黑胶光盘肖像 + 右侧曲目计数柱 | 双墨线报头 + 左侧拱形肖像画框 + 右侧竖排卷号与印章 | 顶部全宽彩虹棱镜折射条 + 方形专辑封套 + 右侧规格参数盒 |
| **章节头与曲目行** | 色点 + 渐变渐隐细线；无框水彩底色 hover | 金色菱形 SVG + 金色渐隐线；无框暖金微光 hover | 上粗下细双墨线通栏；曲目行底极淡墨点线 | 胶囊白底章节标 + 虚线标尺；曲目行底 1px 淡灰刻度线 |

### 1.3 不可违背的审美红线（`craft-floor.md`）
1. **禁用**主标题/章节标题上方的英文小字 kicker/eyebrow（卷号/期号统一放标题右侧同行或下方 colophon）。
2. **禁用**渐变文字（`background-clip: text`）；**禁用**圆角卡片单侧彩条（`border-left: 3px solid`）。
3. **禁用** emoji 充当 UI 图标；所有广播、搜索、切换、余韵印记、装饰角标使用统一描边粗细的内联 SVG / `lucide-react`。
4. 正文对比度 ≥ 4.5:1，大标题 ≥ 3:1；数字统一 `font-variant-numeric: tabular-nums`。

---

## 2. 通用数据契约（零 D1 迁移，完全兼容历史数据）

### 2.1 `shared/songbookStyles.ts`（新建共享常量，前后端共用）

```ts
export type SongbookStyle = 'atelier' | 'nocturne' | 'editorial' | 'prism';

export const DEFAULT_SONGBOOK_STYLE: SongbookStyle = 'atelier';

export const SONGBOOK_STYLES: ReadonlyArray<{
  id: SongbookStyle;
  name: string;
  tagline: string;
  isDark?: boolean;
}> = [
  { id: 'atelier',   name: '琉璃水彩画册', tagline: '白昼宣纸 · 悬浮珠光唱片' },
  { id: 'nocturne',  name: '星夜丝绒剧场', tagline: '午夜靛蓝 · 香槟金聚光舞台', isDark: true },
  { id: 'editorial', name: '晴空绢纸诗册', tagline: '京都绢纸 · 拱形画框与竖排卷号' },
  { id: 'prism',     name: '棱镜亚克力唱片屋', tagline: '清透冷白 · 虹彩亚克力参数盒' },
];

export const ALL_SONGBOOK_STYLE_IDS: readonly SongbookStyle[] = SONGBOOK_STYLES.map((s) => s.id);

export function resolveSongbookStyle(raw?: string): SongbookStyle {
  return ALL_SONGBOOK_STYLE_IDS.includes(raw as SongbookStyle)
    ? (raw as SongbookStyle)
    : DEFAULT_SONGBOOK_STYLE;
}
```

### 2.2 最小增量变更点

1. **`src/types.ts`**：在 `SingerProfile` 新增可选字段 `songbookStyle?: SongbookStyle;`（从 `../shared/songbookStyles` 导出并复用类型）。
2. **`worker/profile.ts`**：
   - `blank()` 不强写该字段（或保持 `undefined`，读取时默认 `'atelier'`，避免污染历史快照 diff）。
   - `normalize(input, id)` 增加白名单校验：
     ```ts
     let songbookStyle: SongbookStyle | undefined;
     if (input.songbookStyle !== undefined) {
       check(
         typeof input.songbookStyle === 'string' &&
           ALL_SONGBOOK_STYLE_IDS.includes(input.songbookStyle as SongbookStyle),
         '请选择受支持的歌单风格'
       );
       songbookStyle = input.songbookStyle === DEFAULT_SONGBOOK_STYLE ? undefined : (input.songbookStyle as SongbookStyle);
     }
     ```
   - 历史 D1 JSON 与历史快照均无此字段，前端与导出引擎经 `resolveSongbookStyle(singer.songbookStyle)` 自动回落 `'atelier'`，**零停机、零 SQL 变更**。
3. **`studio/main.tsx`**：
   - `summarizeChanges()` 中新增对比：`resolveSongbookStyle(before.songbookStyle) !== resolveSongbookStyle(after.songbookStyle)` → 归入 `'画册版式风格'`。
   - `Details` 页的「画册主题外观」卡片下方新增「歌单版式风格」4 选 1 网格（展示 4 套迷你结构缩略示意 + 名称 + 一句话定位），与现有 `PRESET_THEMES` 配色正交组合（任意主播配色 × 任意 4 套版式，其中 `nocturne` 自动将歌手主色调为低饱和剧场环境晕光 `nocturneGlow`）。
   - 预览体验支持 URL 临时覆写 `?style=nocturne`（仅影响当前会话展示，不改写线上数据，方便主播试穿后再去工作台保存）。

---

## 3. `useSongbookModel` + 懒加载 `StyleRegistry` 解耦架构

禁止为 4 套风格复制 4 份 `App.tsx`。将「业务状态与交互逻辑」与「风格皮肤表现层」彻底分离：

```
src/
├── hooks/
│   └── useSongbookModel.ts      # 单一事实来源：搜索/拼音高亮/分组/过滤/礼物显隐/复制&余韵印记/弹窗状态
├── styles/
│   ├── tokens.ts                # 4 套风格的 CSS 变量映射器 getStyleCssVars(style, theme)
│   ├── registry.ts              # StyleRegistry：atelier 同步导出，其余 3 套 React.lazy 懒加载
│   ├── SongbookShellProps.ts    # 统一渲染契约接口（Web 与 Export 共享语义槽位）
│   ├── AtelierSongbook.tsx      # ① 琉璃水彩画册（复用/整合现有 DaylightVinylHero 与玻璃琴键）
│   ├── NocturneSongbook.tsx     # ② 星夜丝绒剧场
│   ├── EditorialSongbook.tsx    # ③ 晴空绢纸诗册
│   └── PrismSongbook.tsx        # ④ 棱镜亚克力唱片屋
└── components/
    ├── SongbookHeroFrame.tsx    # 风格化 Hero（支持 variant: 'web' | 'poster' | 'cardCover'）
    ├── SongChapterGrid.tsx      # 高密度 3/4 列无框曲目网格（支持 Web 交互态 & Export 静态高保真态）
    └── PosterExporterModal.tsx  # v2 三模导出引擎
```

### 3.1 `useSongbookModel(singer, slug)` 职责边界
- **检索与高亮**：维护 `query`、`deferredQuery`、`viewMode ('style' | 'length')`、`activeFilter`、预计算 `PinyinSlots`，输出 `filteredSongs` 与 `groupedChapters: Array<{ key: string; title: string; songs: SongItem[] }>`。
- **礼物显隐策略**：读取 `getUniversalGiftSignature(singer.songs)` 与 `singer.hideGiftIconsByDefault`，输出 `hideGiftIcons` 状态与 `toggleGiftIcons()`，四套风格与导出器共用完全一致的判断逻辑。
- **点歌与余韵印记**：统一封装 `copySong(song, event)`、`lastCopiedId`、`highlightedId`、`markKind`（`getSignatureMark(singer.id)`）、桌面端共享玻璃琴键光斑坐标 hooks。
- **弹窗协调**：统一管理 `posterOpen`、`qrOpen`、`wishOpen`、`randomOpen` 与 `toast`。

### 3.2 `StyleRegistry` 懒加载策略
- `atelier` 保持主包直出（零首次加载闪烁，现有 4 位主播首屏零额外请求）。
- `nocturne` / `editorial` / `prism` 通过 `React.lazy(() => import('./NocturneSongbook'))` 独立拆 chunk；`<Suspense fallback={<SongbookSkeleton style={activeStyle} />}>` 使用当前风格的纯底色骨架占位，杜绝白屏闪烁。
- 导出模式（`PosterExporterModal`）复用同一套 `data-songbook-style={style}` CSS Token 与 `SongbookHeroFrame` / `SongChapterGrid` 组件，保证网页端看到的字体、色点、SC 徽章、章节横线与存图 PNG 像素级同源。

---

## 4. 三模存图引擎 (`PosterExporterModal` v2) 工程方案

将现有双 Tab（`今夜小卡` / `完整长图`）升级为三模导出工作台，所有模式均自动继承当前 `SongbookStyle`：

| 模式 | 尺寸规格 | 渲染引擎 | 适用场景 | 核心能力 |
|---|---|---|---|---|
| **模式 A：今夜小卡** | `960 × 720`（动态高度） | Canvas 2D (`shared/tonightCard.ts`) | 直播开播预告 / 12 首精选小辑 | 保留现有零失真 Canvas 管线，扩展 `style` 参数切换 4 套卡片底色、金框/墨线/虹彩帽装饰与高对比墨色 |
| **模式 B：完整长图** | `920px` 宽（`@2x` = `1840px`） | DOM → `html-to-image` (`toBlob`) | 群公告 / B站专栏 / 一图流存档 | 支持 3 列疏朗 / 4 列高密切换、公告/原唱/礼物徽章开关、同源 Hero + 专属二维码底栏 |
| **模式 C：自动分页套图** | **3:4 竖屏** `1080×1440` (`@2x` 基于 `540×720`) / **16:9 横屏** `1920×1080` (`@2x` 基于 `960×540`) | 纯函数分页 + 逐页 `html-to-image` | **抖音图文 / 小红书 / B站动态 9 图** / 直播间轮播图 | 智能防孤儿章节分页、首页完整封面 + 续页极简眉标、每页 `01 / N` 页码 + 二维码底栏、单页下载 & 一键 ZIP 打包下载 |

### 4.1 防孤儿章节分页算法 (`shared/songbookPagination.ts`)

纯函数、零 DOM 依赖，便于 Vitest / `tsx --test` 100% 单元测试覆盖：

```ts
export type PageAspect = '3:4' | '16:9';

export interface PaginationOptions {
  aspect: PageAspect;
  columns: 3 | 4;          // 3:4 默认 3 列；16:9 默认 4 列
  showNotice: boolean;     // 首页是否显示公告条
  compactRows?: boolean;   // 超过 300 首时启用紧凑行距
}

export interface PageChapterBlock {
  chapterTitle: string;    // 续段自动标注 `${title}（续）`
  baseStyle: string;       // 用于保持色点颜色一致
  totalInChapter: number;
  isContinuation: boolean;
  songs: SongItem[];
}

export interface SongbookPage {
  pageNumber: number;      // 1-based
  totalPages: number;
  isCover: boolean;
  blocks: PageChapterBlock[];
}
```

**核心预算规则（防孤儿 + 防裁切）**：
1. 以「行单位 (Row Unit)」计量每页容量：
   - `3:4` 竖屏（3 列，卡片内容区 `540×720`）：首页容量 `15.5u`（含公告）或 `17.2u`（无公告）→ 约 36–42 首；续页容量 `19.5u` → 约 45–51 首。
   - `16:9` 横屏（4 列，卡片内容区 `960×540`）：首页容量 `10.5u` → 约 32–36 首；续页容量 `13.5u` → 约 44–48 首。
   - 章节标题占 `1.35u`，章节间留白 `0.35u`，每行曲目占 `1.0u`（支持长标题折行预估：若某行存在超长歌名 >14 字且开启原唱，按 `1.15u` 保守估算防止溢出）。
2. **防孤儿与防寡妇不变量**：
   - **防孤儿标题**：准备放入新章节时，计算 `minRows = Math.min(2, totalRowsLeft)`。若当前页 `remaining < HEAD_UNIT + minRows * ROW_UNIT` 且当前页已有内容，则**强制换页**，绝不把章节标题或孤零零 1 行留在页底。
   - **防寡妇尾行**：若单章跨页截断后下一页仅剩 1 行尾巴（`totalRowsLeft - takeRows === 1 && takeRows >= 3`），主动少放 1 行让续页至少拥有 2 行视觉体量。
3. **超大章节跨页**：若单章节超过一页容量，自动截断为整行倍数（`takeRows * columns`），剩余曲目在下一页以 `章节名（续）` 续接，右上角显示 `本页数/章总数`。
4. **千曲库性能护栏**：1004 首约 21–24 页，导出界面默认虚拟化/按批渲染预览（或分页器翻看 + 全部打包队列逐页渲染释放内存），避免浏览器同时挂载 24 个大 DOM 节点卡顿。

### 4.2 无依赖纯 JS Store-ZIP 打包工具 (`shared/storeZip.ts`)

PNG 图像本身已使用 Deflate 压缩，二次压缩收益 < 1% 且耗时高。因此**严禁引入 `jszip` 增加前端包体**，使用 ~75 行零依赖纯 JS **ZIP Store (Method 0)** 实现：
- 标准 `CRC-32` 查找表（256 项预计算）。
- 写入每张图片的 Local File Header (`0x04034b50`) + UTF-8 文件名（flag bit 11 = `0x0800`，完美支持中文歌单文件名如 `Ym.土豆-歌单-01.png`）+ 原始 PNG `Uint8Array`。
- 末尾拼接 Central Directory (`0x02014b50`) + End of Central Directory (`0x06054b50`)，输出 `new Blob(parts, { type: 'application/zip' })`。
- **导出交互**：
  - 单页卡片支持直接点击「保存本页 PNG」或「复制图片」。
  - 顶部提供「一键打包全部 N 张 (ZIP)」主按钮，导出时按页串行渲染（每页渲染完毕即释放临时 canvas/blob 引用，带实时进度 `正在绘制第 3 / 8 页…`），同时保留「逐张下载」降级选项以照顾部分移动端内置浏览器对 ZIP 的限制。

---

## 5. 分步实施清单（P0 → P4）与验收标准

### P0：共享契约、纯函数分页与 Store-ZIP（纯 TS，可单测）
- [ ] 新增 `shared/songbookStyles.ts`（类型、列表、安全回落函数）。
- [ ] 新增 `shared/songbookPagination.ts`（3:4 与 16:9 防孤儿分页算法）。
- [ ] 新增 `shared/storeZip.ts`（无依赖 CRC32 + ZIP Store 打包器）。
- [ ] 更新 `src/types.ts`（`SingerProfile.songbookStyle?: SongbookStyle`）与 `worker/profile.ts`（`normalize()` 白名单校验）。
- [ ] 补齐单元测试：验证历史无 `songbookStyle` profile 正常通过、非法风格被 400 拒绝、防孤儿分页不变量（永不出现空标题页尾、所有曲目零丢失零重复）、Store-ZIP 魔数与校验和正确。

### P1：业务解耦与 4 套高定风格落地
- [ ] 抽取 `src/hooks/useSongbookModel.ts`，从 `src/App.tsx` 剥离状态逻辑（保持 URL 路由、OBS 挂件、目录页零回归）。
- [ ] 新增 `src/styles/tokens.ts`、`src/styles/registry.ts` 及 4 套同源风格组件（`Atelier` 同步，`Nocturne`/`Editorial`/`Prism` 懒加载）。
- [ ] 更新 `index.html` 字体加载链接（`fonts.loli.net` 补齐 `ZCOOL XiaoWei` 与 `JetBrains Mono`，严禁 `&text=`）。
- [ ] 支持 `?style=<id>` 临时试穿参数，便于运营与主播直观对比 4 套风格。

### P2：工作台 Studio 风格选择器
- [ ] 更新 `studio/main.tsx`：`Details` 增加 4 套版式卡片选择器，`summarizeChanges()` 记录版式变更，支持草稿恢复与历史快照回滚。
- [ ] 确认 `node scripts/build-studio.mjs` 打包后的内嵌工作台正常渲染 4 套版式预览卡片。

### P3：三模存图引擎 (`PosterExporterModal` v2)
- [ ] 扩展 `shared/tonightCard.ts` 支持 `style?: SongbookStyle`（4 套今夜小卡视觉对齐）。
- [ ] 升级 `src/components/PosterExporterModal.tsx`：
  - 模式 B（完整长图）复用当前风格的 `SongbookHeroFrame` + `SongChapterGrid`；
  - 模式 C（自动分页套图）接入 `paginateSongbook` + 3:4 / 16:9 切换 + 横向多页预览 + 单页保存 + `createStoreZip` 一键打包下载。
- [ ] 针对千曲库（`霖桑koi` 1004 首）验证串行逐页导出内存平稳、无白图/截断。

### P4：构建、自动化测试与视觉回归验收
- [ ] 运行全量门禁命令并通过（零错误、零类型警告）：
  ```bash
  pnpm test
  # 等价于：node scripts/build-studio.mjs && tsc -b && vite build && node scripts/check-dist.mjs && wrangler deploy --dry-run --outdir .wrangler/test && tsx --test tests/worker.test.ts
  ```
- [ ] 实机核验矩阵（4 位真实主播 × 4 套风格 × 3 种导出模式）：
  1. `Ym.土豆`（全免费 376 首、抖音号、无 B 站主页链接）：全免费标签优雅降级，3:4 套图分页完整。
  2. `林粟月sky`（417 通用 + 27 SC、`hideGiftIconsByDefault: true`）：网页与存图默认仅突出 SC 金额，切换完整礼物后实时同步。
  3. `霖桑koi`（1004 首千曲库 + 缺原唱曲目 + 日/英/粤语）：首屏渲染流畅、分页进度稳定、无截断。
  4. `酸奶Moxy_`（混合多档付费 + 新学标 + 缺原唱曲目）：无原唱不留冗余短横线，多档徽章在暗色 `nocturne` 与浅色体系均 ≥ 4.5:1 对比度。
- [ ] `craft-floor.md` 终审复核：零 kicker/eyebrow、零渐变文字、零单侧彩条、零 emoji 图标、真实开源字体全部加载生效。
