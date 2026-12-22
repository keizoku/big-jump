'use strict';
// 宇宙だけの、実写に近い描き方。ほかの場所の漫画風の描き方（js/render.js）とは別に動く。
//   太陽の光と影、金属の照り返し、星雲の映りこみを計算し、明るい所はにじませて、最後にカメラのような色へ整える
//   形はすべてここで組み立てる（画像や模型のファイルは使わない）
const SUN = V.norm([0.74, 0.40, 0.42]), GIANT = V.norm([-0.50, 0.10, -0.86]), RINGS = V.norm([0.36, 0.90, 0.24]);      // 太陽、惑星の方向、環の傾き
const COSMOS_GLSL = `
vec3 rot(vec4 q, vec3 v){ vec3 t = 2.0*cross(q.xyz,v); return v + q.w*t + cross(q.xyz,t); }
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float h3(vec3 p){ p = fract(p*0.1031); p += dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); vec2 e = vec2(0,1);
  return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i=0;i<6;i++){ s += a*n3(p); p = p*2.03+vec3(17.1,9.2,5.7); a *= 0.5; } return s; }
`;
const COSMOS_HEAD = '#version 300 es\nprecision highp float; precision highp sampler2D; precision highp samplerCube;\n';
const FULL_VS = '#version 300 es\nout vec2 v; void main(){ v = vec2(gl_VertexID==1?3.0:-1.0, gl_VertexID==2?3.0:-1.0); gl_Position = vec4(v,1.0,1.0); }';

const MODEL_VS = COSMOS_HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec3 aM;
uniform mat4 uVP; uniform vec3 uP, uS; uniform vec4 uQ; out vec3 vO, vW, vN, vL; out vec3 vC, vM;` + COSMOS_GLSL + `
void main(){ vO = aP; vL = aN; vC = aC; vM = aM; vN = rot(uQ,aN/uS); vW = uP+rot(uQ,aP*uS); gl_Position = uVP*vec4(vW,1.0); }`;

const MODEL_FS = COSMOS_HEAD + `in vec3 vO, vW, vN, vL, vC, vM; out vec4 o;
uniform vec3 uEye, uSun, uGiant, uTint, uBlastP, uBlastC; uniform vec4 uQ; uniform float uRock, uFlash, uSeed, uSelf, uGlow; uniform mat4 uLVP; uniform sampler2D uSh; uniform samplerCube uNeb;` + COSMOS_GLSL + `
float shade(vec3 n){ if(uSelf<0.5) return 1.0; vec3 s = (uLVP*vec4(vW+n*0.03,1.0)).xyz*0.5+0.5; if(any(lessThan(s,vec3(0.0)))||any(greaterThan(s,vec3(1.0)))) return 1.0;
  float k = 0.0; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) k += step(s.z-0.0012, texture(uSh,s.xy+vec2(x,y)/1024.0).r); return k/9.0; }
vec3 light(vec3 n, vec3 v, vec3 l, vec3 alb, float ro, vec3 f0, float metal){
  float nl = max(dot(n,l),0.0); if(nl<=0.0) return vec3(0.0); vec3 h = normalize(v+l); float nh = max(dot(n,h),0.0), nv = max(dot(n,v),0.05), a = ro*ro, a2 = a*a, q = nh*nh*(a2-1.0)+1.0, k = (ro+1.0)*(ro+1.0)/8.0;
  vec3 F = f0+(1.0-f0)*pow(1.0-max(dot(h,v),0.0),5.0); float D = a2/(3.1416*q*q), G = 1.0/((nl*(1.0-k)+k)*(nv*(1.0-k)+k))*0.25;
  return (alb*(1.0-metal)*(1.0-F)+F*D*G*3.1416)*nl; }
void main(){
  vec3 n = normalize(vN), v = normalize(uEye-vW), alb = vC, e = vec3(0.0); float ro = vM.x, metal = vM.y; if(dot(n,v)<0.0 && uRock<0.5) n = -n;
  if(uRock>0.5){                                             // 小惑星：こまかな凹凸、ちり、クレーターの明るい縁
    vec3 p = vO*5.0+uSeed; vec2 d = vec2(0.02,0.0); float px = length(fwidth(vO)), near = 1.0-smoothstep(0.01,0.06,px);
    #define B(q) (n3(q)*0.6+n3((q)*3.1)*0.3+n3((q)*9.0)*0.16*near+n3((q)*23.0)*0.07*near)
    float b = B(p); vec3 g = vec3(B(p+d.xyy)-b,B(p+d.yxy)-b,B(p+d.yyx)-b)/d.x; n = normalize(n-rot(uQ,g-vL*dot(g,vL))*0.16);
    alb *= uTint*(0.55+0.75*b)*(0.8+0.4*n3(vO*2.0+uSeed)); alb = mix(alb, alb*vec3(1.25,1.0,0.78), smoothstep(0.5,0.75,n3(vO*1.6+uSeed*2.0))*0.6);
  } else if(vM.z<0.01 && ro>0.12 && uSeed>-0.5){                           // 機体：外板の継ぎ目、色むら、よごれ、はげた塗装
    vec3 a = abs(vL); vec2 u = a.x>a.y&&a.x>a.z ? vO.zy : a.y>a.z ? vO.xz : vO.xy; float px = max(length(fwidth(u)),1e-4), fine = 1.0-smoothstep(0.02,0.09,px);
    vec2 g = u*vec2(1.9,1.35); g.x += step(0.5,h1(vec2(floor(g.y),3.0)))*0.5; vec2 id = floor(g), f = abs(fract(g)-0.5); float r = h1(id+uSeed), seam = 0.5-max(f.x,f.y);
    float line = (1.0-smoothstep(0.006,0.012+px*1.6,seam))*fine; vec2 g2 = u*5.0; float r2 = h1(floor(g2)+7.0), seam2 = 0.5-max(abs(fract(g2.x)-0.5),abs(fract(g2.y)-0.5));
    alb *= 0.86+0.22*r; ro = clamp(ro+(r-0.5)*0.22,0.13,1.0); alb *= 1.0-0.62*line; alb *= 1.0-0.35*(1.0-smoothstep(0.01,0.03+px*5.0,seam2))*step(0.72,r2)*fine; alb *= 1.0-0.22*step(0.9,r2)*fine;
    float dirt = fbm(vec3(vO.x*2.2,vO.y*2.2,vO.z*0.8)+uSeed); alb *= mix(1.0,0.45,smoothstep(0.42,0.72,dirt)); ro = mix(ro,0.85,smoothstep(0.42,0.72,dirt)*0.6);
    float chip = smoothstep(0.76,0.80,n3(vO*14.0)*0.6+dirt*0.55)*fine; alb = mix(alb,vec3(0.32),chip); metal = mix(metal,0.9,chip);
  }
  vec3 f0 = mix(vec3(0.045),alb,metal), c = light(n,v,uSun,alb,ro,f0,metal)*vec3(3.5,3.25,2.95)*shade(n);
  float up = max(dot(n,uGiant)*0.6+0.4,0.0); c += alb*(1.0-metal*0.6)*(vec3(0.15,0.10,0.065)*up*up+vec3(0.035,0.042,0.065));                 // 惑星からの照り返しと、うすい星明かり
  vec3 rf = reflect(-v,n), env = textureLod(uNeb,rf,1.0+ro*6.0).rgb; env *= env; float fr = pow(1.0-max(dot(n,v),0.0),5.0);
  if(uRock<0.5){ env = env*2.2+vec3(0.05,0.055,0.075)+vec3(0.55,0.36,0.22)*smoothstep(0.80-ro*0.5,1.0,dot(rf,uGiant)); c += env*(f0+(max(vec3(1.0-ro),f0)-f0)*fr); c += vec3(0.05,0.07,0.11)*pow(1.0-max(dot(n,v),0.0),3.0); }
  vec3 bl = uBlastP-vW; float bd = dot(bl,bl); c += light(n,v,bl/sqrt(bd+0.01),alb,max(ro,0.35),f0,metal)*uBlastC/(1.0+bd*0.004);
  c += vC*vM.z*uGlow; o = vec4(mix(c,vec3(2.2,1.7,1.2),uFlash),1.0);
}`;

// 星雲。重いので、始める時に1度だけ、まわり全体（6面）へ描いておく
const NEBULA_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform vec3 uX, uY, uZ;` + COSMOS_GLSL + `
void main(){
  vec3 d = normalize(uZ+uX*v.x+uY*v.y), p = d*2.1+vec3(3.7,1.2,8.4), w = vec3(fbm(p+1.7),fbm(p*1.1+9.2),fbm(p*0.9+15.4))-0.5;
  float a = fbm(p+w*2.2), b = fbm(p*1.7+w*3.0+4.0), f = fbm(p*4.6+w*4.0+21.0), band = dot(d,normalize(vec3(0.30,0.86,-0.42)))+(a-0.5)*0.24;
  float milk = exp(-band*band*17.0), dust = smoothstep(0.40,0.64,fbm(d*5.2+w*2.6+30.0))*exp(-band*band*52.0);
  vec3 c = vec3(0.0016,0.0020,0.0036)+mix(vec3(0.030,0.034,0.050),vec3(0.105,0.078,0.056),smoothstep(0.35,0.7,b))*milk*(0.35+0.9*f);
  float m1 = smoothstep(0.1,0.95,dot(d,normalize(vec3(0.55,0.26,-0.80)))), m2 = smoothstep(0.3,1.0,dot(d,normalize(vec3(-0.5,-0.35,0.8))));
  float g1 = smoothstep(0.43,0.80,a*0.65+f*0.42)*m1, g2 = smoothstep(0.45,0.80,b*0.6+f*0.45)*m2;
  c += g1*mix(vec3(0.27,0.055,0.045),vec3(0.09,0.17,0.24),smoothstep(0.42,0.62,b))*1.15+pow(g1,3.0)*vec3(0.70,0.42,0.28);
  c += g2*mix(vec3(0.04,0.10,0.19),vec3(0.16,0.06,0.15),smoothstep(0.4,0.6,a))*0.9;
  c *= 1.0-0.86*dust; c *= 1.0-0.75*smoothstep(0.52,0.68,fbm(p*3.1-w*3.4+50.0))*max(m1,m2);
  c *= 0.36; c = mix(c,c*c*7.0,0.35); o = vec4(sqrt(max(c,0.0)),1.0);
}`;

const COSMOS_SKY_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform vec3 uR, uU, uF, uSun, uGiant, uRing; uniform vec2 uTan; uniform float uPx, uTime; uniform samplerCube uNeb;` + COSMOS_GLSL + `
const float R = 0.25;
float ringAt(float r){ if(r<1.28||r>2.32) return 0.0; float k = 0.35+0.65*n3(vec3(r*26.0,1.0,2.0)); k *= 0.55+0.45*n3(vec3(r*90.0,4.0,2.0)); k *= mix(0.35,1.0,smoothstep(1.28,1.58,r)); k *= 1.0-0.93*smoothstep(0.012,0.0,abs(r-1.96)-0.028); return k*smoothstep(1.28,1.34,r)*smoothstep(2.32,2.27,r); }
void main(){
  vec3 d = normalize(uF+uR*v.x*uTan.x+uU*v.y*uTan.y), nb = texture(uNeb,d).rgb, c = nb*nb;
  vec3 a = abs(d); vec2 g = a.x>a.y&&a.x>a.z ? d.yz/a.x+vec2(sign(d.x)*7.0,0.0) : a.y>a.z ? d.xz/a.y+vec2(0.0,sign(d.y)*9.0) : d.xy/a.z+vec2(sign(d.z)*13.0,5.0);
  float dens = 0.25+min(1.0,dot(c,vec3(16.0)));
  for(int i=0;i<3;i++){                                      // 星。まばたきはしない（宇宙には空気がない）
    float S = i==0?26.0:i==1?80.0:190.0; vec2 q = g*S, id = floor(q); float r = h1(id+float(i)*31.7), on = step(1.0-(i==0?0.35:i==1?0.22:0.26*dens),r), m = fract(r*917.3); vec2 at = 0.06+0.88*vec2(h1(id+3.7),h1(id+8.1));
    float l = length(fract(q)-at)/S, s = max(uPx*0.85,0.00042)*(i==0?1.0+m*m*0.7:1.0), br = i==0?0.25+5.0*pow(m,9.0):i==1?0.06+0.7*pow(m,5.0):0.02+0.16*m*m*m; float t = fract(r*331.9);
    c += on*br*exp(-l*l/(s*s))*mix(mix(vec3(1.0,0.62,0.38),vec3(1.0,0.95,0.88),smoothstep(0.0,0.45,t)),vec3(0.62,0.76,1.0),smoothstep(0.55,1.0,t)); }
  float ang = acos(clamp(dot(d,uSun),-1.0,1.0)); vec3 sun = vec3(1.0,0.93,0.82)*(70.0*(1.0-smoothstep(0.0125,0.0140,ang))+0.9*exp(-ang*26.0)+0.10*exp(-ang*5.0));
  // 惑星と環。球と板に光線を当てて求める
  float b = dot(d,uGiant), h = sqrt(max(1.0-b*b,0.0)), edge = b>0.0 ? 1.0-smoothstep(R-uPx,R+uPx,h) : 0.0, tp = b-sqrt(max(R*R-h*h,0.0)), dn = dot(d,uRing), tr = dot(uGiant,uRing)/(abs(dn)<1e-4?1e-4:dn);
  vec3 rp = d*tr-uGiant; float rr = length(rp)/R, ring = tr>0.0 ? ringAt(rr) : 0.0; vec3 rc = vec3(0.0);
  if(ring>0.0){ float s = dot(rp,uSun), sh = s<0.0 ? smoothstep(R*0.97,R*1.03,length(rp-uSun*s)) : 1.0; rc = mix(vec3(0.62,0.50,0.38),vec3(0.80,0.74,0.66),n3(vec3(rr*14.0,7.0,1.0)))*(0.012+0.50*sh); }
  if(b>0.0){ float nl = dot(normalize(d-uGiant*b),uSun); c += vec3(0.32,0.44,0.70)*exp(-max(h-R,0.0)/0.0045)*smoothstep(-0.25,0.7,nl)*0.40; }
  if(edge>0.0){
    vec3 n = normalize(d*tp-uGiant), x = normalize(cross(uRing,vec3(0,0,1))), y = cross(uRing,x); float la = dot(n,uRing); vec3 q = vec3(dot(n,x),dot(n,y),la);
    float tu = fbm(vec3(q.xy*2.5,la*11.0)+uTime*0.002)-0.5, t2 = fbm(vec3(q.xy*7.0+tu*3.0,la*30.0))-0.5, k = la*8.0+tu*1.15+t2*0.35;
    float s1 = n3(vec3(k*1.3,2.0,5.0)), s2 = n3(vec3(k*3.7,8.0,1.0)); vec3 pc = mix(vec3(0.50,0.29,0.16),vec3(0.86,0.70,0.50),s1); pc = mix(pc,vec3(0.93,0.84,0.70),smoothstep(0.55,0.9,s2)*0.6); pc = mix(pc,vec3(0.36,0.17,0.10),smoothstep(0.62,0.9,n3(vec3(k*2.1,31.0,3.0)))*0.6); pc *= 0.88+0.5*t2;
    vec2 sp = vec2(atan(q.y,q.x)+1.9,(la+0.30)*2.6); float st = length(sp*vec2(1.0,1.5)); pc = mix(pc,vec3(0.62,0.26,0.14)*(0.8+0.5*fbm(vec3(sp*9.0,st*8.0))),smoothstep(0.34,0.22,st)*0.8);      // 大きな嵐
    float nl = dot(n,uSun), li = smoothstep(-0.06,0.28,nl)*max(nl,0.0)+0.02*smoothstep(-0.12,0.05,nl); vec3 sp3 = n*R; float ts = -dot(sp3,uRing)/dot(uSun,uRing); if(ts>0.0) li *= 1.0-0.78*ringAt(length(sp3+uSun*ts)/R);
    float rim = pow(1.0-max(dot(n,-d),0.0),3.0); vec3 pl = pc*pc*li*1.25+vec3(0.55,0.66,0.85)*rim*max(nl+0.12,0.0)*0.75; pl *= mix(vec3(1.0,0.55,0.32),vec3(1.0),smoothstep(-0.02,0.30,nl)); c = mix(c,pl,edge); sun *= 1.0-edge; }
  if(ring>0.0 && (tr<tp||edge<=0.0||h>R)) c = mix(c,rc,ring*0.93);
  // 小さな月
  vec3 mo = normalize(vec3(-0.93,0.30,0.10)); float mb = dot(d,mo), mh = sqrt(max(1.0-mb*mb,0.0)), mr = 0.030; if(mb>0.0&&mh<mr+uPx){ vec3 n = normalize(d*(mb-sqrt(max(mr*mr-mh*mh,0.0)))-mo); float k = fbm(n*3.2+4.0), cr = n3(n*9.0); c = mix(c,vec3(0.50,0.48,0.46)*(0.45+0.9*k)*(0.8+0.3*cr)*smoothstep(-0.03,0.20,dot(n,uSun))*max(dot(n,uSun),0.0)*1.3,1.0-smoothstep(mr-uPx,mr+uPx,mh)); }
  o = vec4(c+sun,1.0);
}`;

// 光るもの。0 光の玉、1 光の筋、2 火の玉、3 広がる輪
const GLOW_VS = COSMOS_HEAD + `layout(location=0) in vec3 iP; layout(location=1) in vec3 iA; layout(location=2) in vec2 iS; layout(location=3) in vec3 iC; layout(location=4) in vec2 iT;
uniform mat4 uVP; uniform vec3 uR, uU, uEye; out vec2 c; flat out vec3 vC; flat out vec3 vT;
void main(){ c = vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.0:-1.0, gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.0:-1.0); vC = iC; vT = vec3(iS.y,iT); vec3 p = iP;
  if(dot(iA,iA)>0.0){ vec3 s = normalize(cross(iA,iP-uEye)+vec3(1e-5)); float w = max(iS.x,length(iP-uEye)*0.0011); p += iA*c.y+s*c.x*w; } else p += (uR*c.x+uU*c.y)*iS.x; gl_Position = uVP*vec4(p,1.0); }`;
const GLOW_FS = COSMOS_HEAD + `in vec2 c; flat in vec3 vC; flat in vec3 vT; out vec4 o;` + COSMOS_GLSL + `
void main(){ float r = length(c), t = vT.y;
  if(vT.x<0.5) o = vec4(vC*(exp(-r*r*14.0)+0.05*exp(-r*3.5))*smoothstep(1.0,0.6,r),0.0);
  else if(vT.x<1.5) o = vec4(vC*(exp(-c.x*c.x*22.0)+0.10*exp(-c.x*c.x*4.0))*smoothstep(1.0,0.75,abs(c.y))*smoothstep(1.0,0.8,abs(c.x)),0.0);
  else if(vT.x<2.5){ vec3 p = vec3(c*1.5,vT.z*37.0+t*0.9); float n = fbm(p+fbm(p*1.7)*1.3), d = smoothstep(0.0,0.42,1.0-r+(n-0.5)*1.25-t*0.25)*smoothstep(1.0,0.82,r); float heat = clamp(1.35-t*1.25+(n-0.5)*1.9-r*0.45,0.0,1.6);
    vec3 f = mix(vec3(0.05,0.035,0.03),vec3(0.85,0.15,0.025),smoothstep(0.12,0.55,heat)); f = mix(f,vec3(1.9,0.72,0.17),smoothstep(0.5,0.95,heat)); f = mix(f,vec3(3.6,2.6,1.5),smoothstep(0.95,1.4,heat)); float a = d*smoothstep(1.0,0.55,t); o = vec4(f*a,a*0.92); }
  else { float w = 0.016+0.03*t; o = vec4(vC*exp(-pow((r-0.88)/w,2.0))*(1.0-t)*(0.6+0.8*n3(vec3(atan(c.y,c.x)*4.0,vT.z*9.0,1.0))),0.0); }
}`;

const DOWN_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uD; uniform float uFirst; void main(){ vec2 u = v*0.5+0.5; vec3 s = vec3(0.0); for(int x=0;x<2;x++) for(int y=0;y<2;y++) s += min(texture(uT,u+(vec2(x,y)*2.0-1.0)*uD).rgb,vec3(24.0)); s *= 0.25; if(uFirst>0.5){ float l = max(s.r,max(s.g,s.b)); s *= smoothstep(0.75,1.9,l); } o = vec4(s,1.0); }`;
const UP_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uD; void main(){ vec2 u = v*0.5+0.5; vec3 s = texture(uT,u).rgb*4.0; for(int i=0;i<4;i++){ vec2 a = i<2?vec2(i*2-1,0):vec2(0,i*2-5); s += texture(uT,u+a*uD).rgb*2.0; vec2 b = vec2(i%2*2-1,i/2*2-1); s += texture(uT,u+b*uD).rgb; } o = vec4(s/16.0,1.0); }`;
const FINAL_FS = COSMOS_HEAD + `in vec2 v; out vec4 o; uniform sampler2D uT, uB; uniform float uTime, uGrain; float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
void main(){ vec2 u = v*0.5+0.5; vec3 c = texture(uT,u).rgb+texture(uB,u).rgb*0.55; c *= 1.0-0.30*dot(v,v)*0.5; c *= 1.12; c = clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.0,1.0); c = pow(c,vec3(1.0/2.2)); c += (h(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)*uGrain; o = vec4(c,1.0); }`;

// ---- 形を組み立てる ----
class Shape {
  constructor() { this.d = []; }
  // 輪切りをつないで面を張る。loops は点の輪の並び。flat なら面ごとに角ばらせる
  hull(loops, col, mat, flat = true) {
    const N = loops[0].length, mid = loops.map((l) => [0, 1, 2].map((k) => l.reduce((s, p) => s + p[k], 0) / N)), nor = loops.map((l) => l.map(() => [0, 0, 0])), tris = [];
    const face = (a, b, c, m) => { const u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]), n = V.cross(u, w), o = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3 - m[i]); return V.dot(n, o) < 0 ? n.map((x) => -x) : n; };
    for (let i = 0; i + 1 < loops.length; i++) for (let j = 0; j < N; j++) for (const t of [[[i, j], [i + 1, j], [i + 1, (j + 1) % N]], [[i, j], [i + 1, (j + 1) % N], [i, (j + 1) % N]]]) {
      const P = t.map(([a, b]) => loops[a][b]), n = face(...P, mid[i].map((x, k) => (x + mid[i + 1][k]) / 2)); tris.push([t, n]); for (const [a, b] of t) for (let k = 0; k < 3; k++) nor[a][b][k] += n[k];
    }
    const put = (p, n) => this.d.push(...p, ...V.norm(n), ...col, ...mat);
    for (const [t, n] of tris) for (const [a, b] of t) put(loops[a][b], flat ? n : nor[a][b]);
    for (const [e, o] of [[0, 1], [loops.length - 1, loops.length - 2]]) { const out = mid[e].map((x, k) => x - mid[o][k]); for (let j = 0; j < N; j++) for (const p of [mid[e], loops[e][j], loops[e][(j + 1) % N]]) put(p, out); }
    return this;
  }
  // 前後（Z）にのびる胴。[z, 幅, 高さ, y, x]、p が大きいほど四角い
  loft(rings, col, mat, seg = 20, p = 2, flat = false) {
    const f = (c) => Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
    return this.hull(rings.map(([z, w, h, y = 0, x = 0]) => Array.from({ length: seg }, (_, i) => { const a = (i + 0.5) / seg * Math.PI * 2; return [x + f(Math.cos(a)) * w, y + f(Math.sin(a)) * h, z]; })), col, mat, flat);
  }
  box(x, y, z, a, b, c, col, mat, t = 0.86) { return this.hull([[-c, t], [-c * 0.8, 1], [c * 0.8, 1], [c, t]].map(([q, k]) => [[a * k, b * t], [a * k, -b * t], [-a * k, -b * t], [-a * k, b * t]].map(([u, w]) => [x + u, y + w, z + q])), col, mat); }
  // つばさ。x0 から x1 へ、前後の幅 c0→c1、厚み t0→t1、前縁の後退 s
  wing(x0, x1, c0, c1, t0, t1, s0, s1, col, mat) { const cut = (x, c, t, s) => [[-0.5, 0], [-0.32, 0.6], [0.1, 1], [0.42, 0.5], [0.5, 0], [0.42, -0.5], [0.1, -1], [-0.32, -0.6]].map(([z, y]) => [x, y * t, s + z * c]); return this.hull([cut(x0, c0, t0, s0), cut(x1, c1, t1, s1)], col, mat); }
  both(fn) { fn(1); fn(-1); return this; }
}
const PAINT = [0.62, 0.61, 0.57], RED = [0.42, 0.035, 0.025], GUNMETAL = [0.055, 0.06, 0.07], STEEL = [0.34, 0.35, 0.37], BRASS = [0.72, 0.46, 0.16], PAINTED = [0.46, 0.05, 0], METAL = [0.38, 0.92, 0], DULL = [0.62, 0.55, 0], LENS = [0.06, 0.1, 0], LAMP = (k) => [0.5, 0, k];

const SHAPES = {
  body() {
    const S = new Shape(), R = makeRng(11);
    S.loft([[-5.5, 0.04, 0.03, -0.14], [-5.2, 0.12, 0.09, -0.14], [-4.3, 0.24, 0.18, -0.11], [-3.0, 0.38, 0.29, -0.06], [-1.8, 0.52, 0.40, -0.01], [-0.4, 0.66, 0.48, 0.02], [1.0, 0.70, 0.50, 0.03], [2.1, 0.58, 0.42, 0.05], [2.7, 0.44, 0.32, 0.05]], PAINT, PAINTED, 28, 2.7);
    S.loft([[-4.55, 0.215, 0.165, -0.12], [-4.5, 0.228, 0.175, -0.118], [-4.0, 0.278, 0.215, -0.10], [-3.95, 0.272, 0.208, -0.10]], RED, PAINTED, 28, 2.7); S.loft([[-6.3, 0.018, 0.018, -0.14], [-5.4, 0.026, 0.026, -0.14]], STEEL, METAL, 8);
    S.loft([[-2.5, 0.03, 0.03, 0.22], [-2.05, 0.21, 0.19, 0.27], [-1.3, 0.32, 0.36, 0.33], [-0.5, 0.33, 0.38, 0.37], [0.3, 0.26, 0.28, 0.42], [0.9, 0.12, 0.14, 0.46]], [0.012, 0.018, 0.028], LENS, 24);                                    // 風防
    for (const [z, w, h, y] of [[-1.75, 0.268, 0.29, 0.295], [-0.95, 0.334, 0.382, 0.35], [-0.1, 0.305, 0.345, 0.395]]) S.loft([[z - 0.035, w, h, y], [z + 0.035, w + 0.004, h + 0.004, y]], STEEL, DULL, 24);
    S.box(0, 0.50, 1.5, 0.15, 0.13, 1.15, RED, PAINTED); S.hull([[0.45, 0.6, 2.35, 0.075], [1.75, 1.75, 2.6, 0.03]].map(([y, a, b, t]) => [[0, y, a], [t, y, a + (b - a) * 0.4], [0, y, b], [-t, y, a + (b - a) * 0.4]]), PAINT, PAINTED); S.box(0, 1.78, 2.2, 0.05, 0.05, 0.5, RED, PAINTED);      // 尾びれ
    S.both((s) => {                                                                                                                                                                  // エンジン
      S.loft([[-1.0, 0.31, 0.31, -0.05, s * 0.92], [-0.7, 0.40, 0.40, -0.05, s * 0.92], [0.9, 0.44, 0.44, -0.05, s * 0.92], [1.7, 0.43, 0.43, -0.05, s * 0.92]], PAINT, PAINTED, 24, 2.3); S.loft([[-1.06, 0.25, 0.25, -0.05, s * 0.92], [-0.98, 0.27, 0.27, -0.05, s * 0.92]], [0.01, 0.01, 0.012], DULL, 20);
      S.loft([[1.68, 0.40, 0.40, -0.05, s * 0.92], [2.0, 0.42, 0.42, -0.05, s * 0.92], [2.7, 0.33, 0.33, -0.05, s * 0.92], [2.95, 0.30, 0.30, -0.05, s * 0.92]], [0.20, 0.19, 0.19], METAL, 24); for (const z of [1.8, 2.05, 2.3]) S.loft([[z, 0.45 - (z - 1.8) * 0.14, 0.45 - (z - 1.8) * 0.14, -0.05, s * 0.92], [z + 0.07, 0.45 - (z - 1.8) * 0.14, 0.45 - (z - 1.8) * 0.14, -0.05, s * 0.92]], GUNMETAL, METAL, 24);
      S.loft([[2.94, 0.25, 0.25, -0.05, s * 0.92], [2.97, 0.24, 0.24, -0.05, s * 0.92]], [0.35, 0.75, 1.0], LAMP(1), 20); S.box(s * 0.92, 0.40, 0.3, 0.16, 0.06, 0.75, RED, PAINTED);
      for (let i = 0; i < 12; i++) S.box(s * (0.42 + R() * 0.25), 0.36 + R() * 0.12, 0.2 + R() * 2.0, 0.03 + R() * 0.07, 0.03 + R() * 0.05, 0.05 + R() * 0.17, R() < 0.3 ? STEEL : GUNMETAL, DULL);
    });
    for (let i = 0; i < 10; i++) S.box((R() - 0.5) * 0.7, (R() - 0.5) * 0.45, 2.72, 0.05 + R() * 0.08, 0.04 + R() * 0.06, 0.08, GUNMETAL, METAL);
    return S;
  },
  ...Object.fromEntries([[1.75, 1], [1.95, 0], [1.55, 1]].map(([L, red], i) => ['wing' + i, () => {
    const S = new Shape(), a = 0.45, b = 0.5 + L * 2, at = (k) => [lerp(a, b, k), lerp(1.75 - i * 0.12, 0.72, k), lerp(0.115, 0.05, k), lerp(0.15, 0.35, k)], seg = (k0, k1, col, m = PAINTED, f = 1) => { const p = at(k0), q = at(k1); S.wing(p[0], q[0], p[1] * f, q[1] * f, p[2] * f, q[2] * f, p[3], q[3], col, m); };
    seg(0, 0.52, PAINT); seg(0.52, 0.70, red ? RED : BRASS); seg(0.70, 0.74, GUNMETAL, DULL, 0.96); seg(0.74, 1, PAINT); S.box((a + b) / 2, 0.06, 0.42, (b - a) * 0.42, 0.05, 0.05, STEEL, METAL); S.box(a + 0.35, 0, 0.2, 0.3, 0.16, 0.6, GUNMETAL, DULL);
    S.loft([[-0.5, 0.10, 0.10, 0, b], [0.0, 0.14, 0.14, 0, b], [1.1, 0.14, 0.14, 0, b], [1.4, 0.07, 0.07, 0, b]], STEEL, METAL, 16); S.loft([[-2.4, 0.045, 0.045, 0, b], [-0.45, 0.05, 0.05, 0, b]], GUNMETAL, METAL, 12); S.loft([[-2.5, 0.075, 0.075, 0, b], [-2.15, 0.075, 0.075, 0, b]], STEEL, METAL, 12); S.loft([[0.3, 0.16, 0.16, 0, b], [0.5, 0.16, 0.16, 0, b]], red ? RED : BRASS, PAINTED, 16);
    return S;
  }])),
  ...Object.fromEntries([['dart', [0.17, 0.075, 0.27]], ['ace', [0.50, 0.03, 0.03]]].map(([kind, col]) => [kind, () => {      // 敵の戦闘機。2本のあごを突き出した、甲虫のような姿
    const S = new Shape(), R = makeRng(kind.length * 7), ace = kind === 'ace', gun = [0.115, 0.12, 0.135];
    S.loft([[-1.75, 0.16, 0.12, 0.05], [-1.45, 0.42, 0.30, 0.03], [-0.7, 0.72, 0.52], [0.3, 0.88, 0.64], [1.3, 0.78, 0.56], [2.0, 0.52, 0.38]], gun, [0.42, 0.7, 0], 26, 2.3); S.loft([[-0.5, 0.42, 0.20, 0.42], [0.3, 0.60, 0.26, 0.46], [1.5, 0.48, 0.20, 0.40]], col, PAINTED, 18, 3);
    S.loft([[-1.86, 0.13, 0.09, 0.07], [-1.6, 0.34, 0.15, 0.10], [-1.2, 0.44, 0.17, 0.18]], [1.0, 0.09, 0.03], LAMP(4), 18); S.box(0, 0.85, 1.1, 0.035, 0.32, 0.55, col, PAINTED, 0.6);
    S.both((s) => {
      const way = [[0.7, 0.35, 0.55, 0.16], [1.5, 0.2, 0.62, 0.17], [2.15, -0.35, 0.50, 0.17], [2.35, -1.3, 0.34, 0.15], [2.1, -2.3, 0.22, 0.11], [1.55, -3.1, 0.05, 0.03]];
      S.hull(way.map(([x, z, w, t], i) => { const a = way[Math.max(0, i - 1)], b = way[Math.min(way.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l * w, nz = dx / l * w; return [[1, 0], [0.4, 1], [-0.6, 1], [-1, 0], [-0.6, -1], [0.4, -1]].map(([k, y]) => [s * (x + nx * k * 0.8), y * t, z + nz * k * 0.8]); }), gun, [0.40, 0.75, 0], false);
      S.box(s * 2.16, 0.16, -0.75, 0.13, 0.05, 0.6, col, PAINTED); S.loft([[-2.5, 0.04, 0.04, -0.2, s * 0.62], [-0.6, 0.07, 0.07, -0.2, s * 0.62]], STEEL, METAL, 10); if (ace) S.hull([[0.8, 0.35, 1.7, 0.4], [2.3, 1.15, 2.05, 1.05]].map(([x, a, b, y]) => [[s * x, y, a], [s * x, y + 0.05, (a + b) / 2], [s * x, y, b], [s * x, y - 0.05, (a + b) / 2]]), BRASS, [0.3, 0.8, 0]);
      S.loft([[1.5, 0.27, 0.27, -0.02, s * 0.45], [2.2, 0.27, 0.27, -0.02, s * 0.45], [2.45, 0.22, 0.22, -0.02, s * 0.45]], STEEL, METAL, 16); S.loft([[2.44, 0.18, 0.18, -0.02, s * 0.45], [2.47, 0.17, 0.17, -0.02, s * 0.45]], [1.0, 0.42, 0.12], LAMP(4), 14);
      for (let i = 0; i < 9; i++) S.box(s * (0.35 + R() * 0.55), -0.42 + R() * 0.75, -0.2 + R() * 1.7, 0.04 + R() * 0.08, 0.04 + R() * 0.06, 0.06 + R() * 0.2, R() < 0.4 ? STEEL : GUNMETAL, DULL);
    });
    return S;
  }])),
  whale() {      // 砲艦
    const S = new Shape(), R = makeRng(5), G = [0.20, 0.22, 0.24], H = [0.13, 0.145, 0.165];
    S.loft([[-6.2, 0.7, 0.35, -0.7], [-5.6, 1.35, 0.75, -0.55], [-4.2, 1.95, 1.2, -0.3], [-2.0, 2.4, 1.6], [2.4, 2.45, 1.7], [4.6, 2.0, 1.35, 0.1], [5.1, 1.7, 1.1, 0.1]], G, [0.55, 0.45, 0], 24, 5); S.loft([[-4.4, 2.03, 0.22, -0.55], [-2.0, 2.5, 0.25, -0.4], [2.4, 2.55, 0.25, -0.4], [4.5, 2.1, 0.22, -0.3]], H, DULL, 24, 6);
    S.box(0, 1.85, 1.3, 1.25, 0.5, 1.9, H, DULL); S.box(0, 2.6, 1.9, 0.75, 0.45, 0.95, G, DULL); S.box(0, 3.15, 2.0, 1.0, 0.16, 0.4, H, DULL); S.loft([[1.9, 0.04, 0.9, 4.0], [2.0, 0.04, 0.9, 4.0]], STEEL, METAL, 8);
    for (let i = 0; i < 7; i++) S.box(-0.6 + i * 0.2, 2.68, 0.93, 0.065, 0.06, 0.03, [1.0, 0.72, 0.36], LAMP(2.6));
    S.both((s) => {
      S.wing(s * 2.2, s * 4.9, 3.2, 1.5, 0.16, 0.06, 1.6, 2.5, H, DULL); S.box(s * 4.9, 0, 2.4, 0.14, 0.45, 1.0, [0.30, 0.06, 0.04], PAINTED); S.box(s * 1.75, 1.72, -1.9, 0.42, 0.22, 0.6, H, DULL); for (const k of [-0.16, 0.16]) S.loft([[-4.1, 0.07, 0.07, 1.8, s * 1.75 + k], [-2.2, 0.09, 0.09, 1.8, s * 1.75 + k]], STEEL, METAL, 10);
      S.loft([[4.6, 0.72, 0.72, 0, s * 0.95], [5.6, 0.66, 0.66, 0, s * 0.95]], STEEL, METAL, 20); S.loft([[5.6, 0.54, 0.54, 0, s * 0.95], [5.64, 0.52, 0.52, 0, s * 0.95]], [1.0, 0.42, 0.12], LAMP(4), 18); S.box(s * 0.8, -0.5, -6.0, 0.24, 0.07, 0.12, [1.0, 0.12, 0.04], LAMP(4));
      for (let i = 0; i < 26; i++) { const z = -3.6 + R() * 7.6; if (R() < 0.45) S.box(s * 2.44, -0.2 + R() * 1.2, z * 0.65, 0.025, 0.04, 0.07, [1.0, 0.75, 0.42], LAMP(1.8)); else S.box(s * (0.4 + R() * 1.7), 1.55 + R() * 0.1, z * 0.7, 0.08 + R() * 0.22, 0.05 + R() * 0.18, 0.08 + R() * 0.35, R() < 0.35 ? STEEL : H, DULL); }
      for (let i = 0; i < 14; i++) S.box(s * R() * 1.8, -1.6 - R() * 0.1, -2.5 + R() * 5, 0.1 + R() * 0.3, 0.06 + R() * 0.16, 0.1 + R() * 0.5, R() < 0.3 ? STEEL : H, DULL);
    });
    return S;
  },
  // 操縦席の中。目の位置が原点
  cockpit() {
    const S = new Shape(), K = [0.010, 0.011, 0.013], M = [0.85, 0, 0];
    S.hull([[-1.75, -0.92, 1.0], [-1.15, -0.62, 0.95], [-0.95, -0.66, 0.92], [-0.75, -1.1, 0.9]].map(([z, y, w]) => [[w, y, z], [w * 0.55, y + 0.10, z], [-w * 0.55, y + 0.10, z], [-w, y, z], [-w, y - 0.5, z], [w, y - 0.5, z]]), K, M); S.box(0, -0.525, -1.10, 0.50, 0.075, 0.12, K, M, 0.96);
    for (const [x, w, c] of [[-0.32, 0.12, [0.10, 0.55, 0.75]], [0, 0.15, [0.12, 0.70, 0.50]], [0.32, 0.12, [0.80, 0.42, 0.10]]]) { S.box(x, -0.525, -0.978, w + 0.012, 0.058, 0.006, [0.002, 0.004, 0.006], M); for (let i = 0; i < 4; i++) { const k = w * (0.45 + (i * 37 % 10) / 22); S.box(x - w * 0.92 + k, -0.560 + i * 0.024, -0.969, k, 0.005, 0.003, c, LAMP(0.8)); } }
    S.both((s) => { const bar = (a, b, t) => S.hull([a, b].map((p) => [[-t, -t], [t, -t], [t, t], [-t, t]].map(([u, w]) => [p[0] + u, p[1] + w, p[2]])), K, M); bar([s * 1.0, -0.72, -1.0], [s * 0.86, 0.95, -1.35], 0.032); bar([s * 0.86, 0.95, -1.35], [s * 0.05, 1.2, -1.5], 0.032); bar([s * 1.0, -0.72, -1.0], [s * 1.25, -0.6, 0.5], 0.06); });
    S.loft([[-6.2, 0.05, 0.04, -1.62], [-4.8, 0.24, 0.18, -1.55], [-3.0, 0.42, 0.32, -1.42], [-1.6, 0.6, 0.4, -1.36]], PAINT, PAINTED, 24, 2.6); S.loft([[-4.9, 0.236, 0.178, -1.555], [-4.4, 0.295, 0.22, -1.525]], RED, PAINTED, 24, 2.6);
    return S;
  },
  shard() { const S = new Shape(), R = makeRng(2); S.hull([[-1, 0.2], [-0.2, 1], [0.6, 0.7], [1, 0.15]].map(([z, k]) => [[1, 0.3], [0.2, 0.5], [-0.9, 0.2], [-0.6, -0.4], [0.5, -0.4]].map(([x, y]) => [x * k * (0.7 + R() * 0.5), y * k, z])), [0.12, 0.12, 0.13], [0.5, 0.7, 0]); return S; },
};
// 小惑星。球をゆがませ、クレーターを掘る
function asteroid(seed) {
  const R = makeRng(seed * 91 + 7), t = (1 + Math.sqrt(5)) / 2; let P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(V.norm);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let k = 0; k < 4; k++) { const mid = new Map(), m = (a, b) => { const key = a < b ? a * 1e5 + b : b * 1e5 + a; if (!mid.has(key)) { mid.set(key, P.length); P.push(V.norm(P[a].map((x, i) => x + P[b][i]))); } return mid.get(key); }; F = F.flatMap(([a, b, c]) => { const x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  const h = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.1) * 43758.5453; return s - Math.floor(s); }, noise = (p) => { const i = p.map(Math.floor), f = p.map((x, k) => { const u = x - i[k]; return u * u * (3 - 2 * u); }); let s = 0; for (let c = 0; c < 8; c++) { const a = c & 1, b = c >> 1 & 1, d = c >> 2; s += h(i[0] + a, i[1] + b, i[2] + d) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (d ? f[2] : 1 - f[2]); } return s; };
  const pits = Array.from({ length: 16 }, () => ({ d: V.norm([R() - 0.5, R() - 0.5, R() - 0.5]), r: 0.10 + R() * R() * 0.42 }));
  const Q3 = P.map((p) => { let r = 0.70 + 0.42 * noise(p.map((x) => x * 1.25 + 9)) + 0.16 * noise(p.map((x) => x * 3.1 + 5)) + 0.07 * noise(p.map((x) => x * 7 + 2)); for (const c of pits) { const a = Math.acos(clamp(V.dot(p, c.d), -1, 1)) / c.r; if (a < 1.5) r += c.r * (a < 1 ? 0.34 * (a * a - 1) + 0.09 * a * a : 0.09 * (1.5 - a) / 0.5); } return p.map((x) => x * r); }), N = P.map(() => [0, 0, 0]);
  for (const f of F) { const [a, b, c] = f.map((i) => Q3[i]), n = V.cross(b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])); for (const i of f) for (let k = 0; k < 3; k++) N[i][k] += n[k]; }
  const S = new Shape(); for (const f of F) for (const i of f) S.d.push(...Q3[i], ...V.norm(N[i]), 0.15, 0.14, 0.13, 0.95, 0, 0); return S;
}

const Cosmos = {
  ready: false, items: [], spr: new Float32Array(1400 * 13), n: 0,
  // 森（js/grove.js）とも分け合う準備
  base() {
    if (this.fmt) return; const gl = Render.gl, P = (v, f) => Render.program(v, f);
    const hdr = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); this.fmt = hdr ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    this.glow = P(GLOW_VS, GLOW_FS); this.down = P(FULL_VS, DOWN_FS); this.up = P(FULL_VS, UP_FS); this.final = P(FULL_VS, FINAL_FS);
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.spr.byteLength, gl.DYNAMIC_DRAW); let off = 0; [3, 3, 2, 3, 2].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, off); gl.vertexAttribDivisor(i, 1); off += n * 4; }); gl.bindVertexArray(null);
    const wrap = (t, min) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? min : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(t, k, v); }; this.wrap = wrap;
  },
  mesh: {},
  add(k, S) { const gl = Render.gl, vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S.d), gl.STATIC_DRAW); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12); } gl.bindVertexArray(null); this.mesh[k] = { vao, n: S.d.length / 12 }; },
  init() {
    const gl = Render.gl, P = (v, f) => Render.program(v, f), wrap = (t, m) => this.wrap(t, m); this.base(); this.ready = true;
    this.model = P(MODEL_VS, MODEL_FS); this.depth = P(MODEL_VS, '#version 300 es\nprecision lowp float; void main(){}'); this.sky = P(FULL_VS, COSMOS_SKY_FS);
    for (const k in SHAPES) this.add(k, SHAPES[k]()); for (let i = 0; i < 4; i++) this.add('rock' + i, asteroid(i + 1));
    this.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 1024); wrap(gl.TEXTURE_2D, gl.NEAREST); this.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0);
    // 星雲を6面に描く
    const N = 640, prog = P(FULL_VS, NEBULA_FS), fb = gl.createFramebuffer(); this.neb = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.neb); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 9, this.fmt[0], N, N); wrap(gl.TEXTURE_CUBE_MAP, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.useProgram(prog.p); gl.bindVertexArray(Render.empty);
    [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]].forEach(([x, y, z], i) => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.neb, 0); gl.uniform3fv(prog.u.uX, x); gl.uniform3fv(prog.u.uY, y); gl.uniform3fv(prog.u.uZ, z); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  },
  // 描く先。画面が大きすぎる時は細かさをおさえ、最後に引きのばす
  size(W, H, most = Touch.on ? 1.1e6 : 2.2e6) {
    const k = Math.min(1, Math.sqrt(most / (W * H))), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k)); if (this.w === w && this.h === h) return; this.w = w; this.h = h;
    const gl = Render.gl; for (const o of this.levels ? [...this.levels, this.extra] : []) { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); } if (this.ms) { gl.deleteFramebuffer(this.ms); gl.deleteRenderbuffer(this.rc); gl.deleteRenderbuffer(this.rd); }
    this.levels = []; for (let n = 0; n < 8; n++) { const i = n % 7, a = Math.max(2, w >> i), b = Math.max(2, h >> i), t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt[0], a, b, 0, this.fmt[1], this.fmt[2], null); this.wrap(gl.TEXTURE_2D, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); const o = { t, f, w: a, h: b }; if (n < 7) this.levels.push(o); else this.extra = o; }
    const smp = Math.min(4, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, this.fmt[0], gl.SAMPLES) || [0]).slice(0, 1)); this.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms);
    this.rc = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, this.fmt[0], w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rc);
    this.rd = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rd);
  },
  begin() { this.items.length = 0; this.n = 0; this.blast = null; },
  put(mesh, p, q, s, o = {}) { this.items.push({ mesh, p, q, s: typeof s === 'number' ? [s, s, s] : s, ...o }); },
  // 光。kind 0 玉、2 火の玉、3 輪。axis を渡すと、その向きにのびる筋になる
  light(p, size, col, kind = 0, axis = null, age = 0, seed = 0) { if (this.n < 1400) this.spr.set([p[0], p[1], p[2], axis ? axis[0] : 0, axis ? axis[1] : 0, axis ? axis[2] : 0, size, axis ? 1 : kind, col[0], col[1], col[2], age, seed], this.n++ * 13); },

  frame(cam, time) {
    const gl = Render.gl; if (!this.ready) this.init(); Render.resize(); const W = Render.canvas.width, H = Render.canvas.height; this.size(W, H); const w = this.w, h = this.h, asp = w / h, tan = Math.tan(cam.fov / 2), bind = (unit, kind, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); };
    const vp = M4.mul(M4.perspective(cam.fov, asp, 0.2, 5000), M4.view(cam.right, cam.up, cam.fwd, cam.p)), lr = V.norm(V.cross([0, 1, 0], SUN)), lu = V.cross(SUN, lr), lvp = M4.mul(M4.ortho(7.5, 7.5, 24), M4.view(lr, lu, SUN.map((x) => -x), cam.focus));
    const draw = (u, it) => { const m = this.mesh[it.mesh]; gl.uniform3fv(u.uP, it.p); gl.uniform4fv(u.uQ, it.q); gl.uniform3fv(u.uS, it.s); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    // 自分の機体が、自分に落とす影
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.depth.p); gl.uniformMatrix4fv(this.depth.u.uVP, false, lvp); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); for (const it of this.items) if (it.self) draw(this.depth.u, it); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); bind(1, gl.TEXTURE_CUBE_MAP, this.neb); bind(0, gl.TEXTURE_2D, this.shTex);
    const m = this.model.u; gl.useProgram(this.model.p); gl.uniformMatrix4fv(m.uVP, false, vp); gl.uniformMatrix4fv(m.uLVP, false, lvp); gl.uniform3fv(m.uEye, cam.p); gl.uniform3fv(m.uSun, SUN); gl.uniform3fv(m.uGiant, GIANT); gl.uniform1i(m.uSh, 0); gl.uniform1i(m.uNeb, 1);
    gl.uniform3fv(m.uBlastP, this.blast ? this.blast.p : [0, 1e6, 0]); gl.uniform3fv(m.uBlastC, this.blast ? this.blast.c : [0, 0, 0]);
    const seen = (it) => { const d = it.p.map((x, i) => x - cam.p[i]), z = V.dot(d, cam.fwd), r = Math.max(...it.s) * (it.rock ? 1.3 : 8); return z > -r && Math.abs(V.dot(d, cam.right)) < Math.max(z, 0) * tan * asp + r * 1.6 && Math.abs(V.dot(d, cam.up)) < Math.max(z, 0) * tan + r * 1.6; };
    for (const it of this.items) { if (!it.self && !seen(it)) continue; gl.uniform1f(m.uRock, it.rock ? 1 : 0); gl.uniform3fv(m.uTint, it.tint || [1, 1, 1]); gl.uniform1f(m.uFlash, it.flash || 0); gl.uniform1f(m.uSeed, it.seed || 0); gl.uniform1f(m.uSelf, it.self ? 1 : 0); gl.uniform1f(m.uGlow, it.glow ?? 1); draw(m, it); }
    const s = this.sky.u; gl.useProgram(this.sky.p); gl.bindVertexArray(Render.empty); gl.depthMask(false); gl.uniform3fv(s.uR, cam.right); gl.uniform3fv(s.uU, cam.up); gl.uniform3fv(s.uF, cam.fwd); gl.uniform3fv(s.uSun, SUN); gl.uniform3fv(s.uGiant, GIANT); gl.uniform3fv(s.uRing, RINGS); gl.uniform2f(s.uTan, tan * asp, tan); gl.uniform1f(s.uPx, 2 * tan / h); gl.uniform1f(s.uTime, time); gl.uniform1i(s.uNeb, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.sparks(vp, cam);
    const L = this.levels; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, L[0].f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    this.finish(L[0], W, H, time);
  },
  // 光の粒を描く。森では、奥までの距離（a）を消さないように残す
  sparks(vp, cam) {
    const gl = Render.gl;
    if (this.n) { const g = this.glow.u; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spr, 0, this.n * 13); gl.useProgram(this.glow.p); gl.uniformMatrix4fv(g.uVP, false, vp); gl.uniform3fv(g.uR, cam.right); gl.uniform3fv(g.uU, cam.up); gl.uniform3fv(g.uEye, cam.p); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.n); gl.disable(gl.BLEND); }
  },
  finish(src, W, H, time) {
    const gl = Render.gl, L = this.levels, bind = (unit, kind, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); };
    // 明るい所をにじませる
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(Render.empty); gl.activeTexture(gl.TEXTURE0); const pass = (pr, from, to) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.uniform1i(pr.u.uT, 0); gl.uniform2f(pr.u.uD, 1 / from.w, 1 / from.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    gl.useProgram(this.down.p); for (let i = 0; i + 1 < L.length; i++) { gl.uniform1f(this.down.u.uFirst, i ? 0 : 1); pass(this.down, i ? L[i] : src, L[i + 1]); }
    gl.useProgram(this.up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = L.length - 1; i > 1; i--) pass(this.up, L[i], L[i - 1]); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(this.final.p); bind(1, gl.TEXTURE_2D, L[1].t); bind(0, gl.TEXTURE_2D, src.t); gl.uniform1i(this.final.u.uT, 0); gl.uniform1i(this.final.u.uB, 1); gl.uniform1f(this.final.u.uTime, time); gl.uniform1f(this.final.u.uGrain, 0.022); gl.drawArrays(gl.TRIANGLES, 0, 3);
    bind(1, gl.TEXTURE_2D, null); bind(1, gl.TEXTURE_CUBE_MAP, null); gl.activeTexture(gl.TEXTURE0); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.enable(gl.DEPTH_TEST);
  },
};
