# 《视乐（ShiYue）》项目技术汇报文档

> 本文档面向项目维护者与协作者，记录独立仓库 `shiyue` 的系统架构、文件职责、核心功能调用链、验收测试、运行日志排查与演进变更记录。

---

## 1. 项目架构图

```mermaid
flowchart TB
  User["用户浏览器 (桌面 / 窄分屏 / 离线 file:// / 腾讯云静态托管)"] --> Entry["index.html<br/>《视乐》主应用容器"]

  subgraph Core["主应用核心模块（严格 0 Canvas）"]
    Topbar["顶栏导航与全局控制<br/>7 舞台切换 / 素颜(X) / 3D(V) / 探针 / 指南(?) / 声音"]
    OrchStage["第 1 舞台：表单交响厅<br/>168 radio + 72 checkbox + 36 range + 24 meter + details"]
    SoloStages["第 2~6 舞台：五大独奏原生控件装置<br/>磁流 / 示波 / 光影 / 浮雕 / 虹膜"]
    GuideModal["交互式 6 分页玩法指南弹层"]
    AudioDSP["SymphonyAudioEngine<br/>SMF MIDI 解析 · 离线锁调扒谱 · 4 声部动态配器 · 实时交叉推子"]
    PCMRenderer["renderVinylMasterPCM()<br/>纯内存 Float32Array 32.4s 极速离线压盘混音器"]
  end

  subgraph Assets["本地离线采样层 (samples/)"]
    PianoBank["piano-bank.js + samples/piano/<br/>Salamander 大三角钢琴 22 点采样"]
    EnsembleBank["ensemble-bank.js + 7 组目录<br/>8 套本地真乐器采样"]
    CloudCDN["FluidR3_GM 云端按需扩展<br/>9 套风格化真乐器（断网自动回退）"]
  end

  subgraph VinylStage["第 7 舞台：物理黑胶压盘工坊 (iframe 隔离)"]
    Bridge["postMessage 双向总线<br/>(Transferable Float32Array Zero-Copy)"]
    VinylApp["vinyl/index.html?embed=shiyue<br/>18 圈螺旋沟槽引擎 · 三代唱头 · 物理划痕/烤弯 · 40× 显微镜 · WAV 导出"]
  end

  Entry --> Topbar
  Entry --> OrchStage
  Entry --> SoloStages
  Entry --> GuideModal
  OrchStage --> AudioDSP
  SoloStages --> AudioDSP
  AudioDSP --> PianoBank
  AudioDSP --> EnsembleBank
  AudioDSP -.联网按需加载.-> CloudCDN
  OrchStage --> PCMRenderer
  PCMRenderer --> Bridge
  Bridge <--> VinylApp
```

---

## 2. 文件职责说明

| 路径 | 类型 | 核心职责 |
| --- | --- | --- |
| `index.html` | 主应用单页 | 《视乐》完整前端实现：定制 SVG 品牌徽标、7 舞台切换框架、前 6 舞台严格 `0 <canvas>` 原生表单视觉引擎、`SymphonyAudioEngine`（Web Audio DSP / SMF MIDI 解析 / 离线自动扒谱 / 18 套真实乐器管理 / 4 首内置曲目含原版《Never Gonna Give You Up》精编 / 一键默认乐器还原）、`renderVinylMasterPCM()` 离线黑胶母带混缩、与黑胶工坊 `postMessage` 桥接器及 6 分页内置指南。 |
| `vinyl/index.html` | 嵌入/独立子应用 | 物理黑胶压盘与声学实验工坊（脱胎自《声纹凿刻仪 1924》）：支持独立双击打开，亦支持 `?embed=shiyue` 窄屏与嵌入联动模式；实现 18 圈真实振幅螺旋沟槽、三代唱头声学模型（1924 机械号角 / 1972 动磁 / 1989 激光干涉）、搓盘/倒放/惯性滑停、物理划痕跳针、热烤翘曲、灰尘绒刷、40× 暗场光学显微镜、红宝石直刻工坊与 `.wav` 导出。 |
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
1. **入口触发**：点击内置示范曲（如 `Never Gonna`）或拖入本地 `.mid / .mp3 / .wav` 文件 → `OrchestraEngine.loadBuiltInScore()` / `loadUploadedFile()`。
2. **解析与配器推导**：
   - MIDI 走零依赖 SMF 二进制解析器（提取 Tempo、GM Program 0–127、声道与多声部音符）；
   - 音频走 `OfflineAudioContext` + Radix-2 FFT + Krumhansl 调性锁死自动扒谱；
   - `deriveDefaultLineup()` 根据实际活跃声部与乐器映射生成默认乐器阵容（休止声部自动标记并收纳），同步锁定 `defaultLineup` 供「`↺ 一键默认`」随时一键还原。
3. **发声与多点采样调度**：`SymphonyAudioEngine` 查表 `INSTRUMENT_CATALOG` → 优先解码 `window.__SYMPHONY_LOCAL_BANKS__`（9 套本地离线真采样桥接包），云端乐器按需拉取并缓存在内存 `AudioBuffer`（断网自动回退同家族真乐器）→ 按调度时钟发声并经四路分频、DJ 扫频共振与主母线输出。
4. **60fps 纯表单视觉驱动**：`sampleFrame(nowMs)` 输出归一化频谱/Chroma/基频/音符触发帧 → 直接写入 `168 × <radio>`、`72 × <checkbox>`、`36 × <range>`、`24 × <meter>`、`<progress>` 与 `<details>` DOM 状态（零 `<canvas>`）。

### 3.2 一键压制实体黑胶闭环链路
1. **触发压盘**：用户在表单交响厅点击「`● 压制黑胶`」（或黑胶台顶栏「`✦ 压入视乐`」）→ `VinylWorkshopBridge.pressFromOrchestra()`。
2. **极速离线混缩**：暂停实时合奏 → `renderVinylMasterPCM()` 在纯内存 `Float32Array` 中按当前曲目、实时所选乐器组合、各声部物理开关与交叉推子权重合成 `32.4s` 单声道母带波形（耗时 ~`0.3s`）。
3. **跨 Frame 零拷贝传输**：`ensureFrameMounted()` 按需挂载 `<iframe src="./vinyl/index.html?embed=shiyue">` → 通过 `postMessage({ type: 'shiyue:press_master', pcm, sampleRate, title, subtitle }, '*', [pcm.buffer])` 零拷贝送入工坊。
4. **物理沟槽压制与导出**：`vinyl/index.html` 接收母带 → 写入 18 圈螺旋物理沟槽与自定义盘心纸标 → 启动黑胶转盘物理引擎（支持搓盘、倒转、唱头滤波、划痕卡槽、热烤抖晃、40× 显微镜同步）→ 点击「`↓ 导出 WAV`」离线编码导出完整黑胶质感 `.wav`。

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

---

## 5. 运行日志说明

- **运行模式**：《视乐》为纯客户端静态应用，无服务端日志文件；全部运行期状态与诊断信息输出在浏览器开发者工具（DevTools）的 **Console** 与 **Network** 面板。
- **关键观测项与排查方式**：
  1. **无声音或音频挂起**：浏览器自动播放策略要求首次发声由用户点击或按键触发；确认右上角「声音」按钮处于开启状态且 `AudioContext.state === 'running'`。
  2. **本地采样加载排查**：检查 Network 中 `./samples/piano-bank.js` 与 `./samples/ensemble-bank.js` 是否返回 `200`（离线双击时检查 `window.__SYMPHONY_LOCAL_BANKS__` 已挂载全部 9 套本地真乐器键）。
  3. **云端扩展乐器断网回退**：切换云端 9 套乐器若离线或 CDN 受限，Console 仅记轻量降级日志，引擎会自动平滑回退到同家族本地真乐器，不中断演奏。
  4. **黑胶工坊联机排查**：确认 `<iframe id="vinyl-frame">` 的 `src` 指向 `./vinyl/index.html?embed=shiyue` 且同源/正常响应 `200`，检查 Console 无 `postMessage` 异常。

---

## 6. 修改记录

| 日期 | 变更摘要 | 涉及文件 | 变更原因 |
| --- | --- | --- | --- |
| 2026-12-13 | 从 `html-arena` 抽离组建独立仓库 `shiyue`，根路径 `/` 直接提供《视乐》主程序，内嵌黑胶工坊迁移至 `vinyl/index.html` 并更新 iframe 相对路径，新增独立 `README.md`、`GUIDE.md`、`PROJECT_REPORT.md` 与 `.gitignore`，准备部署至腾讯云 EdgeOne Makers 供外部公开访问。 | `index.html`, `vinyl/index.html`, `samples/*`, `README.md`, `GUIDE.md`, `PROJECT_REPORT.md`, `.gitignore` | 满足“视乐单独建仓 + 前端部署至腾讯云供朋友访问”的交付需求。 |
