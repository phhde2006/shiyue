/* ============================================================================
 * 视乐（ShiYue）· 建议反馈 & QQ 交流群共享组件（桌面 / 手机 / 黑胶工坊共用）
 * 严格 0 <canvas>，自包含样式，提供：
 *   1. 点击即开的交流群/提建议弹窗（群头像 + 群二维码 + 一键复制群号 1140338577）
 *   2. 温和不打扰的底部/右下角轻量提醒胶囊（支持一键关闭并记住本会话偏好）
 *   3. 全局 API：window.ShiyueCommunity.open() / close() / showNudge()
 * ============================================================================ */
(function (global) {
  'use strict';

  var GROUP_NUMBER = '1140338577';
  var GROUP_NAME = '视乐 · 玩家交流与建议群';
  var DISMISS_KEY = 'shiyue_community_nudge_dismissed_v2';
  var DISMISS_TTL_MS = 30 * 24 * 3600 * 1000; // 关闭后 30 天内不再主动弹出打扰

  var state = {
    mounted: false,
    isOpen: false,
    nudgeTimer: null,
    assetBase: './assets/',
    mode: 'desktop'
  };

  function detectBasePrefix() {
    try {
      var p = (global.location && global.location.pathname) || '';
      if (/\/vinyl(\/|$)/i.test(p)) return '../';
    } catch (_) {}
    return './';
  }

  function detectAssetBase() {
    return detectBasePrefix() + 'assets/';
  }

  function isOnFeedbackPage() {
    try {
      return /feedback\.html$/i.test((global.location && global.location.pathname) || '');
    } catch (_) { return false; }
  }

  function detectMobile() {
    try {
      var p = (global.location && global.location.pathname) || '';
      if (/mobile\.html$/i.test(p)) return true;
      var ua = navigator.userAgent || '';
      if (/Android|iPhone|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua)) return true;
      if (global.innerWidth && global.innerWidth <= 680) return true;
    } catch (_) {}
    return false;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (_) {
      return false;
    }
  }

  function injectStyles() {
    if (document.getElementById('sy-comm-style')) return;
    var style = document.createElement('style');
    style.id = 'sy-comm-style';
    style.textContent = [
      '.sy-comm-backdrop{position:fixed;inset:0;z-index:9992;background:rgba(20,19,17,.52);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);display:none;align-items:center;justify-content:center;padding:16px;font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,-apple-system,sans-serif;}',
      '.sy-comm-backdrop.open{display:flex;animation:syCommFade .18s ease-out;}',
      '@keyframes syCommFade{from{opacity:0}to{opacity:1}}',
      '.sy-comm-card{width:100%;max-width:420px;max-height:92vh;overflow-y:auto;background:#FCFBF7;color:#181715;border:1px solid #DFD8C8;border-radius:20px;box-shadow:0 24px 64px rgba(18,17,15,.28),0 2px 8px rgba(18,17,15,.08);padding:20px 20px 18px;position:relative;}',
      '@media (max-width:640px){.sy-comm-backdrop{align-items:flex-end;padding:0;}.sy-comm-card{max-width:100%;border-radius:22px 22px 0 0;border-bottom:none;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));animation:syCommUp .22s cubic-bezier(.22,.8,.36,1);}}',
      '@keyframes syCommUp{from{transform:translateY(28px);opacity:.7}to{transform:translateY(0);opacity:1}}',
      '.sy-comm-hd{display:flex;align-items:center;gap:12px;padding-right:34px;}',
      '.sy-comm-avatar{width:48px;height:48px;border-radius:50%;object-fit:cover;border:2px solid #D3B474;box-shadow:0 4px 12px rgba(154,120,56,.22);flex-shrink:0;background:#F1EEE3;}',
      '.sy-comm-title{font-size:16px;font-weight:800;letter-spacing:-.01em;color:#181715;line-height:1.25;}',
      '.sy-comm-sub{font-size:12px;color:#6E675A;margin-top:3px;line-height:1.4;}',
      '.sy-comm-close{position:absolute;top:15px;right:15px;width:30px;height:30px;border-radius:50%;border:1px solid #E5DFD2;background:#F5F2EA;color:#524C42;font-size:14px;cursor:pointer;display:grid;place-items:center;transition:all .15s;}',
      '.sy-comm-close:hover{background:#181715;color:#FFF;border-color:#181715;}',
      '.sy-comm-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;}',
      '.sy-comm-tag{font-size:11.5px;font-weight:600;color:#5B4A27;background:rgba(196,156,77,.13);border:1px solid rgba(167,130,59,.28);border-radius:999px;padding:3px 9px;line-height:1.3;}',
      '.sy-comm-sheet-bar{margin-top:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:13px;background:linear-gradient(135deg,#F9F5EA 0%,#F2EBDC 100%);border:1.2px solid rgba(167,130,59,.42);}',
      '.sy-comm-sheet-info{min-width:0;}',
      '.sy-comm-sheet-t{font-size:13px;font-weight:800;color:#181715;line-height:1.25;}',
      '.sy-comm-sheet-s{font-size:11px;color:#6E6658;margin-top:2px;}',
      '.sy-comm-sheet-btn{flex-shrink:0;text-decoration:none;border-radius:9px;background:#181715;color:#F7E6BE;font-size:12px;font-weight:700;padding:8px 12px;white-space:nowrap;transition:background .15s;}',
      '.sy-comm-sheet-btn:hover{background:#2D2922;}',
      '.sy-comm-qr-wrap{margin:12px auto 0;padding:10px 12px;background:#FFFFFF;border:1.5px solid #E8E2D4;border-radius:15px;box-shadow:0 6px 20px rgba(24,23,21,.05);display:flex;flex-direction:column;align-items:center;}',
      '.sy-comm-qr-img{width:186px;height:186px;max-width:54vw;max-height:54vw;object-fit:contain;display:block;border-radius:9px;user-select:auto;-webkit-touch-callout:default;}',
      '.sy-comm-qr-tip{margin-top:7px;font-size:11.5px;color:#6E675A;text-align:center;line-height:1.4;}',
      '.sy-comm-num-box{margin-top:13px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px 10px 14px;border-radius:13px;background:#F4F1E8;border:1px solid #E3DCCB;}',
      '.sy-comm-num-meta{display:flex;flex-direction:column;min-width:0;}',
      '.sy-comm-num-lbl{font-size:11px;color:#787062;font-weight:600;}',
      '.sy-comm-num-val{font-family:"Cascadia Code","JetBrains Mono",Consolas,monospace;font-size:18px;font-weight:800;letter-spacing:.04em;color:#171614;user-select:text;-webkit-user-select:text;}',
      '.sy-comm-copy-btn{flex-shrink:0;border:none;border-radius:10px;background:#1E5EFF;color:#FFF;font-size:13px;font-weight:700;padding:9px 14px;cursor:pointer;box-shadow:0 4px 12px rgba(30,94,255,.24);transition:transform .12s,background .15s;}',
      '.sy-comm-copy-btn:hover{background:#164EE0;}',
      '.sy-comm-copy-btn:active{transform:scale(.97);}',
      '.sy-comm-copy-btn.copied{background:#169C6B;box-shadow:0 4px 12px rgba(22,156,107,.24);}',
      '.sy-comm-foot{margin-top:11px;font-size:11.5px;color:#7E7668;text-align:center;line-height:1.5;}',
      /* 温和轻量提醒胶囊（桌面左下角避让 A-K 迷你键盘 / 手机底栏上方居中，绝不挡操作） */
      '.sy-comm-nudge{position:fixed;left:18px;right:auto;bottom:56px;z-index:9940;display:none;align-items:center;gap:8px;padding:7px 8px 7px 11px;border-radius:999px;background:rgba(252,251,247,.96);border:1px solid rgba(167,130,59,.45);box-shadow:0 10px 28px rgba(20,19,17,.14);color:#1E1D1A;font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;font-size:12px;backdrop-filter:blur(8px);max-width:calc(100vw - 24px);}',
      '.sy-comm-nudge.show{display:inline-flex;animation:syCommUp .24s ease-out;}',
      '@media (max-width:640px){.sy-comm-nudge{left:50%;right:auto;transform:translateX(-50%);bottom:calc(66px + env(safe-area-inset-bottom,0px));padding:6px 7px 6px 10px;font-size:11.5px;white-space:nowrap;}}',
      '.sy-comm-nudge-av{width:22px;height:22px;border-radius:50%;object-fit:cover;border:1px solid #C8A25A;flex-shrink:0;}',
      '.sy-comm-nudge-txt{color:#35322C;font-weight:600;overflow:hidden;text-overflow:ellipsis;}',
      '.sy-comm-nudge-go{border:none;border-radius:999px;background:#181715;color:#F6E5BE;font-size:11.5px;font-weight:700;padding:4px 10px;cursor:pointer;flex-shrink:0;}',
      '.sy-comm-nudge-go:hover{background:#2D2A24;}',
      '.sy-comm-nudge-x{border:none;background:transparent;color:#8E8677;width:22px;height:22px;border-radius:50%;cursor:pointer;font-size:12px;display:grid;place-items:center;flex-shrink:0;}',
      '.sy-comm-nudge-x:hover{background:rgba(0,0,0,.06);color:#181715;}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureMounted() {
    if (state.mounted) return;
    state.mounted = true;
    state.assetBase = detectAssetBase();
    state.mode = detectMobile() ? 'mobile' : 'desktop';
    injectStyles();

    var backdrop = document.createElement('div');
    backdrop.className = 'sy-comm-backdrop';
    backdrop.id = 'sy-comm-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'sy-comm-title');

    var tipText = state.mode === 'mobile'
      ? '长按识别二维码，或复制群号加入 QQ 群'
      : '用手机 QQ 扫码入群';

    var sheetHref = detectBasePrefix() + 'feedback.html';
    var sheetBlock = isOnFeedbackPage() ? '' : [
      '  <div class="sy-comm-sheet-bar">',
      '    <div class="sy-comm-sheet-info">',
      '      <div class="sy-comm-sheet-t">共享建议表</div>',
      '      <div class="sy-comm-sheet-s">点歌、留言、点赞</div>',
      '    </div>',
      '    <a class="sy-comm-sheet-btn" href="' + sheetHref + '" target="_blank" rel="noopener">打开表格 →</a>',
      '  </div>'
    ].join('');

    backdrop.innerHTML = [
      '<div class="sy-comm-card">',
      '  <button type="button" class="sy-comm-close" id="sy-comm-close" aria-label="关闭交流群窗口">✕</button>',
      '  <div class="sy-comm-hd">',
      '    <img class="sy-comm-avatar" src="' + state.assetBase + 'shiyue-icon-192.png" alt="视乐黑胶图标">',
      '    <div>',
      '      <div class="sy-comm-title" id="sy-comm-title">' + GROUP_NAME + '</div>',
      '      <div class="sy-comm-sub">和大家聊聊音乐与玩法</div>',
      '    </div>',
      '  </div>',
      sheetBlock,
      '  <div class="sy-comm-qr-wrap">',
      '    <img class="sy-comm-qr-img" src="' + state.assetBase + 'qq-group-qr.jpg" alt="视乐 QQ 交流群二维码 1140338577">',
      '    <div class="sy-comm-qr-tip">' + tipText + '</div>',
      '  </div>',
      '  <div class="sy-comm-num-box">',
      '    <div class="sy-comm-num-meta">',
      '      <span class="sy-comm-num-lbl">QQ 群号</span>',
      '      <span class="sy-comm-num-val" id="sy-comm-num">' + GROUP_NUMBER + '</span>',
      '    </div>',
      '    <button type="button" class="sy-comm-copy-btn" id="sy-comm-copy">复制群号</button>',
      '  </div>',
      '  <div class="sy-comm-foot" id="sy-comm-foot">感谢你的反馈。</div>',
      '</div>'
    ].join('');

    document.body.appendChild(backdrop);

    // 温和轻量提醒条
    var nudge = document.createElement('div');
    nudge.className = 'sy-comm-nudge';
    nudge.id = 'sy-comm-nudge';
    nudge.setAttribute('role', 'status');
    nudge.innerHTML = [
      '<img class="sy-comm-nudge-av" src="' + state.assetBase + 'shiyue-icon-64.png" alt="">',
      '<span class="sy-comm-nudge-txt">想点歌或提建议？</span>',
      '<button type="button" class="sy-comm-nudge-go" id="sy-comm-nudge-go">去交流</button>',
      '<button type="button" class="sy-comm-nudge-x" id="sy-comm-nudge-x" aria-label="暂不提醒">✕</button>'
    ].join('');
    document.body.appendChild(nudge);

    var btnClose = document.getElementById('sy-comm-close');
    var btnCopy = document.getElementById('sy-comm-copy');
    var footEl = document.getElementById('sy-comm-foot');
    var btnNudgeGo = document.getElementById('sy-comm-nudge-go');
    var btnNudgeX = document.getElementById('sy-comm-nudge-x');

    btnClose.addEventListener('click', close);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.isOpen) close();
    });

    btnCopy.addEventListener('click', function () {
      copyText(GROUP_NUMBER).then(function (ok) {
        if (ok) {
          btnCopy.classList.add('copied');
          btnCopy.textContent = '✓ 已复制';
          footEl.textContent = '已复制群号 ' + GROUP_NUMBER + '，打开 QQ 搜索群号即可加入！';
          setTimeout(function () {
            btnCopy.classList.remove('copied');
            btnCopy.textContent = '复制群号';
          }, 2600);
        } else {
          footEl.textContent = '请手动长按选中上方群号 ' + GROUP_NUMBER + ' 复制加入。';
        }
      });
    });

    btnNudgeGo.addEventListener('click', function () {
      hideNudge(true);
      open();
    });
    btnNudgeX.addEventListener('click', function () {
      hideNudge(true);
    });
  }

  function open() {
    ensureMounted();
    hideNudge(false);
    // 若从指南抽屉/弹层中点击进入，先优雅收起底层指南避免多层叠窗
    try {
      var openGuides = document.querySelectorAll('#guide-backdrop.open, #m-guide-sheet.open');
      for (var i = 0; i < openGuides.length; i++) openGuides[i].classList.remove('open');
    } catch (_) {}
    var backdrop = document.getElementById('sy-comm-backdrop');
    if (backdrop) {
      backdrop.classList.add('open');
      state.isOpen = true;
    }
  }

  function close() {
    var backdrop = document.getElementById('sy-comm-backdrop');
    if (backdrop) {
      backdrop.classList.remove('open');
      state.isOpen = false;
    }
  }

  function isDismissed() {
    try {
      var ts = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (ts > 0 && (Date.now() - ts) < DISMISS_TTL_MS) return true;
      if (localStorage.getItem('shiyue_comm_nudge_perm_v1') === '1') return true;
      return sessionStorage.getItem('shiyue_community_nudge_dismissed_v1') === '1';
    } catch (_) { return false; }
  }

  function hideNudge(persist) {
    var nudge = document.getElementById('sy-comm-nudge');
    if (nudge) nudge.classList.remove('show');
    if (persist) {
      try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (_) {}
      try { sessionStorage.setItem('shiyue_community_nudge_dismissed_v1', '1'); } catch (_) {}
    }
  }

  function hasAnyBlockingDialogOpen() {
    try {
      var selectors = [
        '.guide-backdrop.open',
        '.sheet-backdrop.open',
        '#cloud-lib-backdrop.open',
        '#midi-finder-backdrop.open',
        '.sy-vexp-backdrop.open',
        '.sy-comm-backdrop.open',
        '.sy-dl-backdrop.open',
        '.sy-ipick-bd.open'
      ];
      for (var i = 0; i < selectors.length; i++) {
        if (document.querySelector(selectors[i])) return true;
      }
    } catch (_) {}
    return false;
  }

  function showNudge(force) {
    ensureMounted();
    if (!force && (isDismissed() || state.isOpen || hasAnyBlockingDialogOpen())) return;
    var nudge = document.getElementById('sy-comm-nudge');
    if (nudge) nudge.classList.add('show');
  }

  function scheduleGentleNudge(delayMs) {
    // 嵌入态 iframe（如黑胶子页）或已在建议表页不重复弹提醒条
    try { if (global.self !== global.top) return; } catch (_) {}
    if (isOnFeedbackPage() || isDismissed()) return;
    if (state.nudgeTimer) clearTimeout(state.nudgeTimer);
    state.nudgeTimer = setTimeout(function () {
      showNudge(false);
    }, typeof delayMs === 'number' ? delayMs : 42000);
  }

  // 自动绑定页面上任意带 data-open-community 属性的按钮，并启动 42 秒后温和轻提醒
  function init() {
    document.addEventListener('click', function (e) {
      var target = e.target && e.target.closest ? e.target.closest('[data-open-community]') : null;
      if (target) {
        e.preventDefault();
        open();
      }
    });
    scheduleGentleNudge(42000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.ShiyueCommunity = {
    GROUP_NUMBER: GROUP_NUMBER,
    open: open,
    close: close,
    showNudge: showNudge,
    hideNudge: hideNudge
  };
})(window);
