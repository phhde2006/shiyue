# 《视乐（ShiYue）》项目完整交接文档

> **交接日期**：2026-12-15  
> **独立代码仓库**：`https://github.com/phhde2006/shiyue`（本地路径：`c:\Users\smart\Desktop\反重力\shiyue`）  
> **当前分支与基线**：`main` 与 `origin/main` 已同步在提交 `6fed87c`（且已全量同步上线腾讯云 `/shiyue/`；工作区仅留本地文档记录与 3 个超大本地印刷海报中间图）  
> **历史前身仓库**：`https://github.com/phhde2006/html-arena`（本地 `c:\Users\smart\Desktop\反重力\html-arena`，保留擂台赛基线 `v1.0-arena` 及早期交接文档，现已不再作为《视乐》主开发仓）  
> **文档定位**：面向下一位接手开发者 / 新会话 AI 工程师 / 路演负责人的全量工程与运维交接手册。阅读本文即可零上下文丢失接手代码开发、万首云曲库增补、腾讯云与 GitHub 双线发布、共享建议表管理以及路演海报/抖音宣发物料复用。

---

## 1. 项目总览与当前交付状态

### 1.1 一句话定位
**《视乐（ShiYue）》**是一款严格 **`0 <canvas>` / 零第三方前端框架** 的原生 HTML 表单交响工作台与物理黑胶压盘工坊：用 `<radio>`、`<checkbox>`、`<range>`、`<meter>`、`<progress>`、`<details>` 等原生表单控件演奏 18 套真实录音室采样乐器、检索 10,000 首零算力分片云曲库，并将整首歌曲（最长 10 分钟）离线压制为可听、可搓盘、可显微镜检视、可一键分享导出 WAV 的实体物理黑胶。

### 1.2 线上 7×24 访问入口（电脑关机完全可用）

| 通道 | 地址 | 用途与说明 |
| --- | --- | --- |
| **腾讯云国内上海站主入口（主推）** | `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/` | **已印入 4K 路演海报二维码**；中国大陆手机/微信免翻墙直连，自动识别设备分流桌面/手机（腾讯云体验版有效期至 `2027-06-11`） |
| **腾讯云手机端直达** | `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/mobile.html` | 手机竖屏专属 4 标签触屏工作台 |
| **腾讯云桌面强制入口** | `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/index.html?view=desktop` | 手机上强制预览桌面端用 |
| **精简云端共享建议表** | `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/feedback.html` | 直连腾讯云开发 PostgreSQL `public.shiyue_suggestions`，免登录 5 秒填表、点赞 `+1`、导出 Excel CSV |
| **海外 GitHub Pages 镜像** | `https://phhde2006.github.io/shiyue/` | 永久纯静态镜像（国内手机直连易受阻，仅作海外备用） |

### 1.3 已完工并验收的 8 大能力里程碑
1. **双端原生 0-Canvas 前端**：桌面 7 舞台完整版 `index.html` + 手机 4 标签触屏版 `mobile.html` + 根路径同步设备自动路由（完整透传 `?track=xxx` 好友分享参数）。
2. **18 套真实录音室采样乐器 & 动态合奏团**：9 套本地离线打包（`file://` 断网零报错）+ 9 套 FluidR3_GM 云端按需扩展（断网静默回退）；支持 5 首内置精选曲（含完整 4,291 音符《Never Gonna Give You Up》与 1,665 音符《第57次取消发送》）、纯 `.mid/.midi` 上传与免费 MIDI 搜谱导航，每曲固化默认阵容支持「`↺ 一键默认`」。
3. **10,000 首零算力静态分片云曲库（v2）**：覆盖 7 大主流分类、1,549 个 Gzip 预压缩 `.zbin` 分片（原始 277.81 MB 压至 63.21 MB，均包 41.8 KB），完全零数据库与后端算力开销，万级并发不崩。
4. **整曲自适应密纹 LP 物理黑胶工坊（`vinyl/index.html`）**：支持最长 10 分钟 / 18~334 圈自适应密纹压盘、搓盘、倒转、唱头滤波、划痕卡槽、热烤抖晃、40× 光学显微镜。
5. **路演级「黑胶唱片导出交付中心」（`core/vinyl-export-sheet.js`）**：解决手机导出 WAV 找不到文件的痛点——内置现场 `<audio>` 试听、手机端 Web Share API Level 2 一键发微信/存「文件」App、桌面端 `showSaveFilePicker` 自选目录、微信防拦截引导、按机型精准找文件步骤及本次会话「已导出唱片盒」。
6. **品牌黑胶唱片图标 & QQ 交流群（`1140338577`）& 共享建议表格**：全新暖白鎏金黑胶头像 `assets/shiyue-qq-avatar.png`（`1024×1024`）及全套网页 Favicon；双端接入「建议/群」弹窗（`core/community-feedback.js`）+ 42s 温和可关闭提醒胶囊 + 云端实时共享建议表 `feedback.html`。
7. **A2 3:4 真 4K 路演海报**：`poster/shiyue_roadshow_poster_A2_4K.png`（精确 `3600×4800 px`，218 DPI @ A2 3:4）与印刷 JPG，实测 `jsQR` 像素级扫码 100% 命中腾讯云线上主入口。
8. **抖音 9:16 推广成品视频与封面**：完整保存于 D 盘 `D:\Videos\shiyue\`（主成品 `shiyue_douyin_promo_9x16.mp4`、`shiyue_douyin_cover_9x16.png` 及瑞克摇梗图/动图）。

---

## 2. 仓库文件地图与配套外部资产

### 2.1 仓库核心代码与资源（`c:\Users\smart\Desktop\反重力\shiyue\`）

| 路径 | 规模 | 核心职责与修改关注点 |
| --- | --- | --- |
| `index.html` | 317 KB / 9,308 行 | **桌面主入口**：头部同步设备分流路由、7 舞台表单交响厅（0 `<canvas>`）、云曲库搜歌弹层（`/`）、免费找 MIDI 弹层、6 分页指南（`?`/`Esc`）、顶部「建议/群」与黑胶导出联动。 |
| `mobile.html` | 137 KB / 4,126 行 | **手机专属入口**：顶部品牌栏（≤400px 自动隐去副标防 360px 溢出）、底部 4 导航（`交响`/`乐团`/`独奏`/`黑胶`）、搜歌抽屉、随机一首、好友点歌直链横幅、低优先级异步采样加载。 |
| `feedback.html` | 23.6 KB / 748 行 | **精简云端共享建议表**：直连腾讯云开发 PG REST API（`L494–L500` 配置 `ENV_ID` 与 `Publishable Key`），支持免登录 5 秒提交、防连点节流、分类筛选、最新/最热排序、RPC 原子点赞 `+1`、导出带 UTF-8 BOM 的 Excel `.csv`，0 `<canvas>`。 |
| `vinyl/index.html` | 179 KB / 4,804 行 | **独立/嵌入物理黑胶工坊**：支持 `?embed=shiyue`（桌面）与 `?embed=shiyue&mobile=1`（手机竖屏防滚动误触搓盘）；动态 `configureDiscGeometry(turns, sampleRate)` 支撑 18~334 圈密纹；导出 WAV 后通过 `postMessage` 零拷贝移交顶层交付中心。 |
| `core/symphony-audio-engine.js` | 234 KB / 5,875 行 | **双端共享音频内核**：SMF MIDI 二进制解析、离线锁调扒谱、18 套乐器注册表 `INSTRUMENT_CATALOG`、动态乐团推演、`renderVinylMasterPCM()` 整曲离线黑胶母带混缩（≤4 分钟 44.1kHz，4~10 分钟自适应 32kHz）。 |
| `core/symphony-director-pack.js` | 158 KB / 2,476 行 | **双端共享曲谱导演**：5 首内置曲谱（《Never Gonna Give You Up》《第57次取消发送》《卡农》《芯片爵士》《星际折纸》）、免费 MIDI 网站清单 `FREE_MIDI_SOURCES` 与纯 MIDI 拖放引导。 |
| `core/midi-cloud-catalog.js` | 30.5 KB / 814 行 | **万首云曲库前端引擎**：按需懒加载单分类 JSON、中英别名/简繁/歌手/全拼/首字母检索、并发上限 3 限流与弱网重试、双通道 Gzip 解压（原生 `DecompressionStream` + 内置纯 JS RFC 1951 `inflateRaw` 兜底）、O(1) 前缀分享直链定位、24 包内存 LRU + 180 首自动淘汰 IndexedDB 缓存。 |
| `core/vinyl-export-sheet.js` | 37.8 KB / 922 行 | **三端共享黑胶导出交付中心**：挂载 `window.ShiyueVinylExport`，处理 `shiyue:vinyl_exported`、`<audio>` 试听、Web Share Level 2、`showSaveFilePicker`、微信拦截指引、各机型找文件引导、本次会话唱片盒及底部「提建议/进群」顺势引导。 |
| `core/community-feedback.js` | 16.6 KB / 324 行 | **三端共享建议与 QQ 群组件**：挂载 `window.ShiyueCommunity`，渲染弹窗（黑胶头像、共享建议表直达卡、QQ 群 `1140338577` 二维码与一键复制）及体验 42 秒后的可关闭轻量提示胶囊（`localStorage` 记忆关闭状态）。 |
| `catalog/` | 1,557 文件 / ~65.4 MB | 万首云曲库静态数据：`manifest.json`（v2）+ 7 个分类索引 `chunks/*.json` + 1,549 个 Gzip 分片 `packs/*.zbin`。 |
| `samples/` | 118 MP3 + 2 JS 桥接包 | `piano-bank.js`（1.96 MB）与 `ensemble-bank.js`（2.85 MB）挂载至 `window.__SYMPHONY_LOCAL_BANKS__`，实现 `file://` 双击断网零报错；另含原始 MP3 与开源署名 `CREDITS.md`。 |
| `assets/` | 7 文件 | QQ 群高清头像 `shiyue-qq-avatar.png`（`1024×1024`）、多尺寸图标 `shiyue-icon-512/192/64.png`、矢量 Favicon `shiyue-vinyl-icon.svg`、洁净裁剪官方 QQ 群码 `qq-group-qr.jpg`（`640×640`），以及手机端新版顶部播放器样式表 `studio.css`。 |
| `tests/` | 1 测试文件 | `tests/catalog.test.cjs`：Node 原生单元测试（`node --test tests/catalog.test.cjs`），离线校验万首索引/分片一致性、排序翻页、并发复用与断片防污染。 |
| `cloudbase/migrations/` | 1 SQL | `20261214152200_create_shiyue_suggestions.sql`：PG 建议表结构、索引、最小权限 `GRANT` + `RLS`、原子点赞 RPC 与幂等引导数据。 |
| `poster/` | HTML + 4K 图 | `roadshow_poster.html`（3:4 可改字排版源）+ `assets/shiyue_qr.svg`（ECC-H 真矢量二维码）；本地大位图 `shiyue_roadshow_poster_A2_4K.png`、`shiyue_roadshow_poster_A2_4K_print.jpg`、`assets/hero_vinyl_4k.png`、`assets/hero_vinyl_2k_original.jpg`、`assets/gemini_chibi_cutout.png` 留存本地打印用，**勿把超大印刷位图推入 Git**。 |
| `PROJECT_REPORT.md` / `GUIDE.md` / `README.md` | 文档 | 6 节规范工程汇报、玩家使用手册、仓库首页说明。 |

### 2.2 仓库外核心大资产（本地留存，不入 Git）

| 路径 | 内容与用途 |
| --- | --- |
| `D:\MIDI_Curated\` | 从 40 万 MIDI 压缩包白名单安全抽取（过滤 144 个 `.exe`）的 **29 个精品目录 / 33,804 首纯 MIDI 母库**，供后续按点歌许愿随时补歌进 `catalog/`；原始压缩包保留于 `D:\Downloads\40万MIDI素材(有分类目录）.rar`。 |
| `D:\Videos\shiyue\` | 抖音 9:16 宣发成品全套：主视频 `shiyue_douyin_promo_9x16.mp4`（35.6 MB，Breeze TTS `voc_rh6e8hdbraz6` 配音）、竖屏封面 `shiyue_douyin_cover_9x16.png`、字幕 `shiyue_douyin_promo.srt`、双轨稿 `shiyue_promo.dual_script.md`、瑞克摇梗图 `rickroll_gemini_meme.png` / `rickroll_gemini.gif` / `rickroll_gemini_clean.png` 及原始录屏 `raw_assets/`。 |
| `C:\Users\smart\Documents\AI Agent\dual-agent-communication-lab\theater\comics\gemini_chibi_set2_nightsky.png` | 路演海报与抖音视频使用的星空版 Gemini Q 版原画。 |
| `C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\` | **全套构建与回归脚本库**（见 §5）：<br>• `shiyue_catalog/dev_server.js`（本地 5189 Range 预览服）<br>• `shiyue_catalog/build_midi_catalog.py`（万首云曲库清洗/去重/Gzip 分片打包器）<br>• `poster_build/`（`prepare_assets.py`、`refine_gemini.py`、`render_4k_poster.py`）<br>• `icon_build/`（`build_icons_and_qr.py`、`refine_avatar.py`、`verify_community_and_sheet.py`）<br>• `shiyue_douyin/`（抖音视频录屏、Breeze TTS 渲染与 FFmpeg 合成整套脚本）<br>• 顶层 19 个 `verify_*.js` 无头 Chrome CDP 自动化回归脚本。 |

---

## 3. 不可突破的产品红线与已否决方案

### 3.1 六条铁律（任何迭代不得破坏）
1. **严格零 `<canvas>`（主工作台与建议表）**：`index.html`、`mobile.html`、`feedback.html` 必须保持 `document.querySelectorAll('canvas').length === 0`（仅隔离 `iframe` 内的物理黑胶工坊 `vinyl/index.html` 除外）。
2. **三大标志性彩蛋完好**：桌面端纯素颜透视（`X`）、3D 浮雕沙盘（`V`）、活体 DOM 探针（悬停展示原生标签源码）必须兼容一切新增组件与弹层。
3. **双端多视口零意外溢出**：桌面（`1440×900` / `1280×720` / `760×900`）与手机（`390×844` / `360×800`）均需保持 `ox = 0, oy = 0`、顶栏零遮挡、0 报错、0 404。
4. **腾讯云环境绝对隔离红线**：
   - 静态托管**只能部署在子目录 `/shiyue/` 下**，**严禁触碰或覆盖根路径 `/` 既有其他项目**。
   - PostgreSQL 环境 `square-skunk-d0gab3zbhc73fea03` **仅允许操作 `public.shiyue_suggestions` 表与 `public.shiyue_upvote_suggestion` 函数**，**严禁触碰原有 3 张业务表**（`homecoming_stats`、`hometown_guestbook`、`shared_artworks`）。
   - **严禁将任何 `service_role` Key 写入前端代码或提交 Git**；前端仅允许使用只读+受限新增的 `Publishable Key`（`anon` 角色）。
5. **分享直链 ID 永久兼容**：云曲库重打包或扩容时，必须锁定既有 `zh0001`~`zh1768` 等已发布曲目 ID 不漂移，确保外部已发出的 `?track=xxx` 链接永远指向同一首歌。
6. **全局工作约定**：面向用户的交互、文档、汇报一律简体中文；所有新生成的成品视频一律放 `D:\Videos\`；项目迭代前后端完毕须同步更新 `PROJECT_REPORT.md`；本地 Web 改动优先通过 Antigravity 内置浏览器（`browser` 子代理）预览调试。

### 3.2 已明确否决的方案（严禁复原）
- ❌ **60fps 连续长鸣滑音振荡器**（曾引发“蚊子音”）。
- ❌ **单音 Flow Music 上传炼音槽**与 **顶栏 `0 CANVAS` 徽标**（用户已明确移除）。
- ❌ **开放 MP3/WAV/MP4 本地直接上传**：用户已定案收紧为仅支持 `.mid/.midi` 标准乐谱，非 MIDI 文件自动拦截至「找 MIDI」弹层。
- ❌ **旧版示例曲《花海》**（已由《Never Gonna Give You Up》替代首曲位置）。
- ❌ **用数据库直接存 10,000 首 MIDI 或走云函数实时查库**：体验版套餐扛不住路演高并发且易耗尽资源，已由静态 Gzip 分片（`.zbin` + `chunks/*.json`）彻底取代。
- ❌ **重绘腾讯 QQ 官方蓝紫圆点二维码**：必须保留用户原图完整彩色码点与 ≥10% 纯白静区，不可用黑白方块重绘。

---

## 4. 核心子系统架构与运维手册

### 4.1 18 套真实乐器体系
- **9 套本地离线包**（零外网秒开，挂载于 `window.__SYMPHONY_LOCAL_BANKS__`）：`piano`（Salamander C5，独立于 `piano-bank.js`）、`guitar_steel`、`epiano`、`strings`、`violin`、`cello`、`bass_finger`、`drums_acoustic`、`drums_jazz`（后 8 套打包于 `ensemble-bank.js`）。
- **9 套云端按需扩展**（FluidR3_GM，断网静默回退至同家族本地真乐器）：`guitar_nylon`、`guitar_clean`、`bass_acoustic`、`sax`、`flute`、`koto`、`harp`、`celesta`、`brass`；另保留 `synth` 原生合成器作对比。
- **动态合奏团与默认恢复**：加载任意内置曲、上传 `.mid` 或点播云曲库时，由 `SymphonyAudioEngine` 依据 GM Program 0–127 与音轨分布自动决定 4 声部登台乐器，休止缺席声部并固化快照；手动改配器后「`↺ 一键默认`」自动亮起，一键复原。

### 4.2 1.59 万首零算力静态分片云曲库（v2.2，含华语遗珠板块 1/3/4 无损扩容）

| 分类 ID | 前缀 | 名称 | 曲目数 | `.zbin` 包数 | 索引体积 | 代表热搜 |
| --- | :---: | --- | ---: | ---: | ---: | --- |
| `zh_pop`（默认） | `zh` | 华语流行 | 2,152 | 272 | 294.7 KB | 周杰伦、王菲、张学友、刘德华、Beyond、一想到你呀、今天你要嫁给我 |
| `ost_anime` | `ost` | 影视动漫 | 1,625 | 287 | 323.5 KB | 天空之城、宫崎骏、星球大战、柯南、火影、葫芦兄弟、麦兜与鸡 |
| `classical` | `cls` | 古典钢琴 | 3,226 | 440 | 558.1 KB | 卡农、贝多芬、肖邦、莫扎特、舒伯特、致爱丽丝 |
| `game` | `gam` | 经典游戏 | 2,377 | 457 | 548.5 KB | 最终幻想、仙剑、剑侠情缘、马里奥、塞尔达、宝可梦、模拟城市 |
| `west_pop` | `pop` | 欧美爵士 | 5,175 | 865 | 851.2 KB | 迈克尔杰克逊、皇后乐队、披头士、邦乔维、枪花、Jazz |
| `guitar` | `gtr` | 吉他指弹 | 1,013 | 74 | 196.4 KB | 巴赫、塔雷加、索尔、阿尔罕布拉、Romance |
| `folk_world` | `flk` | 民乐童谣 | 324 | 26 | 54.4 KB | 梁祝、百鸟朝凤、苏三起解、平安夜、圣诞、中国国歌、康定情歌 |
| **合计** | — | **7 大分类** | **15,892** | **2,421** | **~2.83 MB（Gzip ~735 KB）** | 总分片 **116.6 MB**（10k 基准 1,549 包 + A/B 863 包 + 华语遗珠 9 包） |

- **增补新歌流程**：将新 `.mid` 放入 `D:\MIDI_Curated_Extra\`（纯白名单解压产物已保留于此）→ 运行增量脚本 `scratch\shiyue_catalog\append_ab_catalog.py`（100% 锁定既有 ID 与既有 `.zbin` 不变）→ 跑 `node --test tests/catalog.test.cjs` → 两步零停机（先 `.zbin`、后索引）上传腾讯云 `/shiyue/` 与推送 GitHub。

### 4.3 腾讯云开发 PostgreSQL 共享建议表运维
- **环境信息**：
  - 腾讯云开发 Env ID：`square-skunk-d0gab3zbhc73fea03`（区域 `ap-shanghai`）
  - 网关 REST 根路径：`https://square-skunk-d0gab3zbhc73fea03.api.tcloudbasegateway.com/v1/rdb/rest`
  - 前端凭据：`feedback.html` 内置 `Publishable Key`（`anon` 角色，有效至 2099 年，受数据库 RLS 强制限制，**无法修改或删除任何记录**）。
- **表结构 (`public.shiyue_suggestions`)**：`id`、`category`（`点歌许愿`/`功能建议`/`问题反馈`/`乐友闲聊`）、`content`（2–200 字）、`nickname`（≤24 字）、`device_hint`、`votes`（默认 1）、`status`（`待查看`/`已采纳`/`已上线`）、`created_at`。
- **安全边界**：
  - 公开允许：`SELECT`、`INSERT`（强制 `votes=1` 且 `status='待查看'`）、执行 `RPC shiyue_upvote_suggestion(p_id bigint)`（`SECURITY DEFINER` 仅原子 `+1`）。
  - 公开拒绝：匿名 `UPDATE` / `DELETE` 直接返回 `401 DATABASE_42501`。
- **路演后查看/审核/标记“已采纳/已上线”或清理垃圾数据**：
  通过 CloudBase CLI（需管理员登录态）直接对 PostgreSQL 执行，或登录腾讯云开发控制台 → PostgreSQL → `public.shiyue_suggestions` 操作：
  ```powershell
  # 查看最新 30 条建议（含点歌许愿与票数）
  tcb db pg sql -e square-skunk-d0gab3zbhc73fea03 "SELECT id, category, votes, status, nickname, content, created_at FROM public.shiyue_suggestions ORDER BY votes DESC, created_at DESC LIMIT 30;"

  # 将某条建议标记为“已上线”（示例 id = 5）
  tcb db pg sql -e square-skunk-d0gab3zbhc73fea03 "UPDATE public.shiyue_suggestions SET status = '已上线' WHERE id = 5;"
  ```
  > 如后续要修改表结构，务必在 `shiyue/cloudbase/migrations/` 新增时间戳 `.sql` 文件后用非交互命令 `tcb db pg migration up -e square-skunk-d0gab3zbhc73fea03 --yes` 推送，严禁手改线上表导致迁移飘移。

### 4.4 路演海报改字与重导出指南
如需补充展位号、日期、作者署名或改文案，**无需重画 AI 底图**：
1. 直接编辑 `shiyue/poster/roadshow_poster.html` 中的文字节点；
2. 本地浏览器打开 `http://127.0.0.1:5189/poster/roadshow_poster.html` 实时预览（平时直接用本机系统字体，0 404、严格 3:4 居中）；
3. 运行 2× DPR 4K 渲染导出脚本：
   ```powershell
   python "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\poster_build\render_4k_poster.py"
   ```
   输出将自动刷新 `shiyue/poster/shiyue_roadshow_poster_A2_4K.png`（`3600×4800` 无损）与 `shiyue_roadshow_poster_A2_4K_print.jpg`（印刷版），并顺带核验二维码像素解码。

---

## 5. 本地开发、自动化回归与发布 SOP（Windows PowerShell 5.1）

### 5.1 启动本地预览服务（支持 HTTP Range 与 `.zbin`）
> 注：云曲库（`catalog/`）需 HTTP 服务访问；单纯双击 `index.html` 可直接体验全部内置曲、9 套离线真采样、独奏与黑胶。
```powershell
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\shiyue_catalog\dev_server.js"
# 启动后访问：
# 桌面版：http://127.0.0.1:5189/index.html?view=desktop
# 手机版：http://127.0.0.1:5189/mobile.html
# 建议表：http://127.0.0.1:5189/feedback.html
# 黑胶台：http://127.0.0.1:5189/vinyl/index.html
# 路演海报：http://127.0.0.1:5189/poster/roadshow_poster.html
```

### 5.2 核心自动化回归验收命令
改动对应模块后，在 `5189` 预览服务运行状态下执行相应验收脚本（全部需退出码 `0`、`0 <canvas>`、`ox=0, oy=0`、0 报错）：

```powershell
# 1. 社区建议弹窗、黑胶项目图标与云端共享建议表双端全回归 (TC-COMM1)
python "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\icon_build\verify_community_and_sheet.py"

# 2. 黑胶唱片导出交付中心多机型/微信/桌面全回归 (TC-VE1)
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\verify_vinyl_export_sheet.js"

# 3. 万首 7 大分类云曲库、双通道 Gzip 解压与 O(1) 分享直链回归 (TC-10K-1~3)
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\verify_shiyue_cloud_10k.js"

# 4. 整曲长时密纹 LP 黑胶压盘与 WAV 导出回归 (TC-V1)
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\verify_shiyue_long_vinyl.js"

# 5. 桌面核心舞台、9 套离线乐器与基础多视口回归 (TC-S1~S5)
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\verify_shiyue_standalone.js"

# 6. 腾讯云公网万首曲库端到端验活 (TC-10K-5)
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\verify_online_10k.js"
```

### 5.3 腾讯云开发国内站增量部署 SOP（严守 `/shiyue/` 子目录）
> **切记**：不要把 `poster/` 超大印刷位图、`.git/`、`.edgeone/`、`.env`、`cloudbase/` 传到静态托管！单文件或少量修改推荐逐文件上传，批量修改先组装干净暂存目录再上传：

```powershell
# 示例：单文件增量更新到腾讯云 /shiyue/ 子目录（严禁传到根路径 /）
tcb hosting deploy "c:\Users\smart\Desktop\反重力\shiyue\index.html" "/shiyue/index.html" -e square-skunk-d0gab3zbhc73fea03
tcb hosting deploy "c:\Users\smart\Desktop\反重力\shiyue\mobile.html" "/shiyue/mobile.html" -e square-skunk-d0gab3zbhc73fea03
tcb hosting deploy "c:\Users\smart\Desktop\反重力\shiyue\feedback.html" "/shiyue/feedback.html" -e square-skunk-d0gab3zbhc73fea03

# 上传完毕务必做公网 HTTPS 200 验活
@('index.html','mobile.html','feedback.html','core/community-feedback.js','assets/shiyue-icon-192.png') | ForEach-Object {
  $u = "https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/$_"
  $r = Invoke-WebRequest -Uri $u -Method Head -UseBasicParsing -TimeoutSec 15
  "$($r.StatusCode)  $_"
}
```

### 5.4 GitHub 同步与安全回滚 SOP
> **重要边界警告**：父目录 `c:\Users\smart\Desktop\反重力` 挂载了无关仓库 `phhde2006/FlowProperty`！执行任何 Git 命令前**必须** `Set-Location "c:\Users\smart\Desktop\反重力\shiyue"` 或加 `-C`，并精确指定 `git add` 文件，**切勿盲目 `git add -A` 把超大印刷海报图片塞入仓库**。

```powershell
Set-Location "c:\Users\smart\Desktop\反重力\shiyue"
git status -sb
# 仅精确暂存源码与文档（绝不提交 poster/*.jpg、poster/assets/gemini_chibi_cutout.png、hero_vinyl_2k_original.jpg 等本地印刷图）
git add <改动文件列表> PROJECT_REPORT.md
git commit -m "feat: <简要说明>"
git push origin main

# 如需安全回滚某次提交（保留审计历史，不强推）：
git revert <commit-hash>
git push origin main
```

---

## 6. 历史踩坑与避雷清单（接手必读）

| # | 坑点 | 根因与正确规避方式 |
| :---: | --- | --- |
| 1 | **PowerShell 5.1 语法报错** | 本机默认是 Windows PowerShell 5.1：不支持 `&&` / `||`（用 `;`）；不支持 POSIX `head`/`tail`/`grep`/`rm -rf`；单行 `node -e` 会吞转义引号，复杂脚本请用独立 `.js` 或 Here-String `@' ... '@ \| node`。 |
| 2 | **父目录仓库串仓** | `c:\Users\smart\Desktop\反重力` 自身是另一项目仓库；所有 `shiyue` 的 Git 操作必须先进入 `c:\Users\smart\Desktop\反重力\shiyue`。 |
| 3 | **腾讯云体验版 `tcb cors add` 报错** | 体验版套餐不支持 `tcb cors add` 新增跨域白名单（返回 `[CreateAuthDomain] 当前套餐无法执行此操作`）；无需担心，默认托管域名 `square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com` 与当前 `api.tcloudbasegateway.com` REST 接口已实测正常放行 200/201/204。 |
| 4 | **`tcb db pg migration new` 交互卡死** | 非 TTY 终端运行 `migration new` 会阻塞等待输入；新建迁移请直接按 `YYYYMMDDHHMMSS_desc.sql` 命名手工写入 `cloudbase/migrations/`，再执行 `tcb db pg migration up -e square-skunk-d0gab3zbhc73fea03 --yes`。 |
| 5 | **手机微信/iOS 静音无声** | 手机浏览器强制用户点击手势同步触发 `AudioContext.resume()`；点播云曲库时必须在 `click` 同步栈内先解锁音频，再异步拉取 `.zbin` 分片（`midi-cloud-catalog.js` 与 `mobile.html` 已按此实现，切勿改为 `await` 之后才解锁）。 |
| 6 | **微信内置浏览器直接下载 WAV 被吞** | 微信 WebView 默认拦截 `<a download>`；绝不可只靠 `a.click()`，务必继续通过 `ShiyueVinylExport` 走微信防拦截指引 + 试听 + 复制链接去系统浏览器（或系统浏览器下 Web Share Level 2）。 |
| 7 | **老旧 iOS 15 缺少 `DecompressionStream`** | `.zbin` 是 Gzip 预压缩包，保留 `core/midi-cloud-catalog.js` 内置的纯 JS RFC 1951 `inflateRaw` 兜底通道，切勿误删。 |
| 8 | **手机端 360px 窄屏顶栏溢出** | `mobile.html` 在 `@media (max-width: 400px)` 隐藏 `.brand-tag` 副标为「进群」与「声音」按钮腾出空间，新增顶栏元素后必须在 `360×800` 复测 `ox=0`。 |
| 9 | **4K 海报预览被 Flex 压扁与字体 404** | `poster/roadshow_poster.html` 必须保留 `.preview-shell` 与 `.poster { flex-shrink: 0 }` 锁死 3:4；`/__local_fonts__/` 仅在 `?export=1` 由 `render_4k_poster.py` 动态注入，普通预览直接走本地系统字体。 |
| 10 | **Google Flow 沙箱禁止上传垫图** | 如后续再次用 Google Flow（Nano Banana 3）出衍生海报，禁止尝试绕过 `setInputFiles` 限制；沿用「Banana 3 纯文生图生成无人物/无文字底图 + 本地精准透明抠图融合 + 矢量排版」流水线效果反而更干净。 |

---

## 7. 路演前准备与后续演进建议（Next Steps）

### 7.1 路演现场前快速 Checklist
- [ ] 打印 `shiyue/poster/shiyue_roadshow_poster_A2_4K.png`（或 `shiyue_roadshow_poster_A2_4K_print.jpg`），用自己的手机**微信与系统相机各扫一次实体打印稿二维码**确认直开腾讯云页面。
- [ ] 把 `shiyue/assets/shiyue-qq-avatar.png` 设置为 QQ 群 `1140338577` 群头像，并在群公告置顶腾讯云体验链接与共享建议表链接。
- [ ] 提前确认路演现场手机/平板连接音箱或外放正常，桌面演示机建议提前打开 `index.html` 点一次播放激活音频并体验一遍「搜歌 → 压黑胶 → 导出交付中心 → 建议/群」。

### 7.2 后续可按需推进的功能方向（按用户指令启动）
1. **路演后运营闭环**：从 `public.shiyue_suggestions` 导出高票「点歌许愿」清单，从 `D:\MIDI_Curated\`（33,804 首）精准挑选热门曲目打包上新，并将对应建议状态更新为「已上线」。
2. **宣发物料衍生**：基于 `poster/roadshow_poster.html` 补充路演展位号/时间，或衍生 9:16 手机转发长图 / 易拉宝版本。
3. **体验升级**：绑定自定义短域名至腾讯云静态托管（让分享链接与海报印刷链接更简短好记）；或在体验版到期前（`2027-06-11`）评估续期/迁移策略。

---

## 8. 配套文档快速索引

- 项目技术汇报（架构图 / 完整调用链 / `TC-S1`~`TC-COMM1` 全量测试记录 / 修改历史）：[PROJECT_REPORT.md](./PROJECT_REPORT.md)
- 面向玩家的使用手册：[GUIDE.md](./GUIDE.md)
- 仓库首页简介：[README.md](./README.md)
- 开源音频采样许可归属：[samples/CREDITS.md](./samples/CREDITS.md)
- PostgreSQL 建议表迁移脚本：[20261214152200_create_shiyue_suggestions.sql](./cloudbase/migrations/20261214152200_create_shiyue_suggestions.sql)
- 历史擂台赛早期交接档（仅作溯源参考）：`../html-arena/HANDOVER.md`
