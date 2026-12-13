/**
 * 万物皆表单 2.0 · 原生控件交响厅
 * 破壁演出导演与内置曲谱师模块（3号选手担当）
 *
 * 零外部依赖 · 纯原生 ES2020 · 零 Canvas
 * 浏览器挂载：window.SymphonyDirectorPack
 * Node 兼容：module.exports = SymphonyDirectorPack
 */
(function initSymphonyDirectorPack(globalScope) {
  'use strict';

  // =========================================================================
  // 一、常量与通用工具
  // =========================================================================

  const DRUM_MIDI = Object.freeze({
    KICK: 36,
    SNARE: 38,
    CLOSED_HAT: 42,
    OPEN_HAT: 46,
    CRASH: 49,
  });

  const STEMS = Object.freeze(['lead', 'chord', 'bass', 'drums']);

  const STEM_ORDER = Object.freeze({
    bass: 0,
    drums: 1,
    chord: 2,
    lead: 3,
  });

  const STEM_LABELS = Object.freeze({
    lead: '主旋律示波轨',
    chord: '和弦矩阵轨',
    bass: '低音贝斯轨',
    drums: '打击乐脉冲轨',
  });

  const SPARK_BARS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

  const SUPPORTED_EXT_RE = /\.(mid|midi)$/i;
  const MIDI_EXT_RE = /\.(mid|midi)$/i;

  const FREE_MIDI_SOURCES = Object.freeze([
    Object.freeze({
      id: 'midishow',
      name: 'MidiShow',
      badge: '华语最全',
      desc: '华语流行（周杰伦等）/ 动漫 / 钢琴多轨 MIDI 社区，站内支持中文搜歌',
      homeUrl: 'https://www.midishow.com/',
      searchUrlTemplate: null,
      supportsDirectQuery: false,
      copyKeywordOnOpen: true,
    }),
    Object.freeze({
      id: 'bitmidi',
      name: 'BitMidi',
      badge: '免登直下',
      desc: '10 万+ 经典流行 / 游戏 / 古典 MIDI，免登录一键直下 .mid',
      homeUrl: 'https://bitmidi.com/',
      searchUrlTemplate: 'https://bitmidi.com/search?q={q}',
      supportsDirectQuery: true,
      copyKeywordOnOpen: false,
    }),
    Object.freeze({
      id: 'freemidi',
      name: 'FreeMidi',
      badge: '欧美热曲',
      desc: '免费欧美流行 / 摇滚 / 影视金曲 MIDI 曲库，输入歌名直达搜索结果',
      homeUrl: 'https://freemidi.org/',
      searchUrlTemplate: 'https://freemidi.org/search?q={q}',
      supportsDirectQuery: true,
      copyKeywordOnOpen: false,
    }),
    Object.freeze({
      id: 'midiworld',
      name: 'MidiWorld',
      badge: '古典多轨',
      desc: '免费古典交响 / 爵士 / 影视配乐标准多轨 MIDI 曲库',
      homeUrl: 'https://www.midiworld.com/',
      searchUrlTemplate: 'https://www.midiworld.com/search/?q={q}',
      supportsDirectQuery: true,
      copyKeywordOnOpen: false,
    }),
    Object.freeze({
      id: 'vgmusic',
      name: 'VGMusic',
      badge: '游戏原声',
      desc: '免费经典游戏原声配乐 MIDI 档案馆，多轨编配清晰丰富',
      homeUrl: 'https://www.vgmusic.com/',
      searchUrlTemplate: null,
      supportsDirectQuery: false,
      copyKeywordOnOpen: true,
    }),
    Object.freeze({
      id: 'basicpitch',
      name: 'Spotify Basic Pitch',
      badge: '音频转 MID',
      desc: '手头只有 MP3 / WAV？免费在线转成 .mid 后再拖回视乐合奏',
      homeUrl: 'https://basicpitch.spotify.com/',
      searchUrlTemplate: null,
      supportsDirectQuery: false,
      copyKeywordOnOpen: false,
      isConverter: true,
    }),
  ]);

  const FREE_MIDI_HOT_QUERIES = Object.freeze([
    '周杰伦',
    '晴天',
    'Canon',
    '千与千寻',
    'Never Gonna',
  ]);

  function buildFreeMidiUrl(sourceId, keyword) {
    const src = FREE_MIDI_SOURCES.find((s) => s.id === sourceId) || FREE_MIDI_SOURCES[0];
    const q = String(keyword || '').trim();
    if (q && src.searchUrlTemplate) {
      return src.searchUrlTemplate.replace('{q}', encodeURIComponent(q));
    }
    return src.homeUrl;
  }

  function clamp(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return n < min ? min : n > max ? max : n;
  }

  function round4(value) {
    return Math.round(value * 10000) / 10000;
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function pickOne(list, seedIndex) {
    if (!Array.isArray(list) || list.length === 0) return '';
    const idx = Math.abs(Math.floor(seedIndex || 0)) % list.length;
    return list[idx];
  }

  function nowMs(frame) {
    if (frame && Number.isFinite(frame.now)) return frame.now;
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // 二、程序化乐理作曲引擎（用于生成 3 首精致四声部内置曲谱）
  // =========================================================================

  function createScoreBuilder(config) {
    const bpm = config.bpm;
    const totalBeats = config.totalBeats;
    const swingAmount = Number(config.swingAmount || 0); // 仅对反拍八分音符生效（如 0.13）
    const secPerBeat = 60 / bpm;
    const duration = round2(totalBeats * secPerBeat);
    const notes = [];

    function applySwing(beat) {
      if (!swingAmount) return beat;
      const frac = beat - Math.floor(beat);
      // 仅对接近 .5 的八分反拍施加摇摆偏移，避免破坏十六分音符或三连音
      if (Math.abs(frac - 0.5) < 0.04) {
        return beat + swingAmount;
      }
      return beat;
    }

    function addNote(beat, durBeats, midi, velocity, stem, opts) {
      if (!STEMS.includes(stem)) return;
      const options = opts || {};
      const actualBeat = options.straight ? beat : applySwing(beat);
      const timeSec = actualBeat * secPerBeat;
      if (!Number.isFinite(timeSec) || timeSec < 0 || timeSec >= duration - 0.02) return;

      const gate = Number.isFinite(options.gate) ? options.gate : 0.92;
      const rawDur = Math.max(0.05, durBeats * secPerBeat * gate);
      const maxDur = Math.max(0.04, duration - timeSec - 0.01);
      const finalDur = Math.min(rawDur, maxDur);
      const safeMidi = Math.round(clamp(midi, 24, 108));
      const safeVel = round4(clamp(velocity, 0.1, 1.0));

      notes.push({
        time: round4(timeSec),
        duration: round4(finalDur),
        midi: safeMidi,
        velocity: safeVel,
        stem,
      });
    }

    function addChord(beat, durBeats, midiList, velocity, opts) {
      const options = opts || {};
      const strum = Number(options.strum || 0);
      for (let i = 0; i < midiList.length; i += 1) {
        const velJitter = i === 0 ? 0.03 : i === midiList.length - 1 ? 0.02 : -0.02;
        addNote(
          beat + i * strum,
          Math.max(0.12, durBeats - i * strum),
          midiList[i],
          clamp(velocity + velJitter, 0.12, 0.96),
          'chord',
          options
        );
      }
    }

    function addDrum(beat, drumMidi, velocity, durBeats, opts) {
      addNote(beat, durBeats || 0.22, drumMidi, velocity, 'drums', opts);
    }

    function addPhrase(startBeat, events, stem, baseVel, opts) {
      let cursor = startBeat;
      for (let i = 0; i < events.length; i += 1) {
        const ev = events[i];
        // ev: [midi | null, durBeats, velScale?, gate?]
        const midi = ev[0];
        const dur = ev[1];
        const velScale = ev[2] != null ? ev[2] : 1;
        const gate = ev[3];
        if (midi != null) {
          addNote(cursor, dur, midi, clamp(baseVel * velScale, 0.12, 1.0), stem, {
            straight: opts && opts.straight,
            gate: gate != null ? gate : opts && opts.gate,
          });
        }
        cursor += dur;
      }
      return cursor;
    }

    function build(rawSections) {
      notes.sort((a, b) => {
        if (a.time !== b.time) return a.time - b.time;
        const sa = STEM_ORDER[a.stem] ?? 9;
        const sb = STEM_ORDER[b.stem] ?? 9;
        if (sa !== sb) return sa - sb;
        return a.midi - b.midi;
      });

      // 去重保护：同一声部在同一时刻触发相同 MIDI 时，仅保留力度更强者，杜绝合成器相位叠爆
      const dedupedNotes = [];
      for (let i = 0; i < notes.length; i += 1) {
        const curr = notes[i];
        const prev = dedupedNotes.length > 0 ? dedupedNotes[dedupedNotes.length - 1] : null;
        if (prev && prev.time === curr.time && prev.stem === curr.stem && prev.midi === curr.midi) {
          if (curr.velocity > prev.velocity) {
            dedupedNotes[dedupedNotes.length - 1] = curr;
          }
          continue;
        }
        dedupedNotes.push(curr);
      }

      const sections = rawSections.map((sec, idx) => {
        const start = idx === 0 ? 0 : round2(sec.startBeat * secPerBeat);
        const end = idx === rawSections.length - 1 ? duration : round2(sec.endBeat * secPerBeat);
        return {
          start,
          end,
          label: sec.label,
          mood: sec.mood,
          cue: sec.cue,
        };
      });

      return {
        id: config.id,
        title: config.title,
        subtitle: config.subtitle,
        tag: config.tag,
        bpm,
        duration,
        sections,
        ensemble: config.ensemble || null,
        notes: dedupedNotes,
      };
    }

    return {
      bpm,
      duration,
      secPerBeat,
      addNote,
      addChord,
      addDrum,
      addPhrase,
      build,
    };
  }

  // -------------------------------------------------------------------------
  // 曲目 1：canon — 《表单卡农 · 机械协奏曲》（D 大调，112 BPM，20 小节 / 42.86s）
  // -------------------------------------------------------------------------
  function buildCanonScore() {
    const b = createScoreBuilder({
      id: 'canon',
      title: '表单卡农 · 机械协奏曲',
      subtitle: 'D 大调 · 室内弦乐四声部合奏示范',
      tag: '古典复调',
      bpm: 112,
      totalBeats: 80, // 20 小节 × 4 拍 = 42.86 秒（5 轮经典卡农进行）
      ensemble: {
        label: '维也纳室内弦乐协奏团',
        reason: '《表单卡农》专属编配：独奏小提琴 + 管弦弦乐群 + 独奏大提琴 + 录音室架子鼓',
        source: 'score',
        stems: {
          lead:  { instrument: 'violin',         active: true },
          chord: { instrument: 'strings',        active: true },
          bass:  { instrument: 'cello',          active: true },
          drums: { instrument: 'drums_acoustic', active: true }
        }
      }
    });

    // 帕赫贝尔卡农经典 8 和弦进行（每和弦 2 拍，平滑声部连接）
    const prog = [
      { name: 'D', bass: 50, chord: [62, 66, 69] },   // D3 | D4 F#4 A4
      { name: 'A', bass: 45, chord: [61, 64, 69] },   // A2 | C#4 E4 A4
      { name: 'Bm', bass: 47, chord: [62, 66, 71] },  // B2 | D4 F#4 B4
      { name: 'F#m', bass: 42, chord: [61, 66, 69] }, // F#2 | C#4 F#4 A4
      { name: 'G', bass: 43, chord: [59, 62, 67] },   // G2 | B3 D4 G4
      { name: 'D', bass: 38, chord: [57, 62, 66] },   // D2 | A3 D4 F#4
      { name: 'G', bass: 43, chord: [59, 62, 67] },   // G2 | B3 D4 G4
      { name: 'A', bass: 45, chord: [61, 64, 69] },   // A2 | C#4 E4 A4
    ];

    // === 轮次 1（拍 0..16，0.00~8.57s）：仅 bass 入场，唤醒 <range> 低音磁流 ===
    for (let i = 0; i < prog.length; i += 1) {
      const start = i * 2;
      const root = prog[i].bass;
      if (i < 4) {
        // 前 2 小节：深沉长音 + 柔和八度回响，建立极简仪式感
        b.addNote(start, 1.5, root, 0.72, 'bass', { gate: 0.94 });
        b.addNote(start + 1.5, 0.5, root + 12, 0.44, 'bass', { gate: 0.85 });
      } else {
        // 后 2 小节：脉动增强，为和弦入场铺垫动能
        b.addNote(start, 0.75, root, 0.76, 'bass', { gate: 0.9 });
        b.addNote(start + 0.75, 0.5, root + 7, 0.52, 'bass', { gate: 0.85 });
        b.addNote(start + 1.25, 0.75, root, 0.64, 'bass', { gate: 0.9 });
      }
    }

    // === 轮次 2（拍 16..32，8.57~17.14s）：bass + chord 巴洛克分解和弦灯阵 ===
    for (let i = 0; i < prog.length; i += 1) {
      const start = 16 + i * 2;
      const item = prog[i];
      const [c0, c1, c2] = item.chord;

      // 低音稳健双拍
      b.addNote(start, 1.0, item.bass, 0.78, 'bass', { gate: 0.92 });
      b.addNote(start + 1.0, 0.5, item.bass + 12, 0.56, 'bass', { gate: 0.86 });
      b.addNote(start + 1.5, 0.5, item.bass + 7, 0.52, 'bass', { gate: 0.86 });

      // 复选框和弦灯阵：首拍轻柔柱式 + 流动八分分解
      b.addChord(start, 0.9, item.chord, 0.46, { strum: 0.04, gate: 0.88 });
      b.addNote(start + 0.5, 0.5, c1, 0.52, 'chord', { gate: 0.88 });
      b.addNote(start + 1.0, 0.5, c2, 0.58, 'chord', { gate: 0.88 });
      b.addNote(start + 1.5, 0.5, c0 + 12, 0.54, 'chord', { gate: 0.86 });
    }
    // 第 8 小节尾声用 4 声渐强闭镲预告鼓组苏醒
    b.addDrum(30.0, DRUM_MIDI.CLOSED_HAT, 0.34, 0.18);
    b.addDrum(30.5, DRUM_MIDI.CLOSED_HAT, 0.42, 0.18);
    b.addDrum(31.0, DRUM_MIDI.CLOSED_HAT, 0.52, 0.18);
    b.addDrum(31.5, DRUM_MIDI.OPEN_HAT, 0.56, 0.35);

    // === 轮次 3（拍 32..48，17.14~25.71s）：经典卡农主旋律 + 轻盈脉冲鼓组 ===
    for (let i = 0; i < prog.length; i += 1) {
      const start = 32 + i * 2;
      const item = prog[i];
      // 低音推动
      b.addNote(start, 0.75, item.bass, 0.82, 'bass', { gate: 0.9 });
      b.addNote(start + 0.75, 0.25, item.bass + 12, 0.54, 'bass', { gate: 0.85 });
      b.addNote(start + 1.0, 0.5, item.bass, 0.7, 'bass', { gate: 0.88 });
      b.addNote(start + 1.5, 0.5, item.bass + 7, 0.6, 'bass', { gate: 0.85 });

      // 柱式 + 反拍和弦切分
      b.addChord(start, 0.75, item.chord, 0.52, { gate: 0.86 });
      b.addChord(start + 1.0, 0.75, item.chord, 0.44, { strum: 0.03, gate: 0.84 });

      // 轻盈精致鼓点
      b.addDrum(start, DRUM_MIDI.KICK, 0.72, 0.24);
      b.addDrum(start + 0.5, DRUM_MIDI.CLOSED_HAT, 0.42, 0.16);
      b.addDrum(start + 1.0, DRUM_MIDI.SNARE, 0.56, 0.22);
      b.addDrum(start + 1.0, DRUM_MIDI.CLOSED_HAT, 0.36, 0.16);
      b.addDrum(start + 1.5, DRUM_MIDI.CLOSED_HAT, 0.48, 0.16);
      if (i % 2 === 1) {
        b.addDrum(start + 1.5, DRUM_MIDI.KICK, 0.48, 0.2);
      }
    }
    b.addDrum(32, DRUM_MIDI.CRASH, 0.64, 0.65);

    // 经典卡农歌唱主题（拍 32..48）
    b.addPhrase(
      32,
      [
        // D: F#5 -> D5
        [78, 1.5, 1.0], [74, 0.5, 0.82],
        // A: E5 -> C#5
        [76, 1.5, 0.96], [73, 0.5, 0.8],
        // Bm: D5 -> B4
        [74, 1.5, 0.94], [71, 0.5, 0.78],
        // F#m: C#5 -> A4
        [73, 1.5, 0.9], [69, 0.5, 0.78],
        // G: B4 -> D5 -> G5
        [71, 1.0, 0.92], [74, 0.5, 0.88], [79, 0.5, 0.96],
        // D: F#5 -> D5 -> A4
        [78, 1.0, 0.96], [74, 0.5, 0.85], [69, 0.5, 0.78],
        // G: B4 -> G5 -> F#5
        [71, 1.0, 0.9], [79, 0.5, 0.98], [78, 0.5, 0.94],
        // A: E5 -> C#5 -> E5 过渡引出十六分高潮
        [76, 1.0, 0.96], [73, 0.5, 0.86], [76, 0.5, 0.94],
      ],
      'lead',
      0.84,
      { gate: 0.92 }
    );

    // === 轮次 4（拍 48..64，25.71~34.29s）：经典十六分音符卡农华彩高潮 ===
    b.addDrum(48, DRUM_MIDI.CRASH, 0.84, 0.85);
    for (let i = 0; i < prog.length; i += 1) {
      const start = 48 + i * 2;
      const item = prog[i];

      // 驱动感八分低音
      b.addNote(start, 0.5, item.bass, 0.88, 'bass', { gate: 0.88 });
      b.addNote(start + 0.5, 0.5, item.bass + 12, 0.68, 'bass', { gate: 0.84 });
      b.addNote(start + 1.0, 0.5, item.bass, 0.82, 'bass', { gate: 0.88 });
      b.addNote(start + 1.5, 0.5, item.bass + 7, 0.72, 'bass', { gate: 0.84 });

      // 饱满切分和弦
      b.addChord(start, 0.75, item.chord, 0.66, { gate: 0.85 });
      b.addChord(start + 0.75, 0.5, item.chord, 0.54, { gate: 0.82 });
      b.addChord(start + 1.25, 0.75, item.chord, 0.62, { gate: 0.85 });

      // 完整强力鼓组
      b.addDrum(start, DRUM_MIDI.KICK, 0.9, 0.25);
      b.addDrum(start + 0.5, DRUM_MIDI.CLOSED_HAT, 0.58, 0.15);
      b.addDrum(start + 0.75, DRUM_MIDI.KICK, 0.64, 0.2);
      b.addDrum(start + 1.0, DRUM_MIDI.SNARE, 0.84, 0.24);
      b.addDrum(start + 1.0, DRUM_MIDI.CLOSED_HAT, 0.5, 0.15);
      b.addDrum(start + 1.5, i % 2 === 1 ? DRUM_MIDI.OPEN_HAT : DRUM_MIDI.CLOSED_HAT, 0.66, 0.28);
      if (i === 7) {
        // 小过门滚军鼓推入终章
        b.addDrum(start + 1.25, DRUM_MIDI.SNARE, 0.62, 0.18);
        b.addDrum(start + 1.5, DRUM_MIDI.SNARE, 0.78, 0.18);
        b.addDrum(start + 1.75, DRUM_MIDI.SNARE, 0.92, 0.18);
      }
    }

    // 帕赫贝尔十六分音符璀璨流瀑（每小段 8 × 0.25 拍 = 2 拍）
    const canon16th = [
      // D
      74, 78, 81, 79, 78, 74, 78, 76,
      // A
      73, 76, 81, 79, 76, 73, 76, 74,
      // Bm
      74, 71, 74, 78, 74, 71, 74, 73,
      // F#m
      73, 69, 73, 78, 76, 73, 69, 73,
      // G
      71, 74, 79, 78, 79, 74, 71, 74,
      // D
      69, 74, 78, 76, 78, 81, 78, 74,
      // G
      79, 78, 79, 83, 81, 79, 78, 74,
      // A
      76, 73, 76, 81, 79, 78, 76, 73,
    ];
    for (let i = 0; i < canon16th.length; i += 1) {
      const accent = i % 4 === 0 ? 0.94 : i % 2 === 0 ? 0.8 : 0.7;
      b.addNote(48 + i * 0.25, 0.25, canon16th[i], accent, 'lead', { gate: 0.9 });
    }

    // === 轮次 5（拍 64..80，34.29~42.86s）：高音辉煌齐奏与优雅收束 ===
    b.addDrum(64, DRUM_MIDI.CRASH, 0.92, 0.95);
    for (let i = 0; i < prog.length; i += 1) {
      const start = 64 + i * 2;
      const item = prog[i];
      const isClosing = i === 7;

      // 低音
      b.addNote(start, isClosing ? 1.5 : 0.5, item.bass, isClosing ? 0.78 : 0.92, 'bass', { gate: 0.9 });
      if (!isClosing) {
        b.addNote(start + 0.5, 0.5, item.bass + 12, 0.74, 'bass', { gate: 0.84 });
        b.addNote(start + 1.0, 0.5, item.bass, 0.86, 'bass', { gate: 0.88 });
        b.addNote(start + 1.5, 0.5, item.bass + 7, 0.76, 'bass', { gate: 0.84 });
      }

      // 辉煌和弦（升八度点缀顶音，末尾优雅长音收束）
      const wideChord = [item.chord[0], item.chord[1], item.chord[2], item.chord[0] + 12];
      if (!isClosing) {
        b.addChord(start, 0.75, wideChord, 0.72, { gate: 0.86 });
        b.addChord(start + 1.0, 0.75, item.chord, 0.64, { gate: 0.84 });
      } else {
        b.addChord(start, 1.6, wideChord, 0.62, { strum: 0.05, gate: 0.92 });
      }

      // 鼓组在最后 2 拍优雅抽离，为无缝回环腾出呼吸
      if (!isClosing) {
        b.addDrum(start, DRUM_MIDI.KICK, 0.94, 0.26);
        b.addDrum(start + 0.5, DRUM_MIDI.CLOSED_HAT, 0.6, 0.16);
        b.addDrum(start + 0.75, DRUM_MIDI.KICK, 0.68, 0.2);
        b.addDrum(start + 1.0, DRUM_MIDI.SNARE, 0.88, 0.24);
        b.addDrum(start + 1.5, DRUM_MIDI.OPEN_HAT, 0.66, 0.28);
      } else {
        b.addDrum(start, DRUM_MIDI.CRASH, 0.76, 0.85);
        b.addDrum(start, DRUM_MIDI.KICK, 0.82, 0.25);
      }
    }

    // 终章高音灿烂变奏旋律（拍 64..80）
    b.addPhrase(
      64,
      [
        // D
        [86, 0.5, 1.0], [85, 0.25, 0.86], [86, 0.25, 0.94], [81, 0.5, 0.9], [78, 0.5, 0.84],
        // A
        [85, 0.5, 0.98], [83, 0.25, 0.84], [85, 0.25, 0.92], [81, 0.5, 0.88], [76, 0.5, 0.82],
        // Bm
        [83, 0.5, 0.96], [81, 0.25, 0.84], [83, 0.25, 0.9], [78, 0.5, 0.86], [74, 0.5, 0.82],
        // F#m
        [81, 0.5, 0.94], [79, 0.25, 0.82], [78, 0.25, 0.86], [76, 0.5, 0.84], [73, 0.5, 0.8],
        // G
        [79, 0.5, 0.96], [78, 0.25, 0.84], [79, 0.25, 0.92], [83, 0.5, 0.98], [79, 0.5, 0.9],
        // D
        [78, 0.5, 0.96], [76, 0.25, 0.84], [78, 0.25, 0.92], [81, 0.5, 0.98], [74, 0.5, 0.88],
        // G
        [79, 0.5, 0.96], [83, 0.5, 1.0], [81, 0.5, 0.94], [79, 0.5, 0.9],
        // A 优雅收束
        [78, 0.5, 0.88], [76, 0.5, 0.82], [73, 0.75, 0.76], [null, 0.25],
      ],
      'lead',
      0.92,
      { gate: 0.9 }
    );

    return b.build([
      {
        startBeat: 0,
        endBeat: 16,
        label: '序幕 · 低音滑块唤醒',
        mood: 'intro',
        cue: '仅 <range> 低音磁流率先入场，八度织体铺开卡农地基',
      },
      {
        startBeat: 16,
        endBeat: 32,
        label: '入画 · 复选和弦灯阵',
        mood: 'build',
        cue: '<checkbox> 和弦矩阵逐拍点亮，巴洛克三和弦分解织入声场',
      },
      {
        startBeat: 32,
        endBeat: 48,
        label: '对话 · 单选示波起舞',
        mood: 'groove',
        cue: '<radio> 示波琴奏响经典卡农主题，轻盈鼓组推开律动',
      },
      {
        startBeat: 48,
        endBeat: 64,
        label: '变奏 · 十六分音符流瀑',
        mood: 'climax',
        cue: '卡农十六分音符华彩爆发，四声部全线交织冲入高亮区',
      },
      {
        startBeat: 64,
        endBeat: 80,
        label: '终章 · 机械巴洛克齐奏',
        mood: 'finale',
        cue: '全声部高音璀璨齐奏后优雅留白，无缝衔回低音序幕',
      },
    ]);
  }

  // -------------------------------------------------------------------------
  // 曲目 2：neon_jazz — 《霓虹失重 · 芯片爵士漫步》（F 小调，118 BPM，24 小节 / 48.81s）
  // -------------------------------------------------------------------------
  function buildNeonJazzScore() {
    const b = createScoreBuilder({
      id: 'neon_jazz',
      title: '霓虹失重 · 芯片爵士漫步',
      subtitle: 'F 小调 · Swing 摇摆七九和弦与行走贝斯',
      tag: '芯片爵士',
      bpm: 118,
      totalBeats: 96, // 24 小节 × 4 拍 = 48.81 秒
      swingAmount: 0.13, // 标志性轻快爵士 Swing 摇摆偏移
      ensemble: {
        label: '深夜蓝调爵士四重奏',
        reason: '《霓虹失重》专属编配：中音萨克斯 + Rhodes 温暖电钢 + 原声爵士贝斯 + Gretsch 爵士真刷鼓',
        source: 'score',
        stems: {
          lead:  { instrument: 'sax',           active: true },
          chord: { instrument: 'epiano',        active: true },
          bass:  { instrument: 'bass_acoustic', active: true },
          drums: { instrument: 'drums_jazz',    active: true }
        }
      }
    });

    // 精致无根音 Bill Evans 风格七九和弦排列（极佳的声部平滑度）
    const CHORDS = {
      Fm9: [56, 60, 63, 67],    // Ab3 C4 Eb4 G4
      Bb13: [56, 60, 62, 67],   // Ab3 C4 D4 G4
      EbMaj9: [55, 58, 62, 65], // G3 Bb3 D4 F4
      C7alt: [52, 56, 58, 61],  // E3 Ab3 Bb3 Db4
      DbMaj9: [53, 56, 60, 63], // F3 Ab3 C4 Eb4
      C7s9: [52, 55, 58, 63],   // E3 G3 Bb3 Eb4
      Gm7b5: [53, 58, 61, 67],  // F3 Bb3 Db4 G4
      C7b9: [52, 58, 61, 67],   // E3 Bb3 Db4 G4
    };

    // 每一小节的和声与专属 Walking Bassline（真爵士行走贝斯）
    const bars = [
      // Section 1: 微醺入夜（0..3）
      { chord: 'Fm9', bass: [41, 44, 48, 47] },
      { chord: 'Bb13', bass: [46, 45, 43, 41] },
      { chord: 'EbMaj9', bass: [39, 43, 46, 47] },
      { chord: 'C7alt', bass: [48, 46, 43, 40] },
      // Section 2: 街角主调 A（4..7）
      { chord: 'Fm9', bass: [41, 43, 44, 48] },
      { chord: 'Bb13', bass: [46, 44, 42, 41] },
      { chord: 'EbMaj9', bass: [39, 41, 43, 46] },
      { chord: 'C7alt', bass: [48, 46, 44, 40] },
      // Section 3: 失重转调 B（8..11）
      { chord: 'DbMaj9', bass: [37, 41, 44, 46] },
      { chord: 'C7s9', bass: [48, 46, 43, 40] },
      { chord: 'Fm9', bass: [41, 44, 48, 44] },
      { chord: 'Gm7b5', chord2: 'C7b9', bass: [43, 41, 48, 40] },
      // Section 4: 霓虹独奏 Solo（12..17，6 小节精彩即兴）
      { chord: 'Fm9', bass: [41, 44, 46, 47] },
      { chord: 'Bb13', bass: [46, 43, 41, 40] },
      { chord: 'EbMaj9', bass: [39, 43, 46, 48] },
      { chord: 'DbMaj9', bass: [49, 46, 44, 42] },
      { chord: 'Gm7b5', bass: [43, 46, 49, 47] },
      { chord: 'C7alt', bass: [48, 46, 43, 40] },
      // Section 5: 午夜余韵 A''（18..23）
      { chord: 'Fm9', bass: [41, 44, 48, 47] },
      { chord: 'Bb13', bass: [46, 45, 43, 41] },
      { chord: 'EbMaj9', bass: [39, 43, 46, 47] },
      { chord: 'DbMaj9', bass: [49, 48, 46, 44] },
      { chord: 'Gm7b5', chord2: 'C7b9', bass: [43, 41, 48, 43] },
      { chord: 'Fm9', chord2: 'C7alt', bass: [41, 44, 48, 40] },
    ];

    // 铺设行走贝斯 + 摇摆柱式和弦 + 爵士鼓组
    for (let barIdx = 0; barIdx < bars.length; barIdx += 1) {
      const barStart = barIdx * 4;
      const spec = bars[barIdx];
      const isIntro = barIdx < 4;
      const isSolo = barIdx >= 12 && barIdx <= 17;
      const isOutroEnd = barIdx === 23;

      // 1) Walking Bassline（每小节 4 拍，带偶尔轻盈的八分趋近音）
      for (let step = 0; step < 4; step += 1) {
        const vel = (step === 0 ? 0.84 : step === 2 ? 0.76 : 0.68) * (isSolo ? 1.06 : 1.0);
        b.addNote(barStart + step, 0.94, spec.bass[step], clamp(vel, 0.4, 0.94), 'bass', {
          gate: 0.92,
        });
      }
      // 偶发爵士回弹轻鬼音
      if (barIdx % 4 === 1 || barIdx % 4 === 3) {
        b.addNote(barStart + 3.5, 0.45, spec.bass[3] + 1, 0.44, 'bass', { gate: 0.78 });
      }

      // 2) 爵士 Comping 切分和弦
      const c1 = CHORDS[spec.chord];
      const c2 = spec.chord2 ? CHORDS[spec.chord2] : c1;
      if (isIntro) {
        // 前奏稀疏高级：仅第 1 拍长铺 + 隔小节反拍轻点
        b.addChord(barStart, 1.8, c1, 0.48, { strum: 0.04, gate: 0.88 });
        if (barIdx % 2 === 1) {
          b.addChord(barStart + 2.5, 1.0, c2, 0.42, { strum: 0.03, gate: 0.82 });
        }
      } else if (spec.chord2) {
        // ii-V 半小节换和弦
        b.addChord(barStart, 1.35, c1, 0.58, { strum: 0.03, gate: 0.86 });
        b.addChord(barStart + 2.0, 1.35, c2, 0.62, { strum: 0.03, gate: 0.86 });
      } else if (isSolo) {
        // Solo 段弹性切分 Comping
        b.addChord(barStart, 0.75, c1, 0.62, { strum: 0.02, gate: 0.8 });
        b.addChord(barStart + 1.5, 1.0, c1, 0.56, { strum: 0.02, gate: 0.82 });
        b.addChord(barStart + 3.0, 0.75, c1, 0.52, { strum: 0.02, gate: 0.78 });
      } else {
        // 标准 Charleston 摇摆切分（1 拍 + 2.5 拍）
        b.addChord(barStart, 1.15, c1, 0.56, { strum: 0.03, gate: 0.84 });
        b.addChord(barStart + 2.5, 1.1, c2, 0.52, { strum: 0.03, gate: 0.84 });
      }

      // 3) 爵士摇摆鼓组（Ride/Hat 摇摆公式：0, 1, 1.5[swing], 2, 3, 3.5[swing]）
      const hatGain = isSolo ? 1.12 : isIntro ? 0.82 : 1.0;
      b.addDrum(barStart + 0.0, DRUM_MIDI.CLOSED_HAT, clamp(0.56 * hatGain, 0.3, 0.76), 0.18);
      b.addDrum(barStart + 1.0, DRUM_MIDI.CLOSED_HAT, clamp(0.62 * hatGain, 0.3, 0.8), 0.18);
      b.addDrum(barStart + 1.5, DRUM_MIDI.CLOSED_HAT, clamp(0.46 * hatGain, 0.25, 0.68), 0.15);
      b.addDrum(barStart + 2.0, DRUM_MIDI.CLOSED_HAT, clamp(0.58 * hatGain, 0.3, 0.76), 0.18);
      b.addDrum(barStart + 3.0, isSolo && barIdx % 2 === 1 ? DRUM_MIDI.OPEN_HAT : DRUM_MIDI.CLOSED_HAT, clamp(0.64 * hatGain, 0.3, 0.82), 0.24);
      if (!isOutroEnd) {
        b.addDrum(barStart + 3.5, DRUM_MIDI.CLOSED_HAT, clamp(0.48 * hatGain, 0.25, 0.7), 0.15);
      }

      // 羽量级爵士底鼓（Feathering Kick + 偶尔错拍点缀）
      b.addDrum(barStart + 0.0, DRUM_MIDI.KICK, isSolo ? 0.78 : isIntro ? 0.56 : 0.68, 0.24);
      if (!isIntro && barIdx % 2 === 0) {
        b.addDrum(barStart + 2.5, DRUM_MIDI.KICK, 0.58, 0.22);
      }
      if (isSolo) {
        b.addDrum(barStart + 2.0, DRUM_MIDI.KICK, 0.64, 0.22);
      }

      // 清脆军鼓反拍 + 爵士幽灵音（过门小节改走专属摇摆加花，避免重拍叠击）
      const isFillBar = barIdx === 11 || barIdx === 17;
      if (!isIntro) {
        b.addDrum(barStart + 1.0, DRUM_MIDI.SNARE, isSolo ? 0.76 : 0.64, 0.22);
        if (isFillBar) {
          b.addDrum(barStart + 2.5, DRUM_MIDI.SNARE, 0.64, 0.18);
          b.addDrum(barStart + 3.0, DRUM_MIDI.SNARE, 0.78, 0.18);
          b.addDrum(barStart + 3.5, DRUM_MIDI.SNARE, 0.88, 0.18);
        } else {
          b.addDrum(barStart + 3.0, DRUM_MIDI.SNARE, isSolo ? 0.8 : 0.68, 0.22);
          if (barIdx % 2 === 1) {
            // 细腻幽灵音
            b.addDrum(barStart + 2.5, DRUM_MIDI.SNARE, 0.34, 0.14);
          }
        }
      } else if (barIdx === 3) {
        // 前奏第 4 小节军鼓轻拂引出主旋律
        b.addDrum(barStart + 2.0, DRUM_MIDI.SNARE, 0.44, 0.18);
        b.addDrum(barStart + 3.0, DRUM_MIDI.SNARE, 0.58, 0.2);
        b.addDrum(barStart + 3.5, DRUM_MIDI.SNARE, 0.68, 0.2);
      }

      // 段落衔接吊镲
      if (barIdx === 4 || barIdx === 12 || barIdx === 18) {
        b.addDrum(barStart, DRUM_MIDI.CRASH, barIdx === 12 ? 0.8 : 0.64, 0.75);
      }
    }

    // === 主旋律（lead）：F 小调蓝调五声 + 九度光泽，带呼吸与呼应 ===
    // 1) 前奏尾声轻量引子（拍 12..16）
    b.addPhrase(
      14.5,
      [
        [72, 0.5, 0.72], [75, 0.5, 0.78], [77, 0.5, 0.85],
      ],
      'lead',
      0.76,
      { gate: 0.86 }
    );

    // 2) Section 2：街角主调 A 句（拍 16..32）
    b.addPhrase(
      16,
      [
        // Bar 5 (Fm9): C5-Eb5-F5-G5 切分呼唤
        [79, 1.0, 0.94], [77, 0.5, 0.86], [75, 1.0, 0.9], [72, 0.5, 0.8], [75, 0.5, 0.86], [null, 0.5],
        // Bar 6 (Bb13): F5 -> G5 蓝调微醺下坠
        [77, 0.5, 0.92], [79, 1.0, 0.96], [77, 0.5, 0.86], [74, 1.25, 0.9], [null, 0.75],
        // Bar 7 (EbMaj9): Bb4 -> D5 -> F5 -> G5 舒展漂浮
        [70, 0.5, 0.8], [74, 0.5, 0.86], [77, 1.0, 0.94], [79, 0.5, 0.92], [77, 0.5, 0.84], [75, 1.0, 0.88],
        // Bar 8 (C7alt): 蓝调经过音回绕收句
        [null, 0.5], [73, 0.5, 0.84], [72, 0.5, 0.86], [70, 0.5, 0.82], [67, 1.25, 0.88], [null, 0.75],
      ],
      'lead',
      0.86,
      { gate: 0.88 }
    );

    // 3) Section 3：失重转调 B 句（拍 32..48）
    b.addPhrase(
      32,
      [
        // Bar 9 (DbMaj9): 霓虹长音漂浮
        [80, 1.5, 0.94], [79, 0.5, 0.88], [77, 1.0, 0.9], [75, 0.5, 0.84], [72, 0.5, 0.82],
        // Bar 10 (C7#9): 灵动切分蓝调拐弯
        [null, 0.5], [75, 0.5, 0.92], [74, 0.5, 0.84], [72, 0.5, 0.86], [70, 1.0, 0.9], [67, 0.5, 0.8], [70, 0.5, 0.86],
        // Bar 11 (Fm9): 向上绽放
        [72, 1.0, 0.9], [75, 0.5, 0.88], [77, 0.5, 0.92], [79, 1.5, 0.96], [null, 0.5],
        // Bar 12 (Gm7b5 -> C7b9): 推向独奏高潮的蓄力句
        [77, 0.5, 0.9], [79, 0.5, 0.92], [80, 0.5, 0.96], [79, 0.5, 0.9], [77, 0.5, 0.88], [76, 0.5, 0.86], [79, 1.0, 0.96],
      ],
      'lead',
      0.88,
      { gate: 0.88 }
    );

    // 4) Section 4：6 小节霓虹芯片爵士 Solo（拍 48..72）
    b.addPhrase(
      48,
      [
        // Bar 13 (Fm9): 高音区璀璨开场
        [84, 0.5, 1.0], [82, 0.5, 0.9], [80, 0.5, 0.94], [79, 0.5, 0.88], [77, 0.5, 0.92], [75, 0.5, 0.86], [77, 1.0, 0.95],
        // Bar 14 (Bb13): 蓝调音 B(83) 滑向 C(84) 的俏皮即兴
        [null, 0.5], [79, 0.5, 0.9], [80, 0.5, 0.92], [83, 0.5, 0.96], [84, 0.5, 1.0], [80, 0.5, 0.9], [77, 1.0, 0.92],
        // Bar 15 (EbMaj9): 跳跃切分
        [75, 0.5, 0.88], [79, 0.5, 0.94], [82, 1.0, 0.98], [80, 0.5, 0.9], [79, 0.5, 0.88], [77, 0.5, 0.9], [74, 0.5, 0.86],
        // Bar 16 (DbMaj9): 宽广高空巡航
        [77, 0.5, 0.92], [80, 0.5, 0.96], [84, 1.0, 1.0], [82, 0.5, 0.92], [80, 0.5, 0.9], [79, 1.0, 0.94],
        // Bar 17 (Gm7b5): 爵士半音下行连珠
        [82, 0.5, 0.96], [80, 0.5, 0.92], [79, 0.5, 0.9], [77, 0.5, 0.88], [76, 0.5, 0.86], [75, 0.5, 0.88], [73, 0.5, 0.86], [72, 0.5, 0.88],
        // Bar 18 (C7alt): 回旋上挑优雅落地
        [70, 0.5, 0.86], [72, 0.5, 0.9], [75, 0.5, 0.94], [77, 0.5, 0.96], [79, 1.0, 1.0], [77, 0.5, 0.9], [75, 0.5, 0.88],
      ],
      'lead',
      0.91,
      { gate: 0.86 }
    );

    // 5) Section 5：午夜余韵主题再现（拍 72..96）
    b.addPhrase(
      72,
      [
        // Bar 19 (Fm9): 主题温和回归
        [79, 1.0, 0.92], [77, 0.5, 0.84], [75, 1.0, 0.88], [72, 0.5, 0.8], [75, 1.0, 0.86],
        // Bar 20 (Bb13)
        [77, 0.5, 0.88], [79, 1.0, 0.92], [77, 0.5, 0.84], [74, 1.5, 0.86], [null, 0.5],
        // Bar 21 (EbMaj9)
        [70, 0.5, 0.78], [74, 0.5, 0.84], [77, 1.0, 0.9], [79, 0.5, 0.88], [77, 0.5, 0.82], [75, 1.0, 0.84],
        // Bar 22 (DbMaj9): 霓虹慢镜头
        [80, 1.5, 0.88], [79, 0.5, 0.82], [77, 1.0, 0.84], [75, 1.0, 0.8],
        // Bar 23 (Gm7b5 -> C7b9)
        [73, 1.0, 0.82], [72, 0.5, 0.8], [70, 0.5, 0.78], [72, 1.0, 0.82], [70, 1.0, 0.76],
        // Bar 24 (Fm9 -> C7alt 悬念柔和落幕)
        [68, 1.5, 0.8], [72, 0.5, 0.76], [70, 1.25, 0.72], [null, 0.75],
      ],
      'lead',
      0.84,
      { gate: 0.9 }
    );

    return b.build([
      {
        startBeat: 0,
        endBeat: 16,
        label: '微醺入夜 · 行走贝斯漫步',
        mood: 'intro',
        cue: 'Walking Bass 与摇摆踩镲先铺开午夜霓虹律动',
      },
      {
        startBeat: 16,
        endBeat: 32,
        label: '街角主调 · 蓝调霓虹切分',
        mood: 'groove',
        cue: '蓝调主旋律灵动切入，适合随手点按复选框即兴加花',
      },
      {
        startBeat: 32,
        endBeat: 48,
        label: '失重转调 · 九和弦漂浮',
        mood: 'dream',
        cue: '和声漫游至大七和弦，可试着合上某个 <details> 抽离单轨',
      },
      {
        startBeat: 48,
        endBeat: 72,
        label: '霓虹独奏 · 芯片爵士即兴',
        mood: 'climax',
        cue: '高音区蓝调独奏与摇摆鼓花全开，复选和弦阵律动闪烁',
      },
      {
        startBeat: 72,
        endBeat: 96,
        label: '午夜余韵 · 主题柔和回潮',
        mood: 'outro',
        cue: '经典街角动机温柔收束，属九和弦悬念衔回入夜序幕',
      },
    ]);
  }

  // -------------------------------------------------------------------------
  // 曲目 3：origami_finale — 《星际折纸 · 频谱交响终章》（A 小调，128 BPM，24 小节 / 45.00s）
  // -------------------------------------------------------------------------
  function buildOrigamiFinaleScore() {
    const b = createScoreBuilder({
      id: 'origami_finale',
      title: '星际折纸 · 频谱交响终章',
      subtitle: 'A 小调 · 滚军鼓 Build-Up 与炸裂频谱 Drop',
      tag: '史诗电音',
      bpm: 128,
      totalBeats: 96, // 24 小节 × 4 拍 = 45.00 秒
      ensemble: {
        label: '电影交响摇滚乐团',
        reason: '《星际折纸》专属编配：大三角钢琴星际琶音 + 管弦弦乐群 + 指弹电贝斯 + 录音室架子鼓',
        source: 'score',
        stems: {
          lead:  { instrument: 'piano',          active: true },
          chord: { instrument: 'strings',        active: true },
          bass:  { instrument: 'bass_finger',    active: true },
          drums: { instrument: 'drums_acoustic', active: true }
        }
      }
    });

    const EPIC_PROG = [
      { bass: 45, chord: [57, 60, 64, 71], arp: [69, 76, 81, 83, 84, 83, 81, 76] }, // Am9
      { bass: 41, chord: [53, 57, 60, 64], arp: [65, 72, 77, 79, 81, 79, 77, 72] }, // FMaj7
      { bass: 36, chord: [55, 60, 62, 64], arp: [60, 67, 72, 74, 76, 74, 72, 67] }, // Cadd9
      { bass: 43, chord: [55, 59, 62, 64], arp: [67, 74, 79, 81, 83, 81, 79, 74] }, // G6
    ];

    // === Section 1（拍 0..16，0.00~7.50s）：星尘展开 · 深空低音脉冲 + 神秘琶音 ===
    for (let bar = 0; bar < 4; bar += 1) {
      const start = bar * 4;
      const p = EPIC_PROG[bar];
      // 深沉八分脉冲低音（16 次温柔渐起）
      for (let step = 0; step < 8; step += 1) {
        const vel = step % 2 === 0 ? 0.66 + bar * 0.03 : 0.44 + bar * 0.02;
        b.addNote(start + step * 0.5, 0.45, p.bass, clamp(vel, 0.35, 0.8), 'bass', { gate: 0.78 });
      }
      // 玻璃感星际琶音
      for (let step = 0; step < 8; step += 1) {
        const vel = 0.52 + (step === 4 ? 0.14 : 0) + bar * 0.03;
        b.addNote(start + step * 0.5, 0.48, p.arp[step], clamp(vel, 0.4, 0.82), 'lead', { gate: 0.88 });
      }
      // 极轻的深空闭镲脉冲
      if (bar >= 2) {
        for (let beat = 0; beat < 4; beat += 1) {
          b.addDrum(start + beat + 0.5, DRUM_MIDI.CLOSED_HAT, 0.34 + bar * 0.05, 0.14);
        }
      }
    }

    // === Section 2（拍 16..32，7.50~15.00s）：折纸蓄势 · 史诗和声初现 ===
    b.addDrum(16, DRUM_MIDI.CRASH, 0.68, 0.85);
    for (let bar = 0; bar < 4; bar += 1) {
      const start = 16 + bar * 4;
      const p = EPIC_PROG[bar];

      // 宽厚和弦铺底（每小节两拍呼吸重击）
      b.addChord(start, 2.0, p.chord, 0.62 + bar * 0.04, { strum: 0.03, gate: 0.9 });
      b.addChord(start + 2.0, 1.85, p.chord, 0.56 + bar * 0.04, { strum: 0.03, gate: 0.88 });

      // 驱动低音 + 八度弹跳
      for (let step = 0; step < 8; step += 1) {
        const pitch = step % 2 === 1 ? p.bass + 12 : p.bass;
        b.addNote(start + step * 0.5, 0.46, pitch, step % 2 === 0 ? 0.8 : 0.62, 'bass', { gate: 0.82 });
      }

      // 四拍心跳底鼓 + 反拍踩镲
      for (let beat = 0; beat < 4; beat += 1) {
        b.addDrum(start + beat, DRUM_MIDI.KICK, 0.74 + bar * 0.03, 0.24);
        b.addDrum(start + beat + 0.5, DRUM_MIDI.CLOSED_HAT, 0.48 + bar * 0.03, 0.16);
      }
    }

    // 蓄势段史诗前导旋律（拍 16..32）
    b.addPhrase(
      16,
      [
        // Am9
        [76, 1.5, 0.88], [81, 1.0, 0.92], [83, 0.5, 0.86], [84, 1.0, 0.94],
        // FMaj7
        [83, 0.5, 0.88], [81, 1.0, 0.9], [79, 0.5, 0.86], [76, 2.0, 0.92],
        // Cadd9
        [79, 1.5, 0.9], [84, 1.0, 0.96], [86, 0.5, 0.94], [88, 1.0, 0.98],
        // G6
        [86, 1.0, 0.94], [84, 0.5, 0.9], [83, 1.0, 0.92], [79, 1.5, 0.88],
      ],
      'lead',
      0.84,
      { gate: 0.92 }
    );

    // === Section 3（拍 32..48，15.00~22.50s）：临界爬升 · 8→16→32 分滚军鼓 Build-Up ===
    const BUILD_PROG = [
      { bass: 38, chord: [57, 60, 62, 69] }, // Dm9
      { bass: 45, chord: [57, 60, 64, 67] }, // Am7
      { bass: 41, chord: [57, 60, 64, 65] }, // FMaj7
      { bass: 40, chord: [56, 59, 64, 68] }, // E7（导音 G# 绷紧极限张力！）
    ];

    for (let bar = 0; bar < 4; bar += 1) {
      const start = 32 + bar * 4;
      const p = BUILD_PROG[bar];
      const isFinalBuildBar = bar === 3;

      // 递增脉冲低音与和弦（最后 1 拍 47..48 留作“暴风眼真空急停”）
      const activeBeats = isFinalBuildBar ? 3 : 4;
      for (let beat = 0; beat < activeBeats; beat += 1) {
        const ramp = clamp((bar * 4 + beat) / 15, 0, 1);
        b.addNote(start + beat, 0.45, p.bass, 0.72 + ramp * 0.22, 'bass', { gate: 0.82 });
        b.addNote(start + beat + 0.5, 0.45, p.bass + 12, 0.6 + ramp * 0.24, 'bass', { gate: 0.8 });
        b.addChord(start + beat, 0.85, p.chord, 0.58 + ramp * 0.3, { gate: 0.8 });
      }

      // 经典 4 -> 8 -> 16 -> 32 分音符滚军鼓！
      if (bar === 0) {
        // 第 9 小节：4 分军鼓 + 底鼓
        for (let beat = 0; beat < 4; beat += 1) {
          b.addDrum(start + beat, DRUM_MIDI.SNARE, 0.52 + beat * 0.05, 0.2);
          b.addDrum(start + beat, DRUM_MIDI.KICK, 0.72, 0.22);
        }
      } else if (bar === 1) {
        // 第 10 小节：8 分滚军鼓（每拍 2 击）
        for (let i = 0; i < 8; i += 1) {
          b.addDrum(start + i * 0.5, DRUM_MIDI.SNARE, 0.58 + i * 0.035, 0.16);
          if (i % 2 === 0) b.addDrum(start + i * 0.5, DRUM_MIDI.KICK, 0.76, 0.2);
        }
      } else if (bar === 2) {
        // 第 11 小节：16 分滚军鼓（每拍 4 击）
        for (let i = 0; i < 16; i += 1) {
          b.addDrum(start + i * 0.25, DRUM_MIDI.SNARE, 0.66 + i * 0.018, 0.12);
          if (i % 4 === 0) b.addDrum(start + i * 0.25, DRUM_MIDI.KICK, 0.82, 0.18);
        }
      } else {
        // 第 12 小节前 3 拍：极速 32 分滚军鼓（每拍 8 击）推至满格 1.0！
        for (let i = 0; i < 24; i += 1) {
          b.addDrum(start + i * 0.125, DRUM_MIDI.SNARE, clamp(0.76 + i * 0.01, 0.75, 1.0), 0.09);
        }
        // 第 12 小节第 4 拍（拍 47..48）：暴风眼真空急停，仅留一声高空信号音！
        b.addNote(47.0, 0.36, 88, 0.94, 'lead', { gate: 0.72 });
      }
    }

    // Build-Up 上升螺旋主旋律（拍 32..47）
    const riserNotes = [
      // Bar 9 (Dm9)
      74, 77, 81, 77, 74, 77, 81, 84,
      // Bar 10 (Am7)
      76, 81, 84, 81, 76, 81, 84, 86,
      // Bar 11 (FMaj7)
      77, 81, 84, 86, 81, 84, 86, 88,
      // Bar 12 (E7 前 3 拍高能盘旋)
      83, 86, 88, 86, 88, 91,
    ];
    for (let i = 0; i < riserNotes.length; i += 1) {
      const ramp = i / riserNotes.length;
      b.addNote(32 + i * 0.5, 0.48, riserNotes[i], clamp(0.68 + ramp * 0.3, 0.65, 0.98), 'lead', {
        gate: 0.84,
      });
    }

    // === Section 4（拍 48..80，22.50~37.50s）：超新星 Drop · 8 小节全声部史诗爆发！ ===
    for (let round = 0; round < 2; round += 1) {
      const roundOffset = 48 + round * 16;
      b.addDrum(roundOffset, DRUM_MIDI.CRASH, 1.0, 1.1);

      for (let bar = 0; bar < 4; bar += 1) {
        const start = roundOffset + bar * 4;
        const p = EPIC_PROG[bar];
        const wideChord = [p.chord[0], p.chord[1], p.chord[2], p.chord[3], p.chord[1] + 12];

        // 满载侧链感电子交响和弦（1 拍重击 + 1.5 切分 + 2.5 重击 + 3.5 推进）
        b.addChord(start + 0.0, 0.75, wideChord, 0.88, { gate: 0.84 });
        b.addChord(start + 0.75, 0.75, wideChord, 0.82, { gate: 0.84 });
        b.addChord(start + 1.5, 0.5, p.chord, 0.78, { gate: 0.82 });
        b.addChord(start + 2.0, 0.75, wideChord, 0.9, { gate: 0.84 });
        b.addChord(start + 2.75, 0.75, wideChord, 0.82, { gate: 0.84 });
        b.addChord(start + 3.5, 0.5, p.chord, 0.84, { gate: 0.82 });

        // 十六分/八分强泵感八度电子低音
        for (let step = 0; step < 8; step += 1) {
          const isUp = step % 2 === 1;
          b.addNote(
            start + step * 0.5,
            0.46,
            isUp ? p.bass + 12 : p.bass,
            isUp ? 0.86 : 0.98,
            'bass',
            { gate: 0.84 }
          );
        }

        // 炸裂 Four-on-the-Floor 四拍底鼓 + 重击军鼓 + 明亮反拍开镲
        for (let beat = 0; beat < 4; beat += 1) {
          b.addDrum(start + beat, DRUM_MIDI.KICK, 1.0, 0.28);
          b.addDrum(start + beat + 0.5, DRUM_MIDI.OPEN_HAT, 0.78, 0.28);
          b.addDrum(start + beat + 0.25, DRUM_MIDI.CLOSED_HAT, 0.52, 0.12);
          b.addDrum(start + beat + 0.75, DRUM_MIDI.CLOSED_HAT, 0.56, 0.12);
          if (beat === 1 || beat === 3) {
            b.addDrum(start + beat, DRUM_MIDI.SNARE, 0.96, 0.26);
          }
        }
        if (bar === 3) {
          // 每 4 小节结尾震撼鼓花
          b.addDrum(start + 3.25, DRUM_MIDI.SNARE, 0.82, 0.16);
          b.addDrum(start + 3.5, DRUM_MIDI.SNARE, 0.92, 0.16);
          b.addDrum(start + 3.75, DRUM_MIDI.SNARE, 0.98, 0.16);
        }
      }
    }

    // Drop 主副歌旋律 第 1 轮（拍 48..64）：极致抓耳的高亢史诗主题
    b.addPhrase(
      48,
      [
        // Am9
        [76, 0.75, 0.96], [81, 0.75, 1.0], [83, 0.5, 0.94], [84, 1.0, 1.0], [83, 0.5, 0.92], [81, 0.5, 0.94],
        // FMaj7
        [79, 0.75, 0.94], [81, 0.75, 0.98], [76, 1.0, 0.96], [84, 0.5, 0.98], [83, 0.5, 0.94], [81, 0.5, 0.92],
        // Cadd9
        [79, 0.75, 0.96], [84, 0.75, 1.0], [86, 0.5, 0.98], [88, 1.0, 1.0], [86, 0.5, 0.96], [84, 0.5, 0.94],
        // G6
        [83, 0.75, 0.96], [84, 0.75, 0.98], [86, 0.5, 0.96], [83, 1.0, 0.96], [79, 1.0, 0.92],
      ],
      'lead',
      0.96,
      { gate: 0.9 }
    );

    // Drop 主副歌旋律 第 2 轮（拍 64..80）：冲破云霄的巅峰升华变奏
    b.addPhrase(
      64,
      [
        // Am9：高音区爆发
        [88, 0.75, 1.0], [86, 0.75, 0.96], [84, 0.5, 0.94], [88, 0.5, 1.0], [86, 0.5, 0.96], [84, 0.5, 0.94], [81, 0.5, 0.92],
        // FMaj7
        [84, 0.75, 0.98], [86, 0.75, 1.0], [88, 1.0, 1.0], [86, 0.5, 0.96], [84, 0.5, 0.94], [81, 0.5, 0.92],
        // Cadd9：全曲最高顶点 G6(91)
        [88, 0.75, 1.0], [91, 0.75, 1.0], [88, 0.5, 0.96], [86, 1.0, 0.98], [84, 0.5, 0.94], [86, 0.5, 0.96],
        // G6：辉煌回旋落地
        [88, 0.75, 1.0], [86, 0.75, 0.96], [83, 0.5, 0.94], [86, 0.5, 0.96], [83, 0.5, 0.92], [81, 0.5, 0.9], [79, 0.5, 0.88],
      ],
      'lead',
      0.98,
      { gate: 0.9 }
    );

    // === Section 5（拍 80..96，37.50~45.00s）：余晖折叠 · 逐层收回衔回序幕 ===
    b.addDrum(80, DRUM_MIDI.CRASH, 0.86, 1.0);
    for (let bar = 0; bar < 4; bar += 1) {
      const start = 80 + bar * 4;
      const p = EPIC_PROG[bar];
      const fade = 1 - bar * 0.14;

      // 低音渐归深沉
      for (let step = 0; step < 8; step += 1) {
        if (bar === 3 && step >= 6) break;
        b.addNote(start + step * 0.5, 0.46, p.bass, clamp((step % 2 === 0 ? 0.78 : 0.54) * fade, 0.32, 0.84), 'bass', {
          gate: 0.82,
        });
      }

      // 前两小节温暖长和弦，后两小节回归星尘琶音
      if (bar < 2) {
        b.addChord(start, 3.6, p.chord, 0.64 * fade, { strum: 0.04, gate: 0.92 });
        b.addDrum(start, DRUM_MIDI.KICK, 0.72 * fade, 0.24);
        b.addDrum(start + 2.0, DRUM_MIDI.KICK, 0.64 * fade, 0.24);
        b.addDrum(start + 1.0, DRUM_MIDI.CLOSED_HAT, 0.42 * fade, 0.16);
        b.addDrum(start + 3.0, DRUM_MIDI.CLOSED_HAT, 0.42 * fade, 0.16);
      } else {
        b.addChord(start, 2.5, p.chord, 0.44 * fade, { strum: 0.06, gate: 0.9 });
      }

      // 晶莹琶音贯穿归航
      for (let step = 0; step < 8; step += 1) {
        if (bar === 3 && step === 7) break;
        b.addNote(start + step * 0.5, 0.48, p.arp[step], clamp((0.68 - bar * 0.07), 0.38, 0.72), 'lead', {
          gate: 0.88,
        });
      }
    }

    return b.build([
      {
        startBeat: 0,
        endBeat: 16,
        label: '星尘展开 · 深空低音脉冲',
        mood: 'intro',
        cue: '深沉低音脉冲与晶莹星际琶音轻柔唤醒绿色低电平山谷',
      },
      {
        startBeat: 16,
        endBeat: 32,
        label: '折纸蓄势 · 史诗和声初现',
        mood: 'build',
        cue: '宽阔和弦与心跳底鼓合流，频谱山脉由翠绿跃入琥珀黄区',
      },
      {
        startBeat: 32,
        endBeat: 48,
        label: '临界爬升 · 滚军鼓 Build-Up',
        mood: 'buildup',
        cue: '8→16→32 分滚军鼓推升至极限后骤停一拍——准备迎接 Drop！',
      },
      {
        startBeat: 48,
        endBeat: 80,
        label: '超新星 Drop · 频谱交响爆发',
        mood: 'drop',
        cue: '全声部满载炸裂！强力四拍底鼓与高亢副歌冲爆 <meter> 红区！',
      },
      {
        startBeat: 80,
        endBeat: 96,
        label: '余晖折叠 · 星轨归航',
        mood: 'outro',
        cue: '厚重交响声部逐层折叠，留下一缕晶莹琶音无缝衔回序幕',
      },
    ]);
  }

  // -------------------------------------------------------------------------
  // 曲目 4：never_gonna — 《Never Gonna Give You Up》（原版 MIDI 118 BPM · 4,291 音符 · 209.54s）
  // 源自 Never-Gonna-Give-You-Up-3.mid 裁剪前导留白并四声部精编（开场 9 连电子滚鼓 + 经典 Hook + 主唱 + 80s 和弦 + Funky 贝斯）
  // -------------------------------------------------------------------------
  function buildNeverGonnaScore() {
    const STEM_NAMES = ['lead', 'chord', 'bass', 'drums'];
    const PACKED = ',s,1c,3b;,6,1e,2r;d,s,1c,3b;,6,1e,2n;p,s,1b,3b;,6,1e,2r;d,s,19,3b;,6,1c,2n;d,s,19,3b;,6,1b,2r;c,s,17,3b;,6,19,2v;d,s,17,3b;,6,19,2v;d,s,15,3b;,6,17,2v;c,s,15,3b;d,1y,21,2c;,1s,1m,1x;,1s,1p,1t;,1s,1t,1x;,c,13,2q;,6,10,2r;,6,16,23;q,c,13,2q;,6,1a,2b;c,c,13,2u;d,6,12,2n;,6,13,27;,6,16,23;d,c,1c,2q;c,1y,23,2c;,36,1k,1x;,36,1o,1t;,36,1r,1x;,c,1a,2u;,6,16,27;d,6,16,27;d,c,18,2u;,6,10,2n;,6,16,27;p,c,18,2u;,6,1a,2b;q,1b,1w,2c;,6,12,2r;,6,13,23;,6,16,23;p,c,15,2u;,6,1a,2f;d,c,18,2q;c,1y,23,28;,1s,1k,1x;,1s,1o,1t;,1s,1r,1t;,c,15,2q;,6,10,2n;,6,16,23;q,c,15,2u;,6,1a,2b;d,c,15,2u;c,6,12,2n;,6,13,2b;,6,16,27;d,c,1c,2q;d,1y,25,2c;,36,1m,1t;,36,1p,1x;,36,1t,1x;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,23;q,c,1a,2u;,6,1a,2f;c,c,1a,2u;d,c,28,2c;,c,1a,2q;,6,12,2r;,6,13,27;,6,16,23;d,c,26,2c;,c,1c,2u;c,c,25,2c;,6,1a,2b;d,2b,21,2c;,c,1a,2u;d,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,6,12,2r;,6,13,23;,6,16,23;c,c,1c,2u;d,1y,23,2c;,36,1k,1x;,36,1o,1t;,36,1r,1x;,c,1a,2u;,6,16,23;d,6,16,23;d,c,18,2u;,6,10,2r;,6,16,23;p,c,18,2u;,6,1a,2b;p,4s,1w,2c;,6,12,2r;,6,13,27;,6,16,27;q,c,18,2u;,6,1a,2b;d,c,18,2u;c,1s,1k,1x;,1s,1o,1x;,1s,1r,1x;,c,15,2u;,6,10,2r;,6,16,23;q,c,15,2u;,6,1a,2b;c,c,15,2u;d,6,12,2n;,6,13,27;,6,16,23;d,c,1c,2u;d,36,1m,1t;,36,1p,1t;,36,1t,1t;,c,1a,2u;,6,1a,2b;p,6,10,2r;,6,16,23;p,c,18,2u;,6,1a,2b;q,c,28,28;,8,1m,1t;,8,1y,25;,c,18,2u;,6,12,2n;,6,13,27;,6,16,23;d,c,26,2c;,8,1p,1p;,8,21,25;,c,18,2q;c,c,25,28;,8,1m,1p;,8,1y,29;,6,1a,2b;d,2b,21,2c;,8,1p,1t;,8,21,29;,c,1d,2u;d,1f,1m,1x;,1f,1p,1x;,1f,1t,1x;,4j,1w,19;,c,13,2u;,6,10,2n;,6,16,27;p,c,13,2u;,6,1a,2b;d,c,13,2u;c,6,12,2n;,6,13,27;,6,16,27;d,c,1c,2u;d,1y,23,28;,36,1k,1x;,36,1o,1x;,36,1r,1t;,c,1a,2u;,6,16,27;d,6,16,23;c,c,18,2u;,6,10,2n;,6,16,23;q,c,18,2q;,6,1a,2b;p,1b,1w,2c;,6,12,2n;,6,13,27;,6,16,27;d,c,1u,19;d,c,1t,15;,c,15,2u;,6,1a,2f;c,c,1r,19;,c,18,2u;d,1y,23,2c;,1f,1k,1t;,1f,1o,1t;,1f,1r,1x;,46,1t,19;,c,15,2u;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2b;d,c,15,2u;d,6,12,2r;,6,13,27;,6,16,27;d,c,1c,2u;c,1y,25,28;,36,1m,1x;,36,1p,1x;,36,1t,1x;,c,1a,2u;,6,1a,2b;q,6,10,2n;,6,16,23;p,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,c,28,2c;,c,1a,2u;,6,12,2r;,6,13,23;,6,16,23;c,c,26,28;,c,1c,2u;d,c,25,2c;,6,1a,2b;d,2b,21,28;,c,1a,2u;c,1f,1m,1t;,1f,1p,1x;,1f,1t,1t;,c,13,2u;,6,10,2n;,6,16,23;q,c,13,2u;,6,1a,2b;d,c,13,2u;c,6,12,2r;,6,13,23;,6,16,23;d,c,1c,2q;d,1y,23,28;,36,1k,1x;,36,1o,1x;,36,1r,1x;,c,1a,2u;,6,16,23;c,6,16,27;d,c,18,2u;,6,10,2r;,6,16,27;q,c,18,2u;,6,1a,2f;p,5u,1w,2c;,6,12,2r;,6,13,27;,6,16,27;p,c,18,2u;,6,1a,2b;d,c,18,2u;d,c,15,2u;,6,10,2r;,6,16,27;p,d,1m,1x;,d,1p,1x;,d,1t,1x;,c,15,2u;,6,1a,2f;d,c,15,2u;d,3w,1m,1x;,3w,1p,1x;,3w,1t,1t;,6,12,2r;,6,13,23;,6,16,27;c,c,1c,2q;d,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,13,23;,6,16,27;,6,19,23;d,6,13,27;,6,19,23;d,8,21,1p;,8,2d,21;,c,18,2u;,6,17,23;,6,1a,2b;d,8,21,1p;,8,2d,21;,6,17,27;c,8,21,1p;,8,2d,1x;,c,18,2u;,6,12,2n;,6,13,23;,6,16,27;,6,19,27;d,8,21,1p;,8,2d,21;,c,18,2u;,6,13,23;,6,19,23;d,6,17,27;,6,1a,2b;c,8,21,1p;,8,2d,21;,c,1d,2u;,6,17,23;d,4y,1i,1x;,4y,1m,1x;,4y,1p,1t;,4y,1t,1x;,c,1a,2u;,6,10,2r;,6,16,27;q,c,21,38;,c,1a,2q;,6,1a,2b;c,c,1a,2u;d,n,21,38;,6,12,2n;,6,13,27;,6,16,23;d,c,1d,2u;c,n,1y,38;,c,1c,2u;,6,16,27;d,6,16,23;d,n,21,34;,p,18,2u;,6,10,2r;,6,16,27;p,z,23,34;,c,1a,2u;,6,1a,2b;q,6,12,2n;,6,13,23;,6,16,27;p,c,15,2u;,6,1a,2b;d,c,18,2u;d,4y,1k,1t;,4y,1o,1x;,4y,1r,1x;,c,1a,2q;,6,10,2n;,6,16,27;p,n,20,38;,c,18,2u;,6,1a,2b;d,c,1a,2q;c,n,1y,34;,6,12,2r;,6,13,23;,6,16,27;d,c,1d,2u;d,z,20,34;,c,1c,2u;,6,1a,2b;p,6,10,2r;,6,16,23;d,c,1y,34;d,z,1w,38;,6,1a,2f;p,6,12,2r;,6,13,27;,6,16,27;q,c,15,2u;,6,1a,2f;c,c,18,2u;d,4y,1i,1x;,4y,1m,1x;,4y,1p,1x;,4y,1t,1x;,c,1a,2u;,6,10,2n;,6,16,27;p,c,1y,34;,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,n,1y,38;,6,12,2r;,6,13,27;,6,16,23;d,c,1d,2u;c,n,20,38;,c,1c,2u;,6,16,23;d,6,16,27;d,n,21,34;,p,18,2u;,6,10,2r;,6,16,27;p,n,1y,38;,c,1a,2u;,6,1a,2b;p,6,12,2r;,6,13,2b;,6,16,27;q,n,1w,38;,c,1a,2u;,6,1a,2f;d,c,1a,2u;c,z,28,34;,1s,1m,1x;,1s,1p,1t;,1s,1t,1t;,1s,1w,1t;,c,13,2u;,6,10,2n;,6,16,23;q,c,13,2q;,6,1a,2b;c,c,13,2u;d,n,28,38;,6,12,2n;,6,13,23;,6,16,23;d,c,13,2u;d,20,23,34;,2u,1k,1t;,2u,1o,1x;,2u,1r,1t;,c,18,2u;,6,1a,2b;p,6,10,2n;,6,16,27;p,c,18,2u;,6,1a,2b;d,c,18,2q;d,c,18,2u;,6,12,2r;,6,13,27;,6,16,27;p,c,15,2q;,6,1a,2b;d,c,18,2u;d,4y,1i,1x;,4y,1m,1t;,4y,1p,1x;,4y,1t,1t;,c,1a,2u;,6,10,2r;,6,16,27;p,c,1y,38;,c,1a,2u;,6,1a,2b;d,c,1a,2q;d,n,1y,38;,6,12,2r;,6,13,27;,6,16,23;c,c,1d,2u;d,n,20,34;,c,1c,2u;,6,16,27;d,6,16,27;c,n,21,34;,p,18,2u;,6,10,2r;,6,16,23;q,n,1y,38;,c,1a,2u;,6,1a,2b;p,n,21,38;,6,12,2n;,6,13,27;,6,16,23;q,n,23,34;,c,15,2u;,6,1a,2b;c,c,18,2u;d,4y,1k,1t;,4y,1o,1x;,4y,1r,1t;,c,1a,2q;,6,10,2n;,6,16,27;q,n,20,34;,c,18,2u;,6,1a,2b;c,c,1a,2u;d,n,1y,34;,6,12,2n;,6,13,27;,6,16,27;d,c,1d,2u;c,z,20,38;,c,1c,2u;,6,1a,2b;q,6,10,2r;,6,16,23;d,c,1y,38;c,z,1w,38;,6,1a,2b;q,6,12,2r;,6,13,27;,6,16,27;p,c,15,2u;,6,1a,2b;d,c,18,2u;c,5b,1i,1t;,5b,1m,1x;,5b,1p,1x;,5b,1t,1t;,5n,1w,1d;,5n,28,1p;,c,1a,2u;,6,10,2r;,6,16,27;q,c,1y,34;,c,1a,2u;,6,1a,2b;d,c,1a,2u;c,n,1y,38;,6,12,2n;,6,13,27;,6,16,27;d,c,1d,2q;d,n,20,34;,c,1c,2u;,6,16,23;c,6,16,23;d,n,21,38;,p,18,2u;,6,10,2r;,6,16,27;q,n,1y,38;,c,1a,2u;,6,1a,2b;p,n,1w,34;,6,12,2n;,6,13,23;,6,16,23;p,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,c,23,38;,1s,1i,1x;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,27;p,c,23,34;,p,1t,1d;,p,25,1l;,c,13,2q;,6,1a,2b;d,c,13,2u;d,n,23,38;,6,12,2n;,6,13,27;,6,16,23;c,c,13,2u;d,n,25,38;,36,1k,1t;,36,1o,1x;,36,1r,1x;,p,23,1p;,c,18,2u;,6,1a,2b;q,2d,23,34;,6,10,2n;,6,16,23;c,6,19,23;d,p,1p,1d;,p,21,1l;,c,18,2q;,6,17,2b;,6,1a,2b;d,c,18,2u;,6,17,27;c,c,18,2u;,6,12,2r;,6,13,23;,6,16,27;,6,17,23;q,5n,1m,1h;,5n,1y,1l;,c,15,2q;,6,1a,2b;d,c,18,2u;c,3f,21,38;,5b,1p,1t;,5b,1r,1x;,5b,1u,1x;,5b,1y,1x;,c,1a,2u;,6,10,2n;,6,16,23;q,c,1a,2u;,6,1a,2b;c,c,1a,2u;d,6,12,2r;,6,13,23;,6,16,27;d,c,1d,2q;d,c,1c,2u;,6,16,23;c,6,16,23;d,p,18,2u;,6,10,2r;,6,16,23;p,n,23,34;,c,1a,2u;,6,1a,2b;q,n,25,38;,6,12,2n;,6,13,23;,6,16,23;p,n,21,34;,c,15,2q;,6,1a,2b;d,c,18,2u;d,c,23,34;,5b,1o,1x;,5b,1r,1t;,5b,1t,1x;,5n,1w,1x;,c,1a,2u;,6,10,2r;,6,16,27;p,c,23,34;,c,18,2u;,6,1a,2b;d,c,1a,2q;c,n,23,38;,6,12,2n;,6,13,27;,6,16,27;d,c,1d,2u;d,n,25,34;,c,1c,2u;,6,1a,2b;p,n,23,34;,6,10,2n;,6,16,27;q,n,1w,34;,6,1a,2b;p,1b,1w,38;,6,12,2r;,6,13,23;,6,16,23;q,c,15,2u;,6,1a,2f;c,c,18,2u;d,5b,1p,1t;,5b,1r,1t;,5b,1u,1x;,5b,1y,1t;,c,1a,2u;,6,10,2n;,6,16,23;p,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,6,12,2r;,6,13,2b;,6,16,27;d,c,1d,2q;c,c,1c,2u;,6,16,23;d,6,16,27;d,n,1y,34;,c,18,2u;,6,10,2r;,6,16,27;p,n,20,34;,c,1a,2u;,6,1a,2f;q,n,21,38;,6,12,2r;,6,13,27;,6,16,27;p,n,1y,38;,c,15,2u;,6,1a,2f;d,c,18,2u;c,p,1p,1x;,p,1r,1x;,p,1u,1t;,p,1y,1t;,c,1a,2u;,6,10,2n;,6,16,23;q,n,23,34;,c,18,2u;,6,1a,2b;d,d,1p,1x;,d,1r,1x;,d,1u,1t;,d,1y,1t;,c,1a,2u;c,n,25,34;,6,12,2n;,6,13,23;,6,16,27;d,c,1d,2q;d,1n,23,34;,36,1r,1x;,36,1w,1x;,36,20,1x;,c,1c,2u;,6,19,27;,6,1a,2b;c,6,19,23;d,6,10,2n;,6,13,27;,6,16,27;,6,19,23;d,6,13,27;,6,19,23;d,8,1k,1l;,8,1w,1l;,8,28,21;,6,17,27;,6,1a,2b;c,8,1k,1l;,8,1w,25;,8,28,25;,6,17,27;d,c,1w,34;,6,12,2r;,6,13,27;,6,16,27;,6,19,23;d,c,1y,34;,6,13,27;,6,19,27;c,c,21,34;,c,15,2u;,6,17,23;,6,1a,2b;d,c,1y,38;,c,18,2u;,6,17,27;d,z,25,34;,1s,1m,1x;,1s,1p,1x;,1s,1t,1t;,11,1w,1l;,11,21,1h;,1y,2d,1l;,c,13,2u;,6,10,2r;,6,16,27;p,c,13,2q;,6,1a,2f;d,c,13,2u;d,n,25,34;,o,1t,1l;,o,1w,1h;,o,21,1h;,6,12,2n;,6,13,23;,6,16,23;c,c,1c,2u;d,20,23,34;,36,1k,1x;,36,1o,1x;,36,1r,1x;,o,1w,1h;,o,20,1h;,1y,2f,1h;,c,1a,2u;,6,16,23;d,6,16,27;c,c,18,2u;,6,10,2r;,6,16,23;q,c,18,2u;,6,1a,2b;p,c,1w,38;,1b,28,2c;,6,12,2r;,6,13,27;,6,16,23;d,c,1y,34;d,c,21,34;,c,15,2q;,6,1a,2b;c,c,1y,38;,c,18,2u;d,z,23,38;,1f,1h,1x;,1f,1k,1t;,1f,1o,1x;,11,1r,1l;,11,1w,1l;,11,20,1h;,1y,2f,1h;,c,15,2u;,6,10,2n;,6,16,23;q,c,15,2u;,6,1a,2b;c,c,15,2u;d,n,23,34;,o,1r,1h;,o,1w,1h;,o,20,1l;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2u;c,z,21,34;,36,1m,1x;,36,1p,1x;,36,1t,1x;,o,1y,1h;,1y,2h,1l;,c,1a,2u;,6,1a,2f;q,6,10,2n;,6,16,23;d,c,20,34;c,n,1y,34;,c,1a,2q;,6,1a,2b;d,c,1a,2u;d,c,1w,34;,c,2k,1h;,c,1a,2u;,6,12,2r;,6,13,27;,6,16,23;c,c,1y,38;,c,2i,1l;,c,1c,2u;d,c,21,38;,c,2h,1h;,6,1a,2b;d,c,1y,38;,2b,2d,1h;,c,1a,2u;d,1b,21,34;,1s,1m,1x;,1s,1p,1x;,1s,1t,1t;,c,13,2u;,6,10,2r;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;c,n,23,34;,6,12,2n;,6,13,27;,6,16,23;d,c,1c,2q;d,z,20,34;,2u,1k,1x;,2u,1o,1x;,2u,1r,1x;,1y,2f,1h;,c,1a,2u;,6,16,27;d,6,16,23;c,c,18,2u;,6,10,2r;,6,16,27;d,c,1y,34;d,n,1w,34;,c,18,2q;,6,1a,2b;p,n,1w,34;,4s,28,2c;,6,12,2r;,6,13,23;,6,16,23;q,20,23,38;,c,18,2u;,6,1a,2b;c,c,18,2q;d,1f,1h,1t;,1f,1k,1t;,1f,1o,1x;,11,1r,1l;,11,1w,1l;,11,20,1l;,c,15,2u;,6,10,2n;,6,16,23;p,c,15,2q;,6,1a,2b;d,c,15,2u;d,2p,21,34;,35,1t,1l;,35,1y,1h;,35,21,1h;,6,12,2r;,6,13,23;,6,16,23;d,c,1c,2u;c,36,1m,1x;,36,1p,1t;,36,1t,1x;,c,1a,2u;,6,1a,2b;q,6,10,2r;,6,16,23;p,8,1k,1l;,8,1w,1p;,8,28,25;,c,18,2q;,6,1a,2b;d,8,1k,1l;,8,1w,1l;,8,28,21;c,c,1w,34;,c,2k,1h;,c,18,2u;,6,12,2r;,6,13,23;,6,16,27;d,c,1y,38;,c,2i,1h;,c,18,2u;d,c,21,38;,c,2h,1h;,6,1a,2f;d,c,1y,38;,2b,2d,1l;,c,1d,2u;c,z,25,34;,1s,1m,1t;,1s,1p,1t;,11,1r,1l;,1s,1t,1t;,11,1w,1l;,11,21,1h;,c,13,2u;,6,10,2r;,6,16,23;q,c,13,2q;,6,1a,2b;c,c,13,2u;d,n,25,38;,o,1r,1l;,o,1w,1l;,o,21,1h;,6,12,2r;,6,13,27;,6,16,27;d,c,1c,2u;d,20,23,34;,36,1k,1x;,36,1o,1t;,36,1r,1t;,23,1w,1h;,23,20,1h;,1y,2f,1h;,c,1a,2u;,6,16,27;c,6,16,23;d,c,18,2u;,6,10,2r;,6,16,23;p,c,18,2q;,6,1a,2b;q,c,1w,34;,1b,28,2c;,6,12,2r;,6,13,27;,6,16,27;d,c,1y,38;c,c,21,38;,c,15,2u;,6,1a,2b;d,c,1y,34;,c,18,2u;d,1b,28,34;,1f,1h,1x;,1f,1k,1x;,1f,1o,1t;,11,1w,1l;,11,20,1h;,11,23,1h;,1y,2f,1h;,c,15,2u;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2b;d,c,15,2u;d,n,20,38;,o,1w,1l;,o,20,1h;,o,23,1h;,6,12,2n;,6,13,27;,6,16,23;c,c,1c,2u;d,z,21,38;,36,1m,1x;,36,1p,1x;,36,1t,1t;,11,1y,1h;,11,21,1h;,1y,2h,1h;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,27;d,c,20,38;,c,1r,1h;,c,1w,1h;,c,20,1l;d,n,1y,34;,o,1p,1h;,o,1t,1h;,o,1y,1h;,c,1a,2u;,6,1a,2f;d,c,1a,2u;c,c,1w,38;,c,2k,1h;,c,1a,2u;,6,12,2r;,6,13,27;,6,16,27;d,c,1y,38;,c,2i,1h;,c,1c,2u;d,c,21,34;,c,2h,1l;,6,1a,2b;c,c,1y,34;,2b,2d,1l;,c,1a,2u;d,1b,21,34;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,23;q,c,13,2q;,6,1a,2b;c,c,13,2u;d,n,23,34;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2u;c,z,20,34;,36,1k,1t;,36,1o,1x;,36,1r,1x;,1y,2f,1l;,c,1a,2u;,6,16,23;d,6,16,27;d,c,18,2u;,6,10,2n;,6,16,23;d,c,1y,38;c,z,1w,34;,c,18,2u;,6,1a,2b;q,5u,28,2c;,6,12,2n;,6,13,23;,6,16,27;p,n,1w,34;,c,18,2u;,6,1a,2b;d,c,18,2u;c,1b,23,38;,d,1k,1x;,d,1o,1x;,d,1r,1t;,11,1w,1l;,11,20,1h;,c,15,2u;,6,10,2n;,6,16,27;q,c,15,2u;,6,1a,2f;d,c,15,2u;c,32,21,38;,3w,1m,1t;,3w,1p,1x;,3w,1t,1x;,2t,1w,1h;,2t,21,1h;,6,12,2r;,6,13,23;,6,16,23;d,c,1c,2u;d,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,13,27;,6,16,23;,6,19,27;d,6,13,2b;,6,19,2b;d,8,21,1l;,8,2d,25;,c,18,2q;,6,17,23;,6,1a,2f;c,8,21,1l;,8,2d,21;,6,17,23;d,8,21,1l;,8,2d,25;,c,18,2u;,6,12,2n;,6,13,2b;,6,16,27;,6,19,27;d,8,21,1p;,8,2d,25;,c,18,2u;,6,13,23;,6,19,27;c,6,17,27;,6,1a,2b;d,8,21,1p;,8,2d,25;,c,1d,2u;,6,17,27;d,4y,1i,1x;,4y,1m,1t;,4y,1p,1t;,4y,1t,1x;,c,1a,2u;,6,10,2r;,6,16,27;p,c,1a,2q;,6,1a,2b;d,c,1a,2u;d,n,1y,34;,6,12,2r;,6,13,23;,6,16,23;c,c,1d,2u;d,n,20,34;,c,1c,2u;,6,16,27;d,6,16,23;d,c,21,34;,p,18,2u;,6,10,2r;,6,16,27;p,n,21,38;,c,1a,2u;,6,1a,2b;p,n,23,34;,6,12,2r;,6,13,27;,6,16,27;q,z,20,34;,c,15,2u;,6,1a,2b;d,c,18,2u;c,4y,1k,1x;,4y,1o,1x;,4y,1r,1x;,c,1a,2u;,6,10,2r;,6,16,23;d,c,1y,34;d,4h,1w,38;,c,18,2u;,6,1a,2f;c,c,1a,2q;d,6,12,2r;,6,13,23;,6,16,23;d,c,1d,2u;d,c,1c,2u;,6,1a,2b;p,6,10,2n;,6,16,23;p,6,1a,2b;q,6,12,2n;,6,13,27;,6,16,27;p,c,15,2u;,6,1a,2b;d,c,18,2q;d,4y,1i,1x;,4y,1m,1x;,4y,1p,1t;,4y,1t,1x;,c,1a,2u;,6,10,2r;,6,16,27;p,c,1y,38;,c,1a,2q;,6,1a,2b;d,c,1a,2u;c,n,1y,34;,6,12,2n;,6,13,27;,6,16,23;d,c,1d,2u;d,n,20,34;,c,1c,2u;,6,16,27;d,6,16,23;c,n,21,34;,p,18,2u;,6,10,2r;,6,16,23;q,n,1y,38;,c,1a,2u;,6,1a,2f;p,6,12,2n;,6,13,2b;,6,16,27;q,n,1w,38;,c,1a,2u;,6,1a,2b;c,c,1a,2u;d,z,28,38;,1s,1m,1x;,1s,1p,1t;,1s,1t,1t;,1s,1w,1x;,c,13,2u;,6,10,2n;,6,16,23;p,c,13,2q;,6,1a,2b;d,c,13,2q;d,n,28,34;,6,12,2r;,6,13,27;,6,16,27;d,c,13,2q;c,1b,23,38;,2u,1k,1t;,2u,1o,1x;,2u,1r,1x;,c,18,2u;,6,1a,2b;q,6,10,2n;,6,16,27;p,n,25,34;,c,18,2u;,6,1a,2f;d,c,18,2q;d,n,23,34;,c,18,2q;,6,12,2n;,6,13,27;,6,16,23;p,n,21,34;,c,15,2u;,6,1a,2b;d,c,18,2q;c,4y,1i,1x;,4y,1m,1t;,4y,1p,1t;,4y,1t,1x;,c,1a,2u;,6,10,2r;,6,16,27;q,c,1y,38;,c,1a,2u;,6,1a,2b;d,c,1a,2u;c,n,1y,38;,6,12,2r;,6,13,23;,6,16,27;d,c,1d,2u;d,n,20,34;,c,1c,2u;,6,16,23;c,6,16,27;d,n,21,34;,p,18,2u;,6,10,2r;,6,16,27;q,n,1y,34;,c,1a,2u;,6,1a,2b;p,n,21,34;,6,12,2n;,6,13,2b;,6,16,23;p,n,23,34;,c,15,2u;,6,1a,2b;d,c,18,2u;d,4y,1k,1t;,4y,1o,1t;,4y,1r,1t;,c,1a,2u;,6,10,2r;,6,16,23;p,n,20,34;,c,18,2u;,6,1a,2b;d,c,1a,2u;d,n,1y,34;,6,12,2n;,6,13,23;,6,16,27;c,c,1d,2u;d,1b,20,34;,c,1c,2u;,6,1a,2f;p,6,10,2r;,6,16,27;d,c,1y,38;d,20,1w,38;,6,1a,2b;p,6,12,2n;,6,13,27;,6,16,27;q,c,15,2u;,6,1a,2b;c,c,18,2q;d,5b,1i,1x;,5b,1m,1x;,5b,1p,1x;,5b,1t,1x;,5n,1w,1d;,5n,28,1l;,c,1a,2u;,6,10,2n;,6,16,27;q,c,1y,34;,c,1a,2u;,6,1a,2b;c,c,1a,2q;d,n,1y,38;,6,12,2n;,6,13,27;,6,16,23;d,c,1d,2u;c,n,20,34;,c,1c,2u;,6,16,23;d,6,16,23;d,n,21,34;,p,18,2u;,6,10,2r;,6,16,27;p,n,1y,38;,c,1a,2u;,6,1a,2b;q,n,1w,34;,6,12,2r;,6,13,23;,6,16,27;p,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,n,23,38;,1s,1i,1t;,1s,1m,1t;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,27;p,c,23,34;,p,1t,1d;,p,25,1p;,c,13,2u;,6,1a,2b;d,c,13,2u;c,n,23,38;,6,12,2r;,6,13,27;,6,16,27;d,c,13,2u;d,n,25,34;,36,1k,1x;,36,1o,1t;,36,1r,1t;,p,23,1l;,c,18,2u;,6,1a,2b;p,2d,23,34;,6,10,2r;,6,16,23;d,6,19,27;d,p,1p,1d;,p,21,1l;,c,18,2u;,6,17,27;,6,1a,2b;c,c,18,2u;,6,17,2b;d,c,18,2u;,6,12,2r;,6,13,23;,6,16,23;,6,17,23;q,5n,1m,1d;,5n,1y,1l;,c,15,2u;,6,1a,2f;c,c,18,2u;d,3f,21,38;,5b,1p,1x;,5b,1r,1t;,5b,1u,1x;,5b,1y,1x;,c,1a,2u;,6,10,2r;,6,16,23;p,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,6,12,2r;,6,13,27;,6,16,23;c,c,1d,2u;d,c,1c,2u;,6,16,23;d,6,16,27;d,p,18,2u;,6,10,2r;,6,16,23;p,n,23,38;,c,1a,2u;,6,1a,2f;p,n,25,38;,6,12,2r;,6,13,2b;,6,16,23;q,n,21,34;,c,15,2u;,6,1a,2b;d,c,18,2u;c,c,23,34;,5b,1o,1x;,5b,1r,1x;,5b,1t,1x;,5b,1w,1x;,c,1a,2u;,6,10,2n;,6,16,27;q,c,23,38;,c,18,2u;,6,1a,2b;c,c,1a,2u;d,n,23,38;,6,12,2n;,6,13,27;,6,16,27;d,c,1d,2u;d,n,25,38;,c,1c,2u;,6,1a,2b;p,n,23,34;,6,10,2r;,6,16,23;p,n,1w,34;,6,1a,2b;q,1b,1w,34;,6,12,2n;,6,13,2b;,6,16,27;p,c,15,2u;,6,1a,2b;d,c,18,2u;d,5b,1p,1x;,5b,1r,1t;,5b,1u,1x;,5b,1y,1x;,c,1a,2u;,6,10,2n;,6,16,23;p,c,1a,2q;,6,1a,2f;d,c,1a,2u;d,6,12,2n;,6,13,27;,6,16,23;c,c,1d,2u;d,c,1c,2u;,6,16,27;d,6,16,27;c,n,1y,34;,c,18,2u;,6,10,2r;,6,16,23;q,n,20,38;,c,1a,2u;,6,1a,2b;p,n,21,34;,6,12,2n;,6,13,23;,6,16,27;q,n,1y,34;,c,15,2u;,6,1a,2b;c,c,18,2u;d,p,1p,1x;,p,1r,1x;,p,1u,1t;,p,1y,1x;,c,1a,2u;,6,10,2n;,6,16,27;q,n,23,38;,c,18,2u;,6,1a,2b;c,d,1p,1t;,d,1r,1x;,d,1u,1t;,d,1y,1x;,c,1a,2q;d,n,25,38;,6,12,2r;,6,13,23;,6,16,27;d,c,1d,2u;c,1n,23,38;,36,1r,1x;,36,1w,1x;,36,20,1t;,c,1c,2u;,6,19,23;,6,1a,2b;d,6,19,23;d,6,10,2r;,6,13,27;,6,16,27;,6,19,27;c,6,13,23;,6,19,2b;d,8,1k,1l;,8,1w,1l;,8,28,21;,6,17,2b;,6,1a,2b;d,8,1k,1p;,8,1w,25;,8,28,21;,6,17,27;d,c,1w,38;,6,12,2n;,6,13,27;,6,16,27;,6,19,2b;c,c,1y,38;,6,13,27;,6,19,23;d,c,21,34;,c,15,2u;,6,17,27;,6,1a,2b;d,c,1y,38;,c,18,2q;,6,17,27;c,z,25,38;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,11,1w,1h;,11,21,1h;,1y,2d,1h;,c,13,2u;,6,10,2n;,6,16,27;q,c,13,2u;,6,1a,2b;d,c,13,2u;c,n,25,34;,o,1t,1h;,o,1w,1l;,o,21,1l;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2u;d,20,23,34;,36,1k,1x;,36,1o,1x;,36,1r,1x;,o,1w,1h;,o,20,1h;,1y,2f,1l;,c,1a,2u;,6,16,27;c,6,16,27;d,c,18,2u;,6,10,2r;,6,16,23;q,c,18,2q;,6,1a,2b;p,c,1w,34;,1b,28,2c;,6,12,2r;,6,13,23;,6,16,27;d,c,1y,38;c,c,21,34;,c,15,2u;,6,1a,2b;d,c,1y,38;,c,18,2u;d,z,23,38;,1s,1h,1x;,1s,1k,1t;,1s,1o,1x;,11,1r,1l;,11,1w,1h;,11,20,1h;,1y,2f,1l;,c,15,2u;,6,10,2n;,6,16,27;p,c,15,2q;,6,1a,2b;d,c,15,2u;d,n,23,38;,o,1r,1l;,o,1w,1h;,o,20,1l;,6,12,2n;,6,13,27;,6,16,27;c,c,1c,2u;d,z,21,38;,36,1m,1t;,36,1p,1x;,36,1t,1x;,o,1y,1h;,1y,2h,1h;,c,1a,2u;,6,1a,2b;q,6,10,2n;,6,16,23;c,c,20,34;d,n,1y,38;,c,1a,2u;,6,1a,2b;d,c,1a,2q;c,c,1w,38;,c,2k,1h;,c,1a,2u;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,38;,c,2i,1h;,c,1c,2u;d,c,21,34;,c,2h,1h;,6,1a,2f;d,c,1y,38;,2b,2d,1h;,c,1a,2u;c,1b,21,38;,1s,1m,1x;,1s,1p,1t;,1s,1t,1t;,c,13,2u;,6,10,2r;,6,16,27;q,c,13,2u;,6,1a,2b;c,c,13,2q;d,n,23,34;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2q;d,z,20,38;,36,1k,1x;,36,1o,1x;,36,1r,1x;,1y,2f,1h;,c,1a,2u;,6,16,23;c,6,16,27;d,c,18,2u;,6,10,2r;,6,16,27;d,c,1y,34;c,n,1w,34;,c,18,2u;,6,1a,2b;q,n,1w,38;,4s,28,2c;,6,12,2r;,6,13,27;,6,16,27;p,20,23,34;,c,18,2u;,6,1a,2b;d,c,18,2u;d,1s,1h,1x;,1s,1k,1x;,1s,1o,1x;,11,1r,1l;,11,1w,1h;,11,20,1h;,c,15,2u;,6,10,2r;,6,16,27;p,c,15,2u;,6,1a,2b;d,c,15,2u;c,2p,21,38;,35,1t,1h;,35,1y,1h;,35,21,1h;,6,12,2n;,6,13,23;,6,16,23;d,c,1c,2u;d,36,1m,1x;,36,1p,1x;,36,1t,1t;,c,1a,2u;,6,1a,2b;p,6,10,2r;,6,16,27;q,8,1k,1l;,8,1w,1l;,8,28,21;,c,18,2u;,6,1a,2f;c,8,1k,1l;,8,1w,1l;,8,28,25;d,c,1w,38;,c,2k,1h;,c,18,2u;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,34;,c,2i,1h;,c,18,2u;d,c,21,38;,c,2h,1h;,6,1a,2b;c,c,1y,34;,2b,2d,1h;,c,1d,2u;d,z,25,34;,1s,1m,1x;,1s,1p,1t;,11,1r,1h;,1s,1t,1x;,11,1w,1h;,11,21,1h;,c,13,2q;,6,10,2n;,6,16,27;p,c,13,2u;,6,1a,2f;d,c,13,2u;d,n,25,38;,o,1r,1l;,o,1w,1l;,o,21,1h;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2u;c,20,23,38;,36,1k,1t;,36,1o,1t;,36,1r,1x;,23,1w,1h;,23,20,1l;,1y,2f,1h;,c,1a,2q;,6,16,23;d,6,16,27;d,c,18,2q;,6,10,2r;,6,16,23;p,c,18,2u;,6,1a,2b;q,c,1w,38;,1b,28,28;,6,12,2r;,6,13,27;,6,16,27;c,c,1y,34;d,c,21,34;,c,15,2u;,6,1a,2b;d,c,1y,34;,c,18,2q;c,1b,28,34;,1s,1h,1t;,1s,1k,1t;,1s,1o,1t;,11,1w,1h;,11,20,1l;,11,23,1l;,1y,2f,1h;,c,15,2q;,6,10,2r;,6,16,27;q,c,15,2u;,6,1a,2b;d,c,15,2u;c,n,20,34;,o,1w,1h;,o,20,1h;,o,23,1l;,6,12,2n;,6,13,27;,6,16,27;d,c,1c,2q;d,z,21,38;,36,1m,1t;,36,1p,1x;,36,1t,1x;,11,1y,1l;,11,21,1h;,1y,2h,1h;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,23;d,c,20,34;,c,1r,1h;,c,1w,1l;,c,20,1h;d,n,1y,38;,o,1p,1h;,o,1t,1h;,o,1y,1h;,c,1a,2u;,6,1a,2b;c,c,1a,2u;d,c,1w,34;,c,2k,1h;,c,1a,2q;,6,12,2n;,6,13,27;,6,16,27;d,c,1y,38;,c,2i,1h;,c,1c,2u;c,c,21,34;,c,2h,1h;,6,1a,2b;d,c,1y,38;,2b,2d,1h;,c,1a,2q;d,1b,21,38;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,27;p,c,13,2u;,6,1a,2b;d,c,13,2q;d,n,23,38;,6,12,2r;,6,13,27;,6,16,23;c,c,1c,2u;d,z,20,38;,36,1k,1x;,36,1o,1t;,36,1r,1t;,1y,2f,1h;,c,1a,2u;,6,16,23;d,6,16,27;c,c,18,2u;,6,10,2n;,6,16,23;d,c,1y,38;d,z,1w,34;,c,18,2u;,6,1a,2f;p,5u,28,2c;,6,12,2r;,6,13,27;,6,16,23;q,n,1w,34;,c,18,2u;,6,1a,2b;c,c,18,2u;d,1b,23,34;,p,1k,1x;,p,1o,1x;,p,1r,1t;,11,1w,1l;,11,20,1l;,c,15,2u;,6,10,2r;,6,16,27;q,c,15,2u;,6,1a,2b;c,c,15,2u;d,32,21,38;,3w,1m,1t;,3w,1p,1x;,3w,1t,1x;,2t,1w,1l;,2t,21,1h;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2u;c,c,1a,2u;,6,1a,2b;q,6,10,2r;,6,16,23;,6,19,27;d,6,19,2b;c,8,21,1p;,8,2d,21;,c,18,2u;,6,17,2b;,6,1a,2b;d,8,21,1l;,8,2d,25;,6,17,27;d,c,1w,38;,8,21,1l;,8,2d,25;,c,18,2u;,6,12,2r;,6,13,27;,6,16,27;,6,19,27;c,c,1y,38;,8,21,1l;,8,2d,21;,c,18,2u;,6,19,27;d,c,21,34;,6,17,2b;,6,1a,2f;d,c,1y,34;,8,21,1l;,8,2d,21;,c,1d,2u;,6,17,2b;d,z,25,34;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,11,1w,1h;,11,21,1h;,1y,2d,1h;,c,13,2u;,6,10,2n;,6,16,23;p,c,13,2q;,6,1a,2b;d,c,13,2u;c,n,25,38;,o,1t,1h;,o,1w,1h;,o,21,1h;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2u;d,20,23,34;,36,1k,1t;,36,1o,1t;,36,1r,1t;,o,1w,1h;,o,20,1l;,1y,2f,1h;,c,1a,2u;,6,16,27;d,6,16,23;c,c,18,2u;,6,10,2n;,6,16,23;q,c,18,2q;,6,1a,2b;p,c,1w,34;,1b,28,28;,6,12,2r;,6,13,27;,6,16,23;d,c,1y,34;d,c,21,34;,c,15,2u;,6,1a,2b;c,c,1y,38;,c,18,2u;d,z,23,38;,1s,1k,1t;,1s,1o,1t;,1s,1r,1x;,11,1w,1h;,11,20,1l;,1y,2f,1h;,c,15,2u;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2f;d,c,15,2u;d,n,23,34;,o,1r,1l;,o,1w,1h;,o,20,1h;,6,12,2n;,6,13,2b;,6,16,27;c,c,1c,2u;d,z,21,38;,36,1m,1x;,36,1p,1x;,36,1t,1t;,o,1y,1l;,1y,2h,1h;,c,1a,2u;,6,1a,2b;q,6,10,2r;,6,16,27;c,c,20,38;d,n,1y,34;,c,1a,2u;,6,1a,2b;d,c,1a,2u;c,c,1w,34;,c,2k,1h;,c,1a,2u;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,38;,c,2i,1h;,c,1c,2q;d,c,21,38;,c,2h,1h;,6,1a,2f;d,c,1y,34;,2b,2d,1h;,c,1a,2q;c,1b,21,34;,1s,1m,1t;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,27;q,c,13,2u;,6,1a,2b;c,c,13,2u;d,n,23,38;,6,12,2r;,6,13,27;,6,16,27;d,c,1c,2q;d,z,20,34;,36,1k,1x;,36,1o,1t;,36,1r,1x;,1y,2f,1h;,c,1a,2u;,6,16,23;c,6,16,27;d,c,18,2u;,6,10,2n;,6,16,23;d,c,1y,38;c,c,1w,38;,c,18,2u;,6,1a,2b;q,n,1w,38;,4s,28,2c;,6,12,2r;,6,13,2b;,6,16,23;p,20,23,34;,c,18,2u;,6,1a,2f;d,c,18,2q;d,1s,1k,1x;,1s,1o,1x;,1s,1r,1t;,11,1w,1l;,11,20,1h;,c,15,2u;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2b;d,c,15,2u;d,2d,21,38;,35,1t,1h;,35,1y,1h;,35,21,1h;,6,12,2r;,6,13,23;,6,16,27;c,c,1c,2u;d,36,1m,1t;,36,1p,1x;,36,1t,1x;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,23;q,8,1k,1l;,8,1w,1l;,8,28,21;,c,18,2u;,6,1a,2b;d,8,1k,1l;,8,1w,1l;,8,28,21;c,c,1w,38;,c,2k,1l;,c,18,2q;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,34;,c,2i,1h;,c,18,2u;d,c,21,38;,c,2h,1h;,6,1a,2b;c,c,1y,34;,2b,2d,1h;,c,1d,2u;d,z,25,34;,1s,1m,1x;,1s,1p,1t;,11,1r,1h;,1s,1t,1x;,11,1w,1l;,11,21,1h;,c,13,2u;,6,10,2n;,6,16,23;q,c,13,2u;,6,1a,2f;c,c,13,2q;d,n,25,34;,o,1r,1h;,o,1w,1h;,o,21,1h;,6,12,2r;,6,13,23;,6,16,23;d,c,1c,2u;c,20,23,34;,36,1k,1t;,36,1o,1x;,36,1r,1t;,23,1w,1l;,23,20,1h;,1y,2f,1h;,c,1a,2q;,6,16,23;d,6,16,27;d,c,18,2u;,6,10,2r;,6,16,27;p,c,18,2u;,6,1a,2b;q,c,1w,34;,1b,28,28;,6,12,2n;,6,13,2b;,6,16,27;c,c,1y,38;d,c,21,34;,c,15,2u;,6,1a,2b;d,c,1y,34;,c,18,2u;c,1b,28,34;,1s,1k,1x;,1s,1o,1t;,1s,1r,1x;,11,1w,1l;,11,20,1h;,11,23,1l;,1y,2f,1h;,c,15,2u;,6,10,2n;,6,16,27;q,c,15,2u;,6,1a,2b;d,c,15,2q;c,n,20,38;,o,1w,1l;,o,20,1h;,o,23,1h;,6,12,2n;,6,13,2b;,6,16,23;d,c,1c,2u;d,z,21,38;,36,1m,1x;,36,1p,1x;,36,1t,1x;,11,1y,1l;,11,21,1h;,1y,2h,1h;,c,1a,2u;,6,1a,2b;p,6,10,2r;,6,16,27;d,c,20,38;,c,1r,1h;,c,1w,1h;,c,20,1h;d,n,1y,38;,o,1p,1l;,o,1t,1h;,o,1y,1l;,c,1a,2u;,6,1a,2b;c,c,1a,2u;d,c,1w,38;,c,2k,1h;,c,1a,2q;,6,12,2r;,6,13,27;,6,16,23;d,c,1y,34;,c,2i,1h;,c,1c,2u;c,c,21,34;,c,2h,1l;,6,1a,2b;d,c,1y,38;,2b,2d,1h;,c,1a,2q;d,1b,21,34;,1s,1m,1t;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,23,34;,6,12,2r;,6,13,27;,6,16,27;c,c,1c,2u;d,z,20,34;,36,1k,1x;,36,1o,1t;,36,1r,1x;,1y,2f,1h;,c,1a,2u;,6,16,27;d,6,16,27;d,c,18,2u;,6,10,2n;,6,16,27;c,c,1y,38;d,z,1w,38;,c,18,2u;,6,1a,2b;p,5u,28,2c;,6,12,2n;,6,13,27;,6,16,27;q,n,1w,34;,c,18,2u;,6,1a,2b;d,c,18,2u;c,n,23,38;,p,1k,1x;,p,1o,1x;,p,1r,1x;,11,1w,1h;,11,20,1h;,c,15,2u;,6,10,2r;,6,16,27;q,c,21,34;,c,15,2u;,6,19,27;,6,1a,2f;c,c,15,2q;d,32,21,34;,49,1m,1x;,49,1p,1x;,49,1t,1x;,2t,1w,1h;,2t,21,1h;,6,12,2n;,6,13,27;,6,16,23;d,c,1c,2u;d,c,1a,2u;,6,1a,2b;p,6,10,2r;,6,13,23;,6,16,23;d,6,13,23;c,8,21,1l;,8,2d,25;,c,18,2u;,6,1a,2f;d,8,21,1l;,8,2d,25;d,8,21,1p;,8,2d,21;,c,18,2q;,6,12,2r;,6,13,27;,6,16,27;c,8,21,1l;,8,2d,25;,c,18,2u;,6,13,27;d,6,19,27;,6,1a,2b;d,8,21,1l;,8,2d,21;,c,1d,2q;,6,19,23;d,m,1m,1d;,m,1p,1d;,m,1t,1d;,4k,1w,1l;,c,1f,2u;,6,10,2n;,6,16,23;p,c,1d,2q;,6,1a,2b;d,6,1m,1d;,6,1p,19;,6,1t,19;,c,1f,2q;c,6,12,2r;,6,13,23;,6,16,23;d,c,1i,2u;d,6,1m,19;,6,1p,1d;,6,1t,1d;,c,1h,2q;,6,16,27;d,6,16,23;c,m,1m,1d;,m,1p,19;,m,1t,1d;,p,1d,2q;,6,10,2r;,6,16,23;d,6,15,1q;d,6,15,1q;,c,1f,2u;,6,1a,2b;c,6,1m,1d;,6,1p,19;,6,1t,1d;,6,15,1q;d,6,18,1q;,6,12,2r;,6,13,27;,6,16,23;d,c,1u,1l;,6,1a,1q;d,6,1m,19;,6,1p,19;,c,1t,1l;,c,15,2u;,6,1a,2b;c,c,1r,1l;,c,18,2u;,6,1a,1q;d,o,1t,1l;,10,1w,19;,10,21,19;,c,1a,2u;,6,10,2r;,6,16,27;p,6,1m,19;,6,1p,1d;,6,1t,1d;,c,18,2q;,6,1a,2b;d,6,1m,1d;,6,1p,1d;,6,1t,1d;,10,1w,19;,10,21,15;,c,1a,2u;d,m,1m,1d;,m,1p,1d;,m,1t,1d;,6,12,2n;,6,13,27;,6,16,27;d,c,1d,2u;c,6,1k,1d;,6,1o,1d;,6,1r,19;,10,1w,19;,10,20,19;,c,1c,2q;,6,1a,2b;q,6,10,2r;,6,16,23;c,6,1a,1q;d,6,1a,1q;,6,1a,2b;d,6,1a,1u;d,6,1d,1q;,6,12,2r;,6,13,27;,6,16,23;c,6,1f,1q;d,c,1a,2u;,6,1a,2b;d,c,1d,2q;,6,1f,1q;c,m,1m,1d;,m,1p,1d;,m,1t,1d;,4k,1w,1h;,c,1f,2u;,6,10,2n;,6,16,27;q,c,1d,2u;,6,1a,2b;d,6,1m,1d;,6,1p,1d;,6,1t,1d;,c,1f,2u;c,6,12,2n;,6,13,27;,6,16,27;d,c,1i,2u;d,6,1m,1d;,6,1p,1d;,6,1t,1d;,c,1h,2u;,6,16,27;c,6,16,27;d,m,1m,1d;,m,1p,1d;,m,1t,1d;,p,1d,2u;,6,10,2n;,6,16,23;d,6,15,1q;d,6,15,1q;,c,1f,2u;,6,1a,2f;c,6,1m,19;,6,1p,1d;,6,1t,1d;,6,15,1q;d,6,18,1u;,6,12,2r;,6,13,23;,6,16,27;d,c,1u,1h;,6,1a,1q;c,6,1m,1d;,6,1p,1d;,c,1t,1h;,c,15,2u;,6,1a,2b;d,c,1r,1h;,c,18,2u;,6,1a,1q;d,o,1t,1l;,10,1w,19;,10,21,15;,c,1a,2u;,6,10,2n;,6,16,27;p,6,1m,19;,6,1p,1d;,6,1t,1d;,c,18,2u;,6,1a,2b;d,6,1m,1d;,6,1p,1d;,6,1t,1d;,10,1w,19;,10,21,19;,c,1a,2u;d,m,1m,19;,m,1p,1d;,m,1t,1d;,6,12,2r;,6,13,23;,6,16,27;c,c,1d,2u;d,6,1k,1d;,6,1o,1d;,6,1r,1d;,10,1w,19;,10,20,19;,c,1c,2u;,6,1a,2f;p,6,10,2r;,6,16,27;d,6,1a,1q;d,6,1a,1q;,6,1a,2b;d,6,1a,1q;c,6,1d,1u;,6,12,2n;,6,13,27;,6,16,27;d,6,1f,1q;d,c,1a,2u;,6,1a,2b;c,c,1d,2u;,6,1f,1q;d,m,1m,19;,m,1p,1d;,m,1t,1d;,4k,1w,1h;,c,1f,2u;,6,10,2r;,6,16,23;q,c,1w,38;,c,1d,2u;,6,1a,2f;c,c,1y,34;,6,1m,1d;,6,1p,1d;,6,1t,19;,c,1f,2u;d,c,21,38;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,38;,c,1i,2u;c,c,25,34;,6,1m,1d;,6,1p,1d;,6,1t,1d;,c,1h,2u;,6,16,27;d,6,16,27;d,c,1w,34;,m,1m,1d;,m,1p,1d;,m,1t,1d;,p,1d,2u;,6,10,2n;,6,16,27;d,c,1y,34;,6,15,1q;c,c,21,38;,6,15,1q;,c,1f,2u;,6,1a,2b;d,c,1y,34;,6,1m,19;,6,1p,1d;,6,1t,1d;,6,15,1q;d,n,25,34;,6,18,1q;,6,12,2r;,6,13,27;,6,16,23;c,c,1u,1h;,6,1a,1q;d,6,1m,1d;,6,1p,1d;,c,1t,1h;,c,15,2u;,6,1a,2f;d,c,1r,1l;,c,18,2u;,6,1a,1q;d,o,1t,1h;,10,1w,19;,10,21,19;,c,1a,2u;,6,10,2n;,6,16,27;p,6,1m,1d;,6,1p,1d;,6,1t,1d;,c,18,2u;,6,1a,2b;d,6,1m,1d;,6,1p,1d;,6,1t,1d;,10,1w,19;,10,21,19;,c,1a,2u;c,m,1m,1d;,m,1p,1d;,m,1t,1d;,6,12,2r;,6,13,23;,6,16,27;d,c,1d,2u;d,6,1k,19;,6,1o,19;,6,1r,1d;,10,1w,19;,10,20,19;,c,1c,2q;,6,1a,2b;p,6,10,2n;,6,16,27;d,6,1a,1u;d,6,1a,1q;,6,1a,2b;c,6,1a,1q;d,6,1d,1u;,6,12,2n;,6,13,27;,6,16,23;d,6,1f,1u;c,c,1a,2u;,6,1a,2b;d,c,1d,2u;,6,1f,1q;d,m,1m,1d;,m,1p,1d;,m,1t,1d;,4k,1w,1l;,c,1f,2u;,6,10,2n;,6,16,23;p,c,1w,38;,c,1d,2q;,6,1a,2b;d,c,1y,38;,6,1m,1d;,6,1p,1d;,6,1t,1d;,c,1f,2u;d,c,21,38;,6,12,2n;,6,13,23;,6,16,23;c,c,1y,38;,c,1i,2u;d,c,25,38;,6,1m,1d;,6,1p,1d;,6,1t,19;,c,1h,2u;,6,16,27;d,6,16,27;d,c,1w,34;,m,1m,1d;,m,1p,1d;,m,1t,1d;,p,1d,2q;,6,10,2n;,6,16,27;c,c,1y,34;,6,15,1q;d,c,21,34;,6,15,1u;,c,1f,2u;,6,1a,2f;d,c,1y,38;,6,1m,1d;,6,1p,1d;,6,1t,1d;,6,15,1u;c,n,25,38;,6,18,1q;,6,12,2r;,6,13,27;,6,16,27;d,c,1u,1h;,6,1a,1q;d,6,1m,1d;,6,1p,1d;,c,1t,1l;,c,15,2u;,6,1a,2b;d,c,1r,1h;,c,18,2u;,6,1a,1q;c,o,1t,1h;,10,1w,19;,10,21,19;,c,1a,2u;,6,10,2r;,6,16,23;d,6,19,2b;d,6,1m,19;,6,1p,1d;,6,1t,1d;,c,18,2u;,6,1a,2f;c,6,1m,1d;,6,1p,1d;,6,1t,1d;,10,1w,19;,10,21,19;,c,1a,2u;d,m,1m,1d;,m,1p,1d;,m,1t,1d;,6,12,2n;,6,13,23;,6,16,27;,6,19,23;d,c,1d,2u;d,6,1k,1d;,6,1o,1d;,6,1r,1d;,10,1w,19;,10,20,19;,c,1c,2u;,6,1a,2b;p,6,10,2n;,6,13,27;,6,16,23;,6,19,27;d,6,1a,1u;,6,13,23;,6,19,23;c,6,1a,1q;,6,13,23;,6,17,23;,6,1a,2b;d,6,1a,1u;,6,13,27;,6,17,27;d,6,1d,1u;,6,12,2r;,6,13,23;,6,16,27;,6,19,23;d,6,1f,1q;,6,19,23;c,c,1a,2u;,6,17,27;,6,1a,2b;d,c,1d,2q;,6,17,27;d,6,10,2r;,6,16,23;p,n,21,38;,6,1a,2b;q,n,21,38;,6,12,2n;,6,13,23;,6,16,23;p,n,1y,34;,6,16,27;d,6,16,27;c,n,21,38;,6,10,2r;,6,16,23;q,1b,23,38;,6,1a,2b;p,6,12,2n;,6,13,27;,6,16,23;q,6,1a,2b;p,6,10,2r;,6,16,23;p,n,20,38;,6,1a,2b;q,n,1y,38;,6,12,2r;,6,13,23;,6,16,27;p,z,20,38;,6,1a,2b;q,6,10,2r;,6,16,27;c,c,1y,38;d,1n,1w,38;,6,1a,2b;q,6,12,2r;,6,13,27;,6,16,27;p,6,1a,2b;p,6,10,2r;,6,16,23;q,c,1y,34;,6,1a,2b;p,n,1y,34;,6,12,2r;,6,13,27;,6,16,27;q,n,20,38;,6,16,23;c,6,16,27;d,n,21,34;,6,10,2r;,6,16,27;q,n,1y,34;,6,1a,2b;p,1b,1w,38;,6,12,2n;,6,13,27;,6,16,27;p,6,1a,2b;q,1s,1i,x;,1s,1m,x;,1s,1p,x;,1s,1t,x;,6,10,2r;,6,16,23;p,c,28,38;,6,1a,2b;q,n,28,38;,6,12,2n;,6,13,23;,6,16,23;p,1b,23,38;,3j,1h,x;,3j,1k,x;,3j,1o,x;,3j,1r,x;,6,1a,2b;q,6,10,2r;,6,16,23;p,n,25,38;,6,1a,2b;p,n,23,34;,6,12,2r;,6,13,2b;,6,16,27;q,n,21,38;,6,1a,2b;p,6,10,2n;,6,16,27;q,n,21,34;,6,1a,2b;p,n,21,38;,6,12,2n;,6,13,23;,6,16,23;p,n,1y,34;,6,16,27;d,6,16,27;d,n,21,38;,6,10,2r;,6,16,27;p,n,1y,34;,6,1a,2b;q,n,21,38;,6,12,2n;,6,13,27;,6,16,27;p,n,23,34;,6,1a,2f;q,6,10,2n;,6,16,27;p,n,20,34;,6,1a,2b;p,n,1y,38;,6,12,2r;,6,13,2b;,6,16,27;q,z,20,38;,6,1a,2b;p,6,10,2r;,6,16,27;d,c,1y,38;d,1n,1w,38;,6,1a,2b;p,6,12,2r;,6,13,2b;,6,16,27;q,6,1a,2b;p,6,10,2n;,6,16,23;p,n,1y,38;,6,1a,2b;q,n,1y,38;,6,12,2r;,6,13,27;,6,16,27;p,n,20,34;,6,16,27;d,6,16,27;d,n,21,38;,6,10,2n;,6,16,27;p,n,1y,34;,6,1a,2b;q,1b,1w,38;,6,12,2n;,6,13,23;,6,16,27;p,6,1a,2b;p,1s,1i,x;,1s,1m,x;,1s,1p,x;,1s,1t,x;,6,10,2r;,6,16,27;q,n,23,34;,6,1a,2f;p,n,25,34;,6,12,2r;,6,13,23;,6,16,23;q,1b,25,34;,36,1h,x;,36,1k,x;,36,1o,x;,36,1r,x;,6,1a,2b;p,6,10,2r;,6,16,23;,6,19,23;d,6,19,27;c,1b,23,38;,6,17,2b;,6,1a,2b;d,6,17,27;d,6,12,2n;,6,13,27;,6,16,23;,6,19,27;d,6,19,27;c,6,17,27;,6,1a,2b;d,6,17,23;d,32,21,34;,5b,1p,1t;,5b,1r,1x;,5b,1u,1x;,5b,1y,1x;,5h,2a,1h;,c,1a,2u;,6,10,2r;,6,16,27;p,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,6,12,2r;,6,13,23;,6,16,23;c,c,1d,2u;d,c,1c,2u;,6,16,23;d,6,16,27;c,p,18,2q;,6,10,2r;,6,16,23;q,n,23,38;,c,1a,2u;,6,1a,2f;p,n,25,38;,6,12,2r;,6,13,23;,6,16,23;q,n,21,38;,c,15,2q;,6,1a,2b;c,c,18,2u;d,n,23,38;,5b,1o,1x;,5b,1r,1x;,5b,1t,1x;,5b,1w,1x;,2n,2f,1h;,c,1a,2u;,6,10,2n;,6,16,27;q,m,23,38;,c,18,2u;,6,1a,2b;c,c,1a,2q;d,n,23,34;,6,12,2n;,6,13,27;,6,16,23;d,c,1d,2u;c,n,25,38;,c,1c,2u;,6,1a,2b;q,n,23,34;,2n,2h,1h;,6,10,2n;,6,16,23;p,n,1w,38;,6,1a,2b;q,2p,1w,38;,6,12,2n;,6,13,27;,6,16,27;p,c,15,2q;,6,1a,2b;d,c,18,2u;d,5b,1p,1x;,5b,1r,1x;,5b,1u,1x;,5b,1y,1t;,5h,2a,1h;,c,1a,2u;,6,10,2r;,6,16,27;p,c,1a,2q;,6,1a,2f;d,c,1a,2u;c,6,12,2n;,6,13,23;,6,16,27;d,c,1d,2u;d,c,1c,2u;,6,16,27;d,6,16,23;c,n,1y,38;,c,18,2u;,6,10,2n;,6,16,23;q,n,20,38;,c,1a,2u;,6,1a,2b;p,n,21,38;,6,12,2n;,6,13,27;,6,16,23;p,n,1y,38;,c,15,2u;,6,1a,2b;d,c,18,2u;d,d,1p,1x;,d,1r,1x;,d,1u,1x;,d,1y,1t;,c,1a,2u;,6,10,2n;,6,16,27;p,n,23,34;,c,18,2u;,6,1a,2f;d,d,1p,1x;,d,1r,1x;,d,1u,1t;,d,1y,1t;,c,1a,2q;d,n,25,38;,6,12,2n;,6,13,27;,6,16,27;c,c,1d,2u;,6,19,27;d,20,23,34;,36,1r,1x;,36,1w,1t;,36,20,1t;,c,1c,2u;,6,19,23;,6,1a,2b;q,6,10,2n;,6,13,2b;,6,16,27;c,6,13,27;,6,19,23;d,8,1k,1l;,8,1w,25;,8,28,25;,6,19,23;,6,1a,2b;d,8,1k,1l;,8,1w,1l;,8,28,25;c,c,1w,34;,6,12,2r;,6,13,27;,6,16,23;,6,19,23;d,c,1y,34;,6,13,23;,6,19,2b;d,c,21,34;,c,15,2u;,6,17,27;,6,1a,2b;d,c,1y,34;,c,18,2u;,6,17,27;c,z,25,34;,1s,1m,1t;,1s,1p,1x;,1s,1t,1t;,11,1w,1l;,11,21,1h;,1y,2d,1l;,c,13,2u;,6,10,2n;,6,16,23;q,c,13,2u;,6,1a,2b;c,c,13,2u;d,n,25,34;,o,1t,1l;,o,1w,1l;,o,21,1l;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2u;d,20,23,34;,36,1k,1t;,36,1o,1x;,36,1r,1x;,o,1w,1h;,o,20,1l;,1y,2f,1h;,c,1a,2u;,6,16,23;c,6,16,27;d,c,18,2u;,6,10,2n;,6,16,27;p,c,18,2u;,6,1a,2b;q,c,1w,34;,1b,28,28;,6,12,2n;,6,13,27;,6,16,27;d,c,1y,38;c,c,21,38;,c,15,2u;,6,1a,2b;d,c,1y,34;,c,18,2q;d,z,23,34;,1f,1h,1x;,1f,1k,1x;,1f,1o,1t;,11,1r,1h;,11,1w,1h;,11,20,1h;,1y,2f,1h;,c,15,2u;,6,10,2n;,6,16,23;p,c,15,2u;,6,1a,2b;d,c,15,2u;d,n,23,34;,o,1r,1h;,o,1w,1h;,o,20,1l;,6,12,2r;,6,13,23;,6,16,23;c,c,1c,2u;d,z,21,34;,36,1m,1t;,36,1p,1t;,36,1t,1t;,o,1y,1h;,1y,2h,1h;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,27;d,c,20,38;d,n,1y,34;,c,1a,2u;,6,1a,2b;d,c,1a,2u;c,c,1w,34;,c,2k,1h;,c,1a,2u;,6,12,2r;,6,13,2b;,6,16,23;d,c,1y,38;,c,2i,1h;,c,1c,2u;d,c,21,38;,c,2h,1l;,6,1a,2b;c,c,1y,38;,2b,2d,1h;,c,1a,2u;d,1b,21,38;,1s,1m,1t;,1s,1p,1t;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,23,34;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2u;c,z,20,34;,2u,1k,1t;,2u,1o,1x;,2u,1r,1t;,1y,2f,1h;,c,1a,2u;,6,16,23;d,6,16,27;d,c,18,2u;,6,10,2n;,6,16,23;c,c,1y,38;d,n,1w,34;,c,18,2u;,6,1a,2b;q,n,1w,34;,4s,28,2c;,6,12,2n;,6,13,27;,6,16,27;p,20,23,38;,c,18,2u;,6,1a,2b;d,c,18,2u;c,1f,1h,1x;,1f,1k,1x;,1f,1o,1x;,11,1r,1l;,11,1w,1l;,11,20,1h;,c,15,2u;,6,10,2n;,6,16,23;q,c,15,2u;,6,1a,2f;d,c,15,2u;c,2p,21,38;,35,1t,1l;,35,1y,1h;,35,21,1l;,6,12,2r;,6,13,27;,6,16,27;d,c,1c,2u;d,36,1m,1x;,36,1p,1x;,36,1t,1t;,c,1a,2q;,6,1a,2b;p,6,10,2n;,6,16,23;q,8,1k,1l;,8,1w,1l;,8,28,21;,c,18,2q;,6,1a,2b;c,8,1k,1l;,8,1w,1l;,8,28,25;d,c,1w,34;,c,2k,1h;,c,18,2q;,6,12,2n;,6,13,27;,6,16,27;d,c,1y,34;,c,2i,1l;,c,18,2u;c,c,21,34;,c,2h,1h;,6,1a,2b;d,c,1y,34;,2b,2d,1h;,c,1d,2u;d,z,25,38;,1s,1m,1x;,1s,1p,1x;,11,1r,1h;,1s,1t,1x;,11,1w,1h;,11,21,1l;,c,13,2u;,6,10,2r;,6,16,27;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,25,38;,o,1r,1h;,o,1w,1l;,o,21,1h;,6,12,2n;,6,13,27;,6,16,27;c,c,1c,2u;d,20,23,38;,36,1k,1t;,36,1o,1t;,36,1r,1x;,23,1w,1l;,23,20,1l;,1y,2f,1l;,c,1a,2u;,6,16,23;d,6,16,23;d,c,18,2u;,6,10,2r;,6,16,27;p,c,18,2u;,6,1a,2b;p,c,1w,38;,1b,28,2c;,6,12,2n;,6,13,23;,6,16,27;d,c,1y,38;d,c,21,38;,c,15,2u;,6,1a,2b;d,c,1y,38;,c,18,2u;c,1b,28,38;,1f,1h,1t;,1f,1k,1x;,1f,1o,1x;,11,1w,1l;,11,20,1h;,11,23,1h;,1y,2f,1h;,c,15,2u;,6,10,2n;,6,16,23;q,c,15,2q;,6,1a,2b;c,c,15,2u;d,n,20,38;,o,1w,1h;,o,20,1h;,o,23,1h;,6,12,2r;,6,13,27;,6,16,27;d,c,1c,2u;c,z,21,34;,36,1m,1x;,36,1p,1t;,36,1t,1x;,11,1y,1h;,11,21,1h;,1y,2h,1h;,c,1a,2q;,6,1a,2b;q,6,10,2r;,6,16,23;d,c,20,34;,c,1r,1l;,c,1w,1h;,c,20,1h;c,n,1y,38;,o,1p,1l;,o,1t,1h;,o,1y,1h;,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,c,1w,34;,c,2k,1l;,c,1a,2u;,6,12,2r;,6,13,27;,6,16,27;c,c,1y,34;,c,2i,1h;,c,1c,2u;d,c,21,38;,c,2h,1h;,6,1a,2b;d,c,1y,34;,2b,2d,1h;,c,1a,2u;d,1b,21,38;,1s,1m,1t;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,27;p,c,13,2u;,6,1a,2b;d,c,13,2u;c,n,23,34;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2q;d,z,20,34;,36,1k,1x;,36,1o,1x;,36,1r,1x;,1y,2f,1h;,c,1a,2q;,6,16,23;d,6,16,27;c,c,18,2q;,6,10,2r;,6,16,23;d,c,1y,34;d,z,1w,38;,c,18,2u;,6,1a,2b;p,5u,28,2c;,6,12,2r;,6,13,27;,6,16,27;q,n,1w,34;,c,18,2u;,6,1a,2b;c,c,18,2u;d,1b,23,34;,d,1k,1t;,d,1o,1t;,d,1r,1t;,11,1w,1h;,11,20,1l;,c,15,2q;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2b;d,c,15,2u;d,32,21,38;,3w,1m,1x;,3w,1p,1x;,3w,1t,1x;,2t,1w,1h;,2t,21,1h;,6,12,2n;,6,13,2b;,6,16,27;d,c,1c,2u;c,c,1a,2u;,6,1a,2b;q,6,10,2n;,6,16,27;,6,19,27;c,6,19,27;d,8,21,1l;,8,2d,21;,c,18,2u;,6,17,27;,6,1a,2b;d,8,21,1l;,8,2d,25;,6,17,27;d,c,1w,38;,8,21,1l;,8,2d,25;,c,18,2u;,6,12,2r;,6,13,27;,6,16,27;,6,19,27;c,c,1y,38;,8,21,1l;,8,2d,21;,c,18,2u;,6,19,27;d,c,21,34;,6,17,23;,6,1a,2f;d,c,1y,34;,8,21,1l;,8,2d,25;,c,1d,2u;,6,17,23;c,z,25,38;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,11,1w,1h;,11,21,1l;,1y,2d,1h;,c,13,2u;,6,10,2r;,6,16,23;q,c,13,2u;,6,1a,2f;d,c,13,2u;c,n,25,34;,o,1t,1l;,o,1w,1h;,o,21,1h;,6,12,2n;,6,13,27;,6,16,27;d,c,1c,2u;d,20,23,38;,36,1k,1x;,36,1o,1t;,36,1r,1x;,o,1w,1h;,o,20,1h;,1y,2f,1h;,c,1a,2u;,6,16,27;c,6,16,27;d,c,18,2u;,6,10,2n;,6,16,27;p,c,18,2u;,6,1a,2b;q,c,1w,34;,1b,28,2c;,6,12,2n;,6,13,27;,6,16,27;d,c,1y,34;c,c,21,38;,c,15,2u;,6,1a,2f;d,c,1y,38;,c,18,2q;d,z,23,34;,1s,1k,1t;,1s,1o,1x;,1s,1r,1t;,11,1w,1l;,11,20,1h;,1y,2f,1h;,c,15,2u;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2b;d,c,15,2u;d,n,23,34;,o,1r,1l;,o,1w,1l;,o,20,1h;,6,12,2n;,6,13,27;,6,16,23;c,c,1c,2u;d,z,21,34;,36,1m,1x;,36,1p,1x;,36,1t,1t;,o,1y,1l;,1y,2h,1l;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,23;d,c,20,38;d,n,1y,34;,c,1a,2u;,6,1a,2b;d,c,1a,2u;c,c,1w,34;,c,2k,1l;,c,1a,2u;,6,12,2r;,6,13,27;,6,16,23;d,c,1y,34;,c,2i,1h;,c,1c,2u;d,c,21,34;,c,2h,1h;,6,1a,2b;c,c,1y,38;,2b,2d,1l;,c,1a,2u;d,1b,21,38;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2n;,6,16,27;q,c,13,2u;,6,1a,2b;c,c,13,2u;d,n,23,34;,6,12,2n;,6,13,27;,6,16,27;d,c,1c,2u;c,z,20,38;,36,1k,1x;,36,1o,1x;,36,1r,1x;,1y,2f,1h;,c,1a,2u;,6,16,23;d,6,16,23;d,c,18,2u;,6,10,2r;,6,16,23;d,c,1y,34;c,c,1w,38;,c,18,2q;,6,1a,2f;q,n,1w,38;,4s,28,2c;,6,12,2n;,6,13,2b;,6,16,23;p,20,23,34;,c,18,2q;,6,1a,2b;d,c,18,2u;d,1s,1k,1x;,1s,1o,1t;,1s,1r,1x;,11,1w,1h;,11,20,1h;,c,15,2q;,6,10,2n;,6,16,23;p,c,15,2q;,6,1a,2b;d,c,15,2u;c,2d,21,38;,35,1t,1l;,35,1y,1l;,35,21,1h;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2u;d,36,1m,1t;,36,1p,1t;,36,1t,1x;,c,1a,2q;,6,1a,2f;p,6,10,2n;,6,16,23;q,8,1k,1l;,8,1w,1p;,8,28,21;,c,18,2u;,6,1a,2b;c,8,1k,1l;,8,1w,1l;,8,28,21;d,c,1w,34;,c,2k,1l;,c,18,2u;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,38;,c,2i,1l;,c,18,2u;c,c,21,34;,c,2h,1h;,6,1a,2b;d,c,1y,34;,2b,2d,1h;,c,1d,2u;d,z,25,34;,1s,1m,1x;,1s,1p,1t;,11,1r,1h;,1s,1t,1x;,11,1w,1h;,11,21,1l;,c,13,2u;,6,10,2r;,6,16,27;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,25,34;,o,1r,1l;,o,1w,1l;,o,21,1l;,6,12,2r;,6,13,23;,6,16,27;c,c,1c,2u;d,20,23,38;,36,1k,1x;,36,1o,1x;,36,1r,1x;,23,1w,1h;,23,20,1h;,1y,2f,1h;,c,1a,2u;,6,16,27;d,6,16,23;d,c,18,2u;,6,10,2n;,6,16,27;p,c,18,2u;,6,1a,2b;p,c,1w,38;,1b,28,2c;,6,12,2n;,6,13,23;,6,16,27;d,c,1y,38;d,c,21,38;,c,15,2u;,6,1a,2f;d,c,1y,38;,c,18,2u;c,1b,28,34;,1s,1k,1x;,1s,1o,1x;,1s,1r,1x;,11,1w,1l;,11,20,1h;,11,23,1h;,1y,2f,1h;,c,15,2u;,6,10,2n;,6,16,27;q,c,15,2u;,6,1a,2b;c,c,15,2u;d,n,20,34;,o,1w,1h;,o,20,1l;,o,23,1h;,6,12,2n;,6,13,27;,6,16,27;d,c,1c,2u;d,z,21,38;,36,1m,1t;,36,1p,1x;,36,1t,1x;,11,1y,1h;,11,21,1h;,1y,2h,1h;,c,1a,2q;,6,1a,2b;p,6,10,2n;,6,16,23;d,c,20,34;,c,1r,1h;,c,1w,1l;,c,20,1l;c,n,1y,38;,o,1p,1h;,o,1t,1h;,o,1y,1l;,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,c,1w,34;,c,2k,1h;,c,1a,2u;,6,12,2n;,6,13,2b;,6,16,27;d,c,1y,38;,c,2i,1l;,c,1c,2u;c,c,21,38;,c,2h,1l;,6,1a,2b;d,c,1y,38;,2b,2d,1h;,c,1a,2u;d,1b,21,38;,1s,1m,1x;,1s,1p,1x;,1s,1t,1t;,c,13,2u;,6,10,2r;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,23,34;,6,12,2n;,6,13,23;,6,16,27;c,c,1c,2u;d,z,20,38;,36,1k,1x;,36,1o,1t;,36,1r,1x;,1y,2f,1h;,c,1a,2u;,6,16,27;d,6,16,23;c,c,18,2u;,6,10,2n;,6,16,27;d,c,1y,38;d,z,1w,34;,c,18,2u;,6,1a,2f;p,5u,28,2c;,6,12,2r;,6,13,27;,6,16,27;q,n,1w,34;,c,18,2u;,6,1a,2b;c,c,18,2u;d,n,23,38;,p,1k,1t;,p,1o,1t;,p,1r,1x;,11,1w,1l;,11,20,1l;,c,15,2q;,6,10,2n;,6,16,23;p,c,21,38;,c,15,2u;,6,1a,2b;d,c,15,2u;d,32,21,38;,3w,1m,1x;,3w,1p,1x;,3w,1t,1x;,2t,1w,1h;,2t,21,1l;,6,12,2r;,6,13,23;,6,16,27;d,c,1c,2u;c,c,1a,2u;,6,1a,2b;q,6,10,2r;,6,13,23;,6,16,23;c,6,13,27;d,8,21,1l;,8,2d,25;,c,18,2u;,6,1a,2b;d,8,21,1l;,8,2d,21;d,c,1w,38;,8,21,1l;,8,2d,25;,c,18,2u;,6,12,2n;,6,13,27;,6,16,27;,6,19,27;c,c,1y,38;,8,21,1l;,8,2d,21;,c,18,2u;,6,13,23;,6,19,27;d,c,21,38;,6,1a,2b;d,c,1y,34;,8,21,1l;,8,2d,21;,c,1d,2u;c,z,25,34;,1s,1m,1x;,1s,1p,1x;,1s,1t,1t;,11,1w,1l;,11,21,1h;,1y,2d,1l;,c,13,2u;,6,10,2r;,6,16,23;q,c,13,2u;,6,1a,2b;d,c,13,2u;c,n,25,34;,o,1t,1h;,o,1w,1h;,o,21,1h;,6,12,2n;,6,13,2b;,6,16,23;d,c,1c,2u;d,20,23,34;,36,1k,1x;,36,1o,1t;,36,1r,1x;,o,1w,1l;,o,20,1h;,1y,2f,1h;,c,1a,2u;,6,16,23;c,6,16,27;d,c,18,2u;,6,10,2r;,6,16,23;q,c,18,2u;,6,1a,2b;p,c,1w,34;,1b,28,2c;,6,12,2r;,6,13,2b;,6,16,23;d,c,1y,38;c,c,21,38;,c,15,2u;,6,1a,2b;d,c,1y,34;,c,18,2u;d,z,23,38;,1s,1k,1t;,1s,1o,1x;,1s,1r,1x;,11,1w,1h;,11,20,1h;,1y,2f,1h;,c,15,2u;,6,10,2r;,6,16,23;p,c,15,2u;,6,1a,2f;d,c,15,2u;d,n,23,34;,o,1r,1h;,o,1w,1l;,o,20,1h;,6,12,2n;,6,13,2b;,6,16,27;c,c,1c,2q;d,z,21,34;,36,1m,1t;,36,1p,1t;,36,1t,1t;,o,1y,1h;,1y,2h,1l;,c,1a,2u;,6,1a,2b;q,6,10,2n;,6,16,23;c,c,20,38;d,n,1y,34;,c,1a,2u;,6,1a,2b;d,c,1a,2u;c,c,1w,38;,c,2k,1h;,c,1a,2u;,6,12,2n;,6,13,23;,6,16,23;d,c,1y,34;,c,2i,1h;,c,1c,2u;d,c,21,38;,c,2h,1h;,6,1a,2b;c,c,1y,38;,2b,2d,1h;,c,1a,2u;d,1b,21,34;,1s,1m,1t;,1s,1p,1x;,1s,1t,1t;,c,13,2u;,6,10,2r;,6,16,27;q,c,13,2u;,6,1a,2b;c,c,13,2u;d,n,23,38;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2u;c,z,20,34;,36,1k,1x;,36,1o,1x;,36,1r,1x;,1y,2f,1h;,c,1a,2q;,6,16,27;d,6,16,27;d,c,18,2u;,6,10,2r;,6,16,27;d,c,1y,38;c,c,1w,38;,c,18,2u;,6,1a,2b;q,n,1w,38;,4s,28,28;,6,12,2n;,6,13,27;,6,16,27;p,20,23,38;,c,18,2q;,6,1a,2b;d,c,18,2u;d,1s,1k,1x;,1s,1o,1x;,1s,1r,1x;,11,1w,1h;,11,20,1h;,c,15,2q;,6,10,2r;,6,16,27;p,c,15,2q;,6,1a,2b;d,c,15,2q;c,2d,21,38;,35,1t,1l;,35,1y,1l;,35,21,1l;,6,12,2r;,6,13,27;,6,16,23;d,c,1c,2u;d,36,1m,1t;,36,1p,1x;,36,1t,1x;,c,1a,2q;,6,1a,2f;p,6,10,2n;,6,16,27;q,8,1k,1l;,8,1w,1l;,8,28,21;,c,18,2u;,6,1a,2b;c,8,1k,1l;,8,1w,1l;,8,28,25;d,c,1w,34;,c,2k,1l;,c,18,2u;,6,12,2r;,6,13,27;,6,16,27;d,c,1y,34;,c,2i,1h;,c,18,2q;d,c,21,34;,c,2h,1h;,6,1a,2b;c,c,1y,34;,2c,2d,1h;,c,1d,2q;d,z,25,34;,1s,1m,1x;,1s,1p,1x;,11,1r,1h;,1s,1t,1x;,11,1w,1l;,11,21,1h;,c,13,2u;,6,10,2n;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,25,34;,o,1r,1h;,o,1w,1h;,o,21,1h;,6,12,2r;,6,13,27;,6,16,27;d,c,1c,2u;c,20,23,38;,36,1k,1x;,36,1o,1t;,36,1r,1t;,23,1w,1h;,23,20,1h;,1y,2f,1h;,c,1a,2u;,6,16,23;d,6,16,23;d,c,18,2u;,6,10,2r;,6,16,23;p,c,18,2u;,6,1a,2b;q,c,1w,38;,1b,28,28;,6,12,2n;,6,13,27;,6,16,27;c,c,1y,38;d,c,21,38;,c,15,2u;,6,1a,2b;d,c,1y,34;,c,18,2u;c,1b,28,34;,1s,1k,1x;,1s,1o,1x;,1s,1r,1x;,11,1w,1l;,11,20,1h;,11,23,1l;,1y,2f,1h;,c,15,2q;,6,10,2n;,6,16,23;q,c,15,2u;,6,1a,2b;c,c,15,2u;d,n,20,38;,o,1w,1h;,o,20,1h;,o,23,1l;,6,12,2n;,6,13,2b;,6,16,23;d,c,1c,2u;d,z,21,38;,36,1m,1t;,36,1p,1x;,36,1t,1t;,11,1y,1h;,11,21,1h;,1y,2h,1h;,c,1a,2u;,6,1a,2b;p,6,10,2n;,6,16,27;d,c,20,38;,c,1r,1h;,c,1w,1h;,c,20,1h;c,n,1y,34;,o,1p,1h;,o,1t,1l;,o,1y,1l;,c,1a,2u;,6,1a,2b;d,c,1a,2u;d,c,1w,38;,c,2k,1h;,c,1a,2u;,6,12,2r;,6,13,23;,6,16,23;d,c,1y,38;,c,2i,1h;,c,1c,2u;c,c,21,38;,c,2h,1l;,6,1a,2b;d,c,1y,38;,2b,2d,1h;,c,1a,2u;d,1b,21,34;,1s,1m,1x;,1s,1p,1x;,1s,1t,1x;,c,13,2u;,6,10,2r;,6,16,23;p,c,13,2u;,6,1a,2b;d,c,13,2u;d,n,23,38;,6,12,2n;,6,13,27;,6,16,27;c,c,1c,2u;d,z,20,38;,36,1k,1x;,36,1o,1x;,36,1r,1t;,1y,2f,1h;,c,1a,2u;,6,16,23;d,6,16,27;c,c,18,2q;,6,10,2r;,6,16,23;d,c,1y,34;d,z,1w,38;,c,18,2u;,6,1a,2b;p,5u,28,28;,6,12,2n;,6,13,27;,6,16,27;q,n,1w,34;,c,18,2u;,6,1a,2b;c,c,18,2u;d,n,23,34;,d,1k,1t;,d,1o,1t;,d,1r,1t;,11,1w,1h;,11,20,1h;,c,15,2u;,6,10,2n;,6,16,27;q,c,21,34;,c,15,2u;,6,1a,2b;c,c,15,2q;d,32,21,38;,3w,1m,1x;,3w,1p,1t;,3w,1t,1t;,2t,1w,1h;,2t,21,1h;,6,12,2n;,6,13,27;,6,16,23;d,c,1c,2u;c,c,1a,2q;,6,1a,2b;q,6,10,2r;,6,16,27;,6,19,27;d,6,19,27;c,c,18,2u;,6,17,23;,6,1a,2b;d,6,17,27;d,d,1w,1x;,c,18,2u;,6,12,2n;,6,13,23;,6,16,23;,6,19,27;c,d,1y,1x;,c,18,2q;,6,19,23;d,d,21,1x;,6,17,27;,6,1a,2b;d,d,1y,1x;,c,1d,2u;,6,17,2b;d,13,1y,1t;,13,21,1t;,13,25,1x;,10,2h,1h;,c,13,2i;,6,10,2n;,6,1a,2f;q,c,13,2q;d,p,2h,2c;,d,1y,1x;,d,21,1x;,d,25,1x;,c,13,2m;,6,10,2r;,6,16,27;d,6,12,2n;s,25,2f,28;,1y,1w,1t;,1y,20,1t;,1y,23,1x;,1k,18,2y;,6,10,2n;,6,1a,2b;2c,1h,2k,2c;,17,20,1x;,17,23,1t;,17,28,1x;,17,18,2u;,6,19,27;e,6,19,23;f,6,17,23;e,6,17,27;e,73,2k,2c;,7f,1t,1t;,7f,1w,1x;,7f,20,1x;,7f,23,1x;,6,10,2n;,6,19,1j;,6,1a,2b;,6,1f,2b;6,61,11,2q';
    const parts = PACKED.split(';');
    const notes = new Array(parts.length);
    let curCs = 0;
    let maxEnd = 0;
    for (let i = 0; i < parts.length; i += 1) {
      const seg = parts[i].split(',');
      if (seg[0]) curCs += parseInt(seg[0], 36);
      const durSec = round4(parseInt(seg[1], 36) / 100);
      const midi = parseInt(seg[2], 36);
      const vs = parseInt(seg[3], 36);
      const vel = round4(Math.max(0.12, Math.min(1, (vs >> 2) / 31)));
      const stem = STEM_NAMES[vs & 3];
      const timeSec = round4(curCs / 100);
      if (timeSec + durSec > maxEnd) maxEnd = timeSec + durSec;
      notes[i] = { time: timeSec, duration: durSec, midi, velocity: vel, stem };
    }
    const duration = round2(Math.max(209.54, maxEnd));
    return {
      id: 'never_gonna',
      title: 'Never Gonna Give You Up',
      subtitle: 'Db 大调 · 118 BPM · 80s 复古合成流行经典（原版 MIDI 四声部精编）',
      tag: '80s 经典',
      bpm: 118,
      duration,
      ensemble: {
        label: '80s 复古流行真乐队',
        reason: '《Never Gonna Give You Up》专属编配：大三角钢琴 + Rhodes 电钢 + 指弹电贝斯 + 录音室架子鼓',
        source: 'score',
        stems: {
          lead:  { instrument: 'piano',          active: true },
          chord: { instrument: 'epiano',         active: true },
          bass:  { instrument: 'bass_finger',    active: true },
          drums: { instrument: 'drums_acoustic', active: true }
        }
      },
      sections: [
        { start: 0,     end: 1.27,     label: '开场 · 经典 9 连电子滚鼓',          mood: 'intro',   cue: '0.00s 瞬间炸出 9 声下行通鼓过门，拉开 80s 复古狂欢！' },
        { start: 1.27,  end: 17.80,    label: '前奏 · 经典 Hook 旋律进场',       mood: 'groove',  cue: '标志性 C#5-D#5-G#4 前奏响起，Rhodes 电钢与电贝斯齐步律动' },
        { start: 17.80, end: 41.95,    label: '主歌 I · We\'re no strangers',     mood: 'lift',    cue: '大三角钢琴明亮唱出主歌旋律，鼓组与贝斯稳稳推拍' },
        { start: 41.95, end: 60.00,    label: '副歌 I · Never Gonna Give You Up!', mood: 'peak',    cue: '全员火力全开！经典副歌旋律与 80s 合成和声交织爆发' },
        { start: 60.00, end: 81.50,    label: '主歌 II · Inside we both know',   mood: 'groove',  cue: '律动收束蓄势，电贝斯走线与和弦切分默契呼应' },
        { start: 81.50, end: 118.00,   label: '副歌 II · 双倍高潮连击',          mood: 'peak',    cue: '连续两轮副歌高能输出，按 A–K 随时锁调加入即兴华彩' },
        { start: 118.00, end: 155.00,  label: '间奏与主歌 III · 经典律动回归',   mood: 'lift',    cue: '间奏 Funky 贝斯领衔推进，主旋律再度蓄力抬升' },
        { start: 155.00, end: duration, label: '终章 · 终极副歌狂欢收束',        mood: 'resolve', cue: '终极副歌反复回响，渐慢收束于温暖 80s 和声' }
      ],
      notes
    };
  }

  // -------------------------------------------------------------------------
  // 曲目 5：cancel_57 — 《第57次取消发送》（原版 MIDI 85 BPM · 1,665 音符 · 188.40s）
  // 源自 第57次取消发送.mid 三声部钢琴织体精编（B 大调 · Salamander 音乐厅大三角钢琴独奏）
  // -------------------------------------------------------------------------
  function buildCancel57Score() {
    const STEM_NAMES = ['lead', 'chord', 'bass', 'drums'];
    const PACKED = ',43,1k,30;10,2t,1n,2s;12,h,1u,2w;i,i,1u,2s;j,f,1u,2w;i,l,1u,30;h,47,1i,2w;11,36,1p,2w;12,24,1u,2w;20,4d,1g,2w;10,3k,1n,2w;12,4c,1u,2w;21,4d,1b,2y;z,36,1n,2w;13,25,1r,2w;11,17,1i,2s;11,45,1k,30;10,1l,1n,2w;10,i,1u,2w;i,j,1u,2s;j,i,1u,2s;i,l,1u,30;i,47,1i,30;12,35,1p,2w;11,24,1u,2w;1y,4a,1g,2w;14,3a,1n,2s;10,2c,1u,2w;21,42,1b,2y;10,22,1n,2w;12,24,1r,2w;12,12,1n,2s;z,11,1z,30;1,44,1k,2x;11,35,1n,2x;,z,1z,2w;10,27,1u,2x;,10,1z,2w;11,14,1z,30;z,12,21,34;2,46,1i,2x;10,12,21,30;1,36,1p,2x;11,24,1u,2x;,t,21,30;t,1c,21,30;7,14,23,34;10,17,1g,2x;,45,1z,30;u,3g,2d,30;7,3a,1n,2x;,3a,2f,30;z,29,2b,30;1,29,1u,2x;22,1c,1b,2y;11,1z,1n,2s;10,2b,1r,2w;10,19,1n,2s;j,1p,1u,2s;j,46,1k,2x;,12,1z,30;z,37,1n,2t;3,10,1z,2s;y,28,1u,2x;3,10,1z,2w;11,13,1z,2w;y,47,1i,2x;,z,21,34;11,37,1p,2x;1,36,21,2w;10,25,1u,2x;,25,23,30;x,19,26,30;13,47,1g,2x;1,45,1z,30;v,48,2f,30;5,39,1n,2t;,3i,2i,30;11,28,1u,2x;,2l,26,2t;,4m,2b,2w;21,1f,1b,2y;11,1z,1n,2s;10,28,1r,2w;10,1a,1n,2s;m,o,1m,2o;h,46,1k,31;,11,1z,30;10,35,1n,2t;2,10,1z,2s;y,27,1u,2x;3,10,1z,2w;10,14,1z,2w;z,12,21,30;1,4a,1i,31;11,37,1p,2x;,2r,21,30;r,17,24,2w;b,26,1u,2x;,26,26,30;x,18,24,30;s,g,21,2w;b,45,1g,2x;,5l,23,30;10,41,1n,2w;11,32,1u,30;11,4u,21,30;10,4a,1b,2y;11,1z,1n,2p;,38,1u,2w;11,29,1r,2w;z,1a,1n,2s;u,10,21,2w;7,4a,1k,31;1,10,23,30;z,3a,1n,2t;2,3a,23,30;z,2a,1u,30;12,17,1z,2w;3,14,1r,2t;x,46,1i,31;1,42,21,30;z,22,1p,2x;,22,1z,2w;13,23,1u,2x;,22,1y,30;11,13,1p,2x;,5b,1z,30;y,48,1g,2w;11,22,1n,2w;10,2d,1u,2w;13,1c,1n,2w;z,24,1b,2y;11,37,1n,2s;11,27,1r,2w;12,14,1i,2w;j,l,1f,2u;d,4b,1w,2s;5,46,18,32;,z,1z,30;10,21,1n,2t;1,10,1z,2w;10,25,1r,2x;2,2b,1u,31;,z,1z,2w;z,14,1n,2x;1,14,1z,30;g,o,1f,2u;j,17,16,2y;,48,1i,31;,11,21,30;11,37,1p,2x;,13,21,30;10,27,1r,2x;,27,1u,2x;4,r,21,30;s,1b,21,2w;7,14,23,30;,14,1m,2x;z,47,1g,31;1,46,14,32;,20,1z,30;v,3d,21,30;5,20,1n,2t;3,35,23,30;x,28,1r,2t;,2w,1z,2w;1,27,1u,2x;10,1f,1n,2w;11,45,1b,2y;l,x,1i,2s;f,1y,1n,30;k,21,1i,2w;j,3z,1r,31;,1h,1u,2x;,1z,1z,30;w,18,1n,2x;4,14,1w,2w;h,2l,1u,2w;1,m,1i,2x;g,47,18,32;2,z,1z,30;1,3i,1k,2x;z,10,1z,30;1,35,1n,31;z,26,1r,2x;1,10,1z,2w;2,24,1u,31;10,y,1i,2x;,14,1z,2w;h,m,1k,2w;i,4a,16,2y;,4a,1i,2x;,11,21,34;10,37,1d,2u;1,38,21,30;10,28,1p,2x;,27,23,30;4,24,1u,2x;y,16,1m,2x;1,16,26,30;i,o,1a,2u;h,46,14,32;,1z,1z,30;s,3g,23,30;b,1y,1n,2x;,35,26,30;x,26,1r,2t;1,25,1u,2x;,25,1z,2w;10,17,1n,30;m,l,1i,2s;g,3i,1b,32;x,14,2f,30;5,1h,1i,2x;,19,2i,30;h,1g,1n,2w;i,5,1p,2x;,i,2f,34;1,25,1r,31;1,24,1u,2x;9,1w,2i,30;8,1n,1i,2t;,1n,2f,30;g,17,1n,2x;1,17,2d,30;j,o,1b,2u;i,3k,18,32;2,11,1z,31;,45,2b,30;10,34,1n,2t;1,y,1z,2w;z,12,1z,2x;,24,1r,2x;,21,28,30;3,22,1u,2x;f,i,1k,2w;i,13,1k,2x;3,13,1z,2w;f,n,18,2y;k,4a,16,32;,11,21,31;,31,28,30;1,20,1i,2x;10,1y,1p,2x;,2t,2d,34;1,35,21,2x;z,25,1r,2x;,21,26,2x;,5,2a,31;,24,1i,2x;,25,2i,34;1,24,1u,2x;z,1a,2g,34;,15,1p,2x;1,16,24,2x;,14,28,2x;u,d,2d,30;7,45,14,32;,47,23,31;,21,26,2x;,45,2f,34;10,22,1b,2u;10,27,1r,2t;1,28,1n,2x;,27,1u,2x;,25,26,2s;s,1f,1z,2w;8,z,1b,2y;,4v,21,30;k,4l,1d,2y;h,46,1b,2y;i,2k,1i,2s;j,35,1n,31;1,35,1u,2w;h,2n,1p,2w;k,24,1r,30;10,14,1i,2w;s,c,21,2w;7,47,18,32;1,10,1z,31;1,2z,1k,31;,z,23,30;u,37,21,30;7,1i,1n,31;,1z,1z,2x;,35,23,34;y,27,1r,31;4,24,1u,30;g,1n,1n,30;i,15,1k,31;,16,1z,30;j,m,1f,2y;i,46,16,2y;,44,1y,31;,45,21,30;z,35,1d,2u;,14,1u,2w;11,25,1p,2x;1,10,1z,30;3,x,1u,2x;z,12,1g,2x;,14,1i,2t;,31,1u,2x;,1x,1z,30;h,4l,1b,2u;i,47,14,32;3,20,1g,2s;10,1z,1n,2w;y,22,1r,31;3,26,1g,2t;,20,1u,30;y,1e,1n,2w;m,30,1i,2s;g,23,1r,2x;,3i,1b,2y;1,1z,1u,30;z,10,1n,30;j,2j,1k,2w;i,26,1z,34;,24,1n,31;1,1z,1u,2x;2,1z,1r,2x;g,1m,1i,2w;i,14,21,34;1,13,1f,2y;,53,1w,2x;h,n,1b,2u;h,47,18,36;,20,1u,2x;2,z,1k,31;,1t,23,34;1,1z,1r,2x;z,37,1k,30;u,2d,23,30;4,28,1z,31;1,28,1u,2x;1,27,26,34;1,26,1i,2x;,26,1n,31;10,16,1d,2y;j,n,1f,2u;g,4a,16,2y;2,47,1y,31;2,1r,21,34;11,1z,1d,2y;r,2e,21,2w;5,28,1z,31;3,24,23,30;,27,1i,2x;,25,1r,2x;1,24,1m,31;10,14,1d,2y;z,46,14,32;2,3i,1k,2x;,51,1u,31;1,45,1w,34;y,31,1b,2y;,20,1n,2w;11,26,1p,2x;,22,1r,30;11,15,1n,2w;,14,1g,2x;j,m,1k,2w;h,10,1b,32;1,1z,1m,31;,47,1r,31;,2k,1y,34;10,35,1b,2y;,22,1n,2x;,k,1u,2x;1,i,1z,30;j,2n,1z,30;1,2h,1u,2x;g,26,1m,31;2,24,1p,2w;i,1m,1y,31;,17,21,34;i,14,1n,30;h,n,1i,2w;a,e,21,34;9,45,18,36;,1y,1k,31;,20,1u,31;,24,23,34;10,21,1f,2y;10,1m,1k,2x;2,24,1n,31;,27,1u,2x;,24,26,34;1,24,1z,2x;1,22,23,2o;z,13,1f,2y;j,j,1k,2w;f,4a,16,2y;1,21,1i,2x;1,49,1y,31;,1s,21,34;11,1z,1d,2y;s,2g,21,2w;6,2a,1z,31;2,27,1i,2x;,27,23,30;1,27,1m,2x;,27,1r,2x;z,17,1d,2y;k,n,1f,2y;i,45,1k,2x;,45,1w,34;1,3i,1u,2x;z,20,1g,2x;,z,1n,2s;10,10,1n,2x;,27,1r,30;11,15,1g,2x;,17,1n,2w;j,i,1u,2w;g,49,1b,32;3,3z,1u,2x;,2j,1y,34;g,13,1i,2w;j,37,1n,2x;2,i,1z,30;,k,1w,2x;j,2m,1i,2x;,2l,1z,30;3,2j,1w,2x;e,25,1m,31;1,z,1p,30;i,1l,1y,31;,19,21,30;j,13,1p,2w;g,1l,1d,2y;a,f,21,30;8,3n,18,32;,22,1u,2x;,47,23,34;2,1z,1k,2x;y,1l,1f,2y;t,2f,24,34;6,2a,1z,31;2,25,1n,2x;,27,26,30;1,26,1k,2x;,66,1u,2t;j,g,1f,2y;i,15,1f,2y;l,k,18,2y;f,48,16,2y;,1s,21,34;1,5,1p,2x;,47,1y,31;11,20,1d,2y;r,2g,21,2w;6,29,1z,31;2,27,1i,2x;,27,23,30;1,26,1r,2x;1,25,1m,2x;10,14,1d,2u;11,47,14,32;,20,1k,31;,47,1s,2x;,47,1w,34;10,20,1n,2w;1,1z,1g,2x;10,1z,1r,30;1,1i,1k,35;10,16,1g,2x;,15,1n,2w;h,q,1k,2w;j,4a,1b,32;1,47,1m,31;,42,1r,31;,2j,1y,34;z,j,1u,2x;1,2h,1f,2u;,21,1n,2x;,i,1z,30;j,2i,1u,2x;,2o,1z,2w;h,z,1i,2t;1,26,1p,2w;i,1o,1y,31;,17,21,34;j,19,1i,2t;,15,1n,2w;g,p,1f,2y;a,h,21,34;9,46,1u,31;1,7,1r,2x;1,20,23,34;,45,18,32;,1z,1k,31;x,1l,1f,2y;13,25,1k,31;,25,1n,31;1,11,23,35;1,z,1z,31;,10,2b,38;h,1m,1f,2u;j,14,1i,2x;1,14,1z,2x;,13,23,31;,14,2b,34;h,o,1b,2u;h,3l,16,2y;2,46,21,35;,46,2a,38;,z,1y,31;10,21,1d,2y;,k,1y,2x;,k,26,34;,j,1u,2x;k,z,1u,2x;,y,1y,2x;1,z,26,34;e,28,1i,2x;2,26,1m,30;j,1o,1u,2x;,1o,1y,31;,1a,26,34;g,17,1d,2y;k,o,16,2y;b,e,26,34;4,4a,24,31;1,12,1z,2x;2,47,14,32;,5,1w,2x;1,47,28,34;10,31,1b,2u;,21,1r,2x;,20,1z,2w;10,27,1k,2x;,26,23,34;1,25,1u,31;x,18,1g,2x;3,15,1z,30;1,14,1r,31;i,n,1d,32;h,47,1b,32;1,21,21,30;1,44,1p,2x;,45,1y,35;h,31,1f,2u;e,24,1i,2w;6,27,1z,30;,34,1r,31;g,2k,1k,30;k,24,1n,31;,i,1u,31;,24,21,34;h,1n,1m,31;2,1l,1u,2s;h,15,1i,2x;,14,1w,30;8,x,1z,2w;9,n,1f,2y;2,n,23,30;6,g,26,30;c,45,18,36;,45,1k,35;2,2z,2b,34;y,20,1n,31;,1z,1z,2w;l,2l,2d,34;h,24,23,30;,23,1u,31;1,23,1r,2x;i,x,28,2w;g,15,1z,31;1,14,1n,31;,14,2b,34;h,n,1b,32;1,m,28,30;i,k,16,2y;,47,1i,2x;,43,26,31;1,47,2i,34;j,1z,2a,2x;,z,2d,2s;g,37,1p,2x;,z,21,2w;2,36,1z,2x;i,2q,2d,34;i,26,1r,2x;,10,21,2w;1,27,1u,31;h,1p,2a,2w;j,15,21,31;,17,2f,34;,14,1m,31;i,n,1d,2y;1,o,23,2w;f,11,14,36;3,f,1g,31;,1i,26,30;g,3m,1b,32;1,1i,21,30;i,34,1n,2x;,39,1z,31;,22,2b,30;j,2j,26,30;1,20,1k,2x;h,27,1r,31;1,1i,21,31;,26,2d,34;1,24,1u,31;i,4j,2f,34;h,18,2i,34;1,16,2b,31;,13,1g,31;i,n,1k,31;,o,21,30;j,3i,1b,36;,3j,23,31;,10,26,30;,a,1n,31;j,1z,2d,34;h,20,1i,2x;,10,26,30;1,34,1u,2x;i,2i,2b,30;i,26,1n,31;1,y,26,30;1,23,1r,31;g,1o,2d,34;h,16,1i,2t;,15,26,2x;1,14,2f,34;i,n,1b,2y;,o,23,30;k,47,18,36;,45,1k,35;,k,1z,35;,30,2b,34;g,24,28,30;i,22,1f,2y;,22,1z,2w;l,2n,2d,38;h,1h,1n,31;1,25,1r,2x;,25,1u,35;,25,23,34;j,z,28,2w;h,15,1f,32;,15,1z,31;1,14,2b,34;h,o,1n,2x;1,o,28,2w;h,r,16,32;1,n,1i,31;1,44,26,31;,45,2i,38;j,1z,2a,2x;,z,2d,2s;j,20,1i,2x;,20,1z,2w;h,10,2d,34;h,25,1m,2x;,24,1r,2x;,25,21,30;1,24,1u,31;j,1n,2a,2x;,1n,2d,2w;i,14,1i,2x;,14,2f,34;1,12,1z,2x;h,m,1d,32;2,k,23,2w;f,42,14,32;2,3i,1g,31;1,1h,26,34;i,1h,21,34;h,31,1b,2y;,35,1z,31;,20,2b,30;j,1h,1k,31;,1h,26,2w;h,24,1r,31;2,22,1u,35;,1g,21,31;,21,2d,34;h,1i,23,31;,1i,2f,34;i,14,1k,31;,14,26,31;,14,2b,35;,14,2i,38;i,l,1m,31;,l,21,30;i,11,1b,36;,y,2f,34;1,21,23,31;i,10,2d,34;,z,1i,2x;h,12,2f,34;2,20,1b,2y;,1i,26,2x;h,11,1i,2x;1,2n,2d,34;i,11,1n,31;1,z,2f,34;,1z,1r,31;,x,23,35;i,w,1i,2x;,z,26,31;,1m,2i,34;h,m,23,31;,15,2f,38;1,14,1b,32;1,14,1n,31;8,v,2b,30;7,o,1i,2x;1,o,26,30;5,k,23,2s;e,5,1r,31;1,1i,18,36;,2k,1k,35;,32,1z,34;1,z,1w,31;i,1i,1r,2w;h,22,1n,2x;,1k,1w,2w;k,2n,21,34;i,23,1r,2x;,21,1u,30;j,1h,1k,2x;1,x,1w,2s;g,13,1n,31;,13,1z,30;h,n,1b,32;2,l,1w,2w;i,46,1i,2x;,7,1u,2x;1,45,16,32;,41,26,34;i,1z,1y,2w;h,35,1n,31;,10,1u,2w;j,2o,21,30;g,27,1p,31;2,1i,1u,2w;i,1o,1y,2w;j,14,1m,31;,14,23,30;i,m,1u,2s;i,45,14,36;,45,1g,31;1,1h,26,30;i,3i,1b,2y;,1h,21,30;h,37,1z,31;,21,2b,30;i,2j,26,30;1,1i,1k,31;h,27,1r,31;1,1i,21,31;1,25,2d,34;1,24,1u,35;h,4k,2f,34;h,17,2i,38;1,h,1k,31;,16,2b,31;i,o,1k,31;,n,21,30;i,3k,23,31;1,4a,1b,32;,11,26,30;h,32,1i,31;2,1z,2d,34;i,31,1k,31;,z,26,30;i,2r,1n,31;,2p,2b,30;j,20,1r,31;,5,1z,31;,z,26,30;i,1q,2d,34;h,16,1f,2y;,18,26,31;1,16,2f,34;i,12,23,30;,o,1i,2x;j,46,18,36;,45,1k,35;1,i,1r,31;,32,1z,34;j,1f,1r,2w;h,35,1f,2y;,35,1w,2w;j,2l,21,34;h,25,1r,31;,25,23,31;,22,26,34;k,w,28,2w;g,16,2b,34;1,14,1n,35;1,13,1z,2x;f,o,1b,2y;2,o,28,2w;k,j,16,32;,46,1i,2x;,5l,26,31;,43,2i,38;j,1z,2a,2w;h,36,1p,2x;,36,1z,2x;,z,21,2w;i,10,2d,34;i,11,21,30;,25,1r,2x;3,24,1u,31;g,1o,2a,2x;1,1m,2d,2w;h,14,1m,31;1,14,21,31;,15,2f,34;i,m,1a,2y;1,l,23,2w;e,i,14,36;3,46,24,2x;1,y,1g,2x;,2z,2i,34;i,1h,21,30;g,5,14,2u;,21,1g,2x;1,37,1z,31;,21,2b,30;j,1i,26,2w;i,21,1n,2x;,25,1r,31;1,24,1u,31;,1h,21,31;,25,2d,34;i,1h,23,31;,1h,2f,34;h,14,1g,2x;,17,26,2x;,17,2i,34;1,15,2b,2x;j,n,1d,2y;,n,21,30;h,2c,1b,32;,10,23,35;,10,2f,34;1,a,1n,31;i,z,21,31;,y,1n,31;,1i,1r,31;,z,2d,34;i,10,23,35;,10,2f,34;1,1b,1i,31;g,t,1n,35;1,v,21,31;,u,2d,34;j,b,23,35;,b,2f,38;1,9,1r,35;,a,1u,35;h,h,1z,30;i,14,16,32;,13,1i,35;,g,1z,30;h,j,1z,30;2,l,1d,2y;c,27,21,30;5,47,18,32;1,2k,1k,35;,11,1z,31;,11,23,34;11,1z,1n,31;,2j,1z,31;1,35,23,34;10,25,1r,31;1,25,1u,35;,h,21,34;h,g,21,2w;1,1m,1k,31;h,15,1n,31;,11,21,30;k,l,1f,2y;,m,1z,34;e,4a,16,32;3,46,1y,35;1,s,21,34;u,3c,21,30;5,1i,1m,2x;,37,1p,2x;,21,1z,35;,36,23,34;11,27,1u,2w;1,26,1r,35;i,i,1m,2x;,z,1w,30;i,16,1m,31;,10,1z,30;k,m,1a,2y;,g,1w,34;h,45,14,32;,z,1z,30;,z,1w,2x;10,20,1n,31;,2j,1w,2x;,12,1z,30;10,27,1r,35;1,26,1u,31;1,g,1z,30;h,1n,1k,2x;1,g,1z,2w;h,1b,1n,31;,11,1z,30;j,l,1g,2x;,w,1w,2w;i,45,1b,32;1,2j,1z,34;z,1i,1n,2x;2,y,1u,30;h,22,1i,2w;j,26,1r,35;,25,1u,2w;i,1m,1n,2x;,h,1z,30;j,13,1f,32;,i,1z,30;i,l,1i,2x;,i,1z,2w;d,j,21,30;5,12,23,34;1,47,18,32;,32,1k,31;,11,1z,31;11,36,1n,31;,2i,1z,31;,37,23,34;11,26,1r,31;,2h,1u,35;,h,21,34;i,g,21,2w;h,11,21,30;3,14,1k,2x;g,n,1f,2y;1,n,1z,30;j,19,16,2y;,21,1i,2x;,23,1y,31;,s,21,34;s,18,21,30;6,37,1p,2x;,21,1z,31;1,20,23,34;j,2n,1m,2w;i,z,1i,2x;,24,1r,35;,24,21,30;3,22,1y,2p;f,10,1w,30;h,18,1i,2x;1,10,1z,35;,15,23,30;j,i,1w,30;i,z,1w,2x;,z,1z,30;1,45,14,32;h,3l,1b,2y;i,2j,1w,31;,1j,1z,30;2,20,1i,2x;i,2i,1n,2w;h,29,1r,35;,22,1u,2x;1,27,21,34;i,i,1z,2w;i,11,1z,30;,17,1i,31;j,n,1w,30;i,45,1b,32;,r,1n,31;,z,1u,31;,z,1z,30;10,i,1n,31;,10,1u,31;,1i,1z,34;j,10,1n,30;i,25,1r,35;,26,1u,2w;k,1l,1n,31;,g,1z,30;f,16,1i,31;2,i,1z,30;i,h,1z,30;1,l,1f,2y;h,43,26,30;1,46,18,32;,32,1k,31;,2i,1z,2x;s,3g,1y,31;,3e,24,34;8,36,1f,32;i,2p,23,30;1,h,1u,31;h,25,1r,2x;,27,1u,30;j,i,1z,30;j,14,1k,2x;,h,1z,2w;i,i,1z,2w;j,43,26,30;,v,16,2y;,2i,1z,2x;s,3g,24,30;,3e,1w,2x;9,1z,1p,2w;h,2p,23,30;1,2q,1u,31;i,25,1r,34;i,h,1z,30;h,17,1p,31;,j,1z,30;k,j,1z,2w;j,z,14,32;,d,1g,2x;,32,1z,31;,46,26,34;10,37,14,2y;,2j,1g,2x;,36,1y,2x;1,3c,24,34;i,1i,1n,2w;h,27,1r,35;,27,23,34;1,28,1w,31;11,z,1n,2x;1,14,1z,30;,13,1u,2x;h,q,1g,2w;8,t,21,34;1,4d,1s,31;8,11,1n,2w;1,46,1b,32;k,2h,21,2w;5,1t,23,34;1,1a,1u,2x;c,1z,1n,30;y,27,1r,35;,27,26,30;1,26,1u,31;j,1i,23,2w;i,14,1n,31;,q,21,30;k,k,1g,2w;8,d,21,2w;9,12,23,34;1,45,18,32;,y,1k,31;,z,1z,31;y,36,1k,2x;2,1z,1z,31;2,1x,1n,31;,33,23,34;z,24,1r,31;,25,1u,34;z,14,1n,31;1,14,1z,30;j,l,1f,32;h,47,16,32;1,46,21,34;1,20,1y,35;y,23,1z,30;2,1i,1m,2x;1,35,1p,2x;,35,1w,35;10,24,1r,35;,24,1y,34;1,z,1u,2x;g,i,1m,30;k,14,1m,31;,2z,1u,31;,15,1z,30;g,o,1a,2y;j,47,14,36;11,32,1n,30;10,24,1r,35;1,24,1u,2w;11,15,1k,30;j,n,1g,2w;g,3k,1b,36;,46,1p,31;2,1z,1n,31;2,1x,1r,2w;,44,1u,30;10,35,1f,32;b,15,1i,30;c,2e,1k,30;b,1d,1r,34;,27,1n,35;j,i,1i,30;k,14,1i,30;b,t,1r,30;5,o,1b,2y;2,i,1w,2w;8,g,1z,30;a,45,18,36;,a,1k,35;,45,23,34;,44,1w,31;10,2g,1f,2y;t,2b,24,30;7,27,1u,31;,24,1z,31;1,23,1k,31;,23,1n,31;,23,26,34;11,13,1i,30;g,n,1f,2y;i,4b,16,32;3,46,1y,35;,1r,21,34;1,5,1p,2x;10,20,1d,32;r,2g,21,30;6,2a,1z,31;2,26,23,30;1,27,1i,31;,27,1m,31;,27,1r,2x;11,16,1d,2y;y,47,14,36;4,1z,1k,31;,46,1u,31;,45,1w,34;z,1z,1g,2t;,21,1n,2x;,21,1z,2w;11,1i,1k,35;,21,1r,31;,25,23,34;11,14,1g,31;,14,1n,31;,14,1z,30;i,o,1k,2w;j,z,1b,32;,45,1r,2x;,2i,1y,34;1,1z,1m,31;z,35,1b,2y;,35,1n,2x;1,j,1u,2x;,j,1z,30;j,2l,1z,30;1,2g,1u,2x;g,24,1m,31;1,23,1p,30;i,1l,1y,31;,17,21,30;h,13,1f,32;i,o,1i,2w;a,f,21,34;8,45,18,36;1,1z,1k,31;,22,1u,2x;1,44,23,34;z,34,1f,2y;z,25,1k,31;1,24,1n,35;2,26,1z,31;,3i,1u,31;,22,26,34;10,14,1d,2y;x,4c,16,2y;4,47,1y,31;1,1s,21,34;10,20,1d,2y;t,2f,21,30;6,28,1i,2x;1,27,1m,31;1,25,23,34;,24,1r,2x;,24,1z,31;10,15,1d,2y;i,n,1a,2y;g,48,14,36;5,1z,1k,2x;,45,1w,34;,45,1u,31;3,u,1n,2l;u,20,1g,2x;,20,1n,2w;12,26,1k,31;1,20,1r,30;y,15,1g,31;1,16,1n,30;z,49,1b,32;3,2h,1r,2x;,2i,1y,34;1,1x,1m,31;f,3q,1i,2w;k,36,1n,2x;1,i,1u,2x;1,f,1z,30;h,2i,1u,2x;,2n,1z,30;h,25,1m,31;1,24,1p,30;i,1z,1r,2x;,1n,1y,31;,1a,21,34;h,11,18,32;j,m,1a,2y;b,f,21,30;7,47,18,32;,1z,1u,31;,48,23,34;2,w,1k,31;x,11,1k,30;v,2d,24,34;6,2a,1u,2x;,28,1z,35;1,27,1k,2x;,27,26,34;1,26,1n,35;10,17,1b,2y;k,m,1f,2y;h,31,16,2y;,46,1y,35;2,1u,21,34;10,34,1d,2y;g,g,1i,2w;f,2b,21,34;2,27,1i,2x;2,25,1m,31;,25,23,34;1,24,1r,2x;,24,1z,31;10,15,16,2u;11,z,14,32;,20,1k,31;,46,1w,34;1,47,1s,2x;10,35,14,2y;,1z,1g,2x;,1z,1n,2x;,1z,1z,2w;10,1h,1k,35;1,21,1r,35;,2f,23,34;10,14,1g,2x;,16,1n,31;,16,1z,30;i,o,1k,2w;h,48,1b,32;2,2l,1r,2x;,2k,1y,34;1,41,1m,2x;j,2g,1i,2w;g,34,1n,31;,31,1u,31;1,i,1z,30;j,2k,1s,31;,2l,1z,30;i,23,1p,34;j,1j,1y,31;1,1j,1r,31;,17,21,34;f,15,1i,2w;h,m,1f,2y;b,d,21,30;a,45,1u,2x;,21,23,34;1,45,18,32;,y,1k,31;z,z,1k,30;10,27,1k,31;,27,1n,31;2,26,1r,2x;,10,1z,31;,10,23,35;1,y,28,31;,z,2b,38;i,x,1b,2y;g,14,1i,31;2,15,1z,31;,14,23,31;,15,28,35;,14,2b,34;f,p,1b,2u;j,3m,16,32;2,z,1y,31;,46,21,31;,z,26,31;,45,2a,34;10,1z,1d,2u;,1j,1u,2x;,g,1y,31;,h,23,31;,h,26,34;i,g,1i,2x;,12,1y,31;,11,23,31;1,11,26,30;h,k,1i,2x;,27,1m,31;1,25,1p,2w;j,1n,1y,2x;,1n,23,31;,1m,1i,2t;,1m,1u,2x;,1c,26,30;g,15,1d,2y;l,n,16,2y;c,e,26,34;4,46,24,35;2,10,14,32;,10,1z,2x;,45,28,34;,z,1w,31;10,11,14,2y;,10,1z,2w;1,10,1w,2t;g,12,1b,2u;k,24,1k,35;,11,1z,31;,23,23,34;1,23,14,2y;,y,1g,31;1,z,1w,2x;h,1i,1b,2u;h,14,1g,2x;2,12,1w,2x;,12,1z,2w;h,l,1d,32;j,1h,1n,31;1,x,1b,32;,3i,1y,30;,1h,1u,2x;h,z,1i,2x;,3i,1r,2w;h,11,1b,2y;2,30,1z,2w;,34,1s,2x;h,h,1i,2x;,i,1n,31;1,z,1u,2s;h,i,1i,31;1,1h,1b,32;,24,1n,35;,z,21,30;1,24,1w,2x;g,f,1i,2x;1,1m,1u,2w;g,16,1i,31;1,15,16,2y;1,14,21,30;j,l,1b,2u;,l,1y,30;h,e,1r,31;,21,23,34;1,3i,18,36;,1i,1k,35;,10,1z,31;12,33,1f,2y;,y,1z,30;h,10,1k,30;a,2c,24,30;6,26,26,34;1,27,1u,31;,12,1z,31;1,24,1n,35;1,25,23,31;1,22,1r,2x;h,i,1k,2w;i,13,1z,2w;1,12,1k,31;g,l,18,2y;i,4a,16,36;2,47,1y,35;1,1s,21,30;1,5,1p,2x;10,1j,1d,2y;,21,1u,2w;r,2g,21,30;6,29,1z,30;3,26,1r,31;,27,1i,2x;,27,1m,35;k,z,1d,2u;g,15,1a,2y;1,17,1u,30;h,p,1d,2y;i,22,14,36;2,20,1k,31;1,45,1w,34;y,32,1b,2y;2,1z,1g,2x;,1z,1z,30;,1y,1n,2x;y,25,23,34;1,22,1r,31;1,24,14,2y;,24,1k,35;10,14,1g,2x;,15,1n,31;,13,1z,30;i,o,1d,2y;j,32,1b,32;,46,1r,31;,2i,1y,34;1,1z,1m,31;z,37,1n,2x;,2i,1i,2t;,j,1u,2x;,i,1z,30;k,2i,1u,2x;,2m,1z,30;h,25,1m,31;1,h,1p,31;,h,21,30;j,1l,1p,2x;,1l,1y,31;,17,21,30;j,12,1b,2y;f,o,1i,2w;a,f,21,30;a,46,18,36;,22,1u,2x;,47,23,34;10,1j,1f,2y;3,y,1z,30;x,26,1k,31;,25,1n,35;2,52,1u,2x;,13,1z,31;,26,26,34;i,i,1f,32;j,12,1f,2y;3,11,1z,2w;u,48,16,32;2,46,1y,35;1,1r,21,30;,5,1p,2x;j,2h,1d,2y;h,z,1i,30;i,2l,1f,32;a,2e,21,30;6,27,1z,35;2,25,1i,2x;,25,1m,35;,24,23,34;1,24,1r,31;z,14,1d,2u;3,z,1u,2w;f,o,1a,2u;j,48,14,36;1,1i,1u,31;1,1z,1k,31;,45,1w,34;z,20,1g,2x;,10,1n,31;,1i,1z,30;k,1i,1u,30;h,27,1k,35;,26,1r,35;1,27,1n,31;,27,23,34;g,1o,1z,30;k,15,1g,2x;,10,26,30;1,15,1u,31;i,o,21,30;f,49,1b,32;2,1l,26,31;2,44,1y,35;,2k,2a,38;1,z,1m,31;h,2u,23,30;h,36,1n,2x;1,j,2b,34;1,35,1z,31;,35,28,31;j,1z,1i,2x;,23,2b,34;,1y,26,2x;h,z,1p,34;i,1n,1m,31;1,1m,2d,38;,1l,2a,35;1,1l,21,35;g,14,1p,30;c,o,23,30;6,h,26,2w;1,l,1i,31;3,d,2b,30;e,1y,26,35;,3k,18,36;,46,23,35;,12,2b,35;,45,2f,38;1,11,1k,35;12,33,1k,31;,v,2b,34;g,10,1f,32;b,2d,2g,34;4,13,2b,35;1,2a,26,31;1,26,2i,38;1,25,1n,35;j,h,1f,32;j,13,1f,32;,16,2b,30;j,l,18,32;g,3k,16,2y;1,47,21,31;,47,2a,35;,1r,2d,38;10,22,26,30;1,1i,1d,2y;h,1i,1i,2w;a,2h,2d,34;6,2c,2b,35;2,28,2f,38;,29,23,31;2,26,1m,34;i,1o,1d,2y;j,17,1i,2x;,15,26,30;h,p,16,2y;j,44,14,32;,45,1w,31;,45,24,35;,47,28,34;11,20,1z,2w;,1h,1b,2y;i,1i,1g,2w;i,1i,1k,31;,1z,23,34;1,25,1n,35;i,1h,1b,2y;h,14,1g,2x;,16,1z,30;j,n,1k,30;h,42,23,35;1,3k,1b,32;,2l,2a,38;1,46,1y,31;1,3d,1m,31;j,z,1i,2w;f,k,26,35;1,37,1n,31;,j,2b,34;1,i,1z,31;i,11,26,31;,2p,2b,34;1,10,1i,2x;,2o,1z,31;i,24,1p,34;i,18,2d,38;,i,1i,31;,1o,21,35;,1o,2a,35;1,1f,26,31;j,12,1i,30;g,o,1b,2y;9,1i,2d,38;8,4a,26,31;,49,23,35;1,20,2f,38;2,3k,18,36;,1i,1k,35;10,21,1f,2y;j,2o,1k,30;c,27,2m,38;5,11,2b,35;,11,2f,35;,12,2k,35;,27,1n,35;1,10,2n,3c;1,26,1r,2x;y,17,2b,35;,17,2f,39;2,15,1f,2y;,16,2k,35;,17,2n,38;i,o,18,32;g,3m,16,32;1,49,2d,39;1,10,1i,31;,z,2i,39;,47,2m,3c;z,l,2f,35;1,38,1i,31;,j,26,31;,k,2a,31;,j,2i,34;j,2l,1f,32;1,z,26,31;,10,2i,38;1,z,2a,35;,x,2f,35;h,24,1p,2w;1,24,1m,31;g,1o,2f,35;1,1m,26,35;1,1l,1d,32;,1m,2a,31;,1a,2i,38;k,12,1a,2y;g,n,16,2u;b,d,2i,38;4,45,2g,35;2,10,14,36;,s,2b,35;,10,28,31;2,42,2k,34;q,3d,2b,38;9,35,14,2y;1,34,28,34;b,2t,18,2y;c,e,1b,2y;c,24,1k,35;2,23,1g,31;,23,26,30;,g,1b,2y;,y,1u,31;,14,23,31;i,1i,1b,2q;i,10,1u,31;,14,1z,30;j,m,1d,2y;h,45,1b,32;,11,1u,31;,45,1y,30;j,2h,1i,2w;j,31,1k,31;,z,1u,31;,34,1z,30;h,2n,1n,2w;j,24,1p,31;1,23,1u,2x;,24,21,34;z,15,1i,30;11,45,1k,30;11,35,1n,2s;11,2a,1u,2w;21,46,1i,2w;11,37,1p,2w;11,24,1u,2w;21,45,1g,2w;11,3c,1n,2w;10,5k,1u,2w;21,47,1b,2y;z,38,1n,2w;13,25,1r,2w;21,4a,1k,30;11,3a,1n,2w;11,2b,1u,2w;20,4a,1i,30;12,39,1p,2w;11,2c,1u,2s;1z,49,1g,2w;13,3b,1n,2s;10,2v,1u,2s;22,3u,1b,2y;y,2w,1n,2s;12,1z,1r,2s';
    const parts = PACKED.split(';');
    const notes = new Array(parts.length);
    let curCs = 0;
    let maxEnd = 0;
    for (let i = 0; i < parts.length; i += 1) {
      const seg = parts[i].split(',');
      if (seg[0]) curCs += parseInt(seg[0], 36);
      const durSec = round4(parseInt(seg[1], 36) / 100);
      const midi = parseInt(seg[2], 36);
      const vs = parseInt(seg[3], 36);
      const vel = round4(Math.max(0.12, Math.min(1, (vs >> 2) / 31)));
      const stem = STEM_NAMES[vs & 3];
      const timeSec = round4(curCs / 100);
      if (timeSec + durSec > maxEnd) maxEnd = timeSec + durSec;
      notes[i] = { time: timeSec, duration: durSec, midi, velocity: vel, stem };
    }
    const duration = round2(Math.max(188.40, maxEnd));
    return {
      id: 'cancel_57',
      title: '第57次取消发送',
      subtitle: 'B 大调 · 85 BPM · 音乐厅大三角钢琴独奏（原版 MIDI 精编）',
      tag: '抒情钢琴',
      bpm: 85,
      duration,
      ensemble: {
        label: '音乐厅大三角钢琴独奏',
        reason: '《第57次取消发送》专属编配：Salamander 大三角钢琴三声部织体（鼓组本曲休止）',
        source: 'score',
        stems: {
          lead:  { instrument: 'piano',          active: true },
          chord: { instrument: 'piano',          active: true },
          bass:  { instrument: 'piano',          active: true },
          drums: { instrument: 'drums_acoustic', active: false }
        }
      },
      sections: [
        { start: 0,      end: 28.00,    label: '前奏 · 深夜对话盒',          mood: 'intro',   cue: 'B 大调大三角钢琴轻声落键，单选示波缓缓描出抒情旋律线' },
        { start: 28.00,  end: 75.00,    label: '主歌 · 反复打字又删去',      mood: 'warm',    cue: '分解和弦在 <checkbox> 矩阵间悄然流动，低音钢琴稳稳托住呼吸感' },
        { start: 75.00,  end: 112.00,   label: '副歌 I · 情绪渐涌',         mood: 'lift',    cue: '右手高音直上高八度，复选矩阵与滑块波阵随抒情高潮全面点亮' },
        { start: 112.00, end: 148.00,   label: '间奏与主歌 II · 沉默回声',   mood: 'calm',    cue: '短暂回落蓄力，可把和弦换成弦乐群或大提琴试试室内乐改编' },
        { start: 148.00, end: 178.00,   label: '终章副歌 · 第 57 次定格',    mood: 'peak',    cue: '全曲最炽热段落冲上最高音 B6，按 A–K 随时锁调加入即兴华彩' },
        { start: 178.00, end: duration, label: '尾声 · 取消发送的余韵',      mood: 'resolve', cue: '音符渐疏渐轻，在音乐厅自然残响中温柔收束' }
      ],
      notes
    };
  }

  const SCORES = Object.freeze([
    buildNeverGonnaScore(),
    buildCancel57Score(),
    buildCanonScore(),
    buildNeonJazzScore(),
    buildOrigamiFinaleScore(),
  ]);

  function getScoreById(id) {
    if (!id) return null;
    const key = String(id).trim().toLowerCase();
    for (let i = 0; i < SCORES.length; i += 1) {
      if (SCORES[i].id.toLowerCase() === key) return SCORES[i];
    }
    return null;
  }

  function getSectionAtTime(scoreOrId, timeSec) {
    const score = typeof scoreOrId === 'string' ? getScoreById(scoreOrId) : scoreOrId;
    if (!score || !Array.isArray(score.sections) || score.sections.length === 0) return null;
    const dur = Number(score.duration) || 1;
    const t = ((Number(timeSec) || 0) % dur + dur) % dur;
    for (let i = 0; i < score.sections.length; i += 1) {
      const sec = score.sections[i];
      if (t >= sec.start && t < sec.end) return sec;
    }
    return score.sections[score.sections.length - 1];
  }

  // =========================================================================
  // 三、帧数据标准化工具（宽容兼容 1 号 / 2 号的字段命名）
  // =========================================================================

  function normalizeFrame(rawFrame, rawModeArg) {
    const f = rawFrame && typeof rawFrame === 'object' ? rawFrame : {};
    const score = f.score || (f.scoreId ? getScoreById(f.scoreId) : null);
    const time = Number.isFinite(f.time)
      ? f.time
      : Number.isFinite(f.currentTime)
        ? f.currentTime
        : 0;
    const isPlaying = Boolean(
      f.isPlaying !== undefined ? f.isPlaying : f.playing !== undefined ? f.playing : false
    );
    const energy = clamp(
      f.energy !== undefined ? f.energy : f.rms !== undefined ? f.rms : f.level !== undefined ? f.level : 0,
      0,
      1
    );
    const beatPulse = clamp(
      f.beatPulse !== undefined ? f.beatPulse : f.beat !== undefined ? f.beat : f.pulse || 0,
      0,
      1
    );
    const mixRatio = clamp(
      f.mixRatio !== undefined ? f.mixRatio : f.formMix !== undefined ? f.formMix : 0.5,
      0,
      1
    );
    const rawMode = Boolean(
      rawModeArg !== undefined
        ? rawModeArg
        : f.rawMode !== undefined
          ? f.rawMode
          : f.nakedMode !== undefined
            ? f.nakedMode
            : false
    );
    const is3D = Boolean(
      f.is3D !== undefined ? f.is3D : f.mode3d !== undefined ? f.mode3d : f.relief3D || false
    );

    const matchedSec = score ? getSectionAtTime(score, time) : null;
    const sectionLabel =
      f.sectionLabel ||
      (typeof f.section === 'string' ? f.section : f.section && f.section.label) ||
      (matchedSec && matchedSec.label) ||
      '';
    const sectionMood =
      f.sectionMood ||
      (f.section && f.section.mood) ||
      (matchedSec && matchedSec.mood) ||
      '';
    const sectionCue =
      f.sectionCue ||
      (f.section && f.section.cue) ||
      (matchedSec && matchedSec.cue) ||
      '';

    const title =
      f.title ||
      f.trackTitle ||
      f.fileName ||
      (score && score.title) ||
      '原生控件交响厅';

    const bands = Array.isArray(f.bands)
      ? f.bands
      : Array.isArray(f.spectrum)
        ? f.spectrum
        : Array.isArray(f.meters)
          ? f.meters
          : null;

    const bassEnergy = clamp(
      f.bassEnergy !== undefined
        ? f.bassEnergy
        : f.stemEnergies && f.stemEnergies.bass !== undefined
          ? f.stemEnergies.bass
          : bands && bands.length > 0
            ? bands[0]
            : energy * 0.95,
      0,
      1
    );
    const midEnergy = clamp(
      f.midEnergy !== undefined
        ? f.midEnergy
        : f.stemEnergies && f.stemEnergies.chord !== undefined
          ? f.stemEnergies.chord
          : bands && bands.length > 2
            ? bands[Math.floor(bands.length / 2)]
            : energy * 0.85,
      0,
      1
    );
    const highEnergy = clamp(
      f.highEnergy !== undefined
        ? f.highEnergy
        : f.stemEnergies && f.stemEnergies.lead !== undefined
          ? f.stemEnergies.lead
          : bands && bands.length > 0
            ? bands[bands.length - 1]
            : energy * 0.78,
      0,
      1
    );

    return {
      time,
      isPlaying,
      energy,
      beatPulse,
      mixRatio,
      rawMode,
      is3D,
      title: String(title),
      scoreId: f.scoreId || (score && score.id) || '',
      sectionLabel: String(sectionLabel),
      sectionMood: String(sectionMood),
      sectionCue: String(sectionCue),
      bands,
      bassEnergy,
      midEnergy,
      highEnergy,
      mutedStems: Array.isArray(f.mutedStems) ? f.mutedStems : null,
      now: nowMs(f),
    };
  }

  function sampleFiveBars(nf) {
    if (nf.bands && nf.bands.length >= 5) {
      const out = [];
      const n = nf.bands.length;
      for (let i = 0; i < 5; i += 1) {
        const start = Math.floor((i * n) / 5);
        const end = Math.max(start + 1, Math.floor(((i + 1) * n) / 5));
        let sum = 0;
        for (let j = start; j < end; j += 1) {
          sum += clamp(nf.bands[j], 0, 1);
        }
        out.push(clamp(sum / (end - start), 0, 1));
      }
      return out;
    }
    // 无完整频带数组时，用三频 + beatPulse + 轻微相位呼吸生成 5 根自然灵动的柱子
    const phase = nf.time * 7.5;
    const wave = (offset) => 0.14 * Math.sin(phase + offset);
    return [
      clamp(nf.bassEnergy * 0.88 + nf.beatPulse * 0.25 + wave(0.0), 0.05, 1),
      clamp((nf.bassEnergy * 0.5 + nf.midEnergy * 0.5) + nf.beatPulse * 0.18 + wave(1.1), 0.05, 1),
      clamp(nf.energy * 0.92 + nf.beatPulse * 0.24 + wave(2.2), 0.05, 1),
      clamp((nf.midEnergy * 0.45 + nf.highEnergy * 0.55) + nf.beatPulse * 0.14 + wave(3.3), 0.05, 1),
      clamp(nf.highEnergy * 0.86 + nf.beatPulse * 0.12 + wave(4.4), 0.05, 1),
    ];
  }

  // =========================================================================
  // 四、动态标签页标题 & 纯 SVG Favicon 生成器（零 Canvas）
  // =========================================================================

  function formatTabTitle(frame, rawMode, defaultTitle) {
    const nf = normalizeFrame(frame, rawMode);
    const fallback = defaultTitle || '视乐 · 原生表单交响与黑胶压盘工坊';
    if (!nf.isPlaying) {
      return fallback;
    }
    const levels = sampleFiveBars(nf);
    let bars = '';
    for (let i = 0; i < levels.length; i += 1) {
      const idx = Math.min(
        SPARK_BARS.length - 1,
        Math.max(0, Math.round(levels[i] * (SPARK_BARS.length - 1)))
      );
      bars += SPARK_BARS[idx];
    }
    const shortTitle = nf.title.length > 18 ? nf.title.slice(0, 17) + '…' : nf.title;
    if (nf.rawMode) {
      return `[素颜] ${bars} 《${shortTitle}》 · 原生表单暴走中`;
    }
    return `♪ ${bars} 《${shortTitle}》 · 视乐`;
  }

  function buildFaviconSvg(frame, rawMode) {
    const nf = normalizeFrame(frame, rawMode);
    const active = nf.isPlaying;
    const pulse = active ? nf.beatPulse : 0;
    const e = active ? nf.energy : 0.22;

    // 3 根迷你 <meter> 频段柱高度（6..34 px）
    const hBass = Math.round(8 + (active ? nf.bassEnergy : 0.25) * 28);
    const hMid = Math.round(8 + (active ? nf.midEnergy : 0.42) * 28);
    const hHigh = Math.round(8 + (active ? nf.highEnergy : 0.28) * 28);

    // 随能量变色的原生 <meter> 生理三色
    const colorOf = (val) => (val >= 0.72 ? '#ef4444' : val >= 0.45 ? '#f59e0b' : '#22c55e');

    if (nf.rawMode) {
      // 纯素颜彩蛋图标：经典默认系统表单灰底黑边 + 蓝点
      const dotR = (4.2 + pulse * 2.2).toFixed(2);
      return [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
        '<rect x="3" y="3" width="58" height="58" rx="6" fill="#efefef" stroke="#767676" stroke-width="4"/>',
        `<rect x="13" y="${49 - hBass}" width="10" height="${hBass}" fill="#0075ff"/>`,
        `<rect x="27" y="${49 - hMid}" width="10" height="${hMid}" fill="#0075ff"/>`,
        `<rect x="41" y="${49 - hHigh}" width="10" height="${hHigh}" fill="#0075ff"/>`,
        `<circle cx="51" cy="14" r="${dotR}" fill="#0075ff" stroke="#111111" stroke-width="1.5"/>`,
        '</svg>',
      ].join('');
    }

    const ringColor = e >= 0.72 ? '#ef4444' : e >= 0.48 ? '#f59e0b' : '#38bdf8';
    const ringStroke = (2.4 + pulse * 2.6).toFixed(2);
    const ringOpacity = (active ? 0.42 + pulse * 0.55 : 0.28).toFixed(2);
    const dotR = (3.6 + pulse * 2.4).toFixed(2);

    const c1 = colorOf(active ? nf.bassEnergy : 0.3);
    const c2 = colorOf(active ? nf.midEnergy : 0.55);
    const c3 = colorOf(active ? nf.highEnergy : 0.32);

    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
      '<rect x="2" y="2" width="60" height="60" rx="15" fill="#0b1020"/>',
      `<rect x="5" y="5" width="54" height="54" rx="12" fill="none" stroke="${ringColor}" stroke-width="${ringStroke}" stroke-opacity="${ringOpacity}"/>`,
      '<rect x="13" y="16" width="10" height="34" rx="4" fill="#1e293b"/>',
      '<rect x="27" y="16" width="10" height="34" rx="4" fill="#1e293b"/>',
      '<rect x="41" y="16" width="10" height="34" rx="4" fill="#1e293b"/>',
      `<rect x="13" y="${50 - hBass}" width="10" height="${hBass}" rx="4" fill="${c1}"/>`,
      `<rect x="27" y="${50 - hMid}" width="10" height="${hMid}" rx="4" fill="${c2}"/>`,
      `<rect x="41" y="${50 - hHigh}" width="10" height="${hHigh}" rx="4" fill="${c3}"/>`,
      `<circle cx="51" cy="13" r="${dotR}" fill="${ringColor}"/>`,
      '</svg>',
    ].join('');
  }

  function svgToDataUri(svgString) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svgString || ''));
  }

  // =========================================================================
  // 五、全局破壁文件拖放控制器（纯原生 <fieldset> 虚线感应接收幕，零 Canvas）
  // =========================================================================

  const DROP_STYLE_ID = 'symphony-global-drop-style';
  const DROP_OVERLAY_ID = 'symphony-global-drop-overlay';

  function injectDropStyles(doc) {
    if (!doc || !doc.head || doc.getElementById(DROP_STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = DROP_STYLE_ID;
    style.textContent = [
      `#${DROP_OVERLAY_ID} {`,
      '  position: fixed; inset: 0; z-index: 99999;',
      '  display: flex; align-items: center; justify-content: center;',
      '  padding: clamp(20px, 4vw, 48px);',
      '  background: rgba(7, 10, 20, 0.82);',
      '  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);',
      '  opacity: 0; pointer-events: none;',
      '  transition: opacity 180ms ease;',
      '  box-sizing: border-box;',
      '}',
      `#${DROP_OVERLAY_ID}.is-visible { opacity: 1; pointer-events: auto; }`,
      `#${DROP_OVERLAY_ID} .sym-drop-fieldset {`,
      '  width: min(760px, 92vw);',
      '  margin: 0; padding: clamp(28px, 5vw, 52px) clamp(22px, 4vw, 44px);',
      '  border: 3px dashed rgba(56, 189, 248, 0.88);',
      '  border-radius: 18px;',
      '  background: linear-gradient(160deg, rgba(15, 23, 42, 0.94), rgba(10, 14, 28, 0.96));',
      '  color: #f8fafc; text-align: center;',
      '  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(148, 163, 184, 0.16);',
      '  transform: scale(0.96);',
      '  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease;',
      '}',
      `#${DROP_OVERLAY_ID}.is-visible .sym-drop-fieldset { transform: scale(1); }`,
      `#${DROP_OVERLAY_ID}.is-reject .sym-drop-fieldset { border-color: #fb7185; }`,
      `#${DROP_OVERLAY_ID}.is-accept .sym-drop-fieldset { border-color: #34d399; }`,
      `#${DROP_OVERLAY_ID} .sym-drop-legend {`,
      '  padding: 4px 16px; border-radius: 999px;',
      '  background: rgba(56, 189, 248, 0.16);',
      '  border: 1px dashed rgba(56, 189, 248, 0.65);',
      '  color: #7dd3fc; font-size: 13px; letter-spacing: 0.12em;',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
      '}',
      `#${DROP_OVERLAY_ID}.is-reject .sym-drop-legend { color: #fda4af; border-color: #fb7185; background: rgba(244, 63, 94, 0.16); }`,
      `#${DROP_OVERLAY_ID}.is-accept .sym-drop-legend { color: #6ee7b7; border-color: #34d399; background: rgba(16, 185, 129, 0.16); }`,
      `#${DROP_OVERLAY_ID} .sym-drop-headline {`,
      '  margin: 12px 0 14px; font-size: clamp(20px, 2.8vw, 30px);',
      '  font-weight: 700; line-height: 1.45; letter-spacing: 0.02em; color: #f8fafc;',
      '}',
      `#${DROP_OVERLAY_ID} .sym-drop-sub {`,
      '  margin: 0 auto 18px; max-width: 560px;',
      '  font-size: 14px; line-height: 1.65; color: #cbd5e1;',
      '}',
      `#${DROP_OVERLAY_ID} .sym-drop-formats {`,
      '  display: inline-flex; flex-wrap: wrap; justify-content: center; gap: 8px;',
      '  margin: 4px 0 0; padding: 0; list-style: none;',
      '}',
      `#${DROP_OVERLAY_ID} .sym-drop-formats li {`,
      '  padding: 4px 10px; border-radius: 6px;',
      '  border: 1px solid rgba(148, 163, 184, 0.28);',
      '  background: rgba(30, 41, 59, 0.72);',
      '  color: #93c5fd; font-size: 12px;',
      '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
      '}',
      `#${DROP_OVERLAY_ID} .sym-drop-meter-row {`,
      '  margin-top: 20px; display: flex; justify-content: center; gap: 10px; align-items: center;',
      '  color: #94a3b8; font-size: 12px;',
      '}',
      `#${DROP_OVERLAY_ID} progress.sym-drop-progress { width: 160px; height: 10px; accent-color: #38bdf8; }`,
    ].join('\n');
    doc.head.appendChild(style);
  }

  function isSupportedMediaFile(file) {
    if (!file) return { ok: false, isMidi: false, ext: '' };
    const name = String(file.name || '');
    const type = String(file.type || '').toLowerCase();
    const extMatch = name.match(/\.([a-z0-9]+)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const isMidi = MIDI_EXT_RE.test(name) || type.includes('midi');
    if (isMidi || SUPPORTED_EXT_RE.test(name)) {
      return { ok: true, isMidi: true, ext: ext || 'mid' };
    }
    return { ok: false, isMidi: false, ext };
  }

  function bindGlobalFileDrop(options, directorRef) {
    const opts = options || {};
    const targetDoc = opts.document || (typeof document !== 'undefined' ? document : null);
    const targetWin = opts.window || (typeof window !== 'undefined' ? window : null);

    if (!targetDoc || !targetWin) {
      return {
        unbind() {},
        show() {},
        hide() {},
        isVisible() { return false; },
      };
    }

    injectDropStyles(targetDoc);

    let overlay = targetDoc.getElementById(DROP_OVERLAY_ID);
    let createdOverlay = false;
    if (!overlay) {
      overlay = targetDoc.createElement('div');
      overlay.id = DROP_OVERLAY_ID;
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'false');
      overlay.setAttribute('aria-label', '全局音乐文件拖放接收舱');
      overlay.innerHTML = [
        '<fieldset class="sym-drop-fieldset">',
        '  <legend class="sym-drop-legend">原生表单拆轨接收舱 · FIELDSET DROP ZONE</legend>',
        '  <p class="sym-drop-headline">松手！把这首歌交给 340+ 原生 HTML 表单现场拆轨合奏</p>',
        '  <p class="sym-drop-sub">仅支持标准 MIDI 多轨乐谱（.mid / .midi），松手即刻自动识别编制并拆轨合奏。</p>',
        '  <ul class="sym-drop-formats">',
        '    <li>.MID</li><li>.MIDI</li><li>标准多轨乐谱</li>',
        '  </ul>',
        '  <div class="sym-drop-meter-row">',
        '    <span>拆轨舱就绪</span>',
        '    <progress class="sym-drop-progress" max="100" value="100"></progress>',
        '  </div>',
        '</fieldset>',
      ].join('');
      (targetDoc.body || targetDoc.documentElement).appendChild(overlay);
      createdOverlay = true;
    }

    const legendEl = overlay.querySelector('.sym-drop-legend');
    const headlineEl = overlay.querySelector('.sym-drop-headline');
    const subEl = overlay.querySelector('.sym-drop-sub');

    const DEFAULT_LEGEND = '原生表单拆轨接收舱 · FIELDSET DROP ZONE';
    const DEFAULT_HEADLINE =
      opts.headline || '松手！把这首歌交给 340+ 原生 HTML 表单现场拆轨合奏';
    const DEFAULT_SUB =
      opts.subtext || '仅支持标准 .mid / .midi 多轨乐谱，松开鼠标瞬间自动识别编制与实时合奏。';

    let dragDepth = 0;
    let visible = false;
    let feedbackTimer = null;

    function clearFeedbackTimer() {
      if (feedbackTimer) {
        targetWin.clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
    }

    function resetTexts() {
      overlay.classList.remove('is-reject', 'is-accept');
      if (legendEl) legendEl.textContent = DEFAULT_LEGEND;
      if (headlineEl) headlineEl.textContent = DEFAULT_HEADLINE;
      if (subEl) subEl.textContent = DEFAULT_SUB;
    }

    function show() {
      clearFeedbackTimer();
      resetTexts();
      visible = true;
      overlay.classList.add('is-visible');
    }

    function hide() {
      clearFeedbackTimer();
      dragDepth = 0;
      visible = false;
      overlay.classList.remove('is-visible', 'is-reject', 'is-accept');
    }

    function hasFilePayload(evt) {
      const dt = evt && evt.dataTransfer;
      if (!dt) return false;
      if (dt.types && typeof dt.types.includes === 'function') {
        return dt.types.includes('Files');
      }
      if (dt.types && dt.types.length > 0) {
        for (let i = 0; i < dt.types.length; i += 1) {
          if (dt.types[i] === 'Files') return true;
        }
      }
      return Boolean(dt.files && dt.files.length > 0);
    }

    function onDragEnter(evt) {
      if (!hasFilePayload(evt)) return;
      evt.preventDefault();
      dragDepth += 1;
      if (!visible) show();
    }

    function onDragOver(evt) {
      if (!hasFilePayload(evt)) return;
      evt.preventDefault();
      if (evt.dataTransfer) {
        evt.dataTransfer.dropEffect = 'copy';
      }
      if (!visible) show();
    }

    function onDragLeave(evt) {
      if (!visible) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 || evt.relatedTarget === null) {
        hide();
      }
    }

    function onDrop(evt) {
      if (!hasFilePayload(evt)) return;
      evt.preventDefault();
      evt.stopPropagation();
      dragDepth = 0;

      const files = evt.dataTransfer && evt.dataTransfer.files;
      const file = files && files[0];
      if (!file) {
        hide();
        return;
      }

      const check = isSupportedMediaFile(file);
      if (!check.ok) {
        const reason = `仅支持 .mid / .midi 乐谱文件，已为你打开「找 MIDI」入口免费搜谱或将音频转为 MIDI。`;
        overlay.classList.add('is-visible', 'is-reject');
        overlay.classList.remove('is-accept');
        if (legendEl) legendEl.textContent = '仅支持标准 MIDI 乐谱 (.mid / .midi)';
        if (headlineEl) headlineEl.textContent = `「${file.name || '这个文件'}」不是 MIDI 乐谱`;
        if (subEl) subEl.textContent = '请拖入 .mid / .midi 文件，或在「找 MIDI」免费网站搜索/转换后再拖进来。';

        if (directorRef && typeof directorRef.notify === 'function') {
          directorRef.notify({ type: 'drop_reject', fileName: file.name || '未知文件', reason });
        }
        if (typeof opts.onReject === 'function') {
          opts.onReject(file, reason);
        }
        clearFeedbackTimer();
        feedbackTimer = targetWin.setTimeout(hide, 1900);
        return;
      }

      // 合法文件：极短绿色确认闪光后平滑收起，立即交由播放器接管
      overlay.classList.add('is-visible', 'is-accept');
      overlay.classList.remove('is-reject');
      if (legendEl) legendEl.textContent = check.isMidi ? 'MIDI 乐谱已捕获 · 准备精准编排' : '音频信号已捕获 · 启动频谱拆轨';
      if (headlineEl) headlineEl.textContent = `已接管「${file.name}」——交响厅立即开演！`;
      if (subEl) subEl.textContent = '340+ 原生 HTML 控件正在同步映射低音、和弦、主旋律与打击乐。';

      if (directorRef && typeof directorRef.notify === 'function') {
        directorRef.notify({
          type: 'upload',
          fileName: file.name,
          isMidi: check.isMidi,
          ext: check.ext,
        });
      }
      if (typeof opts.onFile === 'function') {
        opts.onFile(file, { isMidi: check.isMidi, ext: check.ext, name: file.name });
      }
      clearFeedbackTimer();
      feedbackTimer = targetWin.setTimeout(hide, 480);
    }

    function onKeyDown(evt) {
      if (evt.key === 'Escape' && visible) {
        hide();
      }
    }

    function onWindowBlur() {
      if (visible) hide();
    }

    targetWin.addEventListener('dragenter', onDragEnter, false);
    targetWin.addEventListener('dragover', onDragOver, false);
    targetWin.addEventListener('dragleave', onDragLeave, false);
    targetWin.addEventListener('drop', onDrop, false);
    targetWin.addEventListener('keydown', onKeyDown, false);
    targetWin.addEventListener('blur', onWindowBlur, false);

    return {
      show,
      hide,
      isVisible() {
        return visible;
      },
      unbind() {
        hide();
        targetWin.removeEventListener('dragenter', onDragEnter, false);
        targetWin.removeEventListener('dragover', onDragOver, false);
        targetWin.removeEventListener('dragleave', onDragLeave, false);
        targetWin.removeEventListener('drop', onDrop, false);
        targetWin.removeEventListener('keydown', onKeyDown, false);
        targetWin.removeEventListener('blur', onWindowBlur, false);
        if (createdOverlay && overlay && overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
      },
    };
  }

  // =========================================================================
  // 六、破壁演出导演类（SymphonyDirector）
  // =========================================================================

  function createNarrativeResult(payload) {
    const result = {
      text: String(payload.text || ''),
      tag: String(payload.tag || 'LIVE'),
      tone: String(payload.tone || 'neutral'),
      priority: Number(payload.priority || 1),
      changed: Boolean(payload.changed),
      expiresAt: Number(payload.expiresAt || 0),
      timestamp: Number(payload.timestamp || 0),
      toString() {
        return this.text;
      },
      valueOf() {
        return this.text;
      },
    };
    result[Symbol.toPrimitive] = function toPrimitive() {
      return this.text;
    };
    return result;
  }

  class SymphonyDirector {
    constructor(options) {
      const opts = options || {};
      this.defaultTitle = opts.defaultTitle || '视乐 · 原生表单交响与黑胶压盘工坊';
      this.eventHoldMs = Number.isFinite(opts.eventHoldMs) ? opts.eventHoldMs : 2800;
      this.sectionCooldownMs = Number.isFinite(opts.sectionCooldownMs) ? opts.sectionCooldownMs : 2600;
      this.ambientCooldownMs = Number.isFinite(opts.ambientCooldownMs) ? opts.ambientCooldownMs : 6800;
      this.peakCooldownMs = Number.isFinite(opts.peakCooldownMs) ? opts.peakCooldownMs : 5200;

      this._dropBinding = null;
      this._faviconEl = null;
      this._lastTitleUpdate = 0;
      this._lastFaviconUpdate = 0;
      this._lastChromeState = '';
      this.reset();
    }

    reset() {
      // 播报状态机
      this._currentNarrative = createNarrativeResult({
        text: '乐团待命中——按下播放，或把任意音频/MIDI 拖进画面由 340+ 原生表单接管。',
        tag: '待机',
        tone: 'idle',
        priority: 1,
        changed: false,
        expiresAt: 0,
        timestamp: 0,
      });
      this._pendingEvent = null;
      this._lastSectionKey = '';
      this._lastPeakAnnounce = -99999;
      this._lastAmbientAnnounce = -99999;
      this._lastEventByType = Object.create(null);
      this._ambientCursor = 0;

      // 上一帧状态追踪（用于自动感知模式切换）
      this._prevRawMode = null;
      this._prevIs3D = null;
      this._prevPureForm = null;
      this._prevScoreId = null;
      this._prevPlaying = null;

      // 节拍高潮状态机历史窗口
      this._energyHistory = [];
      this._dropLatchUntil = 0;
      this._prevMood = '';
      this._risingStreak = 0;
      this._lastEnergy = 0;
      this._beatCount = 0;
      this._wasBeatHigh = false;
    }

    /**
     * 主动注入一次用户交互事件（也支持直接在 getLiveNarrative 第二个参数传入）
     */
    notify(userEvent, nowOverride) {
      if (!userEvent) return this._currentNarrative;
      const evt = typeof userEvent === 'string' ? { type: userEvent } : userEvent;
      this._pendingEvent = evt;
      return this.getLiveNarrative({ now: nowOverride }, evt);
    }

    /**
     * 1. 实时演出字幕与彩蛋播报
     * 返回值既可直接当对象读 .text / .tag / .tone / .changed，
     * 也重写了 toString() / Symbol.toPrimitive，直接赋给 textContent 零报错！
     */
    getLiveNarrative(frame, userEvent) {
      const nf = normalizeFrame(frame);
      const now = nf.now;

      // 合并显式传入或 notify 缓存的事件
      let evt = userEvent || this._pendingEvent || null;
      this._pendingEvent = null;
      if (typeof evt === 'string') evt = { type: evt };

      // 自动探测帧内状态切换（即使 1 号未手传 userEvent 也能自动触发彩蛋播报）
      if (!evt) {
        evt = this._detectStateTransitionEvent(nf);
      } else {
        // 同步状态快照，避免下一帧重复自动触发
        this._syncStateSnapshot(nf);
      }

      // A. 高优先级 P3：用户显式事件（覆盖 2.8 秒，带同类型轻量去抖防刷屏）
      if (evt && evt.type) {
        const built = this._buildUserEventNarrative(evt, nf);
        if (built) {
          const lastSame = this._lastEventByType[evt.type] || -99999;
          const debounceMs = evt.type === 'dj_scrub' || evt.type === 'chord_tap' ? 1400 : 350;
          if (evt.force || now - lastSame >= debounceMs) {
            this._lastEventByType[evt.type] = now;
            this._currentNarrative = createNarrativeResult({
              text: built.text,
              tag: built.tag,
              tone: built.tone,
              priority: 3,
              changed: true,
              expiresAt: now + this.eventHoldMs,
              timestamp: now,
            });
            return this._currentNarrative;
          }
        }
      }

      // 若重要事件仍在 2.8 秒黄金保护窗口内，不让低优消息抢占
      if (this._currentNarrative.priority >= 3 && now < this._currentNarrative.expiresAt) {
        return createNarrativeResult({ ...this._currentNarrative, changed: false });
      }

      // 暂停状态优雅提示
      if (!nf.isPlaying) {
        const idleText = nf.rawMode
          ? '纯素颜休眠中：点击播放，见证零 CSS 的浏览器默认控件现场演歌。'
          : '乐团待命中——按下播放，或直接把桌面音乐拖进屏幕任意位置。';
        if (this._currentNarrative.text !== idleText) {
          this._currentNarrative = createNarrativeResult({
            text: idleText,
            tag: '待机',
            tone: 'idle',
            priority: 1,
            changed: true,
            expiresAt: now + 1500,
            timestamp: now,
          });
          return this._currentNarrative;
        }
        return createNarrativeResult({ ...this._currentNarrative, changed: false });
      }

      // B. 中高优先级 P2：副歌峰值 / Drop 爆发播报
      const momentum = this.analyzeMomentum(nf);
      if (
        (momentum.isDrop || nf.energy > 0.72) &&
        now - this._lastPeakAnnounce >= this.peakCooldownMs
      ) {
        this._lastPeakAnnounce = now;
        const peakLines = nf.rawMode
          ? [
              '纯素颜高潮暴走！未加修饰的原生 <meter> 正在以默认系统红区全速狂飙！',
              '副歌炸裂 · 零样式 HTML 表单火力全开，浏览器自带控件撑起整场演出！',
            ]
          : [
              '副歌爆发 · 原生 <meter> 生理色引擎冲入红区！',
              '能量破表！340+ 原生 HTML 表单控件同步进入满载共振！',
              '超新星峰值：<range> 磁流与 <meter> 红区山脉全线沸腾！',
            ];
        this._currentNarrative = createNarrativeResult({
          text: pickOne(peakLines, this._ambientCursor++),
          tag: momentum.isDrop ? 'DROP' : '峰值',
          tone: 'peak',
          priority: 2,
          changed: true,
          expiresAt: now + 2400,
          timestamp: now,
        });
        return this._currentNarrative;
      }

      // C. 中高优先级 P2：乐曲段落切换（精准解说当前编排巧思）
      const sectionKey = `${nf.scoreId}::${nf.sectionLabel}`;
      if (
        nf.sectionLabel &&
        sectionKey !== this._lastSectionKey &&
        now >= this._currentNarrative.expiresAt - 400
      ) {
        this._lastSectionKey = sectionKey;
        const secText = nf.sectionCue
          ? `${nf.sectionLabel} — ${nf.sectionCue}`
          : `当前乐段：${nf.sectionLabel}`;
        this._currentNarrative = createNarrativeResult({
          text: secText,
          tag: nf.sectionMood === 'buildup' ? '蓄力' : nf.sectionMood === 'drop' ? '高潮' : '乐章',
          tone: nf.sectionMood === 'buildup' ? 'warn' : nf.sectionMood === 'drop' ? 'peak' : 'section',
          priority: 2,
          changed: true,
          expiresAt: now + this.sectionCooldownMs,
          timestamp: now,
        });
        return this._currentNarrative;
      }

      // D. 环境彩蛋巡航 P1（长冷却，保持舞台鲜活而不聒噪）
      if (now - this._lastAmbientAnnounce >= this.ambientCooldownMs && now >= this._currentNarrative.expiresAt) {
        this._lastAmbientAnnounce = now;
        const ambient = this._pickAmbientLine(nf, momentum);
        if (ambient) {
          this._currentNarrative = createNarrativeResult({
            text: ambient.text,
            tag: ambient.tag,
            tone: ambient.tone,
            priority: 1,
            changed: true,
            expiresAt: now + 3600,
            timestamp: now,
          });
          return this._currentNarrative;
        }
      }

      return createNarrativeResult({ ...this._currentNarrative, changed: false });
    }

    _syncStateSnapshot(nf) {
      this._prevRawMode = nf.rawMode;
      this._prevIs3D = nf.is3D;
      this._prevPureForm = nf.mixRatio > 0.85;
      this._prevScoreId = nf.scoreId;
      this._prevPlaying = nf.isPlaying;
    }

    _detectStateTransitionEvent(nf) {
      let detected = null;
      const pureForm = nf.mixRatio > 0.85;

      if (this._prevRawMode !== null && nf.rawMode !== this._prevRawMode) {
        detected = { type: nf.rawMode ? 'raw_on' : 'raw_off' };
      } else if (this._prevIs3D !== null && nf.is3D !== this._prevIs3D) {
        detected = { type: nf.is3D ? '3d_on' : '3d_off' };
      } else if (this._prevPureForm !== null && pureForm !== this._prevPureForm) {
        detected = { type: pureForm ? 'mix_pure_form' : 'mix_hybrid' };
      } else if (this._prevScoreId !== null && nf.scoreId && nf.scoreId !== this._prevScoreId) {
        detected = { type: 'score_change', title: nf.title };
      }

      this._syncStateSnapshot(nf);
      return detected;
    }

    _buildUserEventNarrative(evt, nf) {
      const stemName = evt.label || STEM_LABELS[evt.stem] || evt.stem || '未知声部';
      const fileName = evt.fileName || nf.title || '自定义乐曲';

      switch (evt.type) {
        case 'raw_on':
          return {
            text: '纯素颜暴走中：零样式修饰的浏览器默认表单正在满帧合奏！',
            tag: '纯素颜',
            tone: 'special',
          };
        case 'raw_off':
          return {
            text: '舞台灯光回归：暗夜声学剧场重新包裹 340+ 原生控件。',
            tag: '视觉回归',
            tone: 'info',
          };
        case 'mix_pure_form':
          return {
            text: '原曲已退场——此刻响起的每个音符，都由屏幕上的原生 HTML 控件现场重演！',
            tag: '纯表单发声',
            tone: 'special',
          };
        case 'mix_original':
          return {
            text: '切换至原声主导：原生表单阵列正以 60fps 贴身捕捉每个频段起伏。',
            tag: '原声监听',
            tone: 'info',
          };
        case 'mix_hybrid':
          return {
            text: '双轨融合已就绪：原曲血肉与原生表单合成器正在同频共振。',
            tag: '混合交响',
            tone: 'info',
          };
        case 'stem_mute':
          return {
            text: `<details> 闸门已闭合：[${stemName}] 已被物理静音。`,
            tag: '轨道静音',
            tone: 'warn',
          };
        case 'stem_unmute':
          return {
            text: `<details> 闸门已拉开：[${stemName}] 重新归队合奏！`,
            tag: '轨道归队',
            tone: 'info',
          };
        case '3d_on':
          return {
            text: '空间升维 · 原生表单阵列已折展为 3D 浮雕频谱沙盘！',
            tag: '3D 浮雕',
            tone: 'special',
          };
        case '3d_off':
          return {
            text: '视角归平：回到精密平面原生表单控制台。',
            tag: '2D 控制台',
            tone: 'info',
          };
        case 'upload':
          return {
            text: evt.isMidi
              ? `MIDI 乐谱「${fileName}」已解析——四声部精准分配给原生表单乐手！`
              : `新曲「${fileName}」已接入——340+ 原生 HTML 控件正在现场拆轨接管！`,
            tag: '新曲接管',
            tone: 'special',
          };
        case 'drop_reject':
          return {
            text: evt.reason || `暂不支持「${fileName}」，请拖入常见音频或 MIDI 文件。`,
            tag: '格式提醒',
            tone: 'warn',
          };
        case 'dj_scrub':
          return {
            text: 'DJ 磁头已介入：你正在用原生 <input type="range"> 手动搓盘扫频！',
            tag: 'DJ 扫频',
            tone: 'special',
          };
        case 'chord_tap':
          return {
            text: evt.label
              ? `即兴加花！你手工点亮了「${evt.label}」<checkbox> 和弦音符。`
              : '即兴加花！原生 <checkbox> 复选框已被你当成打击垫现场拨响！',
            tag: '即兴加花',
            tone: 'special',
          };
        case 'score_change':
          return {
            text: `乐谱已切换至《${evt.title || nf.title}》——表单乐团各声部就位。`,
            tag: '切曲',
            tone: 'info',
          };
        case 'play':
          return {
            text: nf.rawMode
              ? '纯素颜开演！请欣赏浏览器出厂默认表单的魔性合奏。'
              : `《${nf.title}》开演——全员原生 HTML 控件进入实时共振！`,
            tag: '开演',
            tone: 'info',
          };
        case 'pause':
          return {
            text: '演出已定格：所有 <range> / <meter> / <radio> 控件保持当前乐谱姿态。',
            tag: '定格',
            tone: 'idle',
          };
        default:
          return evt.text
            ? { text: String(evt.text), tag: evt.tag || 'LIVE', tone: evt.tone || 'info' }
            : null;
      }
    }

    _pickAmbientLine(nf, momentum) {
      if (nf.rawMode) {
        return {
          text: pickOne(
            [
              '纯素颜暴走中：零样式修饰的浏览器默认表单正在满帧合奏！',
              '此刻页面零装饰滤镜——连 <meter> 的绿黄红都是 HTML 标准自带的生理变色！',
              '谁说默认表单丑？给它 128 BPM，它就是最硬核的赛博乐团！',
            ],
            this._ambientCursor++
          ),
          tag: '素颜彩蛋',
          tone: 'special',
        };
      }
      if (nf.mixRatio > 0.85) {
        return {
          text: '原曲已退场——此刻响起的每个音符，都由屏幕上的原生 HTML 控件现场重演！',
          tag: '纯表单发声',
          tone: 'special',
        };
      }
      if (nf.is3D) {
        return {
          text: '3D 浮雕沙盘运转中：每一道起伏山脊，都是实打实的原生表单 DOM 节点。',
          tag: '3D 沙盘',
          tone: 'info',
        };
      }
      if (momentum.isBuildUp) {
        return {
          text: '滚军鼓张力拉满——盯紧 <meter> 山谷，下一拍即将引爆红区 Drop！',
          tag: '蓄力临界',
          tone: 'warn',
        };
      }
      return {
        text: pickOne(
          [
            '小提示：合上任意声部的 <details> 折页，即可用纯 HTML 语义实现物理静音。',
            '试试随手勾点 <checkbox> 矩阵，或拖拽滑块当 DJ 扫频即兴合奏！',
            '把桌面上的 .mid / .midi 乐谱拖进窗口，或点「找 MIDI」免费搜歌现场合奏！',
            '试试切换「纯素颜」开关，一键剥光 CSS，见证 100% 裸奔控件的震撼合奏！',
          ],
          this._ambientCursor++
        ),
        tag: '玩法彩蛋',
        tone: 'tip',
      };
    }

    /**
     * 2. 全局破壁文件拖放绑定
     */
    bindGlobalFileDrop(options) {
      if (this._dropBinding) {
        this._dropBinding.unbind();
      }
      this._dropBinding = bindGlobalFileDrop(options, this);
      return this._dropBinding;
    }

    /**
     * 3. 动态标签页标题与纯 SVG Favicon
     */
    formatTabTitle(frame, rawMode) {
      return formatTabTitle(frame, rawMode, this.defaultTitle);
    }

    buildFaviconSvg(frame, rawMode) {
      return buildFaviconSvg(frame, rawMode);
    }

    /**
     * 节流同步浏览器标签页标题与动态 SVG Favicon（给 1 号主循环直接调用）
     */
    updateBrowserChrome(frame, rawMode) {
      if (typeof document === 'undefined') return;
      const nf = normalizeFrame(frame, rawMode);
      const now = nf.now;
      const stateKey = `${nf.isPlaying}|${nf.rawMode}|${nf.title}`;
      const force = stateKey !== this._lastChromeState;
      this._lastChromeState = stateKey;

      if (force || now - this._lastTitleUpdate >= 140) {
        this._lastTitleUpdate = now;
        const nextTitle = this.formatTabTitle(nf, nf.rawMode);
        if (document.title !== nextTitle) {
          document.title = nextTitle;
        }
      }

      if (force || now - this._lastFaviconUpdate >= 180) {
        this._lastFaviconUpdate = now;
        if (!this._faviconEl || !this._faviconEl.isConnected) {
          this._faviconEl =
            document.querySelector('link[rel="icon"][data-symphony-favicon]') ||
            document.querySelector('link[rel~="icon"]');
          if (!this._faviconEl && document.head) {
            this._faviconEl = document.createElement('link');
            this._faviconEl.rel = 'icon';
            this._faviconEl.type = 'image/svg+xml';
            this._faviconEl.setAttribute('data-symphony-favicon', '1');
            document.head.appendChild(this._faviconEl);
          }
        }
        if (this._faviconEl) {
          this._faviconEl.type = 'image/svg+xml';
          this._faviconEl.href = svgToDataUri(this.buildFaviconSvg(nf, nf.rawMode));
        }
      }
    }

    /**
     * 4. 节拍高潮状态机
     * 输出 { isPeak, isDrop, isBuildUp, intensity, moodColor, accentColor, pulseScale, cueText, phase, beatIndex }
     */
    analyzeMomentum(frame) {
      const nf = normalizeFrame(frame);
      const now = nf.now;

      if (!nf.isPlaying) {
        this._energyHistory.length = 0;
        this._risingStreak = 0;
        this._dropLatchUntil = 0;
        return {
          isPeak: false,
          isDrop: false,
          isBuildUp: false,
          intensity: 0,
          moodColor: '#64748b',
          accentColor: '#38bdf8',
          pulseScale: 1,
          cueText: '待机 · 表单乐团休眠',
          phase: 'idle',
          beatIndex: this._beatCount,
        };
      }

      // 节拍沿计数
      if (nf.beatPulse >= 0.62 && !this._wasBeatHigh) {
        this._beatCount += 1;
        this._wasBeatHigh = true;
      } else if (nf.beatPulse < 0.35) {
        this._wasBeatHigh = false;
      }

      // 滑动平均能量基线（约 20 帧）
      let avgEnergy = nf.energy;
      if (this._energyHistory.length > 0) {
        let sum = 0;
        for (let i = 0; i < this._energyHistory.length; i += 1) {
          sum += this._energyHistory[i];
        }
        avgEnergy = sum / this._energyHistory.length;
      }
      this._energyHistory.push(nf.energy);
      if (this._energyHistory.length > 20) {
        this._energyHistory.shift();
      }

      const delta = nf.energy - avgEnergy;
      if (nf.energy > this._lastEnergy + 0.008) {
        this._risingStreak = Math.min(20, this._risingStreak + 1);
      } else if (nf.energy < this._lastEnergy - 0.03) {
        this._risingStreak = Math.max(0, this._risingStreak - 2);
      }
      this._lastEnergy = nf.energy;

      // 判断刚切入 drop 乐段或发生剧烈能量跃升
      const enteredDropSection =
        (nf.sectionMood === 'drop' || nf.sectionMood === 'climax') &&
        this._prevMood !== nf.sectionMood;
      this._prevMood = nf.sectionMood;

      const transientDrop = delta > 0.22 && nf.energy > 0.66 && nf.beatPulse > 0.45;
      if (enteredDropSection || transientDrop) {
        this._dropLatchUntil = now + 1800;
      }

      const isDrop =
        now < this._dropLatchUntil ||
        (nf.sectionMood === 'drop' && nf.energy >= 0.62);
      const isBuildUp =
        !isDrop &&
        (nf.sectionMood === 'buildup' ||
          (this._risingStreak >= 5 && nf.energy >= 0.44 && nf.energy < 0.72));
      const isPeak =
        isDrop ||
        nf.energy >= 0.72 ||
        ((nf.sectionMood === 'climax' || nf.sectionMood === 'finale') && nf.energy >= 0.6);

      const intensity = round4(clamp(nf.energy * 0.78 + nf.beatPulse * 0.22, 0, 1));

      // 克制高级的微光呼吸缩放（最高 1.045，绝不刺眼晃动）
      const pulseAmp = isDrop ? 0.045 : isPeak ? 0.034 : isBuildUp ? 0.024 : 0.016;
      const pulseScale = round4(1 + nf.beatPulse * pulseAmp * (0.45 + intensity * 0.55));

      let moodColor = '#34d399'; // 默认低电平翠绿
      let accentColor = '#38bdf8';
      let cueText = '巡航 · 原生表单稳态合奏';
      let phase = 'groove';

      if (isDrop) {
        moodColor = '#ef4444';
        accentColor = '#fb7185';
        cueText = 'DROP 爆发 ★ 原生红区满载';
        phase = 'drop';
      } else if (isPeak) {
        moodColor = '#fb7185';
        accentColor = '#f59e0b';
        cueText = '副歌峰值 ● 频谱高能共振';
        phase = 'peak';
      } else if (isBuildUp) {
        moodColor = '#f59e0b';
        accentColor = '#fbbf24';
        cueText = '临界蓄力 ▲ 滚鼓张力爬升';
        phase = 'buildup';
      } else if (nf.sectionMood === 'intro' || nf.energy < 0.34) {
        moodColor = '#34d399';
        accentColor = '#2dd4bf';
        cueText = '低频唤醒 · 滑块磁流起步';
        phase = 'intro';
      } else if (nf.sectionMood === 'dream' || nf.scoreId === 'neon_jazz') {
        moodColor = '#a78bfa';
        accentColor = '#38bdf8';
        cueText = '霓虹漫步 · 摇摆九和弦律动';
        phase = 'groove';
      } else if (nf.sectionMood === 'outro') {
        moodColor = '#60a5fa';
        accentColor = '#94a3b8';
        cueText = '余晖收束 · 准备无缝回环';
        phase = 'outro';
      }

      return {
        isPeak,
        isDrop,
        isBuildUp,
        intensity,
        moodColor,
        accentColor,
        pulseScale,
        cueText,
        phase,
        beatIndex: this._beatCount,
      };
    }

    destroy() {
      if (this._dropBinding) {
        this._dropBinding.unbind();
        this._dropBinding = null;
      }
    }
  }

  function createDirector(options) {
    return new SymphonyDirector(options);
  }

  // 默认内置一个轻量实例供顶层快捷调用 analyzeMomentum(frame)
  const sharedMomentumDirector = new SymphonyDirector();

  const SymphonyDirectorPack = {
    VERSION: '2.0.0',
    DRUM_MIDI,
    STEMS,
    STEM_LABELS,
    SCORES,
    FREE_MIDI_SOURCES,
    FREE_MIDI_HOT_QUERIES,
    buildFreeMidiUrl,
    getScoreById,
    getSectionAtTime,
    SymphonyDirector,
    createDirector,
    formatTabTitle,
    buildFaviconSvg,
    svgToDataUri,
    bindGlobalFileDrop,
    analyzeMomentum(frame) {
      return sharedMomentumDirector.analyzeMomentum(frame);
    },
  };

  if (globalScope && typeof globalScope === 'object') {
    globalScope.SymphonyDirectorPack = SymphonyDirectorPack;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SymphonyDirectorPack;
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
