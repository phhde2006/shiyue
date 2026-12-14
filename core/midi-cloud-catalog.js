/**
 * 《视乐（ShiYue）》云端静态分片 MIDI 曲库核心引擎
 *
 * 架构特性：
 * - 零外部依赖 · 纯原生 ES2020 · 桌面端 (index.html) 与手机端 (mobile.html) 双端共用
 * - 静态分片清单 (catalog/manifest.json) + 分类索引块 (chunks/<cat>.json) + 打包二进制 (packs/<cat>_XXX.bin)
 * - 双模式自适应拉取：支持 HTTP Range 206 单曲精准拉取；若 CDN 返回 200 整包，自动整包内存 LRU 缓存 + 切片提取
 * - IndexedDB 本地持久化缓存：听过的歌二次点播 0 流量毫秒级秒播
 * - 支持汉字（简繁）、全拼、拼音首字母、歌手与多词组合智能排序检索，以及跨端直达分享链接 (?track=xxx)
 *
 * 浏览器挂载：window.ShiyueCloudCatalog
 */
(function initShiyueCloudCatalog(globalScope) {
  'use strict';

  const IDB_NAME = 'shiyue_midi_cache_v1';
  const IDB_STORE = 'tracks';
  const MAX_PACK_MEM_CACHE = 24;

  // 简易繁简映射（搜索输入同步归一化，匹配索引中的简体与拼音）
  const TRAD_SRC =
    '愛國夢聽風開關來時會說這為與還點過當裡後發對無學長門間問頭體實萬業書東樂氣電雲處' +
    '傷別戀淚藍紅綠黃雙單獨離棄歡歲煙霧雪晴陰陽葉林濤聲響調韻節弦箏笛簫鐘鈴鏡燈燭輝燦' +
    '爛蒼穹人間緣願記憶懷永遠瞬剎溫柔甜蜜澀寂孤獨憂鬱悲快幸浪幻奇傳說詩畫風鄉街巷橋車' +
    '站碼頭機飛船隻歸旅遠親兄妹友伴侶兒寶貝惡英俠王皇神歲華舊異真虛美麗醜少遠近淺輕重' +
    '強弱冷暖寒暑明暗清濁動靜聚散起落敗得失錯是非假善惡喜怒哀樂離合輪迴命運選擇棄堅持' +
    '勇脆堅自由飛翔奔跑追逐待尋找遇見逢告謝對起沒關係應該能夠願意喜歡討厭怕擔心緊張鬆' +
    '靜熱鬧喧囂沉默話歌跳微哭流擁抱親吻牽頭轉離開來進出開關始結續停改變持創造毀保護救' +
    '傷癒原諒忘記信懷疑期滿足虛豐富簡單複雜困難易別通完殘精彩無聊趣玩聽動感震驚意外幸' +
    '誰什麼哪裡怎麼為什麼幾個隻條張件套組群類種樣式款型號版層級段節章回頁行字詞句話語' +
    '點線面角圓方正斜橫豎彎直曲折盤旋圍繞穿梭跨越飛越超越領先落後勝利失敗冠軍亞軍季軍';
  const SIMP_DST =
    '爱国梦听风开关来时会说这为与还点过当里后发对无学长门间问头体实万业书东乐气电云处' +
    '伤别恋泪蓝红绿黄双单独离弃欢岁烟雾雪晴阴阳叶林涛声响调韵节弦筝笛箫钟铃镜灯烛辉灿' +
    '烂苍穹人间缘愿记忆怀永远瞬刹温柔甜蜜涩寂孤独忧郁悲快幸浪幻奇传说诗画风乡街巷桥车' +
    '站码头机飞船只归旅远亲兄妹友伴侣儿宝贝恶英侠王皇神岁华旧异真虚美丽丑少远近浅轻重' +
    '强弱冷暖寒暑明暗清浊动静聚散起落败得失错是非假善恶喜怒哀乐离合轮回命运选择弃坚持' +
    '勇脆坚自由飞翔奔跑追逐待寻找遇见逢告谢对起没关系应该能够愿意喜欢讨厌怕担心紧张松' +
    '静热闹喧嚣沉默话歌跳微哭流拥抱亲吻牵头转离开来进出开关始结续停改变持创造毁保护救' +
    '伤愈原谅忘记信怀疑期满足虚丰富简单复杂困难易别通完残精彩无聊趣玩听动感震惊意外幸' +
    '谁什么哪里怎么为什么几个只条张件套组群类种样式款型号版层级段节章回页行字词句话语' +
    '点线面角圆方正斜横竖弯直曲折盘旋围绕穿梭跨越飞越超越领先落后胜利失败冠军亚军季军';

  const TRAD_MAP = new Map();
  for (let i = 0; i < Math.min(TRAD_SRC.length, SIMP_DST.length); i++) {
    TRAD_MAP.set(TRAD_SRC[i], SIMP_DST[i]);
  }

  function normalizeText(str) {
    const raw = String(str || '').trim().toLowerCase();
    if (!raw) return '';
    let out = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      out += TRAD_MAP.get(ch) || ch;
    }
    return out;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function isValidMidiHeader(buf) {
    if (!buf || buf.byteLength < 14) return false;
    const u8 = new Uint8Array(buf, 0, 4);
    return u8[0] === 0x4D && u8[1] === 0x54 && u8[2] === 0x68 && u8[3] === 0x64;
  }

  // ---- IndexedDB 轻量缓存 ----
  let idbPromise = null;
  function openIdb() {
    if (idbPromise) return idbPromise;
    if (typeof indexedDB === 'undefined') {
      idbPromise = Promise.resolve(null);
      return idbPromise;
    }
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return idbPromise;
  }

  async function idbGet(key) {
    try {
      const db = await openIdb();
      if (!db) return null;
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function idbSet(key, arrayBuffer) {
    try {
      const db = await openIdb();
      if (!db) return;
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(arrayBuffer, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  // ---- 主目录引擎 ----
  let baseUrl = './catalog';
  let manifestData = null;
  let manifestPromise = null;
  const chunkPromises = new Map();
  const categoryTracks = new Map(); // catId -> Track[]
  const trackById = new Map();      // trackId -> Track
  const packMemCache = new Map();   // packUrl -> ArrayBuffer (LRU)
  const packInFlight = new Map();   // packUrl -> Promise<ArrayBuffer>
  let rangeSupported = null;        // null=未探测, true=支持206, false=CDN返回200整包(跳过Range头更利缓存)

  function resolveUrl(rel) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const cleanRel = String(rel || '').replace(/^\/+/, '');
    return cleanBase + '/' + cleanRel;
  }

  function rememberPack(url, buf) {
    if (packMemCache.has(url)) {
      packMemCache.delete(url);
    }
    packMemCache.set(url, buf);
    while (packMemCache.size > MAX_PACK_MEM_CACHE) {
      const oldestKey = packMemCache.keys().next().value;
      packMemCache.delete(oldestKey);
    }
  }

  async function loadManifest() {
    if (manifestData) return manifestData;
    if (manifestPromise) return manifestPromise;
    manifestPromise = (async () => {
      const resp = await fetch(resolveUrl('manifest.json'), { cache: 'no-cache' });
      if (!resp.ok) {
        throw new Error(`云曲库清单加载失败 (HTTP ${resp.status})`);
      }
      const data = await resp.json();
      if (!data || !Array.isArray(data.categories)) {
        throw new Error('云曲库清单格式无效');
      }
      manifestData = data;
      return data;
    })().catch((err) => {
      manifestPromise = null;
      throw err;
    });
    return manifestPromise;
  }

  async function loadCategory(catId) {
    if (categoryTracks.has(catId)) return categoryTracks.get(catId);
    if (chunkPromises.has(catId)) return chunkPromises.get(catId);

    const p = (async () => {
      const mf = await loadManifest();
      const cat = mf.categories.find((c) => c.id === catId);
      if (!cat) throw new Error(`未找到曲库分类：${catId}`);

      const resp = await fetch(resolveUrl(cat.chunk), { cache: 'default' });
      if (!resp.ok) {
        throw new Error(`分类索引「${cat.name}」加载失败 (HTTP ${resp.status})`);
      }
      const chunk = await resp.json();
      const prefix = String(chunk.packPrefix || `packs/${catId}_`);
      const ext = String(chunk.packExt || '.bin');
      const pad = Number(chunk.packPad) || 3;
      const rows = Array.isArray(chunk.tracks) ? chunk.tracks : [];
      const list = new Array(rows.length);

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const id = String(r[0] || '');
        const title = String(r[1] || '');
        const artist = String(r[2] || '');
        const sub = String(r[3] || '');
        const py = String(r[4] || '');
        const ini = String(r[5] || '');
        const dur = Number(r[6]) || 0;
        const bpm = Number(r[7]) || 120;
        const notes = Number(r[8]) || 0;
        const trks = Number(r[9]) || 1;
        const inst = String(r[10] || '钢琴');
        const q = Number(r[11]) || 50;
        const packIdx = Number(r[12]) || 0;
        const off = Number(r[13]) || 0;
        const len = Number(r[14]) || 0;
        const packUrl = resolveUrl(prefix + String(packIdx).padStart(pad, '0') + ext);

        const item = {
          id,
          title,
          artist,
          sub,
          py,
          ini,
          dur,
          bpm,
          notes,
          trks,
          inst,
          q,
          pack: packIdx,
          off,
          len,
          catId: cat.id,
          catName: cat.name,
          packUrl,
          _nt: normalizeText(title),
          _na: normalizeText(artist),
          _ns: normalizeText(sub),
          _all: (normalizeText(title) + ' ' + normalizeText(artist) + ' ' + py + ' ' + ini + ' ' + normalizeText(sub)).trim(),
        };
        list[i] = item;
        trackById.set(id, item);
      }

      categoryTracks.set(catId, list);
      return list;
    })().catch((err) => {
      chunkPromises.delete(catId);
      throw err;
    });

    chunkPromises.set(catId, p);
    return p;
  }

  async function loadAllCategories() {
    const mf = await loadManifest();
    await Promise.all(mf.categories.map((c) => loadCategory(c.id)));
    return mf;
  }

  function getPool(category) {
    if (category && category !== 'all') {
      return categoryTracks.get(category) || [];
    }
    const all = [];
    for (const list of categoryTracks.values()) {
      for (let i = 0; i < list.length; i++) all.push(list[i]);
    }
    return all;
  }

  function scoreTrackMatch(t, tokens, fullQuery) {
    let score = 0;
    const isAsciiQuery = /^[a-z0-9\s]+$/.test(fullQuery);
    // 完整查询精确/前缀加权
    if (t._nt === fullQuery) score += 1200;
    else if (t._nt.startsWith(fullQuery)) score += 520;
    else if (t._nt.includes(fullQuery)) score += 280;

    if (t._na && t._na === fullQuery) score += 460;
    else if (t._na && t._na.includes(fullQuery)) score += 240;

    if (isAsciiQuery) {
      if (t.py && t.py.startsWith(fullQuery)) score += 220;
      else if (t.py && t.py.includes(fullQuery)) score += 140;

      if (t.ini && t.ini.startsWith(fullQuery)) score += 180;
      else if (t.ini && t.ini.includes(fullQuery)) score += 110;
    }

    // 多词分项加权
    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (!t._all.includes(tk)) return -1; // 必须全部命中
      if (t._nt.includes(tk)) score += 90;
      else if (t._na.includes(tk)) score += 75;
      else if (isAsciiQuery && t.py.includes(tk)) score += 50;
      else if (isAsciiQuery && t.ini.includes(tk)) score += 40;
      else score += 20;
    }

    // 结合编配质量分与有无歌手标签排序，保证最完整版本置顶
    return score + t.q * 1.4 + (t.artist ? 12 : 0);
  }

  async function search(opts = {}) {
    const category = opts.category || 'all';
    const sort = opts.sort || 'quality';
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 40));
    const offset = Math.max(0, Number(opts.offset) || 0);
    const rawQ = String(opts.query || '').trim();
    const normQ = normalizeText(rawQ);

    const mf = category === 'all' ? await loadAllCategories() : (await loadManifest(), await loadCategory(category), manifestData);
    const pool = getPool(category);

    let matched;
    if (!normQ) {
      matched = pool.slice();
      if (sort === 'duration') {
        matched.sort((a, b) => b.dur - a.dur || b.q - a.q);
      } else if (sort === 'notes') {
        matched.sort((a, b) => b.notes - a.notes || b.q - a.q);
      } else {
        // 默认按质量分降序（索引已预排好，直接保持稳定序）
        matched.sort((a, b) => b.q - a.q || b.notes - a.notes);
      }
    } else {
      const tokens = normQ.split(/\s+/).filter(Boolean);
      const scored = [];
      for (let i = 0; i < pool.length; i++) {
        const t = pool[i];
        const sc = scoreTrackMatch(t, tokens, normQ);
        if (sc > 0) scored.push({ t, sc });
      }
      scored.sort((a, b) => b.sc - a.sc || b.t.q - a.t.q || b.t.notes - a.t.notes);
      matched = scored.map((x) => x.t);
    }

    const total = matched.length;
    const items = matched.slice(offset, offset + limit);

    let hotQueries = [];
    if (category !== 'all') {
      const c = mf.categories.find((x) => x.id === category);
      if (c && Array.isArray(c.hotQueries)) hotQueries = c.hotQueries;
    } else if (mf.categories.length > 0 && Array.isArray(mf.categories[0].hotQueries)) {
      hotQueries = mf.categories[0].hotQueries;
    }

    return {
      total,
      items,
      hasMore: offset + items.length < total,
      categories: mf.categories,
      totalCatalogTracks: mf.totalTracks || pool.length,
      hotQueries,
    };
  }

  async function getTrackById(trackId) {
    const tid = String(trackId || '').trim();
    if (!tid) return null;
    if (trackById.has(tid)) return trackById.get(tid);
    await loadAllCategories();
    return trackById.get(tid) || null;
  }

  async function getRandomTrack(category = 'all', excludeId = '') {
    if (category === 'all') await loadAllCategories();
    else await loadCategory(category);
    const pool = getPool(category);
    if (!pool.length) return null;
    // 优先从高编配质量曲目（前 55%）随机抽选，提升盲盒听感惊喜度
    const topPool = pool.filter((t) => t.id !== excludeId && t.q >= 72);
    const src = topPool.length >= 10 ? topPool : pool.filter((t) => t.id !== excludeId);
    const list = src.length ? src : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  async function fetchFullPack(packUrl) {
    if (packMemCache.has(packUrl)) {
      const hit = packMemCache.get(packUrl);
      rememberPack(packUrl, hit);
      return hit;
    }
    if (packInFlight.has(packUrl)) return packInFlight.get(packUrl);

    const p = (async () => {
      const resp = await fetch(packUrl, { cache: 'force-cache', priority: 'high' });
      if (!resp.ok) {
        throw new Error(`曲库数据包下载失败 (HTTP ${resp.status})`);
      }
      const buf = await resp.arrayBuffer();
      rememberPack(packUrl, buf);
      return buf;
    })().finally(() => {
      packInFlight.delete(packUrl);
    });
    packInFlight.set(packUrl, p);
    return p;
  }

  async function fetchMidiArrayBuffer(track) {
    if (!track || !track.packUrl || !track.len) {
      throw new Error('无效的云曲目信息');
    }

    // 1. IndexedDB 缓存命中（二次点播 0 流量秒开）
    const cached = await idbGet(track.id);
    if (cached && isValidMidiHeader(cached)) {
      return cached.slice(0);
    }

    // 2. 内存整包 LRU 命中
    if (packMemCache.has(track.packUrl)) {
      const packBuf = packMemCache.get(track.packUrl);
      rememberPack(track.packUrl, packBuf);
      const sliced = packBuf.slice(track.off, track.off + track.len);
      if (isValidMidiHeader(sliced)) {
        idbSet(track.id, sliced.slice(0));
        return sliced;
      }
    }

    // 3. 网络请求：优先高优先级拉取；若已探测到 CDN 固定返回 200 整包则直接走强缓存 GET，否则尝试 Range 206 单曲拉取
    let midiBuf = null;
    if (rangeSupported === false) {
      const fullBuf = await fetchFullPack(track.packUrl);
      midiBuf = fullBuf.slice(track.off, track.off + track.len);
    } else {
      try {
        const rangeEnd = track.off + track.len - 1;
        const resp = await fetch(track.packUrl, {
          headers: { Range: `bytes=${track.off}-${rangeEnd}` },
          cache: 'default',
          priority: 'high',
        });
        if (!resp.ok && resp.status !== 206) {
          throw new Error(`曲目下载失败 (HTTP ${resp.status})`);
        }
        const rawBuf = await resp.arrayBuffer();
        if (resp.status === 206 && rawBuf.byteLength === track.len) {
          rangeSupported = true;
          midiBuf = rawBuf;
        } else if (rawBuf.byteLength >= track.off + track.len) {
          rangeSupported = false;
          rememberPack(track.packUrl, rawBuf);
          midiBuf = rawBuf.slice(track.off, track.off + track.len);
        }
      } catch (_) {
        rangeSupported = false;
        const fullBuf = await fetchFullPack(track.packUrl);
        midiBuf = fullBuf.slice(track.off, track.off + track.len);
      }
    }

    if (!midiBuf || !isValidMidiHeader(midiBuf)) {
      throw new Error('云端 MIDI 数据校验失败，请重试或换一首');
    }

    idbSet(track.id, midiBuf.slice(0));
    return midiBuf;
  }

  function buildShareUrl(trackId) {
    try {
      const u = new URL(window.location.href);
      // 统一生成目录根路径直链（/?track=xxx），手机端访问自动路由至 mobile.html，电脑端自动停留在桌面版
      u.pathname = u.pathname.replace(/(?:index|mobile)\.html$/i, '');
      u.search = '';
      u.searchParams.set('track', String(trackId));
      u.hash = '';
      return u.toString();
    } catch (_) {
      return `?track=${encodeURIComponent(String(trackId))}`;
    }
  }

  function getUrlTrackParam() {
    try {
      const p = new URLSearchParams(window.location.search);
      return (p.get('track') || '').trim();
    } catch (_) {
      return '';
    }
  }

  const ShiyueCloudCatalog = {
    init(path) {
      if (path) baseUrl = String(path);
    },
    loadManifest,
    loadCategory,
    loadAllCategories,
    search,
    getTrackById,
    getRandomTrack,
    fetchMidiArrayBuffer,
    formatDuration,
    buildShareUrl,
    getUrlTrackParam,
    normalizeText,
  };

  globalScope.ShiyueCloudCatalog = ShiyueCloudCatalog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShiyueCloudCatalog;
  }
})(typeof window !== 'undefined' ? window : globalThis);
