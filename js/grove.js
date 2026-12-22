'use strict';
// スピーダーの森の、実写に近い描き方。明るさの扱い、にじみ、光の粒は宇宙（js/cosmos.js）と同じ物を使う。
//   巨木、シダ、枝葉、倒木、岩を、走る先へ次々に並べる。どこまで行っても森が続く
//   木漏れ日は、葉のすき間の模様を太陽の向きに落として作る。空気の中の光の筋も、同じ模様から求める
//   速く走ると、まわりの景色だけが流れてぶれる（自分と敵の機体はぶれない）
const LIGHT = V.norm([-0.42, 0.66, -0.62]);      // 太陽の向き。走り出す方の、少し左の上
const GROVE = { cell: 21, view: 235, fern: 3.3, fernView: 62, log: 62 };
const landAt = (x, z) => 1.7 * Math.sin(x * 0.021 + 1.3 * Math.sin(z * 0.013)) + 1.3 * Math.sin(z * 0.027 + 0.7) + 0.35 * Math.sin(x * 0.085 + z * 0.06);
const GROVE_GLSL = `
uniform vec3 uEye, uSun; uniform sampler2D uTex, uSh; uniform mat4 uLVP; uniform float uTime;
float land(vec2 p){ return 1.7*sin(p.x*0.021+1.3*sin(p.y*0.013))+1.3*sin(p.y*0.027+0.7)+0.35*sin(p.x*0.085+p.y*0.06); }
float leafGap(vec3 p){ vec2 q = p.xz-uSun.xz/uSun.y*p.y; float a = textureLod(uTex,q*0.0125,0.0).a, b = textureLod(uTex,q*0.055+a*0.05+vec2(uTime*0.0011,0.0),0.0).r; return smoothstep(0.545,0.70,a*0.62+b*0.45); }
vec3 mist(vec3 d){ float s = max(dot(d,uSun),0.0), u = clamp(d.y,-0.2,1.0); return mix(vec3(0.050,0.072,0.064),vec3(0.105,0.140,0.115),smoothstep(-0.05,0.55,u))+vec3(1.0,0.74,0.42)*(0.15*pow(s,5.0)+0.26*pow(s,26.0)); }
float shadowAt(vec3 p){ vec3 s = (uLVP*vec4(p,1.0)).xyz*0.5+0.5; if(any(lessThan(s,vec3(0.005)))||any(greaterThan(s,vec3(0.995)))) return 1.0; float k = 0.0; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) k += step(s.z-0.0011,texture(uSh,s.xy+vec2(x,y)/2048.0).r); return k/9.0; }
const vec3 SUNC = vec3(5.4,4.2,2.7);
vec3 sky(vec3 n){ return mix(vec3(0.036,0.032,0.022),vec3(0.128,0.162,0.146),n.y*0.5+0.5); }
vec4 veil(vec3 c, vec3 w, float mark){ vec3 v = w-uEye; float d = length(v); vec3 r = v/d; float f = 1.0-exp(-max(d-6.0,0.0)*0.0098*mix(1.25,0.75,smoothstep(0.0,30.0,w.y))); return vec4(mix(c,mist(r),f),d*mark); }
`;
const PLANT_VS = COSMOS_HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in vec3 iP; layout(location=4) in vec3 iS; layout(location=5) in vec4 iQ; layout(location=6) in float iR;
uniform mat4 uVP; uniform highp int uKind; uniform float uTime; out vec3 vW, vN, vL; out vec2 vU; flat out vec3 vS; flat out float vR;` + COSMOS_GLSL + `
void main(){ vec3 p = aP; vN = rot(iQ,aN/iS); vU = aU; vR = iR; vS = iS; vL = aP*iS; vW = iP+rot(iQ,p*iS); if(uKind==1||uKind==2) vW += vec3(sin(uTime*1.7+iR*40.0+aU.y*2.0),0.5*sin(uTime*2.3+iR*70.0),0.0)*(uKind==1?0.035:0.12)*aU.y*aU.y; gl_Position = uVP*vec4(vW,1.0); }`;
// 0 幹、1 シダ、2 枝葉、3 岩
const PLANT_FS = COSMOS_HEAD + `in vec3 vW, vN, vL; in vec2 vU; flat in vec3 vS; flat in float vR; out vec4 o; uniform highp int uKind; uniform sampler2D uLeaf;` + COSMOS_GLSL + GROVE_GLSL + `
float bark(vec2 u){ float w = texture(uTex,u*vec2(0.10,0.030)).r-0.5; float a = texture(uTex,vec2(u.x*0.30+w*0.35,u.y*0.022)+vR).g, b = texture(uTex,vec2(u.x*0.85+w*0.7,u.y*0.060)+vR*3.0).g; return a*0.62+b*0.30+texture(uTex,u*vec2(1.9,0.5)).b*0.12; }
void main(){
  vec3 n = normalize(vN), v = normalize(uEye-vW), alb; float ao = 1.0, back = 0.0, g = land(vW.xz), up = vW.y-g;
  if(uKind==0){
    if(vS.x<0.2&&length(vW-uEye)<3.0) discard;
    vec2 u = vec2(vU.x*vS.x*6.2832,vL.y); float e = 0.045, b = bark(u), bx = bark(u+vec2(e,0.0)), by = bark(u+vec2(0.0,e*2.0)); vec3 ax = normalize(cross(vec3(0.0,1.0,0.0)+n*0.001,n)); float near = 1.0-smoothstep(35.0,130.0,length(vW-uEye));
    vec3 lc = normalize(dFdx(vL)*0.0+vec3(0.0,1.0,0.0)); n = normalize(n-(ax*(bx-b)*7.0+lc*(by-b)*2.0)*near*0.8); ao = mix(1.0,smoothstep(0.30,0.62,b),0.85*near+0.1);
    alb = mix(vec3(0.050,0.030,0.020),vec3(0.27,0.155,0.095),smoothstep(0.32,0.72,b)); alb = mix(alb,vec3(0.21,0.185,0.155),smoothstep(0.45,0.7,texture(uTex,u*vec2(0.05,0.018)+vR*7.0).r)*0.55);
    float m = texture(uTex,u*0.16+vR*5.0).r+texture(uTex,u*0.9).b*0.25-0.10; float moss = smoothstep(0.42,0.60,m+0.26*exp(-up*0.42)-0.10*smoothstep(3.0,14.0,up)+0.10*dot(n,normalize(vec3(0.6,0.3,0.6)))+(vS.y<40.0?max(n.y,0.0)*0.42:0.0)); alb = mix(alb,vec3(0.075,0.125,0.022)*(0.6+0.9*texture(uTex,u*2.3).b),moss*0.9); ao = mix(ao,0.9,moss*0.6);
    ao *= 0.35+0.65*smoothstep(-0.3,2.2,up);
  } else if(uKind==3){
    float a = texture(uTex,vW.xz*0.21+vW.y*0.13).r, b = texture(uTex,vW.xy*0.9+vW.z*0.7).b; n = normalize(n+(vec3(a,b,texture(uTex,vW.zy*0.6).r)-0.5)*0.7); alb = vec3(0.135,0.13,0.12)*(0.5+a*0.8+b*0.35); alb = mix(alb,vec3(0.075,0.13,0.022)*(0.6+0.8*b),smoothstep(0.35,0.75,n.y+a*0.5-0.2)); ao = 0.35+0.65*smoothstep(-0.2,1.0,up);
  } else {
    vec4 t = texture(uLeaf,vU); float d = length(vW-uEye); if(t.a<(uKind==1?0.42:0.36)-smoothstep(10.0,90.0,d)*0.17||d<1.3) discard; alb = t.rgb*t.rgb*(uKind==1?vec3(0.95,1.05,0.8):vec3(0.62,0.80,0.62))*(0.7+0.6*vR); if(dot(n,v)<0.0) n = -n; n = normalize(n+vec3(0.0,0.5,0.0)); back = 0.9;
    ao = uKind==1 ? 0.28+0.72*smoothstep(0.0,0.85,vU.y)*smoothstep(-0.1,0.7,up) : 0.55+0.45*vU.y;
  }
  float gap = leafGap(vW), sh = gap*shadowAt(vW+normalize(vN)*0.12), nl = max(dot(n,uSun),0.0); vec3 c = alb*(sky(n)*1.25*ao+SUNC*sh*nl*mix(1.0,ao,0.6));
  c += alb*vec3(0.9,1.15,0.35)*SUNC*sh*back*(0.16+0.55*pow(max(dot(-v,uSun),0.0),3.0)); if(uKind==0||uKind==3) c += vec3(1.0,0.86,0.62)*pow(1.0-max(dot(n,v),0.0),4.0)*(0.05+0.35*pow(max(dot(-v,uSun),0.0),4.0))*ao;
  o = veil(c,vW,1.0);
}`;
const LAND_VS = COSMOS_HEAD + `layout(location=0) in vec2 aP; uniform mat4 uVP; uniform vec2 uAt; out vec3 vW, vN;` + COSMOS_GLSL + GROVE_GLSL + `
void main(){ vec2 p = aP+uAt; float h = land(p), e = 0.5; vN = normalize(vec3(h-land(p+vec2(e,0.0)),e,h-land(p+vec2(0.0,e)))); vW = vec3(p.x,h,p.y); gl_Position = uVP*vec4(vW,1.0); }`;
const LAND_FS = COSMOS_HEAD + `in vec3 vW, vN; out vec4 o;` + COSMOS_GLSL + GROVE_GLSL + `
float h(vec2 p){ return texture(uTex,p*0.19).r*0.55+texture(uTex,p*0.62).b*0.28+texture(uTex,p*1.7).b*0.17; }
void main(){ vec2 p = vW.xz; vec3 v = normalize(uEye-vW); float e = 0.06, b = h(p), near = 1.0-smoothstep(20.0,80.0,length(vW-uEye)); vec3 n = normalize(normalize(vN)-vec3(h(p+vec2(e,0.0))-b,0.0,h(p+vec2(0.0,e))-b)*4.5*near);
  float a = texture(uTex,p*0.017).r, m = texture(uTex,p*0.043+0.3).r, f = texture(uTex,p*vec2(2.6,2.1)).g, k = texture(uTex,p*3.7).b;
  vec3 alb = mix(vec3(0.050,0.032,0.020),vec3(0.155,0.092,0.050),smoothstep(0.32,0.72,b+(f-0.5)*0.35)); alb = mix(alb,vec3(0.24,0.135,0.060),smoothstep(0.60,0.72,k)*0.55*near); alb = mix(alb,vec3(0.070,0.120,0.024)*(0.55+0.9*b),smoothstep(0.46,0.60,m*0.6+a*0.4+(b-0.5)*0.3)*0.88);
  float ao = 0.45+0.55*smoothstep(0.3,0.62,b), sh = leafGap(vW)*shadowAt(vW+vec3(0.0,0.10,0.0)); vec3 c = alb*(sky(n)*ao+SUNC*sh*max(dot(n,uSun),0.0)); vec3 r = reflect(-v,n); c += mist(r)*0.05*pow(1.0-max(dot(n,v),0.0),4.0)*b;
  o = veil(c,vW,1.0); }`;
// 機体と乗り手
const RIDE_FS = COSMOS_HEAD + `in vec3 vO, vW, vN, vL, vC, vM; out vec4 o; uniform vec3 uBlastP, uBlastC; uniform float uFlash, uSeed, uGlow;` + COSMOS_GLSL + GROVE_GLSL + `
void main(){ vec3 n = normalize(vN), v = normalize(uEye-vW), alb = vC; if(dot(n,v)<0.0) n = -n; float ro = vM.x, metal = vM.y;
  if(vM.z<0.01){ float d = fbm(vO*4.0+uSeed), px = length(fwidth(vO)); if(ro<0.6){ vec3 a = abs(vL); vec2 u = (a.x>a.y&&a.x>a.z?vO.zy:a.y>a.z?vO.xz:vO.xy)*vec2(2.7,3.3), f = abs(fract(u)-0.5); alb *= 0.88+0.2*h1(floor(u)+uSeed); alb *= 1.0-0.5*(1.0-smoothstep(0.008,0.02+px*3.5,0.5-max(f.x,f.y)))*(1.0-smoothstep(0.02,0.07,px)); float c = smoothstep(0.62,0.67,n3(vO*19.0)*0.5+d*0.55); alb = mix(alb,vec3(0.30),c*0.8); metal = mix(metal,0.9,c); }
    float mud = smoothstep(0.40,0.70,d+(0.05-vO.y)*0.55); alb = mix(alb,vec3(0.075,0.055,0.036),mud*0.75); ro = mix(ro,0.9,mud); }
  vec3 f0 = mix(vec3(0.045),alb,metal), h = normalize(v+uSun), r = reflect(-v,n); float nl = max(dot(n,uSun),0.0), nh = max(dot(n,h),0.0), a = ro*ro, q = nh*nh*(a*a-1.0)+1.0, fr = pow(1.0-max(dot(n,v),0.0),5.0), sh = max(leafGap(vW),0.12)*shadowAt(vW+n*0.06);
  vec3 c = alb*(1.0-metal)*(sky(n)*1.7+SUNC*sh*nl)+(f0+(1.0-f0)*pow(1.0-max(dot(h,v),0.0),5.0))*min(a*a/(q*q*4.0*max(nl+0.3,0.3)),14.0)*nl*SUNC*sh*0.6; vec3 env = mix(vec3(0.045,0.040,0.026),mist(r)*(0.55+0.9*texture(uTex,r.xz*0.9+r.y).r),smoothstep(-0.25,0.25,r.y)); c += env*1.25*(f0+(max(vec3(1.0-ro),f0)-f0)*fr); c += vec3(0.16,0.18,0.12)*pow(1.0-max(dot(n,v),0.0),3.0)*(0.4+2.0*pow(max(dot(-v,uSun),0.0),3.0));
  vec3 bl = uBlastP-vW; float bd = dot(bl,bl); c += alb*max(dot(n,bl/sqrt(bd+0.01)),0.0)*uBlastC/(1.0+bd*0.02); c += vC*vM.z*uGlow; o = veil(mix(c,vec3(2.4,1.6,0.9),uFlash),vW,-1.0); }`;
const AIR_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform vec3 uR, uU, uF; uniform vec2 uTan;` + COSMOS_GLSL + GROVE_GLSL + `
void main(){ vec3 d = normalize(uF+uR*v.x*uTan.x+uU*v.y*uTan.y), c = mist(d); if(d.y>0.0){ vec2 p = d.xz/(d.y+0.25)*0.55+uEye.xz*0.0016; float l = texture(uTex,p*0.9).r*0.6+texture(uTex,p*3.1).g*0.45; float k = smoothstep(0.42,0.60,l)*smoothstep(0.10,0.5,d.y); c = mix(c,vec3(0.05,0.075,0.04)+c*0.25,k*0.85); c += vec3(0.75,0.70,0.55)*smoothstep(0.42,0.30,l)*smoothstep(0.12,0.6,d.y)*(0.5+2.0*pow(max(dot(d,uSun),0.0),6.0)); } o = vec4(c,600.0); }`;
// 空気の中の光の筋（半分の細かさで求める）
const SHAFT_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform vec3 uR, uU, uF; uniform vec2 uTan; uniform sampler2D uT;` + COSMOS_GLSL + GROVE_GLSL + `
void main(){ vec3 r = uF+uR*v.x*uTan.x+uU*v.y*uTan.y, d = normalize(r); float D = min(abs(texture(uT,v*0.5+0.5).a),95.0), s = 0.0, j = fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(0.06711,0.00584)))); for(int i=0;i<14;i++){ float t = (float(i)+j)/14.0; t = t*t*D; vec3 p = uEye+d*t; s += leafGap(p)*exp(-t*0.012)*2.0*sqrt(max(t/max(D,0.1),0.001))*(0.6+0.8*texture(uTex,p.xz*0.02+p.y*0.03+uTime*0.004).r); }
  s *= D/14.0; float m = max(dot(d,uSun),0.0); o = vec4(vec3(1.0,0.78,0.46)*s*0.0085*(0.35+2.4*pow(m,4.0)),1.0); }`;
// 光の筋を足し、動いた分だけ景色をぶらす
const BLUR_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform sampler2D uT, uS; uniform vec3 uR, uU, uF, uEye; uniform vec2 uTan; uniform mat4 uWas; uniform float uAmt;
void main(){ vec2 u = v*0.5+0.5; vec4 c = texture(uT,u); vec3 s = c.rgb; if(c.a>0.0 && uAmt>0.01){ vec3 d = normalize(uF+uR*v.x*uTan.x+uU*v.y*uTan.y), w = uEye+d*c.a; vec4 q = uWas*vec4(w,1.0); if(q.w>0.05){ vec2 m = (u-(q.xy/q.w*0.5+0.5))*uAmt; float l = length(m); m *= min(1.0,0.06/max(l,1e-5)); float j = fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(0.06711,0.00584))))-0.5, n = 1.0; for(int i=-5;i<=5;i++){ if(i==0) continue; vec4 t = texture(uT,u+m*(float(i)+j)/10.0); if(t.a>0.0){ s += t.rgb; n += 1.0; } } s /= n; } }
  vec2 e = 1.0/vec2(textureSize(uS,0)); vec3 f = vec3(0.0); for(int x=0;x<4;x++) for(int y=0;y<4;y++) f += texture(uS,u+(vec2(x,y)-1.5)*e*1.25).rgb;      // 光の筋のざらつきをならす
  o = vec4(s+f/16.0,1.0); }`;

const Grove = {
  ready: false, items: [], kinds: {}, trees: new Map(), last: null,
  // ---- 森の並び。場所ごとに、いつも同じ物が立つ ----
  rnd(x, z, k) { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(k + this.seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, seed: 7,
  tree(i, k) {
    const key = i * 100003 + k; let t = this.trees.get(key); if (t !== undefined) return t;
    const C = GROVE.cell, r = (n) => this.rnd(i, k, n), x = (i + 0.15 + r(1) * 0.7) * C, z = (k + 0.15 + r(2) * 0.7) * C, open = 0.5 + 0.5 * Math.sin(x * 0.013 + 2) * Math.sin(z * 0.011 + 1); t = null;
    if (r(3) < 0.36 + open * 0.36 && Math.hypot(x, z) > 26 && !(Math.abs(x) < 9 && z < 0 && z > -130)) { const big = r(4); t = { x, z, r: 1.35 + big * big * 2.5, h: 60 + r(5) * 30, a: r(6) * 6.28, s: r(7), y: landAt(x, z) }; }
    if (this.trees.size > 9000) this.trees.clear(); this.trees.set(key, t); return t;
  },
  around(x, z, R, fn) { const C = GROVE.cell; for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++) for (let k = Math.floor((z - R) / C); k <= Math.floor((z + R) / C); k++) { const t = this.tree(i, k); if (t) fn(t); } },
  // 倒木。low は上を越え、high は下をくぐる
  log(i, k) { const L = GROVE.log, r = (n) => this.rnd(i, k, n + 40); if (r(1) > 0.62) return null; const x = (i + r(2)) * L, z = (k + r(3)) * L; if (Math.hypot(x, z) < 90) return null; const high = r(4) < 0.45, R = 0.45 + r(5) * 0.45; return { x, z, r: R, l: 11 + r(6) * 8, a: r(7) * 3.14, high, y: landAt(x, z) + (high ? 5.4 + R : R * 0.7), s: r(8) }; },
  logs(x, z, R, fn) { const L = GROVE.log; for (let i = Math.floor((x - R) / L); i <= Math.floor((x + R) / L); i++) for (let k = Math.floor((z - R) / L); k <= Math.floor((z + R) / L); k++) { const g = this.log(i, k); if (g) fn(g); } },

  init() {
    const gl = Render.gl, P = (v, f) => Render.program(v, f); Cosmos.base();
    this.plant = P(PLANT_VS, PLANT_FS); this.cast = P(PLANT_VS, '#version 300 es\nprecision lowp float; void main(){}'); this.land = P(LAND_VS, LAND_FS); this.ride = P(MODEL_VS, RIDE_FS); this.rideCast = P(MODEL_VS, '#version 300 es\nprecision lowp float; void main(){}'); this.air = P(FULL_VS, AIR_FS); this.shaft = P(FULL_VS, SHAFT_FS); this.blur = P(FULL_VS, BLUR_FS);
    for (const k in BIKES) Cosmos.add(k, BIKES[k]());
    // くり返して使える、まだら模様。r 雲、g 裂け目、b こまかな粒、a 大きな雲
    const N = 256, px = new Uint8Array(N * N * 4), grid = (n, s) => { const R = makeRng(s), g = Float32Array.from({ length: n * n }, R); return (u, v) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (c, d) => g[(d % n) * n + c % n]; return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); }; };
    const g = [5, 10, 20, 40, 80, 128].map((n, i) => grid(n, i + 3)), w = [4, 8, 16].map((n, i) => grid(n, i + 21)), cr = [12, 24, 48].map((n, i) => grid(n, i + 31));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, f = g.map((k) => k(u, v)), i = (y * N + x) * 4, S = (k) => clamp((k - 0.5) * 1.5 + 0.5, 0, 1) * 255; px[i] = S(f[0] * 0.36 + f[1] * 0.27 + f[2] * 0.17 + f[3] * 0.12 + f[4] * 0.08); px[i + 1] = clamp(cr.reduce((s, k, n) => s + Math.min(1, Math.abs(k(u, v) - 0.5) * 3.6) * [0.5, 0.3, 0.2][n], 0), 0, 1) * 255; px[i + 2] = S(f[3] * 0.3 + f[4] * 0.35 + f[5] * 0.35); px[i + 3] = S(w[0](u, v) * 0.5 + w[1](u, v) * 0.32 + w[2](u, v) * 0.18); }
    const tex = (src, wrap, w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); w ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    gl.activeTexture(gl.TEXTURE0); this.noise = tex(px, gl.REPEAT, N, N); this.fern = tex(this.leaf(false), gl.CLAMP_TO_EDGE); this.twig = tex(this.leaf(true), gl.CLAMP_TO_EDGE);
    // 形
    const inst = (d) => { const vao = gl.createVertexArray(), b = gl.createBuffer(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); [3, 3, 2].reduce((o, n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); return o + n * 4; }, 0); gl.bindBuffer(gl.ARRAY_BUFFER, buf); [3, 3, 4, 1].reduce((o, n, i) => { gl.enableVertexAttribArray(i + 3); gl.vertexAttribPointer(i + 3, n, gl.FLOAT, false, 44, o); gl.vertexAttribDivisor(i + 3, 1); return o + n * 4; }, 0); gl.bindVertexArray(null); return { vao, buf, n: d.length / 8, d: [], count: 0 }; };
    const strip = (rows) => { const d = [], M = rows[0].length, nor = (i, j) => { const a = rows[Math.min(rows.length - 1, i + 1)][j], b = rows[Math.max(0, i - 1)][j], c = rows[i][Math.min(M - 1, j + 1)], e = rows[i][Math.max(0, j - 1)]; return V.norm(V.cross([0, 1, 2].map((k) => c[k] - e[k]), [0, 1, 2].map((k) => a[k] - b[k]))); }; for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < M; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const r = rows[i + a][j + b]; d.push(r[0], r[1], r[2], ...nor(i + a, j + b), r[3], r[4]); } return d; };
    const flare = [[-0.02, 1.9], [0, 1.75], [0.008, 1.42], [0.02, 1.2], [0.045, 1.07], [0.1, 1], [0.25, 0.9], [0.5, 0.72], [0.8, 0.45], [1, 0.25]], round = (list, lobes) => strip(list.map(([y, r]) => Array.from({ length: 29 }, (_, j) => { const a = -j / 28 * Math.PI * 2, k = r + (r - 1 > 0 ? (r - 1) * (0.75 * Math.sin(a * 5) + 0.35 * Math.sin(a * 3 + 1)) * lobes : 0) + 0.035 * Math.sin(a * 4 + y * 9); return [Math.cos(a) * k, y, Math.sin(a) * k, j / 28, y]; })));
    const frond = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, lift = 0.55 + (i % 3) * 0.28; frond.push(...strip(Array.from({ length: 6 }, (_, k) => { const t = k / 5, out = t * (1.05 - lift * 0.25), y = lift * (1.35 * t - 1.15 * t * t); return [-0.5, 0, 0.5].map((s) => { const w = 0.40 * s, x = out, z = w; return [x * Math.cos(a) - z * Math.sin(a), y - Math.abs(s) * 0.07, x * Math.sin(a) + z * Math.cos(a), s + 0.5, t]; }); }))); }
    const bough = strip(Array.from({ length: 5 }, (_, k) => { const t = k / 4; return [-0.5, 0, 0.5].map((s) => [t, 0.05 * t - 0.30 * t * t - Math.abs(s) * 0.12, s * 0.62, s + 0.5, t]); }));
    this.kinds = { trunk: inst(round(flare, 1)), log: inst(round([[-0.5, 0.001], [-0.5, 1], [-0.25, 0.97], [0, 0.93], [0.25, 0.9], [0.5, 0.84], [0.5, 0.001]], 0)), fern: inst(frond), bough: inst(bough), rock: inst(strip(Array.from({ length: 13 }, (_, i) => { const u = i / 12 * Math.PI; return Array.from({ length: 21 }, (_, j) => { const a = -j / 20 * Math.PI * 2, d = [Math.cos(a) * Math.sin(u), -Math.cos(u), Math.sin(a) * Math.sin(u)], k = 0.9 + 0.13 * Math.sin(d[0] * 4 + d[1] * 3) + 0.10 * Math.sin(d[2] * 6 - d[1] * 5 + 1) + 0.05 * Math.sin(d[0] * 11 + d[2] * 9); return [d[0] * k, d[1] * k, d[2] * k, 0, 0]; }); }))) };
    const G = [], S = 3.2, n = 74; for (let i = -n; i < n; i++) for (let k = -n; k < n; k++) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) G.push((i + a) * S, (k + b) * S); this.ground = { vao: gl.createVertexArray(), n: G.length / 2, s: S }; gl.bindVertexArray(this.ground.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(G), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048); Cosmos.wrap(gl.TEXTURE_2D, gl.NEAREST); this.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.ready = true;
  },
  // シダの葉と、針葉樹の枝。その場で絵に描く
  leaf(twig) {
    const W = 256, H = 512, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), R = makeRng(twig ? 5 : 9); c.width = W; c.height = H; x.lineCap = 'round';
    const line = (a, b, d, e, w, s) => { x.lineWidth = w; x.strokeStyle = s; x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); };
    if (twig) {      // 根もとが上（v=0）、先が下
      const needles = (a, b, d, e, l) => { const n = Math.hypot(d - a, e - b) / 2.2, an = Math.atan2(e - b, d - a); for (let i = 0; i < n; i++) { const t = i / n, p = a + (d - a) * t, q = b + (e - b) * t; for (const s of [-1, 1]) { const g = an + s * (0.75 + R() * 0.35), k = l * (0.45 + R() * 0.4) * (1.1 - t * 0.5), L = 70 + R() * 75; line(p, q, p + Math.cos(g) * k, q + Math.sin(g) * k, 1.7, `rgb(${L * 0.72 + 20 | 0},${L + 45 | 0},${L * 0.42 + 14 | 0})`); } } line(a, b, d, e, 2, 'rgb(92,70,48)'); };
      line(W / 2, 0, W / 2, H * 0.95, 5, 'rgb(84,62,44)');
      for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const t = 0.04 + (i + R() * 0.4) / 12 * 0.9, y = t * H, l = W * 0.46 * Math.sin(Math.min(1, t * 1.6 + 0.35) * 1.7) * (1.08 - t * 0.62) * (0.8 + R() * 0.3), a = 0.65 + R() * 0.3; const ex = W / 2 + s * Math.cos(a) * l, ey = y + Math.sin(a) * l; needles(W / 2, y, ex, ey, 15); for (let j = 1; j < 4; j++) { const u = j / 4, bx = lerp(W / 2, ex, u), by = lerp(y, ey, u); needles(bx, by, bx + s * 10 + R() * 8, by + 30 + R() * 14, 11); } }
      needles(W / 2, H * 0.8, W / 2, H * 0.985, 15);
    } else {
      for (let i = 0; i < 34; i++) for (const s of [-1, 1]) { const t = 0.07 + i / 34 * 0.92, y = t * H, l = W * 0.47 * Math.pow(Math.sin(Math.min(1, t * 1.25 + 0.12) * 1.75), 0.8) * Math.pow(1.02 - t, 0.62) * 1.45, tip = 0.34; for (let j = 0; j < 15; j++) { const u = (j + 0.5) / 15, bx = W / 2 + s * Math.min(l, W * 0.48) * u, by = y + l * u * tip, w = Math.max(1.4, 7.6 * (1 - u * 0.75) * (1.1 - t * 0.55)), L = 108 + R() * 55 - u * 10; for (const q of [-1, 1]) { x.fillStyle = `rgb(${L * 0.66 | 0},${L + 32 | 0},${L * 0.30 | 0})`; x.beginPath(); x.ellipse(bx + s * 2, by + q * w * 0.62, w * 0.85, Math.max(1.3, 3.1 * (1.1 - u * 0.5)), s * q * 0.95, 0, 7); x.fill(); } } line(W / 2, y, W / 2 + s * Math.min(l, W * 0.48), y + l * tip, 1.6, 'rgb(118,140,62)'); }
      line(W / 2, 0, W / 2, H, 4, 'rgb(128,112,62)');
    }
    const d = x.getImageData(0, 0, W, H), p = d.data, m = twig ? [70, 112, 48] : [88, 142, 44]; for (let i = 0; i < p.length; i += 4) if (p[i + 3] < 200) { const k = p[i + 3] / 200; for (let j = 0; j < 3; j++) p[i + j] = p[i + j] * k + m[j] * (1 - k); } return d;
  },
  // 見える範囲の物を並べ直す。少し進むか、向きが変わった時だけ
  gather(eye, yaw) {
    const L = this.last; if (L && Math.hypot(eye[0] - L.x, eye[2] - L.z) < 7 && Math.abs(yaw - L.yaw) < 0.12) return; this.last = { x: eye[0], z: eye[2], yaw };
    const K = this.kinds, F = [-Math.sin(yaw), -Math.cos(yaw)], X = eye[0], Z = eye[2], low = Touch.on, see = (x, z, r, m = 14) => { const a = x - X, b = z - Z, l = Math.hypot(a, b); return l < m + 8 || (l < r && (a * F[0] + b * F[1]) > l * 0.30 - m); }, put = (k, p, s, q, r) => K[k].d.push(p[0], p[1], p[2], s[0], s[1], s[2], q[0], q[1], q[2], q[3], r), turn = (a, b, c) => Q.mul(Q.yaw(a), Q.mul([0, 0, Math.sin(b / 2), Math.cos(b / 2)], [Math.sin(c / 2), 0, 0, Math.cos(c / 2)]));
    for (const k in K) K[k].d.length = 0;
    this.around(X, Z, low ? 190 : GROVE.view, (t) => {
      const d = Math.hypot(t.x - X, t.z - Z); if (!see(t.x, t.z, low ? 190 : GROVE.view) && d > 75) return; put('trunk', [t.x, t.y - 0.3, t.z], [t.r, t.h, t.r], turn(t.a, 0, 0), t.s); if (!see(t.x, t.z, 170)) return;
      const n = low ? 9 : 15; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, a = i * 2.4 + t.a, l = (9 - u * 5) * (0.8 + 0.4 * ((i * 0.618 + t.s) % 1)), h = t.h * (0.30 + u * 0.66); put('bough', [t.x + Math.cos(a) * t.r * 0.5, t.y + h, t.z - Math.sin(a) * t.r * 0.5], [l, l, l], turn(a, -0.12 - t.s * 0.2, (t.s - 0.5) * 0.6), (i * 0.37 + t.s) % 1); }
      if (d < 75) for (let i = 0; i < 5; i++) { const a = t.a + i * 1.26, r = t.r * 1.75 + 0.3 + (i * 0.31 + t.s) % 0.6, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, s = 0.9 + (i * 0.43 + t.s) % 0.8; put('fern', [x, landAt(x, z) - 0.05, z], [s, s, s], turn(a, 0, 0), (i * 0.29 + t.s) % 1); }
    });
    const C = GROVE.fern, R = low ? 42 : GROVE.fernView; for (let i = Math.floor((X - R) / C); i <= (X + R) / C; i++) for (let k = Math.floor((Z - R) / C); k <= (Z + R) / C; k++) {
      const r = (n) => this.rnd(i, k, n + 80), x = (i + r(1)) * C, z = (k + r(2)) * C; if (!see(x, z, R, 5)) continue; const patch = Math.sin(x * 0.09 + 1.7 * Math.sin(z * 0.05)) + Math.sin(z * 0.11 + x * 0.03), t = r(3); if (t > 0.50 + patch * 0.26) { if (t > 0.968) { const s = 0.35 + r(4) * 1.0; put('rock', [x, landAt(x, z) - s * 0.25, z], [s * 1.2, s * 0.8, s], turn(r(5) * 6, 0.2, 0), r(6)); } continue; } const s = 0.6 + r(4) * 1.15; put('fern', [x, landAt(x, z) - 0.06, z], [s, s * (0.8 + r(6) * 0.4), s], turn(r(5) * 6.28, 0, 0), r(7));
    }
    const J = 13, D = low ? 70 : 115; for (let i = Math.floor((X - D) / J); i <= (X + D) / J; i++) for (let k = Math.floor((Z - D) / J); k <= (Z + D) / J; k++) {      // 若木。当たらない
      const r = (n) => this.rnd(i, k, n + 120), x = (i + r(1)) * J, z = (k + r(2)) * J; if (r(3) > 0.42 || !see(x, z, D) || (Math.abs(x) < 6 && z < 20 && z > -130)) continue; const h = 3 + r(4) * 6, y = landAt(x, z), n = low ? 9 : 20; put('trunk', [x, y - 0.1, z], [h * 0.012, h, h * 0.012], [0, 0, 0, 1], r(5)); for (let j = 0; j < n; j++) { const u = (j + 0.4) / n, l = h * 0.34 * (1.08 - u) + 0.35; put('bough', [x, y + h * (0.08 + u * 0.88), z], [l, l * 1.4, l * 1.25], turn(j * 2.4 + r(6) * 6, 0.12, 0), (j * 0.31 + r(7)) % 1); }
    }
    this.logs(X, Z, 170, (g) => { if (!see(g.x, g.z, 170, 30)) return; const q = Q.mul(Q.yaw(g.a), [0, 0, Math.SQRT1_2, Math.SQRT1_2]); put('log', [g.x, g.y, g.z], [g.r, g.l * 2, g.r], q, g.s); if (g.high) for (const s of [-1, 1]) { const x = g.x + Math.cos(g.a) * g.l * 0.96 * s, z = g.z - Math.sin(g.a) * g.l * 0.96 * s, y = landAt(x, z); put('trunk', [x, y - 0.3, z], [g.r * 1.5, (g.y - y) * 1.25 + 0.6, g.r * 1.5], [0, 0, 0, 1], g.s); } });
    const gl = Render.gl; for (const k in K) { const o = K[k]; o.count = o.d.length / 11; { const D = o.d, ix = Array.from({ length: o.count }, (_, i) => [i * 11, (D[i * 11] - X) ** 2 + (D[i * 11 + 2] - Z) ** 2]).sort((a, b) => a[1] - b[1]); o.d = ix.flatMap(([i]) => D.slice(i, i + 11)); }      // 手前から描くと、隠れる所を描かずに済む
      gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(o.d), gl.DYNAMIC_DRAW); }
  },
  // なめらかに動かない機械では、細かさを少しずつ下げる。下げても速くならなければ、そこで止める
  fine: 1, watch: null,
  pace() {
    const n = performance.now(), w = this.watch || (this.watch = { t: n, sum: 0, n: 0, last: 0, stop: false }), d = n - w.t; w.t = n; if (w.stop || d > 200 || !Game.running) { w.sum = w.n = 0; return; } w.sum += d; if (++w.n < 70) return;
    const a = w.sum / w.n; w.sum = w.n = 0; if (a < 20.5) return; if (w.last && a > w.last * 0.94) { w.stop = true; return; } w.last = a; if (this.fine > 0.45) this.fine *= 0.78; else w.stop = true;
  },
  put(mesh, p, q, s, o = {}) { this.items.push({ mesh, p, q, s: typeof s === 'number' ? [s, s, s] : s, ...o }); },

  frame(cam, time, blur) {
    const gl = Render.gl, X = Cosmos; if (!this.ready) this.init(); Render.resize(); const W = Render.canvas.width, H = Render.canvas.height; this.pace(); X.size(W, H, (Touch.on ? 0.75e6 : 1.25e6) * this.fine); const w = X.w, h = X.h, asp = w / h, tan = Math.tan(cam.fov / 2), bind = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
    this.gather(cam.p, Math.atan2(-cam.fwd[0], -cam.fwd[2]));
    const vp = M4.mul(M4.perspective(cam.fov, asp, 0.15, 900), M4.view(cam.right, cam.up, cam.fwd, cam.p)), lr = V.norm(V.cross([0, 1, 0], LIGHT)), lu = V.cross(LIGHT, lr), ext = 58, tx = 2 * ext / 2048, at = cam.p.map((x, i) => x + (i === 1 ? 0 : cam.fwd[i] * 38)), sa = Math.round(V.dot(at, lr) / tx) * tx, sb = Math.round(V.dot(at, lu) / tx) * tx, sc = V.dot(at, LIGHT), lvp = M4.mul(M4.ortho(ext, ext, 150), M4.view(lr, lu, LIGHT.map((x) => -x), [0, 1, 2].map((i) => lr[i] * sa + lu[i] * sb + LIGHT[i] * sc)));
    const K = this.kinds, batch = (u, k, kind) => { const o = K[k]; if (!o.count) return; if (u.uKind) gl.uniform1i(u.uKind, kind); gl.bindVertexArray(o.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, o.n, o.count); }, one = (u, it) => { const m = X.mesh[it.mesh]; gl.uniform3fv(u.uP, it.p); gl.uniform4fv(u.uQ, it.q); gl.uniform3fv(u.uS, it.s); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    bind(1, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    gl.useProgram(this.cast.p); gl.uniformMatrix4fv(this.cast.u.uVP, false, lvp); for (const k of ['trunk', 'log', 'rock']) batch(this.cast.u, k, 0); gl.useProgram(this.rideCast.p); gl.uniformMatrix4fv(this.rideCast.u.uVP, false, lvp); for (const it of this.items) one(this.rideCast.u, it); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, X.ms); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); bind(1, this.shTex); bind(0, this.noise);
    const use = (p) => { const u = p.u; gl.useProgram(p.p); if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp); if (u.uLVP) gl.uniformMatrix4fv(u.uLVP, false, lvp); if (u.uEye) gl.uniform3fv(u.uEye, cam.p); if (u.uSun) gl.uniform3fv(u.uSun, LIGHT); if (u.uTime) gl.uniform1f(u.uTime, time); if (u.uTex) gl.uniform1i(u.uTex, 0); if (u.uSh) gl.uniform1i(u.uSh, 1); if (u.uR) { gl.uniform3fv(u.uR, cam.right); gl.uniform3fv(u.uU, cam.up); } if (u.uF) gl.uniform3fv(u.uF, cam.fwd); if (u.uTan) gl.uniform2f(u.uTan, tan * asp, tan); return u; };
    let u = use(this.ride); gl.uniform3fv(u.uBlastP, X.blast ? X.blast.p : [0, 1e5, 0]); gl.uniform3fv(u.uBlastC, X.blast ? X.blast.c : [0, 0, 0]); for (const it of this.items) { gl.uniform1f(u.uFlash, it.flash || 0); gl.uniform1f(u.uSeed, it.seed || 0); gl.uniform1f(u.uGlow, it.glow ?? 1); one(u, it); }
    u = use(this.plant); gl.uniform1i(u.uLeaf, 2); bind(2, this.twig); batch(u, 'trunk', 0); batch(u, 'log', 0); batch(u, 'rock', 3);
    const S = this.ground.s; u = use(this.land); gl.uniform2f(u.uAt, Math.round(cam.p[0] / S) * S, Math.round(cam.p[2] / S) * S); gl.bindVertexArray(this.ground.vao); gl.drawArrays(gl.TRIANGLES, 0, this.ground.n);
    u = use(this.plant); batch(u, 'bough', 2); bind(2, this.fern); batch(u, 'fern', 1);
    use(this.air); gl.depthMask(false); gl.bindVertexArray(Render.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); X.sparks(vp, cam);
    const L = X.levels; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, X.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, L[0].f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(Render.empty); const to = (o) => { gl.bindFramebuffer(gl.FRAMEBUFFER, o.f); gl.viewport(0, 0, o.w, o.h); };
    to(L[1]); u = use(this.shaft); bind(2, L[0].t); gl.uniform1i(u.uT, 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
    to(X.extra); u = use(this.blur); bind(1, L[1].t); gl.uniform1i(u.uT, 2); gl.uniform1i(u.uS, 1); gl.uniformMatrix4fv(u.uWas, false, this.was || vp); gl.uniform1f(u.uAmt, X.fmt[0] === gl.RGBA16F ? blur : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); this.was = vp;
    bind(1, null); bind(2, null); X.finish(X.extra, W, H, time);
  },
};
