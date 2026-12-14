/**
 * 《视乐（ShiYue）》黑胶唱片导出交付中心 (ShiyueVinylExport)
 * =====================================================================
 * 彻底解决手机端（尤其路演扫码场景）导出黑胶 WAV 后：
 * 1. 不知道文件下载到哪里、难以查找；
 * 2. 微信内置浏览器拦截 <a download> 导致点完没反应；
 * 3. 传统下载后 4 秒即销毁 Blob URL 无法回看、试听或发给微信好友。
 *
 * 能力矩阵：
 * - 内置原生 <audio controls> 现场立即试听刚导出的物理黑胶成品（含划痕/烤弯/唱头效果）
 * - 手机端首选「发送到微信 / 存到『文件』App」：直接调用 Web Share API Level 2 (navigator.share({ files }))
 * - 电脑端（Chrome / Edge）支持「选择保存文件夹」(window.showSaveFilePicker) 亲手挑目录
 * - 支持「下载到本地」「新页面打开查看」「一键复制文件名」与「本次导出唱片盒（最近 5 张）」
 * - 自动精准识别微信内置浏览器 / iOS Safari / Android Chrome / 华为 / 小米 / OPPO / vivo / QQ / 夸克 / 桌面端，
 *   给出逐步骤精准找文件位置指引，且严格 0 <canvas>、零外部依赖。
 *
 * 浏览器挂载：window.ShiyueVinylExport
 */
(function initShiyueVinylExport(globalScope) {
  'use strict';

  const MAX_HISTORY = 5;
  const historyList = []; // { id, filename, title, durLabel, turns, sampleRate, mb, bytes, blob, url, createdAt, autoDownloaded }
  let activeRecord = null;
  let styleInjected = false;
  let rootBackdrop = null;
  let els = null;
  let isOpen = false;
  let onCountChangeCallbacks = [];

  function detectClientEnv() {
    const ua = navigator.userAgent || '';
    const isWeChat = /MicroMessenger/i.test(ua);
    const isQQInApp = /\bQQ\//i.test(ua) && !/MQQBrowser/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isMobile = isIOS || isAndroid || /Mobile/i.test(ua);
    const isMac = !isIOS && /Mac OS X|Macintosh/i.test(ua);

    let browser = 'desktop';
    let label = isMac ? 'macOS 电脑浏览器' : 'Windows 电脑浏览器';
    let whereSteps = isMac
      ? [
          '快捷键：在浏览器中按 <strong>⌘ + Shift + J</strong>（或菜单栏「窗口 → 下载」），点击条目旁的放大镜即可在「访达」中直接定位文件。',
          '默认目录：<strong>访达 → 下载（Downloads）</strong> 文件夹，或直接点击上方「选择保存文件夹」亲手挑位置。'
        ]
      : [
          '快捷键：在浏览器中按 <strong>Ctrl + J</strong> 打开「下载内容」，点击刚导出文件下方的 <strong>「在文件夹中显示」</strong> 即可直接跳转资源管理器选中该 WAV。',
          '默认目录：<strong>此电脑 → 下载（Downloads）</strong> 文件夹，或点击上方「选择保存文件夹」直接存到桌面。'
        ];

    if (isWeChat) {
      browser = 'wechat';
      label = isIOS ? '微信内置浏览器 (iPhone)' : '微信内置浏览器 (Android)';
      whereSteps = [
        '<strong>为什么点下载没反应？</strong>微信内置浏览器出于安全策略会拦截网页直接导出本地音频文件。',
        '<strong>路演保存两步法（10 秒搞定）：</strong>点击屏幕右上角 <strong>「⋯」</strong> → 选择 <strong>「在默认浏览器打开」</strong>（Safari / 手机自带浏览器），再点「导出 WAV」即可一键 <strong>存到「文件」App 或发给微信好友</strong>！',
        '你也可以直接用上方播放器 <strong>现场试听</strong> 这张黑胶，或点下方「复制当前页面链接」粘贴到系统浏览器打开。'
      ];
    } else if (isQQInApp) {
      browser = 'qq_inapp';
      label = 'QQ 内置浏览器';
      whereSteps = [
        'QQ 内置浏览器可能会限制直接下载音频文件。',
        '请点击右上角 <strong>「⋯」→「用浏览器打开」</strong>，即可在系统浏览器中一键保存到手机或分享给好友。'
      ];
    } else if (isIOS) {
      browser = /CriOS/i.test(ua) ? 'ios_chrome' : 'ios_safari';
      label = browser === 'ios_chrome' ? 'iPhone · Chrome' : 'iPhone / iPad · Safari';
      whereSteps = browser === 'ios_chrome'
        ? [
            '<strong>最稳推荐：</strong>点上方蓝色 <strong>「存到『文件』App / 发到微信」</strong>，弹出系统菜单后点 <strong>「存储到“文件”」</strong> 或直接选 <strong>「微信」</strong> 发给自己！',
            '<strong>如果点了直接下载：</strong>打开桌面蓝色 <strong>「文件」App → 浏览 → 我的 iPhone → Chrome</strong> 文件夹即可看到此 WAV。'
          ]
        : [
            '<strong>方法 1（最快 · 就在 Safari 里）：</strong>点击地址栏旁的蓝色 <strong>「↓」下载图标 →「下载项」</strong>，点刚导出的 WAV 即可直接播放和查看！',
            '<strong>方法 2（系统「文件」App）：</strong>打开手机桌面蓝色 <strong>「文件」App → 浏览 → 我的 iPhone → 下载项</strong>（也可点上方「复制文件名」在顶部搜索栏粘贴秒定位）。',
            '<strong>强烈推荐：</strong>点上方 <strong>「存到『文件』App / 发到微信」</strong>，可直接发给微信「文件传输助手」永久留存！'
          ];
    } else if (isAndroid) {
      if (/HuaweiBrowser|HMSCore|HarmonyOS/i.test(ua)) {
        browser = 'huawei';
        label = '华为 / 荣耀浏览器';
        whereSteps = [
          '<strong>方法 1（浏览器内直达）：</strong>点底部菜单 <strong>「≡」→「下载」</strong>，点击该 WAV 文件即可直接查看或打开所在位置。',
          '<strong>方法 2（系统文件管理）：</strong>打开手机 <strong>「文件管理」→「浏览」→「内部存储」→「Download」</strong>（点上方「复制文件名」去搜索框粘贴一秒找到）。',
          '<strong>最省心：</strong>点上方 <strong>「发到微信 / 存到文件」</strong> 可直接发给微信好友或文件传输助手！'
        ];
      } else if (/MiuiBrowser|XiaoMi/i.test(ua)) {
        browser = 'xiaomi';
        label = '小米 / 红米浏览器';
        whereSteps = [
          '<strong>方法 1（浏览器内直达）：</strong>点底部 <strong>「≡」→「下载管理」</strong>，轻点刚导出的 WAV 即可播放或查看路径。',
          '<strong>方法 2（系统文件管理）：</strong>打开手机 <strong>「文件管理」→「手机」→「Download」</strong>（可复制文件名在顶部直接搜）。',
          '<strong>最省心：</strong>点上方 <strong>「发到微信 / 存到文件」</strong> 直接发给微信好友或存入云盘！'
        ];
      } else if (/HeyTapBrowser|OPPO|OnePlus|realme/i.test(ua)) {
        browser = 'oppo';
        label = 'OPPO / 一加浏览器';
        whereSteps = [
          '<strong>方法 1：</strong>点浏览器底部菜单 <strong>「≡」→「下载管理」</strong> 查看刚刚保存的黑胶文件。',
          '<strong>方法 2：</strong>打开手机 <strong>「文件管理」→「下载与接收」</strong> 或 <strong>「手机存储 → Download」</strong> 目录。'
        ];
      } else if (/VivoBrowser|vivo/i.test(ua)) {
        browser = 'vivo';
        label = 'vivo / iQOO 浏览器';
        whereSteps = [
          '<strong>方法 1：</strong>点浏览器底部菜单 <strong>「≡」→「我的下载」</strong> 即可直接找到并打开。',
          '<strong>方法 2：</strong>打开手机 <strong>「文件管理」→「下载」/「Download」</strong> 文件夹。'
        ];
      } else if (/Quark/i.test(ua)) {
        browser = 'quark';
        label = '夸克浏览器';
        whereSteps = [
          '<strong>方法 1：</strong>点右下角 <strong>「≡」→「下载」</strong> 即可直接查看刚导出的黑胶 WAV。',
          '<strong>方法 2：</strong>打开手机 <strong>「文件管理」→「Quark / Download」</strong> 文件夹。'
        ];
      } else if (/MQQBrowser/i.test(ua)) {
        browser = 'qq_browser';
        label = 'QQ 浏览器';
        whereSteps = [
          '<strong>方法 1：</strong>点底部菜单 <strong>「≡」→「我的下载」→「音频」</strong> 即可看到该 WAV 文件。',
          '<strong>方法 2：</strong>打开手机 <strong>「文件管理」→「QQBrowser / Download」</strong>。'
        ];
      } else {
        browser = /EdgA/i.test(ua) ? 'android_edge' : 'android_chrome';
        label = browser === 'android_edge' ? 'Android · Edge' : 'Android · Chrome / 系统浏览器';
        whereSteps = [
          '<strong>方法 1（最快）：</strong>下载触发时直接点击屏幕上方/下方弹出的系统横幅 <strong>「已下载 · 打开」</strong>，或点浏览器右上角 <strong>「⋮」→「下载内容」</strong> 直接查看！',
          '<strong>方法 2（系统文件管理）：</strong>打开手机 <strong>「文件管理」→「下载 (Download)」</strong> 文件夹（可点上方「复制文件名」进文件管理搜索框一秒定位）。',
          '<strong>强烈推荐：</strong>点上方 <strong>「发到微信 / 存到文件」</strong>，直接调起系统分享发给微信好友或文件传输助手！'
        ];
      }
    }

    return {
      ua,
      isWeChat,
      isQQInApp,
      isIOS,
      isAndroid,
      isMobile,
      isMac,
      browser,
      label,
      whereSteps
    };
  }

  function supportsFileShare(sampleFile) {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
      if (typeof navigator.canShare !== 'function') return false;
      const testFile = sampleFile || new File([new Uint8Array(8)], 'test.wav', { type: 'audio/wav' });
      return navigator.canShare({ files: [testFile] });
    } catch (_) {
      return false;
    }
  }

  function supportsSavePicker() {
    try {
      return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function' && window.top === window;
    } catch (_) {
      return false;
    }
  }

  function injectStyles() {
    if (styleInjected || typeof document === 'undefined') return;
    styleInjected = true;
    const style = document.createElement('style');
    style.id = 'shiyue-vinyl-export-styles';
    style.textContent = `
      .sy-vexp-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9998;
        background: rgba(15, 16, 20, 0.56);
        backdrop-filter: blur(5px);
        -webkit-backdrop-filter: blur(5px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      }
      .sy-vexp-backdrop.open { display: flex; }

      .sy-vexp-card {
        width: min(500px, 100%);
        max-height: min(88dvh, 720px);
        background: #FFFDF8;
        color: #16181F;
        border-radius: 18px;
        border: 1px solid rgba(22, 24, 31, 0.14);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        animation: syVexpIn 0.2s cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes syVexpIn {
        from { opacity: 0; transform: translateY(16px) scale(0.98); }
        to   { opacity: 1; transform: translateY(0) scale(1); }
      }

      @media (max-width: 640px) {
        .sy-vexp-backdrop {
          align-items: flex-end;
          padding: 0;
        }
        .sy-vexp-card {
          width: 100%;
          max-height: 90dvh;
          border-radius: 20px 20px 0 0;
          padding-bottom: env(safe-area-inset-bottom, 0px);
        }
      }

      .sy-vexp-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 14px 16px 12px;
        background: linear-gradient(135deg, #1A1713 0%, #2B2318 100%);
        color: #F8EFE0;
        border-bottom: 1px solid rgba(212, 169, 98, 0.28);
        flex-shrink: 0;
      }
      .sy-vexp-head-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .sy-vexp-disc-icon {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        flex-shrink: 0;
        background: radial-gradient(circle at center, #D4A962 0 22%, #191613 24% 34%, #2B251E 35% 42%, #141210 43% 65%, #2D261D 66% 72%, #12100E 73% 100%);
        border: 1.5px solid rgba(212, 169, 98, 0.65);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
      }
      .sy-vexp-title-wrap { min-width: 0; }
      .sy-vexp-title {
        font-size: 15px;
        font-weight: 800;
        line-height: 1.25;
        color: #FFF4DF;
      }
      .sy-vexp-sub {
        font-size: 11.5px;
        color: #D8C4A0;
        margin-top: 2px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .sy-vexp-close {
        width: 30px;
        height: 30px;
        border-radius: 999px;
        border: 1px solid rgba(255, 240, 212, 0.26);
        background: rgba(255, 255, 255, 0.08);
        color: #F8EFE0;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .sy-vexp-close:hover { background: rgba(255, 255, 255, 0.18); }

      .sy-vexp-body {
        padding: 14px 16px 16px;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        display: flex;
        flex-direction: column;
        gap: 11px;
      }

      .sy-vexp-banner {
        padding: 10px 12px;
        border-radius: 12px;
        font-size: 12.5px;
        line-height: 1.5;
        display: none;
      }
      .sy-vexp-banner.show { display: block; }
      .sy-vexp-banner.warn {
        background: #FFF4E5;
        border: 1px solid #F2B56B;
        color: #7D4200;
      }
      .sy-vexp-banner.ok {
        background: #EAF8F0;
        border: 1px solid #82D6AA;
        color: #0D5C36;
      }

      .sy-vexp-filebox {
        background: #F5F2EA;
        border: 1px solid rgba(22, 24, 31, 0.10);
        border-radius: 12px;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .sy-vexp-file-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .sy-vexp-filename {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12.5px;
        font-weight: 700;
        color: #16181F;
        word-break: break-all;
        line-height: 1.35;
      }
      .sy-vexp-copy-name {
        flex-shrink: 0;
        padding: 4px 9px;
        border-radius: 8px;
        border: 1px solid rgba(22, 24, 31, 0.18);
        background: #FFFFFF;
        color: #16181F;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
      }
      .sy-vexp-copy-name:hover { border-color: #1E5EFF; color: #1E5EFF; }
      .sy-vexp-meta {
        font-size: 11.5px;
        color: #5C606D;
        display: flex;
        flex-wrap: wrap;
        gap: 6px 12px;
      }
      .sy-vexp-audio {
        width: 100%;
        height: 36px;
        border-radius: 8px;
        outline: none;
      }

      .sy-vexp-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      .sy-vexp-btn {
        appearance: none;
        border-radius: 11px;
        padding: 10px 12px;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        border: 1px solid rgba(22, 24, 31, 0.16);
        background: #FFFFFF;
        color: #16181F;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        line-height: 1.25;
        text-align: center;
        transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
      }
      .sy-vexp-btn:active { transform: scale(0.98); }
      .sy-vexp-btn.primary {
        grid-column: 1 / -1;
        background: linear-gradient(135deg, #1E5EFF 0%, #1746C4 100%);
        border-color: #1746C4;
        color: #FFFFFF;
        padding: 12px 14px;
        font-size: 14px;
        box-shadow: 0 6px 16px rgba(30, 94, 255, 0.24);
      }
      .sy-vexp-btn.primary:hover { filter: brightness(1.05); }
      .sy-vexp-btn.gold {
        background: #FFF7E8;
        border-color: rgba(186, 128, 36, 0.45);
        color: #7A4B00;
      }
      .sy-vexp-btn.gold:hover { background: #FFEFD1; }
      .sy-vexp-btn.hidden { display: none; }

      .sy-vexp-guide {
        background: #F7F8FC;
        border: 1px solid rgba(30, 94, 255, 0.18);
        border-radius: 12px;
        padding: 11px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .sy-vexp-guide.pulse {
        border-color: #1E5EFF;
        box-shadow: 0 0 0 3px rgba(30, 94, 255, 0.12);
      }
      .sy-vexp-guide-hd {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 800;
        color: #173F9C;
      }
      .sy-vexp-device-pill {
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(30, 94, 255, 0.12);
        color: #1E5EFF;
        white-space: nowrap;
      }
      .sy-vexp-steps {
        margin: 0;
        padding-left: 17px;
        font-size: 12px;
        line-height: 1.55;
        color: #343844;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .sy-vexp-history {
        border-top: 1px dashed rgba(22, 24, 31, 0.14);
        padding-top: 9px;
        display: none;
        flex-direction: column;
        gap: 6px;
      }
      .sy-vexp-history.show { display: flex; }
      .sy-vexp-hist-hd {
        font-size: 11.5px;
        font-weight: 700;
        color: #5C606D;
      }
      .sy-vexp-hist-list {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .sy-vexp-hist-chip {
        padding: 4px 9px;
        border-radius: 999px;
        border: 1px solid rgba(22, 24, 31, 0.15);
        background: #FFFFFF;
        color: #343844;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sy-vexp-hist-chip.active {
        background: #16181F;
        border-color: #16181F;
        color: #FFFFFF;
      }

      .sy-vexp-feedback {
        font-size: 11.5px;
        color: #0E7C54;
        font-weight: 700;
        min-height: 16px;
      }
    `;
    document.head.appendChild(style);
  }

  function setFeedback(text, isWarn) {
    if (!els || !els.feedback) return;
    els.feedback.textContent = text || '';
    els.feedback.style.color = isWarn ? '#A65400' : '#0E7C54';
  }

  function copyText(str, okMsg) {
    if (!str) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(() => {
        setFeedback(okMsg, false);
      }).catch(() => {
        fallbackCopy(str, okMsg);
      });
    } else {
      fallbackCopy(str, okMsg);
    }
  }

  function fallbackCopy(str, okMsg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setFeedback(okMsg, false);
    } catch (_) {
      window.prompt('请长按复制：', str);
    }
  }

  function triggerBlobDownload(rec) {
    if (!rec || !rec.url) return false;
    const a = document.createElement('a');
    a.href = rec.url;
    a.download = rec.filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  async function handleShareFile(rec) {
    if (!rec || !rec.blob) return;
    try {
      const file = new File([rec.blob], rec.filename, { type: 'audio/wav' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `视乐黑胶 · ${rec.title || '定制唱片'}`,
          text: `我在《视乐》压制了一张实体黑胶唱片（${rec.durLabel || ''}），发给你听听！`
        });
        setFeedback('✓ 已完成系统分享 / 保存！', false);
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        setFeedback('已取消系统分享，可随时再次点击保存。', false);
        return;
      }
    }
    // 兜底：若当前设备不支持直接分享文件，回退为传统下载 + 高亮指路
    triggerBlobDownload(rec);
    highlightGuide('当前浏览器不支持文件直传，已改为直接下载，请按下方步骤找到文件！');
  }

  async function handleSavePicker(rec) {
    if (!rec || !rec.blob || !supportsSavePicker()) return;
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: rec.filename,
        types: [{
          description: 'WAV 无损黑胶音频',
          accept: { 'audio/wav': ['.wav'] }
        }]
      });
      const writable = await handle.createWritable();
      await writable.write(rec.blob);
      await writable.close();
      const savedName = handle.name || rec.filename;
      setFeedback(`✓ 已直接保存到你选定的文件夹：${savedName}`, false);
      if (els && els.banner) {
        els.banner.className = 'sy-vexp-banner ok show';
        els.banner.innerHTML = `<strong>保存成功！</strong>已将 <code>${savedName}</code> 写入你刚才亲手选择的文件夹，直接打开该目录即可播放。`;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        setFeedback('已取消选择文件夹，可随时重试或点「快速下载」。', false);
      } else {
        triggerBlobDownload(rec);
        highlightGuide('已切换为浏览器标准下载，请按下方路径查看文件。');
      }
    }
  }

  function handleOpenInNewTab(rec) {
    if (!rec || !rec.url) return;
    const win = window.open(rec.url, '_blank', 'noopener');
    if (win) {
      setFeedback('✓ 已在新页面打开 WAV 音频，可在新页面播放或通过右上角菜单另存！', false);
    } else {
      // 某些手机浏览器阻止弹窗时，创建可见链接点击
      const a = document.createElement('a');
      a.href = rec.url;
      a.target = '_blank';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setFeedback('✓ 已尝试打开音频文件预览页。', false);
    }
  }

  function highlightGuide(msg) {
    setFeedback(msg || '✓ 已触发下载，请按下方步骤直接查看刚刚保存的 WAV！', false);
    if (els && els.guide) {
      els.guide.classList.remove('pulse');
      void els.guide.offsetWidth;
      els.guide.classList.add('pulse');
      try { els.guide.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
    }
  }

  function ensureDOM() {
    if (rootBackdrop) return;
    injectStyles();

    const bd = document.createElement('div');
    bd.className = 'sy-vexp-backdrop';
    bd.id = 'shiyue-vinyl-export-backdrop';
    bd.setAttribute('role', 'dialog');
    bd.setAttribute('aria-modal', 'true');
    bd.setAttribute('aria-labelledby', 'sy-vexp-title');

    bd.innerHTML = `
      <div class="sy-vexp-card">
        <div class="sy-vexp-head">
          <div class="sy-vexp-head-left">
            <div class="sy-vexp-disc-icon" aria-hidden="true"></div>
            <div class="sy-vexp-title-wrap">
              <div class="sy-vexp-title" id="sy-vexp-title">黑胶母带已生成 · 收好你的唱片</div>
              <div class="sy-vexp-sub" id="sy-vexp-sub">物理微沟槽 16-bit WAV</div>
            </div>
          </div>
          <button type="button" class="sy-vexp-close" id="sy-vexp-close" aria-label="关闭导出窗口">✕</button>
        </div>

        <div class="sy-vexp-body">
          <div class="sy-vexp-banner" id="sy-vexp-banner"></div>

          <div class="sy-vexp-filebox">
            <div class="sy-vexp-file-top">
              <div class="sy-vexp-filename" id="sy-vexp-filename">视乐黑胶.wav</div>
              <button type="button" class="sy-vexp-copy-name" id="sy-vexp-copy-name">复制文件名</button>
            </div>
            <div class="sy-vexp-meta" id="sy-vexp-meta"></div>
            <audio class="sy-vexp-audio" id="sy-vexp-audio" controls preload="metadata"></audio>
          </div>

          <div class="sy-vexp-actions">
            <button type="button" class="sy-vexp-btn primary hidden" id="sy-vexp-btn-share">📤 发送到微信 / 存到「文件」App（推荐）</button>
            <button type="button" class="sy-vexp-btn primary hidden" id="sy-vexp-btn-picker">📁 选择保存文件夹（直接知道在哪）</button>
            <button type="button" class="sy-vexp-btn gold" id="sy-vexp-btn-download">↓ 下载到手机 / 电脑</button>
            <button type="button" class="sy-vexp-btn" id="sy-vexp-btn-open">🔗 新页面打开音频</button>
            <button type="button" class="sy-vexp-btn primary hidden" id="sy-vexp-btn-copyurl">📋 复制本页链接去系统浏览器打开</button>
          </div>

          <div class="sy-vexp-feedback" id="sy-vexp-feedback"></div>

          <div class="sy-vexp-guide" id="sy-vexp-guide">
            <div class="sy-vexp-guide-hd">
              <span>📍 下载的文件在哪里？怎么打开？</span>
              <span class="sy-vexp-device-pill" id="sy-vexp-device-pill">自动识别中</span>
            </div>
            <ol class="sy-vexp-steps" id="sy-vexp-steps"></ol>
          </div>

          <div class="sy-vexp-history" id="sy-vexp-history">
            <div class="sy-vexp-hist-hd">🎧 本次已导出的黑胶唱片盒（点击随时切换试听或重存）</div>
            <div class="sy-vexp-hist-list" id="sy-vexp-hist-list"></div>
          </div>

          <div style="padding-top:6px;border-top:1px dashed #E4DCC9;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;color:#6E6658;">
            <span>有改进建议或想点新歌？</span>
            <button type="button" id="sy-vexp-open-comm" style="border:1px solid rgba(167,130,59,.48);background:#FAF4E6;color:#5B4316;font-weight:700;font-size:12px;padding:5px 10px;border-radius:8px;cursor:pointer;">💬 填建议表 / 进 QQ 群 1140338577 →</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(bd);
    rootBackdrop = bd;
    els = {
      title: bd.querySelector('#sy-vexp-title'),
      sub: bd.querySelector('#sy-vexp-sub'),
      close: bd.querySelector('#sy-vexp-close'),
      banner: bd.querySelector('#sy-vexp-banner'),
      filename: bd.querySelector('#sy-vexp-filename'),
      copyName: bd.querySelector('#sy-vexp-copy-name'),
      meta: bd.querySelector('#sy-vexp-meta'),
      audio: bd.querySelector('#sy-vexp-audio'),
      btnShare: bd.querySelector('#sy-vexp-btn-share'),
      btnPicker: bd.querySelector('#sy-vexp-btn-picker'),
      btnDownload: bd.querySelector('#sy-vexp-btn-download'),
      btnOpen: bd.querySelector('#sy-vexp-btn-open'),
      btnCopyUrl: bd.querySelector('#sy-vexp-btn-copyurl'),
      feedback: bd.querySelector('#sy-vexp-feedback'),
      guide: bd.querySelector('#sy-vexp-guide'),
      devicePill: bd.querySelector('#sy-vexp-device-pill'),
      steps: bd.querySelector('#sy-vexp-steps'),
      historyWrap: bd.querySelector('#sy-vexp-history'),
      histList: bd.querySelector('#sy-vexp-hist-list')
    };

    els.close.addEventListener('click', () => closeModal());
    const openCommBtn = bd.querySelector('#sy-vexp-open-comm');
    if (openCommBtn) {
      openCommBtn.addEventListener('click', () => {
        closeModal();
        if (window.ShiyueCommunity && typeof window.ShiyueCommunity.open === 'function') {
          window.ShiyueCommunity.open();
        }
      });
    }
    bd.addEventListener('click', (e) => {
      if (e.target === bd) closeModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) closeModal();
    });

    els.copyName.addEventListener('click', () => {
      if (!activeRecord) return;
      copyText(activeRecord.filename, `✓ 已复制「${activeRecord.filename}」，可在手机文件管理顶部直接搜索！`);
    });

    els.btnShare.addEventListener('click', () => {
      if (activeRecord) handleShareFile(activeRecord);
    });

    els.btnPicker.addEventListener('click', () => {
      if (activeRecord) handleSavePicker(activeRecord);
    });

    els.btnDownload.addEventListener('click', () => {
      if (!activeRecord) return;
      const env = detectClientEnv();
      if (env.isWeChat || env.isQQInApp) {
        highlightGuide('微信/QQ 内置浏览器会拦截下载，请点右上角「⋯」→「在浏览器打开」后一键保存！');
        return;
      }
      triggerBlobDownload(activeRecord);
      activeRecord.autoDownloaded = true;
      if (els.banner) {
        els.banner.className = 'sy-vexp-banner ok show';
        els.banner.innerHTML = env.isIOS
          ? `<strong>✓ 已向 Safari 发起下载！</strong>点浏览器地址栏旁的蓝色 <strong>「↓」</strong> 或去桌面 <strong>「文件」App → 下载项</strong> 即可打开 <code>${activeRecord.filename}</code>。`
          : (env.isAndroid
              ? `<strong>✓ 已开始下载到手机！</strong>直接点屏幕弹出的系统通知 <strong>「打开」</strong>，或按下方步骤去 <strong>「下载内容 / Download」</strong> 查看。`
              : `<strong>✓ 已开始下载！</strong>按 <strong>${env.isMac ? '⌘ + Shift + J' : 'Ctrl + J'}</strong> 可立即点「在文件夹中显示」直达文件。`);
      }
      highlightGuide('✓ 已再次触发下载，请按下方路径直接查看文件！');
    });

    els.btnOpen.addEventListener('click', () => {
      if (activeRecord) handleOpenInNewTab(activeRecord);
    });

    els.btnCopyUrl.addEventListener('click', () => {
      copyText(window.location.href, '✓ 已复制当前《视乐》链接！请打开 Safari / 手机自带浏览器粘贴访问即可保存黑胶。');
    });
  }

  function renderActiveRecord() {
    if (!activeRecord || !els) return;
    const rec = activeRecord;
    const env = detectClientEnv();
    const canShare = !env.isWeChat && !env.isQQInApp && supportsFileShare();
    const canPick = !env.isMobile && supportsSavePicker();

    els.title.textContent = rec.title ? `黑胶已导出 · 《${rec.title}》` : '黑胶母带已生成 · 收好你的唱片';
    els.sub.textContent = `${rec.durLabel || ''} · ${rec.turns ? rec.turns + ' 圈密纹 LP · ' : ''}${rec.mb} MB 无损 WAV`;
    els.filename.textContent = rec.filename;
    els.meta.innerHTML = `
      <span>时长 ${rec.durLabel || '--:--'}</span>
      <span>大小 ${rec.mb} MB</span>
      <span>采样率 ${rec.sampleRate ? (rec.sampleRate / 1000).toFixed(1) + ' kHz' : '44.1 kHz'} · 16-bit WAV</span>
    `;

    if (els.audio.src !== rec.url) {
      els.audio.src = rec.url;
    }

    // 按钮优先级编排：按端展现最省心的第一行动按钮
    els.btnShare.classList.toggle('hidden', !canShare);
    els.btnPicker.classList.toggle('hidden', canShare || !canPick);
    els.btnCopyUrl.classList.toggle('hidden', !(env.isWeChat || env.isQQInApp));

    if (env.isWeChat || env.isQQInApp) {
      els.btnDownload.classList.add('hidden');
      els.btnOpen.style.gridColumn = '1 / -1';
      els.banner.className = 'sy-vexp-banner warn show';
      els.banner.innerHTML = '<strong>路演保存提醒：</strong>你正在微信/QQ 内置浏览器中，系统会拦截直接下载文件。请点右上角 <strong>「⋯」→「在浏览器打开」</strong> 即可一键存到手机或发给微信好友；下方播放器可先 <strong>立即试听</strong>！';
    } else {
      els.btnDownload.classList.remove('hidden');
      els.btnOpen.style.gridColumn = '';
      els.btnDownload.textContent = env.isMobile ? '↓ 直接下载到手机' : '↓ 快速下载到“下载”目录';
      if (rec.autoDownloaded) {
        els.banner.className = 'sy-vexp-banner ok show';
        els.banner.innerHTML = env.isIOS
          ? `<strong>✓ 已向浏览器发起下载！</strong>点击地址栏 <strong>「↓」</strong> 或桌面 <strong>「文件」App → 下载项</strong> 查看；也可点下方蓝色按钮直接 <strong>发给微信 / 存到「文件」</strong>！`
          : (env.isAndroid
              ? `<strong>✓ 已开始下载到手机！</strong>直接点屏幕系统提示 <strong>「打开」</strong>，或点下方蓝色按钮 <strong>直接发给微信 / 存到文件</strong>！`
              : `<strong>✓ 已开始下载到默认“下载”目录！</strong>按 <strong>${env.isMac ? '⌘ + Shift + J' : 'Ctrl + J'}</strong> 可立即点「在文件夹中显示」，或点下方蓝色按钮另选文件夹保存。`);
      } else {
        els.banner.className = 'sy-vexp-banner';
        els.banner.textContent = '';
      }
    }

    els.devicePill.textContent = env.label;
    els.steps.innerHTML = env.whereSteps.map((s) => `<li>${s}</li>`).join('');
    setFeedback('', false);

    // 渲染唱片盒历史列表
    if (historyList.length > 1) {
      els.historyWrap.classList.add('show');
      els.histList.innerHTML = '';
      historyList.forEach((item) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'sy-vexp-hist-chip' + (item.id === rec.id ? ' active' : '');
        chip.textContent = `${item.title || item.filename} (${item.mb}MB)`;
        chip.addEventListener('click', () => {
          activeRecord = item;
          renderActiveRecord();
        });
        els.histList.appendChild(chip);
      });
    } else {
      els.historyWrap.classList.remove('show');
    }
  }

  function notifyCountListeners() {
    const count = historyList.length;
    onCountChangeCallbacks.forEach((fn) => {
      try { fn(count, activeRecord); } catch (_) {}
    });
  }

  function closeModal() {
    isOpen = false;
    if (els && els.audio) {
      try { els.audio.pause(); } catch (_) {}
    }
    if (rootBackdrop) rootBackdrop.classList.remove('open');
  }

  function presentExport(payload) {
    if (!payload || !payload.wavBuffer) return null;
    ensureDOM();

    const buf = payload.wavBuffer instanceof ArrayBuffer
      ? payload.wavBuffer
      : (payload.wavBuffer.buffer ? payload.wavBuffer.buffer : null);
    if (!buf || buf.byteLength < 44) return null;

    const blob = new Blob([buf], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const bytes = buf.byteLength;
    const mb = (bytes / (1024 * 1024)).toFixed(1);
    const rec = {
      id: 'vexp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      filename: payload.filename || `视乐黑胶_${Date.now()}.wav`,
      title: payload.title || '视乐黑胶母带',
      durLabel: payload.durLabel || '',
      turns: Number(payload.turns) || 0,
      sampleRate: Number(payload.sampleRate) || 44100,
      bytes,
      mb,
      blob,
      url,
      createdAt: Date.now(),
      autoDownloaded: false
    };

    historyList.unshift(rec);
    while (historyList.length > MAX_HISTORY) {
      const removed = historyList.pop();
      try { URL.revokeObjectURL(removed.url); } catch (_) {}
    }

    const env = detectClientEnv();
    // 非微信/QQ 内置浏览器时，顺手自动触发一次标准下载（保留熟悉直觉），同时展示交付抽屉解决“找不到去哪了”与“发微信/存文件App”
    if (payload.autoDownload !== false && !env.isWeChat && !env.isQQInApp) {
      triggerBlobDownload(rec);
      rec.autoDownloaded = true;
    }

    activeRecord = rec;
    renderActiveRecord();
    isOpen = true;
    rootBackdrop.classList.add('open');
    notifyCountListeners();
    return rec;
  }

  function reopenLast() {
    if (!historyList.length) return false;
    ensureDOM();
    if (!activeRecord) activeRecord = historyList[0];
    renderActiveRecord();
    isOpen = true;
    rootBackdrop.classList.add('open');
    return true;
  }

  function onHistoryChange(cb) {
    if (typeof cb === 'function') onCountChangeCallbacks.push(cb);
  }

  const ShiyueVinylExport = {
    presentExport,
    reopenLast,
    close: closeModal,
    getHistoryCount: () => historyList.length,
    getActiveRecord: () => activeRecord,
    onHistoryChange,
    detectClientEnv
  };

  globalScope.ShiyueVinylExport = ShiyueVinylExport;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShiyueVinylExport;
  }
})(typeof window !== 'undefined' ? window : globalThis);
