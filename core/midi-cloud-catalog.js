/**
 * 《视乐（ShiYue）》万首零算力静态分片云端 MIDI 曲库核心引擎 v2.0
 *
 * 防崩架构特性：
 * - 零数据库 · 零后端算力 · 零云函数 · 100% 静态 CDN 边缘分发（万级并发不崩）
 * - 按需分类懒加载 + 并发限流队列（上限 3）+ 弱网自动重试，绝不阻塞主线程或打爆连接
 * - 双通道 Gzip 解压（.zbin）：优先原生 C++ DecompressionStream('gzip') (<1ms)，
 *   老旧设备自动回退内置纯 JS RFC 1951 inflateRaw (~4ms)，并向下兼容未压缩 .bin
 * - 分享直链 (?track=cls0001) 按 ID 前缀 O(1) 精准定位单一分类，免拉全库秒开
 * - 24 包内存 LRU + IndexedDB 180 首自动淘汰缓存：听过的歌二次点播 0 流量瞬播且不爆手机存储
 * - 中英文双语别名 + 简繁归一化 + 全拼 / 首字母智能评分检索
 *
 * 浏览器挂载：window.ShiyueCloudCatalog
 */
(function initShiyueCloudCatalog(globalScope) {
  'use strict';

  const IDB_NAME = 'shiyue_midi_cache_v1';
  const IDB_STORE = 'tracks';
  const MAX_PACK_MEM_CACHE = 24;
  const MAX_IDB_TRACKS = 180;
  const MAX_CONCURRENT_CHUNKS = 3;

  // 简易繁简映射（搜索输入同步归一化，匹配索引中的简体、双语别名与拼音）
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

  function isGzipBuffer(buf) {
    if (!buf || buf.byteLength < 18) return false;
    const u8 = new Uint8Array(buf, 0, 2);
    return u8[0] === 0x1F && u8[1] === 0x8B;
  }

  // ---- 纯原生零依赖 RFC 1951 inflateRaw（老旧 iOS/安卓 WebView 兜底通道） ----
  const LEN_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const LEN_EXT  = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DIST_BASE= [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const DIST_EXT = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  const CL_ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

  function buildHuffTree(lens) {
    const maxB = 15;
    const count = new Uint16Array(maxB + 1);
    for (let i = 0; i < lens.length; i++) if (lens[i]) count[lens[i]]++;
    const nextCode = new Uint16Array(maxB + 1);
    let code = 0;
    for (let b = 1; b <= maxB; b++) {
      code = (code + count[b - 1]) << 1;
      nextCode[b] = code;
    }
    const syms = new Int32Array(1 << maxB);
    syms.fill(-1);
    let topBit = 0;
    for (let i = 0; i < lens.length; i++) {
      const len = lens[i];
      if (!len) continue;
      if (len > topBit) topBit = len;
      const c = nextCode[len]++;
      let rev = 0;
      for (let j = 0; j < len; j++) rev = (rev << 1) | ((c >>> j) & 1);
      const step = 1 << len;
      const val = (i << 5) | len;
      for (let idx = rev; idx < (1 << maxB); idx += step) syms[idx] = val;
    }
    return { syms, mask: (1 << topBit) - 1, topBit };
  }

  let fixedLitTree = null;
  let fixedDistTree = null;

  function inflateRawFallback(src) {
    if (!fixedLitTree) {
      const l = new Uint8Array(288);
      l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
      fixedLitTree = buildHuffTree(l);
      const d = new Uint8Array(32); d.fill(5);
      fixedDistTree = buildHuffTree(d);
    }
    let pos = 0, bitBuf = 0, bitCnt = 0;
    const n = src.length;
    function bits(k) {
      while (bitCnt < k) {
        bitBuf |= (pos < n ? src[pos++] : 0) << bitCnt;
        bitCnt += 8;
      }
      const v = bitBuf & ((1 << k) - 1);
      bitBuf >>>= k;
      bitCnt -= k;
      return v;
    }
    function decodeSym(tree) {
      while (bitCnt < tree.topBit && pos < n) {
        bitBuf |= src[pos++] << bitCnt;
        bitCnt += 8;
      }
      const v = tree.syms[bitBuf & tree.mask];
      const len = v & 31;
      bitBuf >>>= len;
      bitCnt -= len;
      return v >>> 5;
    }
    let out = new Uint8Array(Math.max(8192, src.length * 4));
    let oLen = 0;
    function ensure(extra) {
      if (oLen + extra <= out.length) return;
      let nl = out.length;
      while (nl < oLen + extra) nl *= 2;
      const nu = new Uint8Array(nl);
      nu.set(out.subarray(0, oLen));
      out = nu;
    }
    let bfinal = 0;
    while (!bfinal) {
      bfinal = bits(1);
      const btype = bits(2);
      if (btype === 0) {
        bitBuf = 0; bitCnt = 0;
        const len = src[pos] | (src[pos + 1] << 8);
        pos += 4;
        ensure(len);
        out.set(src.subarray(pos, pos + len), oLen);
        oLen += len;
        pos += len;
      } else if (btype === 1 || btype === 2) {
        let litT = fixedLitTree;
        let distT = fixedDistTree;
        if (btype === 2) {
          const hlit = bits(5) + 257;
          const hdist = bits(5) + 1;
          const hclen = bits(4) + 4;
          const cl = new Uint8Array(19);
          for (let i = 0; i < hclen; i++) cl[CL_ORDER[i]] = bits(3);
          const clT = buildHuffTree(cl);
          const all = new Uint8Array(hlit + hdist);
          for (let i = 0; i < all.length; ) {
            const s = decodeSym(clT);
            if (s < 16) all[i++] = s;
            else if (s === 16) {
              const r = bits(2) + 3;
              const prev = all[i - 1];
              for (let j = 0; j < r; j++) all[i++] = prev;
            } else if (s === 17) {
              i += bits(3) + 3;
            } else {
              i += bits(7) + 11;
            }
          }
          litT = buildHuffTree(all.subarray(0, hlit));
          distT = buildHuffTree(all.subarray(hlit));
        }
        while (true) {
          const sym = decodeSym(litT);
          if (sym < 256) {
            ensure(1);
            out[oLen++] = sym;
          } else if (sym === 256) {
            break;
          } else {
            const li = sym - 257;
            const length = LEN_BASE[li] + (LEN_EXT[li] ? bits(LEN_EXT[li]) : 0);
            const di = decodeSym(distT);
            const dist = DIST_BASE[di] + (DIST_EXT[di] ? bits(DIST_EXT[di]) : 0);
            ensure(length);
            for (let j = 0; j < length; j++) out[oLen + j] = out[oLen + j - dist];
            oLen += length;
          }
        }
      } else {
        throw new Error('压缩数据包格式异常');
      }
    }
    return out.buffer.slice(0, oLen);
  }

  function gunzipJsFallback(buf) {
    const u8 = new Uint8Array(buf);
    if (u8.length < 18 || u8[0] !== 0x1F || u8[1] !== 0x8B || u8[2] !== 8) {
      throw new Error('无效的 Gzip 头部');
    }
    const flg = u8[3];
    let p = 10;
    if (flg & 0x04) { const xlen = u8[p] | (u8[p + 1] << 8); p += 2 + xlen; }
    if (flg & 0x08) { while (p < u8.length && u8[p++] !== 0) {} }
    if (flg & 0x10) { while (p < u8.length && u8[p++] !== 0) {} }
    if (flg & 0x02) { p += 2; }
    return inflateRawFallback(u8.subarray(p, u8.length - 8));
  }

  async function decompressIfGzip(buf) {
    if (!isGzipBuffer(buf)) return buf;
    if (typeof DecompressionStream === 'function' && typeof Blob === 'function' && typeof Response === 'function') {
      try {
        const ds = new DecompressionStream('gzip');
        const stream = new Blob([buf]).stream().pipeThrough(ds);
        return await new Response(stream).arrayBuffer();
      } catch (_) {
        // 某些精简 WebView 可能构造成功但流式解压异常，自动切纯 JS 兜底
      }
    }
    return gunzipJsFallback(buf);
  }

  // ---- IndexedDB 轻量持久化缓存（带 180 首 LRU 自动淘汰） ----
  let idbPromise = null;
  let idbWriteCount = 0;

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
      const rec = await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      if (!rec) return null;
      if (rec instanceof ArrayBuffer) return rec;
      if (rec && rec.buf instanceof ArrayBuffer) return rec.buf;
      return null;
    } catch (_) {
      return null;
    }
  }

  async function idbPruneIfNeeded(db) {
    try {
      const entries = await new Promise((resolve) => {
        const list = [];
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).openCursor();
        req.onsuccess = (ev) => {
          const cur = ev.target.result;
          if (cur) {
            const ts = (cur.value && typeof cur.value.ts === 'number') ? cur.value.ts : 0;
            list.push({ key: cur.key, ts });
            cur.continue();
          } else {
            resolve(list);
          }
        };
        req.onerror = () => resolve([]);
      });
      if (entries.length <= MAX_IDB_TRACKS) return;
      entries.sort((a, b) => a.ts - b.ts);
      const dropCount = entries.length - Math.floor(MAX_IDB_TRACKS * 0.82);
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (let i = 0; i < dropCount; i++) {
        store.delete(entries[i].key);
      }
    } catch (_) {}
  }

  async function idbSet(key, arrayBuffer) {
    try {
      const db = await openIdb();
      if (!db) return;
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put({ buf: arrayBuffer, ts: Date.now() }, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      idbWriteCount++;
      if (idbWriteCount % 15 === 0) {
        idbPruneIfNeeded(db);
      }
    } catch (_) {}
  }

  // ---- 带弱网自动重试的轻量请求器 ----
  // 超时覆盖响应体读取，避免已返回响应头的慢请求一直占用加载状态。
  async function fetchWithRetry(url, options, format) {
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let retryable = true;
      try {
        const resp = await fetch(url, { ...options, signal: controller.signal });
        if (!resp.ok) {
          retryable = resp.status >= 500 || resp.status === 408 || resp.status === 429;
          throw new Error('HTTP ' + resp.status);
        }
        const data = await resp[format]();
        return { status: resp.status, data };
      } catch (err) {
        if (!retryable || attempt > 0) {
          if (controller.signal.aborted) throw new Error('网络超时，请稍后重试');
          throw err;
        }
      } finally {
        clearTimeout(timeout);
      }
      await new Promise((resolve) => setTimeout(resolve, 360));
    }
  }

  // ---- 主目录引擎 ----
  let baseUrl = './catalog';
  let manifestData = null;
  let manifestPromise = null;
  const chunkPromises = new Map();
  const categoryTracks = new Map(); // catId -> Track[]
  const trackById = new Map();      // trackId -> Track
  const packMemCache = new Map();   // packUrl -> ArrayBuffer (已解压整包 LRU)
  const packInFlight = new Map();   // packUrl -> Promise<ArrayBuffer>
  let rangeSupported = null;        // 仅用于旧未压缩 .bin 兼容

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
      const { data } = await fetchWithRetry(resolveUrl('manifest.json'), { cache: 'no-cache' }, 'json');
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

      const { data: chunk } = await fetchWithRetry(resolveUrl(cat.chunk), { cache: 'default' }, 'json');
      const prefix = String(chunk.packPrefix || `packs/${catId}_`);
      const ext = String(chunk.packExt || '.bin');
      const pad = Number(chunk.packPad) || 3;
      const encoding = String(chunk.packEncoding || mf.packEncoding || (ext === '.zbin' ? 'gzip' : 'raw'));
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

        const nt = normalizeText(title);
        const na = normalizeText(artist);
        const ns = normalizeText(sub);
        const npy = normalizeText(py);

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
          packEncoding: encoding,
          _nt: nt,
          _na: na,
          _ns: ns,
          _npy: npy,
          _all: (nt + ' ' + na + ' ' + npy + ' ' + ini + ' ' + ns).trim(),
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

  // 并发限流加载全部分类（最多同时 3 个请求，防止移动端弱网瞬时打爆）
  async function loadAllCategories() {
    const mf = await loadManifest();
    const pendingIds = mf.categories.map((c) => c.id).filter((id) => !categoryTracks.has(id));
    if (!pendingIds.length) return mf;

    let cursor = 0;
    const workers = [];
    const nWorkers = Math.min(MAX_CONCURRENT_CHUNKS, pendingIds.length);
    for (let w = 0; w < nWorkers; w++) {
      workers.push((async () => {
        while (cursor < pendingIds.length) {
          const id = pendingIds[cursor++];
          await loadCategory(id);
        }
      })());
    }
    await Promise.all(workers);
    return mf;
  }

  function getPool(category) {
    if (category && category !== 'all') {
      return categoryTracks.get(category) || [];
    }
    const all = [];
    if (manifestData && Array.isArray(manifestData.categories)) {
      for (const c of manifestData.categories) {
        const list = categoryTracks.get(c.id);
        if (list) {
          for (let i = 0; i < list.length; i++) all.push(list[i]);
        }
      }
      return all;
    }
    for (const list of categoryTracks.values()) {
      for (let i = 0; i < list.length; i++) all.push(list[i]);
    }
    return all;
  }

  function scoreTrackMatch(t, tokens, fullQuery, isAsciiQuery) {
    // 极速前置过滤：所有 token 必须都在 _all 中
    for (let i = 0; i < tokens.length; i++) {
      if (!t._all.includes(tokens[i])) return -1;
    }

    let score = 0;
    if (t._nt === fullQuery) score += 1200;
    else if (t._nt.startsWith(fullQuery)) score += 540;
    else if (t._nt.includes(fullQuery)) score += 300;

    if (t._na && t._na === fullQuery) score += 480;
    else if (t._na && t._na.includes(fullQuery)) score += 260;

    if (isAsciiQuery) {
      if (t._npy && t._npy.startsWith(fullQuery)) score += 220;
      else if (t._npy && t._npy.includes(fullQuery)) score += 140;

      if (t.ini && t.ini.startsWith(fullQuery)) score += 180;
      else if (t.ini && t.ini.includes(fullQuery)) score += 110;
    } else if (t._npy && t._npy.includes(fullQuery)) {
      // 中文双语别名命中（如搜“贝多芬”“卡农”“宫崎骏”“马里奥”“中国国歌”）
      score += 220;
    }

    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (t._nt.includes(tk)) score += 90;
      else if (t._na.includes(tk)) score += 75;
      else if (t._npy.includes(tk)) score += isAsciiQuery ? 50 : 65;
      else if (isAsciiQuery && t.ini.includes(tk)) score += 40;
      else score += 20;
    }

    // 结合编配质量分与有无歌手标签排序，保证最完整耳熟版本置顶
    return score + t.q * 1.45 + (t.artist ? 12 : 0);
  }

  // 分类数据在页面内只读。仅保留最近一次排序，连续翻页无需重复扫描全库。
  let lastMatch = null;

  async function search(opts = {}) {
    const category = opts.category || 'all';
    const sort = opts.sort || 'quality';
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 40));
    const offset = Math.max(0, Number(opts.offset) || 0);
    const rawQ = String(opts.query || '').trim();
    const normQ = normalizeText(rawQ);
    const autoExpandAll = Boolean(opts.autoExpandAll && normQ && category !== 'all');

    let effectiveCat = category;
    const mf = effectiveCat === 'all'
      ? await loadAllCategories()
      : (await loadManifest(), await loadCategory(effectiveCat), manifestData);

    function runMatchOn(catId) {
      if (lastMatch && lastMatch.catId === catId && lastMatch.query === normQ && lastMatch.sort === sort) {
        return lastMatch.items;
      }
      const items = rankTracks(catId);
      lastMatch = { catId, query: normQ, sort, items };
      return items;
    }

    function rankTracks(catId) {
      const pool = getPool(catId);
      if (!normQ) {
        const arr = pool.slice();
        if (sort === 'duration') {
          arr.sort((a, b) => b.dur - a.dur || b.q - a.q);
        } else if (sort === 'notes') {
          arr.sort((a, b) => b.notes - a.notes || b.q - a.q);
        } else if (catId === 'all') {
          arr.sort((a, b) => b.q - a.q || b.notes - a.notes);
        }
        return arr;
      }
      const tokens = normQ.split(/\s+/).filter(Boolean);
      const isAsciiQuery = /^[a-z0-9\s]+$/.test(normQ);
      const scored = [];
      for (let i = 0; i < pool.length; i++) {
        const t = pool[i];
        const sc = scoreTrackMatch(t, tokens, normQ, isAsciiQuery);
        if (sc > 0) scored.push({ t, sc });
      }
      scored.sort((a, b) => {
        if (sort === 'duration' && a.t.dur !== b.t.dur) return b.t.dur - a.t.dur;
        if (sort === 'notes' && a.t.notes !== b.t.notes) return b.t.notes - a.t.notes;
        return b.sc - a.sc || b.t.q - a.t.q || b.t.notes - a.t.notes;
      });
      return scored.map((x) => x.t);
    }

    let matched = runMatchOn(effectiveCat);
    let expandedToAll = false;
    // 贴心体验：如果用户在某个单分类下输入关键词没搜到，自动切到全 10,000 首跨类检索
    if (autoExpandAll && matched.length === 0) {
      await loadAllCategories();
      const allMatched = runMatchOn('all');
      if (allMatched.length > 0) {
        matched = allMatched;
        effectiveCat = 'all';
        expandedToAll = true;
      }
    }

    const total = matched.length;
    const items = matched.slice(offset, offset + limit);

    let hotQueries = [];
    if (effectiveCat !== 'all') {
      const c = mf.categories.find((x) => x.id === effectiveCat);
      if (c && Array.isArray(c.hotQueries)) hotQueries = c.hotQueries;
    } else if (Array.isArray(mf.globalHotQueries) && mf.globalHotQueries.length) {
      hotQueries = mf.globalHotQueries;
    } else if (mf.categories.length > 0 && Array.isArray(mf.categories[0].hotQueries)) {
      hotQueries = mf.categories[0].hotQueries;
    }

    return {
      total,
      items,
      hasMore: offset + items.length < total,
      categories: mf.categories,
      totalCatalogTracks: mf.totalTracks || total,
      defaultCategory: mf.defaultCategory || (mf.categories[0] ? mf.categories[0].id : 'all'),
      effectiveCategory: effectiveCat,
      expandedToAll,
      hotQueries,
    };
  }

  async function getTrackById(trackId) {
    const tid = String(trackId || '').trim();
    if (!tid) return null;
    if (trackById.has(tid)) return trackById.get(tid);

    // O(1) 分类前缀直达：好友点开分享链接无需拉全库，只加载该首所属的 1 个分类块！
    const mf = await loadManifest();
    const m = tid.match(/^([a-zA-Z]+)/);
    if (m && mf.idPrefixMap) {
      const targetCat = mf.idPrefixMap[m[1].toLowerCase()];
      if (targetCat) {
        await loadCategory(targetCat);
        if (trackById.has(tid)) return trackById.get(tid);
      }
    }
    await loadAllCategories();
    return trackById.get(tid) || null;
  }

  async function getRandomTrack(category = 'all', excludeId = '') {
    const mf = await loadManifest();
    let targetCat = category;
    // 若在「全部」下点随机，只随机抽一个分类懒加载（免一次拉全库！）
    if (targetCat === 'all' && mf.categories.length > 0) {
      targetCat = mf.categories[Math.floor(Math.random() * mf.categories.length)].id;
    }
    await loadCategory(targetCat);
    const pool = getPool(targetCat);
    if (!pool.length) return null;
    const topPool = pool.filter((t) => t.id !== excludeId && t.q >= 74);
    const src = topPool.length >= 10 ? topPool : pool.filter((t) => t.id !== excludeId);
    const list = src.length ? src : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  async function fetchFullPack(packUrl, isCompressed) {
    if (packMemCache.has(packUrl)) {
      const hit = packMemCache.get(packUrl);
      rememberPack(packUrl, hit);
      return hit;
    }
    if (packInFlight.has(packUrl)) return packInFlight.get(packUrl);

    const p = (async () => {
      const { data: rawBuf } = await fetchWithRetry(packUrl, { cache: 'force-cache', priority: 'high' }, 'arrayBuffer');
      const plainBuf = (isCompressed || isGzipBuffer(rawBuf))
        ? await decompressIfGzip(rawBuf)
        : rawBuf;
      rememberPack(packUrl, plainBuf);
      return plainBuf;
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

    // 1. IndexedDB 缓存命中（二次点播 0 流量毫秒级秒开）
    const cached = await idbGet(track.id);
    if (cached && cached.byteLength === track.len && isValidMidiHeader(cached)) {
      return cached.slice(0);
    }

    // 2. 内存已解压整包 LRU 命中（同包相邻 10+ 首 0 流量 0 解压秒开）
    if (packMemCache.has(track.packUrl)) {
      const packBuf = packMemCache.get(track.packUrl);
      rememberPack(track.packUrl, packBuf);
      const sliced = packBuf.slice(track.off, track.off + track.len);
      if (sliced.byteLength === track.len && isValidMidiHeader(sliced)) {
        idbSet(track.id, sliced.slice(0));
        return sliced;
      }
      packMemCache.delete(track.packUrl);
    }

    // 3. 网络请求：
    //    - .zbin (gzip 压缩分片，单包仅 ~40KB)：直接强缓存 GET + 浏览器毫秒解压整包入 LRU
    //    - 旧版未压缩 .bin：保留 Range 206 / 200 自适应兼容
    let midiBuf = null;
    const isCompressed = track.packEncoding === 'gzip' || track.packUrl.endsWith('.zbin');

    if (isCompressed || rangeSupported === false) {
      const fullBuf = await fetchFullPack(track.packUrl, isCompressed);
      midiBuf = fullBuf.slice(track.off, track.off + track.len);
    } else {
      try {
        const rangeEnd = track.off + track.len - 1;
        const { status, data: rawBuf } = await fetchWithRetry(track.packUrl, {
          headers: { Range: `bytes=${track.off}-${rangeEnd}` },
          cache: 'default',
          priority: 'high',
        }, 'arrayBuffer');
        if (status === 206 && rawBuf.byteLength === track.len) {
          rangeSupported = true;
          midiBuf = rawBuf;
        } else {
          rangeSupported = false;
          const plainBuf = isGzipBuffer(rawBuf) ? await decompressIfGzip(rawBuf) : rawBuf;
          if (plainBuf.byteLength >= track.off + track.len) {
            rememberPack(track.packUrl, plainBuf);
            midiBuf = plainBuf.slice(track.off, track.off + track.len);
          }
        }
      } catch (_) {
        rangeSupported = false;
        const fullBuf = await fetchFullPack(track.packUrl, false);
        midiBuf = fullBuf.slice(track.off, track.off + track.len);
      }
    }

    if (!midiBuf || midiBuf.byteLength !== track.len || !isValidMidiHeader(midiBuf)) {
      packMemCache.delete(track.packUrl);
      throw new Error('云端 MIDI 数据校验失败，请重试或换一首');
    }

    idbSet(track.id, midiBuf.slice(0));
    return midiBuf;
  }

  // 桌面弹窗和手机抽屉共用输入、翻页与错误恢复逻辑，保留各自的结果行和筛选栏。
  function bindSearchView({ state, input, list, status, renderFilters, createRow, moreClass, mobile = false }) {
    let revision = 0;
    let timer;

    function message(text) {
      const box = document.createElement('div');
      box.className = 'cloud-empty-box';
      box.textContent = text;
      list.replaceChildren(box);
    }

    function action(text, callback) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = moreClass;
      button.textContent = text;
      button.addEventListener('click', () => {
        button.disabled = true;
        callback(button);
      });
      list.appendChild(button);
    }

    function isLocalCategory() {
      return Boolean(state && typeof state.category === 'string' && state.category.charAt(0) === '_');
    }

    function cancel() {
      ++revision;
      clearTimeout(timer);
    }

    async function run(offset = 0, previousButton = null) {
      clearTimeout(timer);
      const current = ++revision;
      if (isLocalCategory()) return;
      const query = input.value.trim();
      if (window.location.protocol === 'file:') {
        message('本地双击模式可播放内置曲目。请通过在线地址或本地 HTTP 服务打开云曲库。');
        status.textContent = '云曲库需要 HTTP 或 HTTPS 连接';
        return;
      }
      if (!offset) {
        message('正在搜索云曲库…');
        list.scrollTop = 0;
        status.textContent = '正在搜索…';
      }
      try {
        const result = await search({
          query, category: state.category, sort: state.sort,
          limit: state.limit, offset, autoExpandAll: true
        });
        if (current !== revision || isLocalCategory()) return;
        state.category = result.effectiveCategory;
        renderFilters(result.categories, result.hotQueries, result.totalCatalogTracks, state.category);
        if (!result.total) {
          message(`云曲库暂未收录「${query}」。试试歌手名、拼音首字母，或去外站找 MIDI。`);
          status.textContent = '未找到相关曲目';
          return;
        }

        const fragment = document.createDocumentFragment();
        for (const track of result.items) fragment.appendChild(createRow(track));
        if (previousButton) previousButton.remove();
        else list.replaceChildren();
        list.appendChild(fragment);
        const shown = offset + result.items.length;
        if (result.hasMore) {
          action(`加载更多（${shown} / ${result.total}）`, (button) => {
            if (current === revision && !isLocalCategory()) run(shown, button);
          });
        }
        const category = result.categories.find((c) => c.id === state.category);
        const scope = category ? category.name : '全库';
        const expanded = result.expandedToAll ? '已自动跨分类 · ' : '';
        status.textContent = query
          ? `${expanded}${scope}命中 ${result.total} 首 · 点击即播`
          : `${scope}已显示 ${shown} / ${result.total} 首 · 点击即播`;
      } catch (err) {
        if (current !== revision || isLocalCategory()) return;
        status.textContent = '云曲库加载失败，请重试';
        if (previousButton) {
          previousButton.remove();
          action('重新加载更多', (button) => {
            if (current === revision && !isLocalCategory()) run(offset, button);
          });
        } else {
          message('云曲库加载失败：' + (err.message || '网络异常'));
          action('重新加载', () => {
            if (!isLocalCategory()) run();
          });
        }
      }
    }

    function schedule(event) {
      ++revision; // 输入一变化就淘汰旧请求，包括防抖等待期间返回的响应。
      clearTimeout(timer);
      if (isLocalCategory()) return;
      if (!event.isComposing) timer = setTimeout(() => { if (!isLocalCategory()) run(); }, 150);
    }
    input.addEventListener('input', schedule);
    input.addEventListener('compositionend', schedule);
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (!isLocalCategory()) run();
      if (mobile) input.blur();
    });
    const trigger = () => run();
    trigger.cancel = cancel;
    return trigger;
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
    bindSearchView,
    getTrackById,
    getRandomTrack,
    fetchMidiArrayBuffer,
    formatDuration,
    buildShareUrl,
    getUrlTrackParam,
    normalizeText,
    _gunzipJsFallback: gunzipJsFallback,
  };

  globalScope.ShiyueCloudCatalog = ShiyueCloudCatalog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShiyueCloudCatalog;
  }
})(typeof window !== 'undefined' ? window : globalThis);
