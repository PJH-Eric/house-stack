/* 疊疊高樓 — 主程式：路由、首頁、開局設定、教學、設定彈窗（Playables 單機版）。 */
import { LangButton } from './langmenu.js';
import { t, onLangChange } from './i18n.js';
import { h, icon, Btn, IconBtn, Toggle, Slider, Stepper, Select, TextField, ScrollArea, Modal, Badge, Hearts, KeyCap } from './ui.js';
import { Board, webglSupported } from './art.js';
import * as A from './audio.js';
import { store } from './store.js';
import { normalize, ACHIEVEMENTS, unlockedIds } from './records.js';
import { app, ACH_TEXT, DIFF_KEYS, DIFF_OPTS, DIFF_DESC, AI_OPTS, diffLabel, ensureNick, nick, reduceMotion } from './core.js';
import { GameScreen } from './game.js';

const R = window.HouseRules;
const bridge = window.PlayablesBridge;
const rootEl = document.getElementById('app');
let cur = null; // { name, el, destroy?, ...handlers }

/* ---------------- 路由 ---------------- */
function go(name, params = {}, { languageChange = false } = {}) {
  if (cur && cur.destroy) cur.destroy();
  document.querySelectorAll('.sel-pop').forEach((e) => e.remove());
  rootEl.textContent = '';
  const builders = { home, setup, tutorial, records, game };
  cur = builders[name](params) || {};
  cur.name = name;
  cur.params = params;
  app.screen = cur;
  rootEl.append(cur.el);
  rootEl.dataset.screen = name;
  cur.mount && cur.mount();
  if (name !== 'game') A.setAltitude(0);
  const f = cur.el.querySelector('[data-autofocus]');
  f && f.focus({ preventScroll: true });
  if (name !== 'home' && !(history.state && history.state.app)) { try { history.pushState({ app: true }, ''); } catch (e) { /* ignore */ } } // 讓手機的「返回」鍵先退回上一層，而不是直接離開網站
}
app.go = go;
window.addEventListener('popstate', () => {
  if (!cur || cur.name === 'home') return;
  const modal = document.querySelector('.modal');
  if (modal) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  else { const b = cur.el.querySelector('[data-back]'); b ? b.click() : go('home'); }
  if (cur && cur.name !== 'home') { try { history.pushState({ app: true }, ''); } catch (e) { /* ignore */ } }
});

/* ---------------- 共用：頁面外框 ---------------- */
function Page({ title, back, children, narrow, cls, foot }) {
  const backBtn = back ? Btn({ ico: 'chevL', label: back.label || t('返回'), size: 'sm', onClick: back.fn }) : null;
  if (backBtn) backBtn.dataset.back = '1';
  const head = h('header', { class: 'page-head' }, backBtn || h('span'), h('h1', null, title), h('span', { class: 'page-head-gap' }));
  const sa = ScrollArea(h('div', { class: 'page-inner' + (narrow ? ' narrow' : '') }, children), { cls: 'page-scroll' });
  return h('div', { class: 'page' + (cls ? ' ' + cls : '') }, head, sa, foot ? h('div', { class: 'page-dock' }, foot) : null);
}
function Field(label, control) { return h('div', { class: 'field' }, h('label', { class: 'field-label' }, label), control); }

/* ---------------- 首頁 ---------------- */
function home() {
  const canvas = h('canvas', { class: 'hero-canvas', 'aria-hidden': 'true' });
  const gm = R.createGame({ seed: 4, difficulty: 'easy', mode: 'solo' });
  for (const d of [0, 0.3, -0.5, 0.2, 0, 0.6, -0.3, 0.1, 0, -0.4]) gm.drop({ d });
  let board, raf = 0, last = performance.now(), dead = false;
  const SHAPE_TAG = { off: '', fixed: t('・固定形狀'), every: t('・每層不同') };
  const bests = Object.keys(R.DIFFICULTIES).flatMap((k) => ['off', 'fixed', 'every'].filter((sh) => store.best(k, sh)).map((sh) => t('{v0}{v1} {v2} 層', { v0: diffLabel(k), v1: SHAPE_TAG[sh], v2: store.best(k, sh) })));
  const card = h('div', { class: 'home-card' },
      h('div', { class: 'logo' }, h('span', { class: 'logo-blk b1' }, t('疊')), h('span', { class: 'logo-blk b2' }, t('疊|2')), h('span', { class: 'logo-blk b3' }, t('高')), h('span', { class: 'logo-blk b4' }, t('樓'))),
      h('p', { class: 'tagline' }, t('操作吊車把小房子一層層疊高，重心歪了整棟會倒！')),
      h('nav', { class: 'home-menu', 'aria-label': t('主選單') },
        Btn({ label: t('單人挑戰'), ico: 'play', kind: 'primary', size: 'lg', block: true, onClick: () => go('setup', { mode: 'solo' }), cls: 'autofocus' }),
        Btn({ label: t('對電腦輪流'), size: 'lg', block: true, onClick: () => go('setup', { mode: 'vs' }) }),
        Btn({ label: t('紀錄與成就'), ico: 'trophy', size: 'lg', block: true, onClick: () => go('records') }),
        Btn({ label: t('怎麼玩'), size: 'lg', block: true, onClick: () => go('tutorial') })),
      bests.length ? h('p', { class: 'home-best' }, t('個人最高：'), bests.join('　')) : null);
  const el = h('div', { class: 'home' }, canvas, ScrollArea(h('div', { class: 'home-wrap' }, card), { cls: 'home-scroll' }));
  el.querySelector('.autofocus').dataset.autofocus = '1';
  const loop = (n) => { if (dead || (bridge && bridge.isPaused())) { raf = 0; return; } const dt = Math.min(0.05, (n - last) / 1000); last = n; board.viewShift = canvas.clientWidth > 900 ? 0.2 : 0; board.resize(); board.update(dt); board.render(); raf = requestAnimationFrame(loop); };
  const startLoop = () => { if (!dead && board && !raf && !(bridge && bridge.isPaused())) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  return {
    el,
    mount() {
      if (!webglSupported()) { canvas.remove(); el.classList.add('no-gl'); return; }
      try {
        board = new Board(canvas, { demo: true });
      } catch (e) { canvas.remove(); el.classList.add('no-gl'); return; }
      const st = gm.publicState();
      board.setConfig(st); board.setFloors(st.floors); board.reduceMotion = reduceMotion(); board.setStability(0.2);
      board.setTurn({ swing: st.swing, t0: Date.now(), offset: 0, active: false, seat: 0 });
      startLoop();
    },
    onPlayablesPause() { cancelAnimationFrame(raf); raf = 0; },
    onPlayablesResume(elapsed) { if (board && board.turn) board.turn.t0 += elapsed; startLoop(); },
    destroy() { dead = true; cancelAnimationFrame(raf); try { board && board.dispose(); } catch (e) { /* ignore */ } },
  };
}

/* ---------------- 開局設定（單人／對電腦） ---------------- */
let SHAPE_OPTS, SHAPE_DESC, TURN_OPTS;
function refreshSetupLabels() {
  SHAPE_OPTS = [{ value: 'off', label: t('一般（方正樓層）') }, { value: 'fixed', label: t('隨機一種形狀（整場相同）') }, { value: 'every', label: t('整場都不規則（每層不同）') }];
  SHAPE_DESC = { off: t('每層都是標準大小。'), fixed: t('開局隨機決定一種寬窄高矮，整場每層都長這樣。'), every: t('每一層的寬窄高矮都不一樣，越高變化越大。') };
  TURN_OPTS = R.TURN_LIMITS.map((n) => ({ value: String(n), label: t('{n} 秒', { n }) }));
}
refreshSetupLabels();
onLangChange(refreshSetupLabels);

const turnDesc = () => t('時間到會自動在吊車目前的位置放下，可能因此放偏。');
const setupMem = { diff: 'normal', ais: ['normal'], shapes: 'off', turnLimit: R.DEFAULT_TURN_SEC, adv: false };
function restoreSetup() { // 沿用玩家上次的開局選擇（欄位逐一驗證，壞資料就用預設）；雲端存檔載入後呼叫
  const s = store.get().setup;
  if (!s || typeof s !== 'object') return;
  if (DIFF_KEYS.includes(s.diff)) setupMem.diff = s.diff;
  if (['off', 'fixed', 'every'].includes(s.shapes)) setupMem.shapes = s.shapes;
  if (R.TURN_LIMITS.includes(s.turnLimit)) setupMem.turnLimit = s.turnLimit;
  if (Array.isArray(s.ais) && s.ais.length >= 1 && s.ais.length <= 3 && s.ais.every((v) => DIFF_KEYS.includes(v) && v !== 'mythic')) setupMem.ais = s.ais.slice();
  setupMem.adv = !!s.adv;
}
const saveSetup = () => store.set({ setup: { diff: setupMem.diff, ais: setupMem.ais.slice(), shapes: setupMem.shapes, turnLimit: setupMem.turnLimit, adv: setupMem.adv } });
function setup({ mode }) {
  const solo = mode === 'solo';
  const nameTf = TextField({ value: ensureNick(), maxLength: 12, label: t('暱稱'), onInput: (v) => store.set({ nick: v.slice(0, 12) }) });
  const dSel = Select({ label: t('難度'), value: setupMem.diff, options: DIFF_OPTS, onChange: (v) => { setupMem.diff = v; desc.textContent = DIFF_DESC[v]; refreshLives(); showRec(); saveSetup(); } });
  const desc = h('p', { class: 'field-desc' }, DIFF_DESC[setupMem.diff]);
  const livesHint = h('p', { class: 'field-desc' }); // 愛心數由難度自動決定，不開放設定
  const shDesc = h('p', { class: 'field-desc' }, SHAPE_DESC[setupMem.shapes]);
  const shSel = Select({ label: t('樓層形狀'), value: setupMem.shapes, options: SHAPE_OPTS, onChange: (v) => { setupMem.shapes = v; shDesc.textContent = SHAPE_DESC[v]; showRec(); saveSetup(); } });
  const tlDesc = h('p', { class: 'field-desc' });
  const tlSel = Select({ label: t('每回合限時'), value: String(setupMem.turnLimit), options: TURN_OPTS, onChange: (v) => { setupMem.turnLimit = +v; refreshLives(); saveSetup(); } });
  function refreshLives() {
    tlDesc.textContent = turnDesc(solo ? 'solo' : 'versus', setupMem.diff, setupMem.turnLimit);
    const d = R.DIFFICULTIES[setupMem.diff];
    const def = solo ? d.lives : d.versusLives;
    livesHint.textContent = t('愛心：依難度自動給予 {def} 顆', { def });
  }
  const aiBox = h('div', { class: 'ai-rows' });
  const aiCount = Stepper({ label: t('電腦數量'), value: setupMem.ais.length, min: 1, max: 3, onChange: (v) => { while (setupMem.ais.length < v) setupMem.ais.push('normal'); setupMem.ais.length = v; drawAis(); saveSetup(); } });
  function drawAis() {
    aiBox.textContent = '';
    setupMem.ais.forEach((lv, i) => aiBox.append(Select({ label: t('電腦 {v0}', { v0: i + 1 }), value: lv, options: AI_OPTS, onChange: (v) => { setupMem.ais[i] = v; saveSetup(); } })));
  }
  const rec = h('p', { class: 'field-desc' }, '');
  function showRec() { const b = store.best(setupMem.diff, setupMem.shapes); rec.textContent = b ? t('這個難度與形狀的最高紀錄：{b} 層', { b }) : ''; }
  dSel.addEventListener('click', () => {});
  const start = Btn({ label: t('開始'), kind: 'primary', size: 'lg', block: true, onClick: () => startLocal(), cls: 'autofocus' });
  function startLocal() {
    const me = nick() || ensureNick();
    const players = [{ id: 'me', name: me, kind: 'human' }];
    if (!solo) setupMem.ais.forEach((lv, i) => players.push({ id: 'ai' + (i + 1), name: t('電腦{v0}', { v0: i + 1 }), kind: 'ai', ai: lv }));
    A.unlock(); A.sfx.click();
    go('game', { kind: 'local', mode: solo ? 'solo' : 'versus', diff: setupMem.diff, players, shapes: setupMem.shapes, turnLimit: setupMem.turnLimit, setupMode: mode });
  }
  drawAis(); refreshLives(); showRec();
  // 難度留在最上面；暱稱、樓層形狀、每回合限時收進「進階設定」（預設收合，鍵盤可操作，aria-expanded 同步）
  const advId = 'adv' + Math.random().toString(36).slice(2, 7);
  const advBody = h('div', { class: 'adv-body', id: advId, hidden: !setupMem.adv }, Field(t('暱稱'), nameTf), shSel, shDesc, tlSel, tlDesc);
  const advCaret = h('span', { class: 'adv-caret', 'aria-hidden': 'true' }, '▾');
  const advBtn = h('button', { type: 'button', class: 'adv-toggle', 'aria-expanded': String(setupMem.adv), 'aria-controls': advId }, h('span', { class: 'adv-text' }, h('b', null, t('進階設定')), h('small', null, t('暱稱、樓層形狀、每回合限時'))), advCaret);
  advBtn.classList.toggle('open', setupMem.adv);
  advBtn.addEventListener('click', () => {
    setupMem.adv = !setupMem.adv; advBody.hidden = !setupMem.adv;
    advBtn.setAttribute('aria-expanded', String(setupMem.adv)); advBtn.classList.toggle('open', setupMem.adv); saveSetup();
  });
  const body = [
    dSel, desc, livesHint, rec,
    solo ? null : h('div', null, aiCount, aiBox),
    h('div', { class: 'adv' }, advBtn, advBody),
    solo ? h('p', { class: 'rule-note' }, t('單人規則：樓層重心不穩、整段倒塌（或完全沒接到）就失去一顆愛心，愛心用完結束，看你最高能蓋到幾層、拿到多少分。連續完美對齊會有連擊加分。')) : h('div', null, h('p', { class: 'rule-note' }, t('輪流規則：大家輪流操作吊車，在同一棟樓上加蓋一層。讓樓倒塌的人失去一顆愛心，愛心用完就淘汰，最後留下的人獲勝。樓沒有上限，風在約 50～90 層最強。'))),
  ];
  const page = Page({ title: solo ? t('單人挑戰') : t('對電腦輪流'), back: { fn: () => go('home') }, children: body, narrow: true, foot: start });
  page.querySelector('.autofocus').dataset.autofocus = '1';
  return { el: page };
}

/* ---------------- 教學（純文字） ---------------- */
function tutorial() {
  const steps = [
    [t('目標'), t('操作吊車，把一層層的小房子疊在一起蓋成高樓。樓越高，吊車擺得越快，背景會依高度一路變化：鳥群、直升機、雨雲、客機，最後到太空與行星。')],
    [t('怎麼放'), t('輪到你時，吊車會左右擺盪，新的樓層掛在鉤子上。在你覺得對齊的瞬間，點一下螢幕任何位置、按「放下」按鈕或空白鍵。畫面上的白色框框是落點，變成綠色代表「完美」。')],
    [t('會不會倒？'), t('樓層不會被裁切，而是看「重心」：每一層以上所有樓層的重心，必須落在它與下方樓層的重疊範圍內，否則從那一層以上整段倒塌。完全沒接到就直接掉下去。畫面上方的星星進度條是穩定度，越低樓晃得越厲害。')],
    [t('單人挑戰'), t('樓倒了會失去一顆愛心，愛心用完就結束。連續完美對齊有連擊加分；樓層沒有上限，越蓋越高會經過鳥群、雲層、太空與行星。紀錄會保存下來。')],
    [t('輪流對戰'), t('與電腦輪流在同一棟樓上加蓋。讓樓倒塌的人失去一顆愛心，沒有愛心就淘汰，最後留下的人獲勝。每個人蓋的樓層頂板下有各自的顏色細帶，方便看出誰蓋的。')],
    [t('小技巧'), t('先蓋穩再求快：每次都對得很準，重心就會一直在中間。如果樓已經歪向一邊，下一層故意往反方向偏一點，可以把重心拉回來。在白色框框變成綠色的瞬間放下，就是「完美」。')],
    [t('風'), t('樓蓋得越高風越大（約 50～90 層最強），而且有陣風：風會把吊車的擺盪中心吹偏，樓層放下後在空中還會被吹走一小段。看右下角的風向與風力，先預判再放，白色框框會顯示已經算入風的預測落點。風向與風速每一回合都不固定。到了太空（約 140 層）就沒有風了。電腦對手也會判斷風，只是難度越低誤差越大。')],
    [t('樓層形狀'), t('開局設定可以選樓層形狀：「一般」每層一樣大；「隨機一種形狀」開局隨機決定寬窄高矮，整場都是這個形狀；「整場都不規則」每層的寬窄高矮都不同。吊車手上的樓層就是下一層的樣子，白色框框也跟著它的寬度。窄的樓層重疊區小，比較難接穩。')],
    [t('太空無重力'), t('140 層進入太空，風停了，吊車維持原速。前 10 層有磁吸輔助；150～160 層磁吸逐漸消退，放手後的橫向漂移逐漸增加。看白色預測框，提早放手對準頂樓。160～200 層漂移逐漸加強；200～250 層逐步加入漂移強弱的循環變化。250～333 層，漂移強弱的變化幅度逐步擴大，到 333 層依難度封頂。333～666 層維持這個幅度上限，強弱循環逐步從 12 回合縮短至 8 回合。666～999 層吊車擺幅逐步加入 ±10% 的回合變化；999～1333 層完美容許範圍逐步縮小 15% 後封頂。各效果累加；幼幼班與簡單在 333 層起的新增挑戰幅度減半。')],
  ];
  const body = [...steps.map(([t, d], i) => h('section', { class: 'tut' }, h('span', { class: 'tut-n' }, i + 1), h('div', null, h('h3', null, t), h('p', null, d))))];
  body.push(h('div', { class: 'keys wide' }, h('div', null, KeyCap(t('空白')), t(' 放下樓層')), h('div', null, KeyCap('Esc'), t(' 選單'))));
  return { el: Page({ title: t('怎麼玩'), back: { fn: () => go('home') }, children: body, narrow: true }) };
}

/* ---------------- 紀錄與成就 ---------------- */
function records({ tab = 'rec' } = {}) {
  const SHAPE_NAME = { off: '', fixed: t('・固定形狀'), every: t('・每層不同') };
  const data = store.get();
  const st = normalize(data);
  const pct = (w, n) => (n ? Math.round((w / n) * 100) + '%' : '—');
  const stat = (label, value, unit) => h('div', { class: 'stat' }, h('small', null, label), h('b', null, value, unit ? h('em', null, unit) : null));
  const bestRows = DIFF_KEYS.flatMap((k) => ['off', 'fixed', 'every'].map((sh) => [k, sh, store.best(k, sh)]).filter((r) => r[2]));
  const recordTab = () => [
    h('h3', { class: 'set-h' }, t('最高樓層')),
    bestRows.length
      ? h('ul', { class: 'rec-list' }, bestRows.map(([k, sh, v]) => h('li', null, h('span', null, diffLabel(k), SHAPE_NAME[sh]), h('b', null, v, h('em', null, t(' 層', { n: v }))))))
      : h('p', { class: 'rec-empty' }, t('還沒有紀錄，去蓋一棟吧！')),
    h('h3', { class: 'set-h' }, t('累計統計')),
    h('div', { class: 'sum-stats' },
      stat(t('完成場次'), st.games, t(' 場', { n: st.games })), stat(t('蓋過樓層'), st.floors, t(' 層', { n: st.floors })),
      stat(t('完美放置'), st.perfects, t(' 次', { n: st.perfects })), stat(t('倒塌'), st.topples, t(' 次', { n: st.topples })),
      stat(t('最佳連擊'), '×' + st.bestCombo)),
    h('h3', { class: 'set-h' }, t('對戰戰績')),
    h('div', { class: 'sum-stats' },
      stat(t('對電腦'), t('{w} 勝 / {n} 場', { w: st.vsWins, n: st.vsGames })), stat(t('勝率'), pct(st.vsWins, st.vsGames))),
  ];
  const done = new Set(unlockedIds(st));
  const achTab = () => [
    h('p', { class: 'rec-empty' }, t('已解鎖 {a} / {b}', { a: ACHIEVEMENTS.filter((a) => data.ach[a.id] || done.has(a.id)).length, b: ACHIEVEMENTS.length })),
    h('ul', { class: 'ach-list' }, ACHIEVEMENTS.map((a) => {
      const ok = !!data.ach[a.id] || done.has(a.id);
      const cur = Math.min(st[a.key], a.goal);
      return h('li', { class: 'ach' + (ok ? ' on' : '') },
        h('span', { class: 'ach-ico' }, icon('trophy', 22)),
        h('div', null, h('b', null, ACH_TEXT[a.id][0]), h('small', null, ACH_TEXT[a.id][1]),
          ok ? null : h('div', { class: 'ach-bar', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': a.goal, 'aria-valuenow': cur }, h('i', { style: { width: Math.round((cur / a.goal) * 100) + '%' } }), h('span', null, cur + ' / ' + a.goal))));
    })),
  ];
  const tabs = [['rec', t('紀錄'), recordTab], ['ach', t('成就'), achTab]];
  const body = h('div', { class: 'rec-body' });
  const bar = h('div', { class: 'rec-tabs', role: 'tablist' });
  const show = (id) => {
    bar.textContent = ''; body.textContent = '';
    for (const [tid, label, build] of tabs) {
      const b = h('button', { type: 'button', role: 'tab', class: 'rec-tab' + (tid === id ? ' on' : ''), 'aria-selected': String(tid === id), onClick: () => show(tid) }, label);
      b.dataset.tab = tid;
      bar.append(b);
      if (tid === id) body.append(...build());
    }
  };
  show(tab === 'ach' ? 'ach' : 'rec');
  return { el: Page({ title: t('紀錄與成就'), back: { fn: () => go('home') }, children: [bar, body], narrow: true }) };
}

/* ---------------- 設定彈窗（右上角齒輪） ---------------- */
function applySettings(s) {
  A.configure({ music: s.music, musicVol: s.musicVol / 100, sfx: s.sfx, sfxVol: s.sfxVol / 100 });
  A.setVibrate(s.vibrate);
  A.bgm(s.music);
  document.documentElement.classList.toggle('reduce-motion', !!s.reduceMotion);
}
store.subscribe(applySettings);
applySettings(store.get());

let settingsModal = null;
function openSettings() {
  if (settingsModal) return;
  const s = store.get();
  const tg = {
    music: Toggle({ label: t('背景音樂'), value: s.music, onChange: (v) => store.set({ music: v }) }),
    sfx: Toggle({ label: t('音效'), value: s.sfx, onChange: (v) => { store.set({ sfx: v }); if (v) A.sfx.tock(0.6); } }),
    vib: Toggle({ label: t('震動'), value: s.vibrate, hint: t('放下與掉落時震動（需裝置支援）'), onChange: (v) => store.set({ vibrate: v }) }),
    rm: Toggle({ label: t('減少動態'), value: s.reduceMotion, hint: t('關閉畫面晃動、灰塵、星星與紙花'), onChange: (v) => store.set({ reduceMotion: v }) }),
    guide: Toggle({ label: t('落點導引線'), value: s.guide, hint: t('顯示樓層落下的位置（對準時變綠色）'), onChange: (v) => store.set({ guide: v }) }),
  };
  const mv = Slider({ label: t('音樂音量'), value: s.musicVol, min: 0, max: 100, step: 5, format: (v) => v + '%', onChange: (v) => store.set({ musicVol: v }) });
  const sv = Slider({ label: t('音效音量'), value: s.sfxVol, min: 0, max: 100, step: 5, format: (v) => v + '%', onChange: (v) => { store.set({ sfxVol: v }); } });
  sv.addEventListener('pointerup', () => A.sfx.tock(0.6));
  const body = [h('h3', { class: 'set-h' }, t('聲音')), tg.music, mv, tg.sfx, sv, h('h3', { class: 'set-h' }, t('操作與畫面')), tg.vib, tg.rm, tg.guide];
  settingsModal = Modal({
    title: t('設定'), body,
    actions: [Btn({ label: t('恢復預設'), onClick: () => { store.reset(); settingsModal.close(true); settingsModal = null; openSettings(); } }), Btn({ label: t('完成'), kind: 'primary', onClick: () => settingsModal.close() })],
    onClose: () => { settingsModal = null; },
  });
}
app.openSettings = openSettings;

/* 語言切換原地更新文字，保留頁面狀態及對局實例。 */
onLangChange(() => {
  const settingsOpen = !!settingsModal;
  if (settingsModal) { settingsModal.close(true); settingsModal = null; }
  const name = app.screen && app.screen.name;
  if (['home', 'setup', 'tutorial', 'records'].includes(name)) {
    const params = name === 'records'
      ? { tab: cur.el.querySelector('.rec-tab.on')?.dataset.tab }
      : cur.params;
    const scroll = [...cur.el.querySelectorAll('.sa-view')].map(el => ({ top: el.scrollTop, left: el.scrollLeft }));
    const inputs = [...cur.el.querySelectorAll('.tf-input')].map(el => el.value);
    go(name, params, { languageChange: true });
    const screen = cur;
    cur.el.querySelectorAll('.tf-input').forEach((el, i) => { if (inputs[i] != null) el.value = inputs[i]; });
    requestAnimationFrame(() => {
      if (cur !== screen) return;
      screen.el.querySelectorAll('.sa-view').forEach((el, i) => {
        if (scroll[i]) { el.scrollTop = scroll[i].top; el.scrollLeft = scroll[i].left; }
      });
    });
  } else if (cur.onLanguageChange) cur.onLanguageChange();
  if (settingsOpen) openSettings();
  else document.querySelector('.lang-btn')?.focus({ preventScroll: true });
});

/* ---------------- 對局 ---------------- */
function noWebGL() {
  return {
    el: Page({ title: t('無法顯示 3D'), back: { fn: () => go('home') }, narrow: true, children: [
      h('p', null, t('這個瀏覽器或裝置目前無法使用 3D 繪圖（WebGL），所以無法顯示遊戲畫面。')),
      h('p', { class: 'muted' }, t('請試著更新瀏覽器、開啟「硬體加速」，或換成 Chrome、Safari、Edge 的最新版本後再試。')),
      Btn({ label: t('回到首頁'), kind: 'primary', size: 'lg', block: true, onClick: () => go('home') }),
    ] }),
  };
}
function game(p) {
  if (!webglSupported()) return noWebGL();
  return GameScreen({
    kind: 'local', mode: p.mode, diff: p.diff, players: p.players, shapes: p.shapes, turnLimit: p.turnLimit,
    onExit: (w) => (w === 'home' ? go('home') : go('setup', { mode: p.setupMode })),
    onAgain: () => go('game', p),
  });
}

/* ---------------- 右上角設定入口（所有畫面） ---------------- */
onLangChange(() => {
  const gear = document.querySelector('.gear-btn');
  if (gear) { gear.setAttribute('aria-label', t('設定')); gear.title = t('設定'); }
});
document.body.append(h('div', { class: 'gear-wrap' }, LangButton(), IconBtn({ ico: 'toolbox', label: t('設定'), size: 28, cls: 'gear-btn', onClick: () => openSettings() })));

/* ---------------- 啟動 ---------------- */
async function boot() {
  bridge.init({
    onPause: () => {
      document.body.classList.add('playables-paused');
      if (cur && cur.onPlayablesPause) cur.onPlayablesPause();
      A.syncPlayablesAudio();
      void store.flush();
    },
    onResume: (elapsed) => {
      document.body.classList.remove('playables-paused');
      if (cur && cur.onPlayablesResume) cur.onPlayablesResume(elapsed);
      A.syncPlayablesAudio();
    },
    onAudioEnabledChange: () => A.syncPlayablesAudio(),
  });
  await store.init();
  restoreSetup();
  applySettings(store.get());
  go('home');
  const loading = document.getElementById('boot-loading');
  if (loading) loading.remove();
  requestAnimationFrame(() => bridge.gameReady());
}
boot().catch((err) => {
  console.error('遊戲啟動失敗', err);
  const loading = document.getElementById('boot-loading');
  if (loading) loading.textContent = t('遊戲載入失敗，請重新開啟。');
});
window.__app = { go, app, store };
