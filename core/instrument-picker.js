/* ============================================================================
 * 视乐（ShiYue）· 154 套真实乐器可搜索底部抽屉选择器（严格 0 <canvas>）
 * 彻底替代 146 项安卓/桌面原生 <select> 滚动长表：
 *   - 支持中文/英文关键词实时筛选（如“竹笛”“钢琴”“808”“萨克斯”“古琴”）
 *   - 7 大高频分类胶囊（常用 · 中国民乐 · 录音棚交响 · 钢琴吉他 · 弦乐管乐 · 合成趣味 · 鼓组）
 *   - 选中即切换，右侧自带独立「试听」按钮，并支持安卓返回键与 Esc 一键关闭
 * 全局挂载：window.ShiyueInstrumentPicker
 * ============================================================================ */
(function (global) {
  'use strict';

  var CATEGORIES = [
    { id: 'featured', label: '精选常用' },
    { id: 'folk',     label: '中国民乐' },
    { id: 'studio',   label: '录音棚真录' },
    { id: 'keys_gtr', label: '钢琴吉他' },
    { id: 'orch_wnd', label: '弦乐管乐' },
    { id: 'synth_fx', label: '合成电音' },
    { id: 'all',      label: '全部' }
  ];

  var FEATURED_BY_STEM = {
    lead:  ['piano', 'folk_dizi', 'folk_erhu', 'folk_guzheng', 'folk_xiao', 'folk_guqin', 'orch_steinway', 'guitar_steel', 'violin', 'epiano', 'sax', 'flute', 'world_kalimba', 'world_harmonica', 'orch_harp', 'cello', 'gm_30'],
    chord: ['epiano', 'piano', 'orch_steinway', 'guitar_steel', 'strings', 'orch_harp', 'folk_guzheng', 'folk_dantranh', 'guitar_nylon', 'guitar_clean', 'world_kalimba', 'orch_vibes', 'orch_violin', 'gm_16', 'gm_89'],
    bass:  ['bass_finger', 'bass_acoustic', 'cello', 'orch_cello', 'gm_36', 'gm_38', 'gm_34', 'piano', 'orch_horn', 'folk_guqin'],
    drums: ['drums_acoustic', 'drums_jazz', 'drums_808', 'drums_linn', 'drums_cr8000', 'drums_mfb512', 'drums_rz1', 'drums_drumtraks'],
    solo:  ['piano', 'folk_dizi', 'folk_guzheng', 'folk_erhu', 'world_kalimba', 'orch_steinway', 'guitar_steel', 'epiano', 'violin', 'cello', 'sax', 'flute', 'drums_acoustic', 'drums_808']
  };

  var state = {
    mounted: false,
    isOpen: false,
    stem: 'lead',
    currentId: 'piano',
    activeCat: 'featured',
    query: '',
    items: [],
    audio: null,
    onSelect: null,
    title: '选择乐器'
  };

  function injectStyles() {
    if (document.getElementById('sy-ipick-style')) return;
    var s = document.createElement('style');
    s.id = 'sy-ipick-style';
    s.textContent = [
      '.sy-ipick-bd{position:fixed;inset:0;z-index:9988;background:rgba(18,17,15,.48);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:none;align-items:flex-end;justify-content:center;font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;}',
      '.sy-ipick-bd.open{display:flex;animation:syIpickFade .16s ease-out;}',
      '@media (min-width:720px){.sy-ipick-bd{align-items:center;padding:18px;}}',
      '@keyframes syIpickFade{from{opacity:0}to{opacity:1}}',
      '.sy-ipick-panel{width:100%;max-width:520px;height:78vh;max-height:660px;background:#FCFBF7;color:#181715;border:1px solid #DFD8C8;border-radius:22px 22px 0 0;box-shadow:0 24px 64px rgba(18,17,15,.28);display:flex;flex-direction:column;overflow:hidden;padding:14px 14px calc(12px + env(safe-area-inset-bottom,0px));}',
      '@media (min-width:720px){.sy-ipick-panel{border-radius:20px;height:72vh;}}',
      '.sy-ipick-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 10px;}',
      '.sy-ipick-title{font-size:15.5px;font-weight:800;color:#181715;display:flex;align-items:center;gap:8px;}',
      '.sy-ipick-cnt{font-size:11.5px;font-weight:600;color:#7B7366;background:#F2EFE7;padding:2px 8px;border-radius:999px;}',
      '.sy-ipick-close{width:30px;height:30px;border-radius:50%;border:1px solid #E3DDD0;background:#F5F2EA;color:#524C42;font-size:14px;cursor:pointer;display:grid;place-items:center;}',
      '.sy-ipick-close:hover{background:#181715;color:#fff;}',
      '.sy-ipick-search{display:flex;align-items:center;gap:8px;margin-bottom:9px;}',
      '.sy-ipick-inp{flex:1;height:38px;border-radius:12px;border:1.2px solid #DDD6C5;background:#FFFFFF;padding:0 12px;font-size:13.5px;color:#181715;outline:none;}',
      '.sy-ipick-inp:focus{border-color:#2563EB;box-shadow:0 0 0 3px rgba(37,99,235,.12);}',
      '.sy-ipick-clr{height:38px;padding:0 11px;border-radius:11px;border:1px solid #DFD8C8;background:#F4F1E8;color:#575146;font-size:12px;font-weight:700;cursor:pointer;display:none;}',
      '.sy-ipick-clr.show{display:inline-flex;align-items:center;}',
      '.sy-ipick-cats{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;padding:0 12px 8px 0;scrollbar-width:none;flex-shrink:0;touch-action:pan-x;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;cursor:grab;user-select:none;-webkit-user-select:none;}',
      '.sy-ipick-cats::-webkit-scrollbar{display:none;}',
      '.sy-ipick-cats.is-h-dragging{cursor:grabbing;}',
      '.sy-ipick-cats.has-fade-r{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent 100%);}',
      '.sy-ipick-cats.has-fade-l{-webkit-mask-image:linear-gradient(to right,transparent 0,#000 18px,#000 100%);mask-image:linear-gradient(to right,transparent 0,#000 18px,#000 100%);}',
      '.sy-ipick-cats.has-fade-l.has-fade-r{-webkit-mask-image:linear-gradient(to right,transparent 0,#000 18px,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(to right,transparent 0,#000 18px,#000 calc(100% - 22px),transparent 100%);}',
      '.sy-ipick-cat{flex:0 0 auto;border:1px solid #E2DACB;background:#FFFFFF;color:#595347;border-radius:999px;padding:5px 11px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;transition:all .14s;}',
      '.sy-ipick-cat.active{background:#181715;color:#F8E7C0;border-color:#181715;}',
      '.sy-ipick-list{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:2px 1px 6px;-webkit-overflow-scrolling:touch;}',
      '.sy-ipick-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 11px;border-radius:13px;background:#FFFFFF;border:1.2px solid #EAE4D7;cursor:pointer;transition:border-color .14s,background .14s;}',
      '.sy-ipick-row:active{transform:scale(.992);}',
      '.sy-ipick-row.active{border-color:#2563EB;background:#F0F6FF;box-shadow:0 3px 10px rgba(37,99,235,.10);}',
      '.sy-ipick-main{min-width:0;flex:1;}',
      '.sy-ipick-name{font-size:13.5px;font-weight:700;color:#181715;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.sy-ipick-tag{font-size:10px;font-weight:700;padding:1.5px 6px;border-radius:999px;background:#EEF6F1;color:#147851;border:1px solid rgba(20,120,81,.2);}',
      '.sy-ipick-tag.cloud{background:#EFF6FF;color:#1D4ED8;border-color:rgba(29,78,216,.2);}',
      '.sy-ipick-tag.folk{background:#FFF4E5;color:#B45309;border-color:rgba(180,83,9,.22);}',
      '.sy-ipick-sub{font-size:11px;color:#7A7366;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.sy-ipick-aud{flex-shrink:0;height:30px;padding:0 10px;border-radius:9px;border:1px solid #DFD8C8;background:#F6F3EB;color:#3E3930;font-size:11.5px;font-weight:700;cursor:pointer;}',
      '.sy-ipick-aud:hover{background:#181715;color:#F8E7C0;border-color:#181715;}',
      '.sy-ipick-empty{padding:36px 14px;text-align:center;color:#7B7366;font-size:13px;}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function classifyItem(meta) {
    if (!meta) return 'synth_fx';
    if (meta.kind === 'drums') return 'drums';
    if (meta.gmGroup === 'folk') return 'folk';
    if (meta.gmGroup === 'world_studio' || meta.gmGroup === 'orch_studio') return 'studio';
    if (meta.family === 'keys' || meta.family === 'plucked' || meta.family === 'bass') return 'keys_gtr';
    if (meta.family === 'bowed' || meta.family === 'wind') return 'orch_wnd';
    return 'synth_fx';
  }

  function collectItems(stem) {
    var cat = (global.SymphonyAudioEngine && global.SymphonyAudioEngine.INSTRUMENT_CATALOG) || {};
    var out = [];
    var keys = Object.keys(cat);
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      var m = cat[id];
      if (!m || id === 'synth') continue;
      if (stem === 'drums') {
        if (m.kind !== 'drums') continue;
      } else if (stem === 'solo') {
        // 独奏允许全部真乐器
      } else {
        if (m.kind === 'drums') continue;
      }
      out.push(m);
    }
    return out;
  }

  function badgeOf(meta) {
    if (meta.local) return { txt: '离线秒开', cls: '' };
    if (meta.gmGroup === 'folk') return { txt: '民乐实录', cls: 'folk' };
    if (meta.selfHosted) return { txt: '同源真录', cls: 'folk' };
    if (meta.kind === 'drums') return { txt: '经典鼓机', cls: 'cloud' };
    return { txt: '云端 GM', cls: 'cloud' };
  }

  function bindHorizontalScroll(el) {
    if (!el || el.__syHScrollBound) return;
    el.__syHScrollBound = true;

    var dragging = false;
    var moved = false;
    var ptrId = null;
    var startX = 0;
    var startScroll = 0;
    var suppressUntil = 0;
    var samples = [];
    var coastRaf = 0;

    function updateFade() {
      var maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 2) {
        el.classList.remove('has-fade-l', 'has-fade-r');
        return;
      }
      el.classList.toggle('has-fade-l', el.scrollLeft > 4);
      el.classList.toggle('has-fade-r', el.scrollLeft < maxScroll - 4);
    }

    function stopCoast() {
      if (coastRaf) {
        cancelAnimationFrame(coastRaf);
        coastRaf = 0;
      }
    }

    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
    el.addEventListener('scroll', updateFade, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      try { new ResizeObserver(updateFade).observe(el); } catch (_) {}
    }
    if (typeof MutationObserver !== 'undefined') {
      try { new MutationObserver(function () { requestAnimationFrame(updateFade); }).observe(el, { childList: true }); } catch (_) {}
    }

    el.addEventListener('wheel', function (e) {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.ctrlKey) {
        stopCoast();
        el.scrollLeft += e.deltaY;
        e.preventDefault();
        updateFade();
      }
    }, { passive: false });

    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      stopCoast();
      dragging = true;
      moved = false;
      ptrId = e.pointerId;
      startX = e.clientX;
      startScroll = el.scrollLeft;
      samples = [{ t: performance.now(), s: el.scrollLeft }];
    });

    window.addEventListener('pointermove', function (e) {
      if (!dragging || e.pointerId !== ptrId) return;
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 5) {
        moved = true;
        el.classList.add('is-h-dragging');
      }
      if (!moved) return;
      el.scrollLeft = startScroll - dx;
      var now = performance.now();
      samples.push({ t: now, s: el.scrollLeft });
      while (samples.length > 5 && now - samples[0].t > 110) samples.shift();
      updateFade();
    });

    function finishDrag(e) {
      if (!dragging || (e && e.pointerId !== ptrId)) return;
      var wasMoved = moved;
      dragging = false;
      moved = false;
      ptrId = null;
      el.classList.remove('is-h-dragging');
      if (!wasMoved) return;
      suppressUntil = performance.now() + 260;
      if (samples.length >= 2) {
        var a = samples[0];
        var b = samples[samples.length - 1];
        var dt = Math.max(12, b.t - a.t);
        var vel = (b.s - a.s) / dt;
        if (Math.abs(vel) > 0.08) {
          var lastT = performance.now();
          var step = function (now) {
            var frameDt = Math.min(32, Math.max(4, now - lastT));
            lastT = now;
            el.scrollLeft += vel * frameDt;
            vel *= Math.exp(-0.0065 * frameDt);
            updateFade();
            if (Math.abs(vel) > 0.025) {
              coastRaf = requestAnimationFrame(step);
            } else {
              coastRaf = 0;
            }
          };
          coastRaf = requestAnimationFrame(step);
        }
      }
    }

    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);

    el.addEventListener('click', function (e) {
      if (performance.now() < suppressUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    el.__syUpdateFade = updateFade;
    requestAnimationFrame(updateFade);
  }

  function ensureMounted() {
    if (state.mounted) return;
    state.mounted = true;
    injectStyles();

    var bd = document.createElement('div');
    bd.className = 'sy-ipick-bd';
    bd.id = 'sy-ipick-bd';
    bd.setAttribute('role', 'dialog');
    bd.setAttribute('aria-modal', 'true');
    bd.innerHTML = [
      '<div class="sy-ipick-panel">',
      '  <div class="sy-ipick-hd">',
      '    <div class="sy-ipick-title"><span id="sy-ipick-title">选择乐器</span><span class="sy-ipick-cnt" id="sy-ipick-cnt"></span></div>',
      '    <button type="button" class="sy-ipick-close" id="sy-ipick-close" aria-label="关闭">✕</button>',
      '  </div>',
      '  <div class="sy-ipick-search">',
      '    <input type="search" class="sy-ipick-inp" id="sy-ipick-inp" placeholder="搜索乐器，如：竹笛、古琴、钢琴、808、萨克斯…" autocomplete="off">',
      '    <button type="button" class="sy-ipick-clr" id="sy-ipick-clr">清空</button>',
      '  </div>',
      '  <div class="sy-ipick-cats" id="sy-ipick-cats"></div>',
      '  <div class="sy-ipick-list" id="sy-ipick-list"></div>',
      '</div>'
    ].join('');
    document.body.appendChild(bd);

    bindHorizontalScroll(document.getElementById('sy-ipick-cats'));

    bd.addEventListener('click', function (e) {
      if (e.target === bd) close();
    });
    document.getElementById('sy-ipick-close').addEventListener('click', close);

    var inp = document.getElementById('sy-ipick-inp');
    var clr = document.getElementById('sy-ipick-clr');
    inp.addEventListener('input', function () {
      state.query = inp.value.trim();
      clr.classList.toggle('show', state.query.length > 0);
      renderList();
    });
    clr.addEventListener('click', function () {
      inp.value = '';
      state.query = '';
      clr.classList.remove('show');
      renderList();
      inp.focus();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.isOpen) close();
    });
  }

  function renderCats() {
    var box = document.getElementById('sy-ipick-cats');
    if (!box) return;
    if (state.stem === 'drums') {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'flex';
    if (box.childElementCount !== CATEGORIES.length) {
      box.innerHTML = '';
      for (var i = 0; i < CATEGORIES.length; i++) {
        (function (cat) {
          var b = document.createElement('button');
          b.type = 'button';
          b.dataset.catId = cat.id;
          b.className = 'sy-ipick-cat' + (state.activeCat === cat.id ? ' active' : '');
          b.textContent = cat.label;
          b.addEventListener('click', function () {
            state.activeCat = cat.id;
            renderCats();
            renderList();
            try { b.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); } catch (_) {}
          });
          box.appendChild(b);
        })(CATEGORIES[i]);
      }
    } else {
      var btns = box.querySelectorAll('.sy-ipick-cat');
      for (var j = 0; j < btns.length; j++) {
        btns[j].classList.toggle('active', btns[j].dataset.catId === state.activeCat);
      }
    }
    if (typeof box.__syUpdateFade === 'function') requestAnimationFrame(box.__syUpdateFade);
  }

  function renderList() {
    var listEl = document.getElementById('sy-ipick-list');
    var cntEl = document.getElementById('sy-ipick-cnt');
    if (!listEl) return;

    var q = state.query.toLowerCase();
    var filtered = [];
    if (q) {
      for (var i = 0; i < state.items.length; i++) {
        var m = state.items[i];
        var hay = (m.name + ' ' + m.shortName + ' ' + m.id + ' ' + (m.cdnFolder || '')).toLowerCase();
        if (hay.indexOf(q) >= 0) filtered.push(m);
      }
    } else if (state.stem === 'drums' || state.activeCat === 'all') {
      filtered = state.items.slice();
    } else if (state.activeCat === 'featured') {
      var order = FEATURED_BY_STEM[state.stem] || FEATURED_BY_STEM.lead;
      var byId = Object.create(null);
      for (var j = 0; j < state.items.length; j++) byId[state.items[j].id] = state.items[j];
      if (state.currentId && byId[state.currentId] && order.indexOf(state.currentId) < 0) {
        filtered.push(byId[state.currentId]);
      }
      for (var k = 0; k < order.length; k++) {
        if (byId[order[k]]) filtered.push(byId[order[k]]);
      }
    } else {
      for (var n = 0; n < state.items.length; n++) {
        if (classifyItem(state.items[n]) === state.activeCat) filtered.push(state.items[n]);
      }
    }

    if (cntEl) cntEl.textContent = filtered.length + ' / ' + state.items.length + ' 套';
    listEl.innerHTML = '';

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="sy-ipick-empty">未找到包含「' + state.query.replace(/</g, '&lt;') + '」的乐器，试试简短关键词如“钢琴 / 笛 / 吉他 / 鼓”。</div>';
      return;
    }

    var frag = document.createDocumentFragment();
    for (var x = 0; x < filtered.length; x++) {
      (function (meta) {
        var isCur = meta.id === state.currentId;
        var b = badgeOf(meta);
        var row = document.createElement('div');
        row.className = 'sy-ipick-row' + (isCur ? ' active' : '');
        row.innerHTML = [
          '<div class="sy-ipick-main">',
          '  <div class="sy-ipick-name"><span>' + meta.shortName + '</span><span class="sy-ipick-tag ' + b.cls + '">' + b.txt + '</span>' + (isCur ? '<span class="sy-ipick-tag cloud">当前</span>' : '') + '</div>',
          '  <div class="sy-ipick-sub">' + meta.name + '</div>',
          '</div>',
          '<button type="button" class="sy-ipick-aud">试听</button>'
        ].join('');

        var audBtn = row.querySelector('.sy-ipick-aud');
        audBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (state.audio && typeof state.audio.ensureContext === 'function') {
            state.audio.ensureContext();
            if (typeof state.audio.ensureInstrumentLoaded === 'function') {
              audBtn.textContent = '载入…';
              state.audio.ensureInstrumentLoaded(meta.id).then(function () {
                audBtn.textContent = '试听';
                if (typeof state.audio.previewSoloInstrument === 'function') {
                  state.audio.previewSoloInstrument(meta.id);
                }
              }).catch(function () { audBtn.textContent = '试听'; });
            }
          }
        });

        row.addEventListener('click', function () {
          state.currentId = meta.id;
          if (typeof state.onSelect === 'function') state.onSelect(meta.id, meta);
          close();
        });
        frag.appendChild(row);
      })(filtered[x]);
    }
    listEl.appendChild(frag);
  }

  function open(opts) {
    ensureMounted();
    opts = opts || {};
    state.stem = opts.stem || 'lead';
    state.currentId = opts.currentId || 'piano';
    state.audio = opts.audio || null;
    state.onSelect = opts.onSelect || null;
    state.title = opts.title || '选择乐器';
    state.query = '';
    state.activeCat = state.stem === 'drums' ? 'all' : 'featured';
    state.items = collectItems(state.stem);

    var titleEl = document.getElementById('sy-ipick-title');
    if (titleEl) titleEl.textContent = state.title;
    var inp = document.getElementById('sy-ipick-inp');
    var clr = document.getElementById('sy-ipick-clr');
    if (inp) inp.value = '';
    if (clr) clr.classList.remove('show');

    renderCats();
    renderList();

    var bd = document.getElementById('sy-ipick-bd');
    if (bd) {
      bd.classList.add('open');
      state.isOpen = true;
    }
    var listEl = document.getElementById('sy-ipick-list');
    if (listEl) listEl.scrollTop = 0;
  }

  function close() {
    var bd = document.getElementById('sy-ipick-bd');
    if (bd) bd.classList.remove('open');
    state.isOpen = false;
  }

  global.ShiyueInstrumentPicker = {
    open: open,
    close: close,
    isOpen: function () { return state.isOpen; }
  };
})(window);
