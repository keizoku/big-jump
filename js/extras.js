'use strict';
// 遊びの追加：メテオ踏みつけ、空中コンボ、
// 着せ替え（ボスを倒すと色が増える）、自己ベストの幽霊、記録を送る。

// ---- 着せ替え ----
const STYLES = {
  saber: [['みどり', [0.42, 1.0, 0.55]], ['あお', [0.40, 0.70, 1.0]], ['あか', [1.0, 0.30, 0.30]], ['むらさき', [0.78, 0.45, 1.0]], ['きん', [1.0, 0.84, 0.30]], ['しろ', [0.95, 0.97, 1.0]]],
  muffler: [['あか', [0.93, 0.29, 0.18]], ['きいろ', [0.98, 0.77, 0.20]], ['みずいろ', [0.35, 0.80, 0.95]], ['ピンク', [0.98, 0.52, 0.72]], ['くろ', [0.16, 0.16, 0.24]], ['みどり', [0.36, 0.80, 0.45]]],
  beam: [['みずいろ', [0.35, 0.82, 0.98]], ['ピンク', [1.0, 0.45, 0.75]], ['きん', [1.0, 0.80, 0.30]], ['みどり', [0.45, 0.95, 0.55]], ['むらさき', [0.70, 0.50, 1.0]], ['あか', [1.0, 0.35, 0.30]]],
};
const STYLE_NAME = { saber: '光の剣', muffler: 'パーカー', beam: 'ビーム' };      // muffler は、パーカーの色。保存した選択を生かすため名前はそのまま
const ACCENT = [0.93, 0.29, 0.18], VISOR = [0.45, 0.95, 1.0], SKIN = [1.0, 0.87, 0.76], CHEEK = [1.0, 0.58, 0.62], HAIR = [0.36, 0.23, 0.17];

const Style = {
  pick: { saber: 0, muffler: 0, beam: 0 },
  // ボスを倒すたびに、この順で色が増える
  order: () => { const l = []; for (let i = 1; i < 6; i++) for (const k of ['saber', 'muffler', 'beam']) l.push([k, i]); return l; },
  got() { return +store.get('unlocked', 0); },
  open(kind, i) { return i === 0 || this.order().slice(0, this.got()).some(([k, n]) => k === kind && n === i); },
  init() {
    try { Object.assign(this.pick, JSON.parse(store.get('style', '{}'))); } catch (e) { /* 壊れていたら初めの色 */ }
    for (const k in this.pick) if (!this.open(k, this.pick[k])) this.pick[k] = 0;
    this.apply(); this.menu();
  },
  apply() {
    SABER_COLOR.splice(0, 3, ...STYLES.saber[this.pick.saber][1]);
    ACCENT.splice(0, 3, ...STYLES.muffler[this.pick.muffler][1]);
    BEAM_COLOR.splice(0, 3, ...STYLES.beam[this.pick.beam][1]);
  },
  set(kind, i) { if (!this.open(kind, i)) return; this.pick[kind] = i; store.set('style', JSON.stringify(this.pick)); this.apply(); this.menu(); },
  // ボスを倒したごほうび
  reward() {
    const l = this.order(), n = this.got();
    if (n >= l.length) return;
    store.set('unlocked', n + 1); const [k, i] = l[n];
    setTimeout(() => Game.banner('ごほうび！', `${STYLE_NAME[k]}の色「${STYLES[k][i][0]}」が使えるようになった（メニューの「色」で選べる）`), 2600);
    this.menu();
  },
  menu() {
    const el = $('styles'); if (!el) return;
    el.innerHTML = Object.keys(STYLES).map((k) => `<div><span>${STYLE_NAME[k]}</span>` + STYLES[k].map(([name, c], i) => {
      const open = this.open(k, i), rgb = `rgb(${c.map((x) => Math.round(x * 255)).join(' ')})`;
      return `<button data-k="${k}" data-i="${i}" ${open ? '' : 'disabled'} aria-pressed="${this.pick[k] === i}" title="${open ? name : 'ボスを倒すと使える'}" style="--c:${rgb}">${open ? '' : '🔒'}</button>`;
    }).join('') + '</div>').join('') + `<p>ボスを倒すたびに色が増える（${this.got()}/${this.order().length}）</p>`;
  },
};

// ---- メテオ踏みつけと空中コンボ ----
const Extras = {
  air: 0, airT: 0, meteorT: 0, ghost: null, path: [], pathT: 0,

  // 高い所から落ちるほど強い。50m 以上ならメテオ踏みつけ
  meteor(p, drop) {
    if (this.meteorT > 0) return; this.meteorT = 0.4;
    const r = clamp(12 + (drop - 50) * 0.08, 12, 22);
    Game.blast(...p, r, 44, null, 4); Game.crack(p, r * 0.8); Game.dust(p, 90, 14 + r); Game.dust(p, 30, 12, C.yellow);
    Sound.explode(1); Game.addShake(1); Game.stop = 0.15; Game.sfx('メテオ踏みつけ!!', 2.3);
    Level.tell('meteor', '<b>メテオ踏みつけ！</b>50m より高い所から落ちると、まわりの敵ごと吹き飛ばす');
  },
  // 敵を倒した。地面に足をつけずに倒し続けると、空中コンボが伸びる
  kill() {
    const P = Player;
    if (P.grounded) return;
    this.air++; this.airT = 4;
    if (this.air >= 2) Game.sfx(`空中コンボ ×${this.air}`, 1.2 + Math.min(this.air, 10) * 0.08);
    if (this.air % 5 === 0) { Game.heal(15); Cells.add(25); Sound.levelUp(); Game.sfx(`空中 ×${this.air}!! 回復`, 1.8); }
  },

  step(dt) {
    const P = Player;
    this.meteorT -= dt; this.airT -= dt;
    if (this.airT <= 0 || P.grounded) this.air = 0;
    this.record(dt);
  },

  // ---- 自己ベストの幽霊（空のコース） ----
  record(dt) {
    if (!Course.on() || Course.done || Game.dead) return;
    if ((this.pathT -= dt) > 0) return; this.pathT = 0.1;
    this.path.push(...Player.p.map((x) => Math.round(x * 10) / 10));
  },
  startGhost() {
    this.path = []; this.pathT = 0; this.ghost = null;
    try { const g = JSON.parse(store.get('ghost-' + Course.key(), 'null')); if (g && g.length > 5) this.ghost = g; } catch (e) { /* なし */ }
  },
  saveGhost() { if (this.path.length < 3000) store.set('ghost-' + Course.key(), JSON.stringify(this.path)); },
  drawGhost() {
    const g = this.ghost; if (!g || !Course.on()) return;
    const k = Course.time / 0.1, i = Math.min(Math.floor(k), g.length / 3 - 2), f = clamp(k - i, 0, 1);
    if (i < 0) return;
    const p = [0, 1, 2].map((j) => lerp(g[i * 3 + j], g[i * 3 + 3 + j], f)), I = [0, 0, 0, 1], c = [0.78, 0.90, 1.0];
    if (Math.hypot(p[0] - Player.p[0], p[1] - Player.p[1], p[2] - Player.p[2]) < 1.2) return;
    Render.push(p[0], p[1] + 0.68, p[2], 0.2, 0.2, 0.2, c, 5, I); Render.push(p[0], p[1] + 0.05, p[2], 0.26, 0.42, 0.18, c, 5, I); Render.push(p[0], p[1] - 0.6, p[2], 0.2, 0.3, 0.14, c, 5, I);
    Render.push(p[0], p[1] + 1.4, p[2], 0.35, 0.08, 0.08, C.white, 5, I);
  },

  // ---- 記録を送る ----
  rec: '',
  share() {
    const url = location.origin + location.pathname, text = this.rec ? `${LANG.say('ジャンプ！ラン！ジャンプ！')} ${this.rec}` : `「ジャンプ！ラン！ジャンプ！」で LEVEL ${Level.n} まで来た！`;
    if (navigator.share) navigator.share({ title: document.title, text, url }).catch(() => {});
    else navigator.clipboard?.writeText(text + ' ' + url).then(() => { $('share').textContent = 'コピーした！'; setTimeout(() => { $('share').textContent = '記録を送る'; }, 1500); });
  },
};
