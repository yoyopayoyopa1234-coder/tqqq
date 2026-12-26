/* sky.js — '불꽃쇼'의 하늘. WebGL2 하나로 밤하늘 · 불꽃 · 드론 글자 · 도시 · 강을 그린다.
   자료는 show.js 가 넣어 준다. 여기서는 숫자를 만들지 않는다.
   · 불꽃: 한 발마다 별 수십~이백 개. 위치는 발사 뒤 지난 시간으로 바로 계산(공기저항·중력 포함)하므로 프레임마다 자료를 올리지 않는다.
   · 드론: 글자를 점으로 바꿔 자리로 날아간다(form).
   · 도시: 상자 하나 = 값 하나(city). 강에는 위쪽 장면이 그대로 비친다.
   좌표는 모두 CSS 픽셀, 위가 0. */
(function () {
  'use strict';
  var W = window, D = document;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function mix(a, b, k) { return a + (b - a) * k; }
  function ease(k) { k = clamp(k, 0, 1); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
  function even(c) { var l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, f = Math.min(1, 0.27 / Math.max(l, 0.01)); return [c[0] * f, c[1] * f, c[2] * f]; }
  function lin(h) {                                        // '#rrggbb' → 빛의 세기(선형) [r,g,b]
    if (typeof h !== 'string') return h;
    var n = parseInt(h.slice(1), 16), f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return [f(n >> 16 & 255), f(n >> 8 & 255), f(n & 255)];
  }

  /* ───────── 셰이더 ───────── */
  var HEAD = '#version 300 es\nprecision highp float;precision highp int;\n';
  var CLIP = 'uniform vec2 uRes;vec4 clip(vec2 p){return vec4(p.x/uRes.x*2.-1.,1.-p.y/uRes.y*2.,0.,1.);}\n';
  var HASH = 'float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\n';
  // 별 하나가 시간 t 에 있는 자리: 공기저항으로 느려지며 퍼지고, 무거워져 떨어진다
  var STAR = 'uniform vec2 uOrg;uniform float uT,uR,uK,uG,uLife,uTrail,uW,uTw,uIn,uAmp,uDpr;uniform vec3 uC1,uC2;\n' +
    'float core;vec2 P(vec3 d,float t){float e=1.-exp(-uK*t);return uOrg+d.xy*uR*e*mix(1.,.42,core)+vec2(0.,uG/uK*(t-e/uK));}\n' +
    'vec3 tint(float a,float r){vec3 c=mix(uC1,uC2,core);c=mix(c,c*vec3(1.,.42,.16),smoothstep(.55,1.,a)*.55);return c*1.25+vec3(1.1,.95,.8)*exp(-uT*9.);}\n' +
    'float glow(float a,vec4 r){float b=pow(1.-a,1.25);float f=step(.42,fract(r.x*17.3+uT*(8.+r.y*9.)));return b*mix(1.,f*1.9,uTw*smoothstep(.3,.62,a));}\n';
  var VS_TRAIL = HEAD + CLIP + STAR +
    'layout(location=0) in vec2 q;layout(location=1) in vec3 dir;layout(location=2) in vec4 rnd;out vec3 vC;out vec2 vQ;\n' +
    'void main(){core=step(rnd.w,uIn);float L=uLife*(.7+.5*rnd.y)*mix(1.,.8,core),a=uT/L;if(a>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}\n' +
    'float tl=uTrail*(.55+.9*rnd.z),t1=max(0.,uT-q.x*tl),t2=max(0.,uT-(q.x+.09)*tl);vec2 p=P(dir,t1),o=P(dir,t2),v=p-o;float l=length(v);v=l>.001?v/l:vec2(0.,1.);\n' +
    'float w=uW*(1.-.72*q.x)*(1.-.45*a)*(.75+.5*rnd.x);p+=vec2(-v.y,v.x)*q.y*w;float s=1.-q.x;vC=tint(a,rnd.x)*glow(a,rnd)*uAmp*s*s*(.35+.65*s);vQ=vec2(q.x*24.+rnd.x*90.,q.y);gl_Position=clip(p);}';
  var FS_TRAIL = HEAD + HASH + 'in vec3 vC;in vec2 vQ;uniform float uT,uGl;out vec4 o;void main(){float f=1.-vQ.y*vQ.y;float g=mix(1.,step(.45,hash(vec2(floor(vQ.x),floor(uT*22.))))*2.,uGl);o=vec4(vC*f*g,0.);}';
  var VS_HEAD = HEAD + CLIP + STAR +
    'layout(location=1) in vec3 dir;layout(location=2) in vec4 rnd;out vec3 vC;\n' +
    'void main(){core=step(rnd.w,uIn);float L=uLife*(.7+.5*rnd.y)*mix(1.,.8,core),a=uT/L;if(a>=1.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}\n' +
    'float cr=uTw*smoothstep(.72,.9,a);vC=tint(a,rnd.x)*glow(a,rnd)*uAmp*2.1*(1.+cr*2.);gl_PointSize=uDpr*uW*(1.7+1.5*rnd.x)*(1.-.5*a)*(1.+1.4*exp(-uT*7.));gl_Position=clip(P(dir,uT));}';
  var FS_DOT = HEAD + 'in vec3 vC;out vec4 o;void main(){vec2 d=gl_PointCoord*2.-1.;float r=dot(d,d);if(r>1.)discard;o=vec4(vC*(1.-r)*(1.-r),0.);}';
  // 올라가는 불꽃탄의 꼬리
  var VS_RISE = HEAD + CLIP + 'layout(location=2) in vec4 rnd;uniform vec2 uA,uB;uniform float uT,uDpr,uAmp;uniform vec3 uC1;out vec3 vC;\n' +
    'void main(){float e=float(gl_VertexID)/70.,k=uT;if(e>k){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}float ag=k-e,z=1.-pow(1.-e,2.);vec2 p=mix(uA,uB,vec2(e,z));\n' +
    'p+=vec2((rnd.x-.5)*26.*ag,(rnd.y*22.+30.*ag)*ag);float b=exp(-ag*7.5);vC=(uC1*.7+vec3(1.,.55,.2)*.8)*b*uAmp*(.5+rnd.z);gl_PointSize=uDpr*(1.3+2.6*b*rnd.w);gl_Position=clip(p);}';
  // 큰 빛 덩이(터지는 순간의 섬광, 머리 빛)
  var VS_SPOT = HEAD + CLIP + 'uniform vec2 uOrg;uniform float uW,uDpr;uniform vec3 uC1;out vec3 vC;out vec2 vP;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vP=c;vC=uC1;gl_Position=clip(uOrg+c*uW);}';
  var FS_SPOT = HEAD + 'in vec3 vC;in vec2 vP;out vec4 o;void main(){float r=length(vP);if(r>1.)discard;float g=exp(-r*r*7.)+.35*pow(1.-r,3.);o=vec4(vC*g*(1.-r),0.);}';
  // 붙박이 별
  var VS_STARS = HEAD + CLIP + 'layout(location=2) in vec4 rnd;uniform float uT,uDpr;out vec3 vC;void main(){float b=.25+.75*pow(rnd.z,4.);b*=.65+.35*sin(uT*(.6+rnd.w*2.4)+rnd.x*60.);vC=mix(vec3(.55,.68,1.),vec3(1.,.86,.66),rnd.w)*b*.85;gl_PointSize=uDpr*(1.1+1.9*rnd.z*rnd.z);gl_Position=clip(vec2(rnd.x*uRes.x,rnd.y*uRes.y));}';
  // 드론 대형
  var VS_DRONE = HEAD + CLIP + 'layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;layout(location=2) in vec4 rnd;uniform vec2 uOrg,uBox;uniform float uT,uM,uDpr,uSz,uHalo,uRot,uPh,uFade;uniform vec3 uC1,uC2,uC3,uC4;uniform float uCk;out vec3 vC;out float vA;\n' +
    'float ez(float k){return k<.5?4.*k*k*k:1.-pow(-2.*k+2.,3.)/2.;}\n' +
    'void main(){float d=rnd.x*.38,k=ez(clamp((uM-d)/.62,0.,1.));vec3 p=mix(a0.xyz,a1.xyz,k);float fly=sin(k*3.14159);vec2 dir=normalize(a1.xy-a0.xy+vec2(.01,.01));p.xy+=vec2(-dir.y,dir.x)*fly*(rnd.y-.5)*90.;p.z+=fly*(rnd.z-.3)*170.;\n' +
    'vec3 p0=p;p.xy+=vec2(sin(uT*1.1+rnd.z*40.),cos(uT*.9+rnd.w*40.))*(.3+fly*3.);float cs=cos(uRot),sn=sin(uRot);p=vec3(p.x*cs+p.z*sn,p.y,p.z*cs-p.x*sn);float per=760./(760.+p.z);vec2 s=uOrg+p.xy*per;\n' +
    'float a=mix(a0.w,a1.w,k);vec3 c=mix(mix(uC1,uC2,uCk),mix(uC3,uC4,uCk),clamp(p.y/uBox.y+.5,0.,1.));float wv=pow(.5+.5*sin(p.x*.017+p.y*.012-uPh*2.1),22.);float tw=step(.985,fract(rnd.w*13.+uT*.21))*2.2;\n' +
    'float bk=step(6.,p0.z);c=mix(c,c*vec3(1.,.38,.3),bk*.8);vC=c*(1.42+.24*sin(uT*2.+rnd.y*30.))+(c+vec3(.3,.26,.2))*(wv*1.3+tw)*(1.-bk)+vec3(.5,.36,.2)*fly;vC*=a*uFade;vA=a*uFade;gl_PointSize=uDpr*uSz*per*(uHalo>.5?5.2:1.)*(1.+.25*wv);gl_Position=clip(s);if(a<.01)gl_Position=vec4(2.,2.,2.,1.);}';
  var FS_DRONE = HEAD + 'in vec3 vC;in float vA;uniform float uHalo;out vec4 o;void main(){vec2 d=gl_PointCoord*2.-1.;float r=length(d);if(r>1.)discard;if(uHalo>.5){float k=1.-r;o=vec4(0.,0.,0.,k*k*.52*min(1.,vA*1.6));return;}float c=smoothstep(.92,.5,r);o=vec4(vC*(c*.95+.22*(1.-r)),0.);}';
  // 도시
  var VS_CITY = HEAD + 'uniform vec2 uRes;layout(location=0) in vec3 pos;layout(location=3) in vec3 nor;layout(location=1) in vec4 a;layout(location=2) in vec4 b;layout(location=4) in vec4 col;layout(location=5) in float row;uniform vec4 uCam;uniform vec2 uScr;uniform float uMix,uRow,uDz,uGrow,uHotA;uniform int uHot;\n' +
    'out vec3 vN;out vec2 vUV;out float vY,vH,vS,vD,vK,vFog,vW;out vec3 vC;out vec2 vP;\n' +
    'void main(){float h=mix(b.x,b.y,uMix)*uGrow;float z0=a.y;float keep=1.;if(row>=0.){float r=row-uRow;keep=smoothstep(-1.,-.15,r);z0=max(r,-1.)*uDz;}h*=keep;vec3 p=vec3(a.x+pos.x*a.z,pos.y*h,z0+pos.z*a.w);float Z=uCam.z+p.z;vec2 s=vec2(uScr.x+uCam.w*(p.x-uCam.x)/Z,uScr.y-uCam.w*(p.y-uCam.y)/Z);\n' +
    'vN=nor;vUV=abs(nor.x)>.5?vec2((pos.z+.5)*a.w,p.y):vec2((pos.x+.5)*a.z,p.y);if(nor.y>.5)vUV=(pos.xz+.5)*a.zw;vW=abs(nor.x)>.5?a.w:a.z;vY=p.y;vH=h;vS=b.z;vD=b.w;vC=col.rgb;vK=col.a;if(gl_InstanceID==uHot){vK*=1.+uHotA*2.6;vD=mix(vD,1.,uHotA);}vFog=clamp(p.z/14.,0.,1.);vP=s;\n' +
    'vec2 n=vec2(s.x/uRes.x*2.-1.,1.-s.y/uRes.y*2.);float zn=clamp((Z-1.)/60.,0.,1.)*2.-1.;gl_Position=vec4(n*Z,zn*Z,Z);if(h<.004)gl_Position=vec4(2.,2.,2.,1.);}';
  var FS_CITY = HEAD + HASH + 'in vec3 vN;in vec2 vUV;in float vY,vH,vS,vD,vK,vFog,vW;in vec3 vC;in vec2 vP;uniform float uT,uCell;uniform vec4 uL[4];uniform vec3 uLc[4];out vec4 o;\n' +
    'void main(){float side=abs(vN.x),top=step(.5,vN.y);vec3 c=vec3(.0012,.0016,.0048)*(1.+vK);vec2 cell=vec2(.094,.085)*uCell,g=vUV/cell,id=floor(g),f=fract(g);float px=max(fwidth(g.x),fwidth(g.y));\n' +
    'float win=smoothstep(.16,.24,f.x)*smoothstep(.84,.76,f.x)*smoothstep(.2,.3,f.y)*smoothstep(.86,.76,f.y);win=mix(win,.36,smoothstep(.45,1.1,px));float h=hash(id+vec2(vS*91.7+side*13.,vS*37.1)),on=step(1.-vD,h);\n' +
    'float fl=.72+.28*sin(uT*(.4+h*1.9)+h*44.);vec3 wc=mix(vec3(1.,.55,.2),vC,.35+.6*vK);if(top<.5){c+=wc*win*on*fl*mix(.16,1.1,vK)*(1.-.5*side);\n' +
    'float e=smoothstep(.055,0.,vH-vY);c+=vC*e*vK*3.2;float ed=smoothstep(.03,0.,min(vUV.x,vW-vUV.x));c+=vC*ed*vK*.55*(1.-.4*side);c+=vC*vK*.035*pow(vY/max(vH,.01),2.);}else{c+=vC*vK*.16;}\n' +
    'for(int i=0;i<4;i++){if(uL[i].z<.004)continue;vec2 d=uL[i].xy-vP;float r=length(d),q=uL[i].z/(1.+r*r*uL[i].w);float n=top>.5?1.:side>.5?max(0.,sign(d.x)*vN.x)*.95:.42;c+=uLc[i]*q*n*(.05+.13*top)*(.35+.65*clamp(vY/3.,0.,1.));}\n' +
    'c=mix(c,vec3(.0024,.0015,.0072),vFog*.55);o=vec4(c,1.);}';
  // 땅(도시가 선 자리)
  var VS_GROUND = HEAD + CLIP + 'uniform vec4 uBx;out vec2 vP;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);vP=c;gl_Position=clip(vec2(mix(uBx.x,uBx.z,c.x),mix(uBx.y,uBx.w,c.y)));}';
  var FS_GROUND = HEAD + 'in vec2 vP;uniform vec3 uC1;out vec4 o;void main(){float q=smoothstep(.955,.985,vP.y);o=vec4(mix(vec3(.0015,.001,.005),vec3(.004,.004,.012),vP.y)+uC1*q*.55,1.);}';

  var VS_FULL = HEAD + 'out vec2 v;void main(){vec2 c=vec2((gl_VertexID<<1)&2,gl_VertexID&2);v=c;gl_Position=vec4(c*2.-1.,0.,1.);}';
  // 하늘(저해상도): 그러데이션 + 불꽃에 비친 연기
  var FS_SKY = HEAD + 'in vec2 v;out vec4 o;uniform sampler2D tN;uniform vec2 uRes;uniform float uT,uHy,uHz;uniform vec3 uHc;uniform vec4 uL[6];uniform vec3 uLc[6];\n' +
    'float n2(vec2 p){return texture(tN,p).r;}\n' +
    'void main(){vec2 p=vec2(v.x,1.-v.y)*uRes;float y=p.y/max(uRes.y,1.);vec2 q=p/900.;float s=n2(q*vec2(.62,1.05)+vec2(uT*.0045,uT*.0016))*.55+n2(q*vec2(1.7,2.7)-vec2(uT*.007,0.))*.3+n2(q*5.3+vec2(uT*.012,uT*.004))*.15;s=smoothstep(.32,.78,s);\n' +
    'vec3 c=mix(vec3(.0008,.0012,.0058),vec3(.0028,.0024,.0135),smoothstep(0.,1.,y));float hz=exp(-abs(p.y-uHy)/120.)*uHz*step(p.y,uHy+2.);c+=vec3(.010,.004,.018)*hz+uHc*.075*hz*hz*hz;c+=vec3(.0016,.0015,.0052)*s;\n' +
    'for(int i=0;i<6;i++){float I=uL[i].z;if(I<.004)continue;vec2 d=p-uL[i].xy;float r2=dot(d,d)*uL[i].w;c+=uLc[i]*I*(.006/(1.+r2*1.4)+.070*s*s/(1.+r2*2.2));}o=vec4(c,1.);}';
  var FS_DOWN = HEAD + 'in vec2 v;out vec4 o;uniform sampler2D t0;uniform vec2 uPx;void main(){vec3 c=texture(t0,v+uPx*vec2(-1.,-1.)).rgb+texture(t0,v+uPx*vec2(1.,-1.)).rgb+texture(t0,v+uPx*vec2(-1.,1.)).rgb+texture(t0,v+uPx*vec2(1.,1.)).rgb;o=vec4(min(c*.25,vec3(9.)),1.);}';
  var FS_BLUR = HEAD + 'in vec2 v;out vec4 o;uniform sampler2D t0;uniform vec2 uPx;void main(){vec3 c=texture(t0,v).rgb*.227;c+=(texture(t0,v+uPx*1.385).rgb+texture(t0,v-uPx*1.385).rgb)*.3162;c+=(texture(t0,v+uPx*3.231).rgb+texture(t0,v-uPx*3.231).rgb)*.0703;o=vec4(c,1.);}';
  // 마지막 합치기: 하늘 + 장면 + 빛 번짐, 물가 아래는 위쪽을 뒤집어 비춘다
  var FS_OUT = HEAD + HASH + 'in vec2 v;out vec4 o;uniform sampler2D tS,tA,tB,tK;uniform vec2 uRes;uniform float uT,uHy,uRb,uDim,uFr;\n' +
    'vec3 lit(vec2 p,float soft){vec2 u=vec2(p.x/uRes.x,1.-p.y/uRes.y);if(u.y>1.||u.y<0.)return vec3(0.);return mix(texture(tS,u).rgb,vec3(0.),soft)+texture(tA,u).rgb*(.62+soft*1.)+texture(tB,u).rgb*(.42+soft*.5)+texture(tK,u).rgb;}\n' +
    'void main(){vec2 p=vec2(v.x,1.-v.y)*uRes;float riv=step(uHy,p.y)*(1.-smoothstep(uRb-150.,uRb,p.y));vec3 c=vec3(0.);if(riv<1.)c=lit(p,0.);\n' +
    'if(riv>0.){float d=p.y-uHy,k=1./(1.+d*.03);float a=sin(d*1.9*k*3.2-uT*2.6+sin(p.x*.017+uT*.6)*1.7),b=sin(d*.85*k*3.6+uT*1.7+sin(p.x*.041-uT*.9)*1.3);float am=.7+d*.019;vec2 q=vec2(p.x+(a*1.5+b)*am,uHy-d*.98-(a+b)*(.9+d*.034));\n' +
    'float s=clamp(d/70.,0.,1.);vec3 r=lit(q,s*.8);float bd=.58+.42*smoothstep(-.5,.9,a*.65+b*.5);vec3 w=vec3(.0012,.0016,.0065)+r*bd*mix(.66,.085,smoothstep(0.,150.,d))*vec3(.86,.93,1.08);w+=vec3(.25,.16,.09)*exp(-d*.42)*.35;c=mix(c,w,riv);}\n' +
    'c*=uDim;float vg=smoothstep(1.35,.35,length(v-.5));c*=.74+.26*vg;float lm=dot(c,vec3(.3,.5,.2));c=max(vec3(0.),mix(vec3(lm),c,1.16));float mx=max(c.r,max(c.g,c.b));vec3 hp=c*(1.-exp(-mx*1.34))/max(mx,1e-4),pc=1.-exp(-c*1.28);c=mix(pc,hp,.6);c=pow(c,vec3(1./2.15));c+=(hash(gl_FragCoord.xy+uFr)-.5)/160.;o=vec4(c,1.);}';

  /* ───────── 엔진 ───────── */
  W.SkyShow = function (cv, opt) {
    opt = opt || {};
    var ga = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true };
    var gl = null, soft = false;
    try { gl = cv.getContext('webgl2', ga); if (!gl) { ga.failIfMajorPerformanceCaveat = false; gl = cv.getContext('webgl2', ga); soft = true; } } catch (e) {}
    if (!gl) return null;
    var HF = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    var G = { soft: soft, onburst: null, lost: false }, prog = {}, vao = {}, buf = {}, fb = {};
    var S = { w: 0, h: 0, dpr: 1, cap: opt.dpr || 2, hy: 0, rb: 0, scroll: 0, dim: 1, hz: 1 };

    function sh(t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    function link(name, v, f) {
      var p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, v), b = sh(gl.FRAGMENT_SHADER, f); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); prog[name] = { p: p, u: null, s: [a, b] };
    }
    function ready(name) {
      var P = prog[name], p = P.p; if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ' ' + gl.getProgramInfoLog(p) + ' ' + P.s.map(function (x) { return gl.getShaderInfoLog(x); }).join(' '));
      var u = P.u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); }
    }
    function use(name) { var P = prog[name]; if (!P.u) ready(name); gl.useProgram(P.p); return P.u; }
    function abuf(data, usage) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); return b; }
    function attr(loc, size, stride, off, div) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); if (div) gl.vertexAttribDivisor(loc, div); }

    /* 별의 방향 묶음: 공(sphere) · 고리(ring) · 야자(palm) */
    var NS = 260, SHAPES = {};
    function seedRnd(a) { return function () { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }
    function shape(kind) {
      var r = seedRnd(kind.length * 977 + kind.charCodeAt(0) * 31), n = kind === 'ring' ? 84 : kind === 'palm' ? 130 : kind === 'fan' ? 90 : NS, a = new Float32Array(n * 7);
      for (var i = 0; i < n; i++) {
        var x, y, z, u, t;
        if (kind === 'ring') { t = i / n * 6.28318; x = Math.cos(t); y = Math.sin(t) * 0.36; z = Math.sin(t); var tl = -0.42; u = x * Math.cos(tl) - y * Math.sin(tl); y = x * Math.sin(tl) + y * Math.cos(tl); x = u; }
        else if (kind === 'fan') { t = -1.5708 + (r() + r() - 1) * 0.62; var q0 = 0.42 + 0.58 * Math.pow(r(), 0.6); x = Math.cos(t) * q0; y = Math.sin(t) * q0; z = 0; }
        else if (kind === 'palm') { t = (i % 13) / 13 * 6.28318 + (r() - 0.5) * 0.1; var q = 0.35 + 0.65 * Math.pow(r(), 0.5); x = Math.cos(t) * q; y = Math.sin(t) * q - 0.12; z = 0; }
        else { z = 1 - 2 * (i + 0.5) / n; t = i * 2.399963 + r() * 0.5; u = Math.sqrt(1 - z * z); x = u * Math.cos(t); y = u * Math.sin(t); var j = 0.93 + r() * 0.12; x *= j; y *= j; }
        a.set([x, y, z, r(), r(), r(), r()], i * 7);
      }
      return { n: n, a: a };
    }
    function box() {                                       // 상자(윗면·앞면·양옆)
      var v = [], f = function (n, a, b, c, d) { [a, b, c, a, c, d].forEach(function (p) { v.push(p[0], p[1], p[2], n[0], n[1], n[2]); }); };
      f([0, 0, -1], [-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]);
      f([-1, 0, 0], [-0.5, 0, 0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [-0.5, 1, 0.5]);
      f([1, 0, 0], [0.5, 0, -0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [0.5, 1, -0.5]);
      f([0, 1, 0], [-0.5, 1, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]);
      return new Float32Array(v);
    }
    var NOISE = (function () {                             // 이어 붙는 구름 무늬 128×128
      var n = 128, r = seedRnd(7), base = [], o = new Uint8Array(n * n), k, x, y;
      for (k = 0; k < 3; k++) { var m = 8 << k, g = new Float32Array(m * m); for (x = 0; x < m * m; x++) g[x] = r(); base.push({ m: m, g: g }); }
      var s = function (t) { return t * t * (3 - 2 * t); };
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        var v = 0, am = 0.55;
        for (k = 0; k < 3; k++) { var b = base[k], fx = x / n * b.m, fy = y / n * b.m, ix = fx | 0, iy = fy | 0, tx = s(fx - ix), ty = s(fy - iy), at = function (i, j) { return b.g[(j % b.m) * b.m + i % b.m]; };
          v += am * mix(mix(at(ix, iy), at(ix + 1, iy), tx), mix(at(ix, iy + 1), at(ix + 1, iy + 1), tx), ty); am *= 0.5; }
        o[y * n + x] = clamp(v / 0.9625 * 255, 0, 255);
      }
      return o;
    })();

    var ND = 1500, dr = { a0: new Float32Array(ND * 4), a1: new Float32Array(ND * 4), rnd: new Float32Array(ND * 4), t0: -9, dur: 1.7, n: 0, sz: 4, c: null, c0: null, org: [0, 0], box: 100, on: false };
    (function () { var r = seedRnd(42); for (var i = 0; i < ND * 4; i++) dr.rnd[i] = r(); for (i = 0; i < ND; i++) { dr.a0[i * 4] = dr.a1[i * 4] = (r() - 0.5) * 300; dr.a0[i * 4 + 1] = dr.a1[i * 4 + 1] = 240 + r() * 80; } })();
    var ct = { n: 0, data: null, t0: 0, mix: 1, row: 0, rowTo: 0, grow: 0, dz: 1.5, zf: 9, camY: 2.3, u: 50, cell: 1, camX: 0, kind: '' };

    function init() {
      link('trail', VS_TRAIL, FS_TRAIL); link('head', VS_HEAD, FS_DOT); link('rise', VS_RISE, FS_DOT); link('spot', VS_SPOT, FS_SPOT); link('stars', VS_STARS, FS_DOT);
      link('drone', VS_DRONE, FS_DRONE); link('city', VS_CITY, FS_CITY); link('ground', VS_GROUND, FS_GROUND);
      link('sky', VS_FULL, FS_SKY); link('down', VS_FULL, FS_DOWN); link('blur', VS_FULL, FS_BLUR); link('out', VS_FULL, FS_OUT);
      var K = 9, q = []; for (var i = 0; i <= K; i++) q.push(i / K, -1, i / K, 1);
      buf.q = abuf(new Float32Array(q)); buf.qn = q.length / 2;
      ['ball', 'ring', 'palm', 'fan'].forEach(function (k) {
        var s = shape(k), b = abuf(s.a);
        vao['t' + k] = gl.createVertexArray(); gl.bindVertexArray(vao['t' + k]); gl.bindBuffer(gl.ARRAY_BUFFER, buf.q); attr(0, 2, 8, 0); gl.bindBuffer(gl.ARRAY_BUFFER, b); attr(1, 3, 28, 0, 1); attr(2, 4, 28, 12, 1);
        vao['h' + k] = gl.createVertexArray(); gl.bindVertexArray(vao['h' + k]); gl.bindBuffer(gl.ARRAY_BUFFER, b); attr(1, 3, 28, 0); attr(2, 4, 28, 12);
        SHAPES[k] = s.n;
      });
      vao.none = gl.createVertexArray();
      buf.a0 = abuf(dr.a0, gl.DYNAMIC_DRAW); buf.a1 = abuf(dr.a1, gl.DYNAMIC_DRAW); buf.rnd = abuf(dr.rnd);
      vao.drone = gl.createVertexArray(); gl.bindVertexArray(vao.drone); gl.bindBuffer(gl.ARRAY_BUFFER, buf.a0); attr(0, 4, 16, 0); gl.bindBuffer(gl.ARRAY_BUFFER, buf.a1); attr(1, 4, 16, 0); gl.bindBuffer(gl.ARRAY_BUFFER, buf.rnd); attr(2, 4, 16, 0);
      vao.rnd = gl.createVertexArray(); gl.bindVertexArray(vao.rnd); gl.bindBuffer(gl.ARRAY_BUFFER, buf.rnd); attr(2, 4, 16, 0);
      buf.box = abuf(box()); buf.city = gl.createBuffer();
      vao.city = gl.createVertexArray(); gl.bindVertexArray(vao.city); gl.bindBuffer(gl.ARRAY_BUFFER, buf.box); attr(0, 3, 24, 0); attr(3, 3, 24, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.city); attr(1, 4, 52, 0, 1); attr(2, 4, 52, 16, 1); attr(4, 4, 52, 32, 1); attr(5, 1, 52, 48, 1);
      if (ct.data) gl.bufferData(gl.ARRAY_BUFFER, ct.data, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(null);
      buf.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, buf.noise); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, NOISE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      S.fw = 0;
    }

    function target(w, h, depth) {
      var t = gl.createTexture(), f = gl.createFramebuffer(), rb = null; gl.bindTexture(gl.TEXTURE_2D, t);
      if (HF) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
      return { t: t, f: f, w: w, h: h, rb: rb };
    }
    function drop(t) { if (!t) return; gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); if (t.rb) gl.deleteRenderbuffer(t.rb); }
    function alloc() {
      var w = Math.max(2, Math.round(S.w * S.dpr)), h = Math.max(2, Math.round(S.h * S.dpr)); if (S.fw === w && S.fh === h) return; S.fw = w; S.fh = h; cv.width = w; cv.height = h;
      ['s', 'a', 'a2', 'b', 'b2', 'k'].forEach(function (k) { drop(fb[k]); });
      fb.s = target(w, h, true);
      if (HF && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { HF = false; S.fw = 0; drop(fb.s); fb.s = null; alloc(); return; }
      var q = Math.max(2, Math.round(w / (2 * S.dpr))), r = Math.max(2, Math.round(h / (2 * S.dpr)));
      fb.a = target(q >> 1, r >> 1); fb.a2 = target(q >> 1, r >> 1); fb.b = target(q >> 3, r >> 3); fb.b2 = target(q >> 3, r >> 3); fb.k = target(q >> 2, r >> 2);
    }
    G.resize = function (w, h) { S.w = w; S.h = h; S.dpr = Math.min(S.cap, W.devicePixelRatio || 1); };
    G.cap = function (v) { if (v != null) { S.cap = v; S.dpr = Math.min(v, W.devicePixelRatio || 1); } return S.cap; };
    /* 물가(hy)·강 끝(rb)은 문서 위쪽에서 잰 자리, scroll 은 지금 스크롤 */
    G.place = function (o) { for (var k in o) S[k] = k === 'hc' ? lin(o[k]) : o[k]; };

    /* ───── 불꽃 ───── */
    var shells = [], NOW = 0;
    var KIND = {   // R 크기배 · k 공기저항 · g 중력 · life 수명 · trail 꼬리 · w 굵기 · tw 반짝임 · in 안쪽 심의 비율 · gl 꼬리의 금가루
      peony: { s: 'ball', n: 240, R: 1.05, k: 2.5, g: 46, life: 1.75, trail: 0.2, w: 1.5, tw: 0.5, inn: 0.24, gl: 0, amp: 1.15 },
      mum: { s: 'ball', n: 190, R: 1.12, k: 1.75, g: 50, life: 2.1, trail: 0.62, w: 1.35, tw: 0.25, inn: 0, gl: 0.25, amp: 1 },
      willow: { s: 'ball', n: 150, R: 1.18, k: 1.5, g: 92, life: 3.3, trail: 1.25, w: 1.25, tw: 0.15, inn: 0, gl: 0.85, amp: 0.95 },
      strobe: { s: 'ball', n: 220, R: 0.95, k: 2.3, g: 40, life: 2.5, trail: 0.09, w: 1.7, tw: 1, inn: 0.3, gl: 0, amp: 1.25 },
      palm: { s: 'palm', n: 130, R: 1.15, k: 1.7, g: 78, life: 2.1, trail: 0.72, w: 1.8, tw: 0.1, inn: 0, gl: 0.5, amp: 0.95 },
      dahlia: { s: 'ball', n: 64, R: 1.15, k: 2.0, g: 44, life: 2, trail: 0.42, w: 2.7, tw: 0.3, inn: 0.2, gl: 0, amp: 1 },
      mine: { s: 'fan', n: 90, R: 1.35, k: 1.7, g: 150, life: 1.5, trail: 0.36, w: 1.35, tw: 0.35, inn: 0, gl: 0.45, amp: 1.05 },
      saturn: { s: 'ring', n: 84, R: 1.32, k: 2.3, g: 42, life: 1.8, trail: 0.24, w: 1.8, tw: 0.35, inn: 0, gl: 0, amp: 1.35 },
      pop: { s: 'ball', n: 70, R: 0.42, k: 3.2, g: 70, life: 0.95, trail: 0.24, w: 1.2, tw: 0.4, inn: 0, gl: 0.4, amp: 1.1 }
    };
    G.R = function () { return Math.min(S.w * 0.36, S.h * 0.27, 250); };
    /* spec = { kind, c:'#색', c2:'#안쪽 색', size, x, y (화면 안 CSS 픽셀), rise: 올라가는 시간(0 이면 바로 터짐), tag } */
    G.fire = function (o) {
      var K = KIND[o.kind] || KIND.peony, x = o.x, y = o.y, rise = o.rise == null ? 0.95 : o.rise;
      var gy = S.hy - S.scroll, sy = gy > y + 60 && gy < S.h + 60 ? gy - 6 : S.h + 10;
      shells.push({ K: K, R: (o.R || G.R()) * K.R * (o.size || 1), x: x, y: y, sx: o.sx == null ? x + (Math.random() - 0.5) * 70 : o.sx, sy: o.sy == null ? sy : o.sy, t0: NOW + (o.wait || 0), rise: rise, c1: lin(o.c), c2: lin(o.c2 || o.c), lc: even(lin(o.c)), front: !!o.front, hex: o.c, tag: o.tag, sz: o.size || 1, done: false, bang: false });
      if (shells.length > 34) shells.shift();
    };
    G.busy = function () { return shells.length; };
    G.clear = function () { shells.length = 0; };

    /* ───── 드론 글자 ───── */
    var tc = D.createElement('canvas'), tx = tc.getContext('2d', { willReadFrequently: true });
    function sample(lines, font, maxW, maxH, pitch) {      // 글자 → 점 자리(가운데 0,0)
      var w = 0, h = 0, gap = 0.16;
      lines.forEach(function (l) { tx.font = l.s + 'px ' + font; l.w = tx.measureText(l.t).width; w = Math.max(w, l.w); h += l.s * 0.78; }); h += lines.reduce(function (a, l, i) { return a + (i ? l.s * gap : 0); }, 0);
      var k = Math.min(maxW / w, maxH / h, 1.6), tw = Math.ceil(w * k) + 8, th = Math.ceil(h * k) + 12; tc.width = tw; tc.height = th;
      tx.clearRect(0, 0, tw, th); tx.fillStyle = '#fff'; tx.textAlign = 'center'; tx.textBaseline = 'alphabetic'; var y = 4;
      lines.forEach(function (l, i) { var s = l.s * k; if (i) y += s * gap; y += s * 0.78; tx.font = s + 'px ' + font; tx.fillText(l.t, tw / 2, y - s * 0.03); });
      var im = tx.getImageData(0, 0, tw, th).data, pts, p = pitch;
      for (var tryN = 0; tryN < 6; tryN++) {
        pts = []; var dy = p * 0.866, odd = 0;
        for (var yy = dy / 2; yy < th; yy += dy, odd ^= 1) for (var xx = (odd ? p : p / 2); xx < tw; xx += p) { var a = im[((yy | 0) * tw + (xx | 0)) * 4 + 3]; if (a > 120) pts.push(xx - tw / 2, yy - th / 2); }
        if (pts.length / 2 <= ND) break; p *= 1.09;
      }
      return { pts: pts, p: p, w: tw, h: th };
    }
    function droneNow() {                                  // 지금 각 드론이 있는 자리(목표를 바꿀 때 출발점이 된다)
      var m = (NOW - dr.t0) / dr.dur, o = new Float32Array(ND * 4);
      for (var i = 0; i < ND; i++) { var d = dr.rnd[i * 4] * 0.38, k = ease((m - d) / 0.62); for (var j = 0; j < 4; j++) o[i * 4 + j] = mix(dr.a0[i * 4 + j], dr.a1[i * 4 + j], k); }
      return o;
    }
    /* o = { lines:[{t,s}], c:[윗색,아랫색], x, y (문서 기준), w, h, pitch, from:'burst' } */
    G.form = function (o) {
      var g = sample(o.lines, o.font || '900 1px sans-serif', o.w, o.h, o.pitch || 4.6), n = g.pts.length / 2, cur = droneNow(), i, idx = [];
      for (i = 0; i < ND; i++) idx.push(i);
      if (o.from === 'burst') for (i = 0; i < ND; i++) { cur[i * 4] = (dr.rnd[i * 4 + 1] - 0.5) * 26; cur[i * 4 + 1] = (dr.rnd[i * 4 + 2] - 0.5) * 26; cur[i * 4 + 2] = 0; cur[i * 4 + 3] = 1; }
      // 왼쪽 드론은 왼쪽 자리로(조금 섞어서) — 무리가 물결처럼 옮겨 간다
      idx.sort(function (a, b) { return (cur[a * 4] + dr.rnd[a * 4 + 3] * 120) - (cur[b * 4] + dr.rnd[b * 4 + 3] * 120); });
      var ord = []; for (i = 0; i < n; i++) ord.push(i); ord.sort(function (a, b) { return g.pts[a * 2] - g.pts[b * 2] || g.pts[a * 2 + 1] - g.pts[b * 2 + 1]; });
      var a1 = new Float32Array(ND * 4);
      for (i = 0; i < ND; i++) {
        var id = idx[i], s = n ? Math.floor(i * n / ND) : 0, first = !n || i === 0 || Math.floor((i - 1) * n / ND) !== s, q = ord[s] || 0;
        a1[id * 4] = n ? g.pts[q * 2] : 0; a1[id * 4 + 1] = n ? g.pts[q * 2 + 1] : 0; a1[id * 4 + 2] = first ? 0 : 15; a1[id * 4 + 3] = !n ? 0 : first ? 1 : 0.42;   // 남는 드론은 15px 뒤에 붙어 글자에 두께를 준다
      }
      dr.a0 = cur; dr.a1 = a1; dr.n = n; dr.t0 = NOW; dr.dur = o.dur || 1.7; dr.sz = g.p * 0.9; dr.c0 = dr.c || [lin(o.c[0]), lin(o.c[1])]; dr.c = [lin(o.c[0]), lin(o.c[1])]; dr.org = [o.x, o.y]; dr.box = g.h; dr.on = true; dr.w = g.w;
      if (!gl.isContextLost()) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.a0); gl.bufferData(gl.ARRAY_BUFFER, dr.a0, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, buf.a1); gl.bufferData(gl.ARRAY_BUFFER, dr.a1, gl.DYNAMIC_DRAW); }
      return g;
    };
    G.formAt = function (x, y) { dr.org = [x, y]; };
    G.formOff = function () { dr.on = false; };

    /* ───── 도시 ─────
       list = [{ x, z, w, d, h(목표), c:'#색', k:세기 0~1, dens:불 켜진 창 비율, row }] (단위: 칸) */
    G.city = function (o) {
      var L = o.list, n = L.length, a = new Float32Array(n * 13), old = ct.data, same = ct.kind === o.kind && old && ct.n === n;
      var mk = same ? clamp((NOW - ct.t0) / 1.3, 0, 1) : 0; mk = 1 - Math.pow(1 - mk, 3);
      for (var i = 0; i < n; i++) {
        var b = L[i], c = lin(b.c), j = i * 13, h0 = same ? mix(old[j + 4], old[j + 5], mk) : 0;
        a.set([b.x, b.z || 0, b.w, b.d, h0, b.h, b.seed == null ? (i * 0.618) % 1 : b.seed, b.dens, c[0], c[1], c[2], b.k, b.row == null ? -1 : b.row], j);
      }
      ct.data = a; ct.n = n; ct.t0 = NOW; ct.kind = o.kind; ['dz', 'zf', 'camY', 'u', 'cell'].forEach(function (k) { if (o[k] != null) ct[k] = o[k]; });
      if (!same) { ct.grow = 1; ct.camX = o.camX || 0; } ct.camTo = o.camX || 0; ct.quay = lin(o.quay || '#ffb14a'); ct.sway = o.sway == null ? 1 : o.sway; ct.on = n > 0;
      if (!gl.isContextLost()) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.city); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); }
    };
    G.hot = function (i) { ct.hot = i; ct.hotAt = NOW; };
    G.focus = function (r, camX) { ct.rowTo = r; if (camX != null) ct.camTo = camX; };
    function cam() { var f = ct.u * ct.zf; return { f: f, x: ct.camX + (opt.still ? 0 : Math.sin(NOW * 0.23) * 0.85 * ct.sway), y: ct.camY, vy: S.hy - S.scroll - f * ct.camY / (ct.zf - 0.36) }; }   // 물가(앞줄 앞면)가 hy 에 오게
    G.project = function (x, row, h) {                     // 도시 안의 한 점 → 화면 자리(CSS 픽셀)
      var c = cam(), Z = ct.zf + (row - ct.row) * ct.dz - 0.36; return { x: S.w / 2 + (S.cx || 0) + c.f * (x - c.x) / Z, y: c.vy - c.f * (h - c.y) / Z };
    };
    G.state = function () { return { row: ct.row, rowTo: ct.rowTo }; };

    /* ───── 한 장 그리기 ───── */
    var lights = [], fr = 0;
    function full(prg, tgt) { gl.bindFramebuffer(gl.FRAMEBUFFER, tgt ? tgt.f : null); gl.viewport(0, 0, tgt ? tgt.w : S.fw, tgt ? tgt.h : S.fh); return use(prg); }
    function tex(u, unit, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); }
    function setLights(u, n) {
      var p = new Float32Array(n * 4), c = new Float32Array(n * 3);
      for (var i = 0; i < n && i < lights.length; i++) { var l = lights[i]; p.set([l.x, l.y, l.I, 1 / (l.r * l.r)], i * 4); c.set(l.c, i * 3); }
      gl.uniform4fv(u.uL, p); gl.uniform3fv(u.uLc, c);
    }
    function drawShell(s, t, w, h) {                       // 터진 뒤의 별들: 꼬리(띠) 한 번, 머리(점) 한 번
      var b = t - s.t0 - s.rise; if (b < 0) return; var K = s.K, u, n = Math.min(SHAPES[K.s], Math.round(K.n * (S.lite ? 0.62 : 1)));
      if (b < 0.4) { u = use('spot'); gl.bindVertexArray(vao.none); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uOrg, s.x, s.y); gl.uniform1f(u.uW, s.R * (0.24 + b * 0.8)); var q = Math.exp(-b * 13) * (s.front ? 0.5 : 1.05); gl.uniform3f(u.uC1, (s.lc[0] * 1.5 + 0.1) * q, (s.lc[1] * 1.5 + 0.09) * q, (s.lc[2] * 1.5 + 0.07) * q); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      for (var pass = 0; pass < 2; pass++) {
        u = use(pass ? 'head' : 'trail'); gl.bindVertexArray(vao[(pass ? 'h' : 't') + K.s]); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uOrg, s.x, s.y); gl.uniform1f(u.uT, b); gl.uniform1f(u.uR, s.R); gl.uniform1f(u.uK, K.k); gl.uniform1f(u.uG, K.g * (0.6 + s.R / 260)); gl.uniform1f(u.uLife, K.life); gl.uniform1f(u.uTrail, K.trail);
        gl.uniform1f(u.uW, K.w * (0.8 + s.R / 380)); gl.uniform1f(u.uTw, K.tw); gl.uniform1f(u.uIn, K.inn); gl.uniform1f(u.uAmp, K.amp); gl.uniform1f(u.uDpr, S.dpr); gl.uniform1f(u.uGl, K.gl); gl.uniform3fv(u.uC1, s.c1); gl.uniform3fv(u.uC2, s.c2);
        if (pass) gl.drawArrays(gl.POINTS, 0, n); else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, buf.qn, n);
      }
    }
    G.frame = function (t, dt) {
      if (gl.isContextLost() || !S.w) return; NOW = t; alloc(); fr = (fr + 1) % 997;
      var w = S.w, h = S.h, hy = S.hy - S.scroll, i, s, u;
      /* 1. 살아 있는 불꽃 정리 + 터지는 순간 알리기 */
      lights.length = 0;
      for (i = shells.length - 1; i >= 0; i--) {
        s = shells[i]; var a = t - s.t0 - s.rise;
        if (a >= 0 && !s.bang) { s.bang = true; if (G.onburst) try { G.onburst({ x: s.x, y: s.y, c: s.hex, R: s.R, sz: s.sz, tag: s.tag }); } catch (e) {} }
        if (a > s.K.life * 1.25) { shells.splice(i, 1); continue; }
        if (a >= 0) { var I = Math.exp(-a * 2.3) * Math.min(1.5, 0.55 + 0.6 * s.sz) * Math.min(1, a * 30 + 0.3); if (I > 0.01) lights.push({ x: s.x, y: s.y + 20 * a * a, I: I * (s.front ? 0.5 : 1), c: s.lc, r: s.R * 1.5 }); }
      }
      lights.sort(function (p, q) { return q.I - p.I; });
      /* 2. 하늘 */
      u = full('sky', fb.k); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(vao.none);
      tex(u.tN, 0, buf.noise); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uT, t); gl.uniform1f(u.uHy, hy); gl.uniform1f(u.uHz, S.hz); gl.uniform3fv(u.uHc, S.hc || (S.hc = lin('#ff7a2e'))); setLights(u, 6); gl.drawArrays(gl.TRIANGLES, 0, 3);
      /* 3. 장면: 별 → 불꽃 → 도시 → 드론 */
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb.s.f); gl.viewport(0, 0, S.fw, S.fh); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      u = use('stars'); gl.bindVertexArray(vao.rnd); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uT, t); gl.uniform1f(u.uDpr, S.dpr); gl.drawArrays(gl.POINTS, 0, w > 800 ? 230 : 110);
      for (i = 0; i < shells.length; i++) if (!shells[i].front) drawShell(shells[i], t, w, h);
      /* 도시 */
      ct.row += (ct.rowTo - ct.row) * (1 - Math.exp(-dt * 3.4)); ct.camX += ((ct.camTo || 0) - ct.camX) * (1 - Math.exp(-dt * 2.6));
      if (ct.on && hy > -20 && hy < h + 420) {
        var cm = cam(), X0 = -4, X1 = w + 4, yb = cm.vy + cm.f * cm.y / (ct.zf + 15);
        gl.disable(gl.BLEND); u = use('ground'); gl.bindVertexArray(vao.none); gl.uniform2f(u.uRes, w, h); gl.uniform4f(u.uBx, X0, yb, X1, hy + 1.5); gl.uniform3fv(u.uC1, ct.quay); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); u = use('city'); gl.bindVertexArray(vao.city); gl.uniform2f(u.uRes, w, h); gl.uniform4f(u.uCam, cm.x, cm.y, ct.zf, cm.f); gl.uniform2f(u.uScr, w / 2 + (S.cx || 0), cm.vy);
        var mk = clamp((t - ct.t0) / 1.3, 0, 1); gl.uniform1f(u.uMix, 1 - Math.pow(1 - mk, 3)); gl.uniform1f(u.uGrow, ct.grow); gl.uniform1f(u.uRow, ct.row); gl.uniform1f(u.uDz, ct.dz); gl.uniform1f(u.uT, t); gl.uniform1f(u.uCell, ct.cell); gl.uniform1i(u.uHot, ct.hot == null ? -1 : ct.hot); gl.uniform1f(u.uHotA, ct.hot == null ? 0 : Math.exp(-(t - ct.hotAt) * 1.6)); setLights(u, 4);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, ct.n); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
      }
      /* 올라가는 불꽃탄(도시 앞) */
      for (i = 0; i < shells.length; i++) {
        s = shells[i]; if (s.front) { drawShell(s, t, w, h); continue; } var e = t - s.t0; if (e < 0) continue;
        if (e < s.rise + 0.75 && s.rise > 0) {
          u = use('rise'); gl.bindVertexArray(vao.rnd); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uA, s.sx, s.sy); gl.uniform2f(u.uB, s.x, s.y); gl.uniform1f(u.uT, e / s.rise); gl.uniform1f(u.uDpr, S.dpr); gl.uniform1f(u.uAmp, e > s.rise ? Math.max(0, 1 - (e - s.rise) / 0.75) : 1); gl.uniform3fv(u.uC1, s.c1); gl.drawArrays(gl.POINTS, 0, 70);
        }
      }
      /* 드론: 먼저 뒤를 살짝 어둡게(글자가 불꽃에 묻히지 않게), 그 위에 빛 */
      if (dr.on) {
        var ox = dr.org[0], oy = dr.org[1] - S.scroll;
        if (oy > -200 && oy < h + 200) {
          u = use('drone'); gl.bindVertexArray(vao.drone); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uOrg, ox, oy); gl.uniform2f(u.uBox, 1, dr.box); gl.uniform1f(u.uT, t); gl.uniform1f(u.uPh, t); gl.uniform1f(u.uM, (t - dr.t0) / dr.dur); gl.uniform1f(u.uDpr, S.dpr); gl.uniform1f(u.uSz, dr.sz);
          gl.uniform1f(u.uRot, opt.still ? 0 : Math.sin(t * 0.42) * 0.3); gl.uniform1f(u.uFade, 1); gl.uniform1f(u.uCk, clamp((t - dr.t0) / dr.dur * 1.4 - 0.2, 0, 1)); gl.uniform3fv(u.uC1, dr.c0[0]); gl.uniform3fv(u.uC2, dr.c[0]); gl.uniform3fv(u.uC3, dr.c0[1]); gl.uniform3fv(u.uC4, dr.c[1]);
          gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.uniform1f(u.uHalo, 1); gl.drawArrays(gl.POINTS, 0, ND);
          gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(u.uHalo, 0); gl.drawArrays(gl.POINTS, 0, ND);
        }
      }
      /* 4. 빛 번짐 두 겹 */
      gl.disable(gl.BLEND); gl.bindVertexArray(vao.none);
      u = full('down', fb.a); tex(u.t0, 0, fb.s.t); gl.uniform2f(u.uPx, 1 / fb.s.w * S.dpr, 1 / fb.s.h * S.dpr); gl.drawArrays(gl.TRIANGLES, 0, 3);
      u = full('blur', fb.a2); tex(u.t0, 0, fb.a.t); gl.uniform2f(u.uPx, 1 / fb.a.w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      u = full('blur', fb.a); tex(u.t0, 0, fb.a2.t); gl.uniform2f(u.uPx, 0, 1 / fb.a.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      u = full('down', fb.b); tex(u.t0, 0, fb.a.t); gl.uniform2f(u.uPx, 1 / fb.a.w, 1 / fb.a.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (i = 0; i < 2; i++) {
        u = full('blur', fb.b2); tex(u.t0, 0, fb.b.t); gl.uniform2f(u.uPx, 1 / fb.b.w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        u = full('blur', fb.b); tex(u.t0, 0, fb.b2.t); gl.uniform2f(u.uPx, 0, 1 / fb.b.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      /* 5. 화면으로 */
      u = full('out', null); tex(u.tS, 0, fb.s.t); tex(u.tA, 1, fb.a.t); tex(u.tB, 2, fb.b.t); tex(u.tK, 3, fb.k.t); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uT, t); gl.uniform1f(u.uHy, hy); gl.uniform1f(u.uRb, S.rb - S.scroll); gl.uniform1f(u.uDim, S.dim); gl.uniform1f(u.uFr, fr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); G.lost = true; });
    cv.addEventListener('webglcontextrestored', function () { G.lost = false; fb = {}; prog = {}; vao = {}; buf = {}; try { init(); } catch (e) { G.lost = true; } });
    try { init(); } catch (e) { if (W.console) console.error(e); return null; }
    /* 이 기기에서 정말 그려지는지 미리 확인한다. 하나라도 안 되면 던지고, 부른 쪽이 글자 화면으로 바꾼다 */
    G.check = function () {
      Object.keys(prog).forEach(function (k) { if (!prog[k].u) ready(k); }); alloc();
      ['s', 'a', 'b', 'k'].forEach(function (k) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb[k].f); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('fb ' + k); });
    };
    G.hf = HF; G.gl = gl; G.S = S;
    return G;
  };
})();
