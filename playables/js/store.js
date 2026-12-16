/* 設定與紀錄（YouTube Playables 雲端存檔；本機開啟時只存記憶體）。
 * 存檔為版本化 JSON：{ version: 1, data: {...} }；解析失敗或格式異常時回到預設值，
 * 也相容舊版未包裝的物件格式。語言不寫入存檔（由 Playables SDK 提供）。 */
const bridge = window.PlayablesBridge;
const SAVE_VERSION = 1;
export const DEFAULTS = { music: true, musicVol: 50, sfx: true, sfxVol: 80, vibrate: true, reduceMotion: false, guide: true, demoSeen: false, setup: null, nick: '', best: {}, played: 0, stats: {}, ach: {} };
let data = { ...DEFAULTS, best: {}, stats: {}, ach: {} };
let initPromise = null;
let dirtyBeforeInit = false;
const subs = new Set();

function numObj(v) {
  const out = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, val] of Object.entries(v)) if (Number.isFinite(Number(val))) out[k] = Number(val);
  }
  return out;
}
function normalize(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : raw)
    : {};
  const out = { ...DEFAULTS, best: {}, stats: {}, ach: {} };
  for (const k of ['music', 'sfx', 'vibrate', 'reduceMotion', 'guide', 'demoSeen']) {
    if (typeof source[k] === 'boolean') out[k] = source[k];
  }
  for (const k of ['musicVol', 'sfxVol']) {
    if (Number.isFinite(Number(source[k]))) out[k] = Math.max(0, Math.min(100, Number(source[k])));
  }
  if (source.setup && typeof source.setup === 'object' && !Array.isArray(source.setup)) out.setup = source.setup;
  if (typeof source.nick === 'string') out.nick = source.nick.slice(0, 12);
  out.best = numObj(source.best);
  out.stats = numObj(source.stats);
  if (source.ach && typeof source.ach === 'object' && !Array.isArray(source.ach)) out.ach = { ...source.ach };
  if (Number.isFinite(Number(source.played))) out.played = Math.max(0, Math.floor(Number(source.played)));
  return out;
}
function serialized() {
  return JSON.stringify({ version: SAVE_VERSION, data });
}
function save() {
  if (!initPromise) dirtyBeforeInit = true;
  bridge.queueSaveData(serialized());
}

/** 主畫面 render 前必須 await，確保 loadData 完成後才可能 saveData。 */
export function initStore() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const text = await bridge.loadSaveData();
    let raw = null;
    if (text) {
      try { raw = JSON.parse(text); } catch (e) { raw = null; }
    }
    if (!dirtyBeforeInit) data = normalize(raw);
    else save();
    subs.forEach((f) => f(data));
    return data;
  })();
  return initPromise;
}

export const store = {
  get: () => data,
  init: initStore,
  set(patch) { const { lang, language, ...rest } = patch || {}; data = { ...data, ...rest }; save(); subs.forEach((f) => f(data)); },
  reset() { const keep = { best: data.best, played: data.played, nick: data.nick, stats: data.stats, ach: data.ach }; data = { ...DEFAULTS, ...keep }; save(); subs.forEach((f) => f(data)); },
  flush() { save(); return bridge.flushSaveData(); },
  /** 最高紀錄：一般形狀沿用舊的難度鍵，其他形狀模式各自獨立（形狀不同，層數不能直接比） */
  key(diff, shapes) { return shapes === 'fixed' || shapes === 'every' ? `${diff}:${shapes}` : diff; },
  best(diff, shapes) { return data.best[this.key(diff, shapes)] || 0; },
  setBest(diff, v, shapes) { const k = this.key(diff, shapes); if (v > (data.best[k] || 0)) { this.set({ best: { ...data.best, [k]: v } }); return true; } return false; },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
};
