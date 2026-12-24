/* ============================================================================
 * 视乐（ShiYue）· 个人音乐记忆库（收藏 ♡ + 最近播放 + 上次曲目记忆）
 * 双端（桌面 / 手机 / 客户端）共享，严格 0 <canvas>，纯 localStorage 零后端依赖
 * 全局挂载：window.ShiyueUserLibrary
 * ============================================================================ */
(function (global) {
  'use strict';

  var KEY_FAVS = 'shiyue_user_favorites_v1';
  var KEY_RECENTS = 'shiyue_user_recents_v1';
  var KEY_LAST = 'shiyue_user_last_track_v1';
  var MAX_FAVS = 200;
  var MAX_RECENTS = 30;
  var listeners = [];

  function safeRead(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (_) {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function sanitizeTrack(track) {
    if (!track || !track.id) return null;
    return {
      id: String(track.id),
      title: String(track.title || '未命名曲目'),
      artist: String(track.artist || ''),
      cat: String(track.cat || ''),
      catName: String(track.catName || ''),
      dur: Number(track.dur) || 0,
      bpm: Number(track.bpm) || 120,
      inst: String(track.inst || ''),
      packUrl: String(track.packUrl || ''),
      packEncoding: String(track.packEncoding || 'gzip'),
      off: Number(track.off) || 0,
      len: Number(track.len) || 0,
      ts: Date.now()
    };
  }

  function emitChange() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](); } catch (_) {}
    }
  }

  function getFavorites() {
    var arr = safeRead(KEY_FAVS, []);
    return Array.isArray(arr) ? arr : [];
  }

  function isFavorite(trackId) {
    if (!trackId) return false;
    var id = String(trackId);
    var list = getFavorites();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return true;
    }
    return false;
  }

  function toggleFavorite(track) {
    var clean = sanitizeTrack(track);
    if (!clean) return false;
    var list = getFavorites();
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === clean.id) { idx = i; break; }
    }
    var added = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.unshift(clean);
      if (list.length > MAX_FAVS) list.length = MAX_FAVS;
      added = true;
    }
    safeWrite(KEY_FAVS, list);
    emitChange();
    return added;
  }

  function getRecents() {
    var arr = safeRead(KEY_RECENTS, []);
    return Array.isArray(arr) ? arr : [];
  }

  function recordRecent(track) {
    var clean = sanitizeTrack(track);
    if (!clean) return;
    var list = getRecents().filter(function (x) { return x && x.id !== clean.id; });
    list.unshift(clean);
    if (list.length > MAX_RECENTS) list.length = MAX_RECENTS;
    safeWrite(KEY_RECENTS, list);
    safeWrite(KEY_LAST, { kind: 'cloud', id: clean.id, track: clean, ts: Date.now() });
    emitChange();
  }

  function getLastTrack() {
    var obj = safeRead(KEY_LAST, null);
    if (!obj || !obj.track || !obj.track.id) return null;
    return obj;
  }

  function filterList(list, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(function (t) {
      var hay = ((t.title || '') + ' ' + (t.artist || '') + ' ' + (t.inst || '')).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function () {
      var i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  global.ShiyueUserLibrary = {
    getFavorites: getFavorites,
    isFavorite: isFavorite,
    toggleFavorite: toggleFavorite,
    getRecents: getRecents,
    recordRecent: recordRecent,
    getLastTrack: getLastTrack,
    filterList: filterList,
    onChange: onChange
  };
})(window);
