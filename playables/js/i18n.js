/* 多語系核心（繁體中文 zh-Hant／簡體中文 zh-Hans／English en）。
 * Playables 版語言由 SDK getLanguage() 決定，不寫入雲端存檔；手動切換只在本次工作階段有效。
 * 本機開啟（非 Playables 環境）時退回瀏覽器語言，再退回繁體中文。
 *
 * 字典以「繁體中文原文」當 key：t('開始') 在繁中直接回傳原文；
 * 其他語言查 locales.js（en）與 locales-hans.js（zh-Hans），查不到就退回原文，不會顯示 key 代碼。
 * 含變數的字串用 {名稱}：t('最高蓋到 {peak} 層', { peak: 12 })。
 */
import { EN } from './locales.js';
import { HANS } from './locales-hans.js';

export const SUPPORTED = ['zh-Hant', 'zh-Hans', 'en'];
export const LANG_NAMES = { 'zh-Hant': '繁體中文', 'zh-Hans': '简体中文', en: 'English' };
/* 網頁標題與說明 */
export const META_TITLE = "疊疊高樓";
export const META_DESC = "操作吊車疊高樓層，掌握重心、風勢與太空無重力；可單人挑戰或對電腦輪流。";
const DEFAULT = 'zh-Hant';
const dicts = { 'zh-Hant': {}, 'zh-Hans': HANS, en: EN };

function normalize(v) {
  if (!v) return null;
  v = String(v).toLowerCase().replace(/_/g, '-');
  if (v === 'en' || v.startsWith('en-')) return 'en';
  if (v.startsWith('zh')) return /^zh-(hans|cn|sg)/.test(v) ? 'zh-Hans' : 'zh-Hant';
  return null;
}
function initialLang() {
  const bridge = window.PlayablesBridge;
  const fromSdk = bridge ? normalize(bridge.getLanguage()) : null;
  if (fromSdk) return fromSdk;
  if (bridge && bridge.inPlayables()) return DEFAULT;
  return normalize(navigator.language) || DEFAULT;
}

let lang = initialLang();
const listeners = [];

/* 變數與英文單複數：{n} 取代為數值；{n|floor|floors} 依 n 是否為 1 選單數／複數（只用於英文字典） */
function fill(text, params) {
  if (!params) return text;
  return text
    .replace(/\{(\w+)\|([^|}]*)\|([^|}]*)\}/g, (m, k, one, many) => (params[k] == null ? many : Number(params[k]) === 1 ? one : many))
    .replace(/\{(\w+)\}/g, (m, k) => (params[k] == null ? m : String(params[k])));
}
export function t(key, params) {
  const d = dicts[lang];
  let v = d && Object.prototype.hasOwnProperty.call(d, key) ? d[key] : undefined;
  if (v === undefined) v = key.includes('|') ? key.split('|')[0] : key; /* 「原文|標記」：同一原文在不同位置需要不同譯文時，用標記區分 */
  return fill(v, params);
}

export function getLang() { return lang; }
export function onLangChange(fn) { listeners.push(fn); }

/* 套用到靜態頁面（標題、說明、<html lang>） */
export function applyDocument() {
  document.documentElement.lang = lang;
  document.documentElement.dataset.lang = lang;
  document.title = t(META_TITLE);
  const d = document.querySelector('meta[name="description"]');
  if (d) d.setAttribute('content', t(META_DESC));
}

export function setLang(next) {
  next = normalize(next) || DEFAULT;
  if (next === lang) return lang;
  lang = next;
  applyDocument();
  listeners.slice().forEach((fn) => { try { fn(lang); } catch (e) { console.error(e); } });
  document.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang } }));
  return lang;
}

const api = { SUPPORTED, LANG_NAMES, t, get lang() { return lang; }, setLang, onChange: onLangChange };
window.I18N = api;
applyDocument();
export default api;
