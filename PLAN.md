# Pop-up Card → 可分享的贺卡产品 · Plan

> 目标：从"一张 anniversary demo"变成"任何人都能做一张 anniversary / 生日 / 婚礼 3D 立体卡片，并用一个链接发出去"。
> 现状：Vite + TS + three 0.187，单页，config 驱动（`src/config/presets/anniversary.ts`），URL 只能改 `to/from/since/note`。

---

## 0. 已拍板的决定（2026-12-15）

| # | 决定 | 结论 |
|---|------|------|
| D1 | 卡片数据怎么存、怎么分享 | **Supabase**：卡片存 Postgres，分享短链接 `/c/<slug>` |
| D2 | 用户能不能上传自己的图片 | **能，存 Supabase Storage**：照片放进卡里的相框图层 + note 里的相册（§3.4） |
| D3 | 编辑器用什么写 | **vanilla TS**：表单由一份 field schema 生成，不加框架 |
| D4 | 新 occasion 的图层 art 怎么来 | **Codex `image_gen`**：按 README 规格，3:2、`#00ff00` 绿底、金色 = 箔。风格对齐现有 anniversary 图层，不用 portfolio 的 cyan/violet 风格 |
| D5 | 部署 | **Vercel**：静态站 + rewrites + 一个 OG edge function |
| D6 | 用哪个 Supabase project | 新建 `popup-card`，region Singapore（`ap-southeast-1`） |
| D7 | 卡片会不会过期 | 卡片不过期；照片 2 年没人看（`last_viewed_at`）就删（§3.5 清理任务） |
| D8 | 要不要登录 | 不登录；靠 edit link（带 secret token）来改卡（§3.2） |
| D9 | 卡片状态 | 一个 `status` 字段：`draft` / `published` / `removed`，不用 `hidden` 布尔值（§3.1） |
| D10 | 上线顺序 | 先上 P0→P1→P2→P3→P5（landing 简版），完整滚动叙事 P4 放在上线后（§8） |

---

## 1. 页面结构（Vite multi-page）

| 路由 | 文件 | 作用 |
|------|------|------|
| `/` | `index.html` → `src/landing/` | Landing page，GSAP 滚动叙事 |
| `/create/` | `create/index.html` → `src/editor/` | 自定义所有内容 + 实时 3D 预览 + 生成链接 |
| `/card/` | `card/index.html` → `src/main.ts`（现有） | 收卡人看到的完整卡片 |
| `/c/<slug>` | Vercel rewrite → `card/index.html` | 分享出去的短链接：从 Supabase 读卡 |
| `/card/?demo=birthday` | 同上 | Demo：preset + 示范数据（本地，不读 Supabase） |
| `/create/?edit=<slug>#<token>` | 同 `/create/` | 创建者改已发出的卡 |

- 现有 `/?card=…&to=…` 参数继续兼容（`/` 检测到这些参数就 redirect 到 `/card/`），旧链接不坏。
- `vercel.json`：`/c/:slug` → `/card/index.html`；`/api/og` 是 edge function。
- 三个入口共用 `src/core/`：r128 兼容 shim、config、text、scene。

```
src/
  core/three-compat.ts   ColorManagement off + 去 ×π（从 main.ts 抽出，三个入口都 import）
  config/                types, presets/{anniversary,birthday,wedding}.ts, draft.ts
  api/                   supabase client, cards.ts (save/load/update), photos.ts (resize + upload)
  scene/                 现有 + setProgress / dispose / applyDraft
  landing/               main.ts, sections/*.ts, landing.css
  editor/                main.ts, fields.ts (schema), form.ts, preview.ts, share-panel.ts
  main.ts                卡片 viewer（现有）
public/art/{anniversary,birthday,wedding}/
supabase/                migrations/*.sql, functions/{create-card,update-card,sign-upload}/
api/og.ts                Vercel edge function：OG 预览图
```

---

## 2. 数据模型

### 2.1 Occasion 和日期语义

现在只有"since 多少年"。三个场景需要三种算法，新增 `dateMode`：

| occasion | dateMode | 输入日期 | `{counter}` 例子 |
|----------|----------|----------|------------------|
| anniversary | `since` | 在一起的日子 | `5 years together` |
| birthday | `age` | 出生日期（可选只填年龄） | `Happy 30th` / `Turning 30` |
| wedding | `event` | 婚礼日期 | 未到：`See you on 12 June 2027`；已过：`Married 2 years` |

- `text.ts` 加 `ordinal()`（30th）和 `event` 前后分支，全部加 vitest。

### 2.2 CardDraft（用户可编辑的部分）

编辑器不直接改 `CardConfig`，改的是一份小的 **Draft**，再和 preset merge：

```ts
interface CardDraft {
  v: 1;                         // 格式版本，以后迁移用
  preset: 'anniversary' | 'birthday' | 'wedding';
  people: { to: string; from: string };
  date?: string;                // YYYY-MM-DD
  note: string;
  text?: Partial<Pick<CardText, 'headline' | 'subline' | 'coverTitle' | 'noteTitle'>>; // 高级：只开放常改的几个（v1）
  look?: {
    palette?: string;           // 内置配色 id（v1 不开放自定义颜色，防止低对比、破坏画面质感）
    motif?: Motif;
    fonts?: string;             // 内置字体组合 id
    particles?: ParticleShape[];
    candles?: boolean;
  };
  art?: { backdrop?: string; layers?: string[] }; // art library 里的 id，不收任意 URL
  photos?: {
    path: string; w: number; h: number; caption?: string;
    focus?: { x: number; y: number };  // 0–1，裁切时保留的中心点，默认 0.5/0.5
  }[];                          // Supabase Storage path，最多 6 张
  framePhoto?: number;          // 哪张进相框图层（photos 下标），默认 0
}
```

- **为什么 v1 收窄**：每个 `CardText` 字段 + 每个主题颜色都开放，大部分用户用不上，自定义颜色还很容易调出看不清的组合。`CardText` 其他字段和自定义颜色以后按需开放，`v` 字段留了迁移空间。

- `resolveConfig(draft)` = preset ⊕ palette ⊕ draft overrides。
- **校验**（`draft.ts`）：字符串截长、颜色只收 hex、enum 白名单、art 只收 library id、photo path 只收本卡自己的 Storage 前缀。坏数据 → 回退 preset，不白屏。
- 同一份校验在前端和 edge function 里都跑（共享 `draft.ts`，Deno 直接 import TS）。
  - **`draft.ts` 零依赖**：不 import `types.ts`（它会带进 `art/chroma`），enum 白名单在文件里自己定义；文件内 import 都写 `.ts` 扩展名，Deno 才能解析。
  - 加一条 vitest：`draft.ts` 的白名单和 `types.ts` 的 `Motif` / `ParticleShape` 等 enum 一致，防止两边漂移。
- 日期一律按本地年月日拆开（`'2027-06-12'.split('-')`），不用 `new Date('YYYY-MM-DD')`（按 UTC 解析，部分时区会差一天）。

---

## 3. 后端（Supabase）

### 3.1 表

```sql
create table cards (
  slug        text primary key,          -- 10 位 base62，nanoid
  draft       jsonb not null
              check (pg_column_size(draft) <= 32768),  -- CardDraft，≤ 32 KB
  occasion    text not null,             -- 冗余一份给 OG 用
  edit_hash   text not null,             -- sha256(edit token)，明文 token 不入库
  status      text not null default 'draft'
              check (status in ('draft', 'published', 'removed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),  -- 由 trigger 更新
  opened_at   timestamptz,               -- 收卡人第一次打开（给创建者看"已读"）
  last_viewed_at timestamptz             -- 最近一次被打开（照片清理用，D7）
);

create table reports (
  id          bigint generated always as identity primary key,
  slug        text not null references cards(slug) on delete cascade,
  reason      text check (char_length(reason) <= 500),
  created_at  timestamptz not null default now()
);

create table rate_limits (
  ip           text not null,
  bucket       text not null,            -- 'create' | 'upload' | 'report'
  window_start timestamptz not null,     -- 按小时取整
  count        int not null default 0,
  primary key (ip, bucket, window_start)
);
```

- `updated_at` 加 `before update` trigger。
- 三张表都开 RLS，**不写任何 policy**：anon 只能走下面的 RPC，edge function 用 service role。
- RPC 全部 `security definer set search_path = ''`，只 `grant execute` 给 anon。
- 状态流转：`draft` →（点"生成链接"）`published` →（举报后我手动）`removed`。`update-card` 不能改 `status`，所以被下架的卡不能被创建者重新公开。

### 3.2 权限（RLS 全开，anon 不能直接写表）

| 动作 | 走哪里 | 规则 |
|------|--------|------|
| 读卡 | RPC `get_card(slug)` | 只按 slug 取一张，`status = 'published'`；不能 list |
| 标记已打开 | RPC `mark_opened(slug)` | `opened_at` 只在为 null 时写一次；`last_viewed_at` 每次更新（同一天只写一次） |
| 建卡 | Edge function `create-card` | 校验 draft → 生成 slug + token → 返回 `{ slug, token }`，`status = 'draft'` |
| 发出 | Edge function `update-card`（`publish: true`） | 带 token；`draft` → `published` |
| 改卡 | Edge function `update-card` | 带 token，比对 `edit_hash`；不能改 `status`；被删掉的照片同步删 Storage 文件 |
| 传照片 | Edge function `sign-upload` | 带 token；返回 signed upload URL，path 固定 `cards/<slug>/<uuid>.<webp\|jpg>`（扩展名按实际格式） |
| 举报 | Edge function `report-card` → RPC `report_card(slug, reason, ip)` | 写 `reports`；限流；RPC 只给 service role（anon 可以伪造 ip 绕过限流）|

- 流程：创建者点"生成链接"→ 拿到分享链接 `/c/<slug>` 和 edit link `/create/?edit=<slug>#<token>`。token 放 hash，不进服务器日志。edit link 存 localStorage，并提示用户自己收好。
- 照片上传前要先有 slug：第一次加照片时先建卡（`status = 'draft'`），点"生成链接"时转 `published`。
- **创建者自己打开不算"已读"**：viewer 发现 localStorage 里有这张卡的 edit token，或者是"以收卡人身份预览"，就不调 `mark_opened`。
- 限流：`rate_limits` 表，edge function / RPC 里按 `(ip, bucket, 小时)` upsert `count + 1`，超了返回 429。额度：每小时 20 次建卡、60 次上传、10 次举报。IP 取 `x-forwarded-for` 第一段。

### 3.3 Storage

- Bucket `card-photos`：public read（URL 带 uuid，猜不到），写只能用 signed URL。
- 前端上传前先压缩：长边 1600px、WebP q0.8、目标 ≤ 400 KB（超了就降质量再压一次）；bucket 限 2 MB，只收 `image/webp|jpeg`。
  - 用 `createImageBitmap(file, { imageOrientation: 'from-image' })` 读图，处理手机照片的 EXIF 方向。
  - iOS Safari 的 `canvas.toBlob('image/webp')` 可能退回 PNG：压完检查 `blob.type`，不是 WebP 就改用 JPEG q0.85，path 扩展名跟着变。
- 每张照片再存一份缩略图（长边 480px）：相册和相框先用缩略图，点开大图才加载原图。
- **容量预算**：每卡最多 6 × 400 KB ≈ 2.4 MB。Free tier 存储/流量额度 P2 前去 Supabase pricing 页核对，写进这里。
- 照片要能当 three texture 用：Storage 默认有 CORS 头，`crossOrigin = 'anonymous'`。

### 3.4 照片在卡里怎么出现

- **相框图层**：preset 加一个可选 `photo` pop-up 层（拍立得纸框，带一点角度），贴 `framePhoto` 指定的那张（默认第 1 张）。按 `focus` 点 cover 裁切进相框比例，脸不会被切掉。不抠图，所以不走绿幕 keying。
- **Note 相册**：note 对话框底部横向排列所有照片，点开大图。
- 没照片就不显示，现有 preset 不变。

### 3.5 安全 / 滥用

- 每张卡底部有"举报"链接 → `report_card` RPC 写 `reports` 表，我手动看，设 `status = 'removed'` 下架。
- 不做自动内容审核（这版）。
- **清理任务**（`pg_cron` 每天跑一次，或 Vercel cron 调一个 edge function）：
  - `draft` 卡超过 7 天没发出 → 删卡 + 删 `cards/<slug>/` 下所有照片（防止 public bucket 被当图床）
  - `published` 卡 `last_viewed_at`（没有就用 `created_at`）超过 2 年 → 删照片，draft 里的 `photos` 清空，卡保留（D7）
  - `rate_limits` 超过 1 天的行删掉
- Supabase free tier 7 天没请求会暂停 project；上线后要么升级，要么用同一个 Vercel cron 每天 ping。

### 3.6 OG 预览

- `/api/og?slug=…`（Vercel edge，`@vercel/og`）：occasion 配色 + "A card for {to}"。不显示 note 和照片。
- `/c/<slug>` 的 `<meta og:image>` 由 Vercel middleware 注入（爬虫不跑 JS）。
  - middleware 只在 User-Agent 是爬虫（WhatsApp、facebookexternalhit、Twitterbot、Slackbot、TelegramBot…）时查 Supabase 并改 HTML；普通用户直接放行，不增加打开延迟。

---

## 4. Scene 需要的改动（landing 和编辑器都依赖）

| 改动 | 为什么 | 做法 |
|------|--------|------|
| `setProgress(t: 0–1)` + `mode: 'auto' \| 'scrub'` | Landing 滚动时让卡片跟着滚动打开 | 现在 `goal/prog` 是内部动画，scrub 模式下直接由外部写 `prog`，celebrate 在 t 过阈值时触发一次 |
| `layerSpread(t)` | Landing 的"拆解视图"：图层沿 z 轴分开展示 | 每层 group 加 z offset |
| `dispose()` | 编辑器换 preset / landing 换 occasion 要释放 GPU | geometry / material / texture / RT / worker 全部释放 |
| `applyDraft(draft)` 分轻重 | 编辑器实时预览要快 | **轻**：文字、颜色、粒子 → 重画 canvas texture / 改 uniform；**重**：换 art / preset → debounce 300ms 重建，keyed texture 按 src 缓存 |
| `photo` 图层 + 外部 texture | 用户照片进卡 | 新 layer 类型：拍立得纸框 + 照片 texture（`crossOrigin`），不走 keying |
| 渲染暂停 | Landing 卡片滚出视口时不浪费 GPU | IntersectionObserver 控制 render loop |

**约束：** 不动四个 r128 shim。每次改灯光/材质前后都和原 anniversary 截图对比。

### 4.1 中文和长文字

现在 `src/scene/sheets.ts:93` 文字太长就缩字号（最低 12px），不换行；字体组合全是拉丁字体，中文会退回系统字体。

- 加 CJK 字体组合：Noto Serif SC（标题）+ 一款中文手写体（script），自托管子集或 Google Fonts。字体组合 id 里标明支持的文字，编辑器检测到中文就默认选 CJK 组合。
- canvas 文字改成"先换行，再缩字号"：按单词换行，CJK 按字符换行（`Intl.Segmenter`），最多 2 行，最小字号 18px。
- 编辑器里名字、标题字段限长并显示剩余字数（长度写在 `fields.ts` schema 里）。

### 4.2 收卡人打开流程（`/card/`、`/c/<slug>`）

收卡人大多从 WhatsApp / IG 点链接，在 app 内置浏览器里打开：WebGL 慢、可能没有，抠图 worker 也要时间。

| 阶段 | 收卡人看到的 |
|------|--------------|
| 读卡中 | 纸张底色 + "A card for {to}" + 真实进度（数据 → art 抠图 → 字体），不放空白 spinner |
| 准备好 | 合上的卡片 + "点一下打开"；不自动开，让收卡人自己点开 |
| 打开后 | 现有动画；note 是 DOM 对话框，可以选中、复制、读屏 |
| **没 WebGL / 初始化失败** | 静态版卡片：occasion 的 backdrop 图 + DOM 文字（标题、名字、counter）+ note + 相册。不显示报错页 |
| 卡不存在 / 被下架 | 一页纸风格说明："这张卡找不到了"，链接到 `/` |

- 静态版要和 3D 版内容一致，用同一份 `resolveConfig(draft)` 渲染。
- Playwright 用 `--disable-webgl` 跑一遍静态版。

---

## 5. Landing page（frontend-design + GSAP）

实现时先 load `frontend-design` skill，再写代码。

### 5.1 设计方向

- 主题：**"深夜里的纸艺工作室"**——深色背景、纸张纹理、烫金箔、衬线大标题 + 手写体点缀。和卡片本身同一种材质语言，所以 landing 像是卡片的延伸，不是另一个 SaaS 模板。
- 每个 occasion 一个色温：anniversary 酒红 + 金，birthday 暖橙 + 彩纸，wedding 象牙白 + 香槟金。滚动到哪段，GSAP tween 整页 CSS 变量过去。
- 禁止：紫色渐变、玻璃拟态、emoji 标签、千篇一律的 feature grid。

### 5.2 滚动叙事（一个 WebGL canvas 全程 pin 住）

| # | Section | 滚动效果 | GSAP |
|---|---------|----------|------|
| 1 | Hero | 合上的卡片慢慢转；标题逐字从纸里"压印"出来 | `SplitText` + timeline |
| 2 | Open | **滚动 = 打开卡片**：scrub 驱动 `setProgress`，金粉在 100% 时爆开 | `ScrollTrigger` pin + scrub |
| 3 | Anatomy | 图层沿 z 轴拆开，每层旁边出注解（"backdrop / pop-up / foil / glow"），再合回去 | scrub `layerSpread` |
| 4 | Occasions | 横向 pin 滚动：anniversary → birthday → wedding，卡片换 preset，页面换色温 | horizontal pin + `dispose/rebuild` 交叉淡入 |
| 5 | How it works | 三张纸卡叠起：选模板 → 写字 → 发链接 | stacked cards + `Flip` |
| 6 | Demos | 三张 demo 卡**静图**（预渲染 WebP），hover 微微倾斜，点进 `/card/?demo=<id>` 才开 3D（避免同时开多个 WebGL context） | — |
| 7 | CTA | "Make yours" → `/create/` | — |

- 平滑滚动：`ScrollSmoother`（或 Lenis），只在桌面开。
- **`prefers-reduced-motion`**：关 scrub 和 smoother，每段直接显示终态静帧。
- **手机**：canvas DPR 封顶 1.5，粒子数量减半，横向段改竖向。
- **没 WebGL**：每段用预渲染的 WebP 静帧顶上。
- Occasion 切换时预加载下一个 preset 的 art，避免换卡时闪白。

---

## 6. Customize page（`/create/`）

### 6.1 布局

- 桌面：左边表单，右边实时 3D 预览（可拖动、可点"打开"）。
- 手机：全屏表单 + 底部"预览"按钮拉出 sheet。
- Draft 自动存 `localStorage`，刷新不丢。已发出的卡用 edit link 打开时，从 Supabase 读回来。

### 6.2 步骤（同一页，分组折叠）

1. **Occasion**：anniversary / birthday / wedding，或"从 demo 开始"
2. **Names & date**：to、from、日期（按 occasion 显示不同 label）
3. **Note**：手写信内容，显示剩余字数
4. **Photos**：最多 6 张，拖拽排序；点星标选哪张进相框（默认第 1 张）；相框照片可以拖动定位（存 `focus`），预览里同步看到裁切结果；上传时显示进度
5. **Look**：配色（每个 occasion 3–4 套）、motif、字体组合（含 CJK）、粒子形状、蜡烛开关、图层选择
6. **Advanced**（默认折叠）：只有标题、副标题、封面标题、note 标题 4 个文字字段
7. **Send**（见下）

**Send 面板：分享链接和 edit link 不能混**

| | 分享链接 `/c/<slug>` | Edit link |
|---|---|---|
| 位置 | 面板顶部，大卡片 | 面板下方，折叠区"只给你自己" |
| 操作 | 主按钮"发给 TA"（Web Share）、复制、QR code、"以收卡人身份预览" | "发给自己"（Web Share，预填"我的卡片编辑链接，别转发"）、复制 |
| 视觉 | occasion 主色 | 灰底 + 锁图标 + "私人：拿到这个链接的人能改卡，别发给对方" |

- edit link 存 localStorage；用户还没点过"发给自己"或"复制"就要离开页面时，弹一次提醒。
- 同一面板显示"收卡人已打开"状态。

- 表单全部由 `fields.ts` 的 schema 生成（label、类型、默认值、校验、属于轻/重更新），加字段只改一处。
- 发出后再改：点"更新卡片"，同一个链接内容直接变。

---

## 7. Presets & demos

| Preset | 图层 art（每套 backdrop + 3 层） | 粒子 | Motif |
|--------|----------------------------------|------|-------|
| anniversary | 现有：夜空 / 山丘窗光 / 灯树 / 前景 | 金心 + 花瓣 | heart |
| birthday | 黄昏天空 + 气球 / 蛋糕桌 / 彩旗串灯（glow） / 礼物盒前景 | confetti + star | star |
| wedding | 教堂或花园拱门天空 / 花拱 / 灯串 / 花边前景 | 花瓣 + 金色 confetti | circle（可加 `ring`） |

- 图层 art 用 Codex `image_gen` 生成：每张 prompt 写明 3:2、纯 `#00ff00` 绿底、金色部分做箔、纸艺剪纸风格，参考现有 `public/art/anniversary/`。生成后转 WebP，在 `/card/?demo=<id>` 里看抠图边缘，不干净就重生成。
- 每个 preset 自带一份 demo draft（示范名字、日期、note），`/card/?demo=<id>` 打开。
- 可能要加新的 `ParticleShape`（`balloon`、`ring`）和 `GlowPreset`（`candles`）。按需加，不提前做。

---

## 8. Phases

| Phase | 内容 | 完成标准 | 估时 |
|-------|------|----------|------|
| **P0 地基 ✅ 2026-12-15** | MPA 拆分、`core/three-compat.ts`、`dateMode`、scene `setProgress/dispose`、旧参数兼容 | `npm test` 通过；`/card/` 和原 anniversary 截图一致 | 1 天 |
| **P1 新 presets ✅ 2026-12-15** | 生成 birthday + wedding art、写 preset、demo draft、CJK 字体组合 + canvas 文字换行（§4.1） | `/card/?demo=birthday`、`?demo=wedding` 能完整开卡；中文名字和 20 字英文名字都能看清 | 1.5–2.5 天（art 返工次数决定） |
| **P2 后端 ✅ 2026-12-16** | Supabase migration（3 张表、`status`、trigger、RLS、RPC、bucket）、3 个 edge function、`rate_limits`、`CardDraft` 校验、`api/` client、照片压缩（WebP/JPEG fallback + 缩略图）上传、相框图层（`focus` 裁切）、收卡人打开流程 + 静态版 + 找不到页（§4.2） | 建卡 → `/c/<slug>` 能读；`draft`/`removed` 卡读不到、显示找不到页；无 token 改卡被拒；anon 不能 list 表；超限返回 429；iPhone Safari 传的照片方向正确、≤ 400 KB、能显示在卡里；关掉 WebGL 能看到静态版 | 3 天 |
| **P3 编辑器 ✅ 2026-12-16** | schema 表单、实时预览（轻/重更新）、autosave、照片步骤（选相框照片 + 拖动定位）、send 面板（两种链接分开 + 离开提醒）、edit link | 从零做一张带照片的生日卡，手机打开短链接；用 edit link 改完同一链接更新；创建者自己打开不触发"已读" | 2 天 |
| **P5 上线 ✅ 2026-12-16（见下）** | Landing **简版**（hero + demo 静图 + CTA）、Vercel 部署（rewrites、env、OG edge function + 爬虫 middleware）、举报流程、清理任务 + free tier 防暂停、性能、a11y | Lighthouse perf ≥ 85（landing）；WhatsApp 里贴链接有 OG 图；线上全流程通；清理任务在本地跑一遍删对了数据 | 2 天 |
| **P4 Landing 完整版**（上线后） | 7 段滚动叙事、色温切换、reduced-motion、手机、静帧 fallback | 桌面 60fps；手机不卡；Playwright 每段截图 | 3–4 天 |

**P5 实际做法（与上表不同处）：** `@vercel/og` 在这个 ESM 项目里的 Node 函数跑不起来（`Dynamic require of "fs"`），edge 又不支持，所以 OG 图改成按 occasion 预渲染的静态 PNG（`public/og/<occasion>.png`），middleware 只查 occasion，不显示名字/note/照片。清理任务是 Supabase edge function `cleanup`（`x-cleanup-secret` 保护），由 Vercel cron `api/cleanup.ts` 每天 03:17 UTC 调用，同时防 free tier 暂停。
**还没验证：** 真机 iPhone Safari 的照片方向和 WebP→JPEG fallback、WhatsApp 真实预览、Lighthouse、编辑器手机布局、Playwright 回归集。

**顺序：P0 → P1 → P2 → P3 → P5 上线（约 9.5–10.5 天），之后再做 P4（3–4 天）。** 最大风险是 P1 的 art 质量（Codex 生图返工），其次是 P2 的 RLS 写错导致数据外泄（用测试锁住），第三是 P4 在手机上的性能。

---

## 9. 测试

- **vitest**：`text.ts` 三种 dateMode、ordinal、`event` 模式跨时区（`TZ=America/Los_Angeles` 和 `Asia/Kuala_Lumpur` 各跑一次）、draft 校验、`draft.ts` 白名单和 `types.ts` enum 一致、preset merge、照片压缩尺寸和 WebP→JPEG fallback。
- **Supabase**（本地 `supabase start`）：anon 不能 select/insert/update `cards` / `reports` / `rate_limits`；`get_card` 不返回 `draft` 和 `removed` 卡；错 token 改卡 403；`update-card` 改不了 `status`；signed URL 只能写自己 slug 的 path；超限返回 429；清理任务删掉过期 draft 卡和它的照片。
- **Playwright**：
  - landing 每段 scroll 位置截图（桌面 + 手机 viewport）
  - editor 改名字 → 预览文字变；上传照片 → 相框出现；生成链接 → 新 tab 打开 `/c/<slug>` 内容一致
  - 三个 demo 能开卡、没有 console error
  - 关掉 WebGL 打开 `/c/<slug>` → 静态版有标题、note、照片；不存在的 slug → 找不到页
  - Send 面板：主按钮复制出来的是分享链接，不是 edit link
- **视觉回归**：anniversary 和原单文件版本对比截图（保 r128 look）。

---

## 10. 不做（这版）

- 用户上传自己画的绿幕图层（照片只进相框，不当 pop-up 层）
- 自动内容审核
- 账号、付费、模板市场
- 卡片内音乐（之后可以加一个 `audio` 字段）
- 多语言 UI（卡片文字本来就能全改）
