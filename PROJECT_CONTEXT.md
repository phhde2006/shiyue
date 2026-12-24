# 项目长期背景文档（PROJECT_CONTEXT）

> 本文档记录跨迭代长期有效的项目信息。每次大更新后仅增量补充或修正变更部分，不记录临时聊天细节。  
> **仓库根目录**：`c:\Users\smart\Desktop\反重力\shiyue`（独立 Git 仓库 `https://github.com/phhde2006/shiyue`）  
> **最后同步基线**：2026-12-16（业务 Commit `a4a1f75` · 双端、手机端白瓷 8 色彩虹四组件、音频内核 `?v=20261216.1` 与 16,795 首云曲库均已上线腾讯云上海站 `/shiyue/`）

---

## 1. 项目架构

**《视乐（ShiYue）》**是一款严格 `0 <canvas>`（主工作台与建议表零 `<canvas>`）、零第三方前端构建框架的纯静态原生 HTML 表单交响工作台与物理黑胶压盘工坊：用 `<radio>`、`<checkbox>`、`<range>`、`<meter>`、`<progress>`、`<details>` 等原生表单控件演奏 18 套真实录音室采样乐器、检索零算力静态分片云曲库，并将整首歌曲（最长 10 分钟）离线压制为可听、可搓盘、可导出 WAV 的物理黑胶唱片。

```mermaid
flowchart LR
  subgraph Client["纯静态前端（双端入口 + 共享内核）"]
    IDX["index.html\n桌面 7 舞台交响厅 (0 canvas)"]
    MOB["mobile.html + assets/studio.css?v=4\n手机 4 标签工作台 (0 canvas)"]
    FB["feedback.html\n共享建议与闲聊表 (0 canvas)"]
    VNL["vinyl/index.html\n隔离 iframe 物理黑胶工坊"]
    ENG["core/symphony-audio-engine.js?v=20261216.1\nWeb Audio / SMF 解析 / 18 乐器 / 分轨音量 / DJ扫频 / 离线母带"]
    DIR["core/symphony-director-pack.js\n5 首内置曲谱 & 免费 MIDI 引导"]
    CATJS["core/midi-cloud-catalog.js?v=20261215.2\n懒加载 / 双通道 Gzip 解压 / LRU+IDB"]
    EXP["core/vinyl-export-sheet.js\nWAV 导出交付中心 (Web Share/Picker)"]
    COMM["core/community-feedback.js\n交流弹窗 / QQ 群 1140338577"]
  end

  subgraph StaticData["零算力静态资产（CDN / 静态托管）"]
    SMP["samples/\n9 套离线本地真乐器桥接包 + 原始 MP3"]
    CAT["catalog/\nmanifest.json + 7 chunks/*.json + 2,690 packs/*.zbin"]
    AST["assets/\n黑胶图标 / QQ 群码 / 冰霜光学 WebP 纹理 / studio.css"]
    CDN["FluidR3_GM 云端按需扩展 9 套乐器\n(断网静默回退本地同族乐器)"]
  end

  subgraph CloudBase["腾讯云开发 ap-shanghai (square-skunk-d0gab3zbhc73fea03)"]
    HOST["静态网站托管子目录 /shiyue/\n(严禁触碰根路径 /)"]
    PG["PostgreSQL REST + RLS\n仅操作 public.shiyue_suggestions /\nshiyue_suggestion_comments / shiyue_admins\n及 shiyue_* 安全 RPC"]
  end

  IDX & MOB --> ENG & DIR & CATJS & EXP & COMM
  IDX & MOB -. "postMessage (隔离 iframe)" .-> VNL
  VNL --> EXP
  ENG --> SMP
  ENG -. "按需拉取/断网回退" .-> CDN
  CATJS --> CAT
  FB --> PG
  Client & StaticData --> HOST
```

### 线上 7×24 访问入口
- **腾讯云国内上海站主入口（主推，已印入 4K 路演海报二维码）**：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/`（体验版托管有效期至 `2027-06-11`，自动按 UA 分流桌面/手机并透传 `?track=xxx`）
- **腾讯云手机端直达**：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/mobile.html`
- **腾讯云桌面强制入口**：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/index.html?view=desktop`
- **云端共享建议与闲聊表（免登录直达）**：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/feedback.html`
- **海外 GitHub Pages 镜像**：`https://phhde2006.github.io/shiyue/`

---

## 2. 技术栈

| 层次 | 技术 / 框架 / 工具 | 版本（以本机实测为准） | 用途说明 |
|---|---|---|---|
| 前端 / UI | 原生 HTML5 / CSS3 / Vanilla ES JS（无打包器、无 React/Vue） | 浏览器标准 | 严格 `0 <canvas>` 主工作台；纯原生表单控件发声与动画；物理黑胶隔离于 `iframe` |
| 音频引擎 | Web Audio API + 自研 SMF MIDI 解析器 + 18 套真乐器采样 | 浏览器标准 | 9 套本地 Base64 JS 桥接包（离线可用）+ 9 套 FluidR3_GM 云扩展（断网自动回退）+ 四声部 `0%–150%` 实时分轨增益 |
| 云曲库压缩与缓存 | 静态 JSON 分块 + Gzip `.zbin` + `DecompressionStream` / 纯 JS RFC 1951 `inflateRaw` + IndexedDB | Manifest `v2` | 零算力万级并发曲库；内存 24 包 LRU + IndexedDB 180 首自动淘汰 |
| 数据存储（建议表） | 腾讯云开发 CloudBase PostgreSQL + PostgREST 风格网关 + RLS + RPC | CloudBase `ap-shanghai` | 存储用户点歌许愿、功能建议、问题反馈与乐友闲聊，前端仅用 `anon` 角色 `Publishable Key` |
| 离线脚本 / 测试与真机验证 | Node.js（`node --test` 原生测试运行器）+ Python + Android Studio Emulator (`TianBangBang_API35`) | Node `v24.16.0` / Python `3.14.0` / Android 15 (API 35) | 离线曲库完整性单元测试、MIDI Append-Only 打包、本地 `5189` 预览与真机触摸手势验收 |
| 部署运维工具 | Tencent CloudBase CLI (`tcb`) + Git / GitHub | CloudBase CLI `3.10.0` | `/shiyue/` 子目录静态部署、PG SQL 版本化迁移、GitHub 源码同步 |

---

## 3. 核心模块

- **桌面端主工作台**（路径：`index.html`，12,923 行 / 444,359 B）
  - 职责：头部同步设备分流路由、7 舞台原生表单交响厅（表单交响/滑块磁流/单选示波/复选光影/仪表浮雕/折叠虹膜/黑胶压盘）、`A4` 暖杏香槟米冰霜压花播放横幅、`B3-1` 柑橘汽水橙烤漆立体「搜歌」键帽、`C2` 极简书名号舞台图例、`D3` 浅滩泳池 × 奶油白浮圈无阻尼划水导航、左侧 6 卡 `S3` 六味强化冰霜（含 4 张声部 `M1` 磨砂白直滑舱 + 增强四色动态碎沙冰 + 第 5 张 `D1` 1:1 等高三层折纸与 4 拍指示灯 + 第 6 张实况卡）、右侧第 1 象限保持原版 `12×6` 和弦鼓点灯阵与 `C~B` 音阶条、第 2 象限单选示波 4 法则、第 3 象限 10×6 滑块磁流 4 法则融合放歌态 DJ 共振滤波扫频/声像摆动与高穿透贝斯即兴、第 4 象限经典 24 根竖排原生三色 `<meter>` 频谱峡谷（悬停 `+7dB` 聚焦 + 点击单柱敲鼓起浪）、云曲库弹层（`/`）、免费找 MIDI 引导、6 分页使用指南（`?`/`Esc`）及素颜（`X`）/ 3D（`V`）/ 探针彩蛋。
  - 对外接口 / 入口：`index.html`、`index.html?view=desktop`、`index.html?track=<id>`。
  - 关键依赖：`core/symphony-audio-engine.js?v=20261216.1`、`core/midi-cloud-catalog.js?v=20261215.2`、其余 `core/*.js`、`samples/{piano,ensemble}-bank.js`、`assets/frosted-{bump,valley,spec}.webp`、`vinyl/index.html`、`catalog/manifest.json`。

- **手机端专属工作台**（路径：`mobile.html`，5,984 行 / 209,049 B；样式覆盖：`assets/studio.css`，292 行 / 9,896 B）
  - 职责：竖屏 4 标签触屏工作台（底部 `D3` 浅滩泳池浮圈导航 `#m-tabbar`：`交响` / `乐团` / `独奏` / `黑胶`，支持触屏无阻尼甩滑与轻点切页）、顶栏 `A4` 冰霜播放卡与 `B3-1` 柑橘汽水橙「搜歌」键帽、顶栏「交流」入口、「交响」四大音乐组件「方案 A · 白瓷画廊 × 8 色彩虹原味」（纯白瓷卡 + 旋律/贝斯精密虚线内框 + 声部色点胶囊 + 电脑同源 `.t-0`~`.t-7` 8 色全光谱 + 全览 2×2 原地直接触控互动不跳转：旋律划动改波表加花/和弦点划锁调与底行打鼓/贝斯放歌原地触发 DJ 扫频与紫光场及穿透即兴/架子鼓原地按住 `+7dB` 聚焦敲鼓起浪；顶部标签按需手动切单声部大触控板）、「乐团」Tab 4 张无接缝 `S3` 强化冰霜声部卡（严格 `flex-shrink: 0` 零裁切 + `M1` 44px 宽域直滑舱 + 横纵手势智能判别与 280ms 防误调护盾 + 四色动态碎沙冰 + 轻点百分比一键归 `100%`）、搜歌抽屉、随机一首、好友点歌直链横幅及低优先级异步采样加载。
  - 对外接口 / 入口：`mobile.html`、`mobile.html?track=<id>`。
  - 关键依赖：`assets/studio.css?v=4`、`core/symphony-audio-engine.js?v=20261216.1`、`core/midi-cloud-catalog.js?v=20261215.2`、其余 `core/*.js`、`assets/frosted-*.webp`、`samples/*`、`vinyl/index.html?embed=shiyue&mobile=1`。

- **双端共享音频内核**（路径：`core/symphony-audio-engine.js`，6,070 行 / 237,851 B）
  - 职责：标准 MIDI（SMF）二进制解析、离线锁调扒谱、18 套真实采样乐器注册表 `INSTRUMENT_CATALOG`、四声部 `0%–150%` 实时分轨增益控制（`setStemVolume` / `getStemVolume` / `resetStemVolumes`）、DJ 总线低通共振扫频与立体声像摆动（`setDjFilter`: `180Hz–14.5kHz`、`Q 1.8–13.0`、`pan ±78%`）、24 频段 `+7dB` 聚焦滤波器（`setFocusBand`）、放歌合奏态高八度清脆挑弦泛音贝斯即兴穿透（`triggerImprovisation('bass')`）、按 GM Program 自动推演 4 声部动态乐团与默认阵容快照（支持「`↺ 还原`」）、`renderVinylMasterPCM()` 整曲离线母带混缩（≤4 分钟 44.1kHz，4–10 分钟自适应 32kHz，同步读取分轨音量）。
  - 对外接口 / 入口：挂载 `window.SymphonyAudioEngine`。

- **内置曲谱导演**（路径：`core/symphony-director-pack.js`，2,283 行 / 155,637 B）
  - 职责：5 首内置精选曲（《Never Gonna Give You Up》《第57次取消发送》《卡农》《芯片爵士》《星际折纸》）、免费 MIDI 搜谱网站列表 `FREE_MIDI_SOURCES` 与纯 MIDI 拖放引导。

- **零算力静态分片云曲库引擎**（路径：`core/midi-cloud-catalog.js`，857 行 / 35,425 B；数据目录：`catalog/`）
  - 职责：单分类按需懒加载、中英别名/简繁/歌手/全拼/首字母检索、按时长/音符数排序与分页、过期响应丢弃、并发上限 3 限流与弱网重试、双通道 Gzip 解压（原生 `DecompressionStream('gzip')` + 内置纯 JS RFC 1951 `inflateRaw` 兜底）、O(1) 前缀分享直链定位（`zh/ost/cls/gam/pop/gtr/flk`）、24 包内存 LRU + 180 首自动淘汰 IndexedDB 缓存。
  - 当前本地与腾讯云线上一致数据规模（`catalog/manifest.json`，`2026-12-15T21:52:45+08:00`）：**7 大分类、16,795 首曲目、2,690 个 Gzip `.zbin` 分片（135.95 MB）**。

- **物理黑胶压盘工坊**（路径：`vinyl/index.html`，4,421 行 / 177,631 B）
  - 职责：独立或 `iframe` 嵌入运行（`?embed=shiyue` / `?embed=shiyue&mobile=1`），支持最长 10 分钟 / 18–334 圈自适应密纹压盘、搓盘、倒转、唱头滤波、划痕卡槽、热烤抖晃、40× 显微镜；导出 WAV 后通过 `postMessage` 移交顶层交付中心。**本模块是全站唯一允许包含 `<canvas>` 的隔离页面。**

- **路演级黑胶导出交付中心**（路径：`core/vinyl-export-sheet.js`，859 行 / 32,401 B）
  - 职责：挂载 `window.ShiyueVinylExport`，处理 `shiyue:vinyl_exported`，提供 `<audio>` 现场试听、手机 Web Share API Level 2 分享、桌面 `showSaveFilePicker`、微信防拦截引导、各机型找文件步骤及本次会话「已导出唱片盒」。

- **社区建议与 QQ 群组件 + 云端共享建议与答复表**（路径：`core/community-feedback.js`，294 行 / 16,313 B；`feedback.html`，2,037 行 / 66,053 B；迁移脚本：`cloudbase/migrations/`）
  - 职责：黑胶品牌头像、QQ 交流群 `1140338577` 二维码与一键复制、42s 温和轻提醒胶囊；`feedback.html` 直连腾讯云开发 PG REST API，支持免登录提交（`点歌许愿`/`功能建议`/`问题反馈`/`乐友闲聊` 4 栏目）、分类筛选、RPC 原子点赞 `+1`、免登录楼中楼评论与默认置顶答复摘要、`shiyue_author` 作者登录（`/auth/v1/token` + `refresh_token` 续期 + `shiyue_admins` 白名单校验）发表金色官方答复/快捷改状态（`待查看`/`已回复`/`已采纳`/`已上线`）/行内二步确认删评论，以及带 UTF-8 BOM 的 Excel CSV 导出（含评论数与作者最新答复）。

- **离线曲库单元测试**（路径：`tests/catalog.test.cjs`，88 行 / 3,967 B）
  - 职责：纯 Node 原生只读测试（无需联网/无外部依赖），全量校验 `manifest.json`、7 个 `chunks/*.json` 与全部 2,690 个 `.zbin` 分片的 ID 唯一性、切片偏移长度、MIDI `MThd` 文件头、搜索排序翻页一致性、并发复用、失败重试与截断分片防缓存污染。

---

## 4. 目录结构

```text
c:\Users\smart\Desktop\反重力\shiyue\
├── index.html                    # 桌面端 7 舞台交响厅主入口（12,923 行 / 444,359 B，0 <canvas>）
├── mobile.html                   # 手机端 4 标签触屏工作台入口（5,984 行 / 209,049 B，0 <canvas>）
├── feedback.html                 # 精简云端共享建议、评论与作者答复表（2,037 行 / 66,053 B，0 <canvas>）
├── vinyl/
│   └── index.html                # 隔离 iframe 物理黑胶压盘工坊（4,421 行 / 177,631 B，唯一含 <canvas>）
├── core/                         # 三端共享前端内核模块
│   ├── symphony-audio-engine.js  # Web Audio 合成/18 乐器采样/SMF 解析/分轨音量/离线母带
│   ├── symphony-director-pack.js # 5 首内置曲谱与免费 MIDI 源清单
│   ├── midi-cloud-catalog.js     # 零算力分片云曲库前端引擎
│   ├── vinyl-export-sheet.js     # 路演级黑胶 WAV 导出交付中心
│   └── community-feedback.js     # QQ 群 1140338577 与交流弹窗
├── assets/                       # 品牌图标、样式与轻量光学纹理
│   ├── studio.css                # 手机端 A4 冰霜播放器与 B3-1 键帽样式表（?v=4）
│   ├── frosted-bump.webp         # 冰霜锤纹高度压花纹理（52.3 KB）
│   ├── frosted-valley.webp       # 冰霜压花暗谷纹理（41.9 KB）
│   ├── frosted-spec.webp         # 冰霜压花高光纹理（52.7 KB）
│   ├── shiyue-qq-avatar.png      # 1024×1024 暖白鎏金黑胶头像
│   ├── shiyue-icon-{512,192,64}.png & shiyue-vinyl-icon.svg
│   └── qq-group-qr.jpg           # 洁净保留原彩码点的 QQ 群二维码
├── catalog/                      # 零算力静态分片云曲库（本地与线上均 16,795 首 / 2,690 包）
│   ├── manifest.json             # 分类清单、热搜词、前缀映射与总数元数据（v2）
│   ├── chunks/*.json             # 7 个分类元数据索引（zh_pop/ost_anime/classical/game/west_pop/guitar/folk_world）
│   └── packs/*.zbin              # 2,690 个 Gzip 预压缩 MIDI 分片（总计 135.95 MB）
├── samples/                      # 9 套离线真采样 JS 桥接包（piano/ensemble-bank.js）+ 120 文件 & CREDITS.md
├── tests/
│   └── catalog.test.cjs          # Node 原生离线单元测试（5 项核心校验）
├── cloudbase/
│   └── migrations/               # PostgreSQL 版本化 SQL 迁移（建表 + 「乐友闲聊」约束扩展）
├── poster/                       # A2 3:4 4K 路演海报排版源 roadshow_poster.html（大位图已 .gitignore）
├── packaging/                    # Windows 单文件 WebView2 (.exe) 与 Android 原生 WebView (.apk) 打包源码与脚本
│   ├── windows/                  # Program.cs / app.manifest / res/shiyue.ico / build_windows.ps1（lib/ 已 .gitignore）
│   └── android/                  # AndroidManifest.xml / src/com/shiyue/app/MainActivity.java / res/ / build_android.ps1
├── PROJECT_REPORT.md             # 面向用户的 6 节规范工程汇报文档
├── HANDOVER.md                   # 历史运维与路演交接手册（停留在 15,892 基线，只读参考）
├── PROJECT_CONTEXT.md            # 本文件：长期项目架构与约束手册
├── HANDOFF.md                    # 本轮即时交接快照
├── TODO.md                       # 优先级任务清单与完成标准
├── GUIDE.md / README.md          # 玩家使用手册与仓库说明
└── .gitignore / .nojekyll        # 屏蔽 .env、.edgeone/ 与 5 张超大印刷海报位图
```

### 仓库外关联本地资产（不入 Git）
- `D:\MIDI_Curated\`（33,804 首）与 `D:\MIDI_Curated_Extra\`：白名单安全解压（0 `.exe`）的纯 MIDI 母库。
- `D:\Videos\shiyue\`：抖音 9:16 宣发成品视频（`shiyue_douyin_promo_9x16.mp4`）、封面与瑞克摇梗图。
- `D:\Releases\shiyue\`：可分发客户端成品（`视乐_Windows.exe` 1.30 MB 单文件桌面程序、`视乐_Android.apk` 337 KB `v2.1.0` 正式签名安卓包及持久化本地签名密钥 `keystore/shiyue-release.jks`，不入 Git）。
- `C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\`：构建与验证脚本库及安卓真机截屏证据。

---

## 5. 关键技术决策

| 决策主题 | 选定方案 | 决策原因与权衡 | 涉及范围 | 日期 / 状态 |
|---|---|---|---|---|
| 曲库架构与扩容策略 | 纯静态 Gzip 分片 `.zbin` + `chunks/*.json`，严格 Append-Only（只增新 ID 与新分片，锁死老 ID 与老分片） | 避免体验版 PG/云函数高并发崩溃；保证外部已发出的 `?track=xxx` 分享直链永不漂移；部署时支持「先传新 `.zbin`、后传索引」两步零停机 | `catalog/*`、`core/midi-cloud-catalog.js` | 生效中 |
| 本地上传曲目格式 | 收紧为仅支持 `.mid/.midi` 标准乐谱，非 MIDI 引导至「找 MIDI」免费网站清单 | 音频转谱（MP3/WAV）易受人声干扰且音质失真，标准 MIDI 音轨与 GM 乐器映射最精准 | `index.html`、`mobile.html`、`core/symphony-director-pack.js` | 生效中 |
| 双端统一主视觉体系（A4 / B3-1 / C2 / D3 / S3 / M1 / D1） | ① 顶栏/播放卡 `A4` 暖杏香槟米（`#E6D6BC`）5 层冰霜压花；② 搜歌键 `B3-1` 柑橘汽水橙烤漆立体键帽；③ 桌面图例 `C2` 极简书名号；④ 双端导航 `D3` 浅滩泳池 × 奶油白浮圈无阻尼划水；⑤ 声部卡 `S3` 六味强化冰霜 + 双端 `M1` 磨砂白直滑舱与四色碎沙冰粒子；⑥ 桌面第 5 卡 `D1` 1:1 等高三层折纸 + 4 拍灯；⑦ 手机顶栏统一称「交流」 | 经多轮可视化缩略图选型与桌面/安卓真机精修定案，兼顾视觉辨识度、触控宽容度与严格 `0 <canvas>` | `index.html`、`mobile.html`、`assets/studio.css?v=4`、`assets/frosted-*.webp` | 双端已上线生效 |
| 桌面端合奏厅四象限分工 | 严格保留数学第 1 象限（右上 `#quad-chord`）原版 `12×6` 和弦+红虚线鼓点复选灯阵及 `C~B` 音阶条；第 2 象限（左上单选示波）对齐单独页虚线底板与 4 法则；第 3 象限（左下 10×6 滑块磁流）保留 4 法则视觉并融合放歌态 DJ 共振扫频/声像摆动与高穿透贝斯即兴；第 4 象限（右下 `#quad-meter`）回归经典 24 根竖排原生三色 `<meter>` 频谱峡谷（悬停 `+7dB` 聚焦 + 点击敲鼓） | 结合用户对第 1 象限原版锁定要求与并排对比两天前版本后的精准反馈：24 柱竖排频谱视觉表现显著优于 10×7 横向浮雕海，放歌态 DJ 扫频+高八度贝斯挑弦大幅增强即兴听感 | `index.html`、`mobile.html`、`core/symphony-audio-engine.js` | 生效中 |
| 移动端声部推子防误触与防弹回机制 | `.m-stem-frost-card` 强制 `flex-shrink: 0`；推子保留 `touch-action: pan-y` 并以 JS 判别横纵手势（横滑锁屏调音，纵滑放行滚屏 + `280ms` 防误调护盾）；内核升级 `?v=20261216.1` + 前端本地音量兜底防旧缓存弹回 | 根治 Android WebView Flex 压扁裁切、纵滑误改音量及浏览器缓存导致滑块弹回三大真机痛点，并确保新版 DJ/贝斯即兴绕开旧缓存立即生效 | `mobile.html`、`index.html`、`core/symphony-audio-engine.js` | 生效中 |
| 腾讯云环境隔离与安全边界 | 静态托管仅限 `/shiyue/` 子目录（禁用 `--prune`）；PG 仅操作 `public.shiyue_suggestions` / `shiyue_suggestion_comments` / `shiyue_admins` 与 `shiyue_*` RPC；前端访客仅用 `anon` `Publishable Key` + RLS，作者通过 `shiyue_author` 登录态 + `shiyue_admins` 白名单鉴权 | 同一腾讯云环境内有其他业务站点与 3 张表，必须绝对隔离防误覆盖或权限越界 | 腾讯云托管、`feedback.html`、`cloudbase/migrations/` | 生效中 |
| 已明确否决的方案（禁止复原） | 禁用 60fps 连续长鸣滑音振荡器（蚊子音）；已移除单音 Flow Music 槽、顶栏 `0 CANVAS` 徽标与旧内置曲《花海》；禁止重绘 QQ 群原彩二维码；严禁改动桌面右上第 1 象限原版结构 | 用户在历次迭代中明确否决或锁定 | 全项目 | 永久生效 |

---

## 6. 设计约束和验收标准

### 设计约束
1. **严格零 `<canvas>` 红线**：`index.html`、`mobile.html`、`feedback.html` 主文档必须保持 `document.querySelectorAll('canvas').length === 0`（仅隔离 `iframe` 内的 `vinyl/index.html` 允许使用 `<canvas>`）。
2. **彩蛋与离线兼容性**：新增 UI 组件必须兼容桌面素颜透视（`X`）、3D 浮雕沙盘（`V`）与 DOM 探针；保留 `samples/{piano,ensemble}-bank.js` 离线发声能力与 `core/midi-cloud-catalog.js` 内置纯 JS `inflateRaw` 兜底（兼容老旧 iOS 15）。
3. **双端无溢出与真机触控规范**：桌面（`1440×900` / `1280×720`）与手机（`390×844` / `360×800` / Android `1080×2400`）必须保持 `ox = 0, oy = 0`（纵向滚动面板除外）、0 console error、0 404；手机端滚动容器内的 `overflow: hidden` 卡片必须显式 `flex-shrink: 0`；手机端点播必须在用户点击同步栈内先解锁 `AudioContext`。
4. **仓储与部署安全红线**：
   - 执行任何 Git 命令前**必须** `Set-Location "c:\Users\smart\Desktop\反重力\shiyue"`（父目录 `c:\Users\smart\Desktop\反重力` 是无关仓库），禁止盲目 `git add -A`；
   - 腾讯云部署**只能上传至 `/shiyue/` 子目录，严禁 `--prune`**，严禁碰根目录 `/`、严禁上传 `poster/` 大图、`.git/`、`.env`、`cloudbase/`；
   - 云曲库上云必须遵守**两步零停机顺序**：先传全部新增 `.zbin` 分片，再传更新后的 `chunks/*.json`、`manifest.json`、纹理、CSS 与 HTML。
5. **协作与文档约束**：全程简体中文（含工具摘要、文档与汇报）；成品视频统一放 `D:\Videos\`；功能迭代交付前同步更新 `PROJECT_REPORT.md` 6 大章节；本地 Web 改造优先通过 Antigravity 内置浏览器（`browser` 子代理）或 Android Studio 虚拟机真机预览验收。
6. **Shell 平台约束**：本机为 Windows PowerShell 5.1，禁止使用 `&&` / `||` 或 POSIX 命令（`grep`/`head`/`rm -rf`），双引号中紧邻字符的变量须写成 `${var}`，严禁用 PowerShell `>` 重定向二进制文件。

### 通用验收标准
- **离线曲库单元测试**：
  ```powershell
  Set-Location "c:\Users\smart\Desktop\反重力\shiyue"; node --test tests/catalog.test.cjs
  ```
  需 **5/5 全部通过**（ID 唯一、切片与 `MThd` 有效、排序分页、并发复用、断片防污染）。
- **主文档零 Canvas 与内联脚本语法只读校验**：
  校验 `index.html`、`mobile.html`、`feedback.html` 均满足 `canvasTags === 0` 且全部内联 `<script>` 经 `node --check` 零语法错误。
- **双端视觉与真机触控验收**：
  本地 `http://127.0.0.1:5189` 下，桌面（`1440×900` & `1280×720`）满足 `ox=0, oy=0`、左侧 4 声部卡与第 5 张 D1 脉搏卡等高差 `<= 4px`；手机（内置浏览器及 Android 模拟器）满足卡片零裁切、横滑丝滑调音不弹回、纵滑不误调音量、0 console error、0 404。
- **公网发布验活**：
  腾讯云 `/shiyue/` 增量上传后，带防缓存头请求线上 `index.html`、`mobile.html`、`feedback.html`、`catalog/manifest.json` 均返 `200 OK` 且关键文件与本地字节数 100% 匹配。
