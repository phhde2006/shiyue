# 真实乐器采样开源许可说明 (Soundbank Credits)

本目录存放《万物皆表单 2.0 · 原生控件交响厅》的本地离线真实乐器多点采样包，供本地 HTTP 服务直接读取，并同步通过 `piano-bank.js` 与 `ensemble-bank.js` 支持浏览器双击 `file://` 协议完全离线演奏；另有 9 种风格化真乐器在联网时自动从开源 CDN 按需加载。

## 1. 音乐厅大三角钢琴 (`samples/piano/` + `piano-bank.js`)
- **采样来源**：Salamander Grand Piano V3（Yamaha C5 三角钢琴实录，via Tone.js Audio CDN）
- **作者 / 协议**：Alexander Holm · [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- **覆盖**：`A1–C7` 22 点小三度实录（1.4 MB）。

## 2. 本地离线核心合奏团 6 大真实乐器 (`samples/guitar_steel|epiano|strings|violin|cello|bass_finger/` + `ensemble-bank.js`)
- **采样来源**：FluidR3_GM SoundFont（via Benjamin Gleitzman `midi-js-soundfonts`）
- **开源协议**：MIT License
- **涵盖乐器**：原声钢弦木吉他、Rhodes 温暖电钢、管弦乐弦乐群、独奏小提琴、独奏大提琴、指弹电贝斯（每件每隔 3 半音实录多点采样，总计 80 个真实采样点）。

## 3. 真实录音室架子鼓 & Gretsch 爵士真刷鼓 (`samples/drums/` + `ensemble-bank.js`)
- **Tone.js Acoustic Drum Kit**（MIT）：Kick / Snare / Closed Hi-Hat / Tom 1–3
- **TidalCycles Dirt-Samples**（Gretsch 真实爵士鼓组 / RealClaps / Crash，开源社区采样）：Open Hi-Hat / Ride / Crash / Rim / Clap / Cowbell / Brush Snare / Brush Kick / Brush Toms。

## 4. 联网按需扩展真乐器库（FluidR3_GM · MIT）
- 尼龙古典吉他、清音电吉他、爵士原声贝斯、中音萨克斯、西洋长笛、东方古筝(Koto)、交响竖琴、钢片琴/水晶八音盒、交响小号/铜管。

## 2026-12-18 新增开源免费音色与采样署名
- **MusyngKite General MIDI SoundFont (128 GM)**: CC-BY 3.0, hosted via `gleitz/midi-js-soundfonts` (`MusyngKite`).
- **Classic Drum Machines (TR-808, LM-2, Roland-CR-8000, MFB-512, Casio-RZ1, Sequential-Circuits-Drumtraks)**: via `smpldsnds/drum-machines` (open web drum machine collection).
- **真·二胡 (`samples/folk_erhu/`)**: `sfzinstruments/aliexpress-erhu`, CC0 1.0 Universal (Public Domain).
- **真·古筝 (`samples/folk_guzheng/`) & 洞箫·箫韵 (`samples/folk_xiao/`)**: `sparklecatta-lang/XSXB-Band-Samples`, CC0 1.0 Universal (Public Domain).
- **真·竹笛 C 调 (`samples/folk_dizi/`)**: Freesound `Hypnotriod` Pack #21613 (*Flute Dizi C*), CC0 1.0 Universal (Public Domain).
- **真·古琴散音 (`samples/folk_guqin/`)**: Freesound `RafaelCaro` Sound #176266 (*Guqin-open-strings.wav*), [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/)（按作者署名，从原始七弦空弦录音中切分校音）。
- **东亚钢弦筝 / 真·陶笛 / 卡林巴拇指琴 / 布鲁斯口琴 / 水晶玻璃琴 / 施坦威 B 三角钢琴 / 音乐会竖琴 / 软槌颤音琴 / 交响马林巴 (`samples/folk_dantranh|folk_ocarina|world_*|orch_steinway|orch_harp|orch_vibes|orch_marimba/`)**: Versilian Community Sample Library (`sgossner/VCSL`), CC0 1.0 Universal (Public Domain).
- **交响小提琴群 / 交响大提琴群 / 交响长笛 / 交响圆号 (`samples/orch_violin|orch_cello|orch_flute|orch_horn/`)**: Versilian Studios Chamber Orchestra 2 Community Edition (`sgossner/VSCO-2-CE`), CC0 1.0 Universal (Public Domain).
