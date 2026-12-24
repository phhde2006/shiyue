/* ============================================================================
 * 视乐（ShiYue）· 客户端安装包下载弹窗共享组件（桌面 / 手机共用）
 * 严格 0 <canvas>，自包含样式，提供：
 *   1. 点击 [data-open-download] 打开 Windows / Android 客户端下载弹窗
 *   2. 自动识别当前设备并高亮推荐安装包；微信/QQ 内置浏览器自动提示跳转
 *   3. 统一直连腾讯云托管 CDN（/shiyue/downloads/），GitHub 镜像亦可直下
 *   4. 全局 API：window.ShiyueDownload.open() / close()
 * ============================================================================ */
(function (global) {
  'use strict';

  var RELEASE_VERSION = 'v2.1.0';
  var RELEASE_URL = 'https://github.com/phhde2006/shiyue/releases/tag/' + RELEASE_VERSION;
  var CDN_BASE = 'https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/downloads/';
  var PACKAGES = {
    windows: {
      id: 'windows',
      name: 'Windows 电脑版',
      version: RELEASE_VERSION,
      size: '1.30 MB',
      meta: 'Win 10 / 11 · 单文件免安装',
      filename: '视乐_Windows.exe',
      url: CDN_BASE + 'shiyue-windows.exe',
      btnText: '下载 .exe',
      tip: '双击即用。若首次运行提示“已保护你的电脑”，点「更多信息 → 仍要运行」即可。'
    },
    android: {
      id: 'android',
      name: 'Android 安卓版',
      version: RELEASE_VERSION,
      size: '337 KB',
      meta: 'Android 7.0+ · 正式签名 APK',
      filename: '视乐_Android.apk',
      url: CDN_BASE + 'shiyue-android.apk',
      btnText: '下载 .apk',
      tip: '支持返回键关弹窗、锁屏/通知栏播控、微信/QQ .mid 乐谱直开与离线缓存；安装时允许「安装未知应用」。'
    }
  };

  var state = {
    mounted: false,
    isOpen: false,
    assetBase: './assets/'
  };

  function detectBasePrefix() {
    try {
      var p = (global.location && global.location.pathname) || '';
      if (/\/vinyl(\/|$)/i.test(p)) return '../';
    } catch (_) {}
    return './';
  }

  function detectEnv() {
    var ua = (navigator && navigator.userAgent) || '';
    var isWeChatOrQQ = /MicroMessenger|QQ\/|MQQBrowser.*TBS/i.test(ua);
    var isAndroid = /Android|HarmonyOS/i.test(ua);
    var isIOS = /iPhone|iPad|iPod/i.test(ua);
    var isWindows = /Windows/i.test(ua);
    var rec = 'windows';
    if (isAndroid) rec = 'android';
    else if (isIOS) rec = 'none';
    else if (isWindows) rec = 'windows';
    return {
      isWeChatOrQQ: isWeChatOrQQ,
      isAndroid: isAndroid,
      isIOS: isIOS,
      isWindows: isWindows,
      recommended: rec
    };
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
    if (document.getElementById('sy-dl-style')) return;
    var style = document.createElement('style');
    style.id = 'sy-dl-style';
    style.textContent = [
      '.sy-dl-backdrop{position:fixed;inset:0;z-index:9993;background:rgba(20,19,17,.52);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);display:none;align-items:center;justify-content:center;padding:16px;font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,-apple-system,sans-serif;}',
      '.sy-dl-backdrop.open{display:flex;animation:syDlFade .18s ease-out;}',
      '@keyframes syDlFade{from{opacity:0}to{opacity:1}}',
      '.sy-dl-card{width:100%;max-width:440px;max-height:92vh;overflow-y:auto;background:#FCFBF7;color:#181715;border:1px solid #DFD8C8;border-radius:20px;box-shadow:0 24px 64px rgba(18,17,15,.28),0 2px 8px rgba(18,17,15,.08);padding:20px 20px 18px;position:relative;}',
      '@media (max-width:640px){.sy-dl-backdrop{align-items:flex-end;padding:0;}.sy-dl-card{max-width:100%;border-radius:22px 22px 0 0;border-bottom:none;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));animation:syDlUp .22s cubic-bezier(.22,.8,.36,1);}}',
      '@keyframes syDlUp{from{transform:translateY(28px);opacity:.7}to{transform:translateY(0);opacity:1}}',
      '.sy-dl-hd{display:flex;align-items:center;gap:12px;padding-right:34px;}',
      '.sy-dl-icon{width:46px;height:46px;border-radius:50%;object-fit:cover;border:2px solid #D3B474;box-shadow:0 4px 12px rgba(154,120,56,.2);flex-shrink:0;background:#F1EEE3;}',
      '.sy-dl-title{font-size:16.5px;font-weight:800;letter-spacing:-.01em;color:#181715;line-height:1.25;}',
      '.sy-dl-sub{font-size:12px;color:#6E675A;margin-top:3px;line-height:1.4;}',
      '.sy-dl-close{position:absolute;top:15px;right:15px;width:30px;height:30px;border-radius:50%;border:1px solid #E5DFD2;background:#F5F2EA;color:#524C42;font-size:14px;cursor:pointer;display:grid;place-items:center;transition:all .15s;}',
      '.sy-dl-close:hover{background:#181715;color:#FFF;border-color:#181715;}',
      '.sy-dl-warn{margin-top:12px;padding:9px 12px;border-radius:12px;background:#FFF4E5;border:1px solid #F0C78A;color:#7A4908;font-size:12px;line-height:1.45;font-weight:600;}',
      '.sy-dl-list{display:flex;flex-direction:column;gap:10px;margin-top:14px;}',
      '.sy-dl-item{background:#FFFFFF;border:1.4px solid #E6E0D3;border-radius:16px;padding:14px;box-shadow:0 4px 14px rgba(24,23,21,.04);transition:border-color .15s,box-shadow .15s;}',
      '.sy-dl-item.rec{border-color:#3B82F6;background:linear-gradient(180deg,#FFFFFF 0%,#F5F9FF 100%);box-shadow:0 8px 22px rgba(37,99,235,.10);}',
      '.sy-dl-row{display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.sy-dl-left{display:flex;align-items:center;gap:11px;min-width:0;}',
      '.sy-dl-badge-ico{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex-shrink:0;background:#F4F1E8;border:1px solid #E5DEC9;color:#2C2923;}',
      '.sy-dl-item.rec .sy-dl-badge-ico{background:#E8F1FF;border-color:#BFD6FE;color:#1D4ED8;}',
      '.sy-dl-info{min-width:0;}',
      '.sy-dl-name-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.sy-dl-name{font-size:14.5px;font-weight:800;color:#181715;line-height:1.25;}',
      '.sy-dl-pill{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#DBEAFE;color:#1D4ED8;line-height:1.25;}',
      '.sy-dl-meta{font-size:11.5px;color:#6E675A;margin-top:3px;line-height:1.35;}',
      '.sy-dl-act{flex-shrink:0;display:flex;align-items:center;gap:6px;}',
      '.sy-dl-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;text-decoration:none;border:none;border-radius:10px;background:#181715;color:#F8E7C0;font-size:12.5px;font-weight:700;padding:9px 13px;cursor:pointer;white-space:nowrap;transition:transform .12s,background .15s,box-shadow .15s;}',
      '.sy-dl-btn:hover{background:#2E2A23;}',
      '.sy-dl-btn:active{transform:scale(.97);}',
      '.sy-dl-item.rec .sy-dl-btn{background:#2563EB;color:#FFFFFF;box-shadow:0 4px 12px rgba(37,99,235,.26);}',
      '.sy-dl-item.rec .sy-dl-btn:hover{background:#1D4ED8;}',
      '.sy-dl-tip{margin-top:9px;padding-top:8px;border-top:1px dashed #E7E1D5;font-size:11.5px;color:#6F685B;line-height:1.45;}',
      '.sy-dl-copy{margin-top:12px;width:100%;border:1px solid #DFD8C8;background:#F5F2EA;color:#3E3930;border-radius:11px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;transition:background .15s,color .15s,border-color .15s;}',
      '.sy-dl-copy:hover{background:#ECE6D8;border-color:#CFC6B2;}',
      '.sy-dl-copy.copied{background:#E6F6EF;border-color:#7AD0AE;color:#116B49;}',
      '.sy-dl-foot{margin-top:10px;font-size:11.5px;color:#7E7668;text-align:center;line-height:1.5;}',
      '.sy-dl-foot a{color:#4B5563;text-decoration:underline;text-underline-offset:2px;}',
      '.sy-dl-foot a:hover{color:#181715;}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function svgWin() {
    return '<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.55 10.35 4.5v7.1H3V5.55Zm0 12.9 7.35 1.05v-7H3v5.95Zm8.2 1.17L21 21v-8.5h-9.8v7.12Zm0-15.24V11.6H21V3l-9.8 1.38Z"/></svg>';
  }

  function svgAndroid() {
    return '<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.6 9.48 19.44 6.3a.45.45 0 0 0-.16-.61.45.45 0 0 0-.61.16l-1.88 3.24a11.4 11.4 0 0 0-9.58 0L5.33 5.85a.45.45 0 0 0-.61-.16.45.45 0 0 0-.16.61l1.84 3.18A10.7 10.7 0 0 0 1 18.5h22a10.7 10.7 0 0 0-5.4-9.02ZM7 15.25a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3Zm10 0a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3Z"/></svg>';
  }

  function renderCard(pkg, isRec, iconSvg) {
    return [
      '<div class="sy-dl-item' + (isRec ? ' rec' : '') + '">',
      '  <div class="sy-dl-row">',
      '    <div class="sy-dl-left">',
      '      <div class="sy-dl-badge-ico">' + iconSvg + '</div>',
      '      <div class="sy-dl-info">',
      '        <div class="sy-dl-name-line">',
      '          <span class="sy-dl-name">' + pkg.name + '</span>',
      isRec ? '          <span class="sy-dl-pill">当前设备推荐</span>' : '',
      '        </div>',
      '        <div class="sy-dl-meta">' + pkg.version + ' · ' + pkg.meta + ' · ' + pkg.size + '</div>',
      '      </div>',
      '    </div>',
      '    <div class="sy-dl-act">',
      '      <a class="sy-dl-btn" href="' + pkg.url + '" download="' + pkg.filename + '" rel="noopener">' + pkg.btnText + '</a>',
      '    </div>',
      '  </div>',
      '  <div class="sy-dl-tip">' + pkg.tip + '</div>',
      '</div>'
    ].join('\n');
  }

  function ensureMounted() {
    if (state.mounted) return;
    state.mounted = true;
    state.assetBase = detectBasePrefix() + 'assets/';
    injectStyles();

    var env = detectEnv();
    var order = env.recommended === 'android'
      ? [PACKAGES.android, PACKAGES.windows]
      : [PACKAGES.windows, PACKAGES.android];

    var listHtml = order.map(function (pkg) {
      return renderCard(
        pkg,
        env.recommended === pkg.id,
        pkg.id === 'windows' ? svgWin() : svgAndroid()
      );
    }).join('\n');

    var warnHtml = '';
    if (env.isWeChatOrQQ) {
      warnHtml = '<div class="sy-dl-warn">检测到你在微信/QQ 内打开，内置浏览器可能拦截安装包下载。请点右上角 ⋯ 选择「在浏览器打开」后再点下载。</div>';
    } else if (env.isIOS) {
      warnHtml = '<div class="sy-dl-warn">当前为 iPhone/iPad：在 Safari 点底部分享按钮 →「添加到主屏幕」，即可像 App 一样全屏打开视乐。下方仍可下载电脑版或安卓版。</div>';
    }

    var backdrop = document.createElement('div');
    backdrop.className = 'sy-dl-backdrop';
    backdrop.id = 'sy-dl-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'sy-dl-title');

    backdrop.innerHTML = [
      '<div class="sy-dl-card">',
      '  <button type="button" class="sy-dl-close" id="sy-dl-close" aria-label="关闭">✕</button>',
      '  <div class="sy-dl-hd">',
      '    <img class="sy-dl-icon" src="' + state.assetBase + 'shiyue-icon-192.png" alt="视乐图标">',
      '    <div>',
      '      <div class="sy-dl-title" id="sy-dl-title">下载视乐客户端 ' + RELEASE_VERSION + '</div>',
      '      <div class="sy-dl-sub">与线上网页实时同步 · 154 套真乐器 · 16,795 首曲库免重装</div>',
      '    </div>',
      '  </div>',
      warnHtml,
      '  <div class="sy-dl-list">',
      listHtml,
      '  </div>',
      '  <button type="button" class="sy-dl-copy" id="sy-dl-copy-link">复制下载页网址（发给朋友或电脑）</button>',
      '  <div class="sy-dl-foot">轻量联网版 · 后续新歌与界面更新打开即同步 · <a href="' + RELEASE_URL + '" target="_blank" rel="noopener">GitHub ' + RELEASE_VERSION + ' 更新说明</a></div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
    });

    var closeBtn = document.getElementById('sy-dl-close');
    if (closeBtn) closeBtn.addEventListener('click', close);

    var copyBtn = document.getElementById('sy-dl-copy-link');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var shareUrl = 'https://square-skunk-d0gab3zbhc73fea03-1558121591.tcloudbaseapp.com/shiyue/';
        copyText(shareUrl).then(function (ok) {
          copyBtn.textContent = ok ? '✓ 已复制视乐网址，可直接粘贴分享' : shareUrl;
          if (ok) copyBtn.classList.add('copied');
          setTimeout(function () {
            copyBtn.textContent = '复制下载页网址（发给朋友或电脑）';
            copyBtn.classList.remove('copied');
          }, 2200);
        });
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.isOpen) close();
    });
  }

  function open() {
    ensureMounted();
    var backdrop = document.getElementById('sy-dl-backdrop');
    if (!backdrop) return;
    backdrop.classList.add('open');
    state.isOpen = true;
  }

  function close() {
    var backdrop = document.getElementById('sy-dl-backdrop');
    if (backdrop) backdrop.classList.remove('open');
    state.isOpen = false;
  }

  function isInsideNativeApp() {
    try {
      if (global.ShiYueAndroid || global.__SY_IS_ANDROID_APP__) return true;
      var ua = (navigator && navigator.userAgent) || '';
      if (/ShiYueAndroid|ShiYueDesktop/i.test(ua)) return true;
    } catch (_) {}
    return false;
  }

  function hideDownloadTriggersIfApp() {
    if (!isInsideNativeApp()) return;
    try {
      var nodes = document.querySelectorAll('[data-open-download]');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].style.display = 'none';
      }
    } catch (_) {}
  }

  function bindTriggers() {
    hideDownloadTriggersIfApp();
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-open-download]') : null;
      if (!btn) return;
      e.preventDefault();
      open();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindTriggers);
  } else {
    bindTriggers();
  }

  global.ShiyueDownload = {
    version: RELEASE_VERSION,
    open: open,
    close: close,
    packages: PACKAGES
  };
})(window);
