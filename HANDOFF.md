# 项目交接文档（HANDOFF）

- **交接时间**：2026-12-15 23:50
- **当前分支**：`main`（同步推送至 `origin/main` 与腾讯云国内上海站 `/shiyue/`）
- **线上入口**：
  - 腾讯云国内主入口（手机/电脑自动识别分流）：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/`
  - 电脑直达：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/index.html`
  - 手机直达：`https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/mobile.html`
  - GitHub 源码仓库：`https://github.com/phhde2006/shiyue`
- **验证基准**：
  - 离线曲库单测：`node --test tests/catalog.test.cjs` -> **5/5 PASS（7645.9 ms，16,795 首 / 2,690 分片）**；
  - 桌面端双视口实测（`1440×900` / `1280×720` + 素颜模式）：`0 <canvas>`、0 console error、0 404、`ox = 0, oy = 0`；
  - 手机端双视口实测（`390×844` / `360×800`）：`0 <canvas>`、0 console error、0 404、零横向溢出，底部泳池无阻尼滑动与点切、四声部独立音量防弹回与动态碎沙冰、16,795 首云曲库抽屉全部通过。

---

## 1. 本轮已完工并验收的全部特性

- `[已实现且已测试]` **共享音频内核分轨音量（`core/symphony-audio-engine.js?v=20261215.2`）**：新增四声部 `0%–150%` 实时分轨增益控制（`setStemVolume` / `getStemVolume` / `resetStemVolumes`）并接入离线黑胶混缩 `renderVinylMasterPCM()`，同步强制升级缓存版本号与前端本地防弹回双保险。
- `[已实现且已测试]` **桌面端全量视觉与交互升级（`index.html` + `assets/frosted-*.webp`）**：
  - `A4` 暖杏香槟米冰霜压花顶栏横幅 + `B3-1` 柑橘汽水橙烤漆立体「搜歌」键帽 + `C2` 极简书名号舞台图例 + `D3` 日系静谧浅滩池 × 奶油白浮圈无阻尼滑动/点切导航；
  - 左侧 6 卡 `S3` 六味强化冰霜压花 + 四声部 `0%–150%` 独立音量推子 + 增强 +35% 四色动态碎沙冰粒子特效（严格 `0 <canvas>`，1 秒内自动回收）；
  - 右侧第 1 象限（右上 `#quad-chord`）严格保持原版 `12×6 = 72` 复选框 + 底部红虚线鼓点行 + `C~B` 12 半音字母条；第 2（示波）、第 3（磁流，优化比例零重叠）、第 4（仪表浮雕，补足绿/黄/红三色波峰）象限全面对齐顶部单独页虚线画廊底板与 4 套物理法则。
- `[已实现且已测试]` **手机端全面同步升级（`mobile.html` + `assets/studio.css?v=4`）**：
  - 顶栏播放器升级 `A4` 暖杏香槟米冰霜玻璃 + `B3-1` 柑橘汽水橙立体「搜歌」键帽（`360px`/`390px` 5 键单行零溢出）；
  - 底部 4 导航 `#m-tabbar` 升级 `D3` 浅滩泳池 × 奶油白浮圈（触屏无阻尼滑动惯性切页 + 轻点切页 + 素颜退化）；
  - 「乐团」Tab 四声部同步 `S3` 强化冰霜卡 + `0%–150%` 防弹回独立音量推子 + 增强四色动态碎沙冰粒子特效。
- `[已实现且已测试]` **A1 + B2 + D 云曲库 Append-Only 无损扩容（`15,892 → 16,795` 首，+903 首 / +269 `.zbin`）**：既有 `15,892` 首 ID 与 `2,421` 分片零改动，全库 `2,690` 分片 / `135.95 MB`，SHA-256 零撞库，0 `.exe` 释放。

---

## 2. 关键约束与运维红线

1. **严格 `0 <canvas>`**：`index.html`、`mobile.html`、`feedback.html` 主文档禁止任何 `<canvas>`（黑胶工坊仅在隔离 `iframe` `vinyl/index.html` 中使用）。
2. **第 1 象限保持原版**：桌面端合奏厅右上第 1 象限（`#quad-chord`）须维持原版 `12×6` 和弦与底行鼓点复选灯阵及 `C~B` 12 半音字母条。
3. **腾讯云安全隔离**：CloudBase 环境 `square-skunk-d0gab3zbhc73fea03`（上海）静态托管**仅限 `/shiyue/` 目录，严禁触碰根路径 `/`**；增量曲库发布必须坚持「先传新 `.zbin` 分片，再传索引与前端」两步零停机顺序。
4. **Git 独立仓防串仓**：所有 Git 命令必须先 `Set-Location "c:\Users\smart\Desktop\反重力\shiyue"`，严禁 `git add -A`，严禁把 `poster/` 大图、`.env`、`.edgeone/` 推入公开仓库。
