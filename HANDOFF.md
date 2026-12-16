# 项目交接文档（HANDOFF）

- **交接时间**：2026-12-16 12:48
- **当前分支 / 业务 Commit**：`main`（同步手机端全览 2×2 原地直接触控互动，业务代码与交接三件套同步推送 `origin/main` 与腾讯云上海站 `/shiyue/`）
- **验证基准**：
  - 静态语法与零 Canvas 校验（2026-12-16 12:45）：`index.html`（12,923 行 / 444,359 B，`canvasTags=0, syntaxErr=0`）、`mobile.html`（5,984 行 / 209,049 B，`canvasTags=0, inlineScripts=2, syntaxErr=0`）、`feedback.html`（768 行 / 24,458 B，`canvasTags=0, syntaxErr=0`）、`node --check core/symphony-audio-engine.js` 退出码 `0`
  - 离线曲库单元测试（2026-12-16 12:31）：`node --test tests/catalog.test.cjs` -> **5/5 PASS（14,547.1 ms，覆盖 16,795 首 / 2,690 分片）**
  - 手机端内置浏览器实测（2026-12-16 12:46，`390×844` 放歌态全览四组件原地直触 + `360×800` + 素颜）：`0 <canvas>`、0 console error、0 失败请求、无横向溢出；放歌态直接点划全览 4 组件全程停留在 `#ov-overview` 不跳转：`#ov-radio-grid` 划动触发 `波表 #8` 与「复位波表」可归位、`#ov-check-grid` 触发 `和弦 · D` 与 `即兴 · 底鼓/军鼓/镲片`、`#ov-range-grid` 拖拽激活 `.is-dj` 径向紫光场与 `DJ 7.4kHz Q9.1` 并松手归位、`#ov-meter-grid` 按住第 3 柱高亮槽位并显 `底鼓+7dB` 敲鼓起浪；顶部标签仍可随时手动切单声部大触控板
  - 腾讯云公网 HTTPS 字节级验活（2026-12-16 12:49）：`mobile.html`（209,049 B）、`index.html`（444,359 B）、`core/symphony-audio-engine.js?v=20261216.1`（237,851 B）、`feedback.html`（24,458 B）、`catalog/manifest.json`（`16,795` 首 / `7` 分类）全部 `HTTP 200` 且远端与本地逐字节一致（`ALL_ONLINE_CHECKS_PASSED`）

---

## 1. 项目当前目标

基于用户将当前版本与两天前经典版（`2026-12-14` · `ae0ebb0`）在内置浏览器并排对照后提出的体验痛点，完成双端两项核心视觉与听觉增强并全链路发版上线：
1. 将桌面端右下第 4 象限「录音室架子鼓」回归为经典高对比度 **24 根竖排原生三色 `<meter>` 频谱峡谷**（替换此前视觉对比偏弱的 10×7 横向浮雕海），保留悬停 `+7dB` 频段聚焦并叠加点击单柱即兴敲鼓与冲击波；
2. 解决桌面端左下第 3 象限「滑块磁流 / 指弹电贝斯」在**放歌时即兴声音不明显**的问题：保留 10×6 滑块磁流 4 法则视觉的同时，全面接回并强化全曲 **DJ 共振滤波扫频 + 立体声像摆动**，并在共享音频引擎中为放歌态贝斯即兴叠加高八度清脆挑弦泛音（Slap / Octave Pop）穿透伴奏；
3. 将上述鼓组频谱敲鼓与贝斯 DJ 扫频/高穿透即兴同步落地到手机端（`mobile.html`），升级脚本缓存版本号 `?v=20261216.1`，同步推送 GitHub `origin/main` 与腾讯云上海站 `/shiyue/` 并更新交接三件套。

---

## 2. 本轮实际完成的工作

- `[已实现且已测试]` **手机端四大音乐组件「方案 A · 白瓷画廊 × 8 色彩虹原味」视觉升级与全览 2×2 原地直接触控互动（`mobile.html`）**：
  - 全览 2×2 四象限与 4 个单声部展开触控板统一升级为纯白高光瓷画廊卡片（暖米底舞台 + 旋律/贝斯精密虚线画廊内框 + 声部色点白瓷胶囊 + 四声部激活高亮光环与实时参数角标），移除整卡点击跳转，确保在全览界面即可像电脑一样直接点划四个组件并获得声画反馈（手动切换单声部大触控板由顶部 `旋律/和弦/贝斯/频谱` 标签负责）；
  - 完整移植桌面端 `.t-0`~`.t-7` 8 色全光谱色阶并全线打通全览 2×2 原地互动：旋律 `<radio>` 配竖向微弦线、淡蓝中轴线、8 色彩虹波浪及原地划动改波表/即兴加花；和弦 `<checkbox>` 配高音烈焰橙/中低电蓝翠绿/半选电光紫三态灯阵 + 最底行红虚线鼓点垫 + 音阶脚标及原地点击/划动加花与打鼓；贝斯 `<range>` 配动态 8 色流光磁流阵 + 放歌原地拖拽直接触发全曲 DJ 共振扫频/声像摆动/`.is-dj` 径向紫光场/高穿透贝斯即兴；架子鼓 `<meter>` 通过 `ResizeObserver` 按容器实高动态算满 `--ov-meter-len` / `--big-meter-len`，按住原地 `+7dB` 聚焦高亮槽位并敲鼓触发冲击波；素颜模式保持竖排不倒；
  - 验证方式：内置浏览器 `390×844` 放歌态全览四组件原地直触 7/7 全部通过 + `360×800` + 素颜全通过，`node --test tests/catalog.test.cjs` 5/5 PASS（14.55s），推送 GitHub 并增量同步腾讯云上海站 `/shiyue/` 公网逐字节验活通过。

- `[已实现且已测试]` **共享音频内核 DJ 共振扫频强化与放歌态贝斯即兴穿透增强（`core/symphony-audio-engine.js` · Commit `63cce77`）**：
  - 将 `setDjFilter` 扫频范围拓宽至 `180Hz–14.5kHz`、共振 `Q` 值强化为 `1.8–13.0`（保留 `±78%` 左右立体声像摆动与松手 `0.12s` 防拉链噪平滑复原）；
  - 在 `triggerImprovisation('bass')` 中，当 `this.playing === true`（全曲合奏态）额外叠加一层高八度（`playedMidi + 12`）短时值清脆挑弦泛音（`vel * 0.72, 0.22s`），确保即兴贝斯颗粒感穿透伴奏低频；
  - 将 `index.html` 与 `mobile.html` 的引擎引用缓存号统一升至 `./core/symphony-audio-engine.js?v=20261216.1`，强制浏览器与微信绕开旧缓存。
  - 验证方式：`node --check core/symphony-audio-engine.js` 退出码 `0`；桌面与手机内置浏览器放歌态拖拽实测 DJ 扫频徽章与发声链路无报错。

- `[已实现且已测试]` **桌面端第 4 象限 24 根竖排频谱峡谷回归 + 第 3 象限放歌 DJ/贝斯即兴融合（`index.html`）**：
  - `#quad-meter` 替换为经典 `24 × 竖排原生三色 <meter>` 频谱峡谷（移除多余 `.quad-solo-match` 虚线与 `#orch-meter-modes` 胶囊，恢复 `ResizeObserver` 动态算 `--meter-len` 顶满纵高、悬停 `+7dB` 频段聚焦，并新增点击单柱触发对应底鼓/军鼓/镲片即兴与冲击波）；修正 `body.raw-mode .orch-meter-bar` 独立保留 `transform: rotate(-90deg) !important` 防素颜模式横倒；
  - `#orch-range-grid` 保留 10×6 滑块磁流与 4 法则（磁流/环面/干涉/漩涡），同时打通网格区与单个 `<input class="orch-range">` 双通道联动：放歌时按住任意位置拖拽均即时激活 `setDjFilter` + `.is-dj` 径向紫光场 + `DJ xxxHz · Qx.x · L/Rxx` 炽热徽章 + `0.98` 力度高穿透贝斯即兴，待机拖拽亦可连续锁调弹奏贝斯，松手统一 `endDj()` 平滑复原。
  - 验证方式：内置浏览器 `1440×900` 实测 `24` 根竖排频柱 `13×232px` 满格、悬停第 8 柱显示 `聚焦 279Hz (+7dB)`、点击触发 `底鼓重击 · 279Hz` 冲击波、放歌拖拽亮起 `.is-dj` 与 `DJ 5.5kHz · Q9.9 · R44` 并松手复位、素颜 `X` 仍保持 `13×247px` 竖排旋转、`0 <canvas>`、0 报错、0 溢出。

- `[已实现且已测试]` **手机端鼓组敲鼓脉冲与贝斯 DJ/高穿透即兴同步（`mobile.html`）**：
  - 交响厅「贝斯」触控板（`#big-range-grid`）放歌拖拽改为显示与桌面端一致的专业参数徽章 `DJ xxxHz · Qx.x · L/Rxx` 并同步叠加高穿透贝斯即兴拨弦（跨列节流 `95ms`），待机态拖拽亦可直接弹奏锁调贝斯；
  - 交响厅「鼓组」16 根竖排三色频谱柱（`#big-meter-grid`）新增 `bigMeterImpulse` 冲击波衰减与按住/划过即兴敲鼓（按低/中/高频区映射底鼓/军鼓/镲片），同时保留 `+7dB` 频段聚焦。
  - 验证方式：内置浏览器 `390×844` 手机竖屏实测鼓组按住第 4 柱跳出 `底鼓 · 频段 #4 (+7dB)`、贝斯放歌拖拽实时跳变 `DJ 349Hz · Q7.4 · L54` → `DJ 7.5kHz · Q5.7 · R55`、松手复位、`0 <canvas>`、0 console error、无横向溢出。

- `[已实现且已测试]` **项目汇报更新、GitHub 推送、腾讯云增量发版与公网字节级验活**：
  - 同步更新 `PROJECT_REPORT.md`（文件职责、`TC-Q34-DJ` 测试记录、`2026-12-16` 变更日志）并精确提交推送 `origin/main`（`00f7452..63cce77`）；
  - 增量上传 `index.html`、`mobile.html`、`core/symphony-audio-engine.js` 至腾讯云上海站 `/shiyue/`（未用 `--prune`、未触碰根路径 `/`），删除临时 stage 目录；
  - 验证方式：离线曲库单测 `node --test tests/catalog.test.cjs` 5/5 PASS（10.92s）；公网 HTTPS 防缓存逐字节验活返回 `ALL_ONLINE_CHECKS_PASSED`（3 个新文件与本地 100% 字节一致，`feedback.html` 与 `16,795` 首云曲库 `manifest.json` 全返 `HTTP 200`）。

---

## 3. 当前准确进度

| 模块 / 阶段 | 当前状态 | 准确说明 |
|---|---|---|
| 桌面端主工作台（`index.html`） | `[已实现且已测试]` | 7 舞台、A4 横幅、B3-1 搜歌键帽、C2 图例、D3 无阻尼泳池导航、S3 六味冰霜、M1 声部直滑舱、D1 等高脉搏四拍灯、第 1 象限原版和弦灯阵 + 第 2 象限示波 4 法则 + 第 3 象限磁流 4 法则融合 DJ 扫频与贝斯即兴 + 第 4 象限 24 根竖排三色频谱峡谷（`+7dB` 聚焦 + 点击敲鼓）均已上线并通过实测 |
| 手机端工作台（`mobile.html` + `assets/studio.css?v=4`） | `[已实现且已测试]` | A4 冰霜播放器、B3-1 键帽、顶栏「交流」、D3 底部泳池浮圈导航、交响四音乐组件「方案 A · 白瓷画廊 × 8 色彩虹原味」（全览+展开+卡片直达+满格三色频谱+DJ 径向紫光场与穿透即兴）、乐团 S3 无缝冰霜卡 + M1 直滑舱与 280ms 防误调护盾均已上线并通过双视口/真机实测 |
| 双端共享音频内核与 18 套真乐器（`core/symphony-audio-engine.js?v=20261216.1`） | `[已实现且已测试]` | 支持 SMF 解析、分轨 0%–150% 实时增益防弹回、增强 DJ 滤波扫频（`180Hz–14.5kHz / Q 1.8–13.0 / pan ±78%`）、放歌态高八度贝斯挑弦即兴穿透、离线黑胶最长 10 分钟混缩 |
| 16,795 首零算力云曲库（`catalog/` + `core/midi-cloud-catalog.js?v=20261215.2`） | `[已实现且已测试]` | 7 分类 / 2,690 个 `.zbin`（135.95 MB）已全量上线腾讯云，离线 5/5 单测与公网验活均通过 |
| 社区共享建议表与 QQ 群（`feedback.html` + `core/community-feedback.js`） | `[已实现且已测试]` | 含「点歌许愿 / 功能建议 / 问题反馈 / 乐友闲聊」4 栏目与 QQ 群 `1140338577`，公网 `HTTP 200` 免登录可用 |
| 旧版 `HANDOVER.md` 归档与路演运营后续 | `[尚未实现]` | 低优先级 P2 事项，待用户按需触发 |

---

## 4. 修改过的文件及修改内容

本轮业务提交 `63cce77`（及随后的交接文档提交）精确涉及以下文件：

| 文件路径 | 变更类型 | 修改内容摘要 | 状态 |
|---|---|---|---|
| `core/symphony-audio-engine.js` | 修改 | 增强 `setDjFilter` 扫频区间至 `180Hz–14.5kHz`、`Q` 值至 `1.8–13.0`；在 `triggerImprovisation('bass')` 放歌态叠加高八度清脆挑弦泛音穿透伴奏 | `[已实现且已测试]` |
| `index.html` | 修改 | 第 4 象限 `#quad-meter` 回归经典 24 根竖排原生三色 `<meter>` 频谱峡谷（含 `ResizeObserver` 纵高自适应、悬停 `+7dB` 聚焦、点击敲鼓冲击波及素颜 `X` 竖排修正）；第 3 象限 `#orch-range-grid` 保留 10×6 磁流 4 法则并打通网格与滑块双通道 DJ 共振扫频/声像摆动/高穿透贝斯即兴；音频引擎引用升至 `?v=20261216.1` | `[已实现且已测试]` |
| `mobile.html` | 修改 | 交响厅「贝斯」触控板同步桌面端 DJ 频点/Q/声像参数徽章与高穿透贝斯即兴（待机可弹）；「鼓组」16 根竖排频谱柱同步按住敲鼓与 `bigMeterImpulse` 冲击波；音频引擎引用升至 `?v=20261216.1` | `[已实现且已测试]` |
| `PROJECT_REPORT.md` | 修改 | 更新第 2 节文件职责、新增 `TC-Q34-DJ` 验收记录与 `2026-12-16` 变更日志 | `[已实现且已测试]` |
| `HANDOFF.md` / `PROJECT_CONTEXT.md` / `TODO.md` | 修改 | 按 `project-handoff` 规范完成 2026-12-16 交接三件套增量更新、交叉一致性审计并将提交推送至 `origin/main` | `[已实现且已测试]` |

---

## 5. 已验证有效的方案

- **桌面端第 3 象限「物理波场 + 全曲 DJ 扫频 + 高穿透贝斯即兴」双通道融合方案**：
  - 适用场景：滑块矩阵既要支持拖单个 `<input type="range">` 掀波，又要支持在放歌时按住任意位置产生强烈听觉即兴反馈。
  - 关键参数 / 配置：网格 `pointerdown/move` 与单滑块 `pointerdown/input` 共享 `applyDjFilterVisual` / `updateDjFromPointer`；`setDjFilter` 扫频 `180Hz–14.5kHz`、`Q 1.8–13.0`、`pan ±78%`；`triggerImprovisation('bass')` 在 `this.playing` 时额外叠加 `playedMidi + 12` 挑弦泛音；`window pointerup/cancel` 与 `lostpointercapture` 统一 `endDj()` 0.12s 平滑复原。
  - 验证命令与结果：内置浏览器 `1440×900` 放歌拖拽实测激活 `.is-dj` 与 `DJ 5.5kHz · Q9.9 · R44` 并松手归零；手机端 `390×844` 拖拽实测 `DJ 349Hz · Q7.4 · L54` → `DJ 7.5kHz · Q5.7 · R55` 全链路 0 报错。

- **桌面端第 4 象限 24 柱竖排三色频谱峡谷与素颜模式兼容**：
  - 适用场景：高节奏冲击力的纯原生 `<meter>` 频谱展示，兼容多分辨率高度与素颜模式（`X`）。
  - 关键参数 / 配置：`grid-template-columns: repeat(24, 1fr)` + `.orch-meter-bar { width: var(--meter-len, 146px); height: 13px; transform: translateZ(var(--z, 0px)) rotate(-90deg); }` + `ResizeObserver` 实时同步 `meterGrid.getBoundingClientRect().height - 14`；`body.raw-mode .orch-meter-bar` 独立保留 `transform: rotate(-90deg) !important;`。
  - 验证命令与结果：`1440×900` 实测 `24` 根频柱均为 `13×232px` 满格，悬停 `聚焦 279Hz (+7dB)`、点击 `底鼓重击 · 279Hz`，素颜 `X` 仍保持 `13×247px` 竖排不塌陷。

- **移动端原生 `<input type="range">` 横纵手势智能判别 + 280ms 防误调护盾**：
  - 适用场景：纵向可滚列表内嵌多个横向音量推子（Android Chrome / WebView）。
  - 关键参数 / 配置：`.m-stem-frost-card` 显式 `flex-shrink: 0`；滑槽保留 `touch-action: pan-y`；`touchmove` 位移 `>= 6px` 判定横滑锁屏调音或纵滑放行滚屏并施加 `vertSuppressUntil = performance.now() + 280` 护盾。
  - 验证命令与结果：Android 15 虚拟机 `TianBangBang_API35` 实测横滑和弦至 `46%`、纵滑过贝斯滑槽至页底贝斯稳锁 `100%` 零误改。

- **腾讯云 `/shiyue/` 增量发布与独立公网逐字节验活**：
  - 适用场景：日常前端迭代上线，严禁覆盖根路径 `/` 或误删既有 2,690 个 `.zbin` 分片。
  - 关键参数 / 配置：仅将修改文件复制到临时 stage 目录后执行 `tcb hosting deploy <stage_dir> shiyue -e square-skunk-d0gab3zbhc73fea03`（不带前导 `/`、严禁 `--prune`），随后运行公网带 `?cb=<ts>` 防缓存 HTTPS 逐字节与特征标记核验脚本。
  - 验证命令与结果：`ALL_ONLINE_CHECKS_PASSED`（`index.html`、`mobile.html`、`core/symphony-audio-engine.js?v=20261216.1` 与本地 100% 字节一致，`feedback.html` 与 `16,795` 首云曲库 `manifest.json` 均 `HTTP 200`）。

---

## 6. 尚未解决的问题

无阻塞性 Bug（本轮所有已确认功能均已完成双端验收、GitHub 推送与腾讯云公网逐字节验活）。仅记录两项低风险常规注意项：

1. **[P2] 本地会话仍留有临时预览与对照进程按需关闭**
   - **现状与影响**：本会话中曾启动本地最新版 `5189` 静态服务、两天前 `ae0ebb0` 对照 `5190` 静态服务（位于 scratch 临时目录）及 Android Studio 模拟器 `TianBangBang_API35`；若下一会话不再需要本地预览或并排对比，可按需停止释放本机内存。
2. **[P2] 仓库根目录同时存在旧版 `HANDOVER.md`（15,892 基线）与新版交接三件套**
   - **现状与影响**：`HANDOVER.md` 停留在 2026-12-15 早期基线，仅作历史运维参考，待用户确认后归档或合并。

---

## 7. 下一步最优先的具体任务

当前主线研发、双端同步、上线验活与交接归档均已收官，按优先级列出后续可随时承接的任务（与 `TODO.md` 严格一致）：

1. **[P2] 按需清理本地调试进程与临时对照目录**
   - 目标对象：本地 `5189` / `5190` Python HTTP 预览进程、Android Studio 模拟器 `TianBangBang_API35` 及会话 `scratch/shiyue_20261214_ae0ebb0`。
   - 完成标准（DoD）：在用户确认不再需要本地对比调试后安全释放端口与内存，不影响主仓库文件。
2. **[P2] 清理或归档旧版 `HANDOVER.md`**
   - 目标文件：`HANDOVER.md`、`PROJECT_CONTEXT.md`
   - 具体执行步骤：经用户确认后，将 `HANDOVER.md` 中仍有效的纯运维命令（PG 审核 SQL、A2 4K 海报重导流程）并入 `PROJECT_CONTEXT.md` 后归档/移除旧文档。
   - 完成标准（DoD）：仓库交接入口唯一清晰，无过时曲数与旧 UI 描述残留。
3. **[P2] 路演现场核验与按群内/共享表反馈持续补歌**
   - 目标文件：`catalog/*`、`feedback.html`、`poster/`
   - 具体执行步骤：实体打印 A2 4K 海报扫码复测；QQ 群 `1140338577` 换用 `assets/shiyue-qq-avatar.png`；收集 `feedback.html` 高票「点歌许愿」并严格按 Append-Only 流程从 `D:\MIDI_Curated\` 补录新 `.zbin` 分片（先传 `.zbin` 再传索引两步零停机上云）。
   - 完成标准（DoD）：新增曲目通过 `node --test tests/catalog.test.cjs` 5/5 PASS 且既有 ID 与旧分片零改动。

---

## 8. 已尝试但失败的方案

- **方案一：桌面端第 4 象限使用 10×7 横向 `<meter>` 仪表浮雕海替代 24 柱竖排频谱**
  - 尝试内容：将 `#quad-meter` 改成与「仪表浮雕」单独页同款的 10×7 小型横向 `<meter>` 网格。
  - 失败现象：用户与两天前版本（`ae0ebb0`）并排对比后反馈架子鼓视觉表现不够明显，缺乏整排竖向能量柱的高低起伏冲击力。
  - 失败原因与结论：在四象限浓缩空间里，70 格小横向柱振幅视觉对比度远不如 24 根撑满纵高的三色竖排频谱柱。已回归经典 24 根竖排原生三色频谱峡谷并叠加点击敲鼓冲击波（commit `63cce77`）。

- **方案二：桌面端第 3 象限仅靠 `0.65` 力度低音贝斯单音响应拖拽、删掉 `setDjFilter` 且单滑块 `stopPropagation()`**
  - 尝试内容：对齐「滑块磁流」单页 4 法则时移除了旧版 `setDjFilter` DJ 共振扫频逻辑，并在单个 `<input class="orch-range">` 的 `pointerdown` 中拦截冒泡。
  - 失败现象：放歌时四声部全编制齐奏，单音低频贝斯完全被伴奏淹没，且直接点滑块拖拽无法触发总线扫频，用户反馈“放歌时即兴声音不明显”。
  - 失败原因与结论：合奏播放态下最直观的即兴反馈是总线级 DJ 共振扫频 + 声像摆动叠加高八度挑弦泛音穿透；且必须让网格与单滑块双通道联动。已在 commit `63cce77` 彻底修复并同步手机端。

- **方案三：素颜模式对 `.orch-meter-bar` 统设 `transform: none !important`**
  - 尝试内容：在 `body.raw-mode` 中将 `.native-meter` 与 `.orch-meter-bar` 合并设置 `transform: none !important`。
  - 失败现象：会抹掉 24 根竖排频谱柱赖以立起的 `rotate(-90deg)`，导致素颜模式下频柱横倒重叠。
  - 失败原因与结论：须拆分规则，令 `body.raw-mode .orch-meter-bar` 单独保持 `transform: rotate(-90deg) !important; filter: none !important;`（commit `63cce77`）。

- **方案四：`tcb hosting deploy <dir> /shiyue ... --verify` 目标路径带前导斜杠 `/shiyue`**
  - 尝试内容：在 Windows 下运行 `tcb hosting deploy $stage /shiyue -e ... --entry "..." --verify`。
  - 失败现象：文件实际已全部成功上传到 `/shiyue/`，但 CLI 内置一致性校验因路径前导斜杠拼接差异误报 `missing=/shiyue/...` 并返回退出码 `5`。
  - 失败原因与结论：传目标子目录时应省略前导斜杠写成 `shiyue`，并以独立公网带时间戳防缓存的 HTTPS 逐字节比对脚本作为最终验活准绳。

- **方案五：手机端 `.m-stem-frost-card` 省略 `flex-shrink: 0`、滑槽写死 `touch-action: none`、不加 `280ms` 护盾及 `260px` 纹理平铺**
  - 失败现象与结论（均已在 commit `00f7452` 根治）：Flex 滚动容器内带 `overflow: hidden` 的卡片须显式 `flex-shrink: 0`；滑槽须保留 `touch-action: pan-y` 配合横纵手势判别与 `280ms` 护盾防 Android Chromium 滞后 `change` 误调音量；宽卡纹理须用 `136% auto; no-repeat` 去竖缝；PowerShell 5.1 截屏禁 `adb exec-out > file.png`，改用 `shell screencap` + `pull`。

---

## 9. 接手模型需要特别注意的事项

- **环境、启动与常用验收命令**：
  - 仓库独立路径（执行一切 Git 命令前必先切入）：`Set-Location "c:\Users\smart\Desktop\反重力\shiyue"`（父目录是无关仓库，**严禁在父目录执行 Git 操作或盲目 `git add -A`**）。
  - 本机实测环境：Windows PowerShell 5.1（禁 `&&` / `||` / POSIX 参数）、Node `v24.16.0`、Python `3.14.0`、CloudBase CLI `3.10.0`、Android SDK AVD `TianBangBang_API35`。
  - 本地预览服务：`python -m http.server 5189 --bind 127.0.0.1 --directory "c:\Users\smart\Desktop\反重力\shiyue"`。
  - 离线核心单元测试：`Set-Location "c:\Users\smart\Desktop\反重力\shiyue"; node --test tests/catalog.test.cjs`（需 5/5 PASS）。
  - 安卓虚拟机端口映射：`& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s emulator-5554 reverse tcp:5189 tcp:5189`。

- **不可触碰的高风险红线**：
  1. **严格 `0 <canvas>`**：`index.html`、`mobile.html`、`feedback.html` 主文档禁止任何 `<canvas>`（仅隔离 `iframe` 的 `vinyl/index.html` 允许使用）。
  2. **桌面端四象限已锁定格局**：第 1 象限（右上 `#quad-chord`）严禁改版，保留原版 `12×6` 复选灯阵 + 底部红虚线鼓点行 + `C~B` 音阶条；第 4 象限（右下 `#quad-meter`）保持 24 根竖排三色频谱峡谷；第 3 象限（左下 `#orch-range-grid`）放歌拖拽必须保留 DJ 共振扫频与高穿透贝斯即兴。
  3. **腾讯云安全隔离**：CloudBase 环境 `square-skunk-d0gab3zbhc73fea03`（`ap-shanghai`）静态托管**仅限 `/shiyue/` 子目录，严禁碰根路径 `/`，增量部署禁用 `--prune`**；PostgreSQL 仅操作 `public.shiyue_suggestions` 与 `shiyue_upvote_suggestion`。
  4. **曲库 Append-Only**：既有 `16,795` 首 ID 与 `2,690` 个 `.zbin` 分片锁死不动，新加歌只增新 ID 与新包，上云必先传 `.zbin` 后传索引与 HTML。
  5. **禁止入仓文件**：`poster/` 大位图、`.env`、`.edgeone/` 不得提交到公开 GitHub 仓库。

- **未验证项提醒**：
  - 当前所有已上线的代码改动均已完成桌面/手机端实测、5/5 离线单测与腾讯云公网逐字节验活，无 `[已实现-未验证]` 的业务代码悬留；如外部浏览器/微信短期命中旧缓存，因已升级 `symphony-audio-engine.js?v=20261216.1`，强刷或等待 1–3 分钟 CDN 刷新即生效。

- **线上入口与环境变量清单**（不含任何明文密钥）：
  - 线上主入口：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/`
  - 线上手机直达：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/mobile.html`
  - 线上共享建议表：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/feedback.html`
  - 环境变量：`ANDROID_HOME` / `ANDROID_SDK_ROOT`（可选，默认回退 `$env:LOCALAPPDATA\Android\Sdk`）；腾讯云开发鉴权由本机已登录的 `tcb` CLI 会话托管，`.env` 当前为空且已 `.gitignore`，严禁写入真实密钥。
