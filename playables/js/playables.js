/* ===== playables.js — YouTube Playables SDK bridge =====
 * 必須在所有遊戲程式之前載入（index.html 中緊接官方 SDK 之後）。
 * Playables 環境只透過 ytgame 存檔；本機開啟時使用記憶體 fallback，
 * 不使用任何瀏覽器持久化儲存，避免與 Playables 審查要求混淆。
 */
(function (root) {
  'use strict';
  var sdk = function () { return root.ytgame; };
  function inPlayables() {
    var api = sdk();
    return !!api && api.IN_PLAYABLES_ENV !== false;
  }
  function call(fn) {
    try { return fn(); } catch (err) { console.warn('Playables SDK call failed', err); return undefined; }
  }

  var firstFrameSent = false;
  var firstFramePromise = null;
  var gameReadySent = false;
  var gameReadyQueued = false;
  var paused = false;
  var pauseStartedAt = 0;
  var audioEnabled = true;
  var loadCompleted = false;
  var loadPromise = null;
  var memorySave = '';
  var pendingSave = null;
  var saveTimer = 0;
  var saveChain = Promise.resolve();
  var pauseHandlers = [];
  var resumeHandlers = [];
  var audioHandlers = [];
  var callbacksRegistered = false;

  function registerCallbacks() {
    if (callbacksRegistered || !inPlayables()) return;
    callbacksRegistered = true;
    var api = sdk();
    audioEnabled = call(function () { return api.system.isAudioEnabled(); }) !== false;
    call(function () {
      api.system.onPause(function () {
        if (paused) return;
        paused = true;
        pauseStartedAt = Date.now();
        pauseHandlers.slice().forEach(function (h) { call(h); });
        void flushSaveData();
      });
    });
    call(function () {
      api.system.onResume(function () {
        if (!paused) return;
        paused = false;
        var elapsed = Math.max(0, Date.now() - pauseStartedAt);
        resumeHandlers.slice().forEach(function (h) { call(function () { h(elapsed); }); });
        if (gameReadyQueued) { gameReadyQueued = false; gameReady(); }
      });
    });
    call(function () {
      api.system.onAudioEnabledChange(function (enabled) {
        audioEnabled = !!enabled;
        audioHandlers.slice().forEach(function (h) { call(function () { h(audioEnabled); }); });
      });
    });
  }

  function init(handlers) {
    handlers = handlers || {};
    if (handlers.onPause) pauseHandlers.push(handlers.onPause);
    if (handlers.onResume) resumeHandlers.push(handlers.onResume);
    if (handlers.onAudioEnabledChange) audioHandlers.push(handlers.onAudioEnabledChange);
    registerCallbacks();
  }

  /* 載入畫面已在 DOM 中；等瀏覽器畫出這一幀（或逾時保底）後才通知，
   * loadData 會等這個 promise，確保 firstFrameReady → loadData 順序。 */
  function firstFrameReady() {
    if (firstFramePromise) return firstFramePromise;
    firstFramePromise = new Promise(function (resolve) {
      var done = false;
      var send = function () {
        if (done) return;
        done = true;
        if (!firstFrameSent) {
          firstFrameSent = true;
          if (inPlayables()) call(function () { sdk().game.firstFrameReady(); });
        }
        resolve();
      };
      if (typeof root.requestAnimationFrame === 'function') root.requestAnimationFrame(send);
      setTimeout(send, 500);
    });
    return firstFramePromise;
  }

  function gameReady() {
    if (gameReadySent) return;
    if (paused) { gameReadyQueued = true; return; }
    gameReadySent = true;
    if (inPlayables()) call(function () { sdk().game.gameReady(); });
  }

  function isPaused() { return paused; }
  function isAudioEnabled() { return audioEnabled && !paused; }
  function getLanguage() {
    if (!inPlayables()) return '';
    var value = call(function () { return sdk().system.getLanguage(); });
    return typeof value === 'string' ? value : '';
  }

  /* 必須完成 loadData 後，saveData 才會送出；load 前排入的存檔會保留最新一份。 */
  function loadSaveData() {
    if (loadPromise) return loadPromise;
    loadPromise = (async function () {
      await firstFrameReady();
      var value = '';
      if (inPlayables()) {
        try { value = await sdk().game.loadData(); }
        catch (err) { console.warn('Playables loadData failed; using defaults', err); value = ''; }
      } else {
        value = memorySave;
      }
      loadCompleted = true;
      if (pendingSave != null) scheduleSave(0);
      return typeof value === 'string' ? value : '';
    })();
    return loadPromise;
  }

  function scheduleSave(delay) {
    if (delay == null) delay = 250;
    if (!loadCompleted || pendingSave == null) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = 0; void flushSaveData(); }, delay);
  }

  /* 連續呼叫只保留最新一份（節流合併）。 */
  function queueSaveData(serialized) {
    pendingSave = String(serialized == null ? '' : serialized);
    scheduleSave();
  }

  function flushSaveData() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (!loadCompleted || pendingSave == null) return saveChain;
    var value = pendingSave;
    pendingSave = null;
    saveChain = saveChain.then(async function () {
      if (inPlayables()) {
        try { await sdk().game.saveData(value); }
        catch (err) { console.warn('Playables saveData failed', err); }
      } else {
        memorySave = value;
      }
    });
    return saveChain;
  }

  root.PlayablesBridge = {
    init: init,
    inPlayables: inPlayables,
    firstFrameReady: firstFrameReady,
    gameReady: gameReady,
    isPaused: isPaused,
    isAudioEnabled: isAudioEnabled,
    getLanguage: getLanguage,
    loadSaveData: loadSaveData,
    queueSaveData: queueSaveData,
    flushSaveData: flushSaveData,
  };

  /* 盡早註冊 pause/resume/audio callback 並送出 firstFrameReady，
   * 不等遊戲模組（Three.js 等）載入完成。 */
  registerCallbacks();
  void firstFrameReady();
})(typeof window !== 'undefined' ? window : globalThis);
