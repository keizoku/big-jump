'use strict';
// 手から放つビーム。押している間に溜めて、離すと撃つ。ここの BEAM の数字を変えると手触りが変わる。
const BEAM = {
  chargeTime: 0.8,                // 溜めきるまで（秒）
  range: 260,                     // 届く距離 m
  time: 0.32, timeCharged: 0.75,  // 出ている時間：ちょん押し / 溜めきり（秒）。出ている間は視点で振り回せる
  radius: 0.8, radiusCharged: 2.6,// 太さ
  lockRange: 150,                 // 自動で狙う距離 m
  lockAngle: 0.75,                // 照準からこの角度（ラジアン）以内の敵を自動で狙う
  recoil: 34,                     // 空中で撃った時の反動
};

const Beam = {
  charging: false, charge: 0, on: false, t: 0, c: 0, dur: 0, len: 0, dir: [0, 0, -1], kicked: new Set(), hurt: new Set(), boomT: 0, target: null, lookT: 0,

  reset() { this.charging = this.on = false; this.charge = 0; this.target = null; this.lookT = 0; },
  eye() { return [Player.p[0], Player.p[1] + 0.6, Player.p[2]]; },
  radius() { return lerp(BEAM.radius, BEAM.radiusCharged, this.c); },
  swell() { return clamp(this.t / 0.05, 0, 1) * clamp((this.dur - this.t) / 0.14, 0, 1); },   // 出始めと終わりで細くなる

  // ボタンの処理（120Hz）
  input(dt, input) {
    if (Course.on()) { this.target = null; this.charging = false; return; }
    if (Demon.clash) { if (input.beamPressed || input.saberPressed) Demon.push(); this.charging = false; return; }      // 押し合い中は、連打で押し返す                            // 空のコースでは逃げるだけ
    if (input.beamPressed) { if (Cells.energy < CELL.tap) { Game.onEmpty(); return; } this.charging = true; this.charge = 0; }
    if (!this.charging) return;
    if (input.beam) this.charge = Math.min(Cells.limit(), this.charge + dt / BEAM.chargeTime);
    else this.fire();
  },

  fire() {
    this.c = this.charge < 0.2 ? 0 : this.charge;
    Cells.energy = Math.max(0, Cells.energy - Cells.cost(this.c));
    this.charging = false; this.charge = 0;
    this.on = true; this.t = 0; this.boomT = 0; this.kicked.clear(); this.hurt.clear();
    this.broke = false;
    this.dur = lerp(BEAM.time, BEAM.timeCharged, this.c);
    this.lookT = 0; this.look(0); this.dir = Player.look(); this.aim(1);
    if (!this.c && this.target && this.target.kind === 'cyborg' && Cyborg.evade(this.target)) { this.target = null; this.lookT = this.dur; }   // サイボーグはちょん押しをかわす
    Game.onBeam(this.c, this.dur);
  },

  // 建物か地面に当たるまでの距離
  cast(o, d, max) {
    for (let s = 0.5; s < max; s += 0.5) if (World.pointHit([o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s])) return s;
    return max;
  },

  // 狙う相手（敵か救急箱）がまだ有効か、その中心
  live(t) { return !!t && (t.item ? t.t < 25 && Game.hp < 100 : t.car ? !t.burnt && t.fuse === undefined : t.spot ? !!t.p : Enemies.alive(t)); },
  mid(t) { return t.item || t.car || t.spot ? t.p : Enemies.center(t); },

  // 鳥瞰：まわり全部から、近い敵を狙う。進む方向にいる敵を少し優先
  findAround() {
    const o = this.eye(), f = Player.look(), found = [];
    const add = (e, c, extra) => {
      const s = Game.toScreen(c), d = [c[0] - o[0], c[1] - o[1], c[2] - o[2]], l = V.len(d), n = V.norm(d);
      if (l > BEAM.lockRange || (e.kind !== 'boss' && !Enemies.giant(e) && l > 22 && (!s || Math.abs(s.x) > 1 || Math.abs(s.y) > 1))) return;
      found.push({ e, n, l, score: l * 0.03 - V.dot(n, f) * 0.35 + extra - (e === this.target ? 0.15 : 0) + (this.on && this.hurt.has(e) ? 9 : 0) });
    };
    for (const e of Enemies.list) if (Enemies.alive(e)) add(e, Enemies.center(e), 0);
    if (Game.hp < 100) for (const i of Items.list) add(i, i.p, 0.6);
    for (const b of Wreck.cars()) {                        // 敵のそばの車。まとめて吹き飛ばせる時や、手ごわい敵のそばなら優先
      const n = Math.hypot(b.p[0] - o[0], b.p[2] - o[2]) > 6 ? Wreck.crowd(b.p, WRECK.blast - 1.5, 6) : 0;
      if (n) add(b, b.p, n > 1 ? -0.3 : 0.15);
    }
    const w = Wreck.above(o); if (w) add(w, w.p, -0.4);
    found.sort((p, q) => p.score - q.score);
    const hit = found.find((h) => this.cast(o, h.n, h.l) >= h.l - 0.6);
    return hit ? hit.e : null;
  },

  // 射程内で画面に映っている敵から、照準にいちばん近いものを自動で狙う（建物の陰の敵は除く）
  findTarget() {
    const o = this.eye(), cam = Game.cam, found = [];
    if (!cam) return null;
    if (View.bird) return this.findAround();
    for (const e of Enemies.list) {
      if (!Enemies.alive(e)) continue;
      const c = Enemies.center(e), s = Game.toScreen(c);
      const boss = e.kind === 'boss' || Enemies.giant(e);                       // 近くで見上げるほど大きいので、画面の端でも狙える
      if (!boss && (!s || Math.abs(s.x) > 0.92 || Math.abs(s.y) > 0.92)) continue;
      const d = [c[0] - o[0], c[1] - o[1], c[2] - o[2]], l = V.len(d), n = V.norm(d);
      const a = Math.max(0, Math.acos(clamp(V.dot(n, cam.fwd), -1, 1)) - (boss ? Math.atan((e.kind === 'rex' ? 6 : e.kind === 'mantis' ? 4 : 5 * Math.max(0.5, e.scale || 1)) / l) : 0)) + (Enemies.giant(e) ? 0.05 : 0);
      if (l > BEAM.lockRange || a > BEAM.lockAngle) continue;
      found.push({ e, n, l, score: a + l * 0.004 - (e === this.target ? 0.1 : 0) + (this.on && this.hurt.has(e) ? 9 : 0) });   // 近い敵を優先。狙った敵はころころ変えない
    }
    if (Game.hp < 100) for (const i of Items.list) {       // HPが減っていれば救急箱も狙う。敵より後回しで、照準を近づけると選ばれる
      const s = Game.toScreen(i.p);
      if (!s || Math.abs(s.x) > 0.92 || Math.abs(s.y) > 0.92) continue;
      const d = [i.p[0] - o[0], i.p[1] - o[1], i.p[2] - o[2]], l = V.len(d), n = V.norm(d), a = Math.acos(clamp(V.dot(n, cam.fwd), -1, 1));
      if (l < BEAM.lockRange && a < BEAM.lockAngle) found.push({ e: i, n, l, score: a + l * 0.004 + (a < 0.1 ? 0 : 0.3) - (i === this.target ? 0.1 : 0) });
    }
    for (const b of Wreck.cars()) {                        // 車。敵のそばなら自動で、そうでなければ照準を合わせた時だけ
      const s = Game.toScreen(b.p);
      if (!s || Math.abs(s.x) > 0.92 || Math.abs(s.y) > 0.92) continue;
      const d = [b.p[0] - o[0], b.p[1] - o[1], b.p[2] - o[2]], l = V.len(d), n = V.norm(d), a = Math.acos(clamp(V.dot(n, cam.fwd), -1, 1)), k = l > 6 ? Wreck.crowd(b.p, WRECK.blast - 1.5, 6) : 0;
      if (l < BEAM.lockRange && a < (k ? BEAM.lockAngle : 0.07)) found.push({ e: b, n, l, score: a + l * 0.004 + (a < 0.07 ? -0.05 : k > 1 ? -0.1 : 0.2) - (b === this.target ? 0.1 : 0) });
    }
    if (!found.some((f) => Math.acos(clamp(V.dot(f.n, cam.fwd), -1, 1)) < 0.16)) {      // 敵から目を離して壁を見上げているなら、その壁
      const w = Wreck.looking(o, cam.fwd, this.cast(o, cam.fwd, BEAM.lockRange));
      if (w) return w;
    }
    found.sort((p, q) => p.score - q.score);
    const hit = found.find((f) => this.cast(o, f.n, f.l) >= f.l - 0.6);
    return hit ? hit.e : null;
  },

  look(dt) {
    this.lookT -= dt;
    if (this.lookT > 0 && (!this.target || (this.live(this.target) && !(this.on && this.hurt.has(this.target))))) return;
    this.lookT = 0.08;
    const t = this.findTarget();
    if (t && t !== this.target && !this.on) Sound.lock();
    this.target = t;
  },

  // ロックした敵へ、いなければ見ている方へ向ける
  aim(k) {
    const o = this.eye(), c = this.live(this.target) && this.mid(this.target);
    const to = c ? V.norm([c[0] - o[0], c[1] - o[1], c[2] - o[2]]) : Player.look();
    this.dir = V.norm(this.dir.map((x, i) => lerp(x, to[i], k)));
  },

  // ビームの線からどれだけ離れているか。届いていなければ null
  off(o, p) {
    const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], s = V.dot(d, this.dir);
    if (s < 0 || s > this.len + 1) return null;
    return { s, r: Math.hypot(d[0] - this.dir[0] * s, d[1] - this.dir[1] * s, d[2] - this.dir[2] * s) };
  },

  step(dt) {
    this.look(dt);
    if (!this.on) return;
    this.t += dt;
    if (this.t >= this.dur) { this.on = false; return; }
    this.aim(1 - Math.exp(-22 * dt));
    const o = this.eye(), d = this.dir, R = this.radius(), c = this.c;
    this.len = this.cast(o, d, BEAM.range);

    for (const e of Enemies.list) {
      if (!c && this.hurt.size) break;                                       // ちょん押しは1体まで。溜めると貫通する
      if (!Enemies.alive(e) || this.hurt.has(e)) continue;                 // 1回のビームで当たるのは1度だけ
      const h = this.off(o, Enemies.center(e));
      if (h && h.r < R + (e.kind === 'rex' ? 3.6 : e.kind === 'mantis' ? 2.6 : 0.7 * e.s) + h.s * 0.008 && Enemies.hit(e, [d[0] * (36 + c * 22), 12 + Math.max(0, d[1]) * 40 + Math.random() * 6, d[2] * (36 + c * 22)], c > 0.6 ? 2 : 1, true)) this.hurt.add(e);
    }
    if (Boss.alive()) { const h = this.off(o, Enemies.center(Boss.e)), S = Boss.e.scale || 1; if (h && h.r < 4 * S) this.len = Math.min(this.len, Math.max(1, h.s - 3 * S)); }   // 巨大ロボの体で止まる
    const rex = Dino.big(); if (rex) { const h = this.off(o, Enemies.center(rex)); if (h && h.r < 2.8) this.len = Math.min(this.len, Math.max(1, h.s - 2.6)); }
    for (const i of Items.list) { const h = this.off(o, i.p); if (h && h.r < R + 0.8 + h.s * 0.008) Items.take(i); }
    for (const b of Props.list) {
      if (this.kicked.has(b)) continue;
      const h = this.off(o, b.p);
      if (!h || h.r > R + b.r * 0.7) continue;
      this.kicked.add(b);
      if (b.car && !b.burnt) { Wreck.light(b); continue; }                 // 車は爆発する
      const f = (20 + c * 22) * (b.car ? 0.7 : 1);
      Props.kick(b, [d[0] * f, 5 + c * 5 + Math.max(0, d[1]) * f, d[2] * f]);
    }
    if (this.len < BEAM.range && this.boomT <= 0) {       // 当たった所で爆発
      this.boomT = 0.16;
      const aimed = this.target && !this.target.spot && this.live(this.target);      // 敵を狙った軽いビームでは、後ろの壁は崩さない
      if (!this.broke && (c > 0.3 || (!aimed && !this.hurt.size && !this.kicked.size))) this.broke = Wreck.smash([0, 1, 2].map((i) => o[i] + d[i] * this.len), d, c);
      Game.onBeamHit([0, 1, 2].map((i) => o[i] + d[i] * (this.len - 0.6)), c, this.t < 0.1);
    }
    this.boomT -= dt;
    if (!Player.grounded) for (let i = 0; i < 3; i++) Player.v[i] -= d[i] * BEAM.recoil * (0.4 + 0.6 * c) * dt;   // 真下に撃つと少し浮く
  },
};
