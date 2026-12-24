# 视乐（ShiYue）· 原生表单交响与黑胶压盘工坊

> **零外部框架 · 主舞台严格 `0 <canvas>` · 154 套真实采样乐器 · 16,795 首零算力云曲库 · 物理黑胶压盘闭环 · Windows / Android 双端客户端**

《视乐》是一款纯原生 HTML / CSS / Web Audio 交互式音乐装置与多轨 MIDI 演奏工作台：页面中跳动的音浪、示波弦、彩虹灯阵、24 柱频谱峡谷与折叠虹膜，全部由浏览器原生的 `<input type="range">`、`<input type="radio">`、`<input type="checkbox">`、`<meter>`、`<progress>` 与 `<details>` 活体表单控件驱动；同时联动内置物理黑胶压盘工坊，可将你的任意整首编排（最长 10 分钟自适应密纹 LP）一键压制成实体螺旋沟槽黑胶唱片，自由搓盘、拖唱臂、划伤、烤弯并导出完整 `.wav`。

---

## 最新版本：`v2.1.0`（2026-12-24）

- **Android 客户端原生能力全面升级（`337 KB`，`versionCode=2`）**：新增分层返回手势（先关抽屉/弹窗、再回交响首页、首页才双击退出）、原生音频焦点（来电/拔耳机自动暂停）与锁屏/通知栏媒体播控（暂停/下一首）、微信/QQ/文件管理器 `.mid` 乐谱直接用视乐打开、桌面长按 3 快捷方式、断网离线缓存秒开，以及 `512 KB` 分块流式 WAV 导出彻底消除大文件 OOM。
- **练唱与排练效率神器**：双端首屏新增一键「**伴奏**」（静音主旋律保留和弦/贝斯/鼓组）与无损「**− 原调 +**」升降调（`-6` 到 `+6` 半音，同步作用于实时合奏、即兴与黑胶压盘）。
- **个人曲库记忆 + 154 套乐器可搜索抽屉**：双端云曲库新增 `♡ 收藏` 与 `🕘 最近`（同域互通），手机端新增「继续上次」一键续播条；手机端 146 项超长 `<select>` 全面升级为可按中英文关键词实时搜索的底部乐器抽屉，并补全音色异步加载动态提示。
- **手机端极致减法**：顶栏精简为 `交流` + `⋯ 更多`，主控收敛为单行 5 键，9 键琴键默认折叠释放主舞台，声部卡常驻展开并统一喇叭键静音，App 内自动隐藏冗余下载入口与静默 30 天低打扰提醒。

完整历史变更请参阅 **[CHANGELOG.md](./CHANGELOG.md)** 与 **[GitHub Releases](https://github.com/phhde2006/shiyue/releases)**。

---

## 在线体验与客户端下载

### 在线访问（免安装，推荐直接打开）

| 入口 | 网址 | 说明 |
| --- | --- | --- |
| **国内直连主入口（推荐）** | https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/ | 腾讯云上海站，自动区分电脑 / 手机端 |
| **电脑端直达** | https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/index.html?view=desktop | 强制进入完整 7 舞台桌面工作台 |
| **手机端直达** | https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/mobile.html | 竖屏触控专版（4 标签 + 原地直触互动） |
| **点歌建议与乐友闲聊表** | https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/feedback.html | 点歌许愿 / 功能建议 / 问题反馈 / 乐友闲聊与作者答复 |
| **海外 / GitHub Pages 镜像** | https://phhde2006.github.io/shiyue/ | 全球镜像，同源完整功能 |

> 提示：未绑定已备案自定义域名前，腾讯云默认域名首次访问可能弹出一次官方测试提醒页，点击继续即可进入。

### 客户端安装包（`v2.1.0`）

两个客户端均采用实时同步线上版的轻量化原生外壳，**后续网页端新增曲目、乐器或功能更新后重启/按 `F5` 即自动生效，无需重复重装**。

| 平台 | 文件 | 体积 | 推荐下载通道 | 备用通道（GitHub Releases） | 安装说明 |
| --- | --- | --- | --- | --- | --- |
| **Windows 10 / 11** | `视乐_Windows.exe` | `1.30 MB` | [腾讯云国内高速直链](https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/downloads/shiyue-windows.exe) | [GitHub Release v2.1.0](https://github.com/phhde2006/shiyue/releases/download/v2.1.0/shiyue-v2.1.0-windows.exe) | 单文件免安装，双击即用；若 SmartScreen 提示点「更多信息 → 仍要运行」 |
| **Android 7.0 – 15** | `视乐_Android.apk` | `337 KB` | [腾讯云国内高速直链](https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/downloads/shiyue-android.apk) | [GitHub Release v2.1.0](https://github.com/phhde2006/shiyue/releases/download/v2.1.0/shiyue-v2.1.0-android.apk) | 正式签名包（支持无缝覆盖升级），内置分层返回、锁屏播控、`.mid` 直开、离线缓存与 `下载/视乐/` 流式 WAV 导出 |

- **iOS / iPadOS**：直接用 Safari 打开线上主入口，点击底部分享图标 →「添加到主屏幕」，即可获得全屏 App 体验。
- 所有发行版本与 SHA-256 校验文件均归档于 **[Releases 页面](https://github.com/phhde2006/shiyue/releases/tag/v2.1.0)**。

---

## 核心亮点

### 1. 7 大原生表单互动舞台（快捷键 `1` ~ `7`）
- **表单交响 (`1`)**：暖杏香槟米冰霜播放横幅 + 浅滩泳池无阻尼浮圈导航；左侧为 `S3` 六味强化冰霜声部卡、`M1` 宽域分轨音量直滑舱（`0%–150%` 实时调音 + 四色碎沙冰粒子特效）与等高 `D1` 节拍脉搏四拍灯；右侧 4 象限由纯原生表单实时驱动：
  - 右上（和弦与鼓垫）：`12×6` 彩虹三态复选灯阵 + 底部红虚线打击乐垫 + 12 半音阶条；
  - 左上（主旋律示波）：`168 × <radio>` 单选示波（支持 `拨弦 / 共振 / 弹珠 / 手绘` 4 法则）；
  - 左下（贝斯共振台）：`10×6` 滑块磁流（支持 `磁流 / 环面 / 干涉 / 漩涡` 4 法则；放歌态按住拖拽即时触发全曲 **DJ 低通共振扫频 + 左右声像摆动 + 高穿透挑弦泛音贝斯即兴**）；
  - 右下（鼓组频谱峡谷）：经典 `24 × 竖排三色 <meter>` 频谱峡谷（悬停 `+7dB` 频段聚焦、点击即兴敲鼓起浪）。
- **5 座独立独奏舞台 (`2` ~ `6`)**：滑块磁流、单选示波、复选光影、仪表浮雕、折叠虹膜，各自拥有独立的 154 套乐器选单与状态记忆。
- **物理黑胶压盘工坊 (`7`)**：自适应密纹 LP 物理压盘（最长支持 **10 分钟整首完整曲目**，4 分钟内 CD 44.1kHz、4~10 分钟自适应 32kHz，最多 334 圈微沟槽），支持拖唱臂跳段、搓盘、倒放、三代唱头（1924 机械号角 / 1972 动磁 / 1989 激光干涉）、划痕跳针、酒精灯烤弯、40× 暗场显微镜与完整 `.wav` 导出交付中心（含现场试听、手机系统分享发微信/存文件、机型精准找文件指引与唱片盒）。

### 2. 154 套真实采样乐器（双库 GM 全谱 + 18 套同源实录 + 8 套鼓组）
- **9 套本地离线核心采样**：Salamander 大三角钢琴、钢弦木吉他、Rhodes 电钢、管弦弦乐、小提琴、大提琴、指弹电贝斯、录音室真鼓、Gretsch 爵士真刷鼓——双击本地 HTML 断网也能秒开。
- **18 套同源 CC0 / CC-BY 录音棚级实录（185 个轻量 MP3 · 同源秒开）**：
  - 中国民乐实录（7 套）：真·竹笛（C 调）、真·古琴（七弦散音）、东亚钢弦筝、真·陶笛、真·二胡、真·古筝、洞箫·箫韵；
  - 世界特色真录（3 套）：卡林巴拇指琴、布鲁斯口琴、水晶玻璃琴；
  - 录音棚交响真录（8 套）：施坦威 B 三角钢琴、音乐会竖琴、交响小提琴群、交响大提琴群、交响长笛、交响圆号、软槌颤音琴、交响马林巴。
- **121 套云端 GM 0–127 全谱双库热切**：支持 `MusyngKite`（高清）与 `FluidR3_GM`（经典）一键切换，1:1 覆盖标准 MIDI 全 128 乐器；另有 **6 套云端经典鼓机**（`TR-808`、`LinnDrum LM-2`、`CR-8000`、`MFB-512`、`Casio RZ-1`、`Drumtraks`）。
- **切音色零残留**：按声部分组即时 16ms 淡出旧音符并取消排队音符，新乐器下载期间严格静默等待真采样就绪，不再先响原音色或合成器替身。

### 3. 16,795 首零算力静态分片云曲库（7 大分类 · 永不崩后端）
- 覆盖 **华语流行（2,152）**、**影视动漫（2,011）**、**古典钢琴（3,239）**、**经典游戏（2,377）**、**欧美爵士（5,679）**、**吉他指弹（1,013）**、**民乐童谣与各国国歌（324）**。
- 采用纯静态 `catalog/manifest.json` + 7 块按需懒加载索引 + **2,690 个 Gzip 预压缩 `.zbin` 分片包**（总计 `135.95 MB`，前端 C++ `DecompressionStream` 毫秒解压并内置纯 JS RFC 1951 兜底 + 并发限流队列 + 24 包内存 LRU + IndexedDB 180 首自动淘汰缓存），零数据库查询、零后端算力瓶颈。
- 支持中英文歌名、简繁归一化、作曲家/动漫/游戏中文别名、全拼与拼音首字母（如 `ghsy`）秒搜开奏、**自动随机连播**、**`O(1)` 好友分享直链**（`?track=zh0001`）以及本地 `.mid / .midi` 拖入自动配器与外站找谱导航。

### 4. 桌面 + 手机双端原生适配与顺手体验
- 桌面端按 `X`（手机点右上角「⋯ 更多 → 原生表单透视」）开启「纯素颜透视」剥离全部美化裸露系统原装控件；桌面按 `V` 开启 3D 浮雕沙盘；开启「探针」实时检视活体 DOM 标签与数值。
- 手机端 `mobile.html` 专为竖屏单手/双拇指与排练场景打造：极简 2 键顶栏、单行 5 键主播控、一键「伴奏」与无损升降调、上次播放续播条、可搜索 154 套乐器抽屉、4 大泳池浮圈导航、全览 `2×2` 白瓷画廊 8 色彩虹原地直触互动、按需折叠的 9 键锁调键盘及竖屏可搓盘黑胶工坊。

---

## 本地运行与构建

### 1. 本地运行（零依赖）

```bash
git clone https://github.com/phhde2006/shiyue.git
cd shiyue
```

- **离线游玩（含 9 套本地真采样与 5 首内置示范曲）**：直接用 Chrome / Edge / Safari / Firefox 双击打开 `index.html`。
- **完整游玩（含 16,795 首云曲库与 18 套同源实录乐器）**：在项目根目录启动任意本地静态服务器：

```bash
python -m http.server 5189 --bind 127.0.0.1
# 或
npx serve .
```

访问 `http://127.0.0.1:5189/` 即可。

### 2. 运行自动化曲库完整性测试

需要 Node.js 20+（零第三方依赖、无需联网）：

```bash
node --test tests/catalog.test.cjs
```

### 3. 自行打包客户端（可选）

- **Windows 单文件 `.exe`**（需 Windows 10/11 + .NET Framework 4.8）：
  ```powershell
  .\packaging\windows\build_windows.ps1
  ```
- **Android 正式签名 `.apk`**（需 Android SDK Build-Tools + JDK 17+）：
  ```powershell
  .\packaging\android\build_android.ps1
  ```

---

## 目录结构

```text
shiyue/
├── index.html                     # 桌面端主入口（含手机自动分流路由、7 舞台工作台，严格 0 <canvas>）
├── mobile.html                    # 手机端专属前端（4 标签泳池导航、白瓷画廊原地直触互动，严格 0 <canvas>）
├── feedback.html                  # 云端共享建议 / 闲聊 / 作者官方答复表（直连腾讯云 PG，严格 0 <canvas>）
├── core/
│   ├── symphony-audio-engine.js   # 共享音频引擎：Web Audio DSP、SMF MIDI、154 套乐器、伴奏/无损升降调、分声部止音与黑胶母带
│   ├── symphony-director-pack.js  # 共享曲谱导演：5 首内置示范曲谱、外站找 MIDI 导航与拖放演出引擎
│   ├── midi-cloud-catalog.js      # 共享云曲库引擎：16,795 首按需懒加载、双通道 Gzip 解压、O(1) 直链与 IndexedDB
│   ├── user-library.js            # 共享个人曲库：♡ 收藏、🕘 最近播放与上次曲目续播记忆（localStorage 双端互通）
│   ├── instrument-picker.js       # 154 套真乐器可搜索底部抽屉选择器（7 分类 + 关键词筛选 + 行内试听，严格 0 <canvas>）
│   ├── vinyl-export-sheet.js      # 共享黑胶导出交付中心：现场试听、系统原生分享、机型精准找文件与唱片盒
│   ├── community-feedback.js      # 共享交流弹窗：黑胶图标、建议表直达、QQ 群 1140338577 二维码与 30 天防打扰轻提醒
│   └── app-download.js            # 共享客户端下载弹窗：自动识别设备推荐 Windows .exe / Android .apk（App 内自动隐藏）
├── catalog/
│   ├── manifest.json              # 7 大分类 16,795 首云曲库总清单与前缀直达映射
│   ├── chunks/*.json              # 7 个按需懒加载分类元数据与双语/拼音索引块
│   └── packs/*.zbin               # 2,690 个 Gzip 预压缩 MIDI 分片包（共 135.95 MB）
├── samples/                       # 9 套离线 Base64 桥接包 + 18 套同源 CC0/CC-BY 实录 MP3 + CREDITS.md
├── vinyl/index.html               # 第 7 舞台：物理黑胶压盘与声学实验工坊（iframe 隔离）
├── assets/                        # 品牌黑胶图标、QQ 群二维码、冰霜压花纹理与双端共享样式
├── packaging/
│   ├── windows/                   # Windows Edge WebView2 单文件 .exe 构建工程
│   └── android/                   # Android 15 原生 WebView 正式签名 .apk 构建工程
├── cloudbase/migrations/          # 腾讯云开发 PostgreSQL 建议表与评论答复表版本化 SQL 迁移
├── poster/                        # A2 4K 路演海报排版源码与无损印刷成品
├── tests/catalog.test.cjs         # 16,795 首曲库完整性、切片校验与检索逻辑自动化测试
├── CHANGELOG.md                   # 版本演进与每次更新说明
├── GUIDE.md                       # 面向玩家的完整玩法与交互指南
├── PROJECT_REPORT.md              # 项目架构、调用链、测试用例、运行日志与详细变更记录
└── HANDOVER.md                    # 工程运维与接手交接文档
```

---

## 快捷键速查

| 按键 | 功能 |
| --- | --- |
| `/` | 打开 16,795 首云曲库搜歌（支持歌名 / 歌手 / 别名 / 拼音首字母） |
| `1` ~ `7` | 切换 7 大互动舞台 |
| `Space` | 交响厅播放 / 暂停；独奏舞台定格 / 恢复 |
| `A` ~ `K` | 锁调即兴弹奏 / 音阶弹奏（选鼓组时切为 8 键套鼓垫） |
| `M` | 交叉推子快切（真实乐团 ↔ 8-bit 机械） |
| `X` | 纯素颜透视（还原浏览器系统原生表单外观） |
| `V` | 3D 浮雕沙盘 |
| `?` / `Esc` | 打开 / 关闭内置玩法指南或当前弹层 |

---

## 社区交流与反馈

- **共享建议 / 点歌许愿 / 乐友闲聊表**：https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/feedback.html
- **QQ 交流群**：`1140338577`（页面顶栏点击「交流」可扫码或一键复制群号）

## 采样许可说明

全部音频采样素材的开源协议与署名详见 [samples/CREDITS.md](./samples/CREDITS.md)。

## 许可 / License

本仓库中由 phhde2006 持有版权的原创内容采用 [MITNC-1.0](LICENSE)（MIT + NO CLAUDE）。第三方代码、依赖、数据和素材仍按原许可使用，原有署名与声明保留。
