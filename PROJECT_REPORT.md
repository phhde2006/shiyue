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
    CloudCat["core/midi-cloud-catalog.js + catalog/<br/>1.68万首零算力静态分片云曲库（16,795 首 · 7 大分类 · 2,690 .zbin · 双通道解压 · IndexedDB）"]
    VinylExp["core/vinyl-export-sheet.js<br/>黑胶导出交付中心（系统原生分享存文件/发微信 · 现场试听 · 机型精准指路 · 唱片盒）"]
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
| `index.html` | 桌面端主入口 | 头部内置同步设备自动路由（手机 UA / 粗指针窄屏 / 微信自动无缝跳转 `mobile.html` 并完整保留 `?track=xxx` 分享参数，支持 `?view=desktop` 锁定桌面版）；承载 7 舞台桌面端原生表单交响工作台（严格 `0 <canvas>`）：`A4` 暖杏香槟米冰霜横幅、`B3-1` 柑橘汽水橙烤漆立体搜歌键帽、`C2` 书名号极简舞台图例、`D3` 浅滩泳池无阻尼浮圈导航、左侧 `S3` 六味强化冰霜声部卡 + `M1` 宽域冰霜音量直滑舱/增强四色碎沙冰粒子特效 + `D1` 等高三层折纸节拍脉搏四拍灯、右侧第 1 象限原版 `12×6` 和弦鼓点灯阵 + 第 2 象限单选示波 4 法则 + 第 3 象限 10×6 滑块磁流 4 法则融合放歌 DJ 共振滤波扫频/声像摆动与高穿透贝斯即兴 + 第 4 象限经典 24 根竖排原生三色 `<meter>` 频谱峡谷（悬停 `+7dB` 聚焦 + 点击即兴敲鼓）、云曲库搜歌弹层（`/` 快捷键）及 6 分页指南。 |
| `mobile.html` | 手机端专属入口 | 面向手机竖屏单手/双拇指打造的纯原生表单前端（严格 `0 <canvas>`）：同步 `A4` 暖杏香槟米冰霜播放器 + `B3-1` 柑橘汽水橙立体「搜歌」键帽、顶栏「交流」社群入口、底部 `D3` 浅滩泳池 × 奶油白浮圈无阻尼滑动/点切 4 导航（`交响`/`乐团`/`独奏`/`黑胶`）、「交响」四大音乐组件升级为电脑同源「方案 A · 白瓷画廊 × 8 色彩虹原味」（纯白瓷画廊卡 + 旋律/贝斯精密虚线内框 + 声部色点白瓷胶囊 + `.t-0`~`.t-7` 8 色全光谱单选波浪/三态和弦红虚线鼓垫与音阶脚标/流光磁力贝斯/满格纵高三色频谱柱，且全览 2×2 四组件全面支持原地直接触控互动不跳转：旋律划动改波表加花、和弦点划锁调与底行打鼓、贝斯放歌按住直接触发 DJ 扫频/紫光场与穿透即兴、架子鼓按住 `+7dB` 聚焦敲鼓起浪；顶部标签仍可按需手动切单声部大触控板）、「乐团」四声部 `S3` 强化冰霜卡 + `M1` 宽域直滑舱（横滑调音 / 纵滑滚屏 + 280ms 防误调护盾与四色碎沙冰）、一键「搜歌」16,795 首云曲库底部抽屉、「随机」、好友分享直链横幅、8 键锁调键盘、`<details>` 物理静音、`↺ 还原`、5 大触控独奏台及低优先级异步采样加载。 |
| `core/symphony-audio-engine.js` | 共享音频内核 | 桌面与手机双端共用：Web Audio DSP、SMF MIDI 解析、离线锁调扒谱、18 套真实乐器管理、四声部独立 `0%–150%` 分轨增益控制（`setStemVolume` / `getStemVolume` / `resetStemVolumes`）、DJ 总线低通共振扫频与立体声像摆动（`setDjFilter`: `180Hz–14.5kHz`, `Q 1.8–13.0`, `pan ±78%`）、24 频段 `+7dB` 聚焦滤波器（`setFocusBand`）、放歌合奏态高八度清脆挑弦泛音贝斯即兴穿透（`triggerImprovisation('bass')`）及 `renderVinylMasterPCM()` 整曲自适应密纹 LP 离线黑胶母带混音器（按声部实时音量比例混缩，最长 10 分钟）。 |
| `core/symphony-director-pack.js` | 共享曲谱导演 | 桌面与手机双端共用：5 首内置曲谱（含完整 4,291 音符《Never Gonna Give You Up》与 1,665 音符《第57次取消发送》精编）、免费 MIDI 搜谱导航清单（`FREE_MIDI_SOURCES`）与纯 MIDI 拖放演出导演引擎。 |
| `core/midi-cloud-catalog.js` | 共享云曲库引擎 | 桌面与手机双端共用：读取 `catalog/manifest.json` 与 7 个按需懒加载分类块，提供中英双语别名 / 简繁 / 歌手 / 全拼 / 拼音首字母智能评分检索、跨分类自动扩展、并发限流队列（上限 3）与弱网重试、双通道 Gzip 解压（原生 `DecompressionStream` + 纯 JS RFC 1951 兜底）、O(1) 前缀分享直链定位、24 包内存 LRU 与 180 首自动淘汰 IndexedDB 缓存。 |
| `core/vinyl-export-sheet.js` | 共享黑胶导出交付中心 | 桌面、手机与独立黑胶页三端共用：承接 `shiyue:vinyl_exported` 零拷贝 WAV 数据，提供 `<audio>` 现场试听、手机端 Web Share API Level 2 一键发微信/存到「文件」App、桌面端 `showSaveFilePicker` 自选保存目录、新页打开音频、复制文件名、按设备/浏览器（iOS Safari / 微信 / Android 各品牌 / 桌面）精准定位文件指引及本次会话「已导出唱片盒」随时回看。 |
| `catalog/` | 1.68 万首零算力静态分片曲库 | 存放 7 大分类总清单 `manifest.json`、按需懒加载紧凑元数据索引 `chunks/*.json`（7 块）及 2,690 个 Gzip 预压缩分片 `packs/*.zbin`（总计约 135.95 MB，含本次 A1+B2+D 无损追加 269 包 +19.35 MB），完全零数据库与后端算力开销。 |
| `vinyl/index.html` | 嵌入/独立黑胶工坊 | 物理黑胶压盘与声学实验工坊：新增 `@media (max-width: 680px)` 与 `?mobile=1` 竖屏自适应排版及 `touch-action: none` 防滚动误触搓盘，兼顾桌面双栏与手机竖屏；修复 Android 字体 `33.3` 显示。 |
| `samples/piano-bank.js` | 离线音频桥接包 | Salamander Yamaha C5 大三角钢琴 22 点小三度实录采样 Base64 桥接包，支持 `file://` 双击断网零报错秒解。 |
| `samples/ensemble-bank.js` | 离线音频桥接包 | 其余 8 套本地核心真乐器（钢弦木吉他、Rhodes 电钢、弦乐群、小提琴、大提琴、电贝斯、录音室架子鼓、爵士真刷鼓）多点采样桥接包。 |
| `samples/<instrument>/*.mp3` | 原始音频采样 | 各本地乐器原始分音高/鼓件 MP3 采样文件，作为 HTTP 服务静态回退源。 |
| `samples/CREDITS.md` | 许可声明 | 记录 Salamander Grand Piano (CC-BY 3.0)、FluidR3_GM (MIT)、Tone.js & TidalCycles 采样的开源协议与署名。 |
| `feedback.html` | 精简云端共享建议表 | 免登录 5 秒填写（类型 + 一句话内容 + 选填昵称），直连腾讯云开发 PostgreSQL `public.shiyue_suggestions` 实时展示共享建议列表，支持分类筛选、按最新/最热排序、原子点赞 `+1` 附议及一键导出带 UTF-8 BOM 的 Excel（`.csv`）表格文档，严格 `0 <canvas>`。 |
| `core/community-feedback.js` | 共享建议与 QQ 交流群组件 | 桌面、手机与建议表页共用：提供「建议/群」弹窗（集成全新黑胶项目头像、共享建议表格直达卡、QQ 群 `1140338577` 洁净二维码与一键复制群号）及体验 42 秒后的可关闭轻量提醒条；并与黑胶导出交付中心底栏联动。 |
| `assets/` | 品牌图标、社群与冰霜压花纹理素材 | 包含源自黑胶主视觉精制的 QQ 群高清头像 `shiyue-qq-avatar.png`（`1024×1024`）、多尺寸项目图标 `shiyue-icon-512/192/64.png`、浏览器标签页矢量图标 `shiyue-vinyl-icon.svg`、洁净裁剪的官方 QQ 群二维码 `qq-group-qr.jpg`，以及桌面端 `A4` 暖杏香槟米冰霜压花播放横幅专用三层超轻量光学纹理 `frosted-bump/valley/spec.webp`（合计 143 KB）。 |
| `cloudbase/migrations/` | PG 版本化数据库迁移 | 存放 `20261214152200_create_shiyue_suggestions.sql`，定义精简建议表结构、倒序/热门索引、防删改最小权限 `GRANT` + `RLS` 策略及原子递增附议 RPC `shiyue_upvote_suggestion(bigint)`。 |
| `poster/` | A2 4K 路演海报与排版源文件 | 包含 `roadshow_poster.html`（可随时修改文案/展位号的 3:4 矢量排印源）、`shiyue_roadshow_poster_A2_4K.png`（`3600×4800` 真 4K 无损印刷图，218 DPI）、`shiyue_roadshow_poster_A2_4K_print.jpg`（印刷厂高画质版）及 `assets/`（Banana 3 暖白黑胶主视觉、星空 Gemini 透明精抠 3x 立绘与 ECC-H 高容错腾讯云真矢量 SVG 二维码）。 |
| `README.md` | 仓库首页说明 | 独立仓库简介、核心亮点、本地启动、目录结构与快捷键说明。 |
| `GUIDE.md` | 用户操作手册 | 面向玩家的各舞台玩法、交响厅互动、黑胶工坊操作与 18 套乐器速查。 |
| `PROJECT_REPORT.md` | 项目技术汇报 | 持续维护的架构、文件职责、调用链、测试用例、日志排查与变更历史。 |
| `HANDOVER.md` | 项目完整交接文档 | 面向后续开发者/新会话 AI/路演负责人的全链路工程、云端运维、脚本与避坑交接手册。 |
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
4. **自适应密纹物理沟槽与路演级 WAV 导出交付闭环**：`vinyl/index.html` 接收母带 → 动态调用 `configureDiscGeometry(turns, sampleRate)` 调整沟槽圈数与损伤场精度（经典 0~4 号盘保持 18 圈，6 号视乐盘全曲自适应 18~334 圈），HUD 实时显示 `MM:SS / MM:SS · 第 XXX/XXX 圈`，支持拖臂任意跳段、搓盘、倒转、唱头滤波、划痕卡槽、热烤抖晃、40× 显微镜同步；点击「`↓ 导出 WAV`」后生成直观中文文件名 `视乐黑胶_<曲名>_<HHMM>.wav`，嵌入态通过 Transferable Zero-Copy `postMessage({ type: 'shiyue:vinyl_exported', wavBuffer })` 移交顶层 `ShiyueVinylExport` 弹出全宽交付中心（现场试听 + 手机一键系统原生分享存「文件」App/发微信 + 桌面自选文件夹 + 微信防拦截引导 + 按机型精准定位文件步骤），并在顶栏显示「`🎧 已导出 (N)`」随时重开。

### 3.3 万首零算力静态分片云曲库搜歌即播与防崩链路
1. **按需懒加载与双语智能检索**：桌面点「`云曲库`」（或按 `/`）/ 手机点「`搜歌`」→ 首开仅加载 `manifest.json` 与默认 `zh_pop.json`（Gzip 仅 83 KB）毫秒出列表；切换其他分类按需拉取单块索引，输入关键词且当前分类无结果时以并发上限 3 的限流队列自动扩展至全库 10,000 首检索；支持中英文歌名、简繁归一化、作曲家/游戏/动漫/国歌中文别名（如 `卡农`/`贝多芬`/`宫崎骏`/`马里奥`/`中国国歌`）、全拼及拼音首字母。
2. **手势解锁、双通道解压与分层防爆缓存**：点击曲目行 → **同步在点击手势内解锁 `AudioContext` 穿透手机 iOS / 微信自动播放限制** → `fetchMidiArrayBuffer(track)` 依次查：① IndexedDB（`shiyue_midi_cache_v1`，超 180 首自动按 LRU 清理防爆存储）；② 内存已解压整包 LRU（24 包，同包相邻 8–14 首 0 流量 0 解压秒开）；③ 高优先级拉取均值 41.8 KB 的 Gzip `.zbin` 分片（弱网自动重试 1 次）→ 优先通过 C++ 原生 `DecompressionStream('gzip')`（<1ms）解压，老旧设备自动回退内置纯 JS RFC 1951 `inflateRaw`（~4ms）并校验 `MThd` 魔数。
3. **O(1) 跨端分享直链与自动配器**：点「`分享此曲`」生成目录根路径直链（如 `?track=zh0001` / `?track=cls0001`）；好友打开时 `getTrackById()` 根据 ID 前缀直接命中唯一所属分类块（免拉全库），手机端自动跳转 `mobile.html` 并弹出好友点歌横幅，点击即自动配器 18 套真实乐器开奏。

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
| `TC-10K-1` | 万首 7 大分类按需懒加载、动态热搜与跨分类双语搜索 | 运行 `verify_shiyue_cloud_10k.js`：桌面（`1440×900` / `1280×720` / `760×900`）与移动（`390×844` / `360×800`）全部严格 `0 <canvas>`、`ox=0, oy=0`、0 报错；首开云曲库仅请求 `zh_pop.json` 1 块；切换「古典钢琴」热搜即时切为 `卡农/贝多芬/肖邦…`；在华语标签搜「中国国歌」自动跨全库命中《中国国歌 · 义勇军进行曲》；7 大分类双语关键词（`宫崎骏` 51 / `泰坦尼克` 2 / `马里奥` 86 / `迈克尔杰克逊` 17 / `塔雷加` 35 / `梁祝` 5 / `ghsy` 3）全部命中。 | 通过（退出码 0，0 报错） |
| `TC-10K-2` | 双通道 Gzip `.zbin` 解压与老旧设备纯 JS 兜底校验 | 桌面端点击《卡农 Canon · dance remix》与移动端点击《超级马里奥》通过原生 `DecompressionStream('gzip')` 毫秒解压 `.zbin` 自动开奏；并在浏览器中强制置空 `window.DecompressionStream` 模拟老旧 iOS 15 走纯 JS RFC 1951 `inflateRaw` 兜底通道，成功解压《泰坦尼克号 (My Heart Will Go On)》（20,659 字节，`MThd` 校验通过）。 | 通过 |
| `TC-10K-3` | O(1) 分享直链精准定位与旧链向后兼容 | 访问 `?track=cls0001` 仅拉取 `classical.json` 1 块（免拉全库）加载维瓦尔第《Spring》；手机 UA 访问旧链接 `/?track=zh0001` 自动路由 `mobile.html?track=zh0001` 且仅拉 `zh_pop.json` 1 块并弹出《七里香完整版 · 周杰伦》点歌横幅。 | 通过 |
| `TC-10K-4` | 内置浏览器万首多分类视觉与交互验收 | 在 Antigravity 内置浏览器（`1280×800`）核验 8 个分类胶囊两行齐整无遮挡、切分类热搜实时切换、搜「卡农」点击加载 `classical_003.zbin`（200 OK）后自动配器为「流行交响弦乐团」持续推进演奏、4 组原生表单控件同步律动。 | 通过（截图逐项核验） |
| `TC-10K-5` | 腾讯云上海站万首压缩分片公网手机端 E2E 验收 | 清理旧 749 个未压缩 `.bin` 后部署 1,557 个万首压缩分片文件与双端前端至 `/shiyue/`；公网直连校验 `manifest.json`（v2, `totalTracks=10000`, `cats=7`, `packs=1549`）与多分类 `.zbin`（`gzipMagic=true`）均返 `200 OK`；无头 Chrome 模拟 iPhone 直连公网 `mobile.html` 搜「卡农」自动拉取 `classical_003.zbin` 并自动开奏，0 报错。 | 通过 |
| `TC-VE1` | 手机多机型与桌面黑胶导出交付中心全链路回归 | 运行 `verify_vinyl_export_sheet.js` 覆盖 Android Chrome（顶层弹出抽屉 + `视乐黑胶_*.wav` + `<audio>` + `🎧 已导出 (1)` 重开）、iPhone Safari（Web Share API `{ files }` 真实传出 2.85 MB `audio/wav` 文件对象 + Safari/文件 App 指路）、微信内置浏览器（自动弹出防拦截引导 + 隐藏无效下载 + 复制链接去系统浏览器 + 保留试听）、Windows 桌面端与独立 `vinyl/index.html`，全部 `0 <canvas>`、`ox=0, oy=0`、0 报错；并在内置浏览器 `390×844` 完成视觉排版截图验收。 | 通过（退出码 0，0 报错） |
| `TC-POSTER1` | A2 3:4 4K 路演海报排版清晰度、字体加载与真实二维码解码验收 | 通过 `render_4k_poster.py` 在 2× DPR 下无损渲染 `3600×4800` PNG 与高画质 JPG；校验 `Source Han Serif SC Heavy`、`HarmonyOS Sans SC Bold`、`Noto Sans SC Medium`、`MiSans` 4 套中文字体 100% 加载成功；经全览与 3 组局部特写核验消除卡片擦边、外框擦碰与光斑边界；使用 `jsQR` 直接对 4K 成品 PNG 裁剪出的 `548×548` 二维码像素实测解码，100% 逐字命中腾讯云线上主入口 `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/`。 | 通过（4K 像素实测解码精确匹配） |
| `TC-COMM1` | 全新黑胶项目图标、QQ 交流群弹窗与云端精简共享建议表全链路验收 | 运行 `verify_community_and_sheet.py` 覆盖桌面（`1440×900` / `1280×720` / `760×900`）、手机（`390×844` / `360×800`）与 `feedback.html` 双端，全部 `0 <canvas>`、`ox=0, oy=0`、0 报错、新黑胶图标 100% 正常加载；实测腾讯云 PG REST 读（200）、写（201）、原子附议 RPC（200）及匿名删除拦截（401 `42501`）；增量上线腾讯云上海站并完成公网 HTTPS 验活。 | 通过（退出码 0，公网连通） |
| `TC-15K-1` | A+B 精品去重增量扩容（10,000 → 15,796 首）离线与公网全链路验收 | 仅白名单解压 A（`小MIDI`）+ B 精选纯 `.mid`（12,825 文件，0 `.exe`，跳过 `118389` 镜像与练习碎片/重复国歌/DOS 8.3 乱缩写），全局 SHA-256 + 曲名双重去重净增 `+5,796` 首至 `15,796` 首（原有 10,000 首 ID 与 1,549 旧分片 100% 锁定不动）；运行 `node --test tests/catalog.test.cjs` 5/5 全绿、`verify_15k_local.js` 双端全绿、`verify_online_15k.js` 公网腾讯云手机端直连新曲 `zh1769` 与搜「皇后乐队」155 首全绿 0 报错。 | 通过（全绿，0 报错） |
| `TC-UI-SEARCH` | 双端深墨绿指挥台「搜歌」按键质感与响应验收 | 在 Antigravity 内置浏览器分别于桌面（`1440×900`）与手机（`390×844`）验收新升级的翡翠釉面「搜歌」按键：桌面 `103.5×40 px`、手机 `72.1×38 px` 与同排按钮齐平无换行/无溢出、`0 <canvas>`、0 报错；点击均可正常拉起 15,796 首云曲库弹窗/抽屉并顺利关闭；离线曲库单测 `node --test tests/catalog.test.cjs` 5/5 全绿。 | 通过（双端截图核验） |
| `TC-CHAT-1` | 共享建议表「乐友闲聊」栏目数据库迁移与双端验收 | 执行 `tcb db pg migration up -e square-skunk-d0gab3zbhc73fea03 --yes` 推送 `20261215112000_add_chat_category_to_shiyue_suggestions.sql`（`Local: 2 / Remote: 2` 同步成功），在保留原有 RLS 安全边界前提下扩展 `category` CHECK 约束至 4 栏目；在 Antigravity 内置浏览器（桌面 `1280×860` / 手机 `390×844`）验收 4 个发帖分类胶囊与 5 个筛选按钮均单行不溢出、`0 <canvas>`、0 报错，点击「乐友闲聊」引导语与筛选态正常切换，且未污染线上正式表数据。 | 通过（迁移成功 + 双端截图核验） |
| `TC-ZH-134` | 华语遗珠板块 1 / 3 / 4 无损追加（15,796 → 15,892 首）离线与内置浏览器验收 | 仅针对板块 1（本地零收录 `+36` 首）、板块 3（250 带歌词库/罗大佑/Big5 破译 `+10` 首）与板块 4（白名单纯 `.mid` 解压 8034 铃声中文子目录 661 首并人工精筛高质大曲 `+50` 首，跳过板块 2 短版升级与一切重复/杂项）执行 Append-Only 增量追加（净增 `+96` 首，仅新增 9 个 `.zbin` 分片 / 432.2 KB，既有 15,796 首 ID 与 2,412 旧分片零改动）；`node --test tests/catalog.test.cjs` 5/5 全绿（6.76s）；在 Antigravity 内置浏览器（`1440×900`）核验总库 `15892` 首（华语 `2152` 首）、精准命中《今天你要嫁给我》《野百合也有春天》《爱火》《一想到你呀》，实播《一想到你呀》成功加载 `zh_pop_266.zbin`（200 OK）并推进播放，严格 `0 <canvas>`、0 报错、0 404。 | 通过（单测 5/5 + 实播截图核验） |
| `TC-ABD-16K` | A1 + B2 + D Append-Only 无损扩容（15,892 → 16,795 首，+903 首）离线单测与全局去重校验 | 以 Append-Only 追加 A1 日系全量纯净（`+373`，含 ZARD 乱码曲名修复与小松未步 RIFF-RMID 剥壳救回）、B2 欧美全明星（`+517`，实字节全局 SHA-256 拦截 21 首隐藏异名撞库 + 9 首批内同字节 + 3 首坏头，13 首好莱坞大片原声分流 `ost_anime`，504 首流行/摇滚进 `west_pop`）与 D 古典钢琴（`+13`，含 `MEMO0.TXT` 破译曲）；新增 269 个 `.zbin`（+19.35 MB Gzip），既有 2,421 旧分片 0 修改 0 删除，全库 16,795 首 SHA-256 零重复；运行 `node --test tests/catalog.test.cjs` 5/5 全绿（6.7s）。 | 通过（单测 5/5 + 全局去重 0 撞库） |
| `TC-UI-POOL` | 桌面端 A4 冰霜压花横幅 + B3-1 柑橘汽水橙烤漆键帽 + C2 极简歌名 + D3 浅滩泳池无阻尼滑水与 16,795 首实播真机验收 | 在 Antigravity 内置浏览器（`1440×900`）实测新版 `index.html`：主文档严格 `0 <canvas>`、`ox=0`、0 console error、0 404；3 张 `assets/frosted-*.webp` 全返 `200 OK`；`B3-1` 柑橘汽水橙立体机械键帽（`35px` 顶面 + `4px` 深橙键壁）与邻侧「压制黑胶」底边齐平，点击顺利拉起 `16795` 首云曲库并精准搜播 `ZARD`《转动命运之轮》（`ost_anime_288.zbin` `200 OK`）、`Coldplay`《Yellow》/《Clocks》与肖邦《第一叙事曲》；`D3` 浅滩泳池顶栏单行无挤压，真实鼠标按住拖拽 `290px` 甩滑进入 `is-dragging is-sliding is-free-gliding` 并无阻尼惯性滑停自动切舞台且 `#stage-legend` 自动隐藏，再鼠标直接点击「表单交响」「滑块磁流」点切回位 100% 灵敏、`#stage-legend` 优雅恢复 `《歌名》`。 | 通过（全链路截图与拖拽/点击双测） |
| `TC-STEM-QUAD` | 桌面端左侧 S3 六味强化冰霜 + 防弹回独立音量/增强碎沙冰 + 第 2/3/4 象限对齐四法则（第 1 象限保持原样）双视口验收 | 在 Antigravity 内置浏览器（`1440×900` & `1280×720`）及素颜模式实测：① 升级 `symphony-audio-engine.js?v=20261215.2` + 前端本地兜底后，拖动和弦（`39%`）/鼓组（`134%`）音量静置 650ms 绝不弹回，增强 +35% 碎沙冰粒子峰值 42–47 颗并在 1s 内自动清零回收；② 第 1 象限（右上 `#quad-chord`）严格保留原版 `12×6 = 72` 复选框 + 底部红虚线鼓点行 + `C~B` 12 半音字母条；③ 第 2/3/4 象限对齐顶部单独页虚线底板与 4 法则胶囊（示波 `拨弦/共振/弹珠/手绘`、磁流 `磁流/环面/干涉/漩涡` 缩放零重叠、浮雕 `海啸/火山/瀑布/旋臂` 绿/黄/红三色峰谷齐全），全部可切换且严格 `0 <canvas>`、`ox=0, oy=0`、0 报错、0 404。 | 通过（双视口 + 素颜截图逐项核验） |
| `TC-MOB-SYNC` | 手机端双视口同步升级验收（A4 冰霜播放器 + B3-1 搜歌键帽 + D3 浅滩泳池导航 + 乐团 S3 强化冰霜/独立音量/碎沙冰） | 在 Antigravity 内置浏览器实测 `mobile.html`（`390×844` 与 `360×800` 双视口）：`canvasCount=0`、0 console error、0 404（`studio.css?v=4`、`symphony-audio-engine.js?v=20261215.2`、`frosted-*.webp` 全 200）、无横向溢出；5 键播控栏单行对齐不裁切；底部泳池导航点击切页与按住无阻尼甩滑切页双通；「乐团」Tab 4 张 S3 冰霜卡完整呈现，拖动和弦音量至 `43%` 迸发 47 颗碎沙冰且静置 700ms 绝不弹回、1.6s 清零回收，点「↺ 还原」全部归 `100%`；云曲库抽屉验证 `16795 首 · 7 个分类`；离线曲库单测 `node --test tests/catalog.test.cjs` 5/5 PASS（7645ms）。 | 通过（双视口截图与交互全通过） |
| `TC-M1D1-AVD` | 双端 M1 宽域冰霜直滑舱 + 桌面 D1 等高节拍脉搏卡 + Android Studio 虚拟机真机触控精修验收 | ① Android Studio 虚拟机 `TianBangBang_API35`（Android 15, `1080×2400`）Chrome 真机实测 `mobile.html`：修复 `.m-stem-frost-card` 缺少 `flex-shrink: 0` 引发的卡片挤扁裁切 Bug，4 张 S3 冰霜卡纹理零接缝完整展开；真机手指横滑和弦 M1 胶囊滑槽至 `46%` 丝滑跟手、迸发薄荷绿碎沙冰粒子且静置不弹回，单指轻点数字秒归 `100%`；直接从贝斯 M1 滑槽纵向划屏滚至页面底部（鼓组卡 + 底部操作区），依托智能横纵方向判别与 `280ms` 防误调护盾，滚屏丝滑且贝斯稳锁 `100%` 零误改；② Antigravity 内置浏览器实测 `index.html`：`1440×900` 下 4 张声部冰霜卡 `92.83px`、第 5 张 D1 节拍脉搏卡 `92.00px`（误差仅 `0.83px`），`1280×720` 下 4 卡 `73.85px`、D1 卡 `73.00px`（误差仅 `0.85px`），均满足 `ox=0, oy=0`、0 报错、0 404、`0 <canvas>`，M1 胶囊拖动至 `42%` 生成 23 颗碎沙冰不弹回、轻点归 `100%`，播放时 4 拍灯与 BPM 动态跳动，素颜模式 `X` 干净退化；③ 离线曲库单测 `node --test tests/catalog.test.cjs` 5/5 PASS（10.28s）。 | 通过（安卓真机多轮截图 + 桌面双视口像素对齐全绿） |
| `TC-Q34-DJ` | 桌面第 4 象限 24 柱竖排频谱峡谷回归 + 第 3 象限放歌 DJ 扫频与高穿透贝斯即兴 + 手机端同步验收 | ① 桌面端 `index.html`（`1440×900`）：`#quad-meter` 渲染 24 根竖排原生三色 `<meter>`（`--meter-len: 232px` 满格竖条，播放起伏清晰），悬停第 8 柱亮起 `聚焦 279Hz (+7dB)`、点击触发 `底鼓重击 · 279Hz` 与峰值冲击波，素颜模式 `X` 仍维持 `rotate(-90deg)` 竖排不倒；放歌态按住拖拽 `#orch-range-grid` 即时激活 `.is-dj` 紫光场与 `DJ 5.5kHz · Q9.9 · R44` 炽热徽章（叠加音频引擎 `180Hz–14.5kHz` / `Q 1.8–13.0` 共振扫频 + 高八度贝斯挑弦泛音穿透），松手干净复位；② 手机端 `mobile.html`（`390×844`）：鼓组 16 柱按住第 4 柱即时显示 `底鼓 · 频段 #4 (+7dB)` 并敲鼓起浪，贝斯放歌态拖拽实时跳变 `DJ 349Hz · Q7.4 · L54` → `DJ 7.5kHz · Q5.7 · R55` 并叠加穿透贝斯即兴，松手复位；③ 双端 `0 <canvas>`、0 console error、0 404、无溢出，离线曲库单测 `node --test tests/catalog.test.cjs` 5/5 PASS（10.92s）。 | 通过（双端实测截图 + 5/5 单测全绿） |
| `TC-MOB-QUAD-A` | 手机端四音乐组件「方案 A · 白瓷画廊 × 8 色彩虹原味」双视口与全览原地互动验收 | 在 Antigravity 内置浏览器对 `mobile.html` 做 `390×844` 与 `360×800` 双视口、素颜及放歌态全览四组件原地直触验收：① 0 console error、0 失败请求、严格 `0 <canvas>`、双视口零横向溢出与零裁切；② 默认全览 4 张白瓷画廊卡（`174.4×214.7`）中 `ov-radio`/`ov-check` 呈现全 8 色、`ov-range` 动态流光、`ov-meter` 由 `ResizeObserver` 算满 `--ov-meter-len: 176px`（小屏 `157px`）且播放波动 `42~98`；③ 放歌态直接点划全览四象限全程停留在 `#ov-overview` 不跳转：左上 `#ov-radio-grid` 划动触发 `#mq-lead.is-engaged` 与 `波表 #8` 并显露「复位波表」可一键归位；右上 `#ov-check-grid` 点上半区显 `和弦 · D`、点底行分别触发 `即兴 · 底鼓/军鼓/镲片`；左下 `#ov-range-grid` 拖拽激活 `#ov-range-grid.is-dj` 径向紫光场与 `DJ 7.4kHz Q9.1` 并叠加穿透贝斯即兴；右下 `#ov-meter-grid` 按住第 3 柱高亮槽位并显 `底鼓+7dB` 敲鼓起浪；④ 顶部标签仍可随时手动切单声部大触控板；素颜下 12 柱竖排 `<meter>` 仍保 `10×175px` 竖立；离线单测 `node --test tests/catalog.test.cjs` 5/5 PASS。 | 通过（双视口 + 全览原地直触 + 素颜 + 5/5 单测全绿） |

---

### 4.2 曲库完整性与交互回归

在仓库根目录运行 `node --test tests/catalog.test.cjs`（Node.js 20 或更高版本，无需联网或安装依赖）。测试读取实际分类和分片，逐首检查 ID 唯一性、MIDI 文件头和切片长度，同时验证关键词排序、分页、分享直链、并发请求复用、失败重试和截断分片的恢复。文件检查不代表逐首试听。

2026-12-14 本地验证通过。5 项测试覆盖 10,000 首曲目和 1,549 个分片。Chrome 桌面和手机视口测试中，延迟两个采样包时仍可打开曲库，没有额外下载单音 MP3。延迟分类响应后切回华语流行，列表仍显示最后输入的歌手。中文输入法选词、分页、索引失败后重试和双击打开时的 9 套本地采样解码均通过。桌面回归使用临时脚本副本，按当前 PNG 品牌图标检查实际加载宽度，替代历史 SVG 选择器。

## 5. 运行日志说明

- **运行模式**：《视乐》为纯客户端静态应用，无服务端日志文件；全部运行期状态与诊断信息输出在浏览器开发者工具（DevTools）的 **Console** 与 **Network** 面板。
- **关键观测项与排查方式**：
  1. **无声音或音频挂起**：浏览器自动播放策略要求首次发声由用户点击或按键触发；确认右上角「声音」按钮处于开启状态且 `AudioContext.state === 'running'`。
  2. **本地采样加载排查**：检查 Network 中 `./samples/piano-bank.js` 与 `./samples/ensemble-bank.js` 是否返回 `200`（离线双击时检查 `window.__SYMPHONY_LOCAL_BANKS__` 已挂载全部 9 套本地真乐器键）。
  3. **云端扩展乐器断网回退**：切换云端 9 套乐器若离线或 CDN 受限，Console 仅记轻量降级日志，引擎会自动平滑回退到同家族本地真乐器，不中断演奏。
  4. **黑胶工坊联机排查**：确认 `<iframe id="vinyl-frame">` 的 `src` 指向 `./vinyl/index.html?embed=shiyue` 且同源/正常响应 `200`，检查 Console 无 `postMessage` 异常。
  5. **云曲库拉取与解压缓存排查**：云曲库依赖 HTTP/HTTPS 协议按需拉取 `./catalog/manifest.json`、`chunks/*.json` 与 Gzip 压缩分片 `packs/*.zbin`（`file://` 双击模式会自动提示需在 HTTP/线上打开）；若某曲加载失败，检查 Network 中 `.zbin` 返回 `200` 且首 2 字节为 `1F 8B`（Gzip 魔数），现代浏览器走 `DecompressionStream('gzip')`、老旧环境自动走内置纯 JS `inflateRaw` 兜底；必要时可在 Application → IndexedDB 中清理 `shiyue_midi_cache_v1`（系统会在超 180 首时自动淘汰最老缓存）。

---

## 6. 修改记录

| 日期 | 变更摘要 | 涉及文件 | 变更原因 |
| --- | --- | --- | --- |
| 2026-12-16 | **手机端全览 2×2 四音乐组件改为原地直接触控互动（不跳转单声部）**：移除此前点击全览卡片跳转单声部视图的逻辑（手动放大仍通过顶部 `旋律/和弦/贝斯/频谱` 标签切换），为手机全览 2×2 四象限全部接通与电脑端一致的即时声画反馈：① 左上 `#ov-radio-grid` 按住/划动直接重塑泛音波表、发出旋律即兴加花并亮电蓝框与「复位波表」；② 右上 `#ov-check-grid` 按住/划动触发锁调和弦或底行红虚线鼓点（底鼓/军鼓/镲片）并叠加 `ovCheckEnergy` 衰减余晖；③ 左下 `#ov-range-grid` 放歌态按住拖拽即时激活全曲 DJ 共振扫频+声像摆动+`.is-dj` 径向紫光场+高穿透贝斯即兴+16 滑块磁吸变紫，松手平滑复原；④ 右下 `#ov-meter-grid` 按住/划动即刻 `+7dB` 聚焦该频段、高亮槽位并敲鼓触发 `ovMeterImpulse` 冲击波冲顶三色峰。经内置浏览器放歌态 7 项实测全绿并推送 GitHub 与腾讯云。 | `mobile.html`, `PROJECT_REPORT.md` | 响应用户反馈：放歌时在手机全览界面点击四个音乐组件应与电脑一样直接在当前界面发声并获得实时反馈，而不是跳转到单独乐器界面。 |
| 2026-12-16 | **手机端四大音乐组件视觉全面升级（「方案 A · 白瓷画廊 × 8 色彩虹原味」）**：① 将 `mobile.html`「交响」页 2×2 全览四象限与 4 大单声部展开触控板统一升级为桌面同源纯白高光瓷板（暖米画廊舞台底 + 旋律/贝斯精密虚线画廊内框 + 四声部色点白瓷标题胶囊，且支持轻点全览卡片直达对应单声部大触控板）；② 完整移植桌面端 `.t-0`~`.t-7` 8 色全光谱色阶，改造原单调单色控件：主旋律 `<radio>` 配备极细竖向参考弦、淡蓝中轴线与逐列 8 色彩虹珍珠波浪；和弦 `<checkbox>` 升级为高音烈焰橙 / 中低电蓝翠绿 / 半选电光紫三态灯阵 + 最底行红虚线打击乐垫（底鼓绯红/军鼓琥珀/镲片湛蓝）与等宽音阶脚标（全览 `C..A` / 展开 `C..C'`）；贝斯 `<range>` 升级为随振幅与磁心动态流转的 8 色磁流阵并在放歌 DJ 拖拽时点亮 `.is-dj` 径向紫光场；架子鼓 `<meter>` 通过 `ResizeObserver` 按容器实高动态算满 `--ov-meter-len` / `--big-meter-len`（告别旧版 `72px` 矮细柱），柱身加粗挺拔并强化高对比三色能量峰，素颜模式保持竖排不倒；③ 经内置浏览器 `390×844` & `360×800` 双手机视口实测及离线曲库 5/5 单测通过，推送 GitHub 并增量同步腾讯云上海站 `/shiyue/`。 | `mobile.html`, `PROJECT_REPORT.md` | 响应用户选定「方案 A」，让手机端四大音乐组件拥有与电脑端一致的画廊质感、全光谱绚丽色彩与强视觉冲击力。 |
| 2026-12-16 | **桌面第 4 象限 24 根竖排频谱峡谷回归 + 双端第 3 象限放歌 DJ 共振扫频与高穿透贝斯即兴增强**：① 将桌面端右下 `#quad-meter`（录音室架子鼓）从视觉对比度偏弱的 10×7 横向浮雕海替换回高对比度经典 `24 × 竖排原生三色 <meter>` 频谱峡谷（`ResizeObserver` 动态算 `--meter-len` 顶满纵高、悬停 `+7dB` 频段聚焦、点击单柱即兴敲鼓与冲击波、素颜 `X` 模式保持 `rotate(-90deg)` 竖排不塌陷）；② 强化 `core/symphony-audio-engine.js` 的 `setDjFilter`（`180Hz–14.5kHz`、`Q 1.8–13.0`、`pan ±78%`）并在 `triggerImprovisation('bass')` 放歌合奏态叠加高八度清脆挑弦泛音（Slap / Octave Pop）穿透伴奏低频；③ 桌面端左下 `#orch-range-grid` 在保留 10×6 滑块磁流 4 法则视觉的前提下，完整接回放歌时按住拖拽（点在网格或单个滑块上均联动）实时激活 DJ 共振滤波扫频 + 左右声像摆动 + `.is-dj` 紫光场与炽热参数徽章 + 高穿透贝斯即兴，松手平滑复原；④ 手机端 `mobile.html` 同步升级「贝斯」触控板（DJ 扫频徽章精确到 Hz/Q/Pan 并叠加高穿透贝斯即兴，待机可弹）与「鼓组」16 根竖排频谱柱（按住聚焦 `+7dB` 同时敲鼓起浪）。双端经内置浏览器实测与离线曲库单测 5/5 PASS。 | `index.html`, `mobile.html`, `core/symphony-audio-engine.js`, `PROJECT_REPORT.md` | 响应用户通过并排对比两天前版本（`ae0ebb0`）提出的精准反馈：旧版 24 柱竖排架子鼓视觉表现更鲜明，且新版放歌时滑块磁流组件的即兴声音不够明显。 |
| 2026-12-16 | **双端声部音量 M1 宽域冰霜直滑舱 + 桌面 D1 等高节拍脉搏卡 + 手机顶栏「进群」更名为「交流」+ Android 虚拟机真机触控精修**：① 定位并彻底根治手机端「乐团」页 Flex 压缩截断 Bug（为 `.m-stem-frost-card` 与 `.m-card` 补齐 `flex-shrink: 0`），同时将冰霜压花纹理改为 `136% no-repeat` 消除平铺竖缝、将右上角「开启」药丸升级为各声部同色清透白胶囊、美化纤细冰霜电平光带、扩大底部滚动安全留白，并将手机端顶栏 `#m-btn-community` 按钮文案由「进群」改为更易点击的「交流」（与桌面端保持统一）；② 手机端与桌面端同步落地 `M1 · 宽域冰霜直滑舱`（独立磨砂白胶囊滑槽、声部淡彩静音双态图标、加粗渐变滑轨与大圆钮、拖动亮边反馈、单指/单击百分比徽章一键归 `100%`），并在手机端结合 Android Studio 虚拟机（`TianBangBang_API35`）真机实测新增「横滑锁死调音 / 纵滑放行滚屏 + 280ms 防误调护盾」手势判别；③ 桌面端左侧第 5 张「节拍脉搏」落地 `D1 · 三层舒展折纸 + 四拍指示灯`，在 `1440×900`（`92px` vs `92.83px`）与 `1280×720`（`73px` vs `73.85px`）双视口下与上方 4 张声部卡实现亚像素级 1:1 等高对齐，顶部实时同步曲目 BPM、底部 4 颗琥珀节拍灯与步数随节拍跳动；双端兼容素颜模式与严格 `0 <canvas>`，经安卓真机与内置浏览器双视口实测全过，单测 5/5 PASS。 | `mobile.html`, `index.html`, `PROJECT_REPORT.md` | 响应用户选定的 `M1 + D1`（电脑同步 `M1`）方案与手机顶栏按钮更名为「交流」的需求，根治手机端声部卡拥挤截断与滑动误触痛点，并解决桌面端节拍脉搏卡偏小不协调的问题。 |
| 2026-12-15 | **双端终版合龙：桌面端左侧 S3 六味强化冰霜 + 四声部独立音量/增强碎沙冰 + 右侧第 2/3/4 象限对齐四法则（第 1 象限保持原版）+ 手机端全面同步与双端上云**：① `core/symphony-audio-engine.js` 新增四声部 `0%–150%` 实时分轨增益与离线黑胶混缩同步（并升级脚本缓存号 `?v=20261215.2` + 前端本地防弹回双保险，根治外部浏览器缓存导致滑块松手弹回的问题）；② 桌面端左侧 6 卡落地 `S3` 六味强化冰霜压花 + 增强 +35% 清晰度四色动态碎沙冰粒子（严格 `0 <canvas>`）；③ 桌面端右侧严格保留第 1 象限（右上 `12×6` 和弦鼓点灯阵 + `C~B` 字母条）原样不变，将第 2（示波）、第 3（磁流，优化防重叠缩放比例）、第 4（仪表浮雕，补足绿/黄/红三色波峰）象限在虚线画廊底板与 4 套物理法则上全面对齐顶部单独页；④ 手机端 `mobile.html` + `assets/studio.css?v=4` 全面同步 `A4` 暖杏香槟米冰霜播放器、`B3-1` 柑橘汽水橙机械搜歌键帽、底部 `D3` 浅滩泳池 × 奶油白浮圈触屏无阻尼滑动/点切导航及「乐团」Tab 四声部 `S3` 强化冰霜卡 + 防弹回独立音量与碎沙冰粒子特效；经双端 4 视口（桌面 `1440×900` / `1280×720`、手机 `390×844` / `360×800`）内置浏览器实测与 `node --test tests/catalog.test.cjs` 5/5 PASS，推送 GitHub 并以两步零停机发布至腾讯云国内上海站 `/shiyue/` 完成公网验活。 | `core/symphony-audio-engine.js`, `index.html`, `mobile.html`, `assets/studio.css`, `assets/frosted-{bump,valley,spec}.webp`, `catalog/*`, `PROJECT_REPORT.md`, `HANDOFF.md`, `TODO.md` | 完成用户确认的全部桌面端打磨、手机端全量同步、云曲库 `16,795` 首扩容及 GitHub + 腾讯云正式发版。 |
| 2026-12-15 | **桌面端全套视觉交互定案（A4 暖杏香槟米冰霜横幅 + B3-1 柑橘汽水橙烤漆立体键帽 + C2 雅致书名号极简图例 + D3 浅滩泳池无阻尼滑动划水）与 A1 + B2 + D 曲库无损扩容（15,892 → 16,795 首，+903 首）**：① 基于用户上传锤纹压花参考图生成 3 张超轻量 WebP 光学纹理（143 KB）并以纯 CSS 5 层光学融合落地 `A4` 暖杏香槟米冰霜压花播放横幅（焦糖深棕播放键、琥珀进度条、深黑曜石暗金黑胶键）；② 将 `#orch-btn-cloud-lib` 升级为 `B3-1` 柑橘汽水橙糖果烤漆立体机械键帽（`#FF772B` 微凹瓷釉顶面 + `4px` `#C4400B` 物理侧壁 + 悬停微抬蓄力 + `4px` 物理咔哒下沉，与压制黑胶底线齐平）；③ 重构 `#stage-legend` 为 `C2` 淡金灰书名号雅致版（仅显 `《歌名 · 歌手》` 或 `《歌名》`，独奏无歌自动隐藏边框无缝闭合）；④ 将顶部 7 舞台切换升级为 `D3` 日系静谧浅滩池 × 奶油白简约浮圈（严格 `0 <canvas>`，支持鼠标/触屏按住 1:1 无阻尼自由拖拽、低摩擦水面惯性甩滑、遇池壁柔和弹水、沿途实时文字反色/开尔文尾波/微溅水珠与克制清泉微音效，并延迟指针捕获确保原生点击 100% 灵敏，兼容快捷键 `1~7` 与素颜模式）；⑤ Append-Only 无损追加日系全轨 A1（+373）、欧美全明星 B2（+517，含 13 首好莱坞大片原声与中文俗称别名）及古典钢琴 D（+13），新增 269 个 `.zbin`（+19.35 MB Gzip），旧 2,421 分片与 15,892 ID 零改动，同步更新 `mobile.html` 曲数文案并通过 5/5 离线单测与内置浏览器拖拽/点击/实播全验收。 | `index.html`, `assets/frosted-{bump,valley,spec}.webp`, `catalog/manifest.json`, `catalog/chunks/{ost_anime,west_pop,classical}.json`, `catalog/packs/*.zbin` (+269), `mobile.html`, `PROJECT_REPORT.md` | 响应用户拍板的 A4 横幅、B3-1 柑橘汽水橙键帽、C2/1B/方案 2 图例、D3 浅滩泳池无阻尼滑动与 A1+B2+D 曲库扩容方案（待用户确认本地体验满意后，立即同步至手机端对应组件并统一推送 GitHub 与腾讯云）。 |
| 2026-12-15 | **华语遗珠板块 1 / 3 / 4 无损增量扩容（15,796 → 15,892 首，+96 首）**：严格跳过板块 2，精选追加板块 1 本地零收录华语金曲（+36 首，含《今天你要嫁给我》《她的背影》《午夜怨曲》《爱就一个字》《过火》《白月光》《蝴蝶飞呀》《精忠报国》《光阴的故事》等）、板块 3 歌词库与 Big5/拼音破译遗珠（+10 首，含张国荣《爱火》、王杰《今生无悔》《无悔无憾》、罗大佑《闪亮的日子》《野百合也有春天》、Beyond《金属狂人（Live）》、王菲《玩具》、F.I.R.《Lydia》、S.H.E《I.O.I.O》等）及板块 4 白名单提取并人工精筛的 8034 铃声中文完整大曲（+50 首，含张惠妹《一想到你呀》、张学友《还是觉得你最好》、张信哲《从开始到现在》、陈慧琳《大日子》《不如跳舞》、蔡依林《说爱你》、莫文蔚/张洪量《广岛之恋》、陈奕迅《兄妹》、许志安《昨迟人》、林子祥《男儿当自强》、罗晓音 1996 原版《剑侠情缘》、传统民乐《百鸟朝凤》等）；采用 Append-Only 锁死既有 15,796 首 ID 与 2,412 旧 `.zbin` 分片不动，仅新增 9 个 `.zbin`（432.2 KB Gzip），同步更新 `mobile.html` 曲库总数提示并通过 5/5 离线单测与内置浏览器实播验收。 | `catalog/manifest.json`, `catalog/chunks/{zh_pop,ost_anime,game,folk_world}.json`, `catalog/packs/*.zbin` (+9), `mobile.html`, `PROJECT_REPORT.md`, `HANDOVER.md` | 响应用户补录华语板块 1、3、4 精选未上架曲目且不做其他无关改动的需求。 |
| 2026-12-15 | **共享建议表新增「乐友闲聊」栏目（PostgreSQL 迁移 + 前端全联动）**：新增版本化迁移 `cloudbase/migrations/20261215112000_add_chat_category_to_shiyue_suggestions.sql` 并推送至腾讯云开发 PostgreSQL，幂等扩展 `public.shiyue_suggestions` 的 `category` CHECK 约束支持 `'乐友闲聊'`（完整保留原有 RLS 权限隔离）；更新 `feedback.html` 加入「乐友闲聊」发帖胶囊、专属翡翠绿标签徽标、筛选入口、按栏目自动切换的输入框引导语及提交后智能保留筛选视角，并在内置浏览器完成桌面/手机双端视觉与交互验收。 | `cloudbase/migrations/20261215112000_add_chat_category_to_shiyue_suggestions.sql`, `feedback.html`, `PROJECT_REPORT.md`, `HANDOVER.md` | 响应用户在共享建议表中新增一个供大家自由闲聊交流的栏目的需求。 |
| 2026-12-15 | **升级桌面端与手机端墨绿控制台「搜歌」按键视觉质感**：将原本隐没在 `#173735` 深墨绿底中的半透明细框按钮升级为克制复古的「翡翠釉面实体键帽」（`#399f86 → #1e6958` 立体渐变、顶沿倒角微高光、淡玉缘亮边与底部实体落影），内置暖香槟白线性放大镜 SVG 图标（桌面端附精致 `/` 快捷键小标，窄屏自动隐藏；手机端同步微调 5 键列宽比例确保 350px/390px 宽舒不换行，并将 `studio.css` 版本号升至 `?v=3`），兼容素颜透视模式并通过内置浏览器双端截图与离线回归验收。 | `index.html`, `mobile.html`, `assets/studio.css`, `PROJECT_REPORT.md` | 响应用户让「搜歌」按键一眼醒目且具高级质感、但不过度浮夸的视觉打磨需求。 |
| 2026-12-15 | **A+B 梯队精品去重增量扩容（10,000 → 15,796 首，+5,796 首）并两步零停机上线腾讯云**：从原始 RAR 仅白名单安全解压 A（`小MIDI` 港台/周杰伦/老歌/欧美/日韩）与 B 精选单源目录共 12,825 个纯 `.mid` 至 `D:\MIDI_Curated_Extra\`（0 `.exe`，彻底跳过 `118389` 镜像重复、吉他扫弦练习碎片、重复国歌及不可读 8.3 DOS 缩写）；经跨库 SHA-256 + 歌名双重去重后，100% 锁定原有 10,000 首 ID 与 1,549 旧 `.zbin` 分片不动，增量追加 5,796 首高质量曲目至 863 个新 `.zbin`（+52.97 MB Gzip，重点补强欧美摇滚/流行 `+4,732`、影视动漫 `+388`、华语流行 `+302`、古典 `+187`、游戏 `+97`、圣诞童谣 `+90`）；同步更新 `mobile.html` 入口提示、通过 15,796 首全库单测与腾讯云公网手机 E2E 验收并同步 GitHub。 | `catalog/manifest.json`, `catalog/chunks/*.json`, `catalog/packs/*.zbin` (+863), `mobile.html`, `PROJECT_REPORT.md`, `HANDOVER.md` | 响应用户筛选未解压 A+B 梯队精品且去除重复与可疑文件继续加歌的需求，实现零停机、旧分享链接 100% 兼容的无损扩容。 |
| 2026-12-15 | **同步 GitHub 最新 3 笔提交（`ae0ebb0` → `230a51e` → `6fed87c`）至腾讯云上海站 `/shiyue/`**：完成 5 项离线曲库单测、JS 语法与子路径兼容性检查，按先样式/内核后页面的顺序增量上传 10 个生产前端文件（含新增 `assets/studio.css`）；全部 10 个公网 HTTPS URL 实测 `200 OK` 且字节数 100% 一致，并通过公网手机端万首云曲库搜歌与播放 E2E 验收（0 报错）。 | `assets/studio.css`, `index.html`, `mobile.html`, `feedback.html`, `vinyl/index.html`, `core/*`, `PROJECT_REPORT.md`, `HANDOVER.md` | 响应用户将 GitHub 上最新 UI 与性能优化改版同步发布至腾讯云国内静态站点的需求。 |
| 2026-12-15 | 手机端仅为顶部播放器保留新版样式，恢复原版四声部外观、待机动画和标签切换，保留精简文案。已在四种手机宽度下比对 102 个控件并验证播放和搜歌。 | `mobile.html`、`assets/studio.css` | 保留原版交互，避免播放器样式影响其他区域。 |
| 2026-12-15 | 桌面端保留原版舞台，顶部整合播放、搜歌与压制黑胶。手机端更新四声部配色，支持轻触放大。精简指南、实况、黑胶、导出与反馈文案。已验证双端播放和搜歌、手机声部切换、WAV 导出及离线曲库测试。 | `index.html`、`mobile.html`、`assets/studio.css`、`vinyl/index.html`、`feedback.html`、`core/` | 减少操作与阅读负担，保留桌面原有布局。 |
| 2026-12-14 | 双端异步预载采样，统一云曲库搜索与翻页。输入时忽略过期响应，关键词支持按时长或音符数排序。增加超时、失败重试、分片长度校验和离线测试。 | `index.html`、`mobile.html`、`core/symphony-audio-engine.js`、`core/midi-cloud-catalog.js`、`tests/catalog.test.cjs` | 减少首屏等待，避免弱网或连续搜索时显示旧结果。 |
| 2026-12-14 | **编写独立仓库全链路交接文档 `HANDOVER.md`**：系统梳理线上腾讯云/GitHub 双线入口、核心代码与万首云曲库/D 盘视频与 MIDI 母库映射、6 条产品与数据隔离红线、18 套乐器与万首 `.zbin` 分片运维、PG 共享建议表审核 SQL、A2 4K 海报改字重导步骤、全套回归命令、腾讯云 `/shiyue/` 增量部署 SOP 与 10 条历史避雷清单。 | `HANDOVER.md`, `PROJECT_REPORT.md` | 响应用户编写项目交接文档需求，确保后续接手开发、路演运维或新对话接力零信息损耗。 |
| 2026-12-14 | **品牌黑胶唱片图标全端换新 + 提建议/QQ 交流群（`1140338577`）+ 精简云端共享建议表格上线**：基于暖白鎏金黑胶主视觉精制全套项目图标（`1024×1024` QQ 群头像 `assets/shiyue-qq-avatar.png`、`512/192/64` PNG 与 `64px` 矢量 SVG Favicon）并替换桌面/手机/黑胶三端品牌标与页签图标；通过 CloudBase PG 版本化迁移新建 `public.shiyue_suggestions` 表（配置防删改 RLS + 原子 `+1` 附议 RPC）并上线精简实时共享建议表页 `feedback.html`（免登录直填、分类筛选、点赞附议与一键导出 Excel CSV）；新增双端共享组件 `core/community-feedback.js`（集成共享建议表入口、洁净 QQ 群二维码、一键复制群号 `1140338577` 及 42s 温和可关闭轻提醒），同时在桌面顶栏/底栏、手机顶栏/指南与黑胶导出交付中心底栏全链路贯通并增量部署腾讯云上海站。 | `assets/*`, `core/community-feedback.js`, `core/vinyl-export-sheet.js`, `feedback.html`, `cloudbase/migrations/20261214152200_create_shiyue_suggestions.sql`, `index.html`, `mobile.html`, `vinyl/index.html`, `PROJECT_REPORT.md` | 满足用户“统一采用黑胶唱片作为项目图标与 QQ 群头像、在网页中温和提醒使用者提建议/加入 QQ 群 `1140338577` 并内置一个精简共享建议收集表格”的需求。 |
| 2026-12-14 | **新增 A2 3:4 4K 暖白工业画报路演海报**：采用 Google Flow（Nano Banana 3）生成无人物 2K 暖白黑胶与立体原生表单控件主视觉，结合原版星空 Gemini Q 版角色高精度边缘连通去底（3× 放大零走样）、ECC-H 30% 高容错真矢量 SVG 腾讯云入口二维码及 `Source Han Serif SC Heavy` / `HarmonyOS Sans SC Bold` 博物馆级排印，在 Chromium 2× DPR 下导出精确 `3600×4800 px`（218 DPI @ A2 3:4）无损 PNG 与高画质印刷 JPG，并经局部特写视觉核验与 `jsQR` 像素级扫码真解码 100% 匹配验收。 | `poster/roadshow_poster.html`, `poster/shiyue_roadshow_poster_A2_4K.png`, `poster/shiyue_roadshow_poster_A2_4K_print.jpg`, `poster/assets/*`, `PROJECT_REPORT.md` | 响应用户为线下路演制作 4K A2 3:4 暖白工业黑胶风格宣传海报（融合 Gemini 形象、精简核心卖点与真实可扫腾讯云体验二维码）的需求。 |
| 2026-12-14 | **路演级「黑胶唱片导出交付中心」上线**：新增共享组件 `core/vinyl-export-sheet.js` 并与 `vinyl/index.html`、`index.html`、`mobile.html` 打通零拷贝顶层导出通信（`shiyue:vinyl_exported` / `shiyue:open_export_sheet`）；导出文件名升级为易辨识中文名 `视乐黑胶_<曲名>_<HHMM>.wav`，导出后立即在顶层弹出交付中心，内置原生 `<audio>` 现场试听、手机端 Web Share API Level 2 一键发送到微信或存到「文件」App、桌面端 `showSaveFilePicker` 自选保存文件夹、新页面直开音频、一键复制文件名、按机型/浏览器（微信/iOS Safari/Android Chrome/华为/小米/OPPO/vivo/QQ/夸克/桌面）精准定位文件指引，以及顶栏「`🎧 已导出 (N)`」唱片盒随时回看入口；已增量部署腾讯云上海站并同步 GitHub。 | `core/vinyl-export-sheet.js`, `vinyl/index.html`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 解决路演现场手机端导出黑胶 WAV 后不知道文件下载到哪里、微信内置浏览器拦截直接下载以及无法快捷转发/查看文件的痛点。 |
| 2026-12-14 | **万首防崩云曲库 2.0 扩容上线**：从 `D:\MIDI_Curated\` 30,496 首候选多核解析清洗、全局 SHA-256 去重并按大众常听优先级精准收敛至 **10,000 首** 7 大黄金分类（华语流行 1,768 · 影视动漫 1,232 · 古典钢琴 3,039 · 经典游戏 2,279 · 欧美爵士 443 · 吉他指弹 1,013 · 民乐童谣与各国国歌 226），100% 锁定 `zh0001`~`zh1768` 旧分享 ID 不漂移；引入 **Gzip 预压缩分片 `.zbin`** 将 277.81 MB 原始 MIDI 压降至 **63.21 MB**（1,549 包，均包 **41.8 KB**，压缩比 22.8%）；升级 `core/midi-cloud-catalog.js` 支持按需单分类懒加载、并发上限 3 限流与弱网重试、双通道解压（原生 `DecompressionStream('gzip')` + 内置纯 JS RFC 1951 `inflateRaw` 老旧设备兜底）、O(1) 前缀分享直链定位与 180 首自动淘汰 IndexedDB 缓存；双端 UI 升级为 7 大分类胶囊、随分类动态切换的专属热搜词及未命中自动跨全库检索；清理远端旧未压缩包并全量上线腾讯云国内上海站 `/shiyue/`，通过公网手机端 E2E 与内置浏览器验收。 | `core/midi-cloud-catalog.js`, `catalog/*`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 响应用户将云曲库拓展至 10,000 首大众常听曲目并确保数据库与后端高并发零崩溃的需求，通过零数据库纯静态 Gzip 分片与前端防崩策略兼顾手机端极速秒播、低托管空间占用与万级并发稳定性。 |
| 2026-12-14 | 从 40 万 MIDI 压缩包白名单安全过滤（屏蔽 144 个 `.exe` 与杂项）高速抽取 29 个精品目录共 33,804 首纯 MIDI 至 `D:\MIDI_Curated\`，并首批清洗去重打包 **1,768 首华语流行精选完整曲目** 为零算力静态分片曲库（`catalog/manifest.json` + `237 KB` 拼音首字母索引 + `749` 个均值 61 KB `.bin` 分片包）；新增双端共享引擎 `core/midi-cloud-catalog.js`（简繁/拼音/首字母排序、高优先级 Range/200 自适应拉取、LRU + IndexedDB 本地缓存、跨端直链 `?track=xxx`），全面接入桌面端「云曲库」弹层（`/` 快捷键）与手机端「搜歌」抽屉/随机一首/好友点歌横幅，并将 751 个曲库文件与双端前端增量部署至腾讯云开发国内站 `/shiyue/` 通过公网实测。 | `core/midi-cloud-catalog.js`, `catalog/*`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 满足用户“极速安全解压 MIDI 曲库至 D 盘、接入视乐建库搜索并自动播放、让朋友在手机端免翻墙秒搜秒听”的核心需求，同时规避体验版 PG 数据库算力耗尽风险。 |
| 2026-12-13 | 通过腾讯云开发 CloudBase 国内站（`ap-shanghai` 环境 `square-skunk-d0gab3zbhc73fea03`）独立子目录 `/shiyue/` 全量上传 129 个纯净静态文件，上线中国大陆手机直连长期静态站点 `https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/`，同步更新 `README.md` 与 `PROJECT_REPORT.md`。 | `README.md`, `PROJECT_REPORT.md` | 解决中国大陆手机直连不上 GitHub Pages 及海外测试域受限的问题，提供稳定直连的腾讯云国内长期静态访问地址。 |
| 2026-12-13 | 新增 `.nojekyll` 零转换标记并正式开通 **GitHub Pages 永久静态托管**（`https://phhde2006.github.io/shiyue/`），全相对路径零改动支持电脑/手机双端自动分流与直连访问，同步更新 `README.md` 与 `PROJECT_REPORT.md`。 | `.nojekyll`, `README.md`, `PROJECT_REPORT.md` | 解决 EdgeOne 默认测试域名在手机直连受限及用户担忧临时过期的问题，提供永久稳定可一直访问的纯静态线上地址。 |
| 2026-12-13 | 彻底突破黑胶工坊原 32.4s / 18 圈时长上限：将 `renderVinylMasterPCM()` 升级为整曲自适应密纹 LP 离线混缩（最长支持 10 分钟 / 334 圈，≤4 分钟 44.1kHz、4~10 分钟自适应 32kHz，改用 L1 缓存驻留 4 路环形梳状混响原地混缩使内存减半、渲染提速，并支持分段微让出与实时进度反馈）；重构 `vinyl/index.html` 为动态 `configureDiscGeometry(turns, sampleRate)` 物理架构（内置盘保持 18 圈，视乐盘自适应 18~334 圈密纹间距），HUD 升级显示 `当前时间 / 总时长 · 第 XXX/XXX 圈`，盘心纸标与划痕/烤弯/显微镜/完整 WAV 导出全链路同步适配。 | `core/symphony-audio-engine.js`, `vinyl/index.html`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 解决用户反馈“黑胶 32.4 秒太短不足以装下一首较长完整歌曲”的问题。 |
| 2026-12-13 | 新增内置曲目《第57次取消发送》（源自原版 MIDI 1,665 音符 B 大调 85 BPM 精编，默认 Salamander 音乐厅大三角钢琴独奏、鼓组休止）；收紧桌面与手机双端导入及拖拽入口为仅支持 `.mid / .midi` 标准乐谱；新增桌面/手机双端「找 MIDI / 找谱」免费搜谱跳转弹层（支持关键词直达 BitMidi / FreeMidi / MidiWorld、复制关键词直达 MidiShow / VGMusic 以及 Spotify Basic Pitch 免费音频转 MIDI；误传非 MIDI 文件时自动弹出并预填曲名）。 | `core/symphony-director-pack.js`, `core/symphony-audio-engine.js`, `index.html`, `mobile.html`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md` | 响应用户新增《第57次取消发送》、限制导入仅支持 MIDI 并提供免费 MIDI 网站搜索跳转的需求。 |
| 2026-12-13 | 修复上传任意本地音频（WAV/MP3/M4A/OGG/FLAC/MP4）离线自动扒谱时因 `melEArr` 拼写笔误触发的 `ReferenceError` 崩溃（修正为 `melArr`）；完善空文件与浏览器 `decodeAudioData` 失败时的清晰中文提示；扩展桌面/手机文件选择器及全局拖拽接收舱以原生支持 `.mp4` / `.webm` / `.opus` / `.mov`（含音轨视频文件直接抽取音轨演奏与压黑胶）。 | `core/symphony-audio-engine.js`, `core/symphony-director-pack.js`, `index.html`, `mobile.html`, `PROJECT_REPORT.md` | 解决用户反馈线上上传 WAV / MP3 / MP4 全部解析失败的问题。 |
| 2026-12-13 | 抽离共享音频与曲谱内核至 `core/`；新增手机专属零 Canvas 前端 `mobile.html`、根路径自动识别路由（含微信/Android/iOS/窄屏与 `?view=desktop` 互切）及 `vinyl/index.html` 竖屏触控搓盘适配；在 Android Studio 虚拟机 `TianBangBang_API35` 实机验收并修复了移动端 12 根 `<meter>` 频柱 Flex 溢出、首屏异步采样加速、黑胶去重顶栏与 Android `33.3` 缺字细节。 | `index.html`, `mobile.html`, `core/*`, `vinyl/index.html`, `README.md`, `PROJECT_REPORT.md` | 新增面向手机用户的专属前端与自动分流，确保朋友在手机上打开链接即获得原生应用级体验。 |
| 2026-12-13 | 从 `html-arena` 抽离组建独立仓库 `shiyue`，根路径 `/` 直接提供《视乐》主程序，内嵌黑胶工坊迁移至 `vinyl/index.html` 并更新 iframe 相对路径，新增独立 `README.md`、`GUIDE.md`、`PROJECT_REPORT.md` 与 `.gitignore`，准备部署至腾讯云 EdgeOne Makers 供外部公开访问。 | `index.html`, `vinyl/index.html`, `samples/*`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md`, `.gitignore` | 满足“视乐单独建仓 + 前端部署至腾讯云供朋友访问”的交付需求。 |
