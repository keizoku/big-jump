'use strict';
// 川の流れ。水に入ると、主人公も敵も物も下流へ流される。橋の上と、浮いて走る乗り物は流されない。
const RIVER = {
  speed: 13,                      // まんなかの流れの速さ m/s。岸に近いほどゆるい
  foe: 0.85, rex: 0.4,            // 敵とティラノが流される割合
};

const River = {
  sink: 0, wet: false, drop: 0,

  reset() { this.sink = 0; this.wet = false; },

  // その場所の流れ [x, z]。川でなければ null
  flow(x, z) {
    const r = SCENES[World.scene].river;
    if (!r || Math.max(Math.abs(x), Math.abs(z)) > ISLAND) return null;
    const k = r[1] * r[2] * Math.cos(z * r[2]), l = Math.sqrt(1 + k * k), d = Math.abs(x - World.riverX(z)) / l / r[3];
    if (d >= 1) return null;
    const sp = RIVER.speed * (0.4 + 0.6 * (1 - d * d));
    return [-k / l * sp, -sp / l];                        // 絵の模様と同じく、z の小さい方へ流れる
  },
  // 足が水についていれば流れ
  at(p, feet) { return feet < 0.15 ? this.flow(p[0], p[2]) : null; },

  // 主人公を流す（Player.step から呼ぶ）
  carry(P, dt) {
    const f = P.grounded && !Ride.kind ? this.at(P.p, P.p[1] - P.hh) : null;
    this.wet = !!f;
    if (f) { const solids = P.near(1); P.moveFlat(0, f[0] * dt, solids); P.moveFlat(2, f[1] * dt, solids); }
  },

  step(dt) {
    const P = Player, was = this.sink;
    this.sink = damp(this.sink, this.wet ? 1 : 0, this.wet ? 10 : 14, dt);
    if (this.wet && was < 0.05) { Sound.splash(0.8); Game.dust(Game.feet(), 18, 8); Game.sfx('ザブーン!!', 1.2); Level.tell('river', '<b>川</b>流される！ 横へ進んで岸へ。ボードやバイクなら流されない'); }
    if (this.wet && (this.drop -= dt) < 0) { this.drop = 0.12; Game.dust([P.p[0], 0.1, P.p[2]], 2, 3); }
    for (const e of Enemies.list) {
      const f = Enemies.alive(e) && !e.air && e.kind !== 'boss' && e.kind !== 'fly' && e.state !== 'leap' && !(e.lift > 0.2) ? this.at(e.p, e.p[1]) : null, rex = e.kind === 'rex';
      e.wet = !!f;
      if (f && !(e.sink > 0.02)) { const n = Enemies.near(e); Sound.splash((rex ? 1 : 0.4) * n); Game.dust([e.p[0], 0.2, e.p[2]], rex ? 40 : 8, rex ? 16 : 6); if (rex && n > 0.3) Game.sfx('ザッバァァン!!', 1.7); }
      e.sink = damp(e.sink || 0, f ? e.s * (rex ? 0.16 : 0.4) : 0, 8, dt);
      if (!f) continue;
      const k = (rex ? RIVER.rex : RIVER.foe) * dt;
      if (!rex) Enemies.walk(e, f[0] * k, f[1] * k); else if (Dino.stand(e.p[0] + f[0] * k, e.p[2] + f[1] * k) !== null) { e.p[0] += f[0] * k; e.p[2] += f[1] * k; }
      if (Math.random() < dt * 5) Game.dust([e.p[0], 0.1, e.p[2]], rex ? 5 : 1, rex ? 7 : 3);
    }
    for (const i of Items.list) { const f = this.at(i.p, i.p[1] - 1.5); if (f && Math.abs(i.p[2]) < ISLAND - 8) { i.p[0] += f[0] * 0.6 * dt; i.p[2] += f[1] * 0.6 * dt; } }
  },

  // 転がっている箱・車・瓦礫（Props.move から呼ぶ）
  push(b, dt) {
    const f = b.p[1] - b.r < 0.4 ? this.flow(b.p[0], b.p[2]) : null;
    if (!f) return;
    const k = 1 - Math.exp(-3 * dt); b.v[0] += (f[0] - b.v[0]) * k; b.v[2] += (f[1] - b.v[2]) * k; b.still = 0;
  },
};
