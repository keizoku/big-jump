'use strict';
// スマホの操作。左側をなぞると移動、右側をなぞると視点、右下にボタン。
const Touch = {
  on: false, f: 0, r: 0, sprint: false, jump: false, beam: false, fingers: new Map(),
  R: 56,   // スティックの半径（px）

  init() {
    this.setMode(matchMedia('(pointer: coarse)').matches);
    window.addEventListener('pointerdown', (e) => { if (!Game.running) this.setMode(e.pointerType === 'touch'); }, true);
    const el = $('touch');
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, (e) => this.up(e));
    for (const t of ['touchstart', 'touchmove']) el.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    // iPhone・iPad では、下の touchstart を止めると click が来ないことがある。指を離した時に直接動かす
    this.tap('pause', () => pause());
  },

  tap(id, fn) {
    const b = $(id); let at = -1e9;
    b.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') return; at = performance.now(); fn(); });
    b.addEventListener('click', () => { if (performance.now() - at > 700) fn(); });      // マウスやキーボードでは、ふつうの click
  },
  setMode(on) { this.on = on; document.body.classList.toggle('touch', on); },

  down(e) {
    if (!Game.running || e.target.closest('#pause, #eye')) return;   // この2つは普通のボタンとして扱う
    e.preventDefault();
    const b = e.target.closest('[data-b]'), used = [...this.fingers.values()].some((f) => f.kind === 'stick');
    const kind = b ? b.dataset.b : e.clientX < innerWidth * 0.45 && !used ? 'stick' : 'look';
    this.fingers.set(e.pointerId, { kind, b, x: e.clientX, y: e.clientY });
    $('touch').setPointerCapture?.(e.pointerId);
    if (b) b.classList.add('down');
    if (kind === 'jump') { this.jump = true; input.jumpPressed = true; }
    if (kind === 'dash') input.dashPressed = true;
    if (kind === 'ride') Ride.toggle();
    if (kind === 'hit') input.hitPressed = true;
    if (kind === 'saber') input.saberPressed = true;
    if (kind === 'ult') Ult.use();
    if (kind === 'surge') Surge.press();
    if (kind === 'beam') { this.beam = true; input.beamPressed = true; }
    if (kind === 'stick') { const s = $('stick'); s.hidden = false; this.stick(e.clientX, e.clientY, 0, 0); }
  },

  move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    let dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (f.kind === 'stick') {
      const l = Math.hypot(dx, dy);
      if (l > this.R) {                              // 指が離れすぎたら土台がついてくる
        f.x += dx * (1 - this.R / l); f.y += dy * (1 - this.R / l);
        dx *= this.R / l; dy *= this.R / l;
      }
      const m = Math.hypot(dx, dy);
      this.r = m > 10 ? dx / this.R : 0; this.f = m > 10 ? -dy / this.R : 0;
      this.sprint = m > this.R * 0.85;               // いっぱいに倒すと全力疾走
      this.stick(f.x, f.y, dx, dy);
      return;
    }
    // ボタンを押したまま指を動かしても視点が動く（溜めながら狙える）
    f.x = e.clientX; f.y = e.clientY;
    if (View.bird && f.kind !== 'look') return;      // 鳥瞰では、ボタンの上で指がずれても向きを変えない
    lookBy(dx, dy, 0.0058);
  },

  up(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.b) f.b.classList.remove('down');
    if (f.kind === 'jump') this.jump = false;
    if (f.kind === 'beam') this.beam = false;
    if (f.kind === 'stick') this.center();
  },

  center() { this.f = this.r = 0; this.sprint = false; $('stick').hidden = true; },
  stick(x, y, dx, dy) {
    const s = $('stick');
    s.style.transform = `translate(${x}px, ${y}px)`;
    s.classList.toggle('run', this.sprint);
    s.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
  },
  clear() {
    for (const f of this.fingers.values()) if (f.b) f.b.classList.remove('down');
    this.fingers.clear(); this.jump = this.beam = false; this.center();
  },
};
