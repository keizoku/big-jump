'use strict';
// WebGL2 での描画。箱をまとめて描き、漫画風の主線・トーン・影を付ける。
const STRIDE = 15; // 位置3 半径3 色3 材質1 乱数1 回転4

const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=2) in vec3 iP; layout(location=3) in vec3 iH; layout(location=4) in vec3 iC;
layout(location=5) in vec2 iM; layout(location=6) in vec4 iQ;
uniform mat4 uVP; uniform float uHull;
out vec3 vS; out vec3 vL; out vec3 vW; out vec3 vNW; flat out vec3 vN; flat out vec3 vH; flat out vec3 vC; flat out vec2 vM;
vec3 rot(vec4 q, vec3 v){ vec3 t = 2.0*cross(q.xyz,v); return v + q.w*t + cross(q.xyz,t); }
void main(){ vL = aP*iH; vH = iH; vC = iC; vM = iM; vN = aN; vec3 nl = normalize(aN/max(iH,vec3(1e-4)));
  if(iM.x>10.5 && iM.x<11.5){ float y = sign(aP.y)*max(iH.y-iH.x,0.0)+aP.y*iH.x, w = mix(1.0,iM.y,clamp(y/iH.y*0.5+0.5,0.0,1.0)); vL = vec3(aP.x*iH.x*w, y, aP.z*iH.z*w); nl = normalize(vec3(aN.x/iH.x, aN.y/iH.x, aN.z/iH.z)); }      // 11：先へ細くなる、継ぎ目のない棒（手足）
  vNW = rot(iQ,nl); vW = iP + rot(iQ,vL); vS = iC;
  vW += vNW*uHull; gl_Position = uVP*vec4(vW,1.0); }`;

const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec3 vS; in vec3 vL; in vec3 vW; in vec3 vNW; flat in vec3 vN; flat in vec3 vH; flat in vec3 vC; flat in vec2 vM;
uniform vec3 uEye, uSun; uniform mat4 uLVP; uniform sampler2D uSh; uniform float uTime, uIsland, uDot;
uniform vec4 uMark, uAim, uCut, uRiver; uniform vec3 uLake, uH, uM, uLit, uShade; uniform float uFog, uOnly; uniform int uScene; uniform vec4 uSea; uniform vec4 uHit[8]; uniform vec4 uTint; uniform float uHull; uniform float uHitAge[8];
out vec4 o;
const vec3 INK = vec3(0.09,0.11,0.21);
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h1(i),h1(i+vec2(1,0)),f.x), mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x), f.y); }
vec3 horizon(vec3 d){ return mix(uH, uM, smoothstep(-0.02,0.30,d.y)); }
// 水の中の色。上は明るく、下は暗い
vec3 water(vec3 d){ vec3 c = mix(vec3(0.02,0.15,0.30), vec3(0.10,0.50,0.62), smoothstep(-0.75,0.55,d.y)); return uScene==3 ? c*vec3(0.55,0.58,0.80) : c; }
float shadow(vec3 n){
  if(vW.y<uSea.x-0.2 && vW.y>uSea.w-3.0) return 1.0;          // 水の中には、街の影を落とさない
  vec4 q = uLVP*vec4(vW+n*0.16,1.0); vec3 s = q.xyz*0.5+0.5;
  if(s.x<0.01||s.x>0.99||s.y<0.01||s.y>0.99||s.z>1.0) return 1.0;
  // 影の比較は自前で行う（GPU の比較機能は Safari の一部環境で効かない）。3x3 をなめらかに平均
  s.z -= 0.0005; vec2 p = s.xy*2048.0-0.5; ivec2 b = ivec2(floor(p+0.5)); vec2 f = p+0.5-floor(p+0.5);
  vec3 wx = vec3(1.0-f.x,1.0,f.x)*0.5, wy = vec3(1.0-f.y,1.0,f.y)*0.5; float sum = 0.0;
  for(int j=0;j<3;j++) for(int i=0;i<3;i++) sum += wx[i]*wy[j]*step(s.z, texelFetch(uSh,b+ivec2(i-1,j-1),0).r);
  return sum;
}
float ring(vec4 m, float r, float w){ float d = abs(length(vW.xz-m.xz)-r); return (1.0-smoothstep(w,w+0.05+fwidth(d),d))*step(abs(vW.y-m.y),0.35); }
void main(){
  if(uHull>0.0){ float L = length(vW-uEye); o = vec4(mix(INK, horizon((vW-uEye)/L), 1.0-exp(-pow(L/uFog,1.7))), 1.0); return; }      // 輪郭線
  vec3 N = normalize(vNW), an = abs(vN); int mat = int(vM.x+0.5);
  vec2 uv = an.x>0.5 ? vL.zy : an.y>0.5 ? vL.xz : vL.xy;
  vec2 hs = an.x>0.5 ? vH.zy : an.y>0.5 ? vH.xz : vH.xy;
  vec2 fw2 = fwidth(uv); float fw = max(max(fw2.x,fw2.y),1e-5);
  float dist = length(vW-uEye); vec3 dir = (vW-uEye)/dist;
  if(uCut.w>0.0 && (mat!=2||(uSea.z>0.5&&vW.y>uSea.x+0.5)) && (uOnly<0.5||mat==8) && vW.y>uCut.y+0.7){                // 鳥瞰：主人公の手前をさえぎる建物を、網点で透かす
    vec3 a = uCut.xyz+vec3(0,1,0)-uEye; float L = length(a), t = dot(vW-uEye,a)/L, r = length(vW-uEye-a/L*t)/max(t,0.1);
    float k = smoothstep(uCut.w*1.12,uCut.w*0.88,r); if(mat==8) k = max(k*0.5,smoothstep(0.17,0.11,r));       // 巨大ティラノは、主人公のまわりだけ抜いて、ほかは半分透かす
    k *= smoothstep(L-0.5,L-2.0,t);
    vec2 g = mat2(0.707,-0.707,0.707,0.707)*gl_FragCoord.xy/uDot;
    if(k>0.0 && length(fract(g)-0.5) > mix(0.75,-0.1,k)) discard;
  }
  vec3 col = mat>11 ? vS : vC, glow = vec3(0.0);
  if(uTint.a>0.0) col = mix(col, uTint.rgb, uTint.a); float ink = 0.0;
  bool deep = uSea.x>-900.0, face = deep && mat==2 && abs(vW.y-uSea.x)<0.3 && an.y>0.5;      // face：海の水面
  if(face && uSea.z>0.5){                                    // 鳥瞰でもぐっている間は、水面を波の線だけにして中を見せる
    float n = vn(vW.xz*0.11+vec2(uTime*0.25,uTime*0.1))+0.5*vn(vW.xz*0.27-vec2(uTime*0.3,0.0)); if(abs(n-0.78)>0.007+fw*0.02) discard;
  }

  if(mat==1 && an.y<0.5){
    float fromTop = hs.y-uv.y;
    vec2 g = vec2((uv.x+hs.x)/(2.0*hs.x)*floor(2.0*hs.x/2.7), fromTop/3.4 - 0.5);
    vec2 id = floor(g), f = fract(g); float sty = fract(vM.y*7.31);
    vec2 a = sty<0.35 ? vec2(0.02,0.30) : sty<0.7 ? vec2(0.20,0.22) : vec2(0.32,0.10);
    vec2 e = fw2/vec2(2.7,3.4)+0.015;
    vec2 m = smoothstep(a-e,a+e,f)*(1.0-smoothstep(1.0-a-e,1.0-a+e,f));
    float win = m.x*m.y*step(0.0,g.y)*step(1.0,uv.y+hs.y);
    float area = (1.0-2.0*a.x)*(1.0-2.0*a.y);
    float r = h1(id+floor(vM.y*97.0));
    vec3 glass = mix(vec3(0.24,0.42,0.55), vec3(0.45,0.68,0.76), step(0.55,r));
    glass = mix(glass, vec3(0.99,0.80,0.42), step(0.93,r));
    glass += 0.16*step(0.78,fract((f.x+f.y)*0.6+r))*step(r,0.8);
    if(uScene==3) glow = step(0.5,r)*mix(vec3(1.0,0.80,0.45),vec3(0.55,0.85,1.0),step(0.86,r))*mix(win,area*0.45,smoothstep(0.25,1.1,fw))*(1.0-0.5*h1(id*1.7));
    float far = smoothstep(0.25,1.1,fw);
    col = mix(mix(col,glass,win), mix(col,vec3(0.36,0.56,0.66),area*0.8), far);
    vec3 acc = sty<0.25 ? vec3(0.93,0.29,0.18) : sty<0.5 ? vec3(0.10,0.56,0.58) : sty<0.75 ? vec3(0.98,0.77,0.20) : vec3(0.20,0.25,0.42);
    col = mix(col, acc, 1.0-smoothstep(1.3-fw,1.3+fw,fromTop));
    ink = max(ink, (1.0-smoothstep(0.03,0.03+fw,abs(fromTop-1.3)))*0.8);
  } else if(deep && mat==2 && an.y<0.5){                      // 街をのせた崖
    float y = vW.y+1.7*vn(vW.xz*0.10)+0.6*vn(vec2(uv.x*0.5,vW.y*0.4)), b = floor(y/3.1), f = abs(fract(y/3.1)-0.5), far = 1.0-smoothstep(0.3,1.2,fw);
    col = mix(vec3(0.80,0.64,0.49), vec3(0.70,0.53,0.42), h1(vec2(b,5.0))); col = mix(col, vec3(0.34,0.46,0.44), smoothstep(uSea.x+2.5,uSea.x-1.0,vW.y+vn(vW.xz*0.5)*2.0));
    ink = (1.0-smoothstep(0.012,0.012+fw/3.1,0.5-f))*0.6*far; float cr = abs(fract(uv.x*0.09+vn(vec2(uv.x*0.05,vW.y*0.25))*1.6)-0.5); ink = max(ink,(1.0-smoothstep(0.004,0.006+fw*0.1,cr))*0.5*far*step(0.45,h1(vec2(b,floor(uv.x*0.09)))));
    if(vW.y>-1.3){ col = vec3(0.74,0.73,0.70); ink = max(ink, 1.0-smoothstep(0.05,0.05+fw,abs(vW.y+1.2))); }      // 道路のふち
    float fo = vW.y-uSea.x-0.5-0.35*sin(uTime*1.3+uv.x*0.35); col = mix(col, vec3(0.97), (1.0-smoothstep(0.0,0.1+fw,abs(fo)-0.45))*step(uSea.x,vW.y));      // 波しぶき
  } else if(face && vNW.y<0.0){                                // 水面を下から見たところ
    vec2 q = vW.xz; float n = vn(q*0.16+vec2(uTime*0.4,uTime*0.2))+0.5*vn(q*0.42-vec2(uTime*0.5,0.0));
    col = mix(vec3(0.12,0.52,0.66), vec3(0.46,0.88,0.92), smoothstep(0.62,0.80,dir.y)); col = mix(col, vec3(0.93,1.0,0.98), (1.0-smoothstep(0.03,0.06+fw*0.2,abs(n-0.78)))*(1.0-smoothstep(0.3,1.6,fw)));
    if(uScene==3) col *= vec3(0.45,0.50,0.75); glow = col;
  } else if(deep && mat==2 && vW.y<uSea.w+0.5){                // 海底の砂
    vec2 q = vW.xz; float n = vn(q*0.05)+0.5*vn(q*0.2), w = abs(fract(q.y*0.30+vn(q*0.08)*3.5)-0.5), far = 1.0-smoothstep(0.15,0.8,fw);
    col = mix(vec3(0.78,0.74,0.58), vec3(0.88,0.84,0.66), step(0.75,n)); col = mix(col, vec3(0.62,0.60,0.50), (1.0-smoothstep(0.02,0.03+fw*0.3,w))*far*0.7);
  } else if(mat==2){
    vec2 q = vW.xz; float edge = max(abs(q.x),abs(q.y));
    float bank = 99.0;                                     // 川岸・湖岸までの距離。マイナスなら水の中
    if(uScene==1||uScene==2){
      float k = uRiver.y*uRiver.z*cos(q.y*uRiver.z);
      bank = min(abs(q.x-uRiver.x-uRiver.y*sin(q.y*uRiver.z))/sqrt(1.0+k*k)-uRiver.w, length(q-uLake.xy)-uLake.z)+1.2*(vn(q*0.3)-0.5);
    }
    if(edge<=uIsland && bank<0.0){                          // 川の流れ
      vec2 p = vec2(q.x*0.5,q.y*0.14+uTime*1.6); float n = vn(p)+0.5*vn(p*2.3+4.0);
      col = mix(vec3(0.16,0.56,0.68), vec3(0.30,0.74,0.80), step(0.75,n)); if(uScene==2) col = mix(col, vec3(0.16,0.62,0.62), 0.5);
      col = mix(col, vec3(0.95,0.99,0.97), (1.0-smoothstep(0.02,0.04+fw*0.2,abs(n-0.98)))*(1.0-smoothstep(0.2,1.2,fw)));
      col = mix(col, vec3(0.97), smoothstep(-0.9,-0.5,bank+0.3*sin(uTime*2.0+q.y*0.6)));
    } else if(edge<=uIsland && (uScene==1||uScene==2)){
      float n = vn(q*0.09)+0.5*vn(q*0.31), g = h1(floor(q*1.1)), far = 1.0-smoothstep(0.15,0.7,fw);
      if(uScene==1){
        col = mix(vec3(0.44,0.68,0.36), vec3(0.54,0.77,0.40), step(0.78,n));
        vec2 f = fract(q*1.1)-0.5; col = mix(col, vec3(0.28,0.52,0.30), step(0.72,g)*step(abs(f.x+f.y*0.4),0.07)*step(abs(f.y),0.3)*far);       // 草
        col = mix(col, g>0.985?vec3(0.98,0.80,0.25):vec3(0.97,0.95,0.92), step(0.965,g)*step(length(f),0.16)*far);                             // 花
        float pd = abs(q.y-22.0*sin(q.x*0.02))-3.2+1.5*(vn(q*0.4)-0.5); col = mix(col, vec3(0.80,0.67,0.48), 1.0-smoothstep(0.0,0.05+fw,pd));
      } else {
        col = mix(vec3(0.94,0.74,0.50), vec3(0.97,0.81,0.58), step(0.75,n));
        float w = abs(fract(q.y*0.22+vn(q*0.07)*3.0)-0.5); col = mix(col, vec3(0.82,0.58,0.40), (1.0-smoothstep(0.02,0.03+fw*0.3,w))*far*0.7);      // 風紋
      }
      col = mix(col, uScene==1?vec3(0.86,0.78,0.58):vec3(0.74,0.55,0.40), 1.0-smoothstep(1.6,1.6+fw,bank));
      ink = max(1.0-smoothstep(0.08,0.08+fw,abs(bank)), 1.0-smoothstep(0.1,0.1+fw,abs(edge-uIsland)));
    } else if(edge>uIsland){
      float n = vn(q*0.11+vec2(uTime*0.25,uTime*0.1))+0.5*vn(q*0.27-vec2(uTime*0.3,0.0));
      col = mix(vec3(0.10,0.52,0.62), vec3(0.18,0.66,0.72), step(0.8,n));
      float wv = abs(n-0.78); col = mix(col, vec3(0.95,0.98,0.95), (1.0-smoothstep(0.015,0.03+fw*0.2,wv))*(1.0-smoothstep(0.2,1.2,fw)));
      col = mix(col, vec3(0.97), 1.0-smoothstep(1.0,1.4,edge-uIsland-0.6*sin(uTime+q.x*0.2+q.y*0.2)));
    } else {
      col = vec3(0.42,0.45,0.53);
      vec2 s = abs(fract(q/58.0)-0.5)*58.0;                 // 道路の中心線からの距離
      vec2 al = q.yx; float lw = 0.12+fw*0.4;
      bool cross_ = s.x<7.0 && s.y<7.0;
      if(!cross_){
        bool onX = s.x<7.0; float c = onX?s.x:s.y, a = onX?q.y:q.x, t = onX?s.y:s.x;
        float dash = step(0.5,fract(a/6.0))*(1.0-smoothstep(lw,lw+fw,c));
        float zebra = step(7.8,t)*step(t,11.0)*step(0.5,fract(c/1.5+0.1))*step(c,6.2);
        col = mix(col, vec3(0.95,0.94,0.88), max(dash*step(12.5,t),zebra)*(1.0-smoothstep(0.6,2.0,fw)));
      }
      ink = 1.0-smoothstep(0.1,0.1+fw,abs(edge-uIsland));
    }
  } else if(mat==6){                                       // 岩の地層
    float y = vW.y+1.5*vn(vW.xz*0.12), b = floor(y/2.6), f = abs(fract(y/2.6)-0.5);
    if(an.y<0.5){ col *= 0.86+0.24*h1(vec2(b,3.0)); ink = max(ink,(1.0-smoothstep(0.012,0.012+fw/2.6,0.5-f))*0.55*(1.0-smoothstep(0.3,1.2,fw))); } else col = mix(col, vec3(0.97,0.80,0.56), 0.55);
  } else if(mat==7){                                       // 滝
    float n = vn(vec2(uv.x*1.6, vW.y*0.22+uTime*3.2)); col = mix(vec3(0.36,0.76,0.86), vec3(0.97,0.99,0.98), step(0.52,n));
  } else if(mat==3){
    float a = atan(uv.y+hs.y*0.6, uv.x); float s = step(0.5,fract(a*3.5));
    col = mix(vC, vec3(0.98,0.95,0.86), s);
    col = mix(col, INK, 1.0-smoothstep(hs.y*0.42,hs.y*0.42+fw,length(uv+vec2(0,hs.y*0.6))));
  }

  if(mat==0 && an.y>0.5 && hs.x>21.0){                       // 歩道・広場の石畳
    vec2 t = abs(fract(uv/2.75)-0.5)*2.75; float j = 1.375-max(t.x,t.y);
    vec2 id = floor(uv/2.75); col *= 0.95+0.07*step(0.5,h1(id+vM.y*50.0));
    ink = max(ink,(1.0-smoothstep(0.02,0.02+fw,j))*0.3*(1.0-smoothstep(0.15,0.6,fw)));
  }

  // なめらかな丸い体：ふちを主線にする
  if(mat==9) ink = 1.0-smoothstep(0.22,0.34,dot(N,-dir));
  if(mat==11) mat = 10;                                    // 布、肌、髪。主線の代わりに、ふちを同じ色で少し暗くする
  if(mat==10) col *= 1.0-0.42*(1.0-smoothstep(0.12,0.42,dot(N,-dir)));

  // 主線
  if(mat!=2 && mat!=5 && mat!=7 && mat!=9 && mat!=10 && mat<12){
    vec2 ed = hs-abs(uv); float e = min(ed.x,ed.y), w = min(max(0.045,1.1*fw), 0.4*min(hs.x,hs.y));
    ink = max(ink, 1.0-smoothstep(w,w+fw,e));
  }

  // 光は2段階。影の中に網点トーン
  float ndl = dot(N,uSun);
  float lit = mat==5||mat==7 ? 1.0 : smoothstep(0.02,0.08,ndl)*shadow(N);
  vec3 shade = col*uShade;
  if(mat>11) uv = gl_FragCoord.xy/uDot*0.42;
  float dots = length(fract(mat2(0.707,-0.707,0.707,0.707)*uv/0.42)-0.5);
  float tone = (1.0-smoothstep(0.26,0.26+fw*3.0,dots))*(1.0-smoothstep(0.04,0.14,fw));
  if(mat!=9 && mat!=10) shade *= 1.0-0.16*tone;
  if(mat==10){ lit = smoothstep(-0.10,0.40,ndl)*shadow(N); shade = mix(shade, col*uLit, 0.62); }      // やわらかい陰
  col = mix(shade, col*(mat==5?vec3(1.0):uLit)*(N.y>0.5?1.04:0.97), lit);
  if(mat>11){                                              // 大魔王：影のふちに赤い光
    float rim = 1.0-max(0.0,dot(N,-dir)); col = mix(col, vec3(0.95,0.26,0.34), smoothstep(0.66,0.72,rim)*(1.0-lit)*0.60);
    if(uTint.a>0.99) col = uTint.rgb;
  }
  if(mat==9){                                              // ツルツルの照り返し
    vec3 rf = reflect(dir,N); float up = smoothstep(0.62,0.68,dot(rf,normalize(vec3(uSun.x*0.4,0.9,uSun.z*0.4)-dir*0.7)));
    col = mix(col, vC*1.25+0.12, smoothstep(0.25,0.32,rf.y)*0.35); col = mix(col, vec3(1.0,0.97,0.94), up*smoothstep(0.9,0.93,dot(rf,normalize(vec3(uSun.x*0.4,0.9,uSun.z*0.4)-dir*0.7))));
  }
  col = max(col, glow);

  if(N.y>0.5 && mat!=5 && mat!=9 && mat!=10 && mat<12){
    for(int i=0;i<8;i++){                                    // 着地のひび割れ
      vec2 d = vW.xz-uHit[i].xz; float l = length(d), R = uHit[i].w;
      if(R<=0.0 || l>R || abs(vW.y-uHit[i].y)>0.3) continue;
      float seed = float(i)*7.0, c = 0.0, at = atan(d.y,d.x)/6.2832;
      for(int j=0;j<2;j++){                                  // 折れ線のひび。2周目は外側の細い枝
        float k = j==0?9.0:17.0, st = R*0.085, q = l/st+float(j)*0.5, si = floor(q);
        float z0 = h1(vec2(si,seed+float(j))), z1 = h1(vec2(si+1.0,seed+float(j)));
        float aa = fract(at+(mix(z0,z1,fract(q))-0.5)*0.07)*k, id = floor(aa);
        float ln = R*(0.45+0.55*h1(vec2(id,seed+3.0))), from = j==0?0.0:R*0.3;
        float w = (j==0?0.011:0.006)*R*max(0.0,1.0-l/ln);
        float ray = abs(fract(aa)-0.5)/k*6.2832*l;
        c = max(c,(1.0-smoothstep(w,w+fw,ray))*step(l,ln)*step(from,l)*step(j==0?0.0:0.45,h1(vec2(id,seed+5.0))));
      }
      ink = max(ink, c*(1.0-smoothstep(9.0,12.0,uHitAge[i])));
    }
    if(uMark.w>1.5){ float r = 0.7+uMark.w*0.018; col = mix(col, vec3(0.95,0.25,0.15), max(ring(uMark,r,0.05+uMark.w*0.0025), ring(uMark,0.0,0.12+uMark.w*0.003))); }
    if(uAim.w>0.0) col = mix(col, vec3(1.0,0.82,0.15), max(ring(uAim,1.6+0.2*sin(uTime*12.0),0.22), ring(uAim,0.0,0.35)));
  }
  if(uSea.y>0.5 && vW.y<uSea.x+0.4){                          // 水の中：深いほど青く、光のゆらぎが落ちる。遠くは水の色にとける
    vec2 q = vW.xz*0.22; float a = vn(q+vec2(uTime*0.5,0.0)), b = vn(q*1.3-vec2(0.0,uTime*0.6)), k = clamp((uSea.x-vW.y)/46.0,0.0,1.0);
    if(!face && N.y>0.25 && mat!=5) col += vec3(0.22,0.30,0.24)*(1.0-smoothstep(0.02,0.07,abs(a-b)))*(1.0-0.55*k)*(uScene==3?0.45:1.0);
    if(!face && mat!=5) col *= mix(vec3(0.90,1.0,1.0), vec3(0.50,0.78,0.92), k); col = mix(col, INK, ink*(1.0-smoothstep(25.0,70.0,dist-uSea.z*34.0))*(face?0.0:0.9));
    float f = 1.0-exp(-pow(max(0.0,dist-uSea.z*34.0)/${SEA.fog.toFixed(1)},1.8)); o = vec4(mix(col, water(dir), f), 1.0); return;
  }
  float fog = 1.0-exp(-pow(dist/uFog,1.7));
  col = mix(col, INK, ink*(1.0-smoothstep(120.0,650.0,dist)*0.85));
  o = vec4(mix(col, horizon(dir), fog), 1.0);
}`;

const QUAD_VS = `#version 300 es
out vec2 v; void main(){ v = vec2(gl_VertexID==1?3.0:-1.0, gl_VertexID==2?3.0:-1.0); gl_Position = vec4(v,0.9999,1.0); }`;

const SKY_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec3 uR,uU,uF,uSun,uH,uM,uZ; uniform vec2 uTan; uniform float uTime, uDark, uFlash, uWet; uniform int uScene;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h1(i),h1(i+vec2(1,0)),f.x), mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vn(p)*0.5+vn(p*2.1+3.0)*0.28+vn(p*4.3+9.0)*0.14+vn(p*8.9)*0.08; }
void main(){
  vec3 d = normalize(uF+uR*v.x*uTan.x+uU*v.y*uTan.y);
  vec3 c = mix(uH, uM, smoothstep(-0.02,0.30,d.y));
  c = mix(c, uZ, smoothstep(0.2,0.95,d.y));
  float s = dot(d,uSun); c = mix(c, vec3(1.0,0.97,0.82), (smoothstep(0.9955,0.9962,s)*0.95+0.35*smoothstep(0.96,1.0,s))*(1.0-uDark));
  if(d.y>0.02){
    vec2 p = d.xz/(d.y+0.18)*1.5+uTime*0.006; float n = fbm(p), m = fbm(p+uSun.xz*0.16);
    float a = smoothstep(0.53,0.545,n)*smoothstep(0.03,0.16,d.y);
    if(uScene==3){ vec2 g = d.xz/(d.y+0.3)*60.0; float st = h1(floor(g)); c = mix(c, vec3(1.0,0.97,0.85), step(0.985,st)*step(length(fract(g)-0.5),0.18+0.14*sin(uTime*2.0+st*900.0))); }
    vec3 hi = vec3(1.0,0.99,0.95), lo = vec3(0.74,0.84,0.92);
    if(uScene==2){ hi = vec3(1.0,0.90,0.74); lo = vec3(0.86,0.56,0.56); } if(uScene==3){ hi = vec3(0.34,0.32,0.60); lo = vec3(0.22,0.21,0.46); }
    hi = mix(hi, uM*0.75+0.04, uDark); lo = mix(lo, uZ*1.1, uDark);      // 大魔王がいる間は、黒い雲
    c = mix(c, mix(hi, lo, smoothstep(0.56,0.575,m)), a);
  }
  if(uScene==4 && d.y<0.02){      // 空のコースは、下にも雲の海がどこまでも続く
    vec2 p = d.xz/(-d.y+0.18)*1.2-uTime*0.01; float n = fbm(p), m = fbm(p-uSun.xz*0.2);
    c = mix(c, mix(vec3(0.70,0.84,0.95), vec3(0.42,0.64,0.88), smoothstep(-0.05,-0.7,d.y)), smoothstep(0.0,-0.25,d.y));
    c = mix(c, mix(vec3(1.0,0.99,0.95), vec3(0.78,0.86,0.94), smoothstep(0.55,0.57,m)), smoothstep(0.5,0.515,n)*smoothstep(0.02,-0.08,d.y));
  }
  if(uWet>0.5){ c = mix(vec3(0.02,0.15,0.30), vec3(0.10,0.50,0.62), smoothstep(-0.75,0.55,d.y)); if(uScene==3) c *= vec3(0.55,0.58,0.80); }      // 水の中
  o = vec4(c+uFlash*vec3(0.55,0.36,0.42),1.0);
}`;

// 集中線
const LINE_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec2 uC; uniform float uA, uAspect, uSeed;
float h(float n){ return fract(sin(n*91.17+uSeed*13.7)*43758.5453); }
void main(){
  vec2 d = (v-uC)*vec2(uAspect,1.0); float r = length(d)/length(vec2(uAspect,1.0)), a = atan(d.y,d.x)/6.28318+0.5, out_ = 0.0;
  for(int k=0;k<2;k++){
    float n = k==0?90.0:143.0, i = floor(a*n), f = abs(fract(a*n)-0.5)*2.0, q = h(i+float(k)*500.0);
    float start = mix(0.75,0.30,uA)+h(i*3.1+float(k))*0.45, w = clamp((r-start)*1.3,0.0,0.8);
    float on = step(1.0-(0.25+uA*0.45),q)*step(0.01,w);
    out_ = max(out_, (1.0-smoothstep(w*0.75,w,f))*on);
  }
  float edge = smoothstep(0.35,0.9,length(v));
  o = vec4(vec3(0.99,0.98,0.95), out_*edge*min(1.0,uA*1.6)*0.85);
}`;

// ビーム。線上の点ごとに太さを持たせ、視線がいちばん深く通る所で色を決める
const BEAM_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec3 uR,uU,uF,uEye,uO,uD; uniform vec2 uTan; uniform float uTime,uLen,uBall,uRad; uniform vec3 uCol;
void probe(float g, vec3 q, vec3 d, inout float best, inout float at){
  float s = clamp(g,0.0,uLen), r = min(uBall+s*uRad*0.045, uRad);                      // 奥ほど細く見える太り方
  vec3 p = q+uD*s; float t = dot(p,d), k = t>0.0 ? length(p-d*t)/max(r,0.001) : 9.0;
  if(k<best){ best = k; at = s; }
}
void main(){
  vec3 d = normalize(uF+uR*v.x*uTan.x+uU*v.y*uTan.y), q = uO-uEye; float best = 9.0, at = 0.0;
  for(int i=0;i<32;i++) probe(0.12*(pow(1.29,float(i))-1.0), q, d, best, at);          // 大まかに探して
  float mid = at+0.12;
  for(int i=-4;i<5;i++) probe(mid*pow(1.055,float(i))-0.12, q, d, best, at);            // その周りを細かく見る
  float b = dot(uD,d); if(abs(b)<0.97) probe((b*dot(q,d)-dot(q,uD))/(1.0-b*b), q, d, best, at);   // 横から見た時もつながって見えるように
  vec2 c = vec2(dot(q+uD*uLen,uR), dot(q+uD*uLen,uU))/max(dot(q+uD*uLen,uF),0.01)/uTan;
  float a = atan(v.y-c.y,(v.x-c.x)*uTan.x/uTan.y);
  float spike = uLen<=0.0 ? 1.0 : 0.6+3.0*smoothstep(6.0,20.0,at);       // 先端は火花のように尖らせる
  float k = best*(1.0+spike*(0.05*sin(a*9.0+uTime*47.0)+0.04*sin(a*17.0-uTime*61.0))), w = fwidth(best)+0.01;
  float band = step(0.55,fract(log(1.0+at)*2.2-uTime*5.0));
  vec3 col = mix(vec3(1.0,1.0,0.97), mix(uCol,mix(uCol,vec3(1.0),0.45),band), smoothstep(0.52,0.52+w,k));
  col = mix(col, vec3(0.09,0.11,0.21), smoothstep(0.91,0.91+w,k));
  o = vec4(col, 1.0-smoothstep(1.0,1.0+w,k));
}`;

const Render = {
  scale: 1, shots: 0,

  init(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    this.canvas = canvas;
    this.box = this.program(VS, FS);
    this.depth = this.program(VS, '#version 300 es\nprecision lowp float; void main(){}');
    this.sky = this.program(QUAD_VS, SKY_FS);
    this.lines = this.program(QUAD_VS, LINE_FS);
    this.beam = this.program(QUAD_VS, BEAM_FS);
    this.empty = gl.createVertexArray();

    const data = [];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      const u = (a + 1) % 3, w = (a + 2) % 3, n = [0, 0, 0]; n[a] = s;
      for (const [i, j] of s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
        const p = [0, 0, 0]; p[a] = s; p[u] = i; p[w] = j;
        data.push(...p, ...n);
      }
    }
    this.cube = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cube);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);

    const ball = [], at = (i, j) => { const a = i / 20 * Math.PI * 2, b = j / 14 * Math.PI, s = Math.sin(b); return [s * Math.cos(a), Math.cos(b), s * Math.sin(a)]; };      // 丸い形
    for (let j = 0; j < 14; j++) for (let i = 0; i < 20; i++) for (const [u, v] of [[0, 0], [1, 1], [0, 1], [0, 0], [1, 0], [1, 1]]) { const p = at(i + u, j + v); ball.push(...p, ...p); }
    this.sphere = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.sphere); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ball), gl.STATIC_DRAW);
    this.rounds = new Float32Array(200 * STRIDE); this.balls = 0;
    this.round = this.batch(this.rounds, gl.DYNAMIC_DRAW, this.sphere, ball.length / 6);

    this.load();
    this.dyn = new Float32Array(3000 * STRIDE);
    this.dynamics = this.batch(this.dyn, gl.DYNAMIC_DRAW);

    this.shTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.sun = V.norm([0.5, 0.78, 0.42]);
    return true;
  },

  // 動かない箱を、いまの場所のものに入れ替える
  load() {
    const gl = this.gl, rnd = makeRng(3), st = new Float32Array(World.boxes.length * STRIDE);
    if (this.statics) { gl.deleteBuffer(this.statics.buf); gl.deleteVertexArray(this.statics.vao); }
    World.boxes.forEach((b, i) => st.set([b.x, b.y, b.z, b.hx, b.hy, b.hz, ...b.color, b.mat, rnd(), 0, 0, 0, 1], i * STRIDE));
    this.statics = this.batch(st, gl.STATIC_DRAW); this.statics.n = World.boxes.length;
  },

  // 壊れた箱を見えなくする
  hide(i) {
    if (!this.statics || i < 0) return;
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.statics.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, (i * STRIDE + 3) * 4, new Float32Array(3));
  },

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t);
      gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  },

  batch(data, usage, mesh = this.cube, verts = 36) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    let off = 0;
    [3, 3, 3, 2, 4].forEach((n, i) => {
      gl.enableVertexAttribArray(i + 2); gl.vertexAttribPointer(i + 2, n, gl.FLOAT, false, STRIDE * 4, off * 4); gl.vertexAttribDivisor(i + 2, 1);
      off += n;
    });
    gl.bindVertexArray(null);
    return { vao, buf, n: 0, verts };
  },

  begin() { this.count = this.balls = 0; this.solids = []; },
  // 彫った形（fiend.js）。点ごとに位置3 向き3 色3 材質1 あき1
  solid(m) {
    const gl = this.gl, vao = gl.createVertexArray(), b = gl.createBuffer(), i = gl.createBuffer(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.ix), gl.STATIC_DRAW);
    for (const [at, n, off] of [[0, 3, 0], [1, 3, 3], [4, 3, 6], [5, 2, 9]]) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, n, gl.FLOAT, false, 44, off * 4); }
    gl.bindVertexArray(null); return { vao, n: m.ix.length };
  },
  put(m, p, s, q, tint) { this.solids.push({ m, p, s, q, tint }); },
  drawSolids(u, time, eye) {
    if (!this.solids.length) return; const gl = this.gl, each = (f) => { for (const o of this.solids) { gl.vertexAttrib3f(2, ...o.p); gl.vertexAttrib3f(3, o.s, o.s, o.s); gl.vertexAttrib4f(6, ...o.q); if (f) f(o); gl.bindVertexArray(o.m.vao); gl.drawElements(gl.TRIANGLES, o.m.n, gl.UNSIGNED_INT, 0); } };
    gl.disable(gl.CULL_FACE); each(eye && ((o) => gl.uniform4fv(u.uTint, o.tint || [0, 0, 0, 0]))); gl.enable(gl.CULL_FACE);
    if (eye) { gl.cullFace(gl.FRONT); each((o) => gl.uniform1f(u.uHull, Math.max(0.012 * Math.min(1, o.s * 1.3), 0.0016 * V.len(o.p.map((x, i) => x - eye[i]))))); gl.cullFace(gl.BACK); gl.uniform1f(u.uHull, 0); gl.uniform4f(u.uTint, 0, 0, 0, 0); }
  },
  // 丸い形（材質 9 はツルツル、5 は光る）。使い方は push と同じ
  ball(x, y, z, a, b, c, col, mat, q, taper = 0.5) { if (this.balls < 200) this.rounds.set([x, y, z, a, b, c, col[0], col[1], col[2], mat, taper, ...q], this.balls++ * STRIDE); },
  push(x, y, z, hx, hy, hz, c, mat, q) {
    if (this.count >= 3000) return;
    const d = this.dyn; let i = this.count++ * STRIDE;
    d[i++] = x; d[i++] = y; d[i++] = z; d[i++] = hx; d[i++] = hy; d[i++] = hz; d[i++] = c[0]; d[i++] = c[1]; d[i++] = c[2];
    d[i++] = mat; d[i++] = 0.5; d[i++] = q[0]; d[i++] = q[1]; d[i++] = q[2]; d[i] = q[3];
  },

  resize() {
    const c = this.canvas, r = Math.min(window.devicePixelRatio || 1, 2) * this.scale;
    const w = Math.max(1, Math.round(c.clientWidth * r)), h = Math.max(1, Math.round(c.clientHeight * r));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  },

  // cam: {p, right, up, fwd, fov} / fx: {mark, aim, hits, speed, focus}。shadowOnly は影にだけ描く数
  frame(cam, fx, time, shadowOnly) {
    const gl = this.gl, A = this.sun;
    this.resize();
    const W = this.canvas.width, H = this.canvas.height, aspect = W / H;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamics.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dyn, 0, this.count * STRIDE);
    if (this.balls) { gl.bindBuffer(gl.ARRAY_BUFFER, this.round.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rounds, 0, this.balls * STRIDE); }

    const lr = V.norm(V.cross([0, 1, 0], A)), lu = V.cross(A, lr), ext = 130, tex = 2 * ext / 2048;
    const at = cam.focus || cam.p, a = Math.round(V.dot(at, lr) / tex) * tex, b = Math.round(V.dot(at, lu) / tex) * tex, c = V.dot(at, A);
    const center = [0, 1, 2].map((i) => lr[i] * a + lu[i] * b + A[i] * c);
    const lvp = M4.mul(M4.ortho(ext, ext, 420), M4.view(lr, lu, A.map((x) => -x), center));

    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo);
    gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p); gl.uniformMatrix4fv(this.depth.u.uVP, false, lvp);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    this.draw(this.statics, this.statics.n); this.draw(this.dynamics, this.count); if (this.balls) this.draw(this.round, this.balls); this.drawSolids(this.depth.u, time);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const vp = M4.mul(M4.perspective(cam.fov, aspect, 0.08, 2600), M4.view(cam.right, cam.up, cam.fwd, cam.p));
    const u = this.box.u;
    gl.useProgram(this.box.p);
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniformMatrix4fv(u.uLVP, false, lvp);
    gl.uniform3fv(u.uEye, cam.p); gl.uniform3fv(u.uSun, A); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uIsland, ISLAND); gl.uniform1i(u.uSh, 0);
    const S0 = SCENES[World.scene], S = Mood.sky ? { ...S0, sky: Mood.sky, lit: Mood.lit.map((x) => x + Mood.flash * 0.35), shade: Mood.shade } : S0, night = S.id === 3;
    gl.uniform1i(u.uScene, S.id); gl.uniform4fv(u.uRiver, S.river || [0, 0, 0, 0]); gl.uniform3fv(u.uLake, S.lake || [0, 0, 0]); gl.uniform1f(u.uFog, S.fog);
    gl.uniform3fv(u.uH, S.sky[0]); gl.uniform3fv(u.uM, S.sky[1]); gl.uniform3fv(u.uLit, S.lit); gl.uniform3fv(u.uShade, S.shade);
    const wet = World.deep && (Sea.in && View.bird || cam.p[1] < SEA.level) ? 1 : 0, see = wet && View.bird ? 1 : 0;
    gl.uniform4f(u.uSea, World.deep ? SEA.level : -999, wet, see, SEA.bed);
    gl.uniform4fv(u.uMark, fx.mark); gl.uniform4fv(u.uAim, fx.aim); gl.uniform4fv(u.uHit, fx.hits); gl.uniform1fv(u.uHitAge, fx.ages);
    gl.bindTexture(gl.TEXTURE_2D, this.shTex);
    gl.uniform4fv(u.uCut, fx.cut); gl.uniform1f(u.uOnly, 0); gl.uniform1f(u.uDot, 7 * H / Math.max(1, this.canvas.clientHeight));
    this.draw(this.statics, this.statics.n);
    if (night) { gl.uniform3f(u.uLit, 1, 1, 1); gl.uniform3f(u.uShade, 0.66, 0.66, 0.88); }      // 夜でも敵や主人公は見やすく
    else if (Mood.dark > 0.02) { const m = (a, b) => a.map((x, i) => lerp(x, b[i], 0.35)); gl.uniform3fv(u.uLit, m(S0.lit, S.lit)); gl.uniform3fv(u.uShade, m(S0.shade, S.shade)); }      // 空が暗くても、動く物は見やすく
    gl.uniform1f(u.uOnly, 1); this.draw(this.dynamics, this.count - shadowOnly); if (this.balls) this.draw(this.round, this.balls); this.drawSolids(u, time, cam.p);      // 動く物で透けるのは、巨大ティラノ（材質 8）だけ

    const tan = Math.tan(cam.fov / 2);
    gl.bindVertexArray(this.empty);
    gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.sky.p);
    const s = this.sky.u;
    gl.uniform3fv(s.uR, cam.right); gl.uniform3fv(s.uU, cam.up); gl.uniform3fv(s.uF, cam.fwd); gl.uniform3fv(s.uSun, A);
    gl.uniform1i(s.uScene, S.id); gl.uniform3fv(s.uH, S.sky[0]); gl.uniform3fv(s.uM, S.sky[1]); gl.uniform3fv(s.uZ, S.sky[2]);
    gl.uniform2f(s.uTan, tan * aspect, tan); gl.uniform1f(s.uTime, time); gl.uniform1f(s.uWet, wet); gl.uniform1f(s.uDark, Mood.dark); gl.uniform1f(s.uFlash, Mood.flash);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (fx.beam) {
      const b = this.beam.u, e = fx.beam;
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.beam.p);
      gl.uniform3fv(b.uR, cam.right); gl.uniform3fv(b.uU, cam.up); gl.uniform3fv(b.uF, cam.fwd); gl.uniform3fv(b.uEye, cam.p);
      gl.uniform3fv(b.uO, e.o); gl.uniform3fv(b.uD, e.d); gl.uniform2f(b.uTan, tan * aspect, tan);
      gl.uniform1f(b.uTime, time); gl.uniform1f(b.uLen, e.len); gl.uniform1f(b.uBall, e.ball); gl.uniform1f(b.uRad, e.r); gl.uniform3fv(b.uCol, BEAM_COLOR);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    if (fx.lines > 0.02) {
      const f = fx.focus, z = Math.max(0.35, V.dot(f, cam.fwd));
      const cx = clamp(V.dot(f, cam.right) / z / (tan * aspect), -0.7, 0.7), cy = clamp(V.dot(f, cam.up) / z / tan, -0.7, 0.7);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.lines.p);
      const l = this.lines.u;
      gl.uniform2f(l.uC, cx, cy); gl.uniform1f(l.uA, fx.lines); gl.uniform1f(l.uAspect, aspect); gl.uniform1f(l.uSeed, Math.floor(time * 18) % 50);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.depthMask(true); gl.depthFunc(gl.LESS);
  },

  draw(b, n) { this.gl.bindVertexArray(b.vao); this.gl.drawArraysInstanced(this.gl.TRIANGLES, 0, b.verts, n); },
};
