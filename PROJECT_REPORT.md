# 《视乐（ShiYue）》项目技术汇报文档

> 本文档面向项目维护者与协作者，记录独立仓库 `shiyue` 的系统架构、文件职责、核心功能调用链、验收测试、运行日志排查与演进变更记录。

---

## 1. 项目架构图

```mermaid
flowchart TB
  User["用户访问根路径 /"] --> Router{"设备自动路由<br/>(index.html 头部同步判别)"}
  Router -- "桌面端 / ?view=desktop" --> Desktop["index.html<br/>桌面完整 7 舞台工作台（0 Canvas）"]
  Router -- "手机端 (Android/iOS/微信/≤640px)" --> Mobile["mobile.html<br/>手机专属 4 标签触屏前端（0 Canvas）"]

  subgraph SharedCore["双端共享核心层 (core/ + samples/ + catalog/)"]
    AudioDSP["core/symphony-audio-engine.js<br/>SMF MIDI · 离线锁调扒谱 · 18 套真乐器 · renderVinylMasterPCM()"]
    Director["core/symphony-director-pack.js<br/>5 首内置曲谱 (Never Gonna/第57次取消发送/卡农/爵士/折纸) · 外站找 MIDI 导航 · 演出导演"]
    CloudCat["core/midi-cloud-catalog.js + catalog/<br/>零算力静态分片云曲库（1,768 首华语流行 · 749×61KB 分片 · IndexedDB 缓存）"]
    Banks["samples/piano-bank.js + ensemble-bank.js<br/>9 套本地离线采样（手机端 low-priority 异步流式加载）"]
    CloudCDN["FluidR3_GM 云端按需扩展<br/>9 套风格化真乐器（断网自动回退）"]
  end

  subgraph VinylStage["物理黑胶压盘工坊 (iframe 隔离)"]
    Bridge["postMessage 双向总线<br/>(Transferable Float32Array Zero-Copy)"]
    VinylApp["vinyl/index.html<br/>?embed=shiyue（桌面双栏） / &mobile=1（手机竖屏触控搓盘）"]
  end

  Desktop --> SharedCore
  Mobile --> SharedCore
  AudioDSP --> Banks
  AudioDSP -.联网按需加载.-> CloudCDN
  Desktop --> Bridge
  Mobile --> Bridge
  Bridge <--> VinylApp
```

---

## 2. 文件职责说明

| 路径 | 类型 | 核心职责 |
| --- | --- | --- |
| `index.html` | 桌面端主入口 | 头部内置同步设备自动路由（手机 UA / 粗指针窄屏 / 微信自动无缝跳转 `mobile.html` 并完整保留 `?track=xxx` 分享参数，支持 `?view=desktop` 锁定桌面版）；承载 7 舞台桌面端原生表单交响工作台（严格 `0 <canvas>`）、云曲库搜歌即播弹层（`/` 快捷键）与 6 分页指南。 |
| `mobile.html` | 手机端专属入口 | 面向手机竖屏单手/双拇指打造的纯原生表单前端（严格 `0 <canvas>`）：顶栏、底部 4 大导航（`交响`/`乐团`/`独奏`/`黑胶`）、一键「搜歌」云曲库底部抽屉、「随机一首」、好友分享直链横幅、触屏全览与单声部互动垫、8 键锁调键盘、`<details>` 物理静音、`↺ 一键默认`、5 大触控独奏台及低优先级异步采样加载。 |
| `core/symphony-audio-engine.js` | 共享音频内核 | 桌面与手机双端共用：Web Audio DSP、SMF MIDI 解析、离线锁调扒谱、18 套真实乐器管理、`renderVinylMasterPCM()` 整曲自适应密纹 LP 离线黑胶母带混音器（最长 10 分钟）。 |
| `core/symphony-director-pack.js` | 共享曲谱导演 | 桌面与手机双端共用：5 首内置曲谱（含完整 4,291 音符《Never Gonna Give You Up》与 1,665 音符《第57次取消发送》精编）、免费 MIDI 搜谱导航清单（`FREE_MIDI_SOURCES`）与纯 MIDI 拖放演出导演引擎。 |
| `core/midi-cloud-catalog.js` | 共享云曲库引擎 | 桌面与手机双端共用：读取 `catalog/manifest.json` 与分类索引块，提供简繁汉字 / 歌手 / 全拼 / 拼音首字母智能排序检索、高优先级 Range 206 / CDN 200 整包自适应拉取、内存 LRU 与 IndexedDB 持久化缓存及跨端分享直链构造。 |
| `catalog/` | 零算力静态分片曲库 | 存放可扩展总清单 `manifest.json`、华语流行 1,768 首精选索引 `chunks/zh_pop.json`（237 KB）及 749 个均值 61 KB 的原始 MIDI 打包分片 `packs/zh_pop_000..748.bin`（总计 44.46 MB），零数据库算力开销，后续可无缝追加动漫/游戏/古典/吉他等分类。 |
| `vinyl/index.html` | 嵌入/独立黑胶工坊 | 物理黑胶压盘与声学实验工坊：新增 `@media (max-width: 680px)` 与 `?mobile=1` 竖屏自适应排版及 `touch-action: none` 防滚动误触搓盘，兼顾桌面双栏与手机竖屏；修复 Android 字体 `33.3` 显示。 |
| `samples/piano-bank.js` | 离线音频桥接包 | Salamander Yamaha C5 大三角钢琴 22 点小三度实录采样 Base64 桥接包，支持 `file://` 双击断网零报错秒解。 |
| `samples/ensemble-bank.js` | 离线音频桥接包 | 其余 8 套本地核心真乐器（钢弦木吉他、Rhodes 电钢、弦乐群、小提琴、大提琴、电贝斯、录音室架子鼓、爵士真刷鼓）多点采样桥接包。 |
| `samples/<instrument>/*.mp3` | 原始音频采样 | 各本地乐器原始分音高/鼓件 MP3 采样文件，作为 HTTP 服务静态回退源。 |
| `samples/CREDITS.md` | 许可声明 | 记录 Salamander Grand Piano (CC-BY 3.0)、FluidR3_GM (MIT)、Tone.js & TidalCycles 采样的开源协议与署名。 |
| `README.md` | 仓库首页说明 | 独立仓库简介、核心亮点、本地启动、目录结构与快捷键说明。 |
| `GUIDE.md` | 用户操作手册 | 面向玩家的各舞台玩法、交响厅互动、黑胶工坊操作与 18 套乐器速查。 |
| `PROJECT_REPORT.md` | 项目技术汇报 | 持续维护的架构、文件职责、调用链、测试用例、日志排查与变更历史。 |
| `.gitignore` | Git 忽略配置 | 屏蔽 `.edgeone/`、`.env*`、系统缓存与临时日志，确保凭据与本地部署关联文件不进入公开仓库。 |

---

## 3. 核心功能调用链

### 3.1 曲目加载、动态配器与实时原生表单演奏链路
1. **入口触发**：点击内置示范曲（如 `Never Gonna` / `第57次`）或上传/拖入本地 `.mid / .midi` 文件 → `OrchestraEngine.loadBuiltInScore()` / `handleIncomingFile()`；若误选非 MIDI 文件，自动拒绝并呼出「找 MIDI」弹层预填曲名，一键直达免费 MIDI 网站搜索或音频转 MIDI。
2. **解析与配器推导**：
   - MIDI 走零依赖 SMF 二进制解析器（提取 Tempo、GM Program 0–127、声道与多声部音符）；
   - 音频走 `OfflineAudioContext` + Radix-2 FFT + Krumhansl 调性锁死自动扒谱；
   - `deriveDefaultLineup()` 根据实际活跃声部与乐器映射生成默认乐器阵容（休止声部自动标记并收纳），同步锁定 `defaultLineup` 供「`↺ 一键默认`」随时一键还原。
3. **发声与多点采样调度**：`SymphonyAudioEngine` 查表 `INSTRUMENT_CATALOG` → 优先解码 `window.__SYMPHONY_LOCAL_BANKS__`（9 套本地离线真采样桥接包），云端乐器按需拉取并缓存在内存 `AudioBuffer`（断网自动回退同家族真乐器）→ 按调度时钟发声并经四路分频、DJ 扫频共振与主母线输出。
4. **60fps 纯表单视觉驱动**：`sampleFrame(nowMs)` 输出归一化频谱/Chroma/基频/音符触发帧 → 直接写入 `168 × <radio>`、`72 × <checkbox>`、`36 × <range>`、`24 × <meter>`、`<progress>` 与 `<details>` DOM 状态（零 `<canvas>`）。

### 3.2 一键压制实体黑胶闭环链路
1. **触发压盘**：用户在表单交响厅点击「`● 压制黑胶`」（或黑胶台顶栏「`✦ 压入视乐`」）→ `VinylWorkshopBridge.pressFromOrchestra()`。
2. **极速整曲密纹 LP 离线混缩**：暂停实时合奏 → `renderVinylMasterPCM({ durationSec: 'full' })` 按整曲真实时长自适应计算 LP 圈数（18~334 圈，最长支持 10 分钟整曲；≤4 分钟采用 CD 44.1kHz，4~10 分钟自适应 32kHz 控内存），通过 L1 缓存驻留 4 路环形梳状混响原地合成单声道母带波形并实时上报压盘进度。
3. **跨 Frame 零拷贝传输**：`ensureFrameMounted()` 按需挂载 `<iframe src="./vinyl/index.html?embed=shiyue">` → 通过 `postMessage({ type: 'shiyue:press_vinyl', pcmBuffer, sampleRate, durationSec, turns, title, ... }, '*', [pcmBuffer])` 零拷贝送入工坊。
4. **自适应密纹物理沟槽与完整导出**：`vinyl/index.html` 接收母带 → 动态调用 `configureDiscGeometry(turns, sampleRate)` 调整沟槽圈数与损伤场精度（经典 0~4 号盘保持 18 圈，6 号视乐盘全曲自适应 18~334 圈），HUD 实时显示 `MM:SS / MM:SS · 第 XXX/XXX 圈`，支持拖臂任意跳段、搓盘、倒转、唱头滤波、划痕卡槽、热烤抖晃、40× 显微镜同步与完整整曲 `.wav` 导出。

### 3.3 零算力静态分片云曲库搜歌即播与跨端分享链路
1. **搜索触发与零延迟匹配**：桌面点「`云曲库`」（或按 `/`）/ 手机点「`搜歌`」→ `ShiyueCloudCatalog.search()` 加载 `catalog/manifest.json` 与 `chunks/zh_pop.json`（237 KB 紧凑元组，仅首开加载一次）→ 支持汉字（简繁归一化）、歌手名、全拼、拼音首字母（如 `ghsy`）及多词组合，结合编配质量分 `q` 实时排序，毫秒级返回结果。
2. **手势解锁与分层缓存拉取**：点击曲目行 → **同步在用户点击回调内先调用 `audio.ensureContext()` 穿透手机 iOS / 微信自动播放限制** → `fetchMidiArrayBuffer(track)` 按三层缓存依次查找：① IndexedDB（`shiyue_midi_cache_v1`，二次点播 0 流量秒开）；② 内存整包 LRU（24 包）；③ 高优先级网络请求（兼容 HTTP Range 206 单曲精准拉取与腾讯云静态托管 200 整包自动切片，每包均值 61 KB），并校验 `MThd` 魔数。
3. **自动配器即刻合奏与好友直链**：拉取到的 `ArrayBuffer` 直接喂给 `symphonyAudio.loadMidiArrayBuffer()` → 自动识别 GM 乐器并动态登台 18 套真实乐器 → 关闭抽屉自动开奏；点「`分享此曲`」生成跨端目录直链 `?track=zh0001`，手机打开根路径自动携带参数跳转 `mobile.html?track=zh0001` 并弹出好友点歌快捷横幅。

---

## 4. 测试用例

### 4.1 独立仓库专项自动化回归（无头 Chrome CDP + 真实交互验证）

执行命令（在本地静态预览服务下运行回归校验脚本）：
```powershell
node "C:\Users\smart\.gemini\antigravity\brain\c2b33a88-7cda-4e41-8e35-6768836cb282\scratch\verify_shiyue_standalone.js"
```

| 用例编号 | 覆盖场景 | 验证要点 | 结果 |
| --- | --- | --- | --- |
| `TC-S1` | 根路径加载与硬红线检查 | 访问 `/` 加载 `index.html`：0 `console.error` / 0 `pageerror` / 0 `404` 请求；主文档严格 `0 <canvas>`；定制 SVG 品牌图标正常渲染；无 `0 CANVAS` 徽标与 Flow 短音残留。 | 通过（退出码 0，0 报错） |
| `TC-S2` | 9 套本地真采样与默认乐曲 | `Never Gonna` / `卡农` / `爵士` / `折纸` 4 首内置曲默认组合独立；修改乐器后「`↺ 一键默认`」高亮并可一键还原；9 套本地采样库零外网正常挂载。 | 通过（9 套全挂载） |
| `TC-S3` | 5 大独奏舞台与内置指南 | 切换 2~6 舞台各乐器选单正常切换且记忆独立；打开/关闭 6 分页指南正常；`X` 素颜与 `V` 3D 模式正常切换。 | 通过 |
| `TC-S4` | 独立路径黑胶压盘闭环 | 切换第 7 舞台加载 `./vinyl/index.html?embed=shiyue`（无 `../contestant-2` 死链）；触发「`● 压制黑胶`」成功完成 32.4s 离线压盘并写入盘心标签（`VI · 《Never Gonna Give You Up》`）；`vinyl/index.html` 独立直开 0 报错。 | 通过 |
| `TC-S5` | 多分辨率无溢出与无遮挡 | `1440×900`、`1280×720`、`760×900` 三个视口在交响厅与黑胶舞台均无水平/垂直意外滚动条（`ox=0, oy=0`），顶栏右侧按钮与舞台标签零重叠。 | 通过（6/6 全绿） |
| `TC-M1` | 手机自动路由与零 Canvas 校验 | Android Mobile UA 访问根路径 `/` 自动跳转 `/mobile.html`；`?view=desktop` 锁定桌面版；`mobile.html` 严格 `0 <canvas>`、0 报错、0 404、`ox=0, oy=0`。 | 通过（退出码 0） |
| `TC-M2` | 移动版乐团、独奏与黑胶闭环 | 移动版「乐团」改换乐器与「`↺ 一键默认`」、10 层 `<details>` 独奏虹膜、「素颜」模式及「`● 压黑胶`」加载 `./vinyl/index.html?embed=shiyue&mobile=1` 全部贯通。 | 通过 |
| `TC-M3` | Android Studio 虚拟机实机验收 | 在 `TianBangBang_API35`（Android 15, `1080×2400`）Chrome 中打开 `http://10.0.2.2:5189/` 实测：自动跳转移动版、12 根竖屏三色 `<meter>` 齐整无裁切、4 标签切换流畅、压制《Never Gonna Give You Up》18 圈黑胶转盘与盘心标签实机渲染清晰、修复 `33.3` 字体缺字。 | 通过（实机截图逐张核验） |
| `TC-U1` | 桌面与移动双端 WAV/MP3/MP4 上传与压盘（历史音频解码修复验证） | 运行 `verify_shiyue_uploads.js` 验证 `melArr` 离线扒谱与损坏文件兜底修复。 | 通过 |
| `TC-M4` | 新增《第57次取消发送》、纯 MIDI 限制与「找 MIDI」导航回归 | 运行 `verify_shiyue_midi_update.js`：桌面（`1440×900` / `1280×720` / `760×900`）与移动（`390×844` / `360×800`）全部 `0 <canvas>`、`ox=0, oy=0`；5 首内置曲与《第57次取消发送》（85 BPM 钢琴独奏 + 鼓组休止 + `↺ 一键默认` + 压 18 圈黑胶）贯通；`.mid` 上传成功、误传 `.mp3` 自动拦截并弹出「找 MIDI」预填歌名与 6 个免费站点直达链接。 | 通过（退出码 0，0 报错） |
| `TC-V1` | 整首长曲密纹 LP 黑胶压盘、物理实验与完整 WAV 导出 | 运行 `verify_shiyue_long_vinyl.js`：桌面整曲压制 3:29《Never Gonna Give You Up》（4,291 音符 → `118` 圈 `03:32` 44.1kHz LP，3.26s 完成）、HUD 显示 `00:01 / 03:32 · 第 001/118 圈`、划痕/烤弯/切换回 18 圈旧盘与切回 118 圈盘均正常、成功导出 `17.9 MB` 完整 `03:32` WAV；7 分钟超长曲自适应 `32kHz` 235 圈且末段 `412s` 实测有声；手机端整曲压制 3:08《第57次取消发送》（`106` 圈 `03:11` LP）全绿 0 报错。 | 通过（退出码 0，0 报错） |
| `TC-P1` | GitHub Pages 永久纯静态上线与双端直连回归 | 开通 `https://phhde2006.github.io/shiyue/` 永久静态托管，直连校验首页、`mobile.html`、`vinyl/index.html`、`core/`、`samples/` 全返回 `200 OK`，并实测手机 UA 访问主入口自动跳转 `mobile.html` 且 0 报错 0 404。 | 通过 |
| `TC-T1` | 腾讯云开发 CloudBase 国内站静态托管部署与直连验收 | 将 129 个纯净前端静态文件部署至 `square-skunk-d0gab3zbhc73fea03`（`ap-shanghai`）独立子目录 `/shiyue/`（零覆盖根目录原项目），无代理直连实测主入口、`mobile.html`、`vinyl/index.html`、`core/`、`samples/` 全返 `200 OK`（0.41~1.08s）。 | 通过 |
| `TC-C1` | 云曲库桌面/手机双端多视口与零 Canvas 回归 | 运行 `verify_shiyue_cloud_catalog.js`：桌面（`1440×900` / `1280×720` / `760×900`）与移动（`390×844` / `360×800`）全部严格 `0 <canvas>`、`ox=0, oy=0`、0 报错、0 404；桌面「云曲库」与移动「搜歌」入口清晰无遮挡。 | 通过（退出码 0，0 报错） |
| `TC-C2` | 汉字 / 歌手 / 拼音首字母搜歌与一键自动播放 | 桌面打开「云曲库」加载 1,768 首华语流行，搜 `ghsy` 命中《光辉岁月》、搜 `周杰伦` 置顶《七里香完整版》，点击即关弹层并自动配器为「流行摇滚真乐队」开奏；移动搜 `王菲` 点播自动开奏并展示「分享」按钮；并在内置浏览器（`1280×800`）完成实时视觉与播放进度推进验收。 | 通过（全链路 0 报错） |
| `TC-C3` | 跨端分享直链（`?track=zh0001`）自动路由与点歌横幅 | 桌面打开 `?track=zh0001` 自动预载《七里香完整版 · 周杰伦》；手机 UA 打开根路径 `/?track=zh0001` 自动保留参数路由至 `mobile.html?track=zh0001` 并弹出好友点歌横幅，轻点横幅即刻开奏。 | 通过 |
| `TC-C4` | 腾讯云上海站公网手机端零算力分片直连验收 | 部署 751 个云曲库文件（749 个均值 61 KB `.bin` 分片）与双端新版至 `/shiyue/`，公网直连校验 `manifest.json`、`zh_pop.json`、首尾 `.bin` 与 `MThd` 切片均返 `200 OK`；无头 Chrome 模拟手机直连 `mobile.html` 搜「七里香」点击自动拉取 36 KB `zh_pop_037.bin` 并成功自动配器开奏，0 报错。 | 通过 |

---

## 5. 运行日志说明

- **运行模式**：《视乐》为纯客户端静态应用，无服务端日志文件；全部运行期状态与诊断信息输出在浏览器开发者工具（DevTools）的 **Console** 与 **Network** 面板。
- **关键观测项与排查方式**：
  1. **无声音或音频挂起**：浏览器自动播放策略要求首次发声由用户点击或按键触发；确认右上角「声音」按钮处于开启状态且 `AudioContext.state === 'running'`。
  2. **本地采样加载排查**：检查 Network 中 `./samples/piano-bank.js` 与 `./samples/ensemble-bank.js` 是否返回 `200`（离线双击时检查 `window.__SYMPHONY_LOCAL_BANKS__` 已挂载全部 9 套本地真乐器键）。
  3. **云端扩展乐器断网回退**：切换云端 9 套乐器若离线或 CDN 受限，Console 仅记轻量降级日志，引擎会自动平滑回退到同家族本地真乐器，不中断演奏。
  4. **黑胶工坊联机排查**：确认 `<iframe id="vinyl-frame">` 的 `src` 指向 `./vinyl/index.html?embed=shiyue` 且同源/正常响应 `200`，检查 Console 无 `postMessage` 异常。
  5. **云曲库拉取与缓存排查**：云曲库依赖 HTTP/HTTPS 协议拉取 `./catalog/manifest.json`、`chunks/*.json` 与 `packs/*.bin`（`file://` 双击模式会自动提示需在 HTTP/线上打开）；若某曲加载慢或报校验失败，检查 Network 中 `.bin` 返回 `200`/`206` 且首 4 字节为 `MThd`，必要时可在 Application → IndexedDB 中清理 `shiyue_midi_cache_v1` 重试。

---

## 6. 修改记录

| 日期 | 变更摘要 | 涉及文件 | 变更原因 |
| --- | --- | --- | --- |
| 2026-12-14 | 从 40 万 MIDI 压缩包白名单安全过滤（屏蔽 144 个 `.exe` 与杂项）高速抽取 29 个精品目录共 33,804 首纯 MIDI 至 `D:\MIDI_Curated\`，并首批清洗去重打包 **1,768 首华语流行精选完整曲目** 为零算力静态分片曲库（`catalog/manifest.json` + `237 KB` 拼音首字母索引 + `749` 个均值 61 KB `.bin` 分片包）；新增双端共享引擎 `core/midi-cloud-catalog.js`（简繁/拼音/首字母排序、高优先级 Range/200 自适应拉取、LRU + IndexedDB 本地缓存、跨端直链 `?track=xxx`），全面接入桌面端「云曲库」弹层（`/` 快捷键）与手机端「搜歌」抽屉/随机一首/好友点歌横幅，并将 751 个曲库文件与双端前端增量部署至腾讯云开发国内站 `/shiyue/` 通过公网实测。 | `core/midi-cloud-catalog.js`, `catalog/*`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 满足用户“极速安全解压 MIDI 曲库至 D 盘、接入视乐建库搜索并自动播放、让朋友在手机端免翻墙秒搜秒听”的核心需求，同时规避体验版 PG 数据库算力耗尽风险。 |
| 2026-12-13 | 通过腾讯云开发 CloudBase 国内站（`ap-shanghai` 环境 `square-skunk-d0gab3zbhc73fea03`）独立子目录 `/shiyue/` 全量上传 129 个纯净静态文件，上线中国大陆手机直连长期静态站点 `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/`，同步更新 `README.md` 与 `PROJECT_REPORT.md`。 | `README.md`, `PROJECT_REPORT.md` | 解决中国大陆手机直连不上 GitHub Pages 及海外测试域受限的问题，提供稳定直连的腾讯云国内长期静态访问地址。 |
| 2026-12-13 | 新增 `.nojekyll` 零转换标记并正式开通 **GitHub Pages 永久静态托管**（`https://phhde2006.github.io/shiyue/`），全相对路径零改动支持电脑/手机双端自动分流与直连访问，同步更新 `README.md` 与 `PROJECT_REPORT.md`。 | `.nojekyll`, `README.md`, `PROJECT_REPORT.md` | 解决 EdgeOne 默认测试域名在手机直连受限及用户担忧临时过期的问题，提供永久稳定可一直访问的纯静态线上地址。 |
| 2026-12-13 | 彻底突破黑胶工坊原 32.4s / 18 圈时长上限：将 `renderVinylMasterPCM()` 升级为整曲自适应密纹 LP 离线混缩（最长支持 10 分钟 / 334 圈，≤4 分钟 44.1kHz、4~10 分钟自适应 32kHz，改用 L1 缓存驻留 4 路环形梳状混响原地混缩使内存减半、渲染提速，并支持分段微让出与实时进度反馈）；重构 `vinyl/index.html` 为动态 `configureDiscGeometry(turns, sampleRate)` 物理架构（内置盘保持 18 圈，视乐盘自适应 18~334 圈密纹间距），HUD 升级显示 `当前时间 / 总时长 · 第 XXX/XXX 圈`，盘心纸标与划痕/烤弯/显微镜/完整 WAV 导出全链路同步适配。 | `core/symphony-audio-engine.js`, `vinyl/index.html`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 解决用户反馈“黑胶 32.4 秒太短不足以装下一首较长完整歌曲”的问题。 |
| 2026-12-13 | 新增内置曲目《第57次取消发送》（源自原版 MIDI 1,665 音符 B 大调 85 BPM 精编，默认 Salamander 音乐厅大三角钢琴独奏、鼓组休止）；收紧桌面与手机双端导入及拖拽入口为仅支持 `.mid / .midi` 标准乐谱；新增桌面/手机双端「找 MIDI / 找谱」免费搜谱跳转弹层（支持关键词直达 BitMidi / FreeMidi / MidiWorld、复制关键词直达 MidiShow / VGMusic 以及 Spotify Basic Pitch 免费音频转 MIDI；误传非 MIDI 文件时自动弹出并预填曲名）。 | `core/symphony-director-pack.js`, `core/symphony-audio-engine.js`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 响应用户新增《第57次取消发送》、限制导入仅支持 MIDI 并提供免费 MIDI 网站搜索跳转的需求。 |
| 2026-12-13 | 修复上传任意本地音频（WAV/MP3/M4A/OGG/FLAC/MP4）离线自动扒谱时因 `melEArr` 拼写笔误触发的 `ReferenceError` 崩溃（修正为 `melArr`）；完善空文件与浏览器 `decodeAudioData` 失败时的清晰中文提示；扩展桌面/手机文件选择器及全局拖拽接收舱以原生支持 `.mp4` / `.webm` / `.opus` / `.mov`（含音轨视频文件直接抽取音轨演奏与压黑胶）。 | `core/symphony-audio-engine.js`, `core/symphony-director-pack.js`, `index.html`, `mobile.html`, `PROJECT_REPORT.md` | 解决用户反馈线上上传 WAV / MP3 / MP4 全部解析失败的问题。 |
| 2026-12-13 | 抽离共享音频与曲谱内核至 `core/`；新增手机专属零 Canvas 前端 `mobile.html`、根路径自动识别路由（含微信/Android/iOS/窄屏与 `?view=desktop` 互切）及 `vinyl/index.html` 竖屏触控搓盘适配；在 Android Studio 虚拟机 `TianBangBang_API35` 实机验收并修复了移动端 12 根 `<meter>` 频柱 Flex 溢出、首屏异步采样加速、黑胶去重顶栏与 Android `33.3` 缺字细节。 | `index.html`, `mobile.html`, `core/*`, `vinyl/index.html`, `README.md`, `PROJECT_REPORT.md` | 新增面向手机用户的专属前端与自动分流，确保朋友在手机上打开链接即获得原生应用级体验。 |
| 2026-12-13 | 从 `html-arena` 抽离组建独立仓库 `shiyue`，根路径 `/` 直接提供《视乐》主程序，内嵌黑胶工坊迁移至 `vinyl/index.html` 并更新 iframe 相对路径，新增独立 `README.md`、`GUIDE.md`、`PROJECT_REPORT.md` 与 `.gitignore`，准备部署至腾讯云 EdgeOne Makers 供外部公开访问。 | `index.html`, `vinyl/index.html`, `samples/*`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md`, `.gitignore` | 满足“视乐单独建仓 + 前端部署至腾讯云供朋友访问”的交付需求。 |
