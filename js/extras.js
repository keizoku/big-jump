'use strict';
// 遊びの追加：メテオ踏みつけ、空中コンボ、トランポリンの特別なマット・動くマット・空中のお宝、
// 着せ替え（ボスを倒すと色が増える）、自己ベストの幽霊、記録を送る。

// ---- 着せ替え ----
const STYLES = {
  saber: [['みどり', [0.42, 1.0, 0.55]], ['あお', [0.40, 0.70, 1.0]], ['あか', [1.0, 0.30, 0.30]], ['むらさき', [0.78, 0.45, 1.0]], ['きん', [1.0, 0.84, 0.30]], ['しろ', [0.95, 0.97, 1.0]]],
  muffler: [['あか', [0.93, 0.29, 0.18]], ['きいろ', [0.98, 0.77, 0.20]], ['みずいろ', [0.35, 0.80, 0.95]], ['ピンク', [0.98, 0.52, 0.72]], ['くろ', [0.16, 0.16, 0.24]], ['みどり', [0.36, 0.80, 0.45]]],
  beam: [['みずいろ', [0.35, 0.82, 0.98]], ['ピンク', [1.0, 0.45, 0.75]], ['きん', [1.0, 0.80, 0.30]], ['みどり', [0.45, 0.95, 0.55]], ['むらさき', [0.70, 0.50, 1.0]], ['あか', [1.0, 0.35, 0.30]]],
};
const STYLE_NAME = { saber: 'セーバー', muffler: 'ヘルメット', beam: 'ビーム' };      // muffler は、ヘルメットの色。保存した選択を生かすため名前はそのまま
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
  air: 0, airT: 0, meteorT: 0, lifts: [], gems: [], ghost: null, path: [], pathT: 0,

  // 高い所から落ちるほど強い。50m 以上ならメテオ踏みつけ
  meteor(p, drop) {
    if (this.meteorT > 0) return; this.meteorT = 0.4;
    const r = clamp(12 + (drop - 50) * 0.08, 12, 22);
    Game.blast(...p, r, 44, null, 4); Game.crack(p, r * 0.8); Game.dust(p, 90, 14 + r); Game.dust(p, 30, 12, C.yellow);
    Sound.explode(1); Game.addShake(1); Game.stop = 0.15; Game.sfx('メテオ踏みつけ!!', 2.3);
    Level.tell('meteor', '<b>メテオ踏みつけ！</b>50m より高い所から落ちると、まわりの敵ごと吹き飛ばす');
  },
  // 敵を倒した。地面に足をつけずに倒し続けると、空中コンボが伸びる（トランポリンでは跳ねている間も空中）
  kill() {
    const P = Player;
    if (P.grounded && World.scene !== 'bounce') return;
    this.air++; this.airT = 4;
    if (this.air >= 2) Game.sfx(`空中コンボ ×${this.air}`, 1.2 + Math.min(this.air, 10) * 0.08);
    if (this.air % 5 === 0) { Game.heal(15); Cells.add(25); Sound.levelUp(); Game.sfx(`空中 ×${this.air}!! 回復`, 1.8); }
  },

  step(dt) {
    const P = Player;
    this.meteorT -= dt; this.airT -= dt;
    if (this.airT <= 0 || (P.grounded && World.scene !== 'bounce')) this.air = 0;
    if (World.scene === 'bounce') this.bounceStep(dt);
    this.record(dt);
  },

  // ---- トランポリンの世界：動くマットと空中のお宝 ----
  build(rnd) {
    const R = (a, b) => a + (b - a) * rnd();
    this.lifts = []; this.gems = [];
    for (let i = 0; i < 10; i++) this.lifts.push({ x: R(-180, 180), y: R(14, 60), z: R(-180, 180), s: R(4, 6.5), r: R(10, 26), w: R(0.25, 0.5) * (rnd() < 0.5 ? -1 : 1), ph: R(0, 6.28), up: rnd() < 0.35 });
    for (let i = 0; i < 14; i++) this.gems.push({ p: [R(-220, 220), R(45, 115), R(-220, 220)], t: 99 });
  },
  lift(l, t) {
    const a = l.ph + t * l.w;
    return l.up ? [l.x, l.y + Math.sin(a * 2) * 12 + 12, l.z] : [l.x + Math.cos(a) * l.r, l.y, l.z + Math.sin(a) * l.r];
  },
  // 動くマットに着地したか（主人公の 120Hz の動きから）。乗ったら、上の高さ
  onLift(P) {
    if (World.scene !== 'bounce' || P.v[1] > 0) return null;
    const was = P.was[1] - P.hh, feet = P.p[1] - P.hh;
    for (const l of this.lifts) {
      const c = this.lift(l, Game.time), top = c[1] + 0.8;
      if (was >= top - 0.6 && feet <= top && Math.abs(P.p[0] - c[0]) < l.s && Math.abs(P.p[2] - c[2]) < l.s) return top;
    }
    return null;
  },
  bounceStep(dt) {
    const P = Player;
    for (const g of this.gems) {
      g.t += dt;
      if (g.t > 40 && Math.hypot(P.p[0] - g.p[0], P.p[1] - g.p[1], P.p[2] - g.p[2]) < 3) {      // 取ったら、40 秒後にまた出る
        g.t = 0; Game.heal(35); Cells.add(CELL.max); Sound.twinkle(1); Sound.levelUp(); Game.dust(g.p, 24, 9, C.yellow); Game.sfx('お宝!! 回復', 1.8);
      }
    }
  },
  draw(t) {
    if (World.scene !== 'bounce') return;
    const I = [0, 0, 0, 1];
    for (const l of this.lifts) { const c = this.lift(l, t); Render.push(c[0], c[1] + 0.4, c[2], l.s, 0.4, l.s, [0.55, 0.92, 0.95], 0, I); Render.push(c[0], c[1] + 0.82, c[2], l.s - 0.6, 0.03, l.s - 0.6, [0.20, 0.22, 0.36], 0, I); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) Render.push(c[0] + a * l.s, c[1] - 0.4, c[2] + b * l.s, 0.25, 0.5, 0.25, C.white, 5, I); }
    for (const g of this.gems) {
      if (g.t < 40) continue;
      const q = Q.yaw(t * 2.5), y = g.p[1] + Math.sin(t * 2 + g.p[0]) * 0.4;
      Render.push(g.p[0], y, g.p[2], 0.9, 0.9, 0.25, C.yellow, 5, q); Render.push(g.p[0], y, g.p[2], 0.25, 0.9, 0.9, C.yellow, 5, q); Render.push(g.p[0], y, g.p[2], 0.45, 0.45, 0.45, C.white, 5, q);
      Render.push(g.p[0], y - 8, g.p[2], 0.06, 7, 0.06, C.yellow, 5, I);      // 下へ垂れる光の糸。遠くからも見つけやすい
    }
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
    const url = location.origin + location.pathname, text = this.rec ? `Big Jump ${this.rec}` : `Big Jump で LEVEL ${Level.n} まで来た！`;
    if (navigator.share) navigator.share({ title: 'Big Jump', text, url }).catch(() => {});
    else navigator.clipboard?.writeText(text + ' ' + url).then(() => { $('share').textContent = 'コピーした！'; setTimeout(() => { $('share').textContent = '記録を送る'; }, 1500); });
  },
};
