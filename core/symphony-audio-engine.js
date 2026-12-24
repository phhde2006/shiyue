/**
 * SymphonyAudioEngine — 【万物皆表单 2.0 · 原生控件交响厅】音频 DSP 与声学重演引擎
 *
 * 零外部依赖 · 纯原生 Web Audio API + ES2020 标准 JS · 无画布依赖
 * 能力覆盖：
 *   1. 双音源输入：本地音频解码（MP3/WAV/OGG/M4A/FLAC）+ 零依赖 SMF MIDI (Type 0/1) 二进制解析
 *   2. 高速离线自动扒谱锁调引擎：抗混叠降采样 + Radix-2 FFT + 谐波显著峰 + Krumhansl 调性锁死 + 4 声部防抖简谱
 *   3. 相位对齐四路分频硬件级真声部静音 + 三频段实时分析 + 24段对数频谱 + 12半音Chroma + NSDF主频追踪
 *   4. 实时 DJ 扫频共振滤波与立体声像摆动 + 悬停单频段 +7dB 峰值聚焦
 *   5. 王牌引擎：原曲 <-> 0ms 同步锁调纯表单乐团重演 + 24点单选框 DFT 自定义 PeriodicWave 塑形 + 和声对齐即兴加花
 *   6. 统一 60fps 无 NaN 归一化分析帧接口 sampleFrame(nowMs)
 */
(function (root) {
  'use strict';

  // ============================================================================
  // 1. 常量与基础数学工具
  // ============================================================================

  // 两个入口共用同一组下载任务。早于采样包到达的点击仍同步解锁音频，
  // 仅在解码前等待对应包，避免同时发起几十个重复的 MP3 请求。
  const bankLoads = new Map();
  function preloadLocalBanks() {
    for (const name of ['piano', 'ensemble']) {
      if (bankLoads.has(name)) continue;
      const script = document.createElement('script');
      script.src = './samples/' + name + '-bank.js';
      script.async = true;
      script.fetchPriority = 'low';
      bankLoads.set(name, new Promise((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          script.onload = script.onerror = null;
          resolve();
        };
        const timer = setTimeout(finish, 12000);
        script.onload = script.onerror = finish;
      }));
      document.head.appendChild(script);
    }
  }

  const STEM_KEYS = Object.freeze(['lead', 'chord', 'bass', 'drums']);

  // 四路并行二阶 Biquad 分频（相位交替 [+, -, +, -] 经复频响验算在 40Hz~14kHz 平坦度达 ±0.8dB）
  const CROSSOVER_CONFIG = Object.freeze({
    bass:  { type: 'lowpass',  freq: 180,  q: 0.707, polarity:  1 },
    chord: { type: 'bandpass', freq: 460,  q: 0.70,  polarity: -1 },
    lead:  { type: 'bandpass', freq: 1450, q: 0.70,  polarity:  1 },
    drums: { type: 'highpass', freq: 2800, q: 0.707, polarity: -1 }
  });

  // 24 段对数频谱中心频率（45Hz ~ 15500Hz）
  const SPEC_MIN_FREQ = 45;
  const SPEC_MAX_FREQ = 15500;
  const BAND_CENTERS_24 = new Float32Array(24);
  const BAND_EDGES_25 = new Float32Array(25);
  for (let i = 0; i <= 24; i++) {
    BAND_EDGES_25[i] = SPEC_MIN_FREQ * Math.pow(SPEC_MAX_FREQ / SPEC_MIN_FREQ, i / 24);
    if (i < 24) {
      BAND_CENTERS_24[i] = SPEC_MIN_FREQ * Math.pow(SPEC_MAX_FREQ / SPEC_MIN_FREQ, (i + 0.5) / 24);
    }
  }

  // 五声音阶半音间隔（12个大调五声音阶自动覆盖全部12个关系小调五声音阶）
  const MAJOR_PENTATONIC = Object.freeze([0, 2, 4, 7, 9]);

  // Salamander 音乐厅大三角钢琴（Yamaha C5 实录，CC-BY 3.0）22 点小三度真实采样网格
  const PIANO_CDN_BASE = 'https://tonejs.github.io/audio/salamander/';
  const PIANO_LOCAL_BASE = './samples/piano/';
  const PIANO_SAMPLE_GRID = Object.freeze([
    { midi: 33, file: 'A1.mp3' },
    { midi: 36, file: 'C2.mp3' },
    { midi: 39, file: 'Ds2.mp3' },
    { midi: 42, file: 'Fs2.mp3' },
    { midi: 45, file: 'A2.mp3' },
    { midi: 48, file: 'C3.mp3' },
    { midi: 51, file: 'Ds3.mp3' },
    { midi: 54, file: 'Fs3.mp3' },
    { midi: 57, file: 'A3.mp3' },
    { midi: 60, file: 'C4.mp3' },
    { midi: 63, file: 'Ds4.mp3' },
    { midi: 66, file: 'Fs4.mp3' },
    { midi: 69, file: 'A4.mp3' },
    { midi: 72, file: 'C5.mp3' },
    { midi: 75, file: 'Ds5.mp3' },
    { midi: 78, file: 'Fs5.mp3' },
    { midi: 81, file: 'A5.mp3' },
    { midi: 84, file: 'C6.mp3' },
    { midi: 87, file: 'Ds6.mp3' },
    { midi: 90, file: 'Fs6.mp3' },
    { midi: 93, file: 'A6.mp3' },
    { midi: 96, file: 'C7.mp3' }
  ]);

  const NOTE_NAMES_SHARP = Object.freeze(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);
  const NOTE_NAMES_FLAT = Object.freeze(['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']);
  const FLUID_CDN_BASES = Object.freeze([
    'https://gcore.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/FluidR3_GM/',
    'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/',
    'https://fastly.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/FluidR3_GM/',
    'https://cdn.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/FluidR3_GM/'
  ]);
  const SOUNDFONT_BANKS = Object.freeze({
    musyng: {
      id: 'musyng',
      label: 'MusyngKite 高清',
      shortLabel: '高清',
      bases: Object.freeze([
        'https://gcore.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/MusyngKite/',
        'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/',
        'https://fastly.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/MusyngKite/',
        'https://cdn.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/MusyngKite/'
      ])
    },
    fluid: {
      id: 'fluid',
      label: 'FluidR3 经典',
      shortLabel: '经典',
      bases: FLUID_CDN_BASES
    }
  });
  const DRUM_MACHINE_CDN_BASES = Object.freeze([
    'https://gcore.jsdelivr.net/gh/smpldsnds/drum-machines@main/',
    'https://fastly.jsdelivr.net/gh/smpldsnds/drum-machines@main/',
    'https://cdn.jsdelivr.net/gh/smpldsnds/drum-machines@main/'
  ]);
  let preferredBankBase = Object.create(null);
  let preferredDrumBase = null;

  async function fetchWithTimeout(url, options, timeoutMs = 4500) {
    if (typeof AbortController !== 'function') {
      return fetch(url, options);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, Object.assign({}, options, { signal: ctrl.signal }));
    } finally {
      clearTimeout(timer);
    }
  }

  function midiToFluidFile(midi) {
    const m = Math.round(clamp(midi, 12, 108));
    const oct = Math.floor(m / 12) - 1;
    return `${NOTE_NAMES_FLAT[m % 12]}${oct}.mp3`;
  }

  // 全套 154 套真实录音室采样乐器注册表（9 本地离线 + 18 同源 CC0/CC-BY 录音棚实录 + 121 双库 GM 0~127 + 6 云端经典鼓机）+ 1 旧合成器对照
  const INSTRUMENT_CATALOG = {
    piano: {
      id: 'piano', name: '大三角钢琴 (Salamander)', shortName: '大三角钢琴',
      kind: 'melodic', family: 'keys', roles: ['lead', 'chord', 'bass'],
      local: true, localBankKey: 'salamander_piano', fallbackId: null,
      attack: 0.0025, relLow: 0.56, relHigh: 0.28, reverb: 0.27,
      gainLead: 0.86, gainChord: 0.46, gainBass: 0.64, brightMin: 2400, brightMax: 14500, panSpread: 0.36
    },
    guitar_steel: {
      id: 'guitar_steel', name: '原声钢弦木吉他', shortName: '钢弦木吉他',
      kind: 'melodic', family: 'plucked', roles: ['lead', 'chord', 'bass'],
      local: true, localBankKey: 'guitar_steel', cdnFolder: 'acoustic_guitar_steel-mp3',
      cdnMidis: [40, 43, 46, 49, 52, 55, 58, 61, 64, 67, 70, 73, 76, 79], fallbackId: 'piano',
      attack: 0.003, relLow: 0.48, relHigh: 0.24, reverb: 0.24,
      gainLead: 0.84, gainChord: 0.44, gainBass: 0.62, brightMin: 2600, brightMax: 13500, panSpread: 0.28
    },
    guitar_nylon: {
      id: 'guitar_nylon', name: '尼龙古典吉他 (云端)', shortName: '尼龙古典吉他',
      kind: 'melodic', family: 'plucked', roles: ['lead', 'chord'],
      local: false, cdnFolder: 'acoustic_guitar_nylon-mp3',
      cdnMidis: [40, 44, 48, 52, 56, 60, 64, 68, 72, 76], fallbackId: 'guitar_steel',
      attack: 0.0035, relLow: 0.46, relHigh: 0.24, reverb: 0.25,
      gainLead: 0.84, gainChord: 0.45, gainBass: 0.60, brightMin: 2200, brightMax: 11000, panSpread: 0.26
    },
    guitar_clean: {
      id: 'guitar_clean', name: '清音电吉他 (云端)', shortName: '清音电吉他',
      kind: 'melodic', family: 'plucked', roles: ['lead', 'chord'],
      local: false, cdnFolder: 'electric_guitar_clean-mp3',
      cdnMidis: [40, 44, 48, 52, 56, 60, 64, 68, 72, 76], fallbackId: 'guitar_steel',
      attack: 0.003, relLow: 0.40, relHigh: 0.22, reverb: 0.26,
      gainLead: 0.80, gainChord: 0.42, gainBass: 0.58, brightMin: 2400, brightMax: 12000, panSpread: 0.30
    },
    epiano: {
      id: 'epiano', name: 'Rhodes 温暖电钢', shortName: 'Rhodes 电钢',
      kind: 'melodic', family: 'keys', roles: ['lead', 'chord', 'bass'],
      local: true, localBankKey: 'epiano', cdnFolder: 'electric_piano_1-mp3',
      cdnMidis: [36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84], fallbackId: 'piano',
      attack: 0.004, relLow: 0.52, relHigh: 0.28, reverb: 0.26,
      gainLead: 0.82, gainChord: 0.46, gainBass: 0.62, brightMin: 1800, brightMax: 9500, panSpread: 0.28
    },
    strings: {
      id: 'strings', name: '管弦乐弦乐群', shortName: '管弦弦乐群',
      kind: 'melodic', family: 'bowed', roles: ['lead', 'chord'],
      local: true, localBankKey: 'strings', cdnFolder: 'string_ensemble_1-mp3',
      cdnMidis: [45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84], fallbackId: 'piano',
      attack: 0.048, relLow: 0.58, relHigh: 0.38, reverb: 0.34,
      gainLead: 0.72, gainChord: 0.38, gainBass: 0.54, brightMin: 2000, brightMax: 9800, panSpread: 0.34
    },
    violin: {
      id: 'violin', name: '独奏小提琴', shortName: '独奏小提琴',
      kind: 'melodic', family: 'bowed', roles: ['lead', 'chord'],
      local: true, localBankKey: 'violin', cdnFolder: 'violin-mp3',
      cdnMidis: [55, 58, 61, 64, 67, 70, 73, 76, 79, 82, 85, 88], fallbackId: 'strings',
      attack: 0.028, relLow: 0.36, relHigh: 0.24, reverb: 0.30,
      gainLead: 0.76, gainChord: 0.40, gainBass: 0.52, brightMin: 2800, brightMax: 12500, panSpread: 0.24
    },
    cello: {
      id: 'cello', name: '独奏大提琴', shortName: '独奏大提琴',
      kind: 'melodic', family: 'bowed', roles: ['bass', 'chord', 'lead'],
      local: true, localBankKey: 'cello', cdnFolder: 'cello-mp3',
      cdnMidis: [36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69], fallbackId: 'bass_finger',
      attack: 0.032, relLow: 0.38, relHigh: 0.26, reverb: 0.20,
      gainLead: 0.78, gainChord: 0.44, gainBass: 0.76, brightMin: 1600, brightMax: 7200, panSpread: 0.14
    },
    bass_finger: {
      id: 'bass_finger', name: '指弹电贝斯', shortName: '指弹电贝斯',
      kind: 'melodic', family: 'bass', roles: ['bass'],
      local: true, localBankKey: 'bass_finger', cdnFolder: 'electric_bass_finger-mp3',
      cdnMidis: [28, 31, 34, 37, 40, 43, 46, 49, 52, 55, 58], fallbackId: 'cello',
      attack: 0.004, relLow: 0.20, relHigh: 0.14, reverb: 0.06,
      gainLead: 0.70, gainChord: 0.42, gainBass: 0.88, brightMin: 900, brightMax: 3800, panSpread: 0.04
    },
    bass_acoustic: {
      id: 'bass_acoustic', name: '爵士原声贝斯 (云端)', shortName: '原声爵士贝斯',
      kind: 'melodic', family: 'bass', roles: ['bass'],
      local: false, cdnFolder: 'acoustic_bass-mp3',
      cdnMidis: [28, 32, 36, 40, 44, 48, 52, 56], fallbackId: 'bass_finger',
      attack: 0.006, relLow: 0.24, relHigh: 0.16, reverb: 0.08,
      gainLead: 0.70, gainChord: 0.42, gainBass: 0.86, brightMin: 850, brightMax: 3400, panSpread: 0.05
    },
    sax: {
      id: 'sax', name: '中音萨克斯 (云端)', shortName: '中音萨克斯',
      kind: 'melodic', family: 'wind', roles: ['lead'],
      local: false, cdnFolder: 'alto_sax-mp3',
      cdnMidis: [49, 53, 57, 61, 65, 69, 73, 77, 81], fallbackId: 'violin',
      attack: 0.022, relLow: 0.28, relHigh: 0.18, reverb: 0.28,
      gainLead: 0.78, gainChord: 0.40, gainBass: 0.56, brightMin: 2400, brightMax: 10500, panSpread: 0.20
    },
    flute: {
      id: 'flute', name: '西洋长笛 (云端)', shortName: '西洋长笛',
      kind: 'melodic', family: 'wind', roles: ['lead'],
      local: false, cdnFolder: 'flute-mp3',
      cdnMidis: [60, 64, 68, 72, 76, 80, 84, 88, 92], fallbackId: 'violin',
      attack: 0.026, relLow: 0.30, relHigh: 0.20, reverb: 0.30,
      gainLead: 0.76, gainChord: 0.38, gainBass: 0.48, brightMin: 3000, brightMax: 12000, panSpread: 0.22
    },
    koto: {
      id: 'koto', name: '东方古筝 / 筝琴 (云端)', shortName: '东方古筝',
      kind: 'melodic', family: 'plucked', roles: ['lead', 'chord'],
      local: false, cdnFolder: 'koto-mp3',
      cdnMidis: [48, 52, 56, 60, 64, 68, 72, 76, 80, 84], fallbackId: 'guitar_steel',
      attack: 0.0025, relLow: 0.52, relHigh: 0.26, reverb: 0.28,
      gainLead: 0.84, gainChord: 0.44, gainBass: 0.56, brightMin: 2800, brightMax: 13500, panSpread: 0.30
    },
    harp: {
      id: 'harp', name: '交响竖琴 (云端)', shortName: '交响竖琴',
      kind: 'melodic', family: 'plucked', roles: ['lead', 'chord'],
      local: false, cdnFolder: 'orchestral_harp-mp3',
      cdnMidis: [36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84], fallbackId: 'piano',
      attack: 0.003, relLow: 0.68, relHigh: 0.34, reverb: 0.32,
      gainLead: 0.82, gainChord: 0.46, gainBass: 0.58, brightMin: 2600, brightMax: 13000, panSpread: 0.34
    },
    celesta: {
      id: 'celesta', name: '钢片琴 / 水晶八音盒 (云端)', shortName: '水晶钢片琴',
      kind: 'melodic', family: 'keys', roles: ['lead', 'chord'],
      local: false, cdnFolder: 'celesta-mp3',
      cdnMidis: [60, 64, 68, 72, 76, 80, 84, 88, 92], fallbackId: 'piano',
      attack: 0.002, relLow: 0.48, relHigh: 0.24, reverb: 0.32,
      gainLead: 0.82, gainChord: 0.42, gainBass: 0.50, brightMin: 3200, brightMax: 14500, panSpread: 0.32
    },
    brass: {
      id: 'brass', name: '交响小号 / 铜管 (云端)', shortName: '交响小号',
      kind: 'melodic', family: 'wind', roles: ['lead', 'chord'],
      local: false, cdnFolder: 'trumpet-mp3',
      cdnMidis: [55, 59, 63, 67, 71, 75, 79, 83], fallbackId: 'strings',
      attack: 0.018, relLow: 0.26, relHigh: 0.16, reverb: 0.28,
      gainLead: 0.74, gainChord: 0.38, gainBass: 0.54, brightMin: 2600, brightMax: 11000, panSpread: 0.22
    },
    drums_acoustic: {
      id: 'drums_acoustic', name: '真实录音室架子鼓', shortName: '录音室架子鼓',
      kind: 'drums', family: 'drums', roles: ['drums'],
      local: true, localBankKey: 'drums_acoustic', fallbackId: null,
      reverb: 0.10
    },
    drums_jazz: {
      id: 'drums_jazz', name: 'Gretsch 爵士真刷鼓', shortName: '爵士真刷鼓',
      kind: 'drums', family: 'drums', roles: ['drums'],
      local: true, localBankKey: 'drums_jazz', fallbackId: 'drums_acoustic',
      reverb: 0.12
    },
    synth: {
      id: 'synth', name: '旧版原生合成器 (对比)', shortName: '原生合成器',
      kind: 'synth', family: 'synth', roles: ['lead', 'chord', 'bass', 'drums'],
      local: true, fallbackId: null
    }
  };

  // GM 16 大乐器家族中文分组（完整覆盖 General MIDI 0~127）
  const GM_FAMILIES = Object.freeze([
    { key: 'piano',  label: '钢琴与键盘' },
    { key: 'chrom',  label: '色彩打击（八音盒/马林巴）' },
    { key: 'organ',  label: '风琴、手风琴与口琴' },
    { key: 'guitar', label: '吉他家族' },
    { key: 'bass',   label: '贝斯家族' },
    { key: 'string', label: '弦乐家族' },
    { key: 'ensem',  label: '合奏与人声合唱' },
    { key: 'brass',  label: '铜管家族' },
    { key: 'reed',   label: '簧管（萨克斯/单簧管）' },
    { key: 'pipe',   label: '笛管（长笛/尺八/陶笛）' },
    { key: 'lead',   label: '合成主音 (Lead)' },
    { key: 'pad',    label: '合成铺底 (Pad)' },
    { key: 'sfx',    label: '合成氛围与音效' },
    { key: 'ethnic', label: '民族与东方乐器' },
    { key: 'perc',   label: '音高打击乐' },
    { key: 'fx',     label: '自然与特殊音效' }
  ]);

  const GM_RANGE_MIDIS = Object.freeze({
    wide:  [36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84],
    std:   [40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80],
    high:  [55, 59, 63, 67, 71, 75, 79, 83, 87],
    bass:  [28, 32, 36, 40, 44, 48, 52, 56],
    mid:   [48, 52, 56, 60, 64, 68, 72, 76, 80],
    fx:    [48, 54, 60, 66, 72]
  });

  const GM_GROUP_PRESETS = Object.freeze({
    piano:  { family: 'keys',    fallback: 'piano',        range: 'wide', roles: ['lead', 'chord', 'bass'], attack: 0.003, relLow: 0.50, relHigh: 0.25, reverb: 0.26, gainLead: 0.84, gainChord: 0.46, gainBass: 0.62, brightMin: 2200, brightMax: 13800, panSpread: 0.30 },
    chrom:  { family: 'keys',    fallback: 'piano',        range: 'high', roles: ['lead', 'chord'],         attack: 0.002, relLow: 0.46, relHigh: 0.24, reverb: 0.30, gainLead: 0.82, gainChord: 0.42, gainBass: 0.50, brightMin: 2800, brightMax: 14500, panSpread: 0.30 },
    organ:  { family: 'keys',    fallback: 'epiano',       range: 'std',  roles: ['lead', 'chord', 'bass'], attack: 0.014, relLow: 0.30, relHigh: 0.18, reverb: 0.30, gainLead: 0.74, gainChord: 0.40, gainBass: 0.56, brightMin: 1800, brightMax: 11000, panSpread: 0.26 },
    guitar: { family: 'plucked', fallback: 'guitar_steel', range: 'std',  roles: ['lead', 'chord'],         attack: 0.003, relLow: 0.42, relHigh: 0.22, reverb: 0.24, gainLead: 0.82, gainChord: 0.43, gainBass: 0.58, brightMin: 2200, brightMax: 12500, panSpread: 0.28 },
    bass:   { family: 'bass',    fallback: 'bass_finger',  range: 'bass', roles: ['bass', 'lead'],          attack: 0.004, relLow: 0.22, relHigh: 0.14, reverb: 0.06, gainLead: 0.72, gainChord: 0.42, gainBass: 0.88, brightMin: 900,  brightMax: 4200,  panSpread: 0.05 },
    string: { family: 'bowed',   fallback: 'strings',      range: 'std',  roles: ['lead', 'chord', 'bass'], attack: 0.028, relLow: 0.42, relHigh: 0.26, reverb: 0.30, gainLead: 0.76, gainChord: 0.40, gainBass: 0.64, brightMin: 2000, brightMax: 11500, panSpread: 0.26 },
    ensem:  { family: 'bowed',   fallback: 'strings',      range: 'std',  roles: ['lead', 'chord'],         attack: 0.045, relLow: 0.54, relHigh: 0.34, reverb: 0.34, gainLead: 0.72, gainChord: 0.38, gainBass: 0.52, brightMin: 1900, brightMax: 10200, panSpread: 0.34 },
    brass:  { family: 'wind',    fallback: 'strings',      range: 'mid',  roles: ['lead', 'chord', 'bass'], attack: 0.018, relLow: 0.26, relHigh: 0.16, reverb: 0.28, gainLead: 0.74, gainChord: 0.38, gainBass: 0.60, brightMin: 2200, brightMax: 10800, panSpread: 0.22 },
    reed:   { family: 'wind',    fallback: 'violin',       range: 'mid',  roles: ['lead', 'chord'],         attack: 0.022, relLow: 0.28, relHigh: 0.18, reverb: 0.28, gainLead: 0.78, gainChord: 0.40, gainBass: 0.56, brightMin: 2200, brightMax: 10500, panSpread: 0.20 },
    pipe:   { family: 'wind',    fallback: 'violin',       range: 'high', roles: ['lead'],                  attack: 0.026, relLow: 0.30, relHigh: 0.20, reverb: 0.30, gainLead: 0.78, gainChord: 0.38, gainBass: 0.48, brightMin: 2600, brightMax: 12000, panSpread: 0.22 },
    lead:   { family: 'keys',    fallback: 'epiano',       range: 'std',  roles: ['lead', 'chord'],         attack: 0.008, relLow: 0.30, relHigh: 0.18, reverb: 0.26, gainLead: 0.74, gainChord: 0.38, gainBass: 0.54, brightMin: 2400, brightMax: 12800, panSpread: 0.24 },
    pad:    { family: 'bowed',   fallback: 'strings',      range: 'std',  roles: ['chord', 'lead'],         attack: 0.080, relLow: 0.68, relHigh: 0.42, reverb: 0.38, gainLead: 0.68, gainChord: 0.38, gainBass: 0.50, brightMin: 1600, brightMax: 9200,  panSpread: 0.38 },
    sfx:    { family: 'keys',    fallback: 'epiano',       range: 'mid',  roles: ['lead', 'chord'],         attack: 0.025, relLow: 0.52, relHigh: 0.30, reverb: 0.36, gainLead: 0.74, gainChord: 0.40, gainBass: 0.52, brightMin: 2000, brightMax: 12000, panSpread: 0.36 },
    ethnic: { family: 'plucked', fallback: 'guitar_steel', range: 'mid',  roles: ['lead', 'chord'],         attack: 0.004, relLow: 0.44, relHigh: 0.24, reverb: 0.28, gainLead: 0.82, gainChord: 0.42, gainBass: 0.56, brightMin: 2400, brightMax: 13000, panSpread: 0.26 },
    perc:   { family: 'keys',    fallback: 'piano',        range: 'mid',  roles: ['lead', 'chord', 'bass'], attack: 0.002, relLow: 0.36, relHigh: 0.20, reverb: 0.22, gainLead: 0.82, gainChord: 0.44, gainBass: 0.64, brightMin: 2200, brightMax: 12000, panSpread: 0.20 },
    fx:     { family: 'keys',    fallback: 'epiano',       range: 'fx',   roles: ['lead', 'chord'],         attack: 0.005, relLow: 0.40, relHigh: 0.24, reverb: 0.26, gainLead: 0.72, gainChord: 0.36, gainBass: 0.48, brightMin: 1600, brightMax: 12000, panSpread: 0.30 }
  });

  // 既有友好 ID 与 GM 编号（0~127）的绑定，确保向后兼容
  const GM_EXISTING_ALIAS = {
    0: 'piano', 4: 'epiano', 8: 'celesta', 24: 'guitar_nylon', 25: 'guitar_steel',
    27: 'guitar_clean', 32: 'bass_acoustic', 33: 'bass_finger', 40: 'violin',
    42: 'cello', 46: 'harp', 48: 'strings', 56: 'brass', 65: 'sax', 73: 'flute', 107: 'koto'
  };
  const GM_EXISTING_GROUP = {
    piano: 'piano', epiano: 'piano', celesta: 'chrom', guitar_nylon: 'guitar',
    guitar_steel: 'guitar', guitar_clean: 'guitar', bass_acoustic: 'bass',
    bass_finger: 'bass', violin: 'string', cello: 'string', harp: 'string',
    strings: 'ensem', brass: 'brass', sax: 'reed', flute: 'pipe', koto: 'ethnic'
  };
  Object.keys(GM_EXISTING_GROUP).forEach((id) => {
    if (INSTRUMENT_CATALOG[id]) INSTRUMENT_CATALOG[id].gmGroup = GM_EXISTING_GROUP[id];
  });

  // 其余 112 套 FluidR3_GM 标准乐器（经 gleitz/midi-js-soundfonts FluidR3_GM/names.json 逐项核验）
  const GM_EXTRA_DEFS = [
    [1, 'bright_acoustic_piano', '明亮原声钢琴', 'piano'],
    [2, 'electric_grand_piano', '电大三角钢琴', 'piano'],
    [3, 'honkytonk_piano', '酒吧复古钢琴', 'piano'],
    [5, 'electric_piano_2', 'DX 晶莹电钢', 'piano'],
    [6, 'harpsichord', '羽管键琴', 'piano'],
    [7, 'clavinet', '击弦古钢琴', 'piano'],
    [9, 'glockenspiel', '管弦钟琴', 'chrom'],
    [10, 'music_box', '水晶八音盒', 'chrom'],
    [11, 'vibraphone', '颤音琴', 'chrom'],
    [12, 'marimba', '马林巴木琴', 'chrom'],
    [13, 'xylophone', '高音木琴', 'chrom'],
    [14, 'tubular_bells', '教堂管钟', 'chrom'],
    [15, 'dulcimer', '扬琴', 'chrom'],
    [16, 'drawbar_organ', '拉杆爵士风琴', 'organ'],
    [17, 'percussive_organ', '击键风琴', 'organ'],
    [18, 'rock_organ', '摇滚电风琴', 'organ'],
    [19, 'church_organ', '教堂管风琴', 'organ'],
    [20, 'reed_organ', '簧片风琴', 'organ'],
    [21, 'accordion', '手风琴', 'organ'],
    [22, 'harmonica', '口琴', 'organ'],
    [23, 'tango_accordion', '探戈班多钮琴', 'organ'],
    [26, 'electric_guitar_jazz', '爵士电吉他', 'guitar'],
    [28, 'electric_guitar_muted', '闷音电吉他', 'guitar'],
    [29, 'overdriven_guitar', '过载电吉他', 'guitar'],
    [30, 'distortion_guitar', '失真摇滚吉他', 'guitar'],
    [31, 'guitar_harmonics', '吉他泛音', 'guitar'],
    [34, 'electric_bass_pick', '拨片电贝斯', 'bass'],
    [35, 'fretless_bass', '无品电贝斯', 'bass'],
    [36, 'slap_bass_1', 'Slap 击弦贝斯 1', 'bass'],
    [37, 'slap_bass_2', 'Slap 击弦贝斯 2', 'bass'],
    [38, 'synth_bass_1', '合成贝斯 1', 'bass'],
    [39, 'synth_bass_2', '合成贝斯 2', 'bass'],
    [41, 'viola', '中提琴', 'string'],
    [43, 'contrabass', '低音提琴', 'string', 'bass', 'cello'],
    [44, 'tremolo_strings', '颤弓弦乐', 'string'],
    [45, 'pizzicato_strings', '拨弦弦乐', 'string'],
    [47, 'timpani', '定音鼓', 'string', 'bass', 'cello'],
    [49, 'string_ensemble_2', '柔和弦乐合奏', 'ensem'],
    [50, 'synth_strings_1', '合成弦乐 1', 'ensem'],
    [51, 'synth_strings_2', '合成弦乐 2', 'ensem'],
    [52, 'choir_aahs', '人声合唱 Aah', 'ensem'],
    [53, 'voice_oohs', '人声吟唱 Ooh', 'ensem'],
    [54, 'synth_choir', '合成人声合唱', 'ensem'],
    [55, 'orchestra_hit', '管弦齐奏重击', 'ensem'],
    [57, 'trombone', '长号', 'brass'],
    [58, 'tuba', '大号', 'brass', 'bass', 'cello'],
    [59, 'muted_trumpet', '弱音小号', 'brass'],
    [60, 'french_horn', '圆号（法国号）', 'brass'],
    [61, 'brass_section', '铜管声部合奏', 'brass'],
    [62, 'synth_brass_1', '合成铜管 1', 'brass'],
    [63, 'synth_brass_2', '合成铜管 2', 'brass'],
    [64, 'soprano_sax', '高音萨克斯', 'reed'],
    [66, 'tenor_sax', '次中音萨克斯', 'reed'],
    [67, 'baritone_sax', '上低音萨克斯', 'reed', 'std'],
    [68, 'oboe', '双簧管', 'reed'],
    [69, 'english_horn', '英国管', 'reed'],
    [70, 'bassoon', '巴松（大管）', 'reed', 'bass', 'cello'],
    [71, 'clarinet', '单簧管（黑管）', 'reed'],
    [72, 'piccolo', '短笛', 'pipe'],
    [74, 'recorder', '竖笛（直笛）', 'pipe'],
    [75, 'pan_flute', '排箫', 'pipe'],
    [76, 'blown_bottle', '吹瓶音效', 'pipe'],
    [77, 'shakuhachi', '尺八（箫音）', 'pipe'],
    [78, 'whistle', '口哨', 'pipe'],
    [79, 'ocarina', '陶笛', 'pipe'],
    [80, 'lead_1_square', '方波合成主音', 'lead'],
    [81, 'lead_2_sawtooth', '锯齿波主音', 'lead'],
    [82, 'lead_3_calliope', '汽笛风琴主音', 'lead'],
    [83, 'lead_4_chiff', '气声合成主音', 'lead'],
    [84, 'lead_5_charang', '摇滚合成主音', 'lead'],
    [85, 'lead_6_voice', '人声感主音', 'lead'],
    [86, 'lead_7_fifths', '五度叠音主音', 'lead'],
    [87, 'lead_8_bass__lead', '低音叠主音', 'lead'],
    [88, 'pad_1_new_age', '新世纪铺底', 'pad'],
    [89, 'pad_2_warm', '温暖合成铺底', 'pad'],
    [90, 'pad_3_polysynth', '复音合成铺底', 'pad'],
    [91, 'pad_4_choir', '圣咏人声铺底', 'pad'],
    [92, 'pad_5_bowed', '弓弦玻璃铺底', 'pad'],
    [93, 'pad_6_metallic', '金属氛围铺底', 'pad'],
    [94, 'pad_7_halo', '光环泛音铺底', 'pad'],
    [95, 'pad_8_sweep', '扫频氛围铺底', 'pad'],
    [96, 'fx_1_rain', '雨滴冰晶', 'sfx'],
    [97, 'fx_2_soundtrack', '电影原声氛围', 'sfx'],
    [98, 'fx_3_crystal', '水晶风铃', 'sfx'],
    [99, 'fx_4_atmosphere', '太空氛围', 'sfx'],
    [100, 'fx_5_brightness', '璀璨星光', 'sfx'],
    [101, 'fx_6_goblins', '神秘精灵', 'sfx'],
    [102, 'fx_7_echoes', '空谷回声', 'sfx'],
    [103, 'fx_8_scifi', '科幻星际', 'sfx'],
    [104, 'sitar', '印度西塔琴', 'ethnic'],
    [105, 'banjo', '班卓琴', 'ethnic'],
    [106, 'shamisen', '三味线（近琵琶）', 'ethnic'],
    [108, 'kalimba', '卡林巴拇指琴', 'ethnic'],
    [109, 'bagpipe', '苏格兰风笛', 'ethnic', 'mid', 'violin'],
    [110, 'fiddle', '民间提琴（近二胡）', 'ethnic', 'mid', 'violin'],
    [111, 'shanai', '唢呐 / 芦笛', 'ethnic', 'mid', 'violin'],
    [112, 'tinkle_bell', '叮当小铃', 'perc'],
    [113, 'agogo', '阿果果铃', 'perc'],
    [114, 'steel_drums', '加勒比钢鼓', 'perc'],
    [115, 'woodblock', '木鱼', 'perc'],
    [116, 'taiko_drum', '太鼓', 'perc', 'bass', 'bass_finger'],
    [117, 'melodic_tom', '旋律通鼓', 'perc'],
    [118, 'synth_drum', '电子合成鼓', 'perc'],
    [119, 'reverse_cymbal', '反放镲片', 'perc'],
    [120, 'guitar_fret_noise', '吉他揉弦品丝', 'fx'],
    [121, 'breath_noise', '呼吸气声', 'fx'],
    [122, 'seashore', '海浪声', 'fx'],
    [123, 'bird_tweet', '鸟鸣声', 'fx'],
    [124, 'telephone_ring', '电话铃声', 'fx'],
    [125, 'helicopter', '直升机声', 'fx'],
    [126, 'applause', '掌声', 'fx'],
    [127, 'gunshot', '枪声', 'fx']
  ];

  const GM_PROGRAM_TO_ID = new Array(128);
  for (let p = 0; p < 128; p++) {
    if (GM_EXISTING_ALIAS[p]) GM_PROGRAM_TO_ID[p] = GM_EXISTING_ALIAS[p];
  }
  for (let i = 0; i < GM_EXTRA_DEFS.length; i++) {
    const [prog, folder, zh, groupKey, rangeOverride, fallbackOverride] = GM_EXTRA_DEFS[i];
    const preset = GM_GROUP_PRESETS[groupKey] || GM_GROUP_PRESETS.piano;
    const id = 'gm_' + prog;
    GM_PROGRAM_TO_ID[prog] = id;
    INSTRUMENT_CATALOG[id] = {
      id,
      name: zh,
      shortName: zh,
      kind: 'melodic',
      family: preset.family,
      gmGroup: groupKey,
      gmProgram: prog,
      roles: preset.roles,
      local: false,
      cdnFolder: folder + '-mp3',
      cdnMidis: GM_RANGE_MIDIS[rangeOverride || preset.range] || GM_RANGE_MIDIS.std,
      fallbackId: fallbackOverride || preset.fallback,
      attack: preset.attack,
      relLow: preset.relLow,
      relHigh: preset.relHigh,
      reverb: preset.reverb,
      gainLead: preset.gainLead,
      gainChord: preset.gainChord,
      gainBass: preset.gainBass,
      brightMin: preset.brightMin,
      brightMax: preset.brightMax,
      panSpread: preset.panSpread
    };
  }
  // 7 套真·中国民乐实录多点采样（托管于同源 ./samples/folk_*/，国内毫秒秒开，全部 CC0 / CC-BY 合规授权）
  const FOLK_INSTRUMENT_DEFS = [
    {
      id: 'folk_erhu', name: '真·二胡 (CC0实录)', shortName: '真·二胡',
      kind: 'melodic', family: 'bowed', gmGroup: 'folk', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/folk_erhu/',
      localHttpMidis: [50, 53, 56, 59, 63, 66, 69], fallbackId: 'violin',
      attack: 0.032, relLow: 0.42, relHigh: 0.26, reverb: 0.30,
      gainLead: 0.84, gainChord: 0.44, gainBass: 0.56, brightMin: 2400, brightMax: 11800, panSpread: 0.22
    },
    {
      id: 'folk_guzheng', name: '真·古筝 (CC0实录)', shortName: '真·古筝',
      kind: 'melodic', family: 'plucked', gmGroup: 'folk', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/folk_guzheng/',
      localHttpMidis: [38, 43, 45, 50, 53, 55, 57, 60, 62, 65, 67, 72, 74, 79, 86], fallbackId: 'guitar_steel',
      attack: 0.0025, relLow: 0.62, relHigh: 0.30, reverb: 0.30,
      gainLead: 0.88, gainChord: 0.46, gainBass: 0.58, brightMin: 2600, brightMax: 13800, panSpread: 0.30
    },
    {
      id: 'folk_dizi', name: '真·竹笛 C调 (CC0实录)', shortName: '真·竹笛',
      kind: 'melodic', family: 'wind', gmGroup: 'folk', roles: ['lead'],
      local: false, selfHosted: true, localHttpBase: './samples/folk_dizi/',
      localHttpMidis: [77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 88, 91], fallbackId: 'flute',
      attack: 0.022, relLow: 0.30, relHigh: 0.20, reverb: 0.30,
      gainLead: 0.82, gainChord: 0.38, gainBass: 0.48, brightMin: 2800, brightMax: 12800, panSpread: 0.22
    },
    {
      id: 'folk_xiao', name: '洞箫 · 箫韵 (CC0)', shortName: '洞箫 · 箫韵',
      kind: 'melodic', family: 'wind', gmGroup: 'folk', roles: ['lead'],
      local: false, selfHosted: true, localHttpBase: './samples/folk_xiao/',
      localHttpMidis: [41, 43, 45, 47, 50, 53, 55, 57, 59, 62, 66, 68, 71, 72], fallbackId: 'flute',
      attack: 0.038, relLow: 0.38, relHigh: 0.24, reverb: 0.34,
      gainLead: 0.82, gainChord: 0.40, gainBass: 0.50, brightMin: 2000, brightMax: 9600, panSpread: 0.22
    },
    {
      id: 'folk_guqin', name: '真·古琴散音 (CC-BY实录)', shortName: '真·古琴',
      kind: 'melodic', family: 'plucked', gmGroup: 'folk', roles: ['lead', 'chord', 'bass'],
      local: false, selfHosted: true, licenseLabel: '同源 CC-BY 实录', localHttpBase: './samples/folk_guqin/',
      localHttpMidis: [36, 38, 41, 43, 45], fallbackId: 'guitar_nylon',
      attack: 0.004, relLow: 0.68, relHigh: 0.38, reverb: 0.32,
      gainLead: 0.88, gainChord: 0.50, gainBass: 0.80, brightMin: 1800, brightMax: 9200, panSpread: 0.24
    },
    {
      id: 'folk_dantranh', name: '东亚钢弦筝 (VCSL CC0)', shortName: '东亚钢弦筝',
      kind: 'melodic', family: 'plucked', gmGroup: 'folk', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/folk_dantranh/',
      localHttpMidis: [47, 49, 54, 56, 59, 63, 66, 71, 73, 75, 80, 83], fallbackId: 'folk_guzheng',
      attack: 0.0025, relLow: 0.58, relHigh: 0.28, reverb: 0.28,
      gainLead: 0.84, gainChord: 0.44, gainBass: 0.56, brightMin: 2800, brightMax: 14000, panSpread: 0.30
    },
    {
      id: 'folk_ocarina', name: '真·陶笛颤音 (VCSL CC0)', shortName: '真·陶笛',
      kind: 'melodic', family: 'wind', gmGroup: 'folk', roles: ['lead'],
      local: false, selfHosted: true, localHttpBase: './samples/folk_ocarina/',
      localHttpMidis: [69, 72, 73, 75, 76, 78, 80, 81, 82, 84], fallbackId: 'flute',
      attack: 0.026, relLow: 0.30, relHigh: 0.20, reverb: 0.32,
      gainLead: 0.80, gainChord: 0.38, gainBass: 0.48, brightMin: 2200, brightMax: 10200, panSpread: 0.22
    }
  ];
  for (let i = 0; i < FOLK_INSTRUMENT_DEFS.length; i++) {
    INSTRUMENT_CATALOG[FOLK_INSTRUMENT_DEFS[i].id] = FOLK_INSTRUMENT_DEFS[i];
  }

  // 3 套世界特色真录（VCSL CC0 1.0，托管于同源 ./samples/world_*/）
  const WORLD_STUDIO_DEFS = [
    {
      id: 'world_kalimba', name: '卡林巴拇指琴 (VCSL CC0)', shortName: '卡林巴拇指琴',
      kind: 'melodic', family: 'plucked', gmGroup: 'world_studio', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/world_kalimba/',
      localHttpMidis: [59, 61, 63, 66, 68, 73, 75, 78, 81, 83], fallbackId: 'celesta',
      attack: 0.002, relLow: 0.52, relHigh: 0.26, reverb: 0.30,
      gainLead: 0.84, gainChord: 0.44, gainBass: 0.54, brightMin: 2600, brightMax: 13500, panSpread: 0.28
    },
    {
      id: 'world_harmonica', name: '布鲁斯口琴 (VCSL CC0)', shortName: '布鲁斯口琴',
      kind: 'melodic', family: 'wind', gmGroup: 'world_studio', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/world_harmonica/',
      localHttpMidis: [60, 64, 67, 72, 76, 79, 84, 88, 91, 96], fallbackId: 'sax',
      attack: 0.020, relLow: 0.28, relHigh: 0.18, reverb: 0.26,
      gainLead: 0.80, gainChord: 0.40, gainBass: 0.52, brightMin: 2400, brightMax: 11200, panSpread: 0.20
    },
    {
      id: 'world_glass', name: '水晶玻璃琴 (VCSL CC0)', shortName: '水晶玻璃琴',
      kind: 'melodic', family: 'keys', gmGroup: 'world_studio', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/world_glass/',
      localHttpMidis: [75, 78, 82, 86], fallbackId: 'celesta',
      attack: 0.085, relLow: 0.72, relHigh: 0.45, reverb: 0.42,
      gainLead: 0.74, gainChord: 0.40, gainBass: 0.48, brightMin: 2600, brightMax: 13800, panSpread: 0.36
    }
  ];
  for (let i = 0; i < WORLD_STUDIO_DEFS.length; i++) {
    INSTRUMENT_CATALOG[WORLD_STUDIO_DEFS[i].id] = WORLD_STUDIO_DEFS[i];
  }

  // 8 套录音棚交响真录（VCSL & VSCO-2-CE CC0 1.0，托管于同源 ./samples/orch_*/）
  const ORCH_STUDIO_DEFS = [
    {
      id: 'orch_steinway', name: '施坦威 B 三角钢琴 (CC0)', shortName: '施坦威 B 钢琴',
      kind: 'melodic', family: 'keys', gmGroup: 'orch_studio', roles: ['lead', 'chord', 'bass'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_steinway/',
      localHttpMidis: [24, 30, 36, 42, 48, 54, 60, 68, 74, 80, 86, 92, 98, 104], fallbackId: 'piano',
      attack: 0.0025, relLow: 0.58, relHigh: 0.30, reverb: 0.28,
      gainLead: 0.86, gainChord: 0.46, gainBass: 0.66, brightMin: 2400, brightMax: 14500, panSpread: 0.36
    },
    {
      id: 'orch_harp', name: '音乐会竖琴 (VCSL CC0)', shortName: '音乐会竖琴',
      kind: 'melodic', family: 'plucked', gmGroup: 'orch_studio', roles: ['lead', 'chord', 'bass'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_harp/',
      localHttpMidis: [28, 35, 41, 48, 55, 62, 69, 76, 83, 89, 95, 101], fallbackId: 'harp',
      attack: 0.003, relLow: 0.68, relHigh: 0.34, reverb: 0.34,
      gainLead: 0.84, gainChord: 0.46, gainBass: 0.64, brightMin: 2600, brightMax: 13500, panSpread: 0.34
    },
    {
      id: 'orch_violin', name: '交响小提琴群 (VSCO CC0)', shortName: '交响小提琴群',
      kind: 'melodic', family: 'bowed', gmGroup: 'orch_studio', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_violin/',
      localHttpMidis: [55, 57, 59, 62, 66, 72, 76, 79, 83, 86], fallbackId: 'strings',
      attack: 0.055, relLow: 0.56, relHigh: 0.36, reverb: 0.36,
      gainLead: 0.76, gainChord: 0.40, gainBass: 0.52, brightMin: 2400, brightMax: 11800, panSpread: 0.34
    },
    {
      id: 'orch_cello', name: '交响大提琴群 (VSCO CC0)', shortName: '交响大提琴群',
      kind: 'melodic', family: 'bowed', gmGroup: 'orch_studio', roles: ['bass', 'chord', 'lead'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_cello/',
      localHttpMidis: [36, 40, 47, 50, 53, 60, 64, 67, 74, 77], fallbackId: 'cello',
      attack: 0.048, relLow: 0.52, relHigh: 0.32, reverb: 0.28,
      gainLead: 0.78, gainChord: 0.44, gainBass: 0.80, brightMin: 1600, brightMax: 8400, panSpread: 0.22
    },
    {
      id: 'orch_flute', name: '交响长笛 (VSCO CC0)', shortName: '交响长笛',
      kind: 'melodic', family: 'wind', gmGroup: 'orch_studio', roles: ['lead'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_flute/',
      localHttpMidis: [60, 64, 69, 72, 76, 81, 84, 88, 93, 96], fallbackId: 'flute',
      attack: 0.032, relLow: 0.34, relHigh: 0.22, reverb: 0.32,
      gainLead: 0.80, gainChord: 0.38, gainBass: 0.48, brightMin: 2800, brightMax: 12400, panSpread: 0.24
    },
    {
      id: 'orch_horn', name: '交响圆号 (VSCO CC0)', shortName: '交响圆号',
      kind: 'melodic', family: 'wind', gmGroup: 'orch_studio', roles: ['lead', 'chord', 'bass'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_horn/',
      localHttpMidis: [33, 36, 39, 43, 46, 53, 57, 60, 74, 77], fallbackId: 'brass',
      attack: 0.042, relLow: 0.42, relHigh: 0.26, reverb: 0.34,
      gainLead: 0.78, gainChord: 0.42, gainBass: 0.74, brightMin: 1600, brightMax: 8800, panSpread: 0.24
    },
    {
      id: 'orch_vibes', name: '软槌颤音琴 (VCSL CC0)', shortName: '软槌颤音琴',
      kind: 'melodic', family: 'keys', gmGroup: 'orch_studio', roles: ['lead', 'chord'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_vibes/',
      localHttpMidis: [53, 57, 60, 64, 67, 74, 77, 81, 84, 88], fallbackId: 'epiano',
      attack: 0.002, relLow: 0.62, relHigh: 0.34, reverb: 0.34,
      gainLead: 0.82, gainChord: 0.44, gainBass: 0.56, brightMin: 2200, brightMax: 11800, panSpread: 0.30
    },
    {
      id: 'orch_marimba', name: '交响马林巴 (VCSL CC0)', shortName: '交响马林巴',
      kind: 'melodic', family: 'keys', gmGroup: 'orch_studio', roles: ['lead', 'chord', 'bass'],
      local: false, selfHosted: true, localHttpBase: './samples/orch_marimba/',
      localHttpMidis: [41, 48, 55, 59, 65, 72, 79, 83, 89, 96], fallbackId: 'piano',
      attack: 0.002, relLow: 0.42, relHigh: 0.22, reverb: 0.26,
      gainLead: 0.84, gainChord: 0.44, gainBass: 0.68, brightMin: 2000, brightMax: 11200, panSpread: 0.28
    }
  ];
  for (let i = 0; i < ORCH_STUDIO_DEFS.length; i++) {
    INSTRUMENT_CATALOG[ORCH_STUDIO_DEFS[i].id] = ORCH_STUDIO_DEFS[i];
  }

  // 6 套经典云端鼓机（来自 smpldsnds/drum-machines，m4a 全平台兼容含 iOS/Android/桌面）
  const CLOUD_DRUM_KITS = [
    {
      id: 'drums_808', name: 'Roland TR-808 经典电鼓', shortName: 'TR-808 电鼓',
      kit: 'TR-808', ext: 'm4a', reverb: 0.08,
      map: { kick: 'kick/bd5050', snare: 'snare/sd5050', rim: 'rimshot/rs', clap: 'clap/cp', closedhat: 'hihat-close/ch', openhat: 'hihat-open/oh50', crash: 'cymbal/cy0050', cowbell: 'cowbell/cb', tom1: 'tom-low/lt50', tom2: 'mid-tom/mt50', tom3: 'tom-hi/ht50' }
    },
    {
      id: 'drums_linn', name: 'LinnDrum LM-2 复古流行鼓', shortName: 'LinnDrum LM-2',
      kit: 'LM-2', ext: 'm4a', reverb: 0.12,
      map: { kick: 'kick', snare: 'snare-m', clap: 'clap', closedhat: 'hhclosed', openhat: 'hhopen', crash: 'crash', ride: 'ride', cowbell: 'cowbell', tom1: 'tom-l', tom2: 'tom-m', tom3: 'tom-h' }
    },
    {
      id: 'drums_cr8000', name: 'Roland CR-8000 模拟鼓机', shortName: 'CR-8000 模拟鼓',
      kit: 'Roland-CR-8000', ext: 'm4a', reverb: 0.10,
      map: { kick: 'kick', snare: 'snare', rim: 'rimshot', clap: 'clap', closedhat: 'hihat-closed', openhat: 'hihat-open', crash: 'cymball', cowbell: 'cowbell', tom1: 'tom-low', tom2: 'tom-low', tom3: 'tom-high' }
    },
    {
      id: 'drums_mfb512', name: 'MFB-512 德系电子鼓', shortName: 'MFB-512 电子鼓',
      kit: 'MFB-512', ext: 'm4a', reverb: 0.08,
      map: { kick: 'kick', snare: 'snare', clap: 'clap', closedhat: 'hihat-closed', openhat: 'hihat-open', crash: 'cymbal', tom1: 'tom-low', tom2: 'tom-mid', tom3: 'tom-hi' }
    },
    {
      id: 'drums_rz1', name: 'Casio RZ-1 复古采样鼓', shortName: 'Casio RZ-1',
      kit: 'Casio-RZ1', ext: 'm4a', reverb: 0.10,
      map: { kick: 'kick', snare: 'snare', clap: 'clap', closedhat: 'hihat-closed', openhat: 'hihat-open', crash: 'crash', ride: 'ride', cowbell: 'cowbell', tom1: 'tom-1', tom2: 'tom-2', tom3: 'tom-3' }
    },
    {
      id: 'drums_drumtraks', name: 'Drumtraks 80s 摇滚电子鼓', shortName: 'Drumtraks 鼓机',
      kit: 'Sequential-Circuits-Drumtraks', ext: 'm4a', reverb: 0.11,
      map: { kick: 'DT_Kick', snare: 'DT_Snare', rim: 'DT_Rimshot', clap: 'DT_Clap', closedhat: 'DT_Closedhat', openhat: 'DT_Openhat', crash: 'DT_Crash', ride: 'DT_Ride', cowbell: 'DT_Cowbell', tom1: 'DT_Tom01', tom2: 'DT_Tom01', tom3: 'DT_Tom02' }
    }
  ];
  for (let i = 0; i < CLOUD_DRUM_KITS.length; i++) {
    const d = CLOUD_DRUM_KITS[i];
    INSTRUMENT_CATALOG[d.id] = {
      id: d.id, name: d.name, shortName: d.shortName,
      kind: 'drums', family: 'drums', roles: ['drums'],
      local: false, fallbackId: 'drums_acoustic',
      drumCdnKit: d.kit, drumCdnExt: d.ext, drumCdnMap: d.map,
      reverb: d.reverb
    };
  }
  const CLOUD_DRUM_IDS = Object.freeze(CLOUD_DRUM_KITS.map((d) => d.id));
  const FOLK_IDS = Object.freeze(FOLK_INSTRUMENT_DEFS.map((f) => f.id));
  const WORLD_STUDIO_IDS = Object.freeze(WORLD_STUDIO_DEFS.map((w) => w.id));
  const ORCH_STUDIO_IDS = Object.freeze(ORCH_STUDIO_DEFS.map((o) => o.id));

  Object.freeze(GM_PROGRAM_TO_ID);
  Object.freeze(INSTRUMENT_CATALOG);

  /**
   * 将标准 GM 乐器编号 (0~127) 与 MIDI 轨名精准映射为真实采样乐器 ID
   */
  function gmProgramToInstrumentId(program, stem, trackName) {
    const name = String(trackName || '');
    if (stem === 'drums') {
      if (/808|trap|hip.?hop/i.test(name)) return 'drums_808';
      if (/linn|80s|synth.?pop|disco|retro/i.test(name)) return 'drums_linn';
      if (/lo.?fi|city.?pop|cr.?8000|bossa/i.test(name)) return 'drums_cr8000';
      if (/techno|electro|edm|house|rave/i.test(name)) return 'drums_mfb512';
      if (/rz.?1|casio|12.?bit/i.test(name)) return 'drums_rz1';
      if (/jazz|brush|swing|爵士|刷鼓/i.test(name)) return 'drums_jazz';
      return 'drums_acoustic';
    }

    // 中文/民乐/特色明确轨名优先匹配同源 CC0/CC-BY 实录乐器
    if (/erhu|二胡/i.test(name)) return 'folk_erhu';
    if (/guzheng|古筝/i.test(name)) return 'folk_guzheng';
    if (/dizi|竹笛|笛子/i.test(name)) return 'folk_dizi';
    if (/洞箫|dongxiao|\bxiao\b/i.test(name)) return 'folk_xiao';
    if (/guqin|古琴/i.test(name)) return 'folk_guqin';
    if (/dan.?tranh|越筝|钢弦筝/i.test(name)) return 'folk_dantranh';
    if (/ocarina|陶笛/i.test(name)) return 'folk_ocarina';
    if (/kalimba|mbira|卡林巴|拇指琴/i.test(name)) return 'world_kalimba';
    if (/wine.?glass|玻璃琴|水晶杯/i.test(name)) return 'world_glass';
    if (/steinway|施坦威/i.test(name)) return 'orch_steinway';

    if (Number.isFinite(program) && program >= 0 && program <= 127) {
      const exactId = GM_PROGRAM_TO_ID[Math.round(program)];
      if (exactId && INSTRUMENT_CATALOG[exactId]) return exactId;
    }

    if (/koto|zheng|筝/i.test(name)) return 'koto';
    if (/pipa|shamisen|琵琶|三味线/i.test(name)) return 'gm_106';
    if (/erhu|fiddle|二胡/i.test(name)) return 'gm_110';
    if (/suona|shanai|唢呐/i.test(name)) return 'gm_111';
    if (/dulcimer|yangqin|扬琴/i.test(name)) return 'gm_15';
    if (/shakuhachi|xiao|尺八|洞箫/i.test(name)) return 'gm_77';
    if (/ocarina|陶笛/i.test(name)) return 'gm_79';
    if (/distortion|失真/i.test(name)) return 'gm_30';
    if (/overdrive|过载/i.test(name)) return 'gm_29';
    if (/nylon|classical.*guitar|古典吉他|尼龙/i.test(name)) return 'guitar_nylon';
    if (/electric.*guitar|clean.*guitar|电吉他/i.test(name)) return 'guitar_clean';
    if (/guitar|gtr|木吉他|吉他/i.test(name)) return 'guitar_steel';
    if (/violin|小提琴/i.test(name)) return 'violin';
    if (/cello|大提琴/i.test(name)) return 'cello';
    if (/choir|voice|vocal|合唱|人声/i.test(name)) return 'gm_52';
    if (/string|pad|orch|弦乐|管弦/i.test(name)) return 'strings';
    if (/sax|萨克斯/i.test(name)) return 'sax';
    if (/clarinet|单簧管|黑管/i.test(name)) return 'gm_71';
    if (/oboe|双簧管/i.test(name)) return 'gm_68';
    if (/flute|piccolo|长笛|笛子/i.test(name)) return 'flute';
    if (/accordion|手风琴/i.test(name)) return 'gm_21';
    if (/harmonica|口琴/i.test(name)) return 'gm_22';
    if (/organ|风琴/i.test(name)) return 'gm_19';
    if (/harp|竖琴/i.test(name)) return 'harp';
    if (/music.*box|八音盒/i.test(name)) return 'gm_10';
    if (/marimba|马林巴|木琴/i.test(name)) return 'gm_12';
    if (/celesta|bell|钢片琴/i.test(name)) return 'celesta';
    if (/trumpet|horn|brass|trombone|小号|铜管|圆号|长号/i.test(name)) return 'brass';
    if (/slap.*bass|击弦贝斯/i.test(name)) return 'gm_36';
    if (/upright|acoustic.*bass|double.*bass|原声贝斯|倍大提琴/i.test(name)) return 'bass_acoustic';
    if (/bass|贝斯/i.test(name)) return 'bass_finger';
    if (/rhodes|epiano|e\.?piano|电钢/i.test(name)) return 'epiano';
    if (/piano|grand|key|钢琴/i.test(name)) return 'piano';

    if (stem === 'bass') return 'bass_finger';
    return 'piano';
  }

  function classifyEnsembleName(stemsCfg) {
    const activeIds = [];
    for (const s of STEM_KEYS) {
      if (stemsCfg[s] && stemsCfg[s].active) activeIds.push(stemsCfg[s].instrument);
    }
    const uniq = new Set(activeIds);
    const hasDrums = stemsCfg.drums && stemsCfg.drums.active;

    if (activeIds.length > 0 && activeIds.every((id) => id === 'piano')) {
      return '音乐厅大三角钢琴独奏';
    }
    if (uniq.has('koto') || uniq.has('folk_erhu') || uniq.has('folk_guzheng') || uniq.has('folk_dizi') || uniq.has('folk_xiao') || uniq.has('folk_guqin') || uniq.has('folk_dantranh')) {
      return hasDrums ? '新国风融合乐团' : '东方国风室内雅集';
    }
    if (uniq.has('sax') || uniq.has('drums_jazz') || uniq.has('bass_acoustic')) {
      return '深夜爵士真乐团';
    }
    if ((uniq.has('violin') || uniq.has('cello') || uniq.has('strings')) && !uniq.has('guitar_steel') && !uniq.has('guitar_clean')) {
      return hasDrums ? '流行交响弦乐团' : '维也纳室内弦乐重奏';
    }
    if ((uniq.has('guitar_steel') || uniq.has('guitar_nylon')) && !hasDrums) {
      return '原声木吉他民谣组合';
    }
    if (uniq.has('guitar_clean') || (uniq.has('guitar_steel') && hasDrums)) {
      return '流行摇滚真乐队';
    }
    if (uniq.has('flute') || uniq.has('harp') || uniq.has('celesta')) {
      return '童话室内管弦乐团';
    }
    return hasDrums ? '全编制真乐器交响团' : '纯器乐室内重奏团';
  }

  /**
   * 从解析后的 MIDI 音符与轨名中精准提炼原曲真实编制（含缺席声部休止判断）
   */
  function inferMidiEnsemble(timedNotes, trackNames, bpm) {
    const counts = { lead: 0, chord: 0, bass: 0, drums: 0 };
    const progHist = { lead: new Map(), chord: new Map(), bass: new Map(), drums: new Map() };
    const nameHist = { lead: new Map(), chord: new Map(), bass: new Map(), drums: new Map() };

    for (let i = 0; i < timedNotes.length; i++) {
      const n = timedNotes[i];
      const s = STEM_KEYS.includes(n.stem) ? n.stem : 'chord';
      counts[s]++;
      if (n.program >= 0) {
        progHist[s].set(n.program, (progHist[s].get(n.program) || 0) + 1);
      }
      const tName = trackNames[n.trackIdx] || '';
      if (tName) {
        nameHist[s].set(tName, (nameHist[s].get(tName) || 0) + 1);
      }
    }

    const pickDom = (map) => {
      let bestK = null;
      let bestV = 0;
      for (const [k, v] of map.entries()) {
        if (v > bestV) { bestK = k; bestV = v; }
      }
      return bestK;
    };

    const stems = {};
    for (const s of STEM_KEYS) {
      const domProg = pickDom(progHist[s]);
      const domName = pickDom(nameHist[s]) || '';
      const active = counts[s] > 0;
      let instId = gmProgramToInstrumentId(domProg !== null ? domProg : -1, s, domName);
      if (s === 'bass' && active && domProg !== null && domProg <= 7) {
        instId = domProg <= 3 ? 'piano' : 'epiano';
      }
      if (s === 'bass' && active && domProg !== null && (domProg === 24 || domProg === 25)) {
        instId = domProg === 24 ? 'guitar_nylon' : 'guitar_steel';
      }
      stems[s] = {
        instrument: instId,
        active,
        noteCount: counts[s],
        gmProgram: domProg !== null ? domProg : -1,
        trackName: domName
      };
    }

    if (stems.drums.active && (stems.lead.instrument === 'sax' || stems.bass.instrument === 'bass_acoustic' || stems.chord.instrument === 'epiano') && bpm <= 132) {
      stems.drums.instrument = 'drums_jazz';
    }

    const label = classifyEnsembleName(stems);
    const activeNames = STEM_KEYS
      .filter((s) => stems[s].active)
      .map((s) => (INSTRUMENT_CATALOG[stems[s].instrument] || {}).shortName || stems[s].instrument);
    const restCount = STEM_KEYS.filter((s) => !stems[s].active).length;
    const reason = restCount > 0
      ? `识别原曲 MIDI 编制：${activeNames.join(' + ')}（其余 ${restCount} 席位本曲休止）`
      : `识别原曲 MIDI 全编制：${activeNames.join(' + ')}`;

    return { label, reason, source: 'midi', stems };
  }

  /**
   * 基于上传音频的声学特征（BPM、鼓点密度、高音占比、持续度、低频占比）自动推演最贴合曲风的真实乐团阵容
   */
  function inferAudioEnsemble(metrics) {
    const bpm = clamp(metrics.bpm || 110, 45, 220);
    const dur = Math.max(1, metrics.duration || 10);
    const drumRate = (metrics.drumCount || 0) / dur;
    const leadRate = (metrics.leadCount || 0) / dur;
    const bassRate = (metrics.bassCount || 0) / dur;
    const avgLeadDur = metrics.avgLeadDur || 0.35;
    const avgHighRatio = clamp(metrics.highRatio || 0.25, 0, 1);
    const isMinor = Boolean(metrics.isMinor);

    const hasDrums = drumRate >= 0.42 && (metrics.drumCount || 0) >= 6;
    const hasBass = bassRate >= 0.22 && (metrics.bassCount || 0) >= 4;
    const hasChord = (metrics.chordCount || 0) >= 4;

    let leadInst = 'piano';
    let chordInst = 'piano';
    let bassInst = 'bass_finger';
    let drumsInst = 'drums_acoustic';

    if (!hasDrums) {
      if (avgLeadDur >= 0.58 && isMinor) {
        leadInst = 'violin';
        chordInst = 'piano';
        bassInst = 'cello';
      } else if (avgLeadDur >= 0.54 && avgHighRatio > 0.30) {
        leadInst = 'flute';
        chordInst = 'harp';
        bassInst = 'cello';
      } else if (leadRate >= 1.8 && avgHighRatio > 0.28) {
        leadInst = 'guitar_steel';
        chordInst = 'guitar_steel';
        bassInst = 'cello';
      } else {
        leadInst = 'piano';
        chordInst = 'piano';
        bassInst = 'piano';
      }
    } else if (bpm <= 96) {
      leadInst = avgLeadDur >= 0.50 ? 'violin' : (avgHighRatio > 0.27 ? 'guitar_steel' : 'piano');
      chordInst = leadInst === 'piano' ? 'strings' : 'piano';
      bassInst = 'bass_finger';
      drumsInst = 'drums_acoustic';
    } else if (bpm <= 122 && avgHighRatio < 0.26) {
      leadInst = avgLeadDur >= 0.44 ? 'sax' : 'epiano';
      chordInst = 'epiano';
      bassInst = 'bass_acoustic';
      drumsInst = 'drums_jazz';
    } else {
      leadInst = avgHighRatio > 0.32 ? 'guitar_clean' : 'piano';
      chordInst = leadInst === 'piano' ? 'guitar_steel' : 'strings';
      bassInst = 'bass_finger';
      drumsInst = 'drums_acoustic';
    }

    const stems = {
      lead:  { instrument: leadInst,  active: true,      noteCount: metrics.leadCount || 0 },
      chord: { instrument: chordInst, active: hasChord,  noteCount: metrics.chordCount || 0 },
      bass:  { instrument: bassInst,  active: hasBass,   noteCount: metrics.bassCount || 0 },
      drums: { instrument: drumsInst, active: hasDrums,  noteCount: metrics.drumCount || 0 }
    };

    const label = classifyEnsembleName(stems);
    const activeNames = STEM_KEYS
      .filter((s) => stems[s].active)
      .map((s) => (INSTRUMENT_CATALOG[stems[s].instrument] || {}).shortName || stems[s].instrument);
    const reason = hasDrums
      ? `按音频声学特征（${Math.round(bpm)} BPM）自动编配：${activeNames.join(' + ')}`
      : `检测到抒情无鼓特征，已自动派出：${activeNames.join(' + ')}（鼓组休止）`;

    return { label, reason, source: 'audio', stems };
  }

  function midiToNoteName(midi) {
    const m = Math.round(clamp(midi, 0, 127));
    const oct = Math.floor(m / 12) - 1;
    return `${NOTE_NAMES_SHARP[m % 12]}${oct}`;
  }

  function base64ToArrayBuffer(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes.buffer;
    }
    if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(b64, 'base64');
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    }
    throw new Error('当前环境缺少 Base64 解码器');
  }

  /**
   * 程序化生成自然木质音乐厅立体声脉冲响应（Impulse Response），供真实钢琴混响润色
   */
  function createConcertHallIR(ctx, durationSec = 1.75, decay = 2.75) {
    const sr = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sr * durationSec));
    const ir = ctx.createBuffer(2, length, sr);
    const preDelay = Math.floor(sr * 0.016);

    // 确定性伪随机生成器，确保每次加载声场一致清透
    let seed = 0x51A7E29D;
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    // 早期木墙反射时间点（秒）
    const earlyL = [
      [0.017, 0.36], [0.029, -0.28], [0.043, 0.24], [0.061, -0.19], [0.082, 0.14]
    ];
    const earlyR = [
      [0.021, 0.34], [0.035, -0.27], [0.051, 0.22], [0.069, -0.17], [0.091, 0.13]
    ];

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      const early = ch === 0 ? earlyL : earlyR;
      for (let e = 0; e < early.length; e++) {
        const idx = Math.floor(early[e][0] * sr);
        if (idx >= 0 && idx < length) {
          data[idx] += early[e][1];
        }
      }

      // 扩散混响尾音 + 随时间渐强的一阶低通（模拟真实厅堂高频空气吸收）
      let lp = 0;
      for (let i = preDelay; i < length; i++) {
        const t = (i - preDelay) / Math.max(1, length - preDelay);
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-t * 28));
        const raw = nextRand();
        const alpha = 0.26 * (1 - t * 0.65) + 0.05;
        lp += alpha * (raw - lp);
        data[i] += lp * env * 0.42;
      }
    }
    return ir;
  }

  function clamp(v, min, max) {
    if (!Number.isFinite(v)) return min;
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (clamp(midi, 0, 127) - 69) / 12);
  }

  function freqToMidi(freq) {
    if (!Number.isFinite(freq) || freq <= 0) return 0;
    return 69 + 12 * Math.log2(freq / 440);
  }

  function formatDurationMMSS(sec) {
    const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function stripExtension(filename) {
    if (!filename || typeof filename !== 'string') return '';
    return filename.replace(/\.[^/.]+$/, '').trim();
  }

  function toUint8View(input) {
    if (input instanceof Uint8Array) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (input instanceof ArrayBuffer) {
      return new Uint8Array(input);
    }
    throw new TypeError('需要有效的 ArrayBuffer 或 TypedArray 输入');
  }

  function isMidiHeader(bytes) {
    return (
      bytes &&
      bytes.byteLength >= 4 &&
      bytes[0] === 0x4D && // 'M'
      bytes[1] === 0x54 && // 'T'
      bytes[2] === 0x68 && // 'h'
      bytes[3] === 0x64    // 'd'
    );
  }

  function decodeMetaText(bytes, start, length) {
    const slice = bytes.subarray(start, start + length);
    if (typeof TextDecoder !== 'undefined') {
      try {
        return new TextDecoder('utf-8', { fatal: false }).decode(slice).replace(/\0/g, '').trim();
      } catch (_) {
        // 回退至逐字节解码
      }
    }
    let out = '';
    for (let i = 0; i < slice.length; i++) {
      const b = slice[i];
      if (b >= 32 && b < 127) out += String.fromCharCode(b);
    }
    return out.trim();
  }

  // ============================================================================
  // 2. 零依赖 SMF MIDI (Type 0 / Type 1) 二进制解析器
  // ============================================================================

  function buildSectionsFromNotes(notes, duration, bpm) {
    const safeDur = Math.max(1, duration);
    const barSec = (60 / clamp(bpm || 120, 40, 240)) * 4;
    let count = Math.round(safeDur / Math.max(barSec * 8, 12));
    count = clamp(count, 3, 6);
    if (safeDur < 18) count = Math.min(count, 3);

    const segLen = safeDur / count;
    const densities = new Array(count).fill(0);
    const pitchSums = new Array(count).fill(0);
    const pitchCnts = new Array(count).fill(0);

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const idx = Math.min(count - 1, Math.max(0, Math.floor(n.time / segLen)));
      densities[idx] += 0.5 + 0.5 * (n.velocity || 0.7);
      if (n.stem !== 'drums') {
        pitchSums[idx] += n.midi;
        pitchCnts[idx] += 1;
      }
    }

    let maxDensity = 1;
    let peakIdx = Math.floor(count / 2);
    for (let i = 0; i < count; i++) {
      if (densities[i] > maxDensity) {
        maxDensity = densities[i];
        peakIdx = i;
      }
    }

    const sections = [];
    for (let i = 0; i < count; i++) {
      const start = Number((i * segLen).toFixed(3));
      const end = Number((i === count - 1 ? safeDur : (i + 1) * segLen).toFixed(3));
      const rel = densities[i] / maxDensity;
      const avgP = pitchCnts[i] > 0 ? pitchSums[i] / pitchCnts[i] : 64;

      let label = '展开 · 交织';
      let mood = 'warm';

      if (i === 0) {
        label = rel > 0.75 ? '开篇 · 疾奏' : '前奏 · 序幕';
        mood = rel > 0.75 ? 'bright' : 'calm';
      } else if (i === count - 1) {
        label = rel > 0.8 ? '终章 · 满奏' : '尾声 · 余韵';
        mood = rel > 0.8 ? 'intense' : 'serene';
      } else if (i === peakIdx) {
        label = '华彩 · 高潮';
        mood = 'intense';
      } else if (rel >= 0.7) {
        label = avgP >= 66 ? '副歌 · 昂扬' : '推进 · 律动';
        mood = 'bright';
      } else if (rel <= 0.42) {
        label = '间奏 · 留白';
        mood = 'calm';
      } else {
        label = '主歌 · 铺陈';
        mood = 'warm';
      }

      sections.push({ start, end, label, mood });
    }
    return sections;
  }

  function buildAudioSections(duration) {
    const safeDur = Math.max(1, duration);
    const defs = [
      { r0: 0.00, r1: 0.16, label: '前奏 · 入场', mood: 'calm' },
      { r0: 0.16, r1: 0.44, label: '主歌 · 铺陈', mood: 'warm' },
      { r0: 0.44, r1: 0.76, label: '副歌 · 绽放', mood: 'intense' },
      { r0: 0.76, r1: 1.00, label: '尾声 · 余韵', mood: 'serene' }
    ];
    return defs.map((d) => ({
      start: Number((d.r0 * safeDur).toFixed(3)),
      end: Number((d.r1 * safeDur).toFixed(3)),
      label: d.label,
      mood: d.mood
    }));
  }

  /**
   * 静态 SMF MIDI 二进制解析器（支持 Type 0 / Type 1，零外部依赖）
   * @param {ArrayBuffer|Uint8Array} arrayBuffer
   * @param {string} [titleHint]
   * @returns {object} 标准 Score 对象
   */
  function parseMidiBuffer(arrayBuffer, titleHint) {
    const bytes = toUint8View(arrayBuffer);
    if (bytes.byteLength < 14) {
      throw new Error('MIDI 文件过短，无法解析文件头');
    }
    if (!isMidiHeader(bytes)) {
      throw new Error('无效的 MIDI 文件头（缺少 MThd 标识）');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const headerLength = view.getUint32(4, false);
    if (headerLength < 6 || 8 + headerLength > bytes.byteLength) {
      throw new Error('MIDI 文件头长度损坏');
    }

    const format = view.getUint16(8, false);
    const declaredTracks = view.getUint16(10, false);
    const division = view.getUint16(12, false);

    let isSmpte = false;
    let tpqn = 480;
    let smpteTicksPerSec = 480;

    if ((division & 0x8000) !== 0) {
      isSmpte = true;
      const rawFps = (division >> 8) & 0xFF;
      const fps = rawFps >= 128 ? 256 - rawFps : rawFps;
      const subFrames = division & 0xFF;
      const effectiveFps = fps === 29 ? 29.97 : (fps || 25);
      smpteTicksPerSec = Math.max(1, effectiveFps * (subFrames || 40));
    } else {
      tpqn = (division & 0x7FFF) || 480;
    }

    const tempoEvents = [];
    const rawNotes = [];
    const trackNames = [];
    let firstGlobalName = '';
    let offset = 8 + headerLength;
    let parsedTracks = 0;

    function readVLQ(endLimit) {
      let value = 0;
      let count = 0;
      while (offset < endLimit && count < 4) {
        const b = bytes[offset++];
        value = (value << 7) | (b & 0x7F);
        count++;
        if ((b & 0x80) === 0) {
          return value;
        }
      }
      return value;
    }

    while (offset + 8 <= bytes.byteLength) {
      const chunkId =
        String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const chunkLen = view.getUint32(offset + 4, false);
      offset += 8;
      const chunkEnd = Math.min(bytes.byteLength, offset + chunkLen);

      if (chunkId !== 'MTrk') {
        offset = chunkEnd;
        continue;
      }

      const trackIdx = parsedTracks++;
      let absTick = 0;
      let runningStatus = 0;
      let trackName = '';

      // 记录每通道当前音色与延音踏板
      const channelPrograms = new Int16Array(16).fill(-1);
      const sustainDown = new Uint8Array(16);
      // 活动音符：key = (ch << 7) | pitch -> array of { startTick, velocity, program, sustained }
      const activeNotes = new Map();

      function closeNote(ch, pitch, endTick, forceClose) {
        const key = (ch << 7) | pitch;
        const list = activeNotes.get(key);
        if (!list || list.length === 0) return;

        if (!forceClose && sustainDown[ch]) {
          for (let i = 0; i < list.length; i++) {
            list[i].sustained = true;
          }
          return;
        }

        const n = list.shift();
        if (list.length === 0) activeNotes.delete(key);
        rawNotes.push({
          trackIdx,
          ch,
          midi: pitch,
          velocity: clamp(n.velocity / 127, 0.08, 1),
          startTick: n.startTick,
          endTick: Math.max(n.startTick + 1, endTick),
          program: n.program
        });
      }

      function releaseSustained(ch, endTick) {
        for (const [key, list] of activeNotes.entries()) {
          if ((key >> 7) !== ch) continue;
          const remaining = [];
          for (let i = 0; i < list.length; i++) {
            const n = list[i];
            if (n.sustained) {
              rawNotes.push({
                trackIdx,
                ch,
                midi: key & 0x7F,
                velocity: clamp(n.velocity / 127, 0.08, 1),
                startTick: n.startTick,
                endTick: Math.max(n.startTick + 1, endTick),
                program: n.program
              });
            } else {
              remaining.push(n);
            }
          }
          if (remaining.length === 0) {
            activeNotes.delete(key);
          } else {
            activeNotes.set(key, remaining);
          }
        }
      }

      while (offset < chunkEnd) {
        const delta = readVLQ(chunkEnd);
        absTick += delta;
        if (offset >= chunkEnd) break;

        let status = bytes[offset];
        if (status < 0x80) {
          // Running Status
          if (runningStatus === 0) {
            offset++;
            continue;
          }
          status = runningStatus;
        } else {
          offset++;
          if (status < 0xF0) {
            runningStatus = status;
          }
        }

        if (status === 0xFF) {
          // Meta Event
          if (offset >= chunkEnd) break;
          const metaType = bytes[offset++];
          const metaLen = readVLQ(chunkEnd);
          const metaEnd = Math.min(chunkEnd, offset + metaLen);

          if (metaType === 0x51 && metaLen >= 3 && offset + 3 <= chunkEnd) {
            const usPerQuarter =
              (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
            if (usPerQuarter > 0) {
              tempoEvents.push({ tick: absTick, usPerQuarter });
            }
          } else if (metaType === 0x03 && metaLen > 0) {
            const decoded = decodeMetaText(bytes, offset, metaEnd - offset);
            if (decoded) {
              if (!trackName) trackName = decoded;
              if (!firstGlobalName) firstGlobalName = decoded;
            }
          } else if (metaType === 0x2F) {
            offset = chunkEnd;
            break;
          }
          offset = metaEnd;
        } else if (status === 0xF0 || status === 0xF7) {
          // SysEx
          runningStatus = 0;
          const sysLen = readVLQ(chunkEnd);
          offset = Math.min(chunkEnd, offset + sysLen);
        } else if (status >= 0xF1) {
          // 其他系统实时/通用消息容错跳过
          if (status === 0xF2) offset = Math.min(chunkEnd, offset + 2);
          else if (status === 0xF1 || status === 0xF3) offset = Math.min(chunkEnd, offset + 1);
        } else {
          // Channel Voice Messages
          const cmd = status & 0xF0;
          const ch = status & 0x0F;

          if (cmd === 0x80) {
            if (offset + 2 > chunkEnd) break;
            const pitch = bytes[offset++] & 0x7F;
            offset++; // release velocity
            closeNote(ch, pitch, absTick, false);
          } else if (cmd === 0x90) {
            if (offset + 2 > chunkEnd) break;
            const pitch = bytes[offset++] & 0x7F;
            const vel = bytes[offset++] & 0x7F;
            if (vel === 0) {
              closeNote(ch, pitch, absTick, false);
            } else {
              const key = (ch << 7) | pitch;
              let list = activeNotes.get(key);
              if (list && list.length > 0) {
                // 同音高重复触发时先干净收束上一音符
                closeNote(ch, pitch, absTick, true);
                list = activeNotes.get(key);
              }
              if (!list) {
                list = [];
                activeNotes.set(key, list);
              }
              list.push({
                startTick: absTick,
                velocity: vel,
                program: channelPrograms[ch],
                sustained: false
              });
            }
          } else if (cmd === 0xA0) {
            offset = Math.min(chunkEnd, offset + 2);
          } else if (cmd === 0xB0) {
            if (offset + 2 > chunkEnd) break;
            const cc = bytes[offset++] & 0x7F;
            const val = bytes[offset++] & 0x7F;
            if (cc === 64) {
              const isDown = val >= 64 ? 1 : 0;
              if (sustainDown[ch] && !isDown) {
                releaseSustained(ch, absTick);
              }
              sustainDown[ch] = isDown;
            } else if (cc === 123 || cc === 120) {
              // All Notes Off / All Sound Off
              sustainDown[ch] = 0;
              for (const key of Array.from(activeNotes.keys())) {
                if ((key >> 7) === ch) {
                  closeNote(ch, key & 0x7F, absTick, true);
                }
              }
            }
          } else if (cmd === 0xC0) {
            if (offset + 1 > chunkEnd) break;
            channelPrograms[ch] = bytes[offset++] & 0x7F;
          } else if (cmd === 0xD0) {
            offset = Math.min(chunkEnd, offset + 1);
          } else if (cmd === 0xE0) {
            offset = Math.min(chunkEnd, offset + 2);
          }
        }
      }

      // 轨道结束时关闭全部残留悬空音符
      const tailTick = Math.max(absTick, 1);
      for (const [key, list] of activeNotes.entries()) {
        const ch = key >> 7;
        const pitch = key & 0x7F;
        for (let i = 0; i < list.length; i++) {
          const n = list[i];
          rawNotes.push({
            trackIdx,
            ch,
            midi: pitch,
            velocity: clamp(n.velocity / 127, 0.08, 1),
            startTick: n.startTick,
            endTick: Math.max(n.startTick + Math.round(tpqn * 0.25), tailTick),
            program: n.program
          });
        }
      }

      trackNames[trackIdx] = trackName;
      offset = chunkEnd;
    }

    if (rawNotes.length === 0) {
      throw new Error('MIDI 文件中未解析到有效音符数据');
    }

    // ------------------------------------------------------------------------
    // 构建高精度分段速度映射表（Tick -> Seconds）
    // ------------------------------------------------------------------------
    tempoEvents.sort((a, b) => a.tick - b.tick);
    const tempoMap = [];
    for (let i = 0; i < tempoEvents.length; i++) {
      const ev = tempoEvents[i];
      if (tempoMap.length > 0 && tempoMap[tempoMap.length - 1].tick === ev.tick) {
        tempoMap[tempoMap.length - 1].usPerQuarter = ev.usPerQuarter;
      } else {
        tempoMap.push({ tick: ev.tick, usPerQuarter: ev.usPerQuarter, sec: 0 });
      }
    }
    if (tempoMap.length === 0 || tempoMap[0].tick > 0) {
      tempoMap.unshift({ tick: 0, usPerQuarter: 500000, sec: 0 });
    }
    for (let i = 1; i < tempoMap.length; i++) {
      const prev = tempoMap[i - 1];
      const dtTicks = tempoMap[i].tick - prev.tick;
      tempoMap[i].sec = prev.sec + (dtTicks / tpqn) * (prev.usPerQuarter / 1e6);
    }

    function tickToSec(tick) {
      if (isSmpte) {
        return tick / smpteTicksPerSec;
      }
      let lo = 0;
      let hi = tempoMap.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (tempoMap[mid].tick <= tick) lo = mid;
        else hi = mid - 1;
      }
      const seg = tempoMap[lo];
      return seg.sec + ((tick - seg.tick) / tpqn) * (seg.usPerQuarter / 1e6);
    }

    // 主 BPM 计算（取持续时长最长或初始主速度）
    const primaryUs = tempoMap[0].usPerQuarter || 500000;
    const bpm = Math.round(clamp(60000000 / primaryUs, 40, 240));

    // 转换时间戳
    const timedNotes = rawNotes.map((rn) => {
      const startSec = tickToSec(rn.startTick);
      const endSec = tickToSec(rn.endTick);
      return {
        trackIdx: rn.trackIdx,
        ch: rn.ch,
        midi: rn.midi,
        velocity: rn.velocity,
        time: startSec,
        duration: clamp(endSec - startSec, 0.05, 6.5),
        program: rn.program,
        stem: 'chord'
      };
    });

    // ------------------------------------------------------------------------
    // 智能四声部分流：drums / bass / lead / chord
    // ------------------------------------------------------------------------
    const drumNameRe = /drum|perc|kit|beat|rhythm|cymbal|snare|kick|鼓|打击/i;
    const bassNameRe = /bass|sub|contra|cello|tuba|贝斯|低音/i;
    const leadNameRe = /lead|melody|vocal|voice|solo|violin|flute|sax|trumpet|oboe|clarinet|主旋律|人声|独奏/i;
    const chordNameRe = /chord|pad|piano|guitar|strings|organ|harp|brass|acomp|伴奏|和声|钢琴/i;

    const groups = new Map();
    for (let i = 0; i < timedNotes.length; i++) {
      const n = timedNotes[i];
      const tName = trackNames[n.trackIdx] || '';
      if (n.ch === 9 || (drumNameRe.test(tName) && n.midi < 85 && n.program < 0)) {
        n.stem = 'drums';
        continue;
      }
      const gKey = `${n.trackIdx}:${n.ch}`;
      let g = groups.get(gKey);
      if (!g) {
        g = {
          key: gKey,
          trackIdx: n.trackIdx,
          ch: n.ch,
          name: tName,
          notes: [],
          pitchSum: 0,
          minPitch: 127,
          maxPitch: 0,
          programCounts: new Map(),
          isBassGroup: false
        };
        groups.set(gKey, g);
      }
      g.notes.push(n);
      g.pitchSum += n.midi;
      if (n.midi < g.minPitch) g.minPitch = n.midi;
      if (n.midi > g.maxPitch) g.maxPitch = n.midi;
      if (n.program >= 0) {
        g.programCounts.set(n.program, (g.programCounts.get(n.program) || 0) + 1);
      }
    }

    const melodicGroups = [];
    for (const g of groups.values()) {
      g.avgPitch = g.pitchSum / Math.max(1, g.notes.length);

      let domProg = -1;
      let domCount = 0;
      for (const [p, c] of g.programCounts.entries()) {
        if (c > domCount) {
          domProg = p;
          domCount = c;
        }
      }
      g.dominantProgram = domProg;

      const isBassProgram =
        (domProg >= 32 && domProg <= 39) || domProg === 42 || domProg === 43 || domProg === 58;
      if (bassNameRe.test(g.name) || isBassProgram || g.avgPitch < 52) {
        g.isBassGroup = true;
        for (let i = 0; i < g.notes.length; i++) {
          g.notes[i].stem = 'bass';
        }
        continue;
      }

      // 将单音音高 < 52 的低音分流至 bass，其余参与主旋律/和声分析
      const upperNotes = [];
      for (let i = 0; i < g.notes.length; i++) {
        if (g.notes[i].midi < 52) {
          g.notes[i].stem = 'bass';
        } else {
          upperNotes.push(g.notes[i]);
        }
      }
      if (upperNotes.length === 0) continue;

      upperNotes.sort((a, b) => a.time - b.time || b.midi - a.midi);
      let overlapCount = 0;
      let upperPitchSum = 0;
      for (let i = 0; i < upperNotes.length; i++) {
        upperPitchSum += upperNotes[i].midi;
        if (i > 0 && upperNotes[i].time - upperNotes[i - 1].time < 0.04) {
          overlapCount++;
        }
      }
      g.upperNotes = upperNotes;
      g.upperAvgPitch = upperPitchSum / upperNotes.length;
      g.polyRatio = overlapCount / upperNotes.length;
      melodicGroups.push(g);
    }

    function splitPolyphonicLeadChord(noteList) {
      noteList.sort((a, b) => a.time - b.time || b.midi - a.midi);
      let i = 0;
      while (i < noteList.length) {
        const anchorTime = noteList[i].time;
        let j = i + 1;
        while (j < noteList.length && noteList[j].time - anchorTime <= 0.038) {
          j++;
        }
        // 同窗内最高音归主旋律，其余归和声
        let topIdx = i;
        for (let k = i + 1; k < j; k++) {
          if (noteList[k].midi > noteList[topIdx].midi) topIdx = k;
        }
        for (let k = i; k < j; k++) {
          noteList[k].stem = k === topIdx ? 'lead' : 'chord';
        }
        i = j;
      }
    }

    if (melodicGroups.length === 1) {
      const only = melodicGroups[0];
      if (only.polyRatio > 0.14) {
        splitPolyphonicLeadChord(only.upperNotes);
      } else {
        for (let i = 0; i < only.upperNotes.length; i++) {
          only.upperNotes[i].stem = 'lead';
        }
      }
    } else if (melodicGroups.length > 1) {
      let bestGroup = melodicGroups[0];
      let bestScore = -Infinity;
      for (let i = 0; i < melodicGroups.length; i++) {
        const g = melodicGroups[i];
        let score = g.upperAvgPitch * 1.15 - g.polyRatio * 32;
        if (leadNameRe.test(g.name)) score += 26;
        if (chordNameRe.test(g.name)) score -= 12;
        // 极少量装饰音轨道不抢主旋律
        if (g.upperNotes.length < 4) score -= 20;
        if (score > bestScore) {
          bestScore = score;
          bestGroup = g;
        }
      }

      for (let i = 0; i < melodicGroups.length; i++) {
        const g = melodicGroups[i];
        if (g === bestGroup) {
          if (g.polyRatio > 0.32) {
            splitPolyphonicLeadChord(g.upperNotes);
          } else {
            for (let k = 0; k < g.upperNotes.length; k++) {
              g.upperNotes[k].stem = 'lead';
            }
          }
        } else {
          for (let k = 0; k < g.upperNotes.length; k++) {
            g.upperNotes[k].stem = 'chord';
          }
        }
      }
    }

    // 输出标准化音符数组（按时间升序）
    const notes = timedNotes
      .map((n) => ({
        time: Number(n.time.toFixed(4)),
        duration: Number(n.duration.toFixed(4)),
        midi: n.midi,
        velocity: Number(n.velocity.toFixed(3)),
        stem: n.stem
      }))
      .sort((a, b) => a.time - b.time || a.midi - b.midi);

    let maxEnd = 0;
    for (let i = 0; i < notes.length; i++) {
      const e = notes[i].time + notes[i].duration;
      if (e > maxEnd) maxEnd = e;
    }
    const duration = Number(Math.max(1, maxEnd + 0.5).toFixed(3));
    const sections = buildSectionsFromNotes(notes, duration, bpm);

    const cleanHint = stripExtension(titleHint);
    const resolvedTitle = cleanHint || firstGlobalName || '本地 MIDI 乐谱';
    const trackCount = Math.max(parsedTracks, declaredTracks || 1);
    const ensemble = inferMidiEnsemble(timedNotes, trackNames, bpm);

    return {
      id: `midi-${Date.now().toString(36)}-${notes.length}`,
      title: resolvedTitle,
      subtitle: `SMF Type ${format} · ${trackCount} 轨 · ${bpm} BPM · ${ensemble.label}`,
      bpm,
      duration,
      sections,
      ensemble,
      notes
    };
  }

  // ============================================================================
  // 3. 24 点单选框波形 DFT -> PeriodicWave 谐波系数计算
  // ============================================================================

  /**
   * 计算离散傅里叶变换（DFT）并做高频抗刺耳衰减，生成 PeriodicWave 所需 real/imag 系数
   * @param {ArrayLike<number>} samples24 归一化高度 [-1..1]
   * @returns {{ real: Float32Array, imag: Float32Array, hasEnergy: boolean }}
   */
  function computeWaveDFT(samples24) {
    const N = samples24 && samples24.length >= 4 ? samples24.length : 24;
    const clean = new Float32Array(N);
    let mean = 0;
    for (let i = 0; i < N; i++) {
      const v = samples24 && i < samples24.length ? clamp(samples24[i], -1, 1) : 0;
      clean[i] = v;
      mean += v;
    }
    mean /= N;

    let energy = 0;
    for (let i = 0; i < N; i++) {
      clean[i] -= mean;
      energy += clean[i] * clean[i];
    }

    const K = Math.min(12, Math.floor(N / 2));
    const real = new Float32Array(K + 1);
    const imag = new Float32Array(K + 1);
    real[0] = 0;
    imag[0] = 0;

    if (energy < 1e-4) {
      // 全平直线时优雅回退为纯净暖音基波，防止合成器静音
      imag[1] = 1.0;
      imag[2] = 0.22;
      imag[3] = 0.08;
      return { real, imag, hasEnergy: false };
    }

    let maxMag = 0;
    for (let k = 1; k <= K; k++) {
      let a = 0;
      let b = 0;
      const w = (2 * Math.PI * k) / N;
      for (let n = 0; n < N; n++) {
        const angle = w * n;
        a += clean[n] * Math.cos(angle);
        b += clean[n] * Math.sin(angle);
      }
      a = (2 / N) * a;
      b = (2 / N) * b;

      // 高次谐波柔化衰减（防金属刺耳与混叠），同时完整保留单选框波形轮廓特征
      const rolloff = 1 / Math.pow(k, 0.58);
      const taper = k > K - 3 ? 0.55 + 0.45 * ((K - k) / 3) : 1.0;
      const weight = rolloff * taper;

      real[k] = a * weight;
      imag[k] = b * weight;
      const mag = Math.hypot(real[k], imag[k]);
      if (mag > maxMag) maxMag = mag;
    }

    // 归一化避免极小数值浮点损失
    if (maxMag > 1e-6) {
      const inv = 1 / maxMag;
      for (let k = 1; k <= K; k++) {
        real[k] *= inv;
        imag[k] *= inv;
      }
    } else {
      imag[1] = 1.0;
    }

    return { real, imag, hasEnergy: true };
  }

  // ============================================================================
  // 4. 轻量级精准 NSDF 自相关主频追踪器
  // ============================================================================

  /**
   * 改进型归一化平方差函数（NSDF）基频估计，支持 2x 降采样加速与抛物线插值
   * @param {Float32Array} timeData
   * @param {number} sampleRate
   * @param {Float32Array} scratchHalf 长度 >= timeData.length / 2 的复用缓存
   */
  function detectPitchNSDF(timeData, sampleRate, scratchHalf) {
    const N = timeData.length;
    const M = Math.min(512, N >> 1);
    const effSr = sampleRate * 0.5;

    let sumSq = 0;
    for (let i = 0; i < M; i++) {
      const s = 0.5 * (timeData[i * 2] + timeData[i * 2 + 1]);
      scratchHalf[i] = s;
      sumSq += s * s;
    }

    const rms = Math.sqrt(sumSq / M);
    if (rms < 0.012) {
      return { hz: 0, midi: 0, confidence: 0 };
    }

    const minLag = Math.max(10, Math.floor(effSr / 1150));
    const maxLag = Math.min(M - 32, Math.floor(effSr / 72));
    if (maxLag <= minLag + 4) {
      return { hz: 0, midi: 0, confidence: 0 };
    }

    const win = M - maxLag;
    let bestPeakLag = -1;
    let bestPeakVal = 0;
    const peaks = [];

    let prevVal = 1.0;
    let currVal = 1.0;
    let inPositive = false;
    let localMaxVal = -1;
    let localMaxLag = -1;
    let passedFirstZero = false;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let ac = 0;
      let norm = 0;
      for (let i = 0; i < win; i++) {
        const a = scratchHalf[i];
        const b = scratchHalf[i + lag];
        ac += a * b;
        norm += a * a + b * b;
      }
      const val = norm > 1e-9 ? (2 * ac) / norm : 0;

      if (!passedFirstZero) {
        if (val <= 0) passedFirstZero = true;
      } else {
        if (val > 0) {
          if (!inPositive) {
            inPositive = true;
            localMaxVal = val;
            localMaxLag = lag;
          } else if (val > localMaxVal) {
            localMaxVal = val;
            localMaxLag = lag;
          }
        } else if (inPositive) {
          peaks.push({ lag: localMaxLag, val: localMaxVal });
          if (localMaxVal > bestPeakVal) {
            bestPeakVal = localMaxVal;
            bestPeakLag = localMaxLag;
          }
          inPositive = false;
        }
      }

      prevVal = currVal;
      currVal = val;
    }

    if (inPositive && localMaxLag > 0) {
      peaks.push({ lag: localMaxLag, val: localMaxVal });
      if (localMaxVal > bestPeakVal) {
        bestPeakVal = localMaxVal;
        bestPeakLag = localMaxLag;
      }
    }

    if (bestPeakVal < 0.36 || peaks.length === 0) {
      return { hz: 0, midi: 0, confidence: clamp(bestPeakVal, 0, 0.35) };
    }

    // 选取首个超过最高峰 82% 的峰值，抑制低八度误判
    const threshold = bestPeakVal * 0.82;
    let chosenLag = bestPeakLag;
    let chosenVal = bestPeakVal;
    for (let i = 0; i < peaks.length; i++) {
      if (peaks[i].val >= threshold) {
        chosenLag = peaks[i].lag;
        chosenVal = peaks[i].val;
        break;
      }
    }

    // 对选定 lag 周围三点做抛物线插值，提升半音级精度
    const evalLag = (lg) => {
      if (lg < 1 || lg >= M - win) return chosenVal;
      let ac = 0;
      let norm = 0;
      for (let i = 0; i < win; i++) {
        const a = scratchHalf[i];
        const b = scratchHalf[i + lg];
        ac += a * b;
        norm += a * a + b * b;
      }
      return norm > 1e-9 ? (2 * ac) / norm : 0;
    };

    const yL = evalLag(chosenLag - 1);
    const yC = chosenVal;
    const yR = evalLag(chosenLag + 1);
    const denom = 2 * (yL - 2 * yC + yR);
    let refinedLag = chosenLag;
    if (Math.abs(denom) > 1e-6) {
      const shift = clamp((yL - yR) / denom, -0.5, 0.5);
      refinedLag = chosenLag + shift;
    }

    const hz = refinedLag > 0 ? effSr / refinedLag : 0;
    if (!Number.isFinite(hz) || hz < 65 || hz > 1250) {
      return { hz: 0, midi: 0, confidence: 0 };
    }

    return {
      hz,
      midi: clamp(freqToMidi(hz), 24, 108),
      confidence: clamp(chosenVal, 0, 1)
    };
  }

  // ============================================================================
  // 4.5 高速离线自动扒谱锁调引擎（Radix-2 FFT + Krumhansl 调性锁死 + 4声部简谱）
  // ============================================================================

  const OFFLINE_FFT_SIZE = 1024;
  const OFFLINE_HALF_FFT = OFFLINE_FFT_SIZE >> 1;
  const OFFLINE_HANN = new Float32Array(OFFLINE_FFT_SIZE);
  const OFFLINE_BITREV = new Uint16Array(OFFLINE_FFT_SIZE);
  const OFFLINE_COS = new Float32Array(OFFLINE_HALF_FFT);
  const OFFLINE_SIN = new Float32Array(OFFLINE_HALF_FFT);

  (function initOfflineFftTables() {
    const N = OFFLINE_FFT_SIZE;
    const bits = 10; // log2(1024)
    for (let i = 0; i < N; i++) {
      OFFLINE_HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
      let x = i;
      let r = 0;
      for (let b = 0; b < bits; b++) {
        r = (r << 1) | (x & 1);
        x >>= 1;
      }
      OFFLINE_BITREV[i] = r;
    }
    for (let k = 0; k < OFFLINE_HALF_FFT; k++) {
      const ang = (2 * Math.PI * k) / N;
      OFFLINE_COS[k] = Math.cos(ang);
      OFFLINE_SIN[k] = Math.sin(ang);
    }
  })();

  // 标准 Krumhansl-Schmuckler 调性轮廓
  const KS_MAJOR_PROFILE = new Float32Array([
    6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88
  ]);
  const KS_MINOR_PROFILE = new Float32Array([
    6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17
  ]);
  const NOTE_NAMES_CN = Object.freeze([
    'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'
  ]);
  const MAJOR_SCALE_STEPS = Object.freeze([0, 2, 4, 5, 7, 9, 11]);
  const MINOR_SCALE_STEPS = Object.freeze([0, 2, 3, 5, 7, 8, 10]);

  /**
   * 零分配基-2 Cooley-Tukey Radix-2 FFT（原地计算，输入已加窗且按位反转装载到 re）
   * @param {Float32Array} re 长度 1024
   * @param {Float32Array} im 长度 1024（调用前已清零）
   */
  function radix2FftInPlace(re, im) {
    const N = OFFLINE_FFT_SIZE;
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1;
      const stride = N / len;
      for (let i = 0; i < N; i += len) {
        for (let j = 0; j < half; j++) {
          const twIdx = j * stride;
          const wr = OFFLINE_COS[twIdx];
          const wi = -OFFLINE_SIN[twIdx];
          const u = i + j;
          const v = u + half;
          const tr = re[v] * wr - im[v] * wi;
          const ti = re[v] * wi + im[v] * wr;
          re[v] = re[u] - tr;
          im[v] = im[u] - ti;
          re[u] += tr;
          im[u] += ti;
        }
      }
    }
  }

  function pearsonCorr12(chroma, profile, rootShift) {
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < 12; i++) {
      sumX += chroma[(rootShift + i) % 12];
      sumY += profile[i];
    }
    const meanX = sumX / 12;
    const meanY = sumY / 12;
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < 12; i++) {
      const dx = chroma[(rootShift + i) % 12] - meanX;
      const dy = profile[i] - meanY;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }
    const denom = Math.sqrt(denX * denY);
    return denom > 1e-9 ? num / denom : 0;
  }

  /**
   * 抗混叠降采样至 ~11025Hz 单声道（整数步长盒式均值抗混叠抽取，保留 3600..5300Hz 踩镲瞬态）
   */
  function downsampleBufferMono(audioBuffer) {
    const origSr = Number(audioBuffer.sampleRate) || 44100;
    const numCh = Math.max(1, Number(audioBuffer.numberOfChannels) || 1);
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = numCh > 1 ? audioBuffer.getChannelData(1) : null;
    const origLen = ch0.length;
    const step = origSr > 13500 ? Math.max(1, Math.round(origSr / 11025)) : 1;
    const effSr = origSr / step;
    const rawOutLen = Math.max(1, Math.floor(origLen / step));
    const outLen = Math.max(OFFLINE_FFT_SIZE, rawOutLen);
    const mono = new Float32Array(outLen);

    if (step === 1) {
      if (ch1) {
        for (let i = 0; i < origLen; i++) {
          mono[i] = 0.5 * (ch0[i] + ch1[i]);
        }
      } else {
        mono.set(ch0.subarray(0, Math.min(origLen, outLen)));
      }
      return { mono, sampleRate: effSr, validLen: origLen };
    }

    const invStep = 1 / step;
    const invStepStereo = 0.5 / step;

    if (ch1) {
      for (let i = 0; i < rawOutLen; i++) {
        let sum = 0;
        const base = i * step;
        for (let k = 0; k < step; k++) {
          sum += ch0[base + k] + ch1[base + k];
        }
        mono[i] = sum * invStepStereo;
      }
    } else {
      for (let i = 0; i < rawOutLen; i++) {
        let sum = 0;
        const base = i * step;
        for (let k = 0; k < step; k++) {
          sum += ch0[base + k];
        }
        mono[i] = sum * invStep;
      }
    }

    return { mono, sampleRate: effSr, validLen: rawOutLen };
  }

  /**
   * 从 12 半音合法顺阶三和弦中，在 [48..67] 范围内选出零二度撞音且声部连接最顺滑的排列
   */
  function voiceDiatonicTriad(chord, prevCenter) {
    const r = chord.root;
    const thirdInterval = chord.isMinorTriad ? 3 : 4;
    const n0 = 48 + r; // 严格落于 [48..59]
    const candidates = [];

    // 原位：[n0, n0+third, n0+7] 必全落于 [48..66]
    candidates.push([n0, n0 + thirdInterval, n0 + 7]);

    // 第一转位：[n0+third, n0+7, n0+12]
    if (n0 + 12 <= 67) {
      candidates.push([n0 + thirdInterval, n0 + 7, n0 + 12]);
    }

    // 第二转位：[n0-5, n0, n0+third]
    if (n0 - 5 >= 48) {
      candidates.push([n0 - 5, n0, n0 + thirdInterval]);
    }

    let best = candidates[0];
    let bestDist = Infinity;
    const targetCenter = Number.isFinite(prevCenter) ? prevCenter : 57.5;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const center = (c[0] + c[1] + c[2]) / 3;
      const dist = Math.abs(center - targetCenter);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    return best;
  }

  /**
   * 离线自动扒谱锁调引擎：将任意解码后的 AudioBuffer 高速转化为干净、锁调、有律动的 4 声部离散表单简谱
   * @param {AudioBuffer} audioBuffer
   * @param {string} [titleHint]
   * @returns {object} 标准 Score 对象（附带 keyLabel / scalePcs / keyChroma / stats / transcribeMs）
   */
  function transcribeAudioBufferToScore(audioBuffer, titleHint) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!audioBuffer || typeof audioBuffer.getChannelData !== 'function') {
      throw new TypeError('transcribeAudioBufferToScore 需要有效的 AudioBuffer');
    }

    const cleanTitle = stripExtension(titleHint) || titleHint || '本地音频';
    const rawDuration =
      Number(audioBuffer.duration) > 0
        ? Number(audioBuffer.duration)
        : (audioBuffer.length || 0) / (Number(audioBuffer.sampleRate) || 44100);
    const duration = Math.max(0.1, rawDuration);

    // 1. 抗混叠降采样至 ~11025Hz 单声道
    const { mono, sampleRate: effSr, validLen } = downsampleBufferMono(audioBuffer);
    const fftSize = OFFLINE_FFT_SIZE;
    const halfFft = OFFLINE_HALF_FFT;
    const hzPerBin = effSr / fftSize;

    // 默认 hop = 512 (~46.4ms)，超长音频自动拉大 hop 限制总帧数 <= 5200 帧防卡顿
    const MAX_FRAMES = 5200;
    const avail = Math.max(0, validLen - fftSize);
    let hop = 512;
    let numFrames = Math.floor(avail / hop) + 1;
    if (numFrames > MAX_FRAMES) {
      hop = Math.ceil(avail / (MAX_FRAMES - 1));
      numFrames = Math.floor(avail / hop) + 1;
    }
    numFrames = Math.max(1, numFrames);
    const frameSec = hop / effSr;

    // 2. 预计算频段 Bin 边界、Chroma 映射表、以及 MIDI 57..81 谐波查表
    const hzToBinLo = (hz) => clamp(Math.floor(hz / hzPerBin), 1, halfFft - 2);
    const hzToBinHi = (hz) => clamp(Math.ceil(hz / hzPerBin), 2, halfFft - 1);

    const kickB0 = hzToBinLo(45), kickB1 = hzToBinHi(135);
    const snareLoB0 = hzToBinLo(200), snareLoB1 = hzToBinHi(450);
    const snareHiB0 = hzToBinLo(1500), snareHiB1 = hzToBinHi(3500);
    const hihatB0 = hzToBinLo(3600), hihatB1 = hzToBinHi(Math.min(5300, effSr * 0.49));
    const bassB0 = hzToBinLo(55), bassB1 = hzToBinHi(185);
    const melB0 = hzToBinLo(220), melB1 = hzToBinHi(2000);

    const chromaMinB = hzToBinLo(90);
    const chromaMaxB = hzToBinHi(2200);
    const chromaLen = chromaMaxB - chromaMinB + 1;
    const binPc = new Uint8Array(chromaLen);
    const binPcW = new Float32Array(chromaLen);
    for (let idx = 0; idx < chromaLen; idx++) {
      const b = chromaMinB + idx;
      const freq = b * hzPerBin;
      const mf = freqToMidi(freq);
      const nearest = Math.round(mf);
      const dist = Math.abs(mf - nearest);
      binPc[idx] = ((nearest % 12) + 12) % 12;
      // 距离半音中心越近权重越高，同时对中低音乐音区（110..1100Hz）给予更稳重的谐波权重
      const bandBoost = freq >= 110 && freq <= 1150 ? 1.15 : 0.72;
      binPcW[idx] = Math.max(0, 1 - dist * 1.65) * bandBoost;
    }

    // 贝斯低音色度辅助表（55..220Hz，辅助区分关系大小调）
    const bassChromaMinB = hzToBinLo(55);
    const bassChromaMaxB = hzToBinHi(220);
    const bassChromaLen = Math.max(1, bassChromaMaxB - bassChromaMinB + 1);
    const bassBinPc = new Uint8Array(bassChromaLen);
    const bassBinW = new Float32Array(bassChromaLen);
    for (let idx = 0; idx < bassChromaLen; idx++) {
      const b = bassChromaMinB + idx;
      const mf = freqToMidi(b * hzPerBin);
      const nearest = Math.round(mf);
      bassBinPc[idx] = ((nearest % 12) + 12) % 12;
      bassBinW[idx] = Math.max(0, 1 - Math.abs(mf - nearest) * 1.7);
    }

    // 主旋律候选音区 MIDI 57..81（A3 220Hz ~ A5 880Hz，共 25 个半音）
    const LEAD_MIN_MIDI = 57;
    const LEAD_MAX_MIDI = 81;
    const LEAD_SPAN = LEAD_MAX_MIDI - LEAD_MIN_MIDI + 1; // 25
    const candB1 = new Float32Array(LEAD_SPAN);
    const candB2 = new Float32Array(LEAD_SPAN);
    const candB3 = new Float32Array(LEAD_SPAN);
    const candVib1 = new Float32Array(LEAD_SPAN);
    const candVib2 = new Float32Array(LEAD_SPAN);
    const candVib3 = new Float32Array(LEAD_SPAN);
    const candFloorL0 = new Int16Array(LEAD_SPAN);
    const candFloorL1 = new Int16Array(LEAD_SPAN);
    const candFloorR0 = new Int16Array(LEAD_SPAN);
    const candFloorR1 = new Int16Array(LEAD_SPAN);
    const candRegWeight = new Float32Array(LEAD_SPAN);

    for (let k = 0; k < LEAD_SPAN; k++) {
      const m = LEAD_MIN_MIDI + k;
      const f = midiToFreq(m);
      const b1 = f / hzPerBin;
      const b2 = (2 * f) / hzPerBin;
      const b3 = (3 * f) / hzPerBin;
      candB1[k] = b1;
      candB2[k] = b2;
      candB3[k] = b3;
      // 约 ±26 cents 微探针（绝不跨过 ±50 cents 半音界），稳定包容人声颤音
      candVib1[k] = b1 * 0.015;
      candVib2[k] = b2 * 0.015;
      candVib3[k] = b3 * 0.015;

      const c1 = Math.round(b1);
      const pad = Math.max(2, Math.min(4, Math.round(b1 * 0.045)));
      const wing = Math.max(5, Math.min(10, Math.round(b1 * 0.14)));
      candFloorL0[k] = Math.max(2, c1 - pad - wing);
      candFloorL1[k] = Math.max(2, c1 - pad);
      candFloorR0[k] = Math.min(halfFft - 2, c1 + pad);
      candFloorR1[k] = Math.min(halfFft - 2, c1 + pad + wing);

      // 人声/主旋律黄金音区（D4..G5 = MIDI 62..79）给予轻度优先，减少低音和弦根音抢占
      candRegWeight[k] = m >= 62 && m <= 79 ? 1.12 : (m < 62 ? 0.94 : 1.02);
    }

    // 3. 逐帧运行 Radix-2 FFT 并提取全曲特征（完全零热路径对象分配）
    const fftRe = new Float32Array(fftSize);
    const fftIm = new Float32Array(fftSize);
    const mag = new Float32Array(halfFft);
    const magPrefix = new Float32Array(halfFft + 1);

    const kickArr = new Float32Array(numFrames);
    const snareArr = new Float32Array(numFrames);
    const hihatArr = new Float32Array(numFrames);
    const bassArr = new Float32Array(numFrames);
    const melArr = new Float32Array(numFrames);
    const frameChromaFlat = new Float32Array(numFrames * 12);
    const leadScoresFlat = new Float32Array(numFrames * LEAD_SPAN);

    const totalChroma = new Float32Array(12);
    const totalBassChroma = new Float32Array(12);
    const magNorm = 2 / fftSize;

    // 精确插值幅度采样（含微颤音探针）
    function sampleHarmonicMag(bCenter, vib) {
      if (bCenter < 1.5 || bCenter >= halfFft - 2.5) return 0;
      const b0 = bCenter | 0;
      const frac0 = bCenter - b0;
      let best = mag[b0] * (1 - frac0) + mag[b0 + 1] * frac0;
      if (vib >= 0.12) {
        const bL = bCenter - vib;
        const iL = bL | 0;
        const fL = bL - iL;
        const vL = mag[iL] * (1 - fL) + mag[iL + 1] * fL;
        if (vL > best) best = vL;

        const bR = bCenter + vib;
        if (bR < halfFft - 1.5) {
          const iR = bR | 0;
          const fR = bR - iR;
          const vR = mag[iR] * (1 - fR) + mag[iR + 1] * fR;
          if (vR > best) best = vR;
        }
      }
      return best;
    }

    function rangeMean(lo, hi) {
      if (hi <= lo) return 0;
      return (magPrefix[hi] - magPrefix[lo]) / (hi - lo);
    }

    function localFloorAroundBin(bFloat) {
      const c = Math.round(bFloat);
      if (c < 3 || c >= halfFft - 3) return 0.001;
      const l0 = Math.max(2, c - 9);
      const l1 = Math.max(2, c - 3);
      const r0 = Math.min(halfFft - 2, c + 3);
      const r1 = Math.min(halfFft - 2, c + 9);
      const cnt = (l1 - l0) + (r1 - r0);
      if (cnt <= 0) return 0.001;
      return ((magPrefix[l1] - magPrefix[l0]) + (magPrefix[r1] - magPrefix[r0])) / cnt;
    }

    let melEnergySum = 0;
    let bassEnergySum = 0;
    let hihatEnergySum = 0;
    let maxFrameMelE = 0;

    for (let f = 0; f < numFrames; f++) {
      const start = f * hop;
      const limit = Math.min(fftSize, mono.length - start);
      for (let i = 0; i < fftSize; i++) {
        const s = i < limit ? mono[start + i] * OFFLINE_HANN[i] : 0;
        fftRe[OFFLINE_BITREV[i]] = s;
        fftIm[i] = 0;
      }

      radix2FftInPlace(fftRe, fftIm);

      // 计算幅度谱与前缀和
      let pSum = 0;
      magPrefix[0] = 0;
      for (let b = 0; b < halfFft; b++) {
        const re = fftRe[b];
        const im = fftIm[b];
        const mVal = Math.sqrt(re * re + im * im) * magNorm;
        mag[b] = mVal;
        pSum += mVal;
        magPrefix[b + 1] = pSum;
      }

      // 频段能量（RMS/均值近似）
      const kickE = rangeMean(kickB0, kickB1);
      const snareE = rangeMean(snareLoB0, snareLoB1) * 0.45 + rangeMean(snareHiB0, snareHiB1) * 0.55;
      const hihatE = rangeMean(hihatB0, hihatB1);
      const bassE = rangeMean(bassB0, bassB1);
      const melE = rangeMean(melB0, melB1);

      kickArr[f] = kickE;
      snareArr[f] = snareE;
      hihatArr[f] = hihatE;
      bassArr[f] = bassE;
      melArr[f] = melE;
      melEnergySum += melE;
      bassEnergySum += bassE;
      hihatEnergySum += hihatE;
      if (melE > maxFrameMelE) maxFrameMelE = melE;

      // 去宽频谱底（抗白噪/气声/军鼓干扰）提取 12 半音色度 chroma[12]
      const cOff = f * 12;
      let frameChromaSum = 0;
      for (let idx = 0; idx < chromaLen; idx++) {
        const b = chromaMinB + idx;
        const w = binPcW[idx];
        if (w <= 0) continue;
        const v = mag[b];
        // 轻量局部谱底扣除，仅让清晰乐音谐波主导色度
        const l0 = b > 6 ? b - 6 : 2;
        const r1 = b + 7 < halfFft ? b + 7 : halfFft - 1;
        const locAvg = (magPrefix[r1] - magPrefix[l0]) / (r1 - l0);
        const excess = v - locAvg * 1.08;
        if (excess > 0.0008) {
          const contrib = excess * excess * w;
          frameChromaFlat[cOff + binPc[idx]] += contrib;
          frameChromaSum += contrib;
        }
      }

      if (frameChromaSum > 1e-9) {
        const tonalWeight = Math.min(1.5, 0.35 + (melE + bassE) * 6.0);
        for (let pc = 0; pc < 12; pc++) {
          const val = Math.sqrt(frameChromaFlat[cOff + pc]);
          frameChromaFlat[cOff + pc] = val;
          totalChroma[pc] += val * tonalWeight;
        }
      }

      // 低音色度统计（辅助大小调锁定）
      for (let idx = 0; idx < bassChromaLen; idx++) {
        const b = bassChromaMinB + idx;
        const w = bassBinW[idx];
        if (w <= 0) continue;
        const v = mag[b];
        if (v > 0.004) {
          totalBassChroma[bassBinPc[idx]] += v * v * w;
        }
      }

      // 抗人声气声与底鼓干扰的谐波显著谱峰（MIDI 57..81）
      const sOff = f * LEAD_SPAN;
      const absAmpGate = Math.max(0.0022, melE * 0.42);
      // 若本帧几乎全为底鼓超低频且中频能量极弱，跳过主旋律打分
      if (melE > 0.0012 && !(bassE > melE * 5.2 && melE < 0.006)) {
        for (let k = 0; k < LEAD_SPAN; k++) {
          const e1 = sampleHarmonicMag(candB1[k], candVib1[k]);
          if (e1 < absAmpGate) continue;

          const lCnt = (candFloorL1[k] - candFloorL0[k]) + (candFloorR1[k] - candFloorR0[k]);
          const floor1 =
            lCnt > 0
              ? ((magPrefix[candFloorL1[k]] - magPrefix[candFloorL0[k]]) +
                  (magPrefix[candFloorR1[k]] - magPrefix[candFloorR0[k]])) /
                lCnt
              : 0.001;

          // 基频必须显著高于局部谱底（彻底剔除白噪/气声/宽频鼓点，并抑制无基频低八度误判）
          if (e1 <= floor1 * 2.15) continue;

          const e2 = sampleHarmonicMag(candB2[k], candVib2[k]);
          const e3 = sampleHarmonicMag(candB3[k], candVib3[k]);
          const floor2 = candB2[k] < halfFft - 4 ? localFloorAroundBin(candB2[k]) : floor1;
          const floor3 = candB3[k] < halfFft - 4 ? localFloorAroundBin(candB3[k]) : floor2;

          const harmSig = e1 + 0.55 * e2 + 0.28 * e3;
          const harmFloor = floor1 + 0.55 * floor2 + 0.28 * floor3;
          if (harmSig <= harmFloor * 2.15) continue;

          const rawScore = (harmSig - 0.45 * floor1) * candRegWeight[k];
          if (rawScore > 0.0015) {
            leadScoresFlat[sOff + k] = rawScore;
          }
        }
      }
    }

    // 将显著主旋律峰也适度注入全曲色度积分，大幅增强复杂人声混音的锁调准确度
    for (let f = 0; f < numFrames; f++) {
      const sOff = f * LEAD_SPAN;
      let bestK = -1;
      let bestS = 0;
      for (let k = 0; k < LEAD_SPAN; k++) {
        const sc = leadScoresFlat[sOff + k];
        if (sc > bestS) {
          bestS = sc;
          bestK = k;
        }
      }
      if (bestK >= 0) {
        const pc = (LEAD_MIN_MIDI + bestK) % 12;
        totalChroma[pc] += bestS * 0.45;
      }
    }

    // 4. 全曲 Krumhansl-Schmuckler 调性锁死
    let totalChromaMax = 0;
    let totalBassMax = 0;
    for (let pc = 0; pc < 12; pc++) {
      if (totalChroma[pc] > totalChromaMax) totalChromaMax = totalChroma[pc];
      if (totalBassChroma[pc] > totalBassMax) totalBassMax = totalBassChroma[pc];
    }

    const keyChromaNorm = new Float32Array(12);
    let keyRoot = 0;
    let isMinor = false;

    if (totalChromaMax > 1e-6) {
      for (let pc = 0; pc < 12; pc++) {
        keyChromaNorm[pc] = totalChroma[pc] / totalChromaMax;
      }
      let bestKeyScore = -Infinity;
      for (let root = 0; root < 12; root++) {
        const bassBonus =
          totalBassMax > 1e-6
            ? 0.085 * (totalBassChroma[root] / totalBassMax) +
              0.035 * (totalBassChroma[(root + 7) % 12] / totalBassMax)
            : 0;

        const majCorr = pearsonCorr12(keyChromaNorm, KS_MAJOR_PROFILE, root) + bassBonus;
        if (majCorr > bestKeyScore) {
          bestKeyScore = majCorr;
          keyRoot = root;
          isMinor = false;
        }

        const minCorr = pearsonCorr12(keyChromaNorm, KS_MINOR_PROFILE, root) + bassBonus;
        if (minCorr > bestKeyScore) {
          bestKeyScore = minCorr;
          keyRoot = root;
          isMinor = true;
        }
      }
    } else {
      // 全静音或纯噪声兜底 C 大调
      keyChromaNorm[0] = 1.0;
      keyChromaNorm[4] = 0.7;
      keyChromaNorm[7] = 0.8;
    }

    const keyLabel = `${NOTE_NAMES_CN[keyRoot]} ${isMinor ? '小调' : '大调'}`;
    const scaleSteps = isMinor ? MINOR_SCALE_STEPS : MAJOR_SCALE_STEPS;
    const scalePcs = new Array(7);
    const scaleSet = new Uint8Array(12);
    for (let i = 0; i < 7; i++) {
      const pc = (keyRoot + scaleSteps[i]) % 12;
      scalePcs[i] = pc;
      scaleSet[pc] = 1;
    }

    // 6 个顺阶大小三和弦（剔除刺耳减三和弦）
    const diatonicChords = isMinor
      ? [
          { degree: 'i',   root: scalePcs[0], pcs: [scalePcs[0], scalePcs[2], scalePcs[4]], isMinorTriad: true },
          { degree: 'III', root: scalePcs[2], pcs: [scalePcs[2], scalePcs[4], scalePcs[6]], isMinorTriad: false },
          { degree: 'iv',  root: scalePcs[3], pcs: [scalePcs[3], scalePcs[5], scalePcs[0]], isMinorTriad: true },
          { degree: 'v',   root: scalePcs[4], pcs: [scalePcs[4], scalePcs[6], scalePcs[1]], isMinorTriad: true },
          { degree: 'VI',  root: scalePcs[5], pcs: [scalePcs[5], scalePcs[0], scalePcs[2]], isMinorTriad: false },
          { degree: 'VII', root: scalePcs[6], pcs: [scalePcs[6], scalePcs[1], scalePcs[3]], isMinorTriad: false }
        ]
      : [
          { degree: 'I',   root: scalePcs[0], pcs: [scalePcs[0], scalePcs[2], scalePcs[4]], isMinorTriad: false },
          { degree: 'ii',  root: scalePcs[1], pcs: [scalePcs[1], scalePcs[3], scalePcs[5]], isMinorTriad: true },
          { degree: 'iii', root: scalePcs[2], pcs: [scalePcs[2], scalePcs[4], scalePcs[6]], isMinorTriad: true },
          { degree: 'IV',  root: scalePcs[3], pcs: [scalePcs[3], scalePcs[5], scalePcs[0]], isMinorTriad: false },
          { degree: 'V',   root: scalePcs[4], pcs: [scalePcs[4], scalePcs[6], scalePcs[1]], isMinorTriad: false },
          { degree: 'vi',  root: scalePcs[5], pcs: [scalePcs[5], scalePcs[0], scalePcs[2]], isMinorTriad: true }
        ];

    // 5. 计算三路鼓瞬态谱通量 + 精准全曲 BPM 估算（70..170 BPM）
    const kickFlux = new Float32Array(numFrames);
    const snareFlux = new Float32Array(numFrames);
    const hihatFlux = new Float32Array(numFrames);
    let kickFluxSum = 0;
    let snareFluxSum = 0;
    let hihatFluxSum = 0;
    let maxKickFlux = 0;
    let maxSnareFlux = 0;
    let maxHihatFlux = 0;

    for (let f = 1; f < numFrames; f++) {
      const kf = Math.max(0, kickArr[f] - kickArr[f - 1]);
      const sf = Math.max(0, snareArr[f] - snareArr[f - 1]);
      const hf = Math.max(0, hihatArr[f] - hihatArr[f - 1]);
      kickFlux[f] = kf;
      snareFlux[f] = sf;
      hihatFlux[f] = hf;
      kickFluxSum += kf;
      snareFluxSum += sf;
      hihatFluxSum += hf;
      if (kf > maxKickFlux) maxKickFlux = kf;
      if (sf > maxSnareFlux) maxSnareFlux = sf;
      if (hf > maxHihatFlux) maxHihatFlux = hf;
    }

    const avgKickFlux = kickFluxSum / numFrames;
    const avgSnareFlux = snareFluxSum / numFrames;
    const avgHihatFlux = hihatFluxSum / numFrames;
    const avgMelE = melEnergySum / numFrames;
    const avgBassE = bassEnergySum / numFrames;
    const avgHihatE = hihatEnergySum / numFrames;

    // 辅助函数：带局部自适应窗口和亚帧抛物线精确定位的瞬态峰检测
    function detectFluxPeaks(fluxArr, energyArr, avgFlux, avgEnergy, minGapSec, localMult, absFloor) {
      const peaks = [];
      const fluxPrefix = new Float32Array(numFrames + 1);
      for (let f = 0; f < numFrames; f++) {
        fluxPrefix[f + 1] = fluxPrefix[f] + fluxArr[f];
      }
      const winHalf = Math.max(4, Math.round(0.42 / frameSec));
      let lastTime = -10;

      for (let f = 1; f < numFrames - 1; f++) {
        const val = fluxArr[f];
        if (val < absFloor) continue;
        if (val < fluxArr[f - 1] || val < fluxArr[f + 1]) continue;

        const w0 = Math.max(0, f - winHalf);
        const w1 = Math.min(numFrames, f + winHalf + 1);
        const localAvg = (fluxPrefix[w1] - fluxPrefix[w0]) / Math.max(1, w1 - w0);
        const thresh = localAvg * localMult + avgFlux * 0.45 + absFloor;

        if (val >= thresh && energyArr[f] >= avgEnergy * 0.52) {
          // 三点抛物线插值获得亚帧级精准时间戳
          const yL = fluxArr[f - 1];
          const yC = val;
          const yR = fluxArr[f + 1];
          const denom = yL - 2 * yC + yR;
          const shift = Math.abs(denom) > 1e-9 ? clamp(0.5 * (yL - yR) / denom, -0.5, 0.5) : 0;
          const exactTime = Math.max(0, (f + shift) * frameSec);

          if (exactTime - lastTime >= minGapSec) {
            peaks.push({ frame: f, time: exactTime, strength: val });
            lastTime = exactTime;
          }
        }
      }
      return peaks;
    }

    const kickPeaks = detectFluxPeaks(kickFlux, kickArr, avgKickFlux, avgBassE, 0.20, 1.55, 0.0024);
    const snarePeaks = detectFluxPeaks(snareFlux, snareArr, avgSnareFlux, avgMelE * 0.45, 0.22, 1.48, 0.0014);
    const hihatPeaks = detectFluxPeaks(hihatFlux, hihatArr, avgHihatFlux, avgHihatE * 0.72, 0.13, 1.52, 0.0005);

    // BPM 估算：优先使用底鼓峰间间隔中位数，折叠到 [70..170] BPM（[0.3529..0.8571] 秒）
    let bpm = 120;
    const estimateBpmFromPeaks = (peaks) => {
      if (!peaks || peaks.length < 4) return null;
      const intervals = [];
      for (let i = 1; i < peaks.length; i++) {
        let dt = peaks[i].time - peaks[i - 1].time;
        if (dt < 0.14 || dt > 2.4) continue;
        while (dt < 60 / 170) dt *= 2;
        while (dt > 60 / 70) dt *= 0.5;
        if (dt >= 60 / 170 && dt <= 60 / 70) {
          intervals.push(dt);
        }
      }
      if (intervals.length < 3) return null;
      intervals.sort((a, b) => a - b);
      const medianDt = intervals[intervals.length >> 1];
      return Math.round(clamp(60 / medianDt, 70, 170));
    };

    const kickBpm = estimateBpmFromPeaks(kickPeaks);
    if (kickBpm !== null) {
      bpm = kickBpm;
    } else {
      // 无明显底鼓的抒情曲兜底：使用中低频综合瞬态
      const combinedFlux = new Float32Array(numFrames);
      let combSum = 0;
      for (let f = 1; f < numFrames; f++) {
        const cf = Math.max(0, (bassArr[f] + melArr[f]) - (bassArr[f - 1] + melArr[f - 1]));
        combinedFlux[f] = cf;
        combSum += cf;
      }
      const combPeaks = detectFluxPeaks(
        combinedFlux,
        melArr,
        combSum / numFrames,
        avgMelE * 0.4,
        0.22,
        1.5,
        0.002
      );
      const fallbackBpm = estimateBpmFromPeaks(combPeaks);
      if (fallbackBpm !== null) bpm = fallbackBpm;
    }

    const beatSec = 60 / bpm;

    // 6. 防抖聚类生成悦耳离散 4 声部简谱
    const notes = [];
    const stats = { lead: 0, chord: 0, bass: 0, drums: 0 };

    // 辅助函数：将候选 MIDI 强制吸附到合法 7 音音阶 scaleSet 中（限制在 [57..81]）
    function snapMidiToScale(rawMidi, frameOffset) {
      const mClamped = clamp(Math.round(rawMidi), LEAD_MIN_MIDI, LEAD_MAX_MIDI);
      if (scaleSet[mClamped % 12]) return mClamped;

      const lo = mClamped - 1;
      const hi = mClamped + 1;
      const loOk = lo >= LEAD_MIN_MIDI && scaleSet[lo % 12] === 1;
      const hiOk = hi <= LEAD_MAX_MIDI && scaleSet[hi % 12] === 1;
      if (loOk && hiOk) {
        const sLo = leadScoresFlat[frameOffset + (lo - LEAD_MIN_MIDI)];
        const sHi = leadScoresFlat[frameOffset + (hi - LEAD_MIN_MIDI)];
        return sHi > sLo ? hi : lo;
      }
      if (loOk) return lo;
      if (hiOk) return hi;

      // 极端保底搜索最近合法音级
      for (let d = 2; d <= 6; d++) {
        if (mClamped - d >= LEAD_MIN_MIDI && scaleSet[(mClamped - d) % 12]) return mClamped - d;
        if (mClamped + d <= LEAD_MAX_MIDI && scaleSet[(mClamped + d) % 12]) return mClamped + d;
      }
      return LEAD_MIN_MIDI + ((keyRoot - (LEAD_MIN_MIDI % 12) + 12) % 12);
    }

    // ------------------------------------------------------------------------
    // 6A. 主旋律 lead：合法音阶吸附 -> 3帧中值滤波 -> >=2帧稳定段 -> 防抽搐冷却 + 八度平滑
    // ------------------------------------------------------------------------
    const snappedPitch = new Uint8Array(numFrames);
    const frameLeadScore = new Float32Array(numFrames);
    const leadMinFrameScore = Math.max(0.0022, maxFrameMelE * 0.045);

    for (let f = 0; f < numFrames; f++) {
      const sOff = f * LEAD_SPAN;
      let bestK = -1;
      let bestScore = leadMinFrameScore;
      let bestInScaleK = -1;
      let bestInScaleScore = leadMinFrameScore;

      for (let k = 0; k < LEAD_SPAN; k++) {
        const sc = leadScoresFlat[sOff + k];
        if (sc > bestScore) {
          bestScore = sc;
          bestK = k;
        }
        if (scaleSet[(LEAD_MIN_MIDI + k) % 12] && sc > bestInScaleScore) {
          bestInScaleScore = sc;
          bestInScaleK = k;
        }
      }

      if (bestK >= 0) {
        // 如果调内候选达到本帧最高峰的 76% 以上，直接采用真实调内峰，避免颤音错吸
        if (bestInScaleK >= 0 && bestInScaleScore >= bestScore * 0.76) {
          snappedPitch[f] = LEAD_MIN_MIDI + bestInScaleK;
          frameLeadScore[f] = bestInScaleScore;
        } else {
          snappedPitch[f] = snapMidiToScale(LEAD_MIN_MIDI + bestK, sOff);
          frameLeadScore[f] = bestScore;
        }
      }
    }

    // 3 帧中值滤波去毛刺（所有非零结果必然仍在 scaleSet 内）
    const medPitch = new Uint8Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      const a = f > 0 ? snappedPitch[f - 1] : 0;
      const b = snappedPitch[f];
      const c = f + 1 < numFrames ? snappedPitch[f + 1] : 0;

      const nonZeroCnt = (a > 0 ? 1 : 0) + (b > 0 ? 1 : 0) + (c > 0 ? 1 : 0);
      if (nonZeroCnt <= 1) {
        medPitch[f] = 0; // 孤立单帧毛刺直接清除
      } else if (nonZeroCnt === 3) {
        // 三者取中值
        if ((a <= b && b <= c) || (c <= b && b <= a)) medPitch[f] = b;
        else if ((b <= a && a <= c) || (c <= a && a <= b)) medPitch[f] = a;
        else medPitch[f] = c;
      } else {
        // 恰有 2 帧非零：若相同取该值，否则在当前帧非零时保留当前帧（边缘平滑）
        if (a === b && a > 0) medPitch[f] = a;
        else if (b === c && b > 0) medPitch[f] = b;
        else if (a === c && a > 0) medPitch[f] = a;
        else medPitch[f] = b;
      }
    }

    // 聚类连续稳定 >= 2 帧的音段
    const leadSegments = [];
    {
      let f = 0;
      while (f < numFrames) {
        const p = medPitch[f];
        if (p === 0) {
          f++;
          continue;
        }
        let end = f;
        let peakScore = frameLeadScore[f];
        let peakMel = melArr[f];
        while (end + 1 < numFrames && medPitch[end + 1] === p) {
          end++;
          if (frameLeadScore[end] > peakScore) peakScore = frameLeadScore[end];
          if (melArr[end] > peakMel) peakMel = melArr[end];
        }
        if (end - f + 1 >= 2) {
          leadSegments.push({
            midi: p,
            startFrame: f,
            endFrame: end,
            peakScore,
            peakMel
          });
        }
        f = end + 1;
      }
    }

    // 节奏防抽搐冷却 + 八度平滑 + 音域 [57..81] + 利落时值 [0.18s..0.68s]
    const leadMinGap = Math.max(0.16, beatSec * 0.45);
    const leadNormRef = Math.max(0.015, avgMelE * 2.2);
    const leadNotes = [];
    let lastLeadTime = -10;
    let lastLeadMidi = null;

    for (let i = 0; i < leadSegments.length; i++) {
      const seg = leadSegments[i];
      const segStart = seg.startFrame * frameSec;
      const segDur = (seg.endFrame - seg.startFrame + 1) * frameSec;

      if (segStart - lastLeadTime < leadMinGap) {
        continue;
      }

      let midi = seg.midi;
      // 八度平滑：若距上一颗音符 > 11 半音，自动折回同音名最近合法八度并控制在 [57..81]
      if (lastLeadMidi !== null && Math.abs(midi - lastLeadMidi) > 11) {
        const pc = midi % 12;
        let bestOctMidi = midi;
        let bestDist = Math.abs(midi - lastLeadMidi);
        for (let cand = LEAD_MIN_MIDI; cand <= LEAD_MAX_MIDI; cand++) {
          if (cand % 12 !== pc) continue;
          const d = Math.abs(cand - lastLeadMidi);
          if (d < bestDist) {
            bestDist = d;
            bestOctMidi = cand;
          }
        }
        midi = bestOctMidi;
      }

      while (midi < LEAD_MIN_MIDI) midi += 12;
      while (midi > LEAD_MAX_MIDI) midi -= 12;
      if (!scaleSet[midi % 12]) {
        midi = snapMidiToScale(midi, seg.startFrame * LEAD_SPAN);
      }

      const noteDur = clamp(segDur * 0.92, 0.18, 0.68);
      const vel = clamp(0.46 + (seg.peakMel / leadNormRef) * 0.42, 0.44, 0.90);

      leadNotes.push({
        time: Number(segStart.toFixed(4)),
        duration: Number(Math.min(noteDur, Math.max(0.18, duration - segStart)).toFixed(4)),
        midi,
        velocity: Number(vel.toFixed(3)),
        stem: 'lead'
      });

      lastLeadTime = segStart;
      lastLeadMidi = midi;
    }

    // 轻微修剪相邻主旋律叠音，保持颗粒清澈
    for (let i = 0; i < leadNotes.length - 1; i++) {
      const gap = leadNotes[i + 1].time - leadNotes[i].time;
      if (leadNotes[i].duration > gap + 0.03) {
        leadNotes[i].duration = Number(clamp(gap + 0.02, 0.18, 0.68).toFixed(4));
      }
    }
    for (let i = 0; i < leadNotes.length; i++) {
      notes.push(leadNotes[i]);
    }
    stats.lead = leadNotes.length;

    // ------------------------------------------------------------------------
    // 6B. 温暖顺阶和弦 chord：按 ~2 拍窗口汇总局部 chroma 匹配 6 个顺阶三和弦
    // ------------------------------------------------------------------------
    const chordWinSec = clamp(beatSec * 2, 0.85, 1.45);
    const numChordWins = Math.max(1, Math.ceil(duration / chordWinSec));
    const windowChords = new Array(numChordWins);
    const windowActive = new Uint8Array(numChordWins);
    const harmSilenceGate = Math.max(0.00045, (avgMelE + avgBassE) * 0.22);
    const chordNormRef = Math.max(0.02, (avgMelE + avgBassE) * 1.8);
    let prevChordIdx = 0;
    let prevChordCenter = 57.5;

    for (let w = 0; w < numChordWins; w++) {
      const wStartSec = w * chordWinSec;
      const wEndSec = Math.min(duration, wStartSec + chordWinSec);
      if (wEndSec - wStartSec < 0.22) {
        windowChords[w] = diatonicChords[prevChordIdx];
        continue;
      }

      const f0 = clamp(Math.floor(wStartSec / frameSec), 0, numFrames - 1);
      const f1 = clamp(Math.ceil(wEndSec / frameSec), f0 + 1, numFrames);
      const winChroma = new Float32Array(12);
      let harmSum = 0;

      for (let f = f0; f < f1; f++) {
        harmSum += melArr[f] + bassArr[f];
        const cOff = f * 12;
        for (let pc = 0; pc < 12; pc++) {
          winChroma[pc] += frameChromaFlat[cOff + pc];
        }
      }

      const winAvgHarm = harmSum / Math.max(1, f1 - f0);
      let bestIdx = prevChordIdx;
      let bestScore = -1;
      for (let ci = 0; ci < diatonicChords.length; ci++) {
        const ch = diatonicChords[ci];
        const sc =
          winChroma[ch.pcs[0]] * 1.28 +
          winChroma[ch.pcs[1]] * 1.0 +
          winChroma[ch.pcs[2]] * 1.05 +
          (ci === prevChordIdx ? 0.03 : 0);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = ci;
        }
      }

      const chosen = diatonicChords[bestIdx];
      windowChords[w] = chosen;

      // 能量不足的静音段落跳过和弦铺垫
      if (winAvgHarm < harmSilenceGate || bestScore <= 1e-5) {
        continue;
      }

      windowActive[w] = 1;
      prevChordIdx = bestIdx;
      const voiced = voiceDiatonicTriad(chosen, prevChordCenter);
      prevChordCenter = (voiced[0] + voiced[1] + voiced[2]) / 3;

      const cDur = Number(clamp((wEndSec - wStartSec) * 0.92, 0.45, chordWinSec).toFixed(4));
      const baseVel = clamp(0.32 + (winAvgHarm / chordNormRef) * 0.26, 0.30, 0.58);

      for (let vi = 0; vi < voiced.length; vi++) {
        const noteTime = wStartSec + vi * 0.014;
        if (noteTime >= duration - 0.05) continue;
        notes.push({
          time: Number(noteTime.toFixed(4)),
          duration: cDur,
          midi: voiced[vi],
          velocity: Number((baseVel * (1 - vi * 0.08)).toFixed(3)),
          stem: 'chord'
        });
        stats.chord++;
      }
    }

    // ------------------------------------------------------------------------
    // 6C. 稳健根音贝斯 bass：当前窗口顺阶和弦根音（MIDI 36..49），在低频峰值或底鼓重拍处触发
    // ------------------------------------------------------------------------
    const bassMinGap = Math.max(0.24, beatSec * 0.48);
    const bassNormRef = Math.max(0.015, avgBassE * 2.1);
    const bassDurDefault = Number(clamp(beatSec * 0.72, 0.22, 0.65).toFixed(4));
    const bassCandidates = [];

    // 收集底鼓重拍作为优先贝斯触发点
    for (let i = 0; i < kickPeaks.length; i++) {
      const kp = kickPeaks[i];
      bassCandidates.push({ time: kp.time, energy: Math.max(bassArr[kp.frame], kickArr[kp.frame]) });
    }

    // 收集 bassE 自身局部峰值
    const bassPeakGate = Math.max(0.004, avgBassE * 0.92);
    for (let f = 1; f < numFrames - 1; f++) {
      const be = bassArr[f];
      if (be >= bassPeakGate && be >= bassArr[f - 1] && be >= bassArr[f + 1]) {
        bassCandidates.push({ time: f * frameSec, energy: be });
      }
    }

    // 若某活跃和弦窗口无低频瞬态（如无鼓钢琴/弦乐），在窗口起始补一颗稳健根音
    for (let w = 0; w < numChordWins; w++) {
      if (windowActive[w]) {
        const t = w * chordWinSec;
        const f = clamp(Math.floor(t / frameSec), 0, numFrames - 1);
        bassCandidates.push({ time: t, energy: Math.max(bassArr[f], avgBassE * 0.85) });
      }
    }

    bassCandidates.sort((a, b) => a.time - b.time);
    let lastBassTime = -10;
    for (let i = 0; i < bassCandidates.length; i++) {
      const cand = bassCandidates[i];
      if (cand.time >= duration - 0.08) continue;
      if (cand.time - lastBassTime < bassMinGap) continue;

      const wIdx = clamp(Math.floor(cand.time / chordWinSec), 0, numChordWins - 1);
      if (!windowActive[wIdx] && cand.energy < bassPeakGate * 1.35) continue;

      const chord = windowChords[wIdx] || diatonicChords[0];
      const bassMidi = 36 + chord.root; // 严格落在 [36..47] ⊂ [36..49] 且 100% 属 scaleSet
      const bVel = clamp(0.48 + (cand.energy / bassNormRef) * 0.36, 0.44, 0.86);

      notes.push({
        time: Number(cand.time.toFixed(4)),
        duration: Number(Math.min(bassDurDefault, Math.max(0.16, duration - cand.time)).toFixed(4)),
        midi: bassMidi,
        velocity: Number(bVel.toFixed(3)),
        stem: 'bass'
      });
      stats.bass++;
      lastBassTime = cand.time;
    }

    // ------------------------------------------------------------------------
    // 6D. 利落鼓组 drums：自适应瞬态检测 + 严格防连击（36 / 38 / 42）
    // ------------------------------------------------------------------------
    const kickRef = Math.max(0.008, maxKickFlux * 0.65);
    for (let i = 0; i < kickPeaks.length; i++) {
      const p = kickPeaks[i];
      if (p.time >= duration - 0.04) continue;
      const v = clamp(0.56 + (p.strength / kickRef) * 0.38, 0.52, 0.94);
      notes.push({
        time: Number(p.time.toFixed(4)),
        duration: 0.16,
        midi: 36,
        velocity: Number(v.toFixed(3)),
        stem: 'drums'
      });
      stats.drums++;
    }

    const snareRef = Math.max(0.006, maxSnareFlux * 0.65);
    for (let i = 0; i < snarePeaks.length; i++) {
      const p = snarePeaks[i];
      if (p.time >= duration - 0.04) continue;
      // 过滤纯超低频底鼓漏网误判
      if (kickArr[p.frame] > snareArr[p.frame] * 4.2 && snareArr[p.frame] < avgMelE * 0.6) continue;
      const v = clamp(0.44 + (p.strength / snareRef) * 0.38, 0.40, 0.84);
      notes.push({
        time: Number(p.time.toFixed(4)),
        duration: 0.14,
        midi: 38,
        velocity: Number(v.toFixed(3)),
        stem: 'drums'
      });
      stats.drums++;
    }

    const hihatRef = Math.max(0.004, maxHihatFlux * 0.65);
    for (let i = 0; i < hihatPeaks.length; i++) {
      const p = hihatPeaks[i];
      if (p.time >= duration - 0.04) continue;
      const v = clamp(0.26 + (p.strength / hihatRef) * 0.34, 0.24, 0.60);
      notes.push({
        time: Number(p.time.toFixed(4)),
        duration: 0.06,
        midi: 42,
        velocity: Number(v.toFixed(3)),
        stem: 'drums'
      });
      stats.drums++;
    }

    notes.sort((a, b) => a.time - b.time || a.midi - b.midi);

    const sections =
      notes.length >= 12
        ? buildSectionsFromNotes(notes, duration, bpm)
        : buildAudioSections(duration);

    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const transcribeMs = Number(Math.max(0, t1 - t0).toFixed(2));

    let leadDurSum = 0;
    let leadDurCnt = 0;
    for (let i = 0; i < notes.length; i++) {
      if (notes[i].stem === 'lead') {
        leadDurSum += notes[i].duration;
        leadDurCnt++;
      }
    }
    let ensHiEnergySum = 0;
    let ensMelEnergySum = 0;
    for (let f = 0; f < numFrames; f++) {
      ensHiEnergySum += hihatArr[f];
      ensMelEnergySum += melArr[f];
    }
    const highRatio = ensHiEnergySum / Math.max(1e-6, ensHiEnergySum + ensMelEnergySum);
    const ensemble = inferAudioEnsemble({
      bpm,
      duration,
      isMinor,
      leadCount: stats.lead,
      chordCount: stats.chord,
      bassCount: stats.bass,
      drumCount: stats.drums,
      avgLeadDur: leadDurCnt > 0 ? leadDurSum / leadDurCnt : 0.35,
      highRatio
    });

    return {
      id: `transcribed-${Date.now().toString(36)}-${notes.length}`,
      title: cleanTitle,
      subtitle: `自动锁调 ${keyLabel} · ${bpm} BPM · ${ensemble.label}`,
      bpm,
      duration: Number(duration.toFixed(3)),
      keyRoot,
      isMinor,
      keyLabel,
      scalePcs,
      keyChroma: keyChromaNorm,
      diatonicChords,
      stats,
      ensemble,
      transcribeMs,
      sections,
      notes
    };
  }

  // ============================================================================
  // 5. SymphonyAudioEngine 主类
  // ============================================================================

  class SymphonyAudioEngine {
    constructor(options = {}) {
      this._options = options || {};

      // Web Audio 上下文与节点
      this.ctx = null;
      this._graphReady = false;
      this._noiseBuffer = null;

      // 核心分析节点
      this._sourceAnalysisNode = null;
      this._sourceAnalyser = null;
      this._fullAnalyser = null;
      this._bassAnalyser = null;
      this._midAnalyser = null;
      this._highAnalyser = null;

      // 四路音频分频与声部增益
      this._audioFilters = {};
      this._audioStemGains = {};
      this._audioStemAnalysers = {};
      this._synthStemGains = {};

      // 主混音与效果链
      this._audioDryGain = null;
      this._synthWetGain = null;
      this._improvBus = null;
      this._mixBus = null;
      this._delaySend = null;
      this._reverbSend = null;
      this._reverbNode = null;
      this._masterDjFilter = null;
      this._focusBandFilter = null;
      this._masterPanner = null;
      this._masterCompressor = null;
      this._masterGain = null;

      // 播放状态
      this.mode = 'idle'; // 'idle' | 'audio' | 'midi'
      this.playing = false;
      this.title = '等待载入乐曲';
      this.subtitle = '支持本地音频 MP3/WAV/OGG/FLAC 与 MIDI 乐谱';
      this.keyLabel = '';
      this.duration = 0;
      this.bpm = 120;
      this.loop = true;
      this._endedListeners = new Set();
      this.soundfontBank = 'musyng';
      this.masterVolume = 0.85;
      this.muted = false;
      this.mixRatio = 0.0; // audio: 0原曲..1纯表单重演 | midi: 0温暖管弦..1机械8-bit
      this.djActive = false;
      this.focusBand = null;

      this.stemMuted = {
        lead: false,
        chord: false,
        bass: false,
        drums: false
      };

      // 四声部独立音量倍率（0.0 ~ 1.5，默认 1.0 = 100%）
      this.stemVolumes = {
        lead: 1.0,
        chord: 1.0,
        bass: 1.0,
        drums: 1.0
      };

      // 音源与调度状态
      this._audioBuffer = null;
      this._currentSource = null;
      this._currentSourceGate = null;
      this._playSessionId = 0;
      this._startCtxTime = 0;
      this._pauseOffset = 0;

      this._score = null;
      this._nextNoteIndex = 0;
      this._midiTimerId = null;
      this._activeVoiceCount = 0;
      this._maxVoices = 64;
      this._activeLeadNodes = new Set();
      this._activeMidiVoices = new Set();
      this._activeStemVoices = {
        lead: new Set(),
        chord: new Set(),
        bass: new Set(),
        drums: new Set()
      };

      // 真实多点采样乐器库（18 套真实乐器按需惰性解码）+ 曲目动态乐团编配
      this.stemTimbre = {
        lead: 'guitar_steel',
        chord: 'piano',
        bass: 'bass_finger',
        drums: 'drums_acoustic'
      };
      this.stemActive = {
        lead: true,
        chord: true,
        bass: true,
        drums: true
      };
      this.ensemble = null;
      this._ensembleListeners = new Set();

      this._instrumentBuffers = new Map(); // instId -> { kind, buffers: Map, midis: number[], source }
      this._instrumentPromises = new Map();
      this._instrumentFailed = new Set();
      this._instrumentStateListeners = new Set();
      this._activeOpenHatCancel = null;
      this.transposeSemitones = 0;

      // 向后兼容旧钢琴状态字段
      this._pianoBuffers = new Map();
      this._pianoSampleMidis = [];
      this.pianoState = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback'
      this.pianoSource = '待机';
      this.pianoLoadedCount = 0;
      this.pianoTotalCount = PIANO_SAMPLE_GRID.length;
      this._pianoLoadPromise = null;
      this._pianoStateListeners = new Set();
      this._soloSoftLastMs = 0;

      // 自定义单选框波表状态
      this._defaultLeadWave = null;
      this._chipLeadWave = null;
      this._customPeriodicWave = null;
      this._customWaveCoeffs = null;
      this.isCustomWave = false;

      // 60fps 复用分析缓存（零热路径 GC）
      this._fftSize = 2048;
      this._freqBytesOut = new Uint8Array(this._fftSize / 2);
      this._freqBytesSrc = new Uint8Array(this._fftSize / 2);
      this._timeFloatOut = new Float32Array(this._fftSize);
      this._timeFloatSrc = new Float32Array(this._fftSize);
      this._timeBytesTmp = new Uint8Array(this._fftSize);
      this._pitchScratch = new Float32Array(512);
      this._stemTimeBuf = new Float32Array(256);

      // 帧输出缓冲
      this._chroma12 = new Float32Array(12);
      this._keyChromaAccum = new Float32Array(12);
      this._keyChromaBase = new Float32Array(12);
      this._spectrum24 = new Float32Array(24);
      this._waveform24 = new Float32Array(24);
      this._binRanges24 = null;

      // 动态追踪与平滑状态
      this._lastFrameMs = 0;
      this._bassSmooth = 0;
      this._midSmooth = 0;
      this._highSmooth = 0;
      this._energySmooth = 0;

      this._kickOnset = 0;
      this._snareOnset = 0;
      this._hihatOnset = 0;
      this._prevKickE = 0;
      this._prevSnareE = 0;
      this._prevHatE = 0;
      this._avgKickFlux = 0.05;
      this._avgSnareFlux = 0.04;
      this._avgHatFlux = 0.03;
      this._kickTimes = [];
      this._lastBeatPulse = 0;

      this._pitchHz = 0;
      this._pitchMidi = 60;
      this._pitchNorm = 0.5;
      this._pitchConfidence = 0;

      // 合成声部瞬态包络能量（MIDI/重演/即兴即时可视反馈）
      this._synthEnvEnergy = { lead: 0, chord: 0, bass: 0, drums: 0 };
      this._midiChromaBoost = new Float32Array(12);
      this._activeMidiLeadMidi = 64;
      this._activeMidiLeadAt = -10;
      this._stemEnergyOut = { lead: 0, chord: 0, bass: 0, drums: 0 };

      // 固定复用的输出帧对象
      this._frameOut = {
        playing: false,
        mode: 'idle',
        title: this.title,
        subtitle: this.subtitle,
        currentTime: 0,
        duration: 0,
        progress: 0,
        bpm: 120,
        beatPulse: 0,
        bass: 0,
        mid: 0,
        high: 0,
        energy: 0,
        kickOnset: 0,
        snareOnset: 0,
        hihatOnset: 0,
        pitchNorm: 0.5,
        pitchHz: 0,
        pitchMidi: 60,
        pitchConfidence: 0,
        chroma12: this._chroma12,
        spectrum24: this._spectrum24,
        waveform24: this._waveform24,
        stemEnergy: this._stemEnergyOut,
        stemMuted: { lead: false, chord: false, bass: false, drums: false },
        stemVolumes: { lead: 1.0, chord: 1.0, bass: 1.0, drums: 1.0 },
        mixRatio: 0,
        sectionLabel: '待命 · 准备就绪',
        sectionMood: 'calm',
        isCustomWave: false,
        djActive: false,
        pianoState: 'idle',
        pianoSource: '待机',
        pianoLoadedCount: 0,
        pianoTotalCount: PIANO_SAMPLE_GRID.length,
        stemTimbre: { lead: 'piano', chord: 'piano', bass: 'synth', drums: 'synth' }
      };
    }

    // ------------------------------------------------------------------------
    // 初始化与 Web Audio 拓扑构建
    // ------------------------------------------------------------------------

    ensureContext() {
      const AudioCtx =
        typeof window !== 'undefined'
          ? (window.AudioContext || window.webkitAudioContext)
          : (typeof globalThis !== 'undefined' ? (globalThis.AudioContext || globalThis.webkitAudioContext) : null);

      if (!AudioCtx) {
        return null;
      }

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this._buildAudioGraph();
      }

      if (this.ctx.state === 'suspended') {
        try {
          const p = this.ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {
          // 忽略浏览器自动播放策略提示，等待下次交互再激活
        }
      }

      this.preloadActiveEnsemble();

      return this.ctx;
    }

    _buildAudioGraph() {
      if (this._graphReady || !this.ctx) return;
      const ctx = this.ctx;

      // 1. 预生成白噪声缓冲（军鼓/拍手/踩镲零分配）
      const noiseLen = Math.floor(ctx.sampleRate * 1.5);
      this._noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const chData = this._noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        chData[i] = Math.random() * 2 - 1;
      }

      // 2. 预构建默认温暖绒锤主音波表（1/k^1.4 快速收敛，零锯齿刺耳感）& 8-bit 表单机械波表
      {
        const warmR = new Float32Array(11);
        const warmI = new Float32Array(11);
        for (let k = 1; k <= 10; k++) {
          const taper = k > 6 ? (11 - k) / 5 : 1.0;
          warmI[k] = (1 / Math.pow(k, 1.4)) * taper;
        }
        this._defaultLeadWave = ctx.createPeriodicWave(warmR, warmI);

        const chipR = new Float32Array(13);
        const chipI = new Float32Array(13);
        // 25% 占空比脉冲波质感（柔化高频）
        for (let k = 1; k <= 12; k++) {
          chipI[k] = (Math.sin(k * Math.PI * 0.25) / k) * (1 / Math.pow(k, 0.25));
        }
        this._chipLeadWave = ctx.createPeriodicWave(chipR, chipI);

        if (this._customWaveCoeffs) {
          this._customPeriodicWave = ctx.createPeriodicWave(
            this._customWaveCoeffs.real,
            this._customWaveCoeffs.imag
          );
        }
      }

      // 3. 音源前置分析支路（不受 mixRatio 静音影响，供纯表单重演实时追踪原曲）
      this._sourceAnalysisNode = ctx.createGain();
      this._sourceAnalysisNode.gain.value = 1.0;
      this._sourceAnalyser = ctx.createAnalyser();
      this._sourceAnalyser.fftSize = this._fftSize;
      this._sourceAnalyser.smoothingTimeConstant = 0.72;
      this._sourceAnalysisNode.connect(this._sourceAnalyser);

      // 4. 主混音总线 + 干湿比总线 + 即兴直通总线
      this._audioDryGain = ctx.createGain();
      this._synthWetGain = ctx.createGain();
      this._improvBus = ctx.createGain();
      this._improvBus.gain.value = 0.92;
      this._mixBus = ctx.createGain();
      this._mixBus.gain.value = 1.0;

      this._audioDryGain.connect(this._mixBus);
      this._synthWetGain.connect(this._mixBus);
      this._improvBus.connect(this._mixBus);

      // 5. 四路相位对齐硬件分频总线（audio 模式真声部静音 + 分声部实时能量）
      for (const stem of STEM_KEYS) {
        const cfg = CROSSOVER_CONFIG[stem];
        const filter = ctx.createBiquadFilter();
        filter.type = cfg.type;
        filter.frequency.value = cfg.freq;
        filter.Q.value = cfg.q;

        const vol = clamp(Number.isFinite(this.stemVolumes[stem]) ? this.stemVolumes[stem] : 1.0, 0, 1.5);
        const gain = ctx.createGain();
        gain.gain.value = this.stemMuted[stem] ? 0 : cfg.polarity * vol;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;

        filter.connect(gain);
        gain.connect(analyser);
        gain.connect(this._audioDryGain);

        this._audioFilters[stem] = filter;
        this._audioStemGains[stem] = gain;
        this._audioStemAnalysers[stem] = analyser;

        // 合成器独立 4 声部总线
        const sGain = ctx.createGain();
        sGain.gain.value = this.stemMuted[stem] ? 0 : vol;
        sGain.connect(this._synthWetGain);
        this._synthStemGains[stem] = sGain;
      }

      // 6. 柔和立体声音乐厅延迟混响（挂载在合成器与即兴支路）
      this._delaySend = ctx.createGain();
      this._delaySend.gain.value = 0.16;
      const delayL = ctx.createDelay(1.0);
      const delayR = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.24;
      delayR.delayTime.value = 0.36;
      const delayLp = ctx.createBiquadFilter();
      delayLp.type = 'lowpass';
      delayLp.frequency.value = 2500;
      const fbGain = ctx.createGain();
      fbGain.gain.value = 0.25;
      const merger = ctx.createChannelMerger(2);

      this._delaySend.connect(delayLp);
      delayLp.connect(delayL);
      delayLp.connect(delayR);
      delayL.connect(fbGain);
      fbGain.connect(delayR);
      delayL.connect(merger, 0, 0);
      delayR.connect(merger, 0, 1);
      merger.connect(this._mixBus);

      // 6b. 真实木质音乐厅立体声卷积混响（为 18 套真实录音室采样乐器提供自然空气空间感）
      this._reverbSend = ctx.createGain();
      this._reverbSend.gain.value = 0.27;
      const revDamp = ctx.createBiquadFilter();
      revDamp.type = 'lowpass';
      revDamp.frequency.value = 5400;
      revDamp.Q.value = 0.707;
      if (typeof ctx.createConvolver === 'function') {
        this._reverbNode = ctx.createConvolver();
        this._reverbNode.normalize = true;
        this._reverbNode.buffer = createConcertHallIR(ctx, 1.75, 2.75);
        this._reverbSend.connect(revDamp);
        revDamp.connect(this._reverbNode);
        this._reverbNode.connect(this._mixBus);
      } else {
        this._reverbSend.connect(this._delaySend);
      }

      // 7. 主控效果链：DJ 扫频滤波 -> 单频段 +7dB 聚焦 -> 声像 -> 压缩 -> 主音量
      this._masterDjFilter = ctx.createBiquadFilter();
      this._masterDjFilter.type = 'lowpass';
      this._masterDjFilter.frequency.value = 20000;
      this._masterDjFilter.Q.value = 0.707;

      this._focusBandFilter = ctx.createBiquadFilter();
      this._focusBandFilter.type = 'peaking';
      this._focusBandFilter.frequency.value = 1000;
      this._focusBandFilter.Q.value = 3.2;
      this._focusBandFilter.gain.value = 0;

      if (typeof ctx.createStereoPanner === 'function') {
        this._masterPanner = ctx.createStereoPanner();
        this._masterPanner.pan.value = 0;
      } else {
        this._masterPanner = ctx.createGain();
      }

      this._masterCompressor = ctx.createDynamicsCompressor();
      this._masterCompressor.threshold.value = -10;
      this._masterCompressor.knee.value = 14;
      this._masterCompressor.ratio.value = 4.0;
      this._masterCompressor.attack.value = 0.004;
      this._masterCompressor.release.value = 0.14;

      this._masterGain = ctx.createGain();
      this._masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this._mixBus.connect(this._masterDjFilter);
      this._masterDjFilter.connect(this._focusBandFilter);
      this._focusBandFilter.connect(this._masterPanner);
      this._masterPanner.connect(this._masterCompressor);
      this._masterCompressor.connect(this._masterGain);
      this._masterGain.connect(ctx.destination);

      // 8. 最终输出三频段 + 全频段分析器（接在压缩器后、静音前，保证静音时控件依然鲜活律动）
      this._fullAnalyser = ctx.createAnalyser();
      this._fullAnalyser.fftSize = this._fftSize;
      this._fullAnalyser.smoothingTimeConstant = 0.76;
      this._masterCompressor.connect(this._fullAnalyser);

      const tapBass = ctx.createBiquadFilter();
      tapBass.type = 'lowpass';
      tapBass.frequency.value = 180;
      tapBass.Q.value = 0.707;
      this._bassAnalyser = ctx.createAnalyser();
      this._bassAnalyser.fftSize = 512;
      tapBass.connect(this._bassAnalyser);
      this._masterCompressor.connect(tapBass);

      const tapMid = ctx.createBiquadFilter();
      tapMid.type = 'bandpass';
      tapMid.frequency.value = 950;
      tapMid.Q.value = 0.65;
      this._midAnalyser = ctx.createAnalyser();
      this._midAnalyser.fftSize = 512;
      tapMid.connect(this._midAnalyser);
      this._masterCompressor.connect(tapMid);

      const tapHigh = ctx.createBiquadFilter();
      tapHigh.type = 'highpass';
      tapHigh.frequency.value = 2400;
      tapHigh.Q.value = 0.707;
      this._highAnalyser = ctx.createAnalyser();
      this._highAnalyser.fftSize = 512;
      tapHigh.connect(this._highAnalyser);
      this._masterCompressor.connect(tapHigh);

      // 预计算 24 频段对数 FFT Bin 映射
      this._computeBinRanges24(ctx.sampleRate);
      this._updateMixGains(true);

      this._graphReady = true;
    }

    _computeBinRanges24(sampleRate) {
      const binCount = this._fftSize / 2;
      const hzPerBin = sampleRate / this._fftSize;
      const ranges = new Array(24);
      for (let i = 0; i < 24; i++) {
        let b0 = Math.floor(BAND_EDGES_25[i] / hzPerBin);
        let b1 = Math.ceil(BAND_EDGES_25[i + 1] / hzPerBin);
        b0 = clamp(b0, 1, binCount - 1);
        b1 = clamp(Math.max(b0 + 1, b1), b0 + 1, binCount);
        ranges[i] = [b0, b1];
      }
      this._binRanges24 = ranges;
    }

    // ------------------------------------------------------------------------
    // 双音源载入接口
    // ------------------------------------------------------------------------

    async loadAudioFile(file) {
      if (!file) {
        throw new Error('未选择任何音频或 MIDI 文件');
      }
      const name = file.name || '本地文件';
      const title = stripExtension(name) || '本地音乐';

      let arrayBuffer;
      if (typeof file.arrayBuffer === 'function') {
        arrayBuffer = await file.arrayBuffer();
      } else if (typeof FileReader !== 'undefined') {
        arrayBuffer = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('读取本地文件失败'));
          reader.readAsArrayBuffer(file);
        });
      } else {
        throw new Error('当前环境不支持读取文件数据');
      }

      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('文件内容为空（0 字节），请确认文件完整');
      }

      const bytes = toUint8View(arrayBuffer);
      if (/\.(mid|midi)$/i.test(name) || isMidiHeader(bytes)) {
        return this.loadMidiArrayBuffer(arrayBuffer, title);
      }
      const err = new Error('当前仅支持标准 .mid / .midi 乐谱文件，可点「找 MIDI」免费搜歌或将音频转为 MIDI');
      err.code = 'MIDI_ONLY';
      err.suggestedQuery = title;
      throw err;
    }

    async loadAudioArrayBuffer(arrayBuffer, title = '本地音频') {
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('文件内容为空（0 字节），请确认文件完整');
      }

      const bytes = toUint8View(arrayBuffer);
      if (isMidiHeader(bytes)) {
        return this.loadMidiArrayBuffer(arrayBuffer, title);
      }

      const ctx = this.ensureContext();
      if (!ctx) {
        throw new Error('当前环境不支持 Web Audio API');
      }

      this._teardownPlayback(true);

      // 复制一份独立 ArrayBuffer，防止 decodeAudioData detach 原缓冲
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const decodeFailMsg = '浏览器未能解码该音频（文件可能不含音轨、已损坏或编码不受支持），建议改用标准 MP3 / WAV / M4A / MP4(含音轨) 或 MIDI';
      const decoded = await new Promise((resolve, reject) => {
        let settled = false;
        const ok = (buf) => {
          if (settled) return;
          settled = true;
          resolve(buf);
        };
        const fail = (err) => {
          if (settled) return;
          settled = true;
          const detail = err && err.message && !/unable to decode audio data/i.test(err.message)
            ? `（${err.message}）`
            : '';
          reject(new Error(decodeFailMsg + detail));
        };
        try {
          const p = ctx.decodeAudioData(copy, ok, fail);
          if (p && typeof p.then === 'function') {
            p.then(ok, fail);
          }
        } catch (err) {
          fail(err);
        }
      });

      this._audioBuffer = decoded;
      const cleanTitle = stripExtension(title) || title || '本地音频';

      // 解码完毕后立即高速离线自动扒谱锁调，构建 0ms 同步 4 声部表单简谱
      const transcribed = transcribeAudioBufferToScore(decoded, cleanTitle);
      transcribed.duration = Math.max(0.1, decoded.duration);

      this._score = transcribed;
      this.mode = 'audio';
      this.title = cleanTitle;
      this.keyLabel = transcribed.keyLabel || '';
      const khz = (decoded.sampleRate / 1000).toFixed(1);
      const noteCnt = transcribed.notes ? transcribed.notes.length : 0;
      this.subtitle = `原生音频 · ${khz}kHz · 自动锁调 ${transcribed.keyLabel} · ${transcribed.bpm} BPM · ${noteCnt} 音符`;
      this.duration = Math.max(0.1, decoded.duration);
      this.bpm = transcribed.bpm || 120;
      this._pauseOffset = 0;
      this._nextNoteIndex = 0;
      this._kickTimes.length = 0;

      // 预填充全曲锁调色度先验，令即兴加花第一时间 100% 锁准全曲主调
      this._keyChromaAccum.fill(0);
      this._keyChromaBase.fill(0);
      const majPentRoot = transcribed.isMinor ? (transcribed.keyRoot + 3) % 12 : transcribed.keyRoot;
      for (let pc = 0; pc < 12; pc++) {
        const cVal = transcribed.keyChroma ? transcribed.keyChroma[pc] : 0;
        this._keyChromaBase[pc] = cVal * 2.4;
      }
      for (let k = 0; k < MAJOR_PENTATONIC.length; k++) {
        const pc = (majPentRoot + MAJOR_PENTATONIC[k]) % 12;
        this._keyChromaBase[pc] += k === 0 ? 3.2 : (k === 3 ? 2.4 : 1.8);
      }
      this._keyChromaAccum.set(this._keyChromaBase);

      if (transcribed.ensemble) {
        this.applyEnsemble(transcribed.ensemble, { respectRest: true });
      }

      this._updateMixGains(false);

      return {
        mode: this.mode,
        title: this.title,
        subtitle: this.subtitle,
        duration: this.duration,
        bpm: this.bpm,
        keyLabel: this.keyLabel,
        noteCount: noteCnt,
        ensemble: this.ensemble
      };
    }

    loadMidiArrayBuffer(arrayBuffer, title = '本地 MIDI 乐谱') {
      const score = parseMidiBuffer(arrayBuffer, title);
      return this.loadScore(score);
    }

    loadScore(scoreObj) {
      if (!scoreObj || typeof scoreObj !== 'object') {
        throw new Error('无效的乐谱对象');
      }

      this._teardownPlayback(true);
      this._audioBuffer = null;

      const bpm = clamp(Number(scoreObj.bpm) || 120, 30, 300);
      const rawNotes = Array.isArray(scoreObj.notes) ? scoreObj.notes : [];
      const notes = [];
      let maxEnd = 0;

      for (let i = 0; i < rawNotes.length; i++) {
        const rn = rawNotes[i];
        if (!rn) continue;
        const time = Math.max(0, Number(rn.time) || 0);
        const dur = clamp(Number(rn.duration) || 0.25, 0.03, 10);
        const midi = clamp(Math.round(Number(rn.midi) || 60), 12, 120);
        const velocity = clamp(Number(rn.velocity) || 0.75, 0.05, 1);
        const stem = STEM_KEYS.includes(rn.stem) ? rn.stem : 'lead';
        notes.push({ time, duration: dur, midi, velocity, stem });
        if (time + dur > maxEnd) maxEnd = time + dur;
      }

      notes.sort((a, b) => a.time - b.time || a.midi - b.midi);

      const duration = Math.max(
        1,
        Number(scoreObj.duration) > 0 ? Number(scoreObj.duration) : maxEnd + 0.5
      );
      const sections =
        Array.isArray(scoreObj.sections) && scoreObj.sections.length > 0
          ? scoreObj.sections.map((s) => ({
              start: Math.max(0, Number(s.start) || 0),
              end: Math.max(0, Number(s.end) || duration),
              label: String(s.label || '乐段'),
              mood: String(s.mood || 'warm')
            }))
          : buildSectionsFromNotes(notes, duration, bpm);

      const normalized = {
        id: String(scoreObj.id || `score-${Date.now().toString(36)}`),
        title: String(scoreObj.title || '未命名交响曲'),
        subtitle: String(
          scoreObj.subtitle || `表单乐谱 · ${Math.round(bpm)} BPM · ${notes.length} 音符`
        ),
        bpm,
        duration,
        sections,
        ensemble: scoreObj.ensemble || null,
        notes
      };

      if (!normalized.ensemble) {
        const counts = { lead: 0, chord: 0, bass: 0, drums: 0 };
        for (let i = 0; i < notes.length; i++) counts[notes[i].stem]++;
        const stems = {
          lead:  { instrument: 'piano',          active: counts.lead > 0,  noteCount: counts.lead },
          chord: { instrument: 'piano',          active: counts.chord > 0, noteCount: counts.chord },
          bass:  { instrument: 'bass_finger',    active: counts.bass > 0,  noteCount: counts.bass },
          drums: { instrument: 'drums_acoustic', active: counts.drums > 0, noteCount: counts.drums }
        };
        normalized.ensemble = {
          label: classifyEnsembleName(stems),
          reason: '依据曲谱四声部音符分布自动编配真实乐器',
          source: 'score',
          stems
        };
      }

      this._score = normalized;
      this.mode = 'midi';
      this.title = normalized.title;
      this.subtitle = normalized.subtitle;
      this.keyLabel = String(scoreObj.keyLabel || '');
      this.bpm = normalized.bpm;
      this.duration = normalized.duration;
      this._pauseOffset = 0;
      this._nextNoteIndex = 0;
      this.transposeSemitones = 0;
      this._keyChromaAccum.fill(0);
      this._keyChromaBase.fill(0);

      this.applyEnsemble(normalized.ensemble, { respectRest: true });

      this._updateMixGains(false);
      return normalized;
    }

    // ------------------------------------------------------------------------
    // 播放传输控制（零爆音、零泄漏）
    // ------------------------------------------------------------------------

    getCurrentTime() {
      if (this.mode === 'idle' || this.duration <= 0) return 0;
      if (!this.playing || !this.ctx) {
        return clamp(this._pauseOffset, 0, this.duration);
      }
      const elapsed = this.ctx.currentTime - this._startCtxTime;
      if (this.loop) {
        return ((elapsed % this.duration) + this.duration) % this.duration;
      }
      return clamp(elapsed, 0, this.duration);
    }

    play() {
      if (this.mode === 'idle') return false;
      const ctx = this.ensureContext();
      if (!ctx) return false;
      if (this.playing) return true;

      if (this._pauseOffset >= this.duration - 0.03) {
        this._pauseOffset = 0;
      }

      this._playSessionId++;
      const sessionId = this._playSessionId;
      this.playing = true;
      const startNow = ctx.currentTime;
      const safeOffset = clamp(this._pauseOffset, 0, Math.max(0, this.duration - 0.01));
      this._startCtxTime = startNow - safeOffset;

      if (this.mode === 'audio' && this._audioBuffer) {
        // 音频源与离线扒谱 4 声部简谱共享同一时间锚点 0ms 同步双轨启动
        this._startAudioSource(safeOffset, sessionId, startNow);
        if (this._score && Array.isArray(this._score.notes) && this._score.notes.length > 0) {
          this._startMidiScheduler(safeOffset, sessionId);
        }
      } else if (this.mode === 'midi' && this._score) {
        this._startMidiScheduler(safeOffset, sessionId);
      }

      return true;
    }

    pause() {
      if (!this.playing) return false;
      this._pauseOffset = this.getCurrentTime();
      this._teardownPlayback(false);
      return true;
    }

    togglePlay() {
      if (this.playing) {
        this.pause();
      } else {
        this.play();
      }
      return this.playing;
    }

    stop() {
      this._teardownPlayback(true);
      this._pauseOffset = 0;
      this._nextNoteIndex = 0;
      this._kickOnset = 0;
      this._snareOnset = 0;
      this._hihatOnset = 0;
      this._lastBeatPulse = 0;
    }

    seek(ratio01) {
      if (this.mode === 'idle' || this.duration <= 0) return 0;
      const r = clamp(ratio01, 0, 1);
      const target = r >= 0.999 ? Math.max(0, this.duration - 0.05) : r * this.duration;
      const wasPlaying = this.playing;

      this._teardownPlayback(false);
      this._pauseOffset = target;
      if (this._score && this._score.notes) {
        this._nextNoteIndex = this._findNoteIndexAt(target);
      }

      if (wasPlaying) {
        this.play();
      }
      return target;
    }

    setLoop(bool) {
      this.loop = !!bool;
      if (this._currentSource) {
        try {
          this._currentSource.loop = this.loop;
        } catch (_) {}
      }
    }

    getSoundfontBank() {
      return this.soundfontBank || 'musyng';
    }

    setSoundfontBank(bankId) {
      const target = SOUNDFONT_BANKS[bankId] ? bankId : 'musyng';
      if (this.soundfontBank === target) return target;
      this.soundfontBank = target;
      // 仅清理云端 GM 旋律音色缓存，保留本地 9 套离线、同源民乐实录与鼓组
      for (const [id] of Array.from(this._instrumentBuffers.entries())) {
        const m = INSTRUMENT_CATALOG[id];
        if (m && !m.local && !m.selfHosted && m.kind === 'melodic') {
          this._instrumentBuffers.delete(id);
        }
      }
      for (const [id] of Array.from(this._instrumentPromises.entries())) {
        const m = INSTRUMENT_CATALOG[id];
        if (m && !m.local && !m.selfHosted && m.kind === 'melodic') {
          this._instrumentPromises.delete(id);
        }
      }
      this._instrumentFailed.clear();
      for (const s of STEM_KEYS) {
        const m = INSTRUMENT_CATALOG[this.stemTimbre[s]];
        if (m && !m.local && !m.selfHosted && m.kind === 'melodic') {
          this._fadeOutStemVoices(s);
        }
      }
      if (this.ctx) this.preloadActiveEnsemble();
      return target;
    }

    onEnded(fn) {
      if (typeof fn !== 'function') return () => {};
      this._endedListeners.add(fn);
      return () => this._endedListeners.delete(fn);
    }

    _emitEnded() {
      for (const fn of Array.from(this._endedListeners)) {
        try { fn(); } catch (_) {}
      }
    }

    setMasterVolume(vol01) {
      this.masterVolume = clamp(vol01, 0, 1);
      if (this.ctx && this._masterGain) {
        const target = this.muted ? 0 : this.masterVolume;
        this._masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.018);
      }
    }

    setMuted(bool) {
      this.muted = !!bool;
      if (this.ctx && this._masterGain) {
        const target = this.muted ? 0 : this.masterVolume;
        this._masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.018);
      }
    }

    getTranspose() {
      return this.transposeSemitones || 0;
    }

    setTranspose(semitones) {
      const next = Math.round(clamp(Number(semitones) || 0, -6, 6));
      if (next === this.transposeSemitones) return next;
      this.transposeSemitones = next;
      // 升降调瞬间淡出正在延音的旋律/和弦/贝斯旧音符，避免与新调性撞音不协和
      this._fadeOutStemVoices('lead');
      this._fadeOutStemVoices('chord');
      this._fadeOutStemVoices('bass');
      this._emitEnsembleChange();
      return this.transposeSemitones;
    }

    isAccompanimentMode() {
      return Boolean(this.stemMuted.lead && (!this.stemMuted.chord || !this.stemMuted.bass || !this.stemMuted.drums));
    }

    setAccompanimentMode(enabled) {
      const on = !!enabled;
      if (on) {
        this.setStemMute('lead', true);
        // 确保伴奏声部中本曲有音符的声部保持发声
        for (const s of ['chord', 'bass', 'drums']) {
          const recActive = this.ensemble && this.ensemble.stems && this.ensemble.stems[s]
            ? this.ensemble.stems[s].active !== false
            : this.stemActive[s];
          if (recActive && this.stemMuted[s]) {
            this.setStemMute(s, false);
          }
        }
      } else {
        this.setStemMute('lead', false);
      }
      this._emitEnsembleChange();
      return this.isAccompanimentMode();
    }

    getInstrumentLoadState(instId) {
      if (!instId || instId === 'synth') return 'ready';
      const cached = this._instrumentBuffers.get(instId);
      if (cached && cached.buffers.size > 0) return 'ready';
      if (instId === 'piano') return this.pianoState || 'idle';
      if (this._instrumentPromises.has(instId)) return 'loading';
      if (this._instrumentFailed.has(instId)) return 'fallback';
      return 'idle';
    }

    // ------------------------------------------------------------------------
    // 音频分轨静音、DJ 滤波、聚焦频段、原曲<->表单混音、单选框自定义波表
    // ------------------------------------------------------------------------

    _applyStemGain(stem, smoothSec = 0.022) {
      if (!STEM_KEYS.includes(stem)) return;
      if (this.ctx && this._graphReady) {
        const now = this.ctx.currentTime;
        const cfg = CROSSOVER_CONFIG[stem];
        const vol = clamp(Number.isFinite(this.stemVolumes[stem]) ? this.stemVolumes[stem] : 1.0, 0, 1.5);
        const effective = this.stemMuted[stem] ? 0 : vol;
        const aGain = this._audioStemGains[stem];
        const sGain = this._synthStemGains[stem];
        if (aGain) {
          aGain.gain.setTargetAtTime(cfg.polarity * effective, now, smoothSec);
        }
        if (sGain) {
          sGain.gain.setTargetAtTime(effective, now, smoothSec);
        }
      }
    }

    setStemMute(stem, muted) {
      if (!STEM_KEYS.includes(stem)) return;
      this.stemMuted[stem] = !!muted;
      this._applyStemGain(stem, 0.022);
    }

    setStemVolume(stem, vol) {
      if (!STEM_KEYS.includes(stem)) return 1.0;
      const clamped = clamp(Number.isFinite(Number(vol)) ? Number(vol) : 1.0, 0, 1.5);
      this.stemVolumes[stem] = clamped;
      this._applyStemGain(stem, 0.016);
      return clamped;
    }

    getStemVolume(stem) {
      if (!STEM_KEYS.includes(stem)) return 1.0;
      return clamp(Number.isFinite(this.stemVolumes[stem]) ? this.stemVolumes[stem] : 1.0, 0, 1.5);
    }

    resetStemVolumes() {
      for (const s of STEM_KEYS) {
        this.stemVolumes[s] = 1.0;
        this._applyStemGain(s, 0.02);
      }
    }

    setDjFilter(active, normX = 0.5, normY = 0.5) {
      this.djActive = !!active;
      if (!this.ctx || !this._masterDjFilter) return;

      const now = this.ctx.currentTime;
      const freqParam = this._masterDjFilter.frequency;
      const qParam = this._masterDjFilter.Q;
      const panParam = this._masterPanner && this._masterPanner.pan ? this._masterPanner.pan : null;

      if (this.djActive) {
        const x = clamp(normX, 0, 1);
        const y = clamp(normY, 0, 1);
        const cutoff = 180 * Math.pow(14500 / 180, x);
        const qVal = 1.8 + y * 11.2;
        const panVal = (x * 2 - 1) * 0.78;

        freqParam.cancelScheduledValues(now);
        freqParam.setTargetAtTime(cutoff, now, 0.022);
        qParam.cancelScheduledValues(now);
        qParam.setTargetAtTime(qVal, now, 0.022);
        if (panParam) {
          panParam.cancelScheduledValues(now);
          panParam.setTargetAtTime(panVal, now, 0.025);
        }
      } else {
        // 0.12s 平滑复原直通，杜绝突兀跳变与拉链噪
        const restoreTime = now + 0.12;
        const holdParam = (p, fallbackMin) => {
          if (typeof p.cancelAndHoldAtTime === 'function') {
            p.cancelAndHoldAtTime(now);
          } else {
            p.cancelScheduledValues(now);
            const cur = Number.isFinite(p.value) ? p.value : fallbackMin;
            p.setValueAtTime(fallbackMin > 0 ? Math.max(fallbackMin, cur) : cur, now);
          }
        };

        holdParam(freqParam, 40);
        freqParam.exponentialRampToValueAtTime(20000, restoreTime);

        holdParam(qParam, 0);
        qParam.linearRampToValueAtTime(0.707, restoreTime);

        if (panParam) {
          holdParam(panParam, 0);
          panParam.linearRampToValueAtTime(0, restoreTime);
        }
      }
    }

    setFocusBand(bandIndexOrNull) {
      if (
        bandIndexOrNull === null ||
        bandIndexOrNull === undefined ||
        !Number.isFinite(Number(bandIndexOrNull))
      ) {
        this.focusBand = null;
        if (this.ctx && this._focusBandFilter) {
          this._focusBandFilter.gain.setTargetAtTime(0, this.ctx.currentTime, 0.035);
        }
        return;
      }

      const idx = clamp(Math.round(Number(bandIndexOrNull)), 0, 23);
      this.focusBand = idx;
      if (this.ctx && this._focusBandFilter) {
        const now = this.ctx.currentTime;
        this._focusBandFilter.frequency.setTargetAtTime(BAND_CENTERS_24[idx], now, 0.02);
        this._focusBandFilter.Q.setTargetAtTime(3.2, now, 0.02);
        this._focusBandFilter.gain.setTargetAtTime(7.0, now, 0.028);
      }
    }

    setMixRatio(ratio01) {
      this.mixRatio = clamp(ratio01, 0, 1);
      this._updateMixGains(false);
      if (this.mode === 'midi' && !this.isCustomWave) {
        this._hotSwapActiveLeadWaves();
      }
    }

    _updateMixGains(immediate) {
      if (!this.ctx || !this._graphReady) return;
      const now = this.ctx.currentTime;
      let dry = 0;
      let wet = 1.0;

      if (this.mode === 'audio') {
        // 等功率交叉淡入淡出：0 -> 纯原曲，0.5 -> 原曲+表单合奏，1.0 -> 100%纯表单重演
        const angle = this.mixRatio * Math.PI * 0.5;
        dry = Math.cos(angle);
        wet = Math.sin(angle);
        if (this.mixRatio <= 0.015) {
          dry = 1.0;
          wet = 0.0;
        } else if (this.mixRatio >= 0.985) {
          dry = 0.0;
          wet = 1.0;
        }
      } else {
        dry = 0.0;
        wet = 1.0;
      }

      if (immediate) {
        this._audioDryGain.gain.setValueAtTime(dry, now);
        this._synthWetGain.gain.setValueAtTime(wet, now);
      } else {
        this._audioDryGain.gain.setTargetAtTime(dry, now, 0.03);
        this._synthWetGain.gain.setTargetAtTime(wet, now, 0.03);
      }

      if (this._delaySend) {
        // MIDI 模式下随 mixRatio 从温暖管弦(高混响)过渡到 8-bit 表单机械(干脆紧凑)
        // 音频重演模式下保持温暖清透的空间余韵
        const revAmt = this.mode === 'midi' ? lerp(0.22, 0.06, this.mixRatio) : 0.17;
        this._delaySend.gain.setTargetAtTime(revAmt, now, 0.04);
      }
      if (this._reverbSend) {
        const hallAmt = this.mode === 'midi' ? lerp(0.28, 0.05, this.mixRatio) : 0.24;
        this._reverbSend.gain.setTargetAtTime(hallAmt, now, 0.04);
      }
    }

    // ------------------------------------------------------------------------
    // 真实多点采样乐器加载器与曲目动态编制接口
    // ------------------------------------------------------------------------

    _emitPianoState() {
      const payload = {
        state: this.pianoState,
        source: this.pianoSource,
        loaded: this.pianoLoadedCount,
        total: this.pianoTotalCount
      };
      for (const cb of this._pianoStateListeners) {
        try {
          cb(payload);
        } catch (_) {}
      }
    }

    onPianoStateChange(cb) {
      if (typeof cb !== 'function') return () => {};
      this._pianoStateListeners.add(cb);
      try {
        cb({
          state: this.pianoState,
          source: this.pianoSource,
          loaded: this.pianoLoadedCount,
          total: this.pianoTotalCount
        });
      } catch (_) {}
      return () => {
        this._pianoStateListeners.delete(cb);
      };
    }

    _decodeAudioBufferSafe(arrayBuffer) {
      const ctx = this.ctx;
      if (!ctx) return Promise.reject(new Error('AudioContext 未初始化'));
      const copy = arrayBuffer.slice(0);
      return new Promise((resolve, reject) => {
        try {
          const p = ctx.decodeAudioData(copy, resolve, (err) => {
            reject(err || new Error('音频样本解码失败'));
          });
          if (p && typeof p.then === 'function') {
            p.then(resolve, reject);
          }
        } catch (err) {
          reject(err);
        }
      });
    }

    ensurePianoLoaded() {
      if (this.pianoState === 'ready') {
        return Promise.resolve({
          state: this.pianoState,
          source: this.pianoSource,
          loaded: this.pianoLoadedCount,
          total: this.pianoTotalCount
        });
      }
      if (this._pianoLoadPromise) {
        return this._pianoLoadPromise;
      }

      const ctx = this.ctx;
      if (!ctx) {
        return Promise.resolve({
          state: this.pianoState,
          source: this.pianoSource,
          loaded: this.pianoLoadedCount,
          total: this.pianoTotalCount
        });
      }

      this.pianoState = 'loading';
      this.pianoSource = '载入真钢琴采样…';
      this._emitPianoState();

      this._pianoLoadPromise = (async () => {
        await bankLoads.get('piano');
        const localBanks = this._getLocalBanksRoot();
        const localBank = localBanks && localBanks.salamander_piano ? localBanks.salamander_piano : null;
        const canFetchLocalHttp =
          typeof window !== 'undefined' &&
          window.location &&
          /^https?:$/i.test(window.location.protocol);

        let loadedFrom = '';
        const registerDecoded = (midi, buf, srcLabel) => {
          this._pianoBuffers.set(midi, buf);
          this._pianoSampleMidis = Array.from(this._pianoBuffers.keys()).sort((a, b) => a - b);
          this.pianoLoadedCount = this._pianoBuffers.size;
          if (!loadedFrom) loadedFrom = srcLabel;
          if (this.pianoLoadedCount >= 4 && this.pianoState !== 'ready') {
            this.pianoSource = srcLabel;
            this._emitPianoState();
          }
        };

        // L1: 优先走本地离线桥接包（双击 file:// 或 HTTP 均可 0 外网请求秒速解码）
        if (localBank && localBank.samples) {
          const tasks = PIANO_SAMPLE_GRID.map(async (item) => {
            const b64 = localBank.samples[String(item.midi)];
            if (!b64) return;
            try {
              const ab = base64ToArrayBuffer(b64);
              const decoded = await this._decodeAudioBufferSafe(ab);
              registerDecoded(item.midi, decoded, '本地真采样包');
            } catch (_) {}
          });
          await Promise.all(tasks);
        }

        // L2 & L3: 若本地桥接包缺失或部分缺失，且处于联网状态，则尝试本地 HTTP 路径再尝试公开 CDN 兜底
        const missing = PIANO_SAMPLE_GRID.filter((item) => !this._pianoBuffers.has(item.midi));
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (missing.length > 0 && typeof fetch === 'function' && (canFetchLocalHttp || isOnline)) {
          const tryUrls = (file) => {
            const list = [];
            if (canFetchLocalHttp) list.push({ url: PIANO_LOCAL_BASE + file, label: '本地采样目录' });
            if (isOnline) list.push({ url: PIANO_CDN_BASE + file, label: '公开CDN真采样' });
            return list;
          };

          const netTasks = missing.map(async (item) => {
            const candidates = tryUrls(item.file);
            for (let i = 0; i < candidates.length; i++) {
              try {
                const res = await fetch(candidates[i].url, { mode: 'cors' });
                if (!res.ok) continue;
                const ab = await res.arrayBuffer();
                const decoded = await this._decodeAudioBufferSafe(ab);
                registerDecoded(item.midi, decoded, candidates[i].label);
                return;
              } catch (_) {}
            }
          });
          await Promise.all(netTasks);
        }

        if (this._pianoBuffers.size > 0) {
          this.pianoState = 'ready';
          this.pianoSource = loadedFrom || '本地真采样包';
          this._instrumentBuffers.set('piano', {
            kind: 'melodic',
            buffers: this._pianoBuffers,
            midis: this._pianoSampleMidis,
            source: this.pianoSource
          });
        } else {
          this.pianoState = 'fallback';
          this.pianoSource = '离线合成兜底';
          this._pianoLoadPromise = null;
        }
        this._emitPianoState();
        this._emitInstrumentState('piano', this.pianoState, this.pianoSource);
        return {
          state: this.pianoState,
          source: this.pianoSource,
          loaded: this.pianoLoadedCount,
          total: this.pianoTotalCount
        };
      })();

      return this._pianoLoadPromise;
    }

    // ------------------------------------------------------------------------
    // 18 套真实录音室采样乐器按需加载器 & 曲目动态乐团编制控制器
    // ------------------------------------------------------------------------

    _emitInstrumentState(instId, state, source) {
      const payload = { instId, state, source, meta: INSTRUMENT_CATALOG[instId] || null };
      for (const cb of this._instrumentStateListeners) {
        try { cb(payload); } catch (_) {}
      }
    }

    onInstrumentStateChange(cb) {
      if (typeof cb !== 'function') return () => {};
      this._instrumentStateListeners.add(cb);
      return () => { this._instrumentStateListeners.delete(cb); };
    }

    _emitEnsembleChange() {
      const snapshot = this.getEnsembleState();
      for (const cb of this._ensembleListeners) {
        try { cb(snapshot); } catch (_) {}
      }
    }

    onEnsembleChange(cb) {
      if (typeof cb !== 'function') return () => {};
      this._ensembleListeners.add(cb);
      if (this.ensemble) {
        try { cb(this.getEnsembleState()); } catch (_) {}
      }
      return () => { this._ensembleListeners.delete(cb); };
    }

    getEnsembleState() {
      const base = this.ensemble || {
        label: classifyEnsembleName({
          lead:  { instrument: this.stemTimbre.lead,  active: this.stemActive.lead },
          chord: { instrument: this.stemTimbre.chord, active: this.stemActive.chord },
          bass:  { instrument: this.stemTimbre.bass,  active: this.stemActive.bass },
          drums: { instrument: this.stemTimbre.drums, active: this.stemActive.drums }
        }),
        reason: '自定义自由乐团编制',
        source: 'manual',
        stems: {}
      };
      const stems = {};
      let isCustomized = false;
      for (const s of STEM_KEYS) {
        const instId = this.stemTimbre[s];
        const meta = INSTRUMENT_CATALOG[instId] || null;
        const orig = base.stems && base.stems[s] ? base.stems[s] : null;
        const recInst = orig ? orig.instrument : instId;
        const recActive = orig ? (orig.active !== false) : this.stemActive[s];
        const recMeta = INSTRUMENT_CATALOG[recInst] || null;
        const vol = clamp(Number.isFinite(this.stemVolumes[s]) ? this.stemVolumes[s] : 1.0, 0, 1.5);
        if (instId !== recInst || this.stemMuted[s] !== !recActive || Math.abs(vol - 1.0) > 0.01) {
          isCustomized = true;
        }
        stems[s] = {
          instrument: instId,
          shortName: meta ? meta.shortName : instId,
          fullName: meta ? meta.name : instId,
          active: this.stemActive[s],
          muted: this.stemMuted[s],
          volume: vol,
          recommended: recInst,
          recommendedActive: recActive,
          recommendedShortName: recMeta ? recMeta.shortName : recInst,
          noteCount: orig ? (orig.noteCount || 0) : 0
        };
      }
      return {
        label: base.label,
        reason: base.reason,
        source: base.source,
        isCustomized,
        stems
      };
    }

    applyEnsemble(ensembleObj, options = {}) {
      if (!ensembleObj || !ensembleObj.stems) return this.getEnsembleState();
      const respectRest = options.respectRest !== false;
      const resetVolumes = options.resetVolumes !== false;

      // 深拷贝固化当前曲目的权威默认乐器组合快照，防止后续交互修改污染默认配置
      const clonedStems = {};
      for (const s of STEM_KEYS) {
        const cfg = ensembleObj.stems[s];
        const fallbackInst = s === 'drums' ? 'drums_acoustic' : (s === 'bass' ? 'bass_finger' : 'piano');
        const instId = (cfg && INSTRUMENT_CATALOG[cfg.instrument]) ? cfg.instrument : fallbackInst;
        const isActive = cfg ? (cfg.active !== false) : true;
        clonedStems[s] = {
          instrument: instId,
          active: isActive,
          noteCount: cfg ? (cfg.noteCount || 0) : 0,
          gmProgram: cfg && typeof cfg.gmProgram === 'number' ? cfg.gmProgram : -1,
          trackName: cfg && cfg.trackName ? String(cfg.trackName) : ''
        };
      }
      this.ensemble = {
        label: ensembleObj.label || classifyEnsembleName(clonedStems),
        reason: ensembleObj.reason || '本曲默认真实乐器编制',
        source: ensembleObj.source || 'score',
        stems: clonedStems
      };

      for (const s of STEM_KEYS) {
        const cfg = this.ensemble.stems[s];
        const prevInst = this.stemTimbre[s];
        this.stemTimbre[s] = cfg.instrument;
        if (prevInst !== cfg.instrument) {
          this._fadeOutStemVoices(s);
        }
        this.stemActive[s] = cfg.active;
        if (resetVolumes) {
          this.stemVolumes[s] = 1.0;
        }
        if (respectRest) {
          this.setStemMute(s, !cfg.active);
        } else if (resetVolumes) {
          this._applyStemGain(s, 0.02);
        }
      }

      if (this.ctx) {
        this.preloadActiveEnsemble();
      }
      this._emitEnsembleChange();
      return this.getEnsembleState();
    }

    resetToTrackEnsemble() {
      this.transposeSemitones = 0;
      if (!this.ensemble) return this.getEnsembleState();
      return this.applyEnsemble(this.ensemble, { respectRest: true, resetVolumes: true });
    }

    _getLocalBanksRoot() {
      if (typeof window !== 'undefined' && window.__SYMPHONY_LOCAL_BANKS__) {
        return window.__SYMPHONY_LOCAL_BANKS__;
      }
      if (typeof globalThis !== 'undefined' && globalThis.__SYMPHONY_LOCAL_BANKS__) {
        return globalThis.__SYMPHONY_LOCAL_BANKS__;
      }
      return null;
    }

    ensureInstrumentLoaded(instId) {
      const meta = INSTRUMENT_CATALOG[instId];
      if (!meta || meta.kind === 'synth') {
        return Promise.resolve({ instId, state: 'ready', source: '内置合成器' });
      }
      if (instId === 'piano') {
        return this.ensurePianoLoaded();
      }
      const cached = this._instrumentBuffers.get(instId);
      if (cached && cached.buffers.size > 0) {
        return Promise.resolve({ instId, state: 'ready', source: cached.source });
      }
      if (this._instrumentPromises.has(instId)) {
        return this._instrumentPromises.get(instId);
      }
      if (!this.ctx) {
        return Promise.resolve({ instId, state: 'idle', source: '等待交互' });
      }

      this._instrumentFailed.delete(instId);
      this._emitInstrumentState(instId, 'loading', meta.local ? '解码本地真采样…' : '云端拉取真采样…');

      const promise = (async () => {
        const buffers = new Map();
        let sourceLabel = '';
        if (meta.local) await bankLoads.get('ensemble');
        const localBanks = this._getLocalBanksRoot();
        const localBank = meta.localBankKey && localBanks ? localBanks[meta.localBankKey] : null;

        // L1: 本地离线桥接包（双击 file:// 与 HTTP 均可 0 网络毫秒级解码）
        if (localBank && localBank.samples) {
          const entries = Object.entries(localBank.samples);
          await Promise.all(entries.map(async ([k, b64]) => {
            try {
              const ab = base64ToArrayBuffer(b64);
              const decoded = await this._decodeAudioBufferSafe(ab);
              const key = meta.kind === 'melodic' ? Number(k) : String(k);
              buffers.set(key, decoded);
              if (!sourceLabel) sourceLabel = '本地真采样包';
            } catch (_) {}
          }));
        }

        // L1.5: 同源托管实录采样（如 ./samples/folk_erhu/<midi>.mp3，国内毫秒秒开，无需外网）
        const isHttp = typeof window === 'undefined' || (window.location && window.location.protocol !== 'file:');
        if (buffers.size === 0 && isHttp && meta.localHttpBase && Array.isArray(meta.localHttpMidis) && typeof fetch === 'function') {
          await Promise.all(meta.localHttpMidis.map(async (midi) => {
            try {
              const res = await fetchWithTimeout(meta.localHttpBase + midi + '.mp3', {}, 6000);
              if (!res.ok) return;
              const ab = await res.arrayBuffer();
              const decoded = await this._decodeAudioBufferSafe(ab);
              buffers.set(midi, decoded);
              if (!sourceLabel) sourceLabel = meta.licenseLabel || '同源 CC0 实录';
            } catch (_) {}
          }));
        }

        // L1.8: 云端经典鼓机（smpldsnds/drum-machines，m4a 全平台兼容）
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (buffers.size === 0 && isOnline && meta.kind === 'drums' && meta.drumCdnKit && meta.drumCdnMap && typeof fetch === 'function') {
          const orderedDrumBases = preferredDrumBase
            ? [preferredDrumBase, ...DRUM_MACHINE_CDN_BASES.filter((b) => b !== preferredDrumBase)]
            : DRUM_MACHINE_CDN_BASES;
          const ext = meta.drumCdnExt || 'm4a';
          const entries = Object.entries(meta.drumCdnMap);
          let activeDrumBase = null;
          if (entries.length > 0) {
            const [firstPiece, firstPath] = entries[0];
            for (let i = 0; i < orderedDrumBases.length; i++) {
              try {
                const res = await fetchWithTimeout(`${orderedDrumBases[i]}${meta.drumCdnKit}/${firstPath}.${ext}`, { mode: 'cors' }, 3500);
                if (!res.ok) continue;
                const ab = await res.arrayBuffer();
                buffers.set(firstPiece, await this._decodeAudioBufferSafe(ab));
                activeDrumBase = orderedDrumBases[i];
                preferredDrumBase = activeDrumBase;
                sourceLabel = '经典鼓机 CDN';
                break;
              } catch (_) {}
            }
            if (activeDrumBase) {
              const backupDrumBase = orderedDrumBases.find((b) => b !== activeDrumBase) || null;
              await Promise.all(entries.slice(1).map(async ([piece, relPath]) => {
                const tryList = backupDrumBase ? [activeDrumBase, backupDrumBase] : [activeDrumBase];
                for (let k = 0; k < tryList.length; k++) {
                  try {
                    const res = await fetchWithTimeout(`${tryList[k]}${meta.drumCdnKit}/${relPath}.${ext}`, { mode: 'cors' }, 4500);
                    if (!res.ok) continue;
                    const ab = await res.arrayBuffer();
                    buffers.set(piece, await this._decodeAudioBufferSafe(ab));
                    return;
                  } catch (_) {}
                }
              }));
            }
          }
        }

        // L2: 联网拉取开源 GM 双引擎云端真采样（默认 MusyngKite 高清，失败自动回退 FluidR3_GM 经典 + 跨节点重试）
        if (buffers.size === 0 && isOnline && meta.kind === 'melodic' && meta.cdnFolder && Array.isArray(meta.cdnMidis) && meta.cdnMidis.length > 0 && typeof fetch === 'function') {
          const bankId = this.getSoundfontBank();
          const altBankId = bankId === 'musyng' ? 'fluid' : 'musyng';
          const primaryBank = SOUNDFONT_BANKS[bankId] || SOUNDFONT_BANKS.musyng;
          const altBank = SOUNDFONT_BANKS[altBankId];
          const buildOrder = (b) => preferredBankBase[b.id]
            ? [preferredBankBase[b.id], ...b.bases.filter((x) => x !== preferredBankBase[b.id])]
            : Array.from(b.bases);
          const candidateBases = [
            ...buildOrder(primaryBank).map((base) => ({ bank: primaryBank, base })),
            ...buildOrder(altBank).map((base) => ({ bank: altBank, base }))
          ];
          let activeEntry = null;
          const firstMidi = meta.cdnMidis[0];
          const firstFile = midiToFluidFile(firstMidi);
          for (let i = 0; i < candidateBases.length; i++) {
            const entry = candidateBases[i];
            try {
              const res = await fetchWithTimeout(entry.base + meta.cdnFolder + '/' + firstFile, { mode: 'cors' }, 3200);
              if (!res.ok) continue;
              const ab = await res.arrayBuffer();
              const decoded = await this._decodeAudioBufferSafe(ab);
              buffers.set(firstMidi, decoded);
              activeEntry = entry;
              preferredBankBase[entry.bank.id] = entry.base;
              sourceLabel = entry.bank.label;
              break;
            } catch (_) {}
          }
          if (activeEntry) {
            const fallbackEntry = candidateBases.find((e) => e.base !== activeEntry.base) || null;
            await Promise.all(meta.cdnMidis.slice(1).map(async (midi) => {
              const file = midiToFluidFile(midi);
              const tryList = fallbackEntry ? [activeEntry.base, fallbackEntry.base] : [activeEntry.base];
              for (let k = 0; k < tryList.length; k++) {
                try {
                  const res = await fetchWithTimeout(tryList[k] + meta.cdnFolder + '/' + file, { mode: 'cors' }, 4500);
                  if (!res.ok) continue;
                  const ab = await res.arrayBuffer();
                  const decoded = await this._decodeAudioBufferSafe(ab);
                  buffers.set(midi, decoded);
                  return;
                } catch (_) {}
              }
            }));
          }
        }

        if (buffers.size > 0) {
          this._instrumentFailed.delete(instId);
          const midis = meta.kind === 'melodic'
            ? Array.from(buffers.keys()).sort((a, b) => a - b)
            : [];
          this._instrumentBuffers.set(instId, {
            kind: meta.kind,
            buffers,
            midis,
            source: sourceLabel || '本地真采样包'
          });
          this._emitInstrumentState(instId, 'ready', sourceLabel || '本地真采样包');
          return { instId, state: 'ready', source: sourceLabel || '本地真采样包', count: buffers.size };
        }

        // 断网拉取云端扩展乐器失败时，记录失败态并加载同家族本地真乐器兜底，保证依然真乐器发声
        this._instrumentPromises.delete(instId);
        this._instrumentFailed.add(instId);
        if (meta.fallbackId) {
          await this.ensureInstrumentLoaded(meta.fallbackId);
        }
        this._emitInstrumentState(instId, 'fallback', '同家族本地真采样兜底');
        return { instId, state: 'fallback', source: '同家族本地真采样兜底', count: 0 };
      })();

      this._instrumentPromises.set(instId, promise);
      return promise;
    }

    preloadActiveEnsemble() {
      if (!this.ctx) return Promise.resolve(false);
      const needed = new Set();
      for (const s of STEM_KEYS) {
        const id = this.stemTimbre[s];
        if (!id || id === 'synth') continue;
        needed.add(id);
        const meta = INSTRUMENT_CATALOG[id];
        if (meta && !meta.local && meta.fallbackId) {
          needed.add(meta.fallbackId);
        }
      }
      return Promise.all(Array.from(needed).map((id) => this.ensureInstrumentLoaded(id)));
    }

    async ensureEnsembleReady(timeoutMs = 520) {
      this.ensureContext();
      const tasks = this.preloadActiveEnsemble();
      try {
        await Promise.race([
          tasks,
          new Promise((resolve) => setTimeout(resolve, Math.max(80, timeoutMs)))
        ]);
      } catch (_) {}
      return this._instrumentBuffers.size > 0;
    }

    async ensurePianoReady(timeoutMs = 450) {
      return this.ensureEnsembleReady(timeoutMs);
    }

    setStemTimbre(stem, timbreId) {
      if (!STEM_KEYS.includes(stem)) return this.stemTimbre[stem];
      if (!INSTRUMENT_CATALOG[timbreId]) return this.stemTimbre[stem];
      const prev = this.stemTimbre[stem];
      this.stemTimbre[stem] = timbreId;
      if (prev !== timbreId) {
        // 立刻平滑淡出并取消该声部正在延音及已提前 lookahead 排队的旧乐器音符，杜绝原音色残留
        this._fadeOutStemVoices(stem);
      }
      if (this.ctx && timbreId !== 'synth') {
        this._instrumentFailed.delete(timbreId);
        this.ensureInstrumentLoaded(timbreId);
      }
      this._emitEnsembleChange();
      return this.stemTimbre[stem];
    }

    async previewStemTimbreWhenReady(stem = 'lead', expectedTimbreId = null) {
      if (!STEM_KEYS.includes(stem)) return false;
      const targetId = expectedTimbreId || this.stemTimbre[stem];
      this.ensureContext();
      if (targetId && targetId !== 'synth') {
        try {
          await this.ensureInstrumentLoaded(targetId);
        } catch (_) {}
      }
      // 若期间用户已切换到其他乐器或已开始正式播放歌曲，放弃过期试听，防止串音
      if (this.playing || this.stemTimbre[stem] !== targetId) return false;
      this._fadeOutStemVoices(stem);
      this.previewStemTimbre(stem);
      return true;
    }

    getStemTimbre(stem) {
      return this.stemTimbre[stem] || 'synth';
    }

    _fitMidiForSoloInstrument(instId, midi) {
      let m = Math.round(Number.isFinite(midi) ? midi : 60);
      const meta = INSTRUMENT_CATALOG[instId];
      if (instId === 'bass_finger' || instId === 'bass_acoustic' || (meta && meta.family === 'bass')) {
        while (m > 57) m -= 12;
        while (m < 34) m += 12;
        return clamp(m, 33, 58);
      }
      if (instId === 'cello') {
        while (m > 67) m -= 12;
        while (m < 38) m += 12;
        return clamp(m, 36, 69);
      }
      if (instId === 'flute' || instId === 'celesta') {
        while (m < 60) m += 12;
        while (m > 88) m -= 12;
        return clamp(m, 60, 90);
      }
      if (instId === 'violin') {
        while (m < 55) m += 12;
        while (m > 86) m -= 12;
        return clamp(m, 55, 88);
      }
      return clamp(m, 36, 92);
    }

    async ensureSoloInstrumentReady(instId, timeoutMs = 460) {
      this.ensureContext();
      if (!instId || instId === 'synth') return true;
      const meta = INSTRUMENT_CATALOG[instId];
      if (!meta) return false;
      const tasks = [this.ensureInstrumentLoaded(instId)];
      if (meta.fallbackId) tasks.push(this.ensureInstrumentLoaded(meta.fallbackId));
      try {
        await Promise.race([
          Promise.all(tasks),
          new Promise((resolve) => setTimeout(resolve, Math.max(80, timeoutMs)))
        ]);
      } catch (_) {}
      const r = this._resolveInstrumentBank(instId);
      return Boolean(r && r.bank);
    }

    playSoloNote(instId, freqOrMidi, opts = {}) {
      if (this.muted || !instId || instId === 'synth') return false;
      const ctx = this.ensureContext();
      if (!ctx) return false;

      if (opts.soft) {
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (nowMs - this._soloSoftLastMs < 82) return true;
        this._soloSoftLastMs = nowMs;
      }

      const playAt = Number.isFinite(opts.when) ? Math.max(ctx.currentTime + 0.002, opts.when) : (ctx.currentTime + 0.004);
      const vel = clamp(Number.isFinite(opts.velocity) ? opts.velocity : 0.76, 0.08, 1.0);
      const dur = clamp(Number.isFinite(opts.duration) ? opts.duration : 0.56, 0.08, 4.0);
      const rawMidi = opts.isMidi
        ? Math.round(Number(freqOrMidi) || 60)
        : Math.round(freqToMidi(Number(freqOrMidi) || 261.63));

      const meta = INSTRUMENT_CATALOG[instId];
      if (!meta || meta.kind === 'synth') return false;

      if (meta.kind === 'drums') {
        const SOLO_DRUM_KIT = [36, 38, 42, 46, 48, 45, 41, 49, 51, 39, 37, 56];
        const slot = Number.isFinite(opts.drumSlot)
          ? Math.abs(Math.round(opts.drumSlot)) % SOLO_DRUM_KIT.length
          : Math.abs(rawMidi) % SOLO_DRUM_KIT.length;
        const drumMidi = SOLO_DRUM_KIT[slot];
        if (!this._instrumentBuffers.has(instId)) {
          this.ensureInstrumentLoaded(instId);
          if (meta.fallbackId) this.ensureInstrumentLoaded(meta.fallbackId);
        }
        if (this._playRealDrumNote(instId, drumMidi, vel, playAt, this._improvBus)) {
          return true;
        }
        // 首次点击尚未解码完时平滑以内置合成鼓兜底，避免静音
        this._playDrumNote(drumMidi, vel * 0.85, playAt, this._improvBus);
        return true;
      }

      if (!this._instrumentBuffers.has(instId)) {
        this.ensureInstrumentLoaded(instId);
        if (meta.fallbackId) this.ensureInstrumentLoaded(meta.fallbackId);
      }
      const fittedMidi = this._fitMidiForSoloInstrument(instId, rawMidi);
      const role = opts.role || (meta.family === 'bass' ? 'bass' : 'lead');
      return this._playMelodicSampleNote(instId, role, fittedMidi, vel, dur, playAt, this._improvBus);
    }

    previewSoloInstrument(instId) {
      if (this.muted || !instId || instId === 'synth') return false;
      const ctx = this.ensureContext();
      if (!ctx) return false;
      const now = ctx.currentTime + 0.015;
      const meta = INSTRUMENT_CATALOG[instId];

      if (meta && meta.kind === 'drums') {
        const seq = [
          { slot: 0, vel: 0.90, dt: 0.00 },
          { slot: 2, vel: 0.56, dt: 0.00 },
          { slot: 2, vel: 0.50, dt: 0.14 },
          { slot: 1, vel: 0.86, dt: 0.28 },
          { slot: 4, vel: 0.72, dt: 0.40 },
          { slot: 5, vel: 0.76, dt: 0.50 },
          { slot: 0, vel: 0.88, dt: 0.60 },
          { slot: 7, vel: 0.70, dt: 0.60 }
        ];
        for (const step of seq) {
          this.playSoloNote(instId, 60, { isMidi: true, drumSlot: step.slot, velocity: step.vel, when: now + step.dt });
        }
        return true;
      }

      if (meta && meta.family === 'bass') {
        const bassSeq = [
          { m: 45, dt: 0.00, dur: 0.36, vel: 0.88 },
          { m: 52, dt: 0.24, dur: 0.32, vel: 0.80 },
          { m: 45, dt: 0.46, dur: 0.54, vel: 0.90 }
        ];
        for (const n of bassSeq) {
          this.playSoloNote(instId, n.m, { isMidi: true, velocity: n.vel, duration: n.dur, when: now + n.dt, role: 'bass' });
        }
        return true;
      }

      const notes = (instId === 'cello') ? [48, 55, 60] : [60, 64, 67, 72];
      for (let i = 0; i < notes.length; i++) {
        this.playSoloNote(instId, notes[i], {
          isMidi: true,
          velocity: 0.74 + i * 0.04,
          duration: i === notes.length - 1 ? 1.05 : 0.52,
          when: now + i * 0.105
        });
      }
      return true;
    }

    previewStemTimbre(stem = 'lead') {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + 0.015;
      if (stem === 'chord') {
        const notes = [57, 61, 64, 69];
        for (let i = 0; i < notes.length; i++) {
          this._playChordNote(notes[i], 0.72, 1.15, now + i * 0.055, this._improvBus);
        }
      } else if (stem === 'bass') {
        this._playBassNote(45, 0.88, 0.42, now, this._improvBus);
        this._playBassNote(52, 0.80, 0.36, now + 0.28, this._improvBus);
        this._playBassNote(45, 0.90, 0.55, now + 0.52, this._improvBus);
      } else if (stem === 'drums') {
        this._playDrumNote(36, 0.90, now, this._improvBus);
        this._playDrumNote(42, 0.56, now, this._improvBus);
        this._playDrumNote(42, 0.48, now + 0.16, this._improvBus);
        this._playDrumNote(38, 0.86, now + 0.32, this._improvBus);
        this._playDrumNote(46, 0.62, now + 0.48, this._improvBus);
        this._playDrumNote(36, 0.88, now + 0.64, this._improvBus);
        this._playDrumNote(42, 0.60, now + 0.64, this._improvBus);
      } else {
        this._playLeadNote(69, 0.82, 0.85, now, this._improvBus);
        this._playLeadNote(73, 0.78, 0.95, now + 0.16, this._improvBus);
        this._playLeadNote(76, 0.84, 1.15, now + 0.32, this._improvBus);
      }
    }

    _resolveInstrumentBank(instId, allowFallbackWhileLoading = false) {
      const direct = this._instrumentBuffers.get(instId);
      if (direct && direct.buffers.size > 0) {
        return { bank: direct, meta: INSTRUMENT_CATALOG[instId] || INSTRUMENT_CATALOG.piano };
      }
      // 新乐器正在下载/解码中且尚未确认失败：禁止用 fallback 替身或旧合成器冒充发声，静默等待真音色就绪
      const isFailed = instId === 'piano'
        ? this.pianoState === 'fallback'
        : this._instrumentFailed.has(instId);
      if (!allowFallbackWhileLoading && !isFailed && INSTRUMENT_CATALOG[instId] && INSTRUMENT_CATALOG[instId].kind !== 'synth') {
        if (this.ctx && !this._instrumentPromises.has(instId) && !(instId === 'piano' && this._pianoLoadPromise)) {
          this.ensureInstrumentLoaded(instId);
        }
        return { loading: true };
      }
      let cur = INSTRUMENT_CATALOG[instId] ? INSTRUMENT_CATALOG[instId].fallbackId : null;
      for (let hop = 0; hop < 3 && cur; hop++) {
        const bank = this._instrumentBuffers.get(cur);
        if (bank && bank.buffers.size > 0) {
          return { bank, meta: INSTRUMENT_CATALOG[cur] || INSTRUMENT_CATALOG.piano };
        }
        const meta = INSTRUMENT_CATALOG[cur];
        cur = meta ? meta.fallbackId : null;
      }
      return null;
    }

    _findNearestSampleInBank(bank, midi) {
      const list = bank.midis;
      if (!list || list.length === 0) return null;
      let bestMidi = list[0];
      let bestDiff = Math.abs(midi - bestMidi);
      for (let i = 1; i < list.length; i++) {
        const d = Math.abs(midi - list[i]);
        if (d < bestDiff) {
          bestDiff = d;
          bestMidi = list[i];
        }
      }
      const buffer = bank.buffers.get(bestMidi);
      return buffer ? { sampleMidi: bestMidi, buffer } : null;
    }

    _findNearestPianoSample(midi) {
      const bank = this._instrumentBuffers.get('piano');
      if (bank) return this._findNearestSampleInBank(bank, midi);
      const list = this._pianoSampleMidis;
      if (!list || list.length === 0) return null;
      let bestMidi = list[0];
      let bestDiff = Math.abs(midi - bestMidi);
      for (let i = 1; i < list.length; i++) {
        const d = Math.abs(midi - list[i]);
        if (d < bestDiff) { bestDiff = d; bestMidi = list[i]; }
      }
      const buffer = this._pianoBuffers.get(bestMidi);
      return buffer ? { sampleMidi: bestMidi, buffer } : null;
    }

    _playMelodicSampleNote(instId, role, midi, velocity, duration, when, dest) {
      if (!this.ctx || this._activeVoiceCount >= this._maxVoices) return false;
      const resolved = this._resolveInstrumentBank(instId, false);
      // 正在加载新采样时返回 true（由调用方直接跳过，不降级到旧合成器或原音色）
      if (resolved && resolved.loading) return true;
      if (!resolved || resolved.bank.kind !== 'melodic') return false;
      const match = this._findNearestSampleInBank(resolved.bank, midi);
      if (!match) return false;

      const ctx = this.ctx;
      const meta = resolved.meta;
      const isChord = role === 'chord';
      const isBass = role === 'bass';
      const isAudioResynth = this.mode === 'audio';
      const dur = clamp(duration, 0.06, 4.8);
      const vel = clamp(velocity, 0.08, 1.0);

      const src = ctx.createBufferSource();
      src.buffer = match.buffer;
      const rate = clamp(Math.pow(2, (midi - match.sampleMidi) / 12), 0.25, 4.0);
      src.playbackRate.setValueAtTime(rate, when);

      // 依乐器家族与力度动态塑形明暗滤波
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const velBright = Math.pow(vel, 0.85);
      const minCut = isBass ? (meta.brightMin || 900) : (isChord ? Math.min(2000, meta.brightMin || 1800) : (meta.brightMin || 2400));
      const maxCut = isBass
        ? (meta.brightMax || 3800)
        : (isChord ? Math.min(isAudioResynth ? 4200 : 6400, meta.brightMax || 8000) : (isAudioResynth ? 6800 : (meta.brightMax || 13500)));
      filter.frequency.setValueAtTime(lerp(minCut, maxCut, velBright), when);
      filter.Q.value = isBass ? 0.8 : 0.65;

      // 依乐器家族定制包络与音量标定（拨弦瞬间清脆、弓弦柔和起弓、低音紧实利落）
      const env = ctx.createGain();
      const baseGain = isBass ? (meta.gainBass || 0.78) : (isChord ? (meta.gainChord || 0.44) : (meta.gainLead || 0.82));
      const resynthScale = isAudioResynth ? 0.84 : 1.0;
      const velCurve = Math.pow(vel, isChord ? 1.24 : (isBass ? 1.08 : 1.14));
      const peakGain = clamp(velCurve * baseGain * resynthScale, 0.03, isBass ? 0.94 : (isChord ? 0.50 : 0.92));

      const attack = meta.attack || 0.004;
      const pitchFactor = clamp((84 - midi) / 42, 0, 1);
      const relHi = meta.relHigh || 0.24;
      const relLo = meta.relLow || 0.48;
      const release = isBass
        ? lerp(relHi, relLo, pitchFactor)
        : (isChord ? lerp(relHi + 0.08, relLo + 0.14, pitchFactor) : lerp(relHi, relLo, pitchFactor));

      const maxSamplePlaySec = Math.max(0.16, match.buffer.duration / rate - 0.025);
      const padHold = isChord ? 0.12 : (isBass ? 0.02 : 0.05);
      const holdEnd = Math.min(when + dur + padHold, when + Math.max(0.06, maxSamplePlaySec - release));
      const stopAt = Math.min(when + maxSamplePlaySec, holdEnd + release + 0.025);

      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peakGain, when + attack);
      if (holdEnd > when + attack + 0.004) {
        env.gain.setValueAtTime(peakGain, holdEnd);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, Math.max(holdEnd + 0.035, stopAt - 0.012));

      let panner = null;
      if (typeof ctx.createStereoPanner === 'function' && !isBass) {
        panner = ctx.createStereoPanner();
        const spread = meta.panSpread || 0.28;
        const panVal = clamp((midi - 60) / 36, -1, 1) * (isChord ? spread * 0.85 : spread);
        panner.pan.setValueAtTime(panVal, when);
      }

      // 依乐器家族精确控制厅堂混响送出量（弦乐/钢琴丰润、贝斯极克制防低频浑浊）
      let revTap = null;
      const revLevel = meta.reverb != null ? meta.reverb : 0.22;
      if (this._reverbSend && revLevel > 0.02) {
        revTap = ctx.createGain();
        revTap.gain.value = clamp(revLevel / 0.27, 0.15, 1.35);
      }

      src.connect(filter);
      filter.connect(env);
      const tailOut = panner || env;
      if (panner) env.connect(panner);
      tailOut.connect(dest);
      if (revTap && this._reverbSend) {
        tailOut.connect(revTap);
        revTap.connect(this._reverbSend);
      }

      // 保留 168×<radio> 示波琴手划波形共振塑形互动彩蛋
      let shapeOsc = null;
      let shapeGain = null;
      if (role === 'lead' && this.isCustomWave && this._customPeriodicWave && this._activeVoiceCount < this._maxVoices - 8) {
        shapeOsc = ctx.createOscillator();
        shapeOsc.setPeriodicWave(this._customPeriodicWave);
        shapeOsc.frequency.setValueAtTime(midiToFreq(midi), when);
        shapeGain = ctx.createGain();
        shapeGain.gain.setValueAtTime(0.0001, when);
        shapeGain.gain.linearRampToValueAtTime(peakGain * 0.16, when + 0.012);
        shapeGain.gain.exponentialRampToValueAtTime(0.0001, Math.min(stopAt, when + Math.min(dur, 0.85) + 0.18));
        shapeOsc.connect(shapeGain);
        shapeGain.connect(dest);
      }

      this._activeVoiceCount++;
      const voiceStem = (role === 'lead' || role === 'chord' || role === 'bass') ? role : null;
      const unregister = this._registerMidiVoice((now) => {
        env.gain.cancelScheduledValues(now);
        if (when > now + 0.002) {
          // 尚未起音的未来 lookahead 音符直接压零并立即停止，零泄音
          env.gain.setValueAtTime(0.0001, now);
          try { src.stop(when); } catch (_) {}
          try { if (shapeOsc) shapeOsc.stop(when); } catch (_) {}
        } else {
          env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
          env.gain.linearRampToValueAtTime(0.0001, now + 0.016);
          const cutAt = now + 0.020;
          try { src.stop(cutAt); } catch (_) {}
          try { if (shapeOsc) shapeOsc.stop(cutAt); } catch (_) {}
        }
      }, voiceStem, dest === this._improvBus);

      src.onended = () => {
        this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
        if (unregister) unregister();
        try { src.disconnect(); } catch (_) {}
        try { filter.disconnect(); } catch (_) {}
        try { env.disconnect(); } catch (_) {}
        try { if (panner) panner.disconnect(); } catch (_) {}
        try { if (revTap) revTap.disconnect(); } catch (_) {}
        try { if (shapeOsc) shapeOsc.disconnect(); } catch (_) {}
        try { if (shapeGain) shapeGain.disconnect(); } catch (_) {}
      };

      src.start(when);
      src.stop(stopAt);
      if (shapeOsc) {
        shapeOsc.start(when);
        shapeOsc.stop(stopAt);
      }
      return true;
    }

    _playPianoSampleNote(midi, velocity, duration, when, dest, role) {
      return this._playMelodicSampleNote('piano', role || 'lead', midi, velocity, duration, when, dest);
    }

    _playRealDrumNote(kitId, midi, velocity, when, dest) {
      if (!this.ctx || this._activeVoiceCount >= this._maxVoices) return false;
      const resolved = this._resolveInstrumentBank(kitId, false);
      if (resolved && resolved.loading) return true;
      if (!resolved || resolved.bank.kind !== 'drums') return false;
      const map = resolved.bank.buffers;

      // GM 标准打击乐音高映射至 12 个真实录音室鼓件 + 立体声鼓组物理摆位
      let piece = 'closedhat';
      let panVal = 0;
      let gainScale = 0.72;
      let revScale = 0.28;

      if (midi === 35 || midi === 36) {
        piece = 'kick'; panVal = 0; gainScale = 0.96; revScale = 0.14;
      } else if (midi === 38 || midi === 40) {
        piece = 'snare'; panVal = -0.10; gainScale = 0.84; revScale = 0.36;
      } else if (midi === 37) {
        piece = 'rim'; panVal = -0.16; gainScale = 0.72; revScale = 0.30;
      } else if (midi === 39) {
        piece = 'clap'; panVal = 0.12; gainScale = 0.74; revScale = 0.34;
      } else if (midi === 42 || midi === 44) {
        piece = 'closedhat'; panVal = -0.26; gainScale = 0.56; revScale = 0.22;
      } else if (midi === 46) {
        piece = 'openhat'; panVal = -0.26; gainScale = 0.54; revScale = 0.32;
      } else if (midi === 49 || midi === 52 || midi === 55 || midi === 57) {
        piece = 'crash'; panVal = 0.30; gainScale = 0.62; revScale = 0.44;
      } else if (midi === 51 || midi === 53 || midi === 59) {
        piece = 'ride'; panVal = 0.28; gainScale = 0.56; revScale = 0.34;
      } else if (midi === 41 || midi === 43) {
        piece = 'tom1'; panVal = 0.24; gainScale = 0.80; revScale = 0.30;
      } else if (midi === 45 || midi === 47) {
        piece = 'tom2'; panVal = 0.06; gainScale = 0.78; revScale = 0.30;
      } else if (midi === 48 || midi === 50) {
        piece = 'tom3'; panVal = -0.18; gainScale = 0.78; revScale = 0.30;
      } else if (midi === 56 || midi >= 60) {
        piece = 'cowbell'; panVal = 0.18; gainScale = 0.52; revScale = 0.26;
      }

      const buffer = map.get(piece) || map.get('closedhat');
      if (!buffer) return false;

      // 专业鼓组物理闭镲止音（Hi-Hat Choke Group）：闭镲敲下即利落截断前一声开镲
      if (piece === 'closedhat' && this._activeOpenHatCancel) {
        try { this._activeOpenHatCancel(when); } catch (_) {}
        this._activeOpenHatCancel = null;
      }

      const ctx = this.ctx;
      const vel = clamp(velocity, 0.10, 1.0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      // 极微小拟真微调（±1.5% 避开连续踩镲/军鼓“机关枪感”）
      const humanRate = (piece === 'closedhat' || piece === 'snare') ? (0.988 + Math.random() * 0.024) : 1.0;
      src.playbackRate.setValueAtTime(humanRate, when);

      const env = ctx.createGain();
      const peak = clamp(Math.pow(vel, 1.12) * gainScale, 0.05, 1.05);
      env.gain.setValueAtTime(peak, when);

      let panner = null;
      if (typeof ctx.createStereoPanner === 'function' && Math.abs(panVal) > 0.01) {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panVal, when);
      }

      let revTap = null;
      if (this._reverbSend && revScale > 0.05) {
        revTap = ctx.createGain();
        revTap.gain.value = revScale;
      }

      src.connect(env);
      const outNode = panner || env;
      if (panner) env.connect(panner);
      outNode.connect(dest);
      if (revTap && this._reverbSend) {
        outNode.connect(revTap);
        revTap.connect(this._reverbSend);
      }

      const chokeFn = (atTime) => {
        env.gain.cancelScheduledValues(atTime);
        if (when > atTime + 0.002) {
          env.gain.setValueAtTime(0.0001, atTime);
          try { src.stop(when); } catch (_) {}
        } else {
          env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), atTime);
          env.gain.linearRampToValueAtTime(0.0001, atTime + 0.016);
          try { src.stop(atTime + 0.020); } catch (_) {}
        }
      };
      if (piece === 'openhat') {
        this._activeOpenHatCancel = chokeFn;
      }

      this._activeVoiceCount++;
      const unregister = dest === this._improvBus
        ? null
        : this._registerMidiVoice((now) => chokeFn(now), 'drums');

      src.onended = () => {
        this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
        if (this._activeOpenHatCancel === chokeFn) this._activeOpenHatCancel = null;
        if (unregister) unregister();
        try { src.disconnect(); } catch (_) {}
        try { env.disconnect(); } catch (_) {}
        try { if (panner) panner.disconnect(); } catch (_) {}
        try { if (revTap) revTap.disconnect(); } catch (_) {}
      };

      src.start(when);
      return true;
    }

    setCustomRadioWave(samples24) {
      if (!samples24) {
        this.resetCustomRadioWave();
        return;
      }

      const dft = computeWaveDFT(samples24);
      this._customWaveCoeffs = dft;
      this.isCustomWave = dft.hasEnergy;

      if (this.ctx) {
        this._customPeriodicWave = this.ctx.createPeriodicWave(dft.real, dft.imag, {
          disableNormalization: false
        });
        this._hotSwapActiveLeadWaves();
      }
    }

    resetCustomRadioWave() {
      this._customWaveCoeffs = null;
      this._customPeriodicWave = null;
      this.isCustomWave = false;
      this._hotSwapActiveLeadWaves();
    }

    _hotSwapActiveLeadWaves() {
      if (!this.ctx) return;
      const wave = this._getCurrentLeadWave();
      if (!wave) return;

      for (const osc of this._activeLeadNodes) {
        try {
          osc.setPeriodicWave(wave);
        } catch (_) {}
      }
    }

    _getCurrentLeadWave() {
      if (this.isCustomWave && this._customPeriodicWave) {
        return this._customPeriodicWave;
      }
      if (this.mode === 'midi' && this.mixRatio >= 0.55 && this._chipLeadWave) {
        return this._chipLeadWave;
      }
      return this._defaultLeadWave;
    }

    // ------------------------------------------------------------------------
    // 和声对齐即兴加花弹奏
    // ------------------------------------------------------------------------

    _detectPentatonicRoot() {
      let bestRoot = 0; // 默认 C 大调 / A 小调五声音阶
      let bestScore = 0.001;
      for (let root = 0; root < 12; root++) {
        let score = 0;
        for (let k = 0; k < MAJOR_PENTATONIC.length; k++) {
          score += this._keyChromaAccum[(root + MAJOR_PENTATONIC[k]) % 12];
        }
        // 给根音与五度微小加权，增强调性稳定度
        score += 0.15 * this._keyChromaAccum[root] + 0.1 * this._keyChromaAccum[(root + 7) % 12];
        if (score > bestScore) {
          bestScore = score;
          bestRoot = root;
        }
      }
      return bestRoot;
    }

    triggerImprovisation(stem = 'lead', index0to11 = 0, intensity = 0.85) {
      const ctx = this.ensureContext();
      if (!ctx) return null;

      const s = STEM_KEYS.includes(stem) ? stem : 'lead';
      const idx = clamp(Math.round(Number(index0to11) || 0), 0, 11);
      const vel = clamp(Number(intensity) || 0.85, 0.15, 1.0);
      const now = ctx.currentTime + 0.004;

      const root = (this._detectPentatonicRoot() + (this.transposeSemitones || 0) + 12) % 12;
      const oct = Math.floor(idx / 5);
      const deg = idx % 5;
      const semi = MAJOR_PENTATONIC[deg];

      let playedMidi = 60;
      if (s === 'lead') {
        playedMidi = clamp(60 + root + oct * 12 + semi, 52, 92);
        this._playLeadNote(playedMidi, vel, 0.34, now, this._improvBus);
        this._midiChromaBoost[playedMidi % 12] = Math.max(this._midiChromaBoost[playedMidi % 12], vel);
      } else if (s === 'chord') {
        const base = clamp(48 + root + Math.floor(idx / 6) * 12 + semi, 48, 69);
        const thirdOrFifth = base + MAJOR_PENTATONIC[(deg + 2) % 5] - semi + (deg + 2 >= 5 ? 12 : 0);
        const top = base + 12;
        playedMidi = base;
        this._playChordNote(base, vel * 0.72, 0.62, now, this._improvBus);
        this._playChordNote(clamp(thirdOrFifth, 52, 84), vel * 0.58, 0.62, now + 0.014, this._improvBus);
        this._playChordNote(clamp(top, 55, 86), vel * 0.5, 0.62, now + 0.028, this._improvBus);
        this._midiChromaBoost[base % 12] = Math.max(this._midiChromaBoost[base % 12], vel);
      } else if (s === 'bass') {
        playedMidi = clamp(36 + root + (idx >= 5 ? 12 : 0) + semi, 33, 55);
        this._playBassNote(playedMidi, vel, 0.42, now, this._improvBus);
        // 放歌合奏时叠加高八度清脆挑弦泛音（Slap / Octave Pop），确保贝斯即兴穿透伴奏低频清晰可辨
        if (this.playing) {
          const popMidi = clamp(playedMidi + 12, 48, 72);
          this._playBassNote(popMidi, clamp(vel * 0.72, 0.25, 0.95), 0.22, now + 0.006, this._improvBus);
        }
        this._midiChromaBoost[playedMidi % 12] = Math.max(this._midiChromaBoost[playedMidi % 12], vel);
      } else {
        // 12 键打击乐套装
        const drumMap = [36, 35, 38, 37, 42, 46, 41, 45, 48, 39, 49, 56];
        playedMidi = drumMap[idx];
        this._playDrumNote(playedMidi, vel, now, this._improvBus);
        if (idx <= 1) this._kickOnset = Math.max(this._kickOnset, vel);
        else if (idx === 2 || idx === 3 || idx === 9) this._snareOnset = Math.max(this._snareOnset, vel);
        else this._hihatOnset = Math.max(this._hihatOnset, vel * 0.85);
      }

      this._synthEnvEnergy[s] = Math.min(1, Math.max(this._synthEnvEnergy[s], vel * 0.95));
      return { stem: s, midi: playedMidi, hz: midiToFreq(playedMidi) };
    }

    // ------------------------------------------------------------------------
    // 内部音源与 MIDI 前瞻调度器
    // ------------------------------------------------------------------------

    _startAudioSource(offsetSec, sessionId, startAtCtxTime) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this._audioBuffer;
      src.loop = this.loop;
      src.loopStart = 0;
      src.loopEnd = this._audioBuffer.duration;

      // 每源独立防爆音门控（8ms 极速淡入）
      const gate = ctx.createGain();
      const now = Number.isFinite(startAtCtxTime) ? startAtCtxTime : ctx.currentTime;
      gate.gain.setValueAtTime(0.0001, now);
      gate.gain.linearRampToValueAtTime(1.0, now + 0.008);

      src.connect(gate);
      gate.connect(this._sourceAnalysisNode);
      for (const stem of STEM_KEYS) {
        gate.connect(this._audioFilters[stem]);
      }

      src.onended = () => {
        if (sessionId !== this._playSessionId) return;
        if (!this.loop) {
          this.playing = false;
          this._pauseOffset = this.duration;
          this._stopMidiScheduler();
          this._fadeOutActiveMidiVoices();
          this._emitEnded();
        }
      };

      const safeOffset = clamp(offsetSec, 0, Math.max(0, this.duration - 0.01));
      src.start(now, safeOffset);

      this._currentSource = src;
      this._currentSourceGate = gate;
    }

    _findNoteIndexAt(sec) {
      const notes = this._score ? this._score.notes : [];
      let lo = 0;
      let hi = notes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (notes[mid].time < sec) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    _startMidiScheduler(offsetSec, sessionId) {
      this._nextNoteIndex = this._findNoteIndexAt(offsetSec);
      this._scheduleMidiChunk(sessionId);
      this._midiTimerId = setInterval(() => {
        this._scheduleMidiChunk(sessionId);
      }, 25);
    }

    _scheduleMidiChunk(sessionId) {
      if (!this.playing || sessionId !== this._playSessionId || !this.ctx || !this._score) return;

      const ctx = this.ctx;
      const notes = this._score.notes;
      const lookahead = 0.125;
      const now = ctx.currentTime;
      const songNow = now - this._startCtxTime;

      if (songNow >= this.duration) {
        if (this.loop) {
          const cycles = Math.floor(songNow / this.duration);
          this._startCtxTime += cycles * this.duration;
          this._nextNoteIndex = 0;
        } else {
          this.playing = false;
          this._pauseOffset = this.duration;
          this._stopMidiScheduler();
          this._emitEnded();
          return;
        }
      }

      const horizonSong = (now + lookahead) - this._startCtxTime;

      while (this._nextNoteIndex < notes.length) {
        const n = notes[this._nextNoteIndex];
        if (n.time > horizonSong) break;
        this._nextNoteIndex++;

        const when = this._startCtxTime + n.time;
        if (when < now - 0.05) continue; // 跳过因标签页挂起积压的过期音符

        const playAt = Math.max(now + 0.002, when);
        this._dispatchSynthNote(n.stem, n.midi, n.velocity, n.duration, playAt);
      }

      // 如果接近乐曲末尾且开启循环，提前衔接下一轮开头的音符，做到无缝循环
      if (this.loop && horizonSong >= this.duration && this._nextNoteIndex >= notes.length) {
        this._startCtxTime += this.duration;
        this._nextNoteIndex = 0;
      }
    }

    _stopMidiScheduler() {
      if (this._midiTimerId !== null) {
        clearInterval(this._midiTimerId);
        this._midiTimerId = null;
      }
    }

    _teardownPlayback(resetResynth) {
      this._playSessionId++;
      this.playing = false;
      this._stopMidiScheduler();

      if (this._currentSource) {
        const src = this._currentSource;
        const gate = this._currentSourceGate;
        this._currentSource = null;
        this._currentSourceGate = null;
        src.onended = null;

        try {
          if (this.ctx && gate) {
            const now = this.ctx.currentTime;
            gate.gain.cancelScheduledValues(now);
            gate.gain.setValueAtTime(Math.max(0.0001, gate.gain.value), now);
            gate.gain.linearRampToValueAtTime(0.0001, now + 0.015);
            src.stop(now + 0.018);
            setTimeout(() => {
              try { src.disconnect(); } catch (_) {}
              try { gate.disconnect(); } catch (_) {}
            }, 40);
          } else {
            src.stop();
            src.disconnect();
          }
        } catch (_) {}
      }

      this._fadeOutActiveMidiVoices();
    }

    _registerMidiVoice(cancelFn, stem = null, improvOnly = false) {
      if (!improvOnly) {
        this._activeMidiVoices.add(cancelFn);
      }
      const bucket = stem && this._activeStemVoices && this._activeStemVoices[stem] ? this._activeStemVoices[stem] : null;
      if (bucket) bucket.add(cancelFn);
      return () => {
        if (!improvOnly) this._activeMidiVoices.delete(cancelFn);
        if (bucket) bucket.delete(cancelFn);
      };
    }

    _fadeOutStemVoices(stem) {
      const bucket = stem && this._activeStemVoices && this._activeStemVoices[stem] ? this._activeStemVoices[stem] : null;
      if (!this.ctx || !bucket || bucket.size === 0) {
        if (bucket) bucket.clear();
        return;
      }
      const now = this.ctx.currentTime;
      for (const cancelFn of Array.from(bucket)) {
        try {
          cancelFn(now);
        } catch (_) {}
        this._activeMidiVoices.delete(cancelFn);
      }
      bucket.clear();
    }

    _fadeOutActiveMidiVoices() {
      if (!this.ctx || this._activeMidiVoices.size === 0) {
        this._activeMidiVoices.clear();
        if (this._activeStemVoices) {
          for (const s of STEM_KEYS) this._activeStemVoices[s].clear();
        }
        return;
      }
      const now = this.ctx.currentTime;
      for (const cancelFn of Array.from(this._activeMidiVoices)) {
        try {
          cancelFn(now);
        } catch (_) {}
      }
      this._activeMidiVoices.clear();
      if (this._activeStemVoices) {
        for (const s of STEM_KEYS) this._activeStemVoices[s].clear();
      }
    }

    // ------------------------------------------------------------------------
    // 零素材 Web Audio 四声部高品质表单合成器
    // ------------------------------------------------------------------------

    _dispatchSynthNote(stem, midi, velocity, duration, when) {
      const targetBus = this._synthStemGains[stem];
      if (!targetBus) return;

      // 0% 原曲模式下直接跳过合成发声（0 额外音频节点开销、100% 忠实原曲）
      if (this.mode === 'audio' && this.mixRatio <= 0.02) {
        if (stem === 'lead') {
          this._activeMidiLeadMidi = midi;
          this._activeMidiLeadAt = when;
        }
        return;
      }

      // 即使该声部静音或音量为 0，也跳过发声不浪费复音配额
      if (this.stemMuted[stem] || (this.stemVolumes[stem] != null && this.stemVolumes[stem] <= 0.001)) return;

      const shift = stem === 'drums' ? 0 : (this.transposeSemitones || 0);
      const effMidi = shift ? clamp(midi + shift, 21, 108) : midi;

      if (stem === 'lead') {
        this._playLeadNote(effMidi, velocity, duration, when, targetBus);
        this._activeMidiLeadMidi = effMidi;
        this._activeMidiLeadAt = when;
      } else if (stem === 'chord') {
        this._playChordNote(effMidi, velocity, duration, when, targetBus);
      } else if (stem === 'bass') {
        this._playBassNote(effMidi, velocity, duration, when, targetBus);
      } else if (stem === 'drums') {
        this._playDrumNote(midi, velocity, when, targetBus);
      }

      // 同步视觉包络与色度辅助
      const envBoost = clamp(velocity, 0.2, 1);
      this._synthEnvEnergy[stem] = Math.min(1, Math.max(this._synthEnvEnergy[stem], envBoost));
      if (stem !== 'drums') {
        const pc = ((effMidi % 12) + 12) % 12;
        this._midiChromaBoost[pc] = Math.min(1, Math.max(this._midiChromaBoost[pc], envBoost * 0.9));
      } else {
        if (midi === 35 || midi === 36) this._kickOnset = Math.max(this._kickOnset, envBoost);
        else if (midi === 37 || midi === 38 || midi === 39 || midi === 40) {
          this._snareOnset = Math.max(this._snareOnset, envBoost);
        } else {
          this._hihatOnset = Math.max(this._hihatOnset, envBoost * 0.85);
        }
      }
    }

    _playLeadNote(midi, velocity, duration, when, dest) {
      if (!this.ctx || this._activeVoiceCount >= this._maxVoices) return;
      const chip = this.mode === 'midi' ? this.mixRatio : 0.0;
      const timbre = this.stemTimbre.lead;
      if (chip < 0.60) {
        if (timbre !== 'synth' && INSTRUMENT_CATALOG[timbre] && INSTRUMENT_CATALOG[timbre].kind === 'melodic') {
          if (this._playMelodicSampleNote(timbre, 'lead', midi, velocity, duration, when, dest)) return;
        }
      }
      const ctx = this.ctx;
      const isAudioResynth = this.mode === 'audio';
      const freq = midiToFreq(midi);
      const dur = clamp(duration, 0.05, 4.0);

      const osc = ctx.createOscillator();
      const wave = this._getCurrentLeadWave();
      if (wave) osc.setPeriodicWave(wave);
      else osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);

      // 温暖模式下添加微失谐正弦泛音层，增强绒锤电钢/八音盒立体温润感
      let osc2 = null;
      if ((isAudioResynth || chip < 0.72) && this._activeVoiceCount < this._maxVoices - 6) {
        osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq, when);
        osc2.detune.setValueAtTime(isAudioResynth ? 4 : 6, when);
      }

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';

      const env = ctx.createGain();
      let attack;
      let release;
      let peakGain;
      let sustainGain;
      let decayEnd;

      if (isAudioResynth) {
        // 音频重演：温暖绒锤电钢 / 八音盒拨弦包络，彻底消灭 3kHz~5kHz 刺耳蜂鸣
        // 即使切换自定义单选框尖锐波形，仍受 2150Hz -> 820Hz 柔化低通保护，始终悦耳
        const startCut = clamp(2150 + (velocity - 0.65) * 260, 1950, 2280);
        filter.frequency.setValueAtTime(startCut, when);
        filter.frequency.exponentialRampToValueAtTime(820, when + 0.18);
        filter.Q.value = 0.85;

        attack = 0.009;
        release = 0.20;
        peakGain = clamp(velocity * 0.25, 0.025, 0.28);
        sustainGain = peakGain * 0.26;
        decayEnd = when + Math.max(attack + 0.02, Math.min(dur, attack + 0.16));
      } else {
        const baseCut = lerp(2400, 6200, chip) + velocity * 1500;
        filter.frequency.setValueAtTime(Math.min(10500, baseCut * 1.35), when);
        filter.frequency.exponentialRampToValueAtTime(Math.max(420, baseCut * 0.72), when + Math.min(0.28, dur));
        filter.Q.value = lerp(1.05, 2.2, chip);

        attack = lerp(0.016, 0.004, chip);
        release = lerp(0.18, 0.045, chip);
        peakGain = clamp(velocity * 0.26, 0.02, 0.30);
        sustainGain = peakGain * lerp(0.65, 0.50, chip);
        decayEnd = when + Math.max(attack + 0.015, Math.min(dur, attack + 0.12));
      }

      const holdEnd = Math.max(decayEnd, when + dur);
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peakGain, when + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0005, sustainGain), decayEnd);
      if (holdEnd > decayEnd + 0.002) {
        env.gain.setValueAtTime(Math.max(0.0005, sustainGain), holdEnd);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, holdEnd + release);

      osc.connect(filter);
      if (osc2) {
        const subMix = ctx.createGain();
        subMix.gain.value = isAudioResynth ? 0.24 : lerp(0.32, 0.05, chip);
        osc2.connect(subMix);
        subMix.connect(filter);
      }
      filter.connect(env);
      env.connect(dest);
      if (this._delaySend) env.connect(this._delaySend);

      const stopAt = holdEnd + release + 0.025;
      this._activeVoiceCount++;
      this._activeLeadNodes.add(osc);
      const unregister = dest === this._improvBus
        ? null
        : this._registerMidiVoice((now) => {
            env.gain.cancelScheduledValues(now);
            if (when > now + 0.002) {
              env.gain.setValueAtTime(0.0001, now);
              try { osc.stop(when); } catch (_) {}
              try { if (osc2) osc2.stop(when); } catch (_) {}
            } else {
              env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
              env.gain.linearRampToValueAtTime(0.0001, now + 0.016);
              const cutAt = now + 0.020;
              try { osc.stop(cutAt); } catch (_) {}
              try { if (osc2) osc2.stop(cutAt); } catch (_) {}
            }
          }, 'lead');

      osc.onended = () => {
        this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
        this._activeLeadNodes.delete(osc);
        if (unregister) unregister();
        try { osc.disconnect(); } catch (_) {}
        try { if (osc2) osc2.disconnect(); } catch (_) {}
        try { filter.disconnect(); } catch (_) {}
        try { env.disconnect(); } catch (_) {}
      };

      osc.start(when);
      osc.stop(stopAt);
      if (osc2) {
        osc2.start(when);
        osc2.stop(stopAt);
      }
    }

    _playChordNote(midi, velocity, duration, when, dest) {
      if (!this.ctx || this._activeVoiceCount >= this._maxVoices) return;
      const chip = this.mode === 'midi' ? this.mixRatio : 0.0;
      const timbre = this.stemTimbre.chord;
      if (chip < 0.60) {
        if (timbre !== 'synth' && INSTRUMENT_CATALOG[timbre] && INSTRUMENT_CATALOG[timbre].kind === 'melodic') {
          if (this._playMelodicSampleNote(timbre, 'chord', midi, velocity, duration, when, dest)) return;
        }
      }
      const ctx = this.ctx;
      const isAudioResynth = this.mode === 'audio';
      const freq = midiToFreq(midi);
      const dur = clamp(duration, 0.08, 4.5);

      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = !isAudioResynth && chip > 0.65 ? 'square' : 'triangle';
      oscB.type = !isAudioResynth && chip > 0.65 ? 'triangle' : 'sine';
      oscA.frequency.setValueAtTime(freq, when);
      oscB.frequency.setValueAtTime(freq, when);
      oscA.detune.setValueAtTime(isAudioResynth ? -4 : lerp(-5, -2, chip), when);
      oscB.detune.setValueAtTime(isAudioResynth ? 4 : lerp(5, 2, chip), when);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      if (isAudioResynth) {
        // 音频重演和弦底垫：截止 <= 1500Hz、零共振尖峰，温暖托底不与主旋律打架
        filter.frequency.setValueAtTime(clamp(1220 + velocity * 380, 1150, 1500), when);
        filter.Q.value = 0.72;
      } else {
        filter.frequency.setValueAtTime(lerp(1800, 3600, chip) + velocity * 900, when);
        filter.Q.value = 0.9;
      }

      const env = ctx.createGain();
      const attack = isAudioResynth ? 0.045 : lerp(0.032, 0.008, chip);
      const release = isAudioResynth ? 0.28 : lerp(0.24, 0.08, chip);
      const peak = isAudioResynth
        ? clamp(velocity * 0.095, 0.014, 0.11)
        : clamp(velocity * 0.135, 0.015, 0.16);
      const sustain = peak * (isAudioResynth ? 0.64 : 0.62);
      const decayEnd = when + Math.max(attack + 0.02, Math.min(dur, attack + 0.18));
      const holdEnd = Math.max(decayEnd, when + dur);

      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0004, sustain), decayEnd);
      if (holdEnd > decayEnd + 0.002) {
        env.gain.setValueAtTime(Math.max(0.0004, sustain), holdEnd);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, holdEnd + release);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(env);
      env.connect(dest);
      if (this._delaySend) env.connect(this._delaySend);

      const stopAt = holdEnd + release + 0.025;
      this._activeVoiceCount++;
      const unregister = dest === this._improvBus
        ? null
        : this._registerMidiVoice((now) => {
            env.gain.cancelScheduledValues(now);
            if (when > now + 0.002) {
              env.gain.setValueAtTime(0.0001, now);
              try { oscA.stop(when); } catch (_) {}
              try { oscB.stop(when); } catch (_) {}
            } else {
              env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
              env.gain.linearRampToValueAtTime(0.0001, now + 0.016);
              const cutAt = now + 0.020;
              try { oscA.stop(cutAt); } catch (_) {}
              try { oscB.stop(cutAt); } catch (_) {}
            }
          }, 'chord');
      oscA.onended = () => {
        this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
        if (unregister) unregister();
        try { oscA.disconnect(); } catch (_) {}
        try { oscB.disconnect(); } catch (_) {}
        try { filter.disconnect(); } catch (_) {}
        try { env.disconnect(); } catch (_) {}
      };

      oscA.start(when);
      oscB.start(when);
      oscA.stop(stopAt);
      oscB.stop(stopAt);
    }

    _playBassNote(midi, velocity, duration, when, dest) {
      if (!this.ctx || this._activeVoiceCount >= this._maxVoices) return;
      const chip = this.mode === 'midi' ? this.mixRatio : 0.12;
      const timbre = this.stemTimbre.bass;
      if (chip < 0.60) {
        if (timbre !== 'synth' && INSTRUMENT_CATALOG[timbre] && INSTRUMENT_CATALOG[timbre].kind === 'melodic') {
          if (this._playMelodicSampleNote(timbre, 'bass', clamp(midi, 26, 64), velocity, duration, when, dest)) return;
        }
      }
      const ctx = this.ctx;
      const freq = midiToFreq(clamp(midi, 26, 62));
      const dur = clamp(duration, 0.06, 3.2);

      const oscMain = ctx.createOscillator();
      const oscSub = ctx.createOscillator();
      oscMain.type = chip > 0.6 ? 'sawtooth' : 'triangle';
      oscSub.type = 'sine';
      oscMain.frequency.setValueAtTime(freq, when);
      oscSub.frequency.setValueAtTime(freq * 0.5, when);

      const subGain = ctx.createGain();
      subGain.gain.value = lerp(0.55, 0.28, chip);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lerp(560, 1400, chip) + velocity * 320, when);
      filter.frequency.exponentialRampToValueAtTime(lerp(240, 480, chip), when + Math.min(0.18, dur));
      filter.Q.value = lerp(1.2, 2.5, chip);

      const env = ctx.createGain();
      const attack = 0.008;
      const release = lerp(0.11, 0.045, chip);
      const peak = clamp(velocity * 0.34, 0.03, 0.38);

      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.72), when + Math.min(dur, 0.14));
      env.gain.setValueAtTime(Math.max(0.001, peak * 0.72), when + dur);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur + release);

      oscMain.connect(filter);
      oscSub.connect(subGain);
      subGain.connect(filter);
      filter.connect(env);
      env.connect(dest);

      const stopAt = when + dur + release + 0.02;
      this._activeVoiceCount++;
      const unregister = dest === this._improvBus
        ? null
        : this._registerMidiVoice((now) => {
            env.gain.cancelScheduledValues(now);
            if (when > now + 0.002) {
              env.gain.setValueAtTime(0.0001, now);
              try { oscMain.stop(when); } catch (_) {}
              try { oscSub.stop(when); } catch (_) {}
            } else {
              env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
              env.gain.linearRampToValueAtTime(0.0001, now + 0.016);
              const cutAt = now + 0.020;
              try { oscMain.stop(cutAt); } catch (_) {}
              try { oscSub.stop(cutAt); } catch (_) {}
            }
          }, 'bass');
      oscMain.onended = () => {
        this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
        if (unregister) unregister();
        try { oscMain.disconnect(); } catch (_) {}
        try { oscSub.disconnect(); } catch (_) {}
        try { subGain.disconnect(); } catch (_) {}
        try { filter.disconnect(); } catch (_) {}
        try { env.disconnect(); } catch (_) {}
      };

      oscMain.start(when);
      oscSub.start(when);
      oscMain.stop(stopAt);
      oscSub.stop(stopAt);
    }

    _playDrumNote(midi, velocity, when, dest) {
      if (!this.ctx || this._activeVoiceCount >= this._maxVoices) return;
      const chip = this.mode === 'midi' ? this.mixRatio : 0.15;
      const timbre = this.stemTimbre.drums;
      if (chip < 0.60) {
        if (timbre !== 'synth' && INSTRUMENT_CATALOG[timbre] && INSTRUMENT_CATALOG[timbre].kind === 'drums') {
          if (this._playRealDrumNote(timbre, midi, velocity, when, dest)) return;
        }
      }
      const ctx = this.ctx;
      const vel = clamp(velocity, 0.12, 1.0);

      // 1) 底鼓 Kick (35, 36)
      if (midi === 35 || midi === 36) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = chip > 0.75 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(lerp(155, 210, chip), when);
        osc.frequency.exponentialRampToValueAtTime(46, when + lerp(0.075, 0.048, chip));

        const dur = lerp(0.24, 0.14, chip);
        env.gain.setValueAtTime(0.0001, when);
        env.gain.linearRampToValueAtTime(vel * 0.56, when + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

        osc.connect(env);
        env.connect(dest);
        this._activeVoiceCount++;
        osc.onended = () => {
          this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
          try { osc.disconnect(); env.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + dur + 0.02);
        return;
      }

      // 2) 军鼓 / 边击 / 拍手 (37, 38, 39, 40)
      if (midi === 37 || midi === 38 || midi === 39 || midi === 40) {
        const isClap = midi === 39;
        const isRim = midi === 37;

        // 噪声响弦层
        if (this._noiseBuffer) {
          const noise = ctx.createBufferSource();
          noise.buffer = this._noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = isClap ? 1350 : (isRim ? 2600 : 1950);
          bp.Q.value = isClap ? 1.2 : 0.85;

          const nEnv = ctx.createGain();
          const nDur = isRim ? 0.06 : lerp(0.17, 0.11, chip);
          nEnv.gain.setValueAtTime(0.0001, when);
          if (isClap) {
            nEnv.gain.linearRampToValueAtTime(vel * 0.30, when + 0.003);
            nEnv.gain.linearRampToValueAtTime(vel * 0.08, when + 0.011);
            nEnv.gain.linearRampToValueAtTime(vel * 0.34, when + 0.018);
            nEnv.gain.exponentialRampToValueAtTime(0.0001, when + nDur + 0.04);
          } else {
            nEnv.gain.linearRampToValueAtTime(vel * 0.34, when + 0.003);
            nEnv.gain.exponentialRampToValueAtTime(0.0001, when + nDur);
          }

          noise.connect(bp);
          bp.connect(nEnv);
          nEnv.connect(dest);
          this._activeVoiceCount++;
          noise.onended = () => {
            this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
            try { noise.disconnect(); bp.disconnect(); nEnv.disconnect(); } catch (_) {}
          };
          noise.start(when, Math.random() * 0.5, nDur + 0.06);
        }

        // 腔体共振层
        if (!isClap) {
          const body = ctx.createOscillator();
          const bEnv = ctx.createGain();
          body.type = 'triangle';
          body.frequency.setValueAtTime(isRim ? 420 : 215, when);
          body.frequency.exponentialRampToValueAtTime(isRim ? 260 : 128, when + 0.055);
          bEnv.gain.setValueAtTime(vel * 0.28, when);
          bEnv.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
          body.connect(bEnv);
          bEnv.connect(dest);
          body.onended = () => {
            try { body.disconnect(); bEnv.disconnect(); } catch (_) {}
          };
          body.start(when);
          body.stop(when + 0.11);
        }
        return;
      }

      // 3) 桶鼓 Toms (41, 43, 45, 47, 48, 50)
      if (midi === 41 || midi === 43 || midi === 45 || midi === 47 || midi === 48 || midi === 50) {
        const tomFreq = 92 + (midi - 41) * 14;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(tomFreq * 1.45, when);
        osc.frequency.exponentialRampToValueAtTime(tomFreq, when + 0.09);
        env.gain.setValueAtTime(0.0001, when);
        env.gain.linearRampToValueAtTime(vel * 0.42, when + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
        osc.connect(env);
        env.connect(dest);
        this._activeVoiceCount++;
        osc.onended = () => {
          this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
          try { osc.disconnect(); env.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.24);
        return;
      }

      // 4) 踩镲 / 吊镲 / 打击钟铃 (42, 44, 46, 49, 51 等)
      const isOpenOrCrash = midi === 46 || midi === 49 || midi === 51 || midi === 52 || midi === 55 || midi === 57;
      const isBell = midi === 56 || midi >= 60;

      if (isBell) {
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const env = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(midi === 56 ? 560 : midiToFreq(clamp(midi + 12, 60, 96)), when);
        bp.type = 'bandpass';
        bp.frequency.value = 1800;
        bp.Q.value = 3.0;
        env.gain.setValueAtTime(vel * 0.22, when);
        env.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
        osc.connect(bp);
        bp.connect(env);
        env.connect(dest);
        osc.onended = () => {
          try { osc.disconnect(); bp.disconnect(); env.disconnect(); } catch (_) {}
        };
        osc.start(when);
        osc.stop(when + 0.16);
        return;
      }

      if (this._noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = isOpenOrCrash ? 6200 : 7800;

        const env = ctx.createGain();
        const dur = isOpenOrCrash ? lerp(0.32, 0.22, chip) : lerp(0.055, 0.038, chip);
        env.gain.setValueAtTime(0.0001, when);
        env.gain.linearRampToValueAtTime(vel * (isOpenOrCrash ? 0.22 : 0.19), when + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

        noise.connect(hp);
        hp.connect(env);
        env.connect(dest);
        this._activeVoiceCount++;
        noise.onended = () => {
          this._activeVoiceCount = Math.max(0, this._activeVoiceCount - 1);
          try { noise.disconnect(); hp.disconnect(); env.disconnect(); } catch (_) {}
        };
        noise.start(when, Math.random() * 0.6, dur + 0.03);
      }
    }

    // ------------------------------------------------------------------------
    // 频谱、Chroma、波形、瞬态分析辅助函数
    // ------------------------------------------------------------------------

    _readTimeDomainFloat(analyser, targetFloat) {
      if (!analyser) {
        targetFloat.fill(0);
        return;
      }
      if (typeof analyser.getFloatTimeDomainData === 'function') {
        analyser.getFloatTimeDomainData(targetFloat);
      } else {
        analyser.getByteTimeDomainData(this._timeBytesTmp);
        const len = Math.min(targetFloat.length, this._timeBytesTmp.length);
        for (let i = 0; i < len; i++) {
          targetFloat[i] = (this._timeBytesTmp[i] - 128) / 128;
        }
      }
    }

    _readAnalyserRMS(analyser, scale = 2.6) {
      if (!analyser) return 0;
      const buf = this._stemTimeBuf;
      const n = Math.min(buf.length, analyser.fftSize);
      if (typeof analyser.getFloatTimeDomainData === 'function') {
        analyser.getFloatTimeDomainData(buf);
      } else {
        const tmp = this._timeBytesTmp;
        analyser.getByteTimeDomainData(tmp);
        for (let i = 0; i < n; i++) buf[i] = (tmp[i] - 128) / 128;
      }
      let sum = 0;
      for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
      return clamp(Math.sqrt(sum / n) * scale, 0, 1);
    }

    _computeBandEnergyFromFFT(freqBytes, sampleRate, loHz, hiHz) {
      const binCount = freqBytes.length;
      const hzPerBin = sampleRate / (binCount * 2);
      const b0 = clamp(Math.floor(loHz / hzPerBin), 1, binCount - 1);
      const b1 = clamp(Math.ceil(hiHz / hzPerBin), b0 + 1, binCount);
      let sum = 0;
      for (let i = b0; i < b1; i++) {
        sum += freqBytes[i] / 255;
      }
      return clamp(sum / Math.max(1, b1 - b0), 0, 1);
    }

    _computeChroma12(freqBytes, sampleRate, outChroma) {
      const accum = new Float32Array(12);
      const binCount = freqBytes.length;
      const hzPerBin = sampleRate / (binCount * 2);
      const minBin = Math.max(2, Math.floor(65 / hzPerBin));
      const maxBin = Math.min(binCount - 1, Math.ceil(2050 / hzPerBin));

      for (let b = minBin; b <= maxBin; b++) {
        const mag = freqBytes[b] / 255;
        if (mag < 0.06) continue;
        const freq = b * hzPerBin;
        const midiF = freqToMidi(freq);
        const nearest = Math.round(midiF);
        const dist = Math.abs(midiF - nearest);
        const weight = Math.max(0, 1 - dist * 1.6);
        const pc = ((nearest % 12) + 12) % 12;
        accum[pc] += mag * mag * weight;
      }

      let maxVal = 0.001;
      for (let i = 0; i < 12; i++) {
        accum[i] = Math.sqrt(accum[i]);
        if (accum[i] > maxVal) maxVal = accum[i];
      }

      const normFloor = Math.max(0.28, maxVal);
      for (let i = 0; i < 12; i++) {
        const raw = clamp(accum[i] / normFloor, 0, 1);
        outChroma[i] = clamp(outChroma[i] * 0.55 + raw * 0.45, 0, 1);
      }
    }

    _extractWaveform24(timeFloat, sampleRate, pitchHz, pitchConfidence) {
      const N = timeFloat.length;
      // 寻找上升沿过零点，使 24 列单选框呈现稳定可读的波形
      let start = 0;
      let bestSlope = -1;
      const searchEnd = Math.min(N - 420, 768);
      for (let i = 1; i < searchEnd; i++) {
        if (timeFloat[i - 1] <= 0 && timeFloat[i] > 0) {
          const slope = timeFloat[i] - timeFloat[i - 1];
          if (slope > bestSlope) {
            bestSlope = slope;
            start = i;
            if (slope > 0.03) break;
          }
        }
      }

      // 主频清晰时自适应对齐 ~1.5 周期，否则默认 384 采样窗
      let span = 384;
      if (pitchConfidence > 0.35 && pitchHz >= 75 && pitchHz <= 1100) {
        span = clamp(Math.round((sampleRate / pitchHz) * 1.5), 96, 640);
      }
      if (start + span >= N) {
        start = Math.max(0, N - span - 1);
      }

      let peak = 0.05;
      for (let i = 0; i < 24; i++) {
        const idx = Math.min(N - 1, Math.floor(start + (i / 23) * span));
        const a = Math.abs(timeFloat[idx]);
        if (a > peak) peak = a;
      }
      const gain = peak > 0.08 ? Math.min(2.4, 0.88 / peak) : 1.0;

      for (let i = 0; i < 24; i++) {
        const idx = Math.min(N - 1, Math.floor(start + (i / 23) * span));
        const target = clamp(timeFloat[idx] * gain, -1, 1);
        this._waveform24[i] = clamp(lerp(this._waveform24[i], target, 0.62), -1, 1);
      }
    }

    _updateAudioBpm(nowMs) {
      this._kickTimes.push(nowMs);
      if (this._kickTimes.length > 14) this._kickTimes.shift();
      if (this._kickTimes.length < 4) return;

      const intervals = [];
      for (let i = 1; i < this._kickTimes.length; i++) {
        let dt = (this._kickTimes[i] - this._kickTimes[i - 1]) / 1000;
        if (dt < 0.18 || dt > 2.2) continue;
        while (dt < 0.33) dt *= 2;
        while (dt > 0.98) dt *= 0.5;
        intervals.push(dt);
      }
      if (intervals.length < 3) return;
      intervals.sort((a, b) => a - b);
      const median = intervals[intervals.length >> 1];
      const estBpm = clamp(60 / median, 60, 185);
      this.bpm = Math.round(lerp(this.bpm, estBpm, 0.14));
    }

    _getCurrentSection(currentTime) {
      if (!this._score || !Array.isArray(this._score.sections) || this._score.sections.length === 0) {
        return {
          label: this.mode === 'idle' ? '待命 · 准备就绪' : '演奏 · 进行中',
          mood: 'calm'
        };
      }
      const secs = this._score.sections;
      for (let i = 0; i < secs.length; i++) {
        if (currentTime >= secs[i].start && currentTime <= secs[i].end) {
          return { label: secs[i].label, mood: secs[i].mood };
        }
      }
      const last = secs[secs.length - 1];
      return { label: last.label, mood: last.mood };
    }

    // ------------------------------------------------------------------------
    // 统一 60fps 分析帧采样接口 sampleFrame(nowMs)
    // ------------------------------------------------------------------------

    sampleFrame(nowMs) {
      const now = Number.isFinite(nowMs)
        ? nowMs
        : (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const dt = this._lastFrameMs > 0 ? clamp((now - this._lastFrameMs) / 1000, 0.001, 0.1) : 1 / 60;
      this._lastFrameMs = now;

      const decayFast = Math.exp(-dt * 11.5);
      const decayMed = Math.exp(-dt * 6.5);
      const decaySlow = Math.exp(-dt * 1.2);

      // 衰减瞬态与合成包络
      this._kickOnset *= decayFast;
      this._snareOnset *= decayFast;
      this._hihatOnset *= Math.exp(-dt * 14.0);
      for (const stem of STEM_KEYS) {
        this._synthEnvEnergy[stem] *= decayMed;
      }
      for (let i = 0; i < 12; i++) {
        this._midiChromaBoost[i] *= decayMed;
        this._keyChromaAccum[i] =
          this._keyChromaBase[i] + (this._keyChromaAccum[i] - this._keyChromaBase[i]) * decaySlow;
      }

      const currentTime = this.getCurrentTime();
      const progress = this.duration > 0 ? clamp(currentTime / this.duration, 0, 1) : 0;

      // 当 AudioContext 可用时，无论播放或暂停即兴，均实时采样分析器
      if (this.ctx && this._graphReady && this._fullAnalyser) {
        const sr = this.ctx.sampleRate;

        // 1) 输出端 24 频段对数频谱 + 三频段能量 + 24点波形
        this._fullAnalyser.getByteFrequencyData(this._freqBytesOut);
        this._readTimeDomainFloat(this._fullAnalyser, this._timeFloatOut);

        if (this._binRanges24) {
          for (let i = 0; i < 24; i++) {
            const [b0, b1] = this._binRanges24[i];
            let sum = 0;
            let peak = 0;
            for (let b = b0; b < b1; b++) {
              const v = this._freqBytesOut[b] / 255;
              sum += v;
              if (v > peak) peak = v;
            }
            const avg = sum / Math.max(1, b1 - b0);
            const tilt = 0.88 + 0.42 * (i / 23);
            const val = clamp((avg * 0.55 + peak * 0.45) * tilt, 0, 1);
            const prev = this._spectrum24[i];
            const alpha = val > prev ? 0.58 : 0.22;
            this._spectrum24[i] = clamp(lerp(prev, val, alpha), 0, 1);
          }
        }

        const rawBass = this._readAnalyserRMS(this._bassAnalyser, 2.7);
        const rawMid = this._readAnalyserRMS(this._midAnalyser, 3.0);
        const rawHigh = this._readAnalyserRMS(this._highAnalyser, 3.6);
        this._bassSmooth = clamp(lerp(this._bassSmooth, rawBass, rawBass > this._bassSmooth ? 0.52 : 0.22), 0, 1);
        this._midSmooth = clamp(lerp(this._midSmooth, rawMid, rawMid > this._midSmooth ? 0.52 : 0.22), 0, 1);
        this._highSmooth = clamp(lerp(this._highSmooth, rawHigh, rawHigh > this._highSmooth ? 0.52 : 0.22), 0, 1);
        const rawEnergy = clamp(this._bassSmooth * 0.38 + this._midSmooth * 0.40 + this._highSmooth * 0.22, 0, 1);
        this._energySmooth = clamp(lerp(this._energySmooth, rawEnergy, 0.38), 0, 1);

        // 2) 分析源选择：audio 模式在纯原曲阶段分析原曲频谱；mixRatio > 0.5 时平滑切换至重演输出并融合离线扒谱特征
        const useSource = this.mode === 'audio' && this.playing && this._sourceAnalyser;
        const resynthBlend = this.mode === 'audio' ? clamp((this.mixRatio - 0.5) / 0.5, 0, 1) : 0;
        const trackFreqBytes = useSource && resynthBlend < 0.7 ? this._freqBytesSrc : this._freqBytesOut;
        const trackTimeFloat = useSource && resynthBlend < 0.7 ? this._timeFloatSrc : this._timeFloatOut;

        if (useSource) {
          this._sourceAnalyser.getByteFrequencyData(this._freqBytesSrc);
          this._readTimeDomainFloat(this._sourceAnalyser, this._timeFloatSrc);
        }

        // Chroma 12 半音能量（纯表单重演时柔和融合离线扒谱和声与主旋律色度，复选框灯阵清晰跟手）
        this._computeChroma12(trackFreqBytes, sr, this._chroma12);
        for (let i = 0; i < 12; i++) {
          const boost = this._midiChromaBoost[i];
          if (this.mode === 'audio' && this.mixRatio > 0.5) {
            const fused = Math.max(this._chroma12[i] * (1 - resynthBlend * 0.35), boost);
            this._chroma12[i] = clamp(lerp(this._chroma12[i], fused, 0.55 + resynthBlend * 0.4), 0, 1);
          } else if (boost > this._chroma12[i]) {
            this._chroma12[i] = clamp(boost, 0, 1);
          }
          this._keyChromaAccum[i] += this._chroma12[i] * dt * 2.2;
        }

        // NSDF 主频追踪（MIDI 模式及 audio 模式 mixRatio > 0.5 时平滑融合扒谱活跃主音）
        const pitch = detectPitchNSDF(trackTimeFloat, sr, this._pitchScratch);
        const hasRecentScoreLead =
          this.playing && this.ctx.currentTime - this._activeMidiLeadAt < 0.75;

        if (this.mode === 'midi' && hasRecentScoreLead) {
          // MIDI 模式下结合真实发声主音与实时 FFT，主频追踪又稳又准
          const targetHz = midiToFreq(this._activeMidiLeadMidi);
          const targetMidi = this._activeMidiLeadMidi;
          this._pitchHz = this._pitchHz > 0 ? lerp(this._pitchHz, targetHz, 0.45) : targetHz;
          this._pitchMidi = lerp(this._pitchMidi, targetMidi, 0.45);
          this._pitchConfidence = clamp(Math.max(pitch.confidence, 0.82), 0, 1);
        } else if (this.mode === 'audio' && this.mixRatio > 0.5 && hasRecentScoreLead) {
          // 纯表单重演时平滑融合扒谱主音与实时频谱，单选框示波琴清晰跟手不乱抖
          const leadHz = midiToFreq(this._activeMidiLeadMidi);
          const leadMidi = this._activeMidiLeadMidi;
          const liveValid = pitch.confidence > 0.36 && pitch.hz > 0;
          const fusedMidi = liveValid ? lerp(pitch.midi, leadMidi, 0.45 + resynthBlend * 0.55) : leadMidi;
          const fusedHz = liveValid ? lerp(pitch.hz, leadHz, 0.45 + resynthBlend * 0.55) : leadHz;
          this._pitchHz = this._pitchHz > 0 ? lerp(this._pitchHz, fusedHz, 0.46) : fusedHz;
          this._pitchMidi = lerp(this._pitchMidi, fusedMidi, 0.46);
          this._pitchConfidence = clamp(Math.max(pitch.confidence, lerp(0.68, 0.88, resynthBlend)), 0, 1);
        } else if (pitch.confidence > 0.36 && pitch.hz > 0) {
          this._pitchHz = this._pitchHz > 0 ? lerp(this._pitchHz, pitch.hz, 0.38) : pitch.hz;
          this._pitchMidi = lerp(this._pitchMidi, pitch.midi, 0.38);
          this._pitchConfidence = lerp(this._pitchConfidence, pitch.confidence, 0.42);
        } else {
          this._pitchConfidence *= decayMed;
          if (this._pitchConfidence < 0.02) this._pitchConfidence = 0;
        }
        this._pitchNorm = clamp((this._pitchMidi - 36) / 48, 0, 1);

        // 24 点相位锁定波形
        this._extractWaveform24(this._timeFloatOut, sr, this._pitchHz, this._pitchConfidence);

        // 3) 音频模式原曲实时谱通量瞬态检测（mixRatio <= 0.55 时提供原曲视觉鼓点指示；高重演比由离线扒谱鼓组驱动）
        if (useSource && this.mixRatio <= 0.55) {
          const kE = this._computeBandEnergyFromFFT(this._freqBytesSrc, sr, 42, 135);
          const sE =
            this._computeBandEnergyFromFFT(this._freqBytesSrc, sr, 180, 420) * 0.45 +
            this._computeBandEnergyFromFFT(this._freqBytesSrc, sr, 1300, 3400) * 0.55;
          const hE = this._computeBandEnergyFromFFT(this._freqBytesSrc, sr, 5500, 13500);

          const kFlux = Math.max(0, kE - this._prevKickE);
          const sFlux = Math.max(0, sE - this._prevSnareE);
          const hFlux = Math.max(0, hE - this._prevHatE);
          this._prevKickE = kE;
          this._prevSnareE = sE;
          this._prevHatE = hE;

          this._avgKickFlux = lerp(this._avgKickFlux, kFlux, 0.08);
          this._avgSnareFlux = lerp(this._avgSnareFlux, sFlux, 0.08);
          this._avgHatFlux = lerp(this._avgHatFlux, hFlux, 0.08);

          const dryVisWeight = clamp(1 - this.mixRatio * 1.1, 0.35, 1.0);
          if (kFlux > this._avgKickFlux * 1.55 + 0.032 && kE > 0.24 && this._kickOnset < 0.45) {
            this._kickOnset = Math.max(this._kickOnset, clamp((0.65 + kFlux * 2.4) * dryVisWeight, 0.45, 1.0));
            if (!this._score || !this._score.bpm) {
              this._updateAudioBpm(now);
            }
          }
          if (sFlux > this._avgSnareFlux * 1.65 + 0.028 && sE > 0.18 && this._snareOnset < 0.45) {
            this._snareOnset = Math.max(this._snareOnset, clamp((0.60 + sFlux * 2.6) * dryVisWeight, 0.40, 1.0));
          }
          if (hFlux > this._avgHatFlux * 1.55 + 0.022 && hE > 0.12 && this._hihatOnset < 0.5) {
            this._hihatOnset = Math.max(this._hihatOnset, clamp((0.55 + hFlux * 2.8) * dryVisWeight, 0.35, 1.0));
          }
        }

        // 4) 四声部实时独立能量 stemEnergy（按当前分轨音量缩放，静音或 0% 归零）
        for (const stem of STEM_KEYS) {
          let e = 0;
          const sVol = clamp(Number.isFinite(this.stemVolumes[stem]) ? this.stemVolumes[stem] : 1.0, 0, 1.5);
          const visVol = clamp(sVol, 0, 1.35);
          const off = this.stemMuted[stem] || sVol <= 0.001;
          if (this.mode === 'audio') {
            const dryW = Math.cos(this.mixRatio * Math.PI * 0.5);
            const wetW = Math.sin(this.mixRatio * Math.PI * 0.5);
            const scale = stem === 'drums' ? 3.8 : (stem === 'lead' ? 3.2 : 2.8);
            const audioE = off ? 0 : this._readAnalyserRMS(this._audioStemAnalysers[stem], scale);
            const synthE = off ? 0 : this._synthEnvEnergy[stem] * visVol;
            e = clamp(audioE * dryW + synthE * wetW, 0, 1);
            // 即兴加花在干声模式或暂停状态下也同步点亮对应声部能量
            if ((!this.playing || this.mixRatio <= 0.02) && !off && this._synthEnvEnergy[stem] * visVol > e) {
              e = clamp(this._synthEnvEnergy[stem] * visVol, 0, 1);
            }
          } else {
            e = off ? 0 : clamp(this._synthEnvEnergy[stem] * visVol, 0, 1);
          }
          const prev = this._stemEnergyOut[stem];
          this._stemEnergyOut[stem] = clamp(lerp(prev, e, e > prev ? 0.58 : 0.25), 0, 1);
        }
      } else {
        // 无 AudioContext（待命或单元测试态）平滑归零
        this._bassSmooth *= decayMed;
        this._midSmooth *= decayMed;
        this._highSmooth *= decayMed;
        this._energySmooth *= decayMed;
        this._pitchConfidence *= decayMed;
        for (let i = 0; i < 24; i++) {
          this._spectrum24[i] *= decayMed;
          this._waveform24[i] *= decayMed;
        }
        for (let i = 0; i < 12; i++) this._chroma12[i] *= decayMed;
        for (const stem of STEM_KEYS) this._stemEnergyOut[stem] *= decayMed;
      }

      // 5) 节拍脉冲 beatPulse
      let beatPulse = 0;
      if (this.playing) {
        const beatSec = 60 / clamp(this.bpm || 120, 40, 240);
        const phase = (currentTime % beatSec) / beatSec;
        const gridPulse = Math.pow(1 - phase, 3.2);
        beatPulse =
          this.mode === 'audio'
            ? clamp(Math.max(this._kickOnset, gridPulse * 0.55 * (0.4 + this._energySmooth)), 0, 1)
            : clamp(Math.max(this._kickOnset * 0.95, gridPulse * 0.85), 0, 1);
      } else {
        beatPulse = clamp(this._kickOnset, 0, 1);
      }
      this._lastBeatPulse = clamp(lerp(this._lastBeatPulse, beatPulse, beatPulse > this._lastBeatPulse ? 0.72 : 0.25), 0, 1);

      const secInfo = this._getCurrentSection(currentTime);

      // 填充并返回统一无 NaN 帧对象
      const out = this._frameOut;
      out.playing = this.playing;
      out.mode = this.mode;
      out.title = this.title;
      out.subtitle = this.subtitle;
      out.currentTime = Number.isFinite(currentTime) ? currentTime : 0;
      out.duration = Number.isFinite(this.duration) ? this.duration : 0;
      out.progress = clamp(progress, 0, 1);
      out.bpm = clamp(this.bpm || 120, 40, 240);
      out.beatPulse = clamp(this._lastBeatPulse, 0, 1);
      out.bass = clamp(this._bassSmooth, 0, 1);
      out.mid = clamp(this._midSmooth, 0, 1);
      out.high = clamp(this._highSmooth, 0, 1);
      out.energy = clamp(this._energySmooth, 0, 1);
      out.kickOnset = clamp(this._kickOnset, 0, 1);
      out.snareOnset = clamp(this._snareOnset, 0, 1);
      out.hihatOnset = clamp(this._hihatOnset, 0, 1);
      out.pitchNorm = clamp(this._pitchNorm, 0, 1);
      out.pitchHz = Number.isFinite(this._pitchHz) && this._pitchHz >= 0 ? this._pitchHz : 0;
      out.pitchMidi = clamp(this._pitchMidi, 0, 127);
      out.pitchConfidence = clamp(this._pitchConfidence, 0, 1);
      out.stemMuted.lead = this.stemMuted.lead;
      out.stemMuted.chord = this.stemMuted.chord;
      out.stemMuted.bass = this.stemMuted.bass;
      out.stemMuted.drums = this.stemMuted.drums;
      out.stemVolumes.lead = this.stemVolumes.lead;
      out.stemVolumes.chord = this.stemVolumes.chord;
      out.stemVolumes.bass = this.stemVolumes.bass;
      out.stemVolumes.drums = this.stemVolumes.drums;
      out.mixRatio = clamp(this.mixRatio, 0, 1);
      out.sectionLabel = secInfo.label;
      out.sectionMood = secInfo.mood;
      out.isCustomWave = this.isCustomWave;
      out.djActive = this.djActive;
      out.pianoState = this.pianoState;
      out.pianoSource = this.pianoSource;
      out.pianoLoadedCount = this.pianoLoadedCount;
      out.pianoTotalCount = this.pianoTotalCount;
      out.stemTimbre.lead = this.stemTimbre.lead;
      out.stemTimbre.chord = this.stemTimbre.chord;
      out.stemTimbre.bass = this.stemTimbre.bass;
      out.stemTimbre.drums = this.stemTimbre.drums;

      return out;
    }

    // ------------------------------------------------------------------------
    // 黑胶压盘极速纯内存真实采样混音器：0.2s 级将当前《视乐》18 套真乐器合奏压制成 44.1kHz 物理沟槽母带
    // ------------------------------------------------------------------------
    async renderVinylMasterPCM(options = {}) {
      const SEC_PER_TURN = 1.8;
      const MIN_TURNS = 18;
      const MAX_TURNS = 334; // 最长支持 601.2s (~10 分钟) 整首长曲 LP 密纹压盘
      const startOffsetSec = Math.max(0, Number(options.startOffsetSec) || 0);
      const rawSongRemain = Math.max(4, (Number(this.duration) || 32.4) - startOffsetSec);
      const wantFull = options.durationSec == null || options.durationSec === 'full';
      const requestedSec = wantFull
        ? (rawSongRemain + 1.4)
        : Number(options.durationSec);
      const targetTurns = clamp(Math.ceil((requestedSec || 32.4) / SEC_PER_TURN), MIN_TURNS, MAX_TURNS);
      const targetDurationSec = Number((targetTurns * SEC_PER_TURN).toFixed(3));
      // 4 分钟内全 CD 44.1kHz；超长 4~10 分钟自适应 32kHz（16kHz 带宽高于真实模拟黑胶，且内存减半适配移动端）
      const sampleRate = Math.round(
        Number(options.sampleRate) || (targetDurationSec > 240 ? 32000 : 44100)
      );
      const totalSamples = Math.floor(targetDurationSec * sampleRate);
      const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
      const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

      if (onProgress) onProgress(5, '正在准备真实乐器采样库…');
      this.ensureContext();
      await this.ensureEnsembleReady(1800);
      if (onProgress) onProgress(12, `正在合成 ${targetTurns} 圈密纹 LP 母带…`);
      await yieldFrame();

      const dryBuf = new Float32Array(totalSamples);
      const revInBuf = new Float32Array(totalSamples);
      const headPad = 0.08;
      let scheduledNoteCount = 0;

      // 从任意单/双声道 AudioBuffer 获取混缩后的单声道 Float32Array 缓存（零重复分配）
      const monoCache = new WeakMap();
      const getMonoData = (ab) => {
        if (!ab) return null;
        let arr = monoCache.get(ab);
        if (arr) return arr;
        const len = ab.length;
        const c0 = ab.getChannelData(0);
        if (ab.numberOfChannels <= 1) {
          arr = c0;
        } else {
          const c1 = ab.getChannelData(1);
          arr = new Float32Array(len);
          for (let i = 0; i < len; i++) arr[i] = (c0[i] + c1[i]) * 0.5;
        }
        monoCache.set(ab, arr);
        return arr;
      };

      // 将单颗真实多点采样精准移调、按采样率换算、加包络与明暗低通混入母带
      const mixSampleBuffer = (ab, pitchRate, startSec, durSec, peakGain, attackSec, releaseSec, cutoffHz, revSendAmt) => {
        const src = getMonoData(ab);
        if (!src || src.length < 2) return;
        const srRatio = (ab.sampleRate || 44100) / sampleRate;
        const step = clamp(pitchRate * srRatio, 0.18, 5.0);
        const startIdx = Math.floor(startSec * sampleRate);
        if (startIdx >= totalSamples) return;

        const maxSrcOut = Math.floor((src.length - 2) / step);
        const attackN = Math.max(1, Math.floor(attackSec * sampleRate));
        const holdN = Math.max(attackN + 1, Math.floor((durSec + 0.06) * sampleRate));
        const relN = Math.max(64, Math.floor(releaseSec * sampleRate));
        const totalN = Math.min(maxSrcOut, holdN + relN, totalSamples - startIdx);
        if (totalN <= 0) return;

        // 一阶低通系数模拟乐器家族与力度明暗度
        const fc = clamp(cutoffHz || 8500, 350, sampleRate * 0.45);
        const alpha = clamp((2 * Math.PI * fc) / (2 * Math.PI * fc + sampleRate), 0.04, 0.99);
        let lp = 0;
        let pos = 0;
        const revScale = clamp(revSendAmt || 0, 0, 1.0);

        for (let i = 0; i < totalN; i++) {
          const p0 = pos | 0;
          const frac = pos - p0;
          const raw = src[p0] + (src[p0 + 1] - src[p0]) * frac;
          pos += step;
          lp += (raw - lp) * alpha;

          let env = 1.0;
          if (i < attackN) env = i / attackN;
          else if (i > holdN) {
            const u = (i - holdN) / relN;
            env = u >= 1 ? 0 : (1 - u) * (1 - u);
          }

          const out = lp * peakGain * env;
          const dst = startIdx + i;
          dryBuf[dst] += out;
          if (revScale > 0.01) revInBuf[dst] += out * revScale;
        }
      };

      // 8-bit / 旧版合成器对照离线合成
      const mixSynthNote = (stem, midi, vel, durSec, startSec, isChip) => {
        const startIdx = Math.floor(startSec * sampleRate);
        if (startIdx >= totalSamples) return;
        const freq = midiToFreq(midi);
        const lenN = Math.min(totalSamples - startIdx, Math.floor((clamp(durSec, 0.06, 2.4) + 0.16) * sampleRate));
        if (lenN <= 0) return;
        const attN = Math.max(8, Math.floor((isChip ? 0.005 : 0.012) * sampleRate));
        const gain = clamp(vel * (stem === 'chord' ? 0.14 : (stem === 'bass' ? 0.24 : 0.22)), 0.02, 0.28);
        const dPhi = (2 * Math.PI * freq) / sampleRate;
        let phi = 0;
        for (let i = 0; i < lenN; i++) {
          phi += dPhi;
          const s = isChip
            ? (((phi % (2 * Math.PI)) < Math.PI * 0.5 ? 1 : -1) * 0.65 + Math.sin(phi) * 0.35)
            : (Math.sin(phi) * 0.72 + Math.sin(phi * 2) * 0.20 + Math.sin(phi * 3) * 0.08);
          let env = i < attN ? (i / attN) : Math.exp(-((i - attN) / (lenN * 0.42)));
          const v = s * gain * env;
          dryBuf[startIdx + i] += v;
          if (stem !== 'bass') revInBuf[startIdx + i] += v * 0.18;
        }
      };

      const mixSynthDrum = (midi, vel, startSec) => {
        const startIdx = Math.floor(startSec * sampleRate);
        if (startIdx >= totalSamples) return;
        const isKick = midi === 35 || midi === 36;
        const isSnare = midi === 37 || midi === 38 || midi === 39 || midi === 40;
        const lenN = Math.min(totalSamples - startIdx, Math.floor((isKick ? 0.22 : (isSnare ? 0.16 : 0.08)) * sampleRate));
        let seed = ((startIdx * 1103515245 + 12345) >>> 0) || 1924;
        let phi = 0;
        for (let i = 0; i < lenN; i++) {
          const t = i / sampleRate;
          let v = 0;
          if (isKick) {
            const f = 145 * Math.exp(-t * 28) + 46;
            phi += (2 * Math.PI * f) / sampleRate;
            v = Math.sin(phi) * Math.exp(-t * 14) * vel * 0.55;
          } else {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const wn = (seed / 0xffffffff) * 2 - 1;
            const body = isSnare ? Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 24) * 0.45 : 0;
            v = (wn * Math.exp(-t * (isSnare ? 22 : 55)) * 0.42 + body) * vel * 0.48;
          }
          dryBuf[startIdx + i] += v;
        }
      };

      const scheduleOfflineNote = (n, when, weightScale) => {
        const stem = n.stem;
        const stemVol = clamp(Number.isFinite(this.stemVolumes[stem]) ? this.stemVolumes[stem] : 1.0, 0, 1.5);
        if (stemVol <= 0.001) return;
        const finalWeight = weightScale * stemVol;
        const shift = stem === 'drums' ? 0 : (this.transposeSemitones || 0);
        const midi = shift ? clamp(n.midi + shift, 21, 108) : n.midi;
        const vel = clamp(n.velocity, 0.08, 1.0);
        const dur = clamp(n.duration || 0.35, 0.06, 4.5);
        const timbre = this.stemTimbre[stem];
        const chip = this.mode === 'midi' ? this.mixRatio : 0.0;

        if (stem === 'drums') {
          if (chip < 0.65 && timbre !== 'synth') {
            const resolved = this._resolveInstrumentBank(timbre, true);
            if (resolved && resolved.bank && resolved.bank.kind === 'drums') {
              let piece = 'closedhat';
              let gScale = 0.68;
              let revAmt = 0.16;
              if (midi === 35 || midi === 36) { piece = 'kick'; gScale = 0.92; revAmt = 0.08; }
              else if (midi === 38 || midi === 40) { piece = 'snare'; gScale = 0.80; revAmt = 0.22; }
              else if (midi === 37) { piece = 'rim'; gScale = 0.68; revAmt = 0.18; }
              else if (midi === 39) { piece = 'clap'; gScale = 0.70; revAmt = 0.20; }
              else if (midi === 42 || midi === 44) { piece = 'closedhat'; gScale = 0.50; revAmt = 0.10; }
              else if (midi === 46) { piece = 'openhat'; gScale = 0.48; revAmt = 0.16; }
              else if (midi === 49 || midi === 52 || midi === 55 || midi === 57) { piece = 'crash'; gScale = 0.56; revAmt = 0.28; }
              else if (midi === 51 || midi === 53 || midi === 59) { piece = 'ride'; gScale = 0.52; revAmt = 0.20; }
              else if (midi === 41 || midi === 43) { piece = 'tom1'; gScale = 0.76; revAmt = 0.18; }
              else if (midi === 45 || midi === 47) { piece = 'tom2'; gScale = 0.74; revAmt = 0.18; }
              else if (midi === 48 || midi === 50) { piece = 'tom3'; gScale = 0.74; revAmt = 0.18; }
              else if (midi === 56 || midi >= 60) { piece = 'cowbell'; gScale = 0.48; revAmt = 0.14; }
              const dbuf = resolved.bank.buffers.get(piece) || resolved.bank.buffers.get('closedhat');
              if (dbuf) {
                const maxDur = piece === 'closedhat' ? 0.18 : (piece === 'openhat' ? 0.45 : dbuf.duration);
                mixSampleBuffer(dbuf, 1.0, when, maxDur, Math.pow(vel, 1.1) * gScale * finalWeight, 0.001, 0.12, 14500, revAmt);
                return;
              }
            }
          }
          mixSynthDrum(midi, clamp(vel * finalWeight, 0.02, 1.35), when);
          return;
        }

        // 旋律 / 和弦 / 低音声部
        if (chip < 0.60 && timbre !== 'synth') {
          const resolved = this._resolveInstrumentBank(timbre, true);
          if (resolved && resolved.bank && resolved.bank.kind === 'melodic') {
            const targetMidi = stem === 'bass' ? clamp(midi, 26, 64) : midi;
            const match = this._findNearestSampleInBank(resolved.bank, targetMidi);
            if (match && match.buffer) {
              const meta = resolved.meta;
              const isChord = stem === 'chord';
              const isBass = stem === 'bass';
              const rate = clamp(Math.pow(2, (targetMidi - match.sampleMidi) / 12), 0.25, 4.0);
              const baseGain = isBass ? (meta.gainBass || 0.78) : (isChord ? (meta.gainChord || 0.44) : (meta.gainLead || 0.82));
              const peakG = clamp(Math.pow(vel, isChord ? 1.24 : 1.12) * baseGain * finalWeight, 0.02, 1.18);
              const att = meta.attack || 0.004;
              const pitchFactor = clamp((84 - targetMidi) / 42, 0, 1);
              const rel = lerp(meta.relHigh || 0.24, meta.relLow || 0.48, pitchFactor);
              const minCut = isBass ? (meta.brightMin || 900) : (meta.brightMin || 2000);
              const maxCut = isBass ? (meta.brightMax || 3800) : (isChord ? Math.min(6400, meta.brightMax || 8000) : (meta.brightMax || 13000));
              const cutHz = lerp(minCut, maxCut, Math.pow(vel, 0.85));
              const revAmt = meta.reverb != null ? meta.reverb : 0.22;
              mixSampleBuffer(match.buffer, rate, when, dur + (isChord ? 0.12 : 0.04), peakG, att, rel, cutHz, revAmt);
              return;
            }
          }
        }
        mixSynthNote(stem, midi, clamp(vel * finalWeight, 0.02, 1.35), dur, when, chip >= 0.60);
      };

      if (this.mode === 'audio' && this._audioBuffer) {
        const dryWeight = Math.cos(this.mixRatio * Math.PI * 0.5);
        const wetWeight = Math.sin(this.mixRatio * Math.PI * 0.5);
        if (dryWeight > 0.01) {
          const src = getMonoData(this._audioBuffer);
          if (src && src.length > 2) {
            const srRatio = (this._audioBuffer.sampleRate || 44100) / sampleRate;
            const startSrc = Math.floor(startOffsetSec * (this._audioBuffer.sampleRate || 44100));
            const dstStart = Math.floor(headPad * sampleRate);
            const maxN = Math.min(totalSamples - dstStart, Math.floor((src.length - 2 - startSrc) / srRatio));
            let pos = Math.max(0, startSrc);
            for (let i = 0; i < maxN; i++) {
              const p0 = pos | 0;
              const frac = pos - p0;
              dryBuf[dstStart + i] += (src[p0] + (src[p0 + 1] - src[p0]) * frac) * dryWeight;
              pos += srRatio;
            }
          }
        }
        if (wetWeight > 0.01 && this._score && Array.isArray(this._score.notes)) {
          const notes = this._score.notes;
          for (let i = 0; i < notes.length; i++) {
            const n = notes[i];
            if (this.stemMuted[n.stem]) continue;
            const relT = n.time - startOffsetSec;
            if (relT < 0 || relT > targetDurationSec - headPad - 0.12) continue;
            scheduleOfflineNote(n, headPad + relT, wetWeight * 1.1);
            scheduledNoteCount++;
            if ((scheduledNoteCount & 511) === 0) {
              if (onProgress) onProgress(15 + Math.round((i / Math.max(1, notes.length)) * 55), `正在离线演奏声部音符（${scheduledNoteCount}）…`);
              await yieldFrame();
            }
          }
        }
      } else if (this._score && Array.isArray(this._score.notes)) {
        const notes = this._score.notes;
        const totalNotes = notes.length;
        for (let i = 0; i < totalNotes; i++) {
          const n = notes[i];
          if (this.stemMuted[n.stem]) continue;
          const relT = n.time - startOffsetSec;
          if (relT < 0 || relT > targetDurationSec - headPad - 0.12) continue;
          scheduleOfflineNote(n, headPad + relT, 1.0);
          scheduledNoteCount++;
          if ((scheduledNoteCount & 511) === 0) {
            if (onProgress) onProgress(15 + Math.round((i / Math.max(1, totalNotes)) * 55), `正在离线混缩乐团音符（${scheduledNoteCount} / ${totalNotes}）…`);
            await yieldFrame();
          }
        }
      }

      if (onProgress) onProgress(74, '正在渲染音乐厅空间混响与黑胶模拟母带…');
      await yieldFrame();

      // L1 缓存驻留 4 路环形梳状混响：零额外大数组分配、单遍原地混缩到 dryBuf（内存减半、长曲快 4 倍）
      const srScale = sampleRate / 44100;
      const d0 = Math.max(64, Math.round(1553 * srScale));
      const d1 = Math.max(64, Math.round(2111 * srScale));
      const d2 = Math.max(64, Math.round(2857 * srScale));
      const d3 = Math.max(64, Math.round(3691 * srScale));
      const c0 = new Float32Array(d0);
      const c1 = new Float32Array(d1);
      const c2 = new Float32Array(d2);
      const c3 = new Float32Array(d3);
      let p0 = 0, p1 = 0, p2 = 0, p3 = 0;
      let peak = 0;
      let sumSq = 0;

      const chunkSamples = Math.max(44100, sampleRate * 45);
      for (let base = 0; base < totalSamples; base += chunkSamples) {
        const end = Math.min(totalSamples, base + chunkSamples);
        for (let i = base; i < end; i++) {
          const rIn = revInBuf[i];
          const y0 = c0[p0]; c0[p0] = rIn + y0 * 0.46; if (++p0 >= d0) p0 = 0;
          const y1 = c1[p1]; c1[p1] = rIn + y1 * 0.43; if (++p1 >= d1) p1 = 0;
          const y2 = c2[p2]; c2[p2] = rIn + y2 * 0.39; if (++p2 >= d2) p2 = 0;
          const y3 = c3[p3]; c3[p3] = rIn + y3 * 0.35; if (++p3 >= d3) p3 = 0;
          const wet = (y0 + y1 + y2 + y3) * 0.25;
          const v = dryBuf[i] + wet * 0.28;
          dryBuf[i] = v;
          const av = Math.abs(v);
          if (av > peak) peak = av;
          sumSq += v * v;
        }
        if (end < totalSamples) {
          if (onProgress) onProgress(74 + Math.round((end / totalSamples) * 18), '正在渲染音乐厅空间混响…');
          await yieldFrame();
        }
      }

      // 专业黑胶母带原地峰值归一化与轻度模拟饱和，头尾平滑淡入淡出
      const normScale = peak > 0.002 ? Math.min(3.5, 0.88 / peak) : 1.0;
      const fadeInN = Math.floor(0.05 * sampleRate);
      const fadeOutN = Math.floor(0.85 * sampleRate);
      for (let i = 0; i < totalSamples; i++) {
        let env = 1.0;
        if (i < fadeInN) env = i / fadeInN;
        else if (i >= totalSamples - fadeOutN) env = (totalSamples - 1 - i) / fadeOutN;
        dryBuf[i] = Math.tanh(dryBuf[i] * normScale * 1.05) * env * 0.92;
      }

      if (onProgress) onProgress(96, '正在将完整母带刻入物理螺旋沟槽…');

      const ens = this.getEnsembleState();
      const activeNames = STEM_KEYS
        .filter((s) => ens.stems[s] && !ens.stems[s].muted)
        .map((s) => ens.stems[s].shortName);

      return {
        pcm: dryBuf,
        sampleRate,
        durationSec: targetDurationSec,
        turns: targetTurns,
        peak: Number(peak.toFixed(4)),
        rms: Number(Math.sqrt(sumSq / Math.max(1, totalSamples)).toFixed(4)),
        noteCount: scheduledNoteCount,
        title: this.title || '视乐交响母带',
        subtitle: this.subtitle || '',
        bpm: Math.round(this.bpm || 120),
        ensembleLabel: ens.label || '视乐真乐团',
        castSummary: activeNames.join(' + ') || '静默母盘',
        mixRatio: this.mixRatio,
        mode: this.mode
      };
    }

    dispose() {
      this._teardownPlayback(true);
      if (this.ctx && typeof this.ctx.close === 'function') {
        try { this.ctx.close().catch(() => {}); } catch (_) {}
      }
      this.ctx = null;
      this._graphReady = false;
    }
  }

  // 双端共用：按「本地离线秒开 + 16 大 GM 家族云端全谱 + 经典对照」动态填充乐器 <select>
  function populateInstrumentSelect(sel, opts) {
    if (!sel || typeof document === 'undefined') return;
    const stem = (opts && opts.stem) || 'solo';
    const includeOrig = Boolean(opts && opts.includeOrig);
    const prevVal = sel.value;
    sel.innerHTML = '';

    const LOCAL_ORDER = {
      lead:  ['piano', 'guitar_steel', 'violin', 'epiano', 'strings', 'cello'],
      chord: ['piano', 'guitar_steel', 'strings', 'epiano', 'violin', 'cello'],
      bass:  ['bass_finger', 'cello', 'piano', 'epiano', 'guitar_steel'],
      drums: ['drums_acoustic', 'drums_jazz'],
      solo:  ['piano', 'guitar_steel', 'epiano', 'strings', 'violin', 'cello', 'bass_finger', 'drums_acoustic', 'drums_jazz']
    };

    const localIds = (LOCAL_ORDER[stem] || LOCAL_ORDER.solo).filter((id) => INSTRUMENT_CATALOG[id]);
    if (localIds.length > 0) {
      const grpLocal = document.createElement('optgroup');
      grpLocal.label = `本地离线真乐器（${localIds.length}套 · 秒开）`;
      for (const id of localIds) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = INSTRUMENT_CATALOG[id].shortName;
        grpLocal.appendChild(opt);
      }
      sel.appendChild(grpLocal);
    }

    if (stem === 'drums' || stem === 'solo') {
      const drumCloud = CLOUD_DRUM_IDS.filter((id) => INSTRUMENT_CATALOG[id]);
      if (drumCloud.length > 0) {
        const grpDrums = document.createElement('optgroup');
        grpDrums.label = `云端 · 经典鼓机（${drumCloud.length}套）`;
        for (const id of drumCloud) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = INSTRUMENT_CATALOG[id].name;
          grpDrums.appendChild(opt);
        }
        sel.appendChild(grpDrums);
      }
    }

    if (stem !== 'drums') {
      const folkList = FOLK_IDS.filter((id) => INSTRUMENT_CATALOG[id]);
      if (folkList.length > 0) {
        const grpFolk = document.createElement('optgroup');
        grpFolk.label = `中国民乐实录（${folkList.length}套 · 秒开）`;
        for (const id of folkList) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = INSTRUMENT_CATALOG[id].shortName;
          grpFolk.appendChild(opt);
        }
        sel.appendChild(grpFolk);
      }

      const worldList = WORLD_STUDIO_IDS.filter((id) => INSTRUMENT_CATALOG[id]);
      if (worldList.length > 0) {
        const grpWorld = document.createElement('optgroup');
        grpWorld.label = `世界特色 CC0 真录（${worldList.length}套 · 秒开）`;
        for (const id of worldList) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = INSTRUMENT_CATALOG[id].shortName;
          grpWorld.appendChild(opt);
        }
        sel.appendChild(grpWorld);
      }

      const orchList = ORCH_STUDIO_IDS.filter((id) => INSTRUMENT_CATALOG[id]);
      if (orchList.length > 0) {
        const grpOrch = document.createElement('optgroup');
        grpOrch.label = `录音棚交响 CC0 真录（${orchList.length}套 · 秒开）`;
        for (const id of orchList) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = INSTRUMENT_CATALOG[id].shortName;
          grpOrch.appendChild(opt);
        }
        sel.appendChild(grpOrch);
      }

      const familyOrder = stem === 'bass'
        ? ['bass', 'string', 'brass', 'reed', 'piano', 'organ', 'guitar', 'ensem', 'pipe', 'lead', 'pad', 'ethnic', 'perc', 'chrom', 'sfx', 'fx']
        : GM_FAMILIES.map((f) => f.key);
      const labelMap = Object.create(null);
      for (const f of GM_FAMILIES) labelMap[f.key] = f.label;

      for (const gKey of familyOrder) {
        const ids = [];
        for (let p = 0; p < 128; p++) {
          const id = GM_PROGRAM_TO_ID[p];
          const meta = id && INSTRUMENT_CATALOG[id];
          if (!meta || meta.local || meta.gmGroup !== gKey) continue;
          ids.push({ p, id, meta });
        }
        if (!ids.length) continue;
        const grp = document.createElement('optgroup');
        grp.label = `云端 · ${labelMap[gKey] || gKey}（${ids.length}）`;
        for (const item of ids) {
          const opt = document.createElement('option');
          opt.value = item.id;
          const num = String(item.p).padStart(3, '0');
          opt.textContent = `${num} ${item.meta.shortName}`;
          grp.appendChild(opt);
        }
        sel.appendChild(grp);
      }
    }

    const grpExtra = document.createElement('optgroup');
    grpExtra.label = '经典对照';
    const optSyn = document.createElement('option');
    optSyn.value = includeOrig ? 'orig' : 'synth';
    optSyn.textContent = includeOrig ? '1.0 原味波形/物理声效' : '旧版合成器 (对比)';
    grpExtra.appendChild(optSyn);
    sel.appendChild(grpExtra);

    if (prevVal && Array.from(sel.options).some((o) => o.value === prevVal)) {
      sel.value = prevVal;
    }
  }

  // 静态方法与常量挂载（方便单元测试与外部调用）
  SymphonyAudioEngine.preloadLocalBanks = preloadLocalBanks;
  SymphonyAudioEngine.parseMidiBuffer = parseMidiBuffer;
  SymphonyAudioEngine.computeWaveDFT = computeWaveDFT;
  SymphonyAudioEngine.detectPitchNSDF = detectPitchNSDF;
  SymphonyAudioEngine.transcribeAudioBufferToScore = transcribeAudioBufferToScore;
  SymphonyAudioEngine.INSTRUMENT_CATALOG = INSTRUMENT_CATALOG;
  SymphonyAudioEngine.SOUNDFONT_BANKS = SOUNDFONT_BANKS;
  SymphonyAudioEngine.CLOUD_DRUM_IDS = CLOUD_DRUM_IDS;
  SymphonyAudioEngine.FOLK_IDS = FOLK_IDS;
  SymphonyAudioEngine.WORLD_STUDIO_IDS = WORLD_STUDIO_IDS;
  SymphonyAudioEngine.ORCH_STUDIO_IDS = ORCH_STUDIO_IDS;
  SymphonyAudioEngine.GM_FAMILIES = GM_FAMILIES;
  SymphonyAudioEngine.GM_PROGRAM_TO_ID = GM_PROGRAM_TO_ID;
  SymphonyAudioEngine.populateInstrumentSelect = populateInstrumentSelect;
  SymphonyAudioEngine.gmProgramToInstrumentId = gmProgramToInstrumentId;
  SymphonyAudioEngine.inferMidiEnsemble = inferMidiEnsemble;
  SymphonyAudioEngine.inferAudioEnsemble = inferAudioEnsemble;
  SymphonyAudioEngine.PIANO_SAMPLE_GRID = PIANO_SAMPLE_GRID;
  SymphonyAudioEngine.BAND_CENTERS_24 = BAND_CENTERS_24;

  if (typeof window !== 'undefined') {
    window.SymphonyAudioEngine = SymphonyAudioEngine;
  }
  if (typeof root !== 'undefined' && root !== null && root !== (typeof window !== 'undefined' ? window : null)) {
    root.SymphonyAudioEngine = SymphonyAudioEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SymphonyAudioEngine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
