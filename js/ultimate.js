'use strict';
// 必殺技。敵を倒すかボスに当てるとゲージがたまり、満タンで1回だけ使える。浮き上がって力をため、あたり一帯の敵を吹き飛ばす
const ULT = {
  kill: 7, big: 14, giant: 25,    // 倒した時にたまる量（満タンは 100）
  boss: 1,                        // ボスに与えたダメージ 1 あたり
  charge: 0.75,                   // ためる時間（秒）
  reach: 50, bossReach: 90,       // 届く距離 m
  power: 0.15,                    // ボスの体力の何割を減らすか。弱っている時は2倍
};
const ULT_COLOR = [1.0, 0.80, 0.22];
const Ult = {
  g: 0, t: -1, p: null, done: false,

  reset(keep) { if (!keep) this.g = 0; this.t = -1; this.done = false; },
  add(n) {
    if (this.t >= 0 || Course.on() || Game.dead || this.g >= 100) return;
    this.g = Math.min(100, this.g + n);
    if (this.g < 100) return;
    Sound.notes([[659, 0], [880, 0.08], [1319, 0.16]], 0.12, 0.3); Game.sfx('必殺技 OK!!', 1.3);
    Level.tell('ult', Touch.on ? '<b>必殺技がたまった！</b>「必殺」のボタンで、あたり一帯の敵を吹き飛ばす' : '<b>必殺技がたまった！</b>X で、あたり一帯の敵を吹き飛ばす');
  },
  use() {
    if (this.g < 100 || this.t >= 0 || Game.dead || Course.on() || Game.trip > 0) return;
    const b = Boss.e;
    if (b && (b.enter || !Boss.alive() || Demon.clash)) { Sound.empty(); Game.sfx('今は使えない!', 1); return; }      // 変身中などに、むだ撃ちさせない
    this.g = 0; this.t = 0; this.done = false; Beam.reset();
    Sound.tone(0.35, 110, 1300, ULT.charge, 'sawtooth'); Sound.whoosh(1); Game.sfx('はあああっ…!!', 1.7);
  },
  step(dt) {
    if (this.t < 0) return;
    const P = Player; this.t += dt; Game.inv = Math.max(Game.inv, 0.4);
    if (!this.done) {
      if (!Ride.kind) { P.v[0] *= 0.95; P.v[2] *= 0.95; P.v[1] = 5; }
      if (Math.random() < dt * 50) Game.dust(P.p, 2, 9, ULT_COLOR);
      if (this.t >= ULT.charge) this.burst();
    } else if (this.t > ULT.charge + 0.8) this.t = -1;
  },
  burst() {
    const P = Player, p = this.p = P.p.slice(), g = [p[0], World.floorBelow(p[0], p[1], p[2]), p[2]], b = Boss.e;
    this.done = true;
    Shots.list = []; Attacks.list = []; Attacks.waves = [];
    Game.sfx('バースト!!', 2.2); Sound.explode(1); Sound.ko(1); Game.addShake(1); Game.crack(g, 26); Game.dust(g, 80, 30, ULT_COLOR); Game.dust(g, 50, 22);
    Enemies.blast(p[0], p[1], p[2], ULT.reach, 34, null, 9, new Set(b ? [b] : [])); Props.blast(...g, ULT.reach * 0.7, 30);
    if (b && Boss.alive()) { const c = Enemies.center(b); if (Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < ULT.bossReach) { b.inv = 0; Boss.hit(b, Math.max(4, Math.round(b.max * ULT.power)), true); } }
    Game.stop = 0.15; Game.slowT = 0.5;
  },
  draw(t) {
    if (this.t < 0) return;
    const P = Player;
    if (!this.done) {                                  // まわりから光が集まる
      const k = this.t / ULT.charge;
      for (let i = 0; i < 14; i++) {
        const a = i * 0.449 + t * 2, r = 1.2 + ((i * 0.37 + 1 - k * 2.2) % 1 + 1) % 1 * 7, y = P.p[1] + Math.sin(i * 2.3) * 2, u = [Math.cos(a), Math.sin(a)];
        Demon.ray([P.p[0] + u[0] * r, y, P.p[2] + u[1] * r], [P.p[0] + u[0] * (r + 1.4), y, P.p[2] + u[1] * (r + 1.4)], 0.06 + k * 0.06, i % 3 ? ULT_COLOR : C.white);
      }
      return;
    }
    const k = clamp((this.t - ULT.charge) / 0.6, 0, 1), R = ULT.reach * (1 - (1 - k) ** 2), w = 1.6 * (1 - k), n = 48;
    if (w > 0.02) for (let i = 0; i < n; i++) { const a = i / n * 6.283; Render.push(this.p[0] + Math.cos(a) * R, this.p[1], this.p[2] + Math.sin(a) * R, w * 0.5, w, R * 3.3 / n, i & 1 ? ULT_COLOR : C.white, 5, Q.yaw(-a)); }
    if (View.bird && w > 0.02) Demon.ray(this.p, [this.p[0], this.p[1] + 80, this.p[2]], w, ULT_COLOR);      // 一人称では目の前をふさぐので、柱は出さない
  },
};
