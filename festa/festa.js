/* festa.js — "페스타" 화면.
   원래 화면(../*.html)을 그대로 불러와(같은 주소의 iframe) 겉모습(page.css)을 입힌다. 계산·자료는 원래 화면의 것 그대로이고, 뼈대(길 찾기·시세 띠·장 시간)는 ../neon/ 과 같다.
   달라진 것은 겉과 연출: 별이 뜬 밤하늘에 오로라가 흐르고(WebGL), 불꽃놀이가 이 화면 종목의 오늘 등락을 따라 터진다
   (오르면 아래에서 쏘아 올려 터지고, 내리면 위에서 별똥별이 떨어진다 · 많이 움직인 날일수록 자주 · '신호 ON'이 켜진 화면은 금빛).
   한 발이 터질 때마다 그 빛이 화면 이름 줄·아래 탭의 가장자리와 큰 제목에 한 번 닿는다.
   그래프 위에는 아무 효과도 올리지 않는다(끝점의 깜빡이는 점·훑는 빛 없음). 맨 위 계기판 카드도 만들지 않는다. */
(function () {
  'use strict';
  var D = document, W = window, root = D.documentElement, body = D.body;
  var RM = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function $(s, el) { return (el || D).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || D).querySelectorAll(s)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lget(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* ───────── 0. 하늘: 오로라(WebGL, 낮은 해상도로 그려 늘린다) + 불꽃놀이(2D 캔버스) ───────── */
  var Sky = (function () {
    /* 오로라 — 빛의 띠 넷. 맨 위 띠는 보랏빛, 그 아래로 (이 화면의 색 · 오늘 등락 색 · 공포·탐욕 색) 띠가 흐르고 무지갯빛이 섞인다.
       위쪽이 밝고 아래로 갈수록 어두워져서, 글을 읽는 자리(화면 아래쪽)는 차분하다 */
    var VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    var FS = [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
      'uniform vec2 uR;uniform float uT;uniform vec3 uA;uniform vec3 uB;uniform vec3 uC;uniform float uK;',
      'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float vn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),u.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),u.x),u.y);}',
      'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.02+vec2(3.1,1.7);a*=.5;}return s;}',
      'vec3 rib(vec2 uv,float sd,vec3 col,float base,float amp,float sp,float tilt,float mixi){',
      '  float x=uv.x*2.2+sd;',
      '  float w=fbm(vec2(x*.75+uT*sp,sd*1.7+uT*sp*.6));',
      '  float yc=base+(w-.5)*amp+.05*sin(x*2.3+uT*sp*3.+sd)+.018*sin(x*8.7-uT*sp*5.+sd*3.)+(uv.x-.3)*tilt;',
      '  float d=uv.y-yc;',
      '  float edge=exp(-abs(d)*24.);',
      '  float veil=smoothstep(-.02,.025,d)*exp(-max(d,0.)*3.4);',
      '  float ray=vn(vec2(x*13.+uT*.3,sd*5.+uT*.07));ray=mix(.26,1.,ray*ray)*mix(.74,1.,vn(vec2(x*36.-uT*.21,sd*9.)));',
      '  float I=edge*.6+veil*ray*.95;',
      '  vec3 iri=.5+.5*cos(6.2831*(vec3(0.,.33,.67)+x*.3+uT*.018+sd*.21));',
      '  vec3 c=mix(col,iri,mixi+.3*clamp(d*2.2,0.,1.));',
      '  return c*I;',
      '}',
      'void main(){',
      '  vec2 uv=gl_FragCoord.xy/uR;float asp=uR.x/uR.y;uv.x*=min(asp,1.6);',
      '  vec3 col=vec3(0.);',
      '  col+=rib(uv,4.7,vec3(.72,.36,1.),.80,.26,.028,-.30,.42);',
      '  col+=rib(uv,1.3,uA,.60,.32,.035,.22,.36)*.85;',
      '  col+=rib(uv,8.9,uB,.42,.24,.022,.12,.30)*.55;',
      '  col+=rib(uv,13.1,uC,.22,.20,.026,-.16,.40)*.5;',
      '  col*=smoothstep(.02,.78,uv.y)*.92+.08;',
      '  col=1.-exp(-col*uK);',
      '  float a=max(col.r,max(col.g,col.b));',
      '  gl_FragColor=vec4(col,a);',
      '}'].join('\n');
    var AU = { ok: false, gl: null, cv: null, t0: Math.random() * 600, last: 0, col: [[0.64, 0.55, 1], [0.27, 0.91, 1], [1, 0.37, 0.72]], cur: null, k: 0.72 };
    function auInit(cv) {
      AU.cv = cv; var gl = null;
      try { gl = cv.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch (e) {}
      if (!gl) return false;
      function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
      var v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS); if (!v || !f) return false;
      var pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
      gl.useProgram(pr);
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      AU.u = { R: gl.getUniformLocation(pr, 'uR'), T: gl.getUniformLocation(pr, 'uT'), A: gl.getUniformLocation(pr, 'uA'), B: gl.getUniformLocation(pr, 'uB'), C: gl.getUniformLocation(pr, 'uC'), K: gl.getUniformLocation(pr, 'uK') };
      AU.gl = gl; AU.ok = true; AU.cur = AU.col.map(function (c) { return c.slice(); });
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); AU.ok = false; root.classList.add('no-gl'); }, false);
      return true;
    }
    function auSize() {
      var w = W.innerWidth, h = W.innerHeight, s = w > 900 ? 3.6 : 2.6, cw = Math.max(48, Math.round(w / s)), ch = Math.max(48, Math.round(h / s));
      if (AU.cv.width !== cw || AU.cv.height !== ch) { AU.cv.width = cw; AU.cv.height = ch; AU.gl.viewport(0, 0, cw, ch); }
    }
    function auDraw(now) {
      if (!AU.ok) return; auSize(); var gl = AU.gl, u = AU.u;
      for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) AU.cur[i][j] += (AU.col[i][j] - AU.cur[i][j]) * 0.06;     // 색은 천천히 넘어간다
      gl.uniform2f(u.R, AU.cv.width, AU.cv.height); gl.uniform1f(u.T, AU.t0 + now / 1000);
      gl.uniform3fv(u.A, AU.cur[0]); gl.uniform3fv(u.B, AU.cur[1]); gl.uniform3fv(u.C, AU.cur[2]); gl.uniform1f(u.K, AU.k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /* 불꽃놀이 */
    var FX = { cv: null, c: null, st: null, stw: 0, w: 0, h: 0, dpr: 1, u: 1, P: [], R: [], F: [], dust: [], spr: {}, star: {}, dir: 0, mag: 0.4, gold: false, next: 0, q: 1, on: true, slow: 0, n: 0, raf: 0, last: 0, sc: 0, avoid: null, heard: null };
    var WHITE = [255, 255, 255], GOLD = [255, 209, 102], GOLD2 = [255, 170, 60], SILVER = [226, 236, 255];
    var PAL = {
      up: [[43, 245, 160], [255, 214, 110], [69, 232, 255], [181, 255, 107]],
      dn: [[255, 77, 115], [255, 95, 183], [255, 146, 72], [255, 190, 120]],
      any: [[255, 95, 183], [255, 209, 102], [69, 232, 255], [164, 139, 255], [157, 255, 138], [255, 146, 72]],
      gold: [[255, 209, 102], [255, 236, 170], [255, 170, 60], [255, 255, 255]]
    };
    try { var mem = navigator.deviceMemory; if (mem && mem <= 3) FX.q = 0.7; } catch (e) {}   // 메모리가 적은 기기: 처음부터 불꽃 알갱이를 줄인다(그 밖에는 실제로 느릴 때만 줄인다)
    function glow(rgb) {                                   // 둥근 빛 번짐
      var k = rgb.join(','); if (FX.spr[k]) return FX.spr[k];
      var c = D.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.14, 'rgba(' + k + ',.95)'); gr.addColorStop(0.42, 'rgba(' + k + ',.26)'); gr.addColorStop(1, 'rgba(' + k + ',0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (FX.spr[k] = c);
    }
    function soft(rgb) {                                   // 가운데가 하얗지 않은 부드러운 섬광
      var k = 's' + rgb.join(','); if (FX.spr[k]) return FX.spr[k];
      var c = D.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(' + rgb.join(',') + ',.6)'); gr.addColorStop(0.5, 'rgba(' + rgb.join(',') + ',.2)'); gr.addColorStop(1, 'rgba(' + rgb.join(',') + ',0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (FX.spr[k] = c);
    }
    function glint(rgb) {                                  // 네 갈래 반짝임(✦)
      var k = rgb.join(','); if (FX.star[k]) return FX.star[k];
      var c = D.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d');
      g.translate(32, 32);
      for (var i = 0; i < 2; i++) {
        var gr = g.createRadialGradient(0, 0, 0, 0, 0, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(' + k + ',.9)'); gr.addColorStop(1, 'rgba(' + k + ',0)');
        g.save(); g.rotate(i * Math.PI / 2); g.scale(1, 0.09); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 32, 0, 6.2832); g.fill(); g.restore();
      }
      var gc = g.createRadialGradient(0, 0, 0, 0, 0, 9); gc.addColorStop(0, 'rgba(255,255,255,1)'); gc.addColorStop(1, 'rgba(' + k + ',0)'); g.fillStyle = gc; g.beginPath(); g.arc(0, 0, 9, 0, 6.2832); g.fill();
      return (FX.star[k] = c);
    }
    function pick(a) { return a[(Math.random() * a.length) | 0]; }
    function palette() { return FX.gold ? PAL.gold : FX.dir > 0 ? PAL.up : FX.dir < 0 ? PAL.dn : PAL.any; }

    /* 한 겹의 별들: 공 모양(앞에서 본 모습) 또는 고리 모양으로 퍼진다 */
    function layer(x, y, o) {
      var u = FX.u, n = Math.max(6, Math.round(o.n)), i, th, uu, s, dx, dy, sp, ta = rnd(0, 3.14), sq = rnd(0.3, 0.6);
      for (i = 0; i < n; i++) {
        th = Math.random() * 6.2832;
        if (o.ring) { th = (i + rnd(-0.2, 0.2)) / n * 6.2832; var ex = Math.cos(th), ey = Math.sin(th) * sq; dx = ex * Math.cos(ta) - ey * Math.sin(ta); dy = ex * Math.sin(ta) + ey * Math.cos(ta); }
        else if (o.even) { th = (i + rnd(-0.25, 0.25)) / n * 6.2832; dx = Math.cos(th); dy = Math.sin(th); }                // 야자수: 고르게 벌어지는 굵은 줄기
        else { uu = Math.random() * 2 - 1; s = Math.sqrt(1 - uu * uu); dx = s * Math.cos(th); dy = s * Math.sin(th); }
        sp = o.S * (o.ring ? rnd(0.985, 1.015) : rnd(0.94, 1.06));
        FX.P.push({ t: 0, x: x, y: y, vx: dx * sp + (o.vx || 0), vy: dy * sp + (o.vy || 0), life: 0, max: rnd(1.35, 1.95) * (o.life || 1), r: 2.1 * Math.sqrt(u) * (o.r || 1), c: o.c, c2: o.c2 || null,
          drag: o.drag || 0.958, g: (o.g || 58) * u, tl: o.tl || 0.12, tw: o.tw == null ? Math.random() < 0.6 : o.tw, sh: o.sh == null ? 0.09 : o.sh, x4: o.x4 || 0, st: o.st || 0, ck: o.ck || 0, ph: Math.random() });
      }
    }
    /* 불꽃 한 발이 터진다. 모양: 모란·국화·이중·색바꿈·고리(토성)·버들·야자수·갈래꽃·반짝이·탁탁이. z = 크기 */
    var KINDS = ['peony', 'peony', 'chrys', 'double', 'shift', 'ring', 'willow', 'palm', 'cross', 'strobe', 'crackle'];
    function burst(x, y, o) {
      o = o || {}; var u = FX.u, kind = o.kind || pick(KINDS), pal = o.pal || palette(), z = o.z || 1, i;
      var cA = o.col || pick(pal), cB = pick(pal); for (i = 0; i < 4 && cB === cA; i++) cB = pick(pal);
      var S = (o.speed || rnd(285, 345)) * u * z, q = FX.q * Math.pow(u, 0.5) * (z > 1.1 ? 1.15 : z < 0.9 ? 0.72 : 1) * (o.nk || 1), warm = FX.dir < 0 && !FX.gold ? cA : GOLD, b = { vx: o.vx, vy: o.vy };
      function L(p) { p.vx = b.vx; p.vy = b.vy; if (o.life) p.life = (p.life || 1) * o.life; layer(x, y, p); }
      if (kind === 'ring') { L({ n: 46 * q, S: S, c: cA, ring: 1, tw: false, sh: 0.05 }); L({ n: 34 * q, S: S * 0.42, c: cB }); }
      else if (kind === 'double') { L({ n: 76 * q, S: S, c: cA }); L({ n: 34 * q, S: S * 0.5, c: cB }); }
      else if (kind === 'shift') L({ n: 86 * q, S: S, c: cA, c2: cB });
      else if (kind === 'chrys') L({ n: 100 * q, S: S, c: cA, tl: 0.22, sh: 0.15, life: 1.12 });
      else if (kind === 'willow') L({ n: 80 * q, S: S * 0.72, c: warm, drag: 0.972, g: 110, tl: 0.24, sh: 0.22, life: 1.5, r: 0.72 });
      else if (kind === 'palm') { L({ n: 15, S: S * 0.96, c: warm, even: 1, drag: 0.968, g: 128, tl: 0.26, sh: 0.55, life: 1.35, r: 1.55, tw: false }); L({ n: 18 * q, S: S * 0.3, c: SILVER, life: 0.6 }); }
      else if (kind === 'cross') L({ n: 30 * q, S: S * 1.02, c: cA, x4: 1, life: 0.95, tw: false, sh: 0.06, tl: 0.16, r: 1.15 });
      else if (kind === 'strobe') { L({ n: 70 * q, S: S * 1.12, c: SILVER, st: 1, drag: 0.94, g: 16, life: 1.6, tw: false, sh: 0 }); L({ n: 18 * q, S: S * 0.5, c: cA, life: 0.7 }); }
      else if (kind === 'crackle') L({ n: 78 * q, S: S, c: cA, ck: 1 });
      else L({ n: 86 * q, S: S, c: cA });
      FX.F.push({ x: x, y: y, life: 0, max: 0.4, r: S * 0.62, c: cA });                              // 터지는 순간의 섬광
      if (FX.heard && !o.quiet) { try { FX.heard(x, y, kind === 'willow' || kind === 'palm' ? warm : kind === 'strobe' ? SILVER : cA, z); } catch (e) {} }
    }
    function inAvoid(x, y) { var a = FX.avoid; return !!a && x > a.x0 - 44 && x < a.x1 + 44 && y > a.y0 - 44 && y < a.y1 + 70; }   // 제목 글자 바로 뒤는 피한다
    function launch(o) {
      o = o || {}; var w = FX.w, h = FX.h, u = FX.u, z = o.z || (Math.random() < 0.16 ? 1.28 : Math.random() < 0.3 ? 0.74 : 1);
      if (!w) return;
      var any = !!o.any || (!FX.gold && Math.random() < 0.2);   // 다섯 발에 한 발쯤은 오늘 등락 색이 아닌 무지개 색(방향은 그대로: 오르면 쏘아 올리고, 내리면 떨어진다)
      if (FX.dir < 0 && o.x == null) {                      // 내린 날: 위에서 별똥별이 비스듬히 떨어져 흩어진다
        var ang, sp = rnd(430, 560) * u, x0, ty, kk = 0;
        do { ang = rnd(1.92, 2.2); x0 = rnd(0.3, 1.25) * w; ty = rnd(0.16, 0.4) * h; } while (inAvoid(x0 + Math.cos(ang) / Math.sin(ang) * (ty + 20), ty) && ++kk < 6);
        FX.R.push({ m: 1, x: x0, y: -20, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ty: ty, c: pick(any ? PAL.any : palette()), age: 0, z: z });
      } else {                                              // 오른 날(또는 등락을 모를 때, 손으로 쏠 때): 아래에서 쏘아 올려 위에서 터진다
        var x = o.x, ty2 = o.y, k = 0;
        if (x == null) do { x = rnd(0.1, 0.9) * w; ty2 = rnd(0.09, 0.34) * h; } while (inAvoid(x, ty2) && ++k < 6);
        if (ty2 == null) ty2 = rnd(0.09, 0.3) * h;
        var y0 = h + 12, T = o.y != null ? clamp((y0 - ty2) / (900 * u), 0.35, 0.9) : rnd(0.85, 1.15), a = 2 * (y0 - ty2) / (T * T);
        FX.R.push({ m: 0, x: x, y: y0, vx: o.y != null ? 0 : rnd(-26, 26) * u, vy: -a * T, a: a, T: T, age: 0, c: pick(any ? PAL.any : palette()), kind: o.kind, pal: any ? PAL.any : null, z: z });
      }
    }
    function volley(n, o) { if (RM || !FX.on || D.hidden) return; n = n || 1; for (var i = 0; i < n; i++) (function (i) { setTimeout(function () { launch(o); kick(); }, i * rnd(140, 280)); })(i); }
    /* 축포: 작은 것부터 차례로 올라가고 마지막에 큰 국화 한 발 */
    function finale(n) {
      if (RM || !FX.on || D.hidden) return; n = n || 5; var w = FX.w || W.innerWidth;
      for (var i = 0; i < n; i++) (function (i) {
        var last = i === n - 1;
        setTimeout(function () {
          if (FX.dir < 0) launch({ z: last ? 1.28 : 0.9 });
          else launch({ x: w * (0.14 + 0.72 * ((0.31 + i * 0.618) % 1)), z: last ? 1.3 : i % 2 ? 0.76 : 1, kind: last ? 'chrys' : null });
          kick();
        }, i * 210 + (last ? 240 : 0));
      })(i);
    }

    /* 별밭: 폭이 바뀔 때 한 번만 그린다(늘 같은 별자리). 높이는 넉넉히 잡아 두어서 주소창이 접히고 펴져도 별이 늘어나거나 튀지 않는다 */
    function stars(w, h) {
      var cv = FX.st; if (!cv || !cv.getContext || FX.stw === w) return; FX.stw = w;
      var H = Math.round(clamp(Math.max(h * 1.2, (W.screen && W.screen.height) || 0), 640, 1500)), d = Math.min(2, W.devicePixelRatio || 1), c = cv.getContext('2d'), seed = 20261227;
      function r() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
      cv.width = Math.round(w * d); cv.height = Math.round(H * d); cv.style.height = H + 'px'; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, H);
      var ax = 0.02 * w, ay = 0.5 * H, bx = 0.98 * w, by = 0.05 * H, i, k, x, y, g;                 // 은하수가 지나는 비스듬한 길
      for (i = 0; i < 5; i++) {                             // 은하수의 옅은 빛
        k = (i + 0.5) / 5; x = ax + (bx - ax) * k; y = ay + (by - ay) * k; var rr = (0.2 + 0.1 * r()) * Math.max(w, 420);
        g = c.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, 'rgba(168,150,255,.085)'); g.addColorStop(0.5, 'rgba(120,150,255,.04)'); g.addColorStop(1, 'rgba(120,150,255,0)');
        c.fillStyle = g; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
      var n = Math.round(clamp(w * H / 2500, 110, 640)), TINT = ['236,240,255', '236,240,255', '236,240,255', '255,238,206', '236,214,255', '190,226,255'];
      for (i = 0; i < n; i++) {
        if (r() < 0.4) { k = r(); var off = (r() + r() + r() - 1.5) * 0.11 * H; x = ax + (bx - ax) * k + off * 0.45; y = ay + (by - ay) * k + off; }   // 은하수 둘레에 더 촘촘히
        else { x = r() * w; y = Math.pow(r(), 1.35) * H; }                                              // 위쪽 하늘일수록 별이 많다
        var big = r(), rad = 0.4 + Math.pow(big, 5) * 1.05, al = (0.3 + 0.66 * r()) * (1 - 0.5 * clamp(y / H, 0, 1)), tint = TINT[(r() * TINT.length) | 0];
        if (x < -2 || x > w + 2 || y < -2 || y > H + 2) continue;
        if (big > 0.93) { g = c.createRadialGradient(x, y, 0, x, y, rad * 3.6); g.addColorStop(0, 'rgba(' + tint + ',' + (al * 0.34).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + tint + ',0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, rad * 3.6, 0, 6.2832); c.fill(); al = Math.min(1, al * 1.3); }
        c.fillStyle = 'rgba(' + tint + ',' + al.toFixed(3) + ')'; c.beginPath(); c.arc(x, y, rad, 0, 6.2832); c.fill();
      }
    }
    function size() {
      var w = W.innerWidth, h = W.innerHeight, dpr = Math.min(w > 900 ? 1.25 : 1.5, W.devicePixelRatio || 1);
      stars(w, h);
      if (FX.w !== w || FX.h !== h || FX.dpr !== dpr) {
        var neww = FX.w !== w; FX.w = w; FX.h = h; FX.dpr = dpr; FX.cv.width = Math.round(w * dpr); FX.cv.height = Math.round(h * dpr); FX.u = clamp(Math.min(w, h * 0.75) / 390, 0.8, 1.9);
        if (neww || !FX.dust.length) {                    // 떠다니는 반짝임은 폭이 바뀔 때만 새로 뿌린다(주소창이 접히고 펴질 때 튀지 않게)
          var want = Math.round(clamp(w * h / 15000, 18, 64)); FX.dust.length = 0;
          for (var i = 0; i < want; i++) FX.dust.push({ x: Math.random() * w, y: Math.random() * h, r: rnd(3, 9) * Math.sqrt(FX.u), a: rnd(0.25, 0.95), ph: Math.random() * 6.28, sp: rnd(0.5, 1.6), v: rnd(3, 11), c: pick(PAL.any), big: Math.random() < 0.3 });
        }
      }
    }
    function frame(now) {
      FX.raf = 0; if (D.hidden) return; FX.raf = requestAnimationFrame(frame);
      var el = now - FX.last, busy = now - FX.sc < 170;     // 손가락으로 화면을 미는 동안에는 하늘을 뜸하게 그려서 스크롤이 먼저 부드럽게
      if (el < (busy ? 45 : 23)) return;                    // 평소 초당 40장쯤, 스크롤 중에는 20장쯤
      var dt = Math.min(0.05, el / 1000); FX.last = now;
      if (!busy) { FX.slow = FX.slow * 0.94 + (el > 55 ? 1 : 0) * 0.06; if (FX.slow > 0.7 && FX.q > 0.6 && ++FX.n > 90) FX.q = 0.55; }   // 느린 기기: 불꽃 수를 줄이고 오로라를 덜 자주 그린다
      if (AU.ok && !busy && now - AU.last > (FX.q < 0.6 ? 100 : 45)) { AU.last = now; auDraw(now); }
      size(); var c = FX.c, w = FX.w, h = FX.h, i, p, k, j;
      c.setTransform(FX.dpr, 0, 0, FX.dpr, 0, 0); c.clearRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';

      /* 떠다니는 반짝임 */
      var drift = FX.dir < 0 ? 1 : -1;
      for (i = 0; i < FX.dust.length; i++) {
        p = FX.dust[i]; p.ph += dt * p.sp; p.y += p.v * dt * drift; if (p.y < -12) p.y = h + 12; else if (p.y > h + 12) p.y = -12;
        k = 0.5 + 0.5 * Math.sin(p.ph); k = k * k; c.globalAlpha = p.a * k;
        var rr = p.r * (0.6 + 0.6 * k) * (p.big ? 2.2 : 1); c.drawImage(p.big ? glint(p.c) : glow(p.c), p.x - rr, p.y - rr, rr * 2, rr * 2);
      }

      /* 다음 발사: 많이 움직인 날일수록 자주. 아래로 내려 읽는 중에는 뜸하게 */
      if (FX.on) {
        if (!FX.next) FX.next = now + 1400;
        if (now >= FX.next) {
          var gap = (5200 - (5200 - 1500) * clamp(FX.mag / 4, 0, 1)) * rnd(0.6, 1.4) * (W.scrollY > 520 ? 1.9 : 1) / (FX.q < 0.6 ? 0.6 : 1);
          FX.next = now + gap; var nn = FX.mag > 2.5 ? 2 : 1; if (Math.random() < 0.25) nn++; for (i = 0; i < nn; i++) launch();
        }
      }
      /* 올라가는 불꽃 · 떨어지는 별똥별 */
      for (i = FX.R.length - 1; i >= 0; i--) {
        var r = FX.R[i]; r.age += dt;
        if (r.m) {
          r.x += r.vx * dt; r.y += r.vy * dt;
          var L = 96 * FX.u * r.z, hv = Math.sqrt(r.vx * r.vx + r.vy * r.vy), nx = r.vx / hv, ny = r.vy / hv, g = c.createLinearGradient(r.x, r.y, r.x - nx * L, r.y - ny * L);
          g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.25, 'rgba(' + r.c.join(',') + ',.7)'); g.addColorStop(1, 'rgba(' + r.c.join(',') + ',0)');
          c.globalAlpha = 1; c.strokeStyle = g; c.lineWidth = 2.4 * Math.sqrt(FX.u) * r.z; c.beginPath(); c.moveTo(r.x, r.y); c.lineTo(r.x - nx * L, r.y - ny * L); c.stroke();
          c.drawImage(glow(r.c), r.x - 13, r.y - 13, 26, 26);
          if (Math.random() < 0.6) FX.P.push({ t: 1, x: r.x, y: r.y, vx: -r.vx * 0.08 + rnd(-22, 22), vy: -r.vy * 0.08 + rnd(-22, 22), life: 0, max: rnd(0.3, 0.6), r: 1.1, c: r.c, drag: 0.94, g: 40 });
          if (r.y >= r.ty || r.x < -60) { if (r.x > -40) burst(r.x, r.y, { speed: 160, kind: r.z > 1.1 ? 'willow' : 'peony', nk: 0.42, col: r.c, life: 0.85, vx: r.vx * 0.2, vy: r.vy * 0.2, z: r.z }); FX.R.splice(i, 1); }
        } else {
          r.vy += r.a * dt; r.x += (r.vx + Math.sin(r.age * 17) * 14) * dt; r.y += r.vy * dt;
          c.globalAlpha = 1; c.drawImage(glow(GOLD), r.x - 9, r.y - 9, 18, 18);
          for (k = 0; k < 2; k++) FX.P.push({ t: 1, x: r.x + rnd(-1.5, 1.5), y: r.y + rnd(0, 6), vx: rnd(-16, 16), vy: rnd(30, 95), life: 0, max: rnd(0.25, 0.55), r: 1, c: Math.random() < 0.5 ? GOLD : GOLD2, drag: 0.95, g: 60 });
          if (r.age >= r.T || r.vy >= -18) { burst(r.x, r.y, { col: r.c, kind: r.kind, pal: r.pal, z: r.z }); FX.R.splice(i, 1); }
        }
      }
      /* 섬광 */
      for (i = FX.F.length - 1; i >= 0; i--) {
        var f = FX.F[i]; f.life += dt; k = f.life / f.max; if (k >= 1) { FX.F.splice(i, 1); continue; }
        c.globalAlpha = (1 - k) * (1 - k) * 0.85; var fr = f.r * (0.5 + 0.7 * k); c.drawImage(soft(f.c), f.x - fr, f.y - fr, fr * 2, fr * 2);
      }
      /* 별(불꽃 알갱이) */
      if (FX.P.length > 900) FX.P.splice(0, FX.P.length - 900);
      var np = FX.P.length;
      for (i = np - 1; i >= 0; i--) {
        p = FX.P[i]; p.life += dt; k = p.life / p.max;
        if (k >= 1) {
          if (p.ck && FX.P.length < 840) { for (j = 0; j < 5; j++) FX.P.push({ t: 2, x: p.x, y: p.y, vx: rnd(-170, 170), vy: rnd(-170, 170), life: 0, max: rnd(0.16, 0.36), r: 1, c: j % 2 ? GOLD : WHITE, drag: 0.88, g: 30 }); }   // 탁탁이: 꺼지면서 금빛 잔불이 튄다
          FX.P.splice(i, 1); continue;
        }
        var dg = Math.pow(p.drag, dt * 60); p.vx *= dg; p.vy = p.vy * dg + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.t === 1) { c.globalAlpha = (1 - k) * 0.9; c.drawImage(glow(p.c), p.x - 3.4, p.y - 3.4, 6.8, 6.8); continue; }
        if (p.t === 2) { c.globalAlpha = (1 - k) * (Math.random() < 0.7 ? 1 : 0.3); c.drawImage(glint(p.c), p.x - 6.5, p.y - 6.5, 13, 13); continue; }
        if (p.x4 && k > 0.44) {                               // 갈래꽃: 날아가다 네 갈래로 갈라진다
          var ba = Math.atan2(p.vy, p.vx) + 0.785, sv = rnd(105, 150) * FX.u;
          for (j = 0; j < 4; j++) FX.P.push({ t: 0, x: p.x, y: p.y, vx: p.vx * 0.3 + Math.cos(ba + j * 1.5708) * sv, vy: p.vy * 0.3 + Math.sin(ba + j * 1.5708) * sv, life: 0, max: rnd(0.5, 0.75), r: p.r * 0.85, c: p.c, c2: null, drag: 0.95, g: 55 * FX.u, tl: 0.09, tw: true, sh: 0.04, x4: 0, st: 0, ck: 0, ph: 0 });
          FX.F.push({ x: p.x, y: p.y, life: 0, max: 0.2, r: 26 * FX.u, c: p.c }); FX.P.splice(i, 1); continue;
        }
        var al = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45; al = al * al * (3 - 2 * al);
        if (p.st) {                                           // 반짝이: 제자리에 떠서 켜졌다 꺼졌다
          al *= ((p.life * 7.5 + p.ph) % 1) < 0.5 ? 1 : 0.05; var sr = p.r * 6.2; c.globalAlpha = al; c.drawImage(glint(p.c), p.x - sr, p.y - sr, sr * 2, sr * 2); continue;
        }
        if (p.tw && k > 0.6) al *= Math.random() < 0.55 ? 1 : 0.15;                                    // 끝에서 탁탁 튀며 반짝
        var col = k < 0.08 ? WHITE : p.c2 && k > 0.42 ? p.c2 : p.c, tl = p.life < p.tl ? p.life : p.tl, tx = p.x - p.vx * tl, ty3 = p.y - p.vy * tl, mx = (p.x + tx) / 2, my = (p.y + ty3) / 2;   // 꼬리는 지나온 길보다 길 수 없다
        c.strokeStyle = 'rgb(' + col[0] + ',' + col[1] + ',' + col[2] + ')'; c.lineWidth = p.r * (1.1 - 0.35 * k);
        c.globalAlpha = al * 0.32; c.beginPath(); c.moveTo(tx, ty3); c.lineTo(mx, my); c.stroke();        // 꼬리(흐리게)
        c.globalAlpha = al * 0.9; c.beginPath(); c.moveTo(mx, my); c.lineTo(p.x, p.y); c.stroke();        // 머리 쪽(또렷하게)
        var spark = p.tw && k > 0.6, gr2 = p.r * (spark ? 5.5 : 4.2); c.globalAlpha = al; c.drawImage(spark ? glint(col) : glow(col), p.x - gr2, p.y - gr2, gr2 * 2, gr2 * 2);
        if (k < 0.7 && Math.random() < p.sh && np < 820) FX.P.push({ t: 1, x: p.x, y: p.y, vx: p.vx * 0.25 + rnd(-14, 14), vy: p.vy * 0.25 + rnd(-14, 14), life: 0, max: rnd(0.25, 0.5), r: 1, c: col, drag: 0.93, g: 50 });
      }
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }
    function kick() { if (RM || FX.raf || D.hidden || !FX.c) return; FX.last = performance.now() - 30; FX.raf = requestAnimationFrame(frame); }
    function still() {                                      // 움직임을 줄인 기기: 오로라 한 장면 + 멈춰 있는 반짝임
      if (AU.ok) { AU.cur = AU.col.map(function (c) { return c.slice(); }); auDraw(0); }
      if (!FX.c) return; size(); var c = FX.c; c.setTransform(FX.dpr, 0, 0, FX.dpr, 0, 0); c.clearRect(0, 0, FX.w, FX.h); c.globalCompositeOperation = 'lighter';
      FX.dust.forEach(function (p) { c.globalAlpha = p.a * 0.6; var rr = p.r * (p.big ? 2 : 1); c.drawImage(p.big ? glint(p.c) : glow(p.c), p.x - rr, p.y - rr, rr * 2, rr * 2); });
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }
    D.addEventListener('visibilitychange', function () { if (!D.hidden) { FX.next = 0; kick(); } });
    W.addEventListener('resize', function () { if (RM) still(); });

    return {
      init: function (au, fx, st) {
        FX.cv = fx; FX.c = fx && fx.getContext ? fx.getContext('2d') : null; FX.st = st || null;
        var ok = au ? auInit(au) : false; root.classList.toggle('no-gl', !ok);
        if (RM) still(); else kick();
        return ok;
      },
      colors: function (a, b, m) { AU.col = [a, b, m].map(function (c) { return [c[0] / 255, c[1] / 255, c[2] / 255]; }); if (RM) still(); },
      market: function (c, gold) { FX.dir = c == null ? 0 : c >= 0 ? 1 : -1; FX.mag = c == null ? 0.4 : Math.min(4, Math.abs(c)); FX.gold = !!gold; },
      volley: volley, finale: finale,
      shoot: function (x, y) { if (RM || !FX.on) return; launch({ x: x, y: y, any: true }); kick(); },     // 하늘을 누른 자리로 한 발
      avoid: function (r) { FX.avoid = r; },                 // 제목 글자가 있는 자리(화면 좌표). 그 바로 뒤로는 쏘지 않는다
      scrolled: function () { FX.sc = performance.now(); },
      hear: function (fn) { FX.heard = fn; },               // 한 발이 터질 때마다 (x, y, 색, 크기)를 알려 준다
      enable: function (on) { FX.on = !!on; if (!on) { FX.P.length = 0; FX.R.length = 0; FX.F.length = 0; } FX.next = 0; kick(); },
      isOn: function () { return FX.on; },
      _fx: FX, _au: AU, _burst: burst, _launch: launch
    };
  })();
  var FXKEY = 'fe-fx-v1';
  if (lget(FXKEY) === 'off') Sky.enable(false);
  Sky.init($('#au'), $('#fx'), $('#st'));

  /* ───────── 1. 화면 목록과 묶음 ───────── */
  var GROUPS = [{ id: 'stk', t: '종목' }, { id: 'sig', t: '신호' }, { id: 'mood', t: '심리' }, { id: 'more', t: '더보기' }];
  // [주소, 이름, 묶음, 색상(도)] — 이름·순서는 원래 화면의 메뉴를 읽어 그때그때 맞춘다. 색상은 오름(초록)·내림(빨강)과 헷갈리지 않는 범위에서 고름
  var DEF = [['vol', '변동성형', 'sig', 46], ['soxl', 'SOXL', 'stk', 205], ['analysis', 'TQQQ', 'stk', 292], ['ndx', 'NDX', 'stk', 240], ['mstr', 'MSTR', 'stk', 52],
    ['disp', '이격도', 'stk', 328], ['btc', 'BTC', 'stk', 84], ['fg', '공탐', 'mood', 350], ['cfg', '가상자산 공탐', 'more', 62], ['fedwatch', 'FedWatch', 'mood', 212], ['news', '뉴스', 'mood', 180],
    ['banban', '반반형', 'more', 98], ['simple', '간단지표', 'more', 72], ['board', 'TQQQ 신호판', 'more', 305], ['limits', '매매법 한계', 'more', 340], ['quotes', '명언', 'more', 275], ['tax', '절세', 'stk', 195], ['realty', '부동산', 'stk', 28]];
  var META = {}; DEF.forEach(function (p) { META[p[0]] = { g: p[2], h: p[3] }; });
  var GONE = { qqq: 'ndx' };                           // 없앤 화면 → 옛 주소나 시세 칸으로 들어오면 대신 여는 화면 (QQQ 화면은 없앴다 — 같은 지수를 다루는 NDX 로)
  function alias(s) { return Object.prototype.hasOwnProperty.call(GONE, s) ? GONE[s] : s; }
  var HOME = 'analysis', PAGES = [];
  function setPages(list) {                            // list = [[주소, 이름], …]
    PAGES = list.filter(function (p) { return alias(p[0]) === p[0]; }).map(function (p) { var m = META[p[0]] || { g: 'more', h: 240 }; return { s: p[0], t: p[1], g: m.g, h: m.h }; });
  }
  function page(s) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].s === s) return PAGES[i]; return null; }
  function idx(s) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].s === s) return i; return -1; }
  var savedNav = lget('fe-nav-v1');
  savedNav = savedNav && savedNav.filter(function (p) { return p[0] !== 'spband'; });   // 없앤 화면
  setPages(savedNav && savedNav.length ? savedNav : DEF.map(function (p) { return [p[0], p[1]]; }));
  var lastOf = lget('fe-last-v1') || {};

  /* ───────── 2. 색: 화면마다 색상만 다르고 밝기·선명도는 같다 ───────── */
  function oklch(L, C, H) {
    var h = H * Math.PI / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    var l = L + 0.3963377774 * a + 0.2158037573 * b, m = L - 0.1055613458 * a - 0.0638541728 * b, s = L - 0.0894841775 * a - 1.2914855480 * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    function g(x) { x = clamp(x, 0, 1); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); }
    return [g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), g(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
  }
  function hex(c) { return '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function unhex(s) { var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(s || ''); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null; }
  function accOf(s) { var p = page(alias(s)); return oklch(0.84, 0.19, p ? p.h : 240); }
  var ACC = { rgb: [164, 139, 255], hex: '#a48bff' }, MOOD = [255, 95, 183];
  function setAccent(s) { ACC.rgb = accOf(s); ACC.hex = hex(ACC.rgb); root.style.setProperty('--acc', ACC.hex); }
  /* 이 화면 종목의 오늘 등락 → 화면의 '열기' 색과 불꽃놀이의 방향·세기. 종목이 없는 화면은 S&P500 을 따른다 */
  var UPC = [43, 245, 160], DNC = [255, 77, 115], HOT = { rgb: [69, 232, 255], hex: '#45e8ff', c: null };
  function dayChg(s) {
    if (!T || !T.items) return null; var hit = null, spx = null;
    T.items.forEach(function (i) { if (i.c == null) return; if (i.slug === s || (s === 'board' && i.slug === 'analysis')) hit = i.c; if (i.slug === 'vol') spx = i.c; });
    return hit != null ? hit : spx;
  }
  function applyDir() {
    var c = CUR ? dayChg(CUR.slug) : null; HOT.c = c;
    HOT.rgb = c == null ? [69, 232, 255] : c >= 0 ? UPC : DNC; HOT.hex = hex(HOT.rgb);
    root.style.setProperty('--hot', HOT.hex); root.dataset.dir = c == null ? '' : c >= 0 ? 'up' : 'dn';
    if (CUR && CUR.doc) { var r = CUR.doc.documentElement; r.style.setProperty('--hot', HOT.hex); r.dataset.dir = root.dataset.dir; }
    Sky.colors(ACC.rgb, HOT.rgb, MOOD); Sky.market(c, !!(CUR && CUR.gold));
  }

  /* ───────── 3. 본문에 입힐 겉모습(page.css)을 미리 받아 둔다 ───────── */
  var CSS = '';
  var cssP = fetch('page.css?v=4').then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; })
    .then(function (t) { CSS = t.replace(/url\(fonts\//g, 'url(' + new URL('fonts/', location.href).href); });

  /* ───────── 4. 길 찾기: 주소 끝의 #이름 이 곧 화면 ───────── */
  var BASE = new URL('../', location.href), stage = $('#stage'), CUR = null, scrollOf = {}, byUser = false, shownOnce = false;
  function slugFromHash() {
    var m = /^#\/?([a-z0-9_-]{1,40})(?:\.html)?$/i.exec(location.hash), s = m ? m[1].toLowerCase() : HOME;
    return s === 'index' ? HOME : alias(s);
  }
  function go(s) { if (!s) return; s = alias(s); byUser = true; if (CUR && CUR.slug === s) { W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); byUser = false; return; } location.hash = s; }
  W.addEventListener('hashchange', function () { route(slugFromHash(), false); });

  function route(s, first, force) {
    if (CUR && CUR.slug === s && !CUR.failed && !force) { byUser = false; return; }
    var old = CUR, dir = 0;
    if (old) { scrollOf[old.slug] = W.scrollY; var a = idx(old.slug), b = idx(s); dir = a < 0 || b < 0 ? 0 : b > a ? 1 : -1; }
    var boot = first && W.__pu && W.__pu.slug === s ? W.__pu.f : null;
    var st = CUR = { slug: s, dir: dir, prev: old, h: 0, veiled: [], shown: false, ready: false, gold: false, focus: null, restore: force ? W.scrollY : byUser || first ? 0 : (scrollOf[s] || 0) };
    if (first && W.__pu && !boot) W.__pu.f.remove();
    st.f = boot || makeFrame(s);
    if (old && old.failed) old = st.prev = null;
    if (old) {
      old.dead = true; old.f.style.setProperty('--dx', (-dir * 22) + 'px'); old.f.classList.add('out');
      setTimeout(function () { old.f.remove(); old.gone = true; maybeShow(st); }, RM ? 0 : 150);
    }
    $('#fail').hidden = true; stage.dataset.s = 'load'; body.dataset.busy = '';
    setAccent(s); applyDir(); renderNav(); setTrace(s); foot(s);
    var p = page(s); if (p) { lastOf[p.g] = s; lset('fe-last-v1', lastOf); }
    if (!first && (byUser || !st.restore)) W.scrollTo(0, 0);
    if (!first && !force) Sky.volley(2);                 // 화면을 옮길 때마다 축포 두 발
    byUser = false; tabsShow();
    cssP.then(function () { watch(st); });
    setTimeout(function () { if (st === CUR && !st.shown && st.doc) { st.ready = true; maybeShow(st); } }, 4500);   // 너무 오래 걸리면 있는 대로 보여 줌
  }
  function makeFrame(s) {
    var f = D.createElement('iframe'); f.className = 'pg wait'; f.setAttribute('scrolling', 'no'); f.title = '본문'; f.src = '../' + s + '.html?' + Math.floor(Date.now() / 60000);   // 1분마다 새 주소 — 고친 화면이 브라우저에 저장된 옛 판으로 안 보이게
    stage.appendChild(f); return f;
  }
  function watch(st) {                                  // 본문 문서가 생기자마자(그려지기 전에) 겉모습을 입힌다
    var n = 0;
    (function tick() {
      if (st.dead || st.doc) return;
      var d = null; try { d = st.f.contentDocument; } catch (e) {}
      if (d && d.URL !== 'about:blank' && d.documentElement && d.head) { attach(st, d); return; }
      if (++n < 1500) requestAnimationFrame(tick);
    })();
    st.f.addEventListener('load', function () {
      if (st.dead) return; var d = null; try { d = st.f.contentDocument; } catch (e) {}
      if (!d || d.URL === 'about:blank' || !d.querySelector('.wrap')) { failed(st); return; }
      if (!st.doc) attach(st, d);
      if (st.sync) st.sync();
    });
  }
  function failed(st) { if (st !== CUR) return; st.failed = true; $('#fail').hidden = false; stage.dataset.s = 'fail'; delete body.dataset.busy; st.f.remove(); }
  $('#retry').addEventListener('click', function () { route(CUR ? CUR.slug : HOME, false, true); });

  function maybeShow(st) {
    if (st !== CUR || st.shown || !st.ready) return;
    if (st.prev && !st.prev.gone) return;
    st.shown = true; stage.dataset.s = 'ok';
    st.f.classList.remove('wait'); if (!RM) st.f.classList.add('in');
    var r = st.doc.documentElement; r.classList.add('fe-go');
    if (!RM) { r.classList.add('fe-in'); setTimeout(function () { r.classList.remove('fe-in'); }, 1400); }
    if (st.loaded) enliven(st);
    if (st.sync) st.sync();
    checkVeiled(st); focusScan();
    skyAvoid();
    if (!shownOnce) { shownOnce = true; setTimeout(function () { Sky.finale(5); }, 350); }          // 처음 열었을 때 축포: 차례로 다섯 발, 마지막은 큰 국화
    if (st.restore) {                                    // 뒤로 가기로 돌아온 화면은 보던 자리로
      var y = st.restore, t0 = Date.now();
      (function back() { if (st.dead) return; if (D.documentElement.scrollHeight - W.innerHeight >= y - 4 || Date.now() - t0 > 2500) { W.scrollTo(0, y); return; } setTimeout(back, 120); })();
    }
  }

  /* ───────── 5. 본문 안에서 하는 일 ───────── */
  var NUM = /^[\s$₩]*[+\-−]?[\d,]+(\.\d+)?%?\s*$/;
  var KO = '가각간갈갉감갑값갔강같개갭갱거건걸검겁것게겨격겪견결겹겼경계고곡곧골곳공과관광괴교구국굴굵권귀규균그극근글금급긋기긴길김깁깊까깎깐깜깝깨깼꺼꺾께꼭꽃꽉꾸꾼꿀꿉꿔꿨뀌뀐뀔뀜뀝끄끊끌끝끼낀나낙난날남납났낮낱내낸낼냅냈냐냥너널넓넘넣네넷년노녹논놀농높놓누눈눌눠뉴느는늘능늦니닉닐님닙닝다닥단달담닷당닿대더덕던덜덟덩데덱델뎌도독돈돌동돼됐되된될됨됩두둔둘둠둡뒤드득든들듭등디딜따딱때땐떠떤떨떻떼또똑똥뚜뜻띠라락란람랐랑래랙랜랠랬략량러럭런럼럽렇레려력련렵렷렸령례로록론롭료루룬뤄류률르른를름릅리린릴림립마막만많말망맞맡매맥머먹먼멀멈멍메멘며면명몇모목몫몰못무묶문물묽뭅므미민믿밀바박밖반받발밤방배백밴밸뱅버번벌범법벗베벤변별보복본볼봄봅봉봐봤부분불붉붕붙브블비빠빡빨빴빼뺀뺄뺐뼈뽑뿐사산살삼삽상새색생샤서석섞선설섯성세센셈셉셋셔션셧소속손솔송쇄쇠수순숫쉬쉰쉽스슨슬습슷승시식신실심십싱싼쌓써썬썰쏘쓰쓴쓸씀씁씨씩씬아악안않알았앙앞애액앱야약양얕어억언얹얻얼엄업없엇었에엔엘여역연열였영옅옆예오온올옮옴옵와완왑왔왕왜외왼요욕용우운울움웁웃워원월웠웨위유육율융으은을음읍응의이익인일읽잃임입있잊자작잔잘잠잡장잦재쟁저적전절점접정제젠젤져졌조족존좁종좋좌주죽준줄줍중즉즘증지직진질짐집짜짝짠째쩡쪽쯤차착찬찰참창찾채챙처천철첫청체쳐초총최추축춘출춤충춰췄취츠측치칙친칠침칭카칸캐캡커컨컴컷켓켜코콩쿨큐크큰클큼큽키킹타탁탈탐탑탓태택터턴털텀테텼토통퇴투퉁튜트특튼틀티파팎판팔팖패퍼펀페편평폐포폭폰폴표풀품프픈플피픽필핏하학한할함합핫항해핵했행향허험헤혀현협형혜호혼홍화확환황회획횟횡효후훨휩휴흐흑흔흘히힌';                              // 큰 제목 글꼴(Black Han Sans 간추린 판)에 들어 있는 한글. 여기 없는 글자가 섞인 제목은 통째로 기기 글꼴로 쓴다(글꼴이 섞여 보이지 않게)
  var SHOW = { fedwatch: '#hero', vol: '#hero', banban: '.hero .now', limits: '.hero', tax: '.hero' };   // 화면마다 '얼굴'이 되는 큰 상자
  /* FedWatch 의 FedWatch·경제·유튜브 뉴스: 5줄·10줄 목록 대신 블라인드 핫토픽처럼 짧은 문구 칩으로 (news_sum.json 의 fed_kw · econ_kw · yt_kw — scripts/news_sum.py 가 제목에서 뽑음).
     문구를 못 받으면 원래 목록을 그대로 보여 준다 */
  function hotTopics(st, d) {
    var K = [['fed', 'FedWatch 뉴스 핫토픽', '미국 금리 관련 기사 제목에서 뽑은 문구 ', '여러 언론이 다룬 순'], ['econ', '경제 뉴스 핫토픽', '최근 하루 기사 제목에서 뽑은 문구 ', '여러 언론이 다룬 순'], ['yt', '유튜브 뉴스 핫토픽', '방송사 채널 최근 24시간 영상 제목에서 뽑은 문구 ', '조회수 큰 순']].map(function (k) {
      var pn = d.querySelector('#sum-' + k[0]); if (!pn) return null;
      var h = pn.querySelector('h2'), old = h.querySelector('.desc'), ol = pn.querySelector('.s10'), nd = d.createElement('span'), bx = d.createElement('div'), name = h.firstChild, was = name.nodeValue;
      name.nodeValue = k[1] + ' '; nd.className = 'desc'; nd.textContent = '불러오는 중…'; old.style.display = 'none'; h.insertBefore(nd, old.nextSibling);
      ol.style.display = 'none'; bx.className = 'blkw'; ol.parentNode.insertBefore(bx, ol);
      return function (J) {
        var S = J && J[k[0] + '_kw'], L = (S && S.lines) || []; if (!L.length && (!J || bx.children.length)) return;
        var on = L.length > 0; name.nodeValue = on ? k[1] + ' ' : was; nd.style.display = bx.style.display = on ? '' : 'none'; old.style.display = ol.style.display = on ? 'none' : ''; if (!on) return;
        var m = Math.max(0, Math.round((Date.now() - new Date(S.updated)) / 6e4));
        nd.textContent = k[2] + L.length + '개 · ' + k[3] + ' · ' + (m < 60 ? m + '분' : Math.round(m / 60) + '시간') + ' 전 갱신';
        var key = JSON.stringify(L); if (key === bx._k) return; bx._k = key; bx.textContent = '';
        L.forEach(function (x) {
          var a = d.createElement('a'), i = d.createElement('i'); a.href = /^https:\/\//.test(x.link) ? x.link : '#'; a.target = '_blank'; a.rel = 'noopener'; a.title = x.src || ''; a.textContent = x.t;
          i.textContent = k[0] === 'yt' ? (x.v >= 1e4 ? (x.v / 1e4).toFixed(x.v >= 1e5 ? 0 : 1) + '만회' : (x.v || 0).toLocaleString('ko-KR') + '회') : x.n > 1 ? '기사 ' + x.n + '개' : '';
          if (i.textContent) a.appendChild(i); bx.appendChild(a);
        });
      };
    }).filter(Boolean);
    function load() {
      if (st.dead) { clearInterval(iv); return; } if (D.hidden) return;
      fetch('../news_sum.json?' + Math.floor(Date.now() / 60000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (J) { if (!st.dead) K.forEach(function (f) { f(J); }); });
    }
    var iv = setInterval(load, 60000); load();
  }
  function attach(st, d) {
    st.doc = d; var w = st.win = st.f.contentWindow, r = d.documentElement;
    r.classList.add('fe'); r.dataset.page = st.slug; r.style.setProperty('--acc', ACC.hex); r.style.setProperty('--hot', HOT.hex); r.dataset.dir = root.dataset.dir || ''; r.style.setProperty('--dx', (st.dir * 22) + 'px');
    var sk = d.createElement('style'); sk.id = 'fe-skin'; sk.textContent = CSS; (d.head || r).appendChild(sk);

    /* 그래프가 그려지는 순간 */
    d.addEventListener('animationstart', function (e) {
      if (e.animationName !== 'fe-plot') return; var gd = e.target; if (gd.dataset.fe) return; gd.dataset.fe = '1';
      try { onPlot(st, gd); } catch (x) {}
    }, true);

    function ready() {
      if (st.dead) return;
      if (d.head && sk.parentNode !== d.head || (d.head && d.head.lastElementChild !== sk)) d.head.appendChild(sk);   // 원래 화면의 스타일보다 뒤에 오도록
      learnNav(d);
      D.title = (d.title || '페스타') + ' · 페스타';
      var h1 = d.querySelector('.wrap > header h1');
      if (h1) { var tx = h1.textContent || ''; for (var i = 0; i < tx.length; i++) { var ch = tx.charAt(i); if (ch >= '\uac00' && ch <= '\ud7a3' && KO.indexOf(ch) < 0) { h1.classList.add('fe-sys'); break; } } }
      if (SHOW[st.slug]) $$(SHOW[st.slug], d).forEach(function (el) { el.classList.add('fe-show'); });

      /* 높이를 본문에 맞춘다 → 스크롤은 바깥 화면 하나로만 */
      st.sync = function () {
        if (st.dead) return; var h = Math.ceil(r.getBoundingClientRect().height);
        if (h > 0 && h !== st.h) { st.h = h; st.f.style.height = h + 'px'; }
      };
      if (w.ResizeObserver) { var ro = new w.ResizeObserver(st.sync); ro.observe(r); if (d.body) ro.observe(d.body); }
      var n = 0, iv = setInterval(function () { if (st.dead || ++n > 40) { clearInterval(iv); return; } st.sync(); }, 500);
      st.sync();

      if (st.slug === 'fedwatch') try { hotTopics(st, d); } catch (x) {}
      try { reformat(st, d); } catch (x) {}
      $$('.wrap > .panel', d).forEach(function (pn) { if (pn.querySelector('.plot, .plotbox, .js-plotly-plot')) pn.classList.add('fe-plotp'); });
      if (!RM && w.IntersectionObserver) {               // 칸마다 화면에 들어올 때 떠오르게 — 혹시 놓쳐도 스크롤 때 다시 확인하고, 20초 뒤엔 무조건 다 보이게
        $$('.wrap > .panel', d).forEach(function (pn) { pn.classList.add('fe-hide'); st.veiled.push(pn); getIO(st).observe(pn); });
        setTimeout(function () { if (st.dead) return; st.veiled.slice().forEach(function (t) { if (t.classList.contains('fe-hide')) { t.classList.remove('fe-hide'); st.veiled.splice(st.veiled.indexOf(t), 1); } }); }, 20000);
      }

      /* 값이 들어오는 줄 */
      $$('.wrap div.sum', d).forEach(function (el) {
        land(st, el, false);
        new w.MutationObserver(function () { land(st, el, true); }).observe(el, { childList: true });
      });
      /* 칸마다의 상태(불러오는 중 / 다 뜸 / 문제) + '신호 ON'이 켜져 있는지 */
      var timer = 0, wrap = d.querySelector('.wrap');
      function scan() {
        timer = 0; if (st.dead) return; var loading = 0, gold = false;
        $$('.wrap .panel', d).forEach(function (p) {
          var s = p.querySelector('.err') ? 'err' : (p.textContent || '').indexOf('불러오는 중') >= 0 ? 'load' : 'ok';
          if (s === 'load') loading++; if (p.dataset.fe !== s) p.dataset.fe = s;
        });
        $$('.wrap div.sum', d).forEach(function (el) { if ((el.textContent || '').indexOf('신호 ON') >= 0) gold = true; });
        if (gold !== st.gold) { st.gold = gold; if (st === CUR) applyDir(); }
        if (!loading) { st.loaded = true; enliven(st); if (st === CUR) delete body.dataset.busy; }
      }
      if (wrap) new w.MutationObserver(function () { if (!timer) timer = setTimeout(scan, 300); }).observe(wrap, { childList: true, subtree: true, characterData: true });
      scan(); setTimeout(function () { if (st === CUR) delete body.dataset.busy; }, 7000);

      /* 본문 안의 링크·버튼 */
      d.addEventListener('click', function (e) {
        var t = e.target; if (!t || !t.closest) return;
        var a = t.closest('a[href]');
        if (a) {
          var u = null; try { u = new URL(a.href); } catch (x) {}
          var m = u && u.origin === location.origin && u.pathname.indexOf(BASE.pathname) === 0 && /^([a-z0-9_-]+)\.html$/i.exec(u.pathname.slice(BASE.pathname.length));
          if (m && !a.target && (page(m[1].toLowerCase()) || m[1] === 'index')) { e.preventDefault(); go(m[1] === 'index' ? HOME : m[1].toLowerCase()); }
          else if (!a.target || a.target === '_self') a.target = '_top';
        }
        var b = t.closest('#refresh');
        if (b) { b.classList.add('fe-busy'); setTimeout(function () { b.classList.remove('fe-busy'); }, 1200); hidePill(); base = sig(T); beat(); Sky.volley(1); }
      }, true);
      d.addEventListener('pointerdown', function (e) {
        var t0 = e.target, fr = st.f.getBoundingClientRect(), x = fr.left + e.clientX, y = fr.top + e.clientY; if (!t0 || !t0.closest) return;
        if (t0.closest('button,.btn,a,summary,select,label,input')) { ripple(x, y); return; }
        if (!t0.closest('.panel,.fe-show,.fe-jump,table,details') && e.isPrimary !== false) { st.skyAt = { x: x, y: y, cx: e.clientX, cy: e.clientY, t: Date.now() }; }   // 빈 하늘을 '톡' 누르면(끌지 않고 떼면) 그 자리로 불꽃 한 발
      }, { passive: true, capture: true });
      d.addEventListener('pointerup', function (e) {
        var s = st.skyAt; st.skyAt = null; if (!s || Date.now() - s.t > 450 || Math.abs(e.clientX - s.cx) > 9 || Math.abs(e.clientY - s.cy) > 9) return;
        Sky.shoot(s.x, s.y); buzz();
      }, { passive: true, capture: true });

      st.ready = true; maybeShow(st);
    }
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', ready); else ready();
  }

  function learnNav(d) {                                // 원래 화면의 메뉴를 읽어 목록을 맞춘다(화면이 늘거나 이름이 바뀌어도 따라감)
    var list = [], seen = {};
    $$('header nav.nav a[href]', d).forEach(function (a) {
      var m = /^([a-z0-9_-]+)\.html$/i.exec(a.getAttribute('href') || ''); if (!m) return;
      var s = m[1].toLowerCase(), t = (a.textContent || '').replace(/\s+/g, ' ').trim(); if (seen[s] || !t) return; seen[s] = 1; list.push([s, t]);
    });
    if (list.length < 3) return;
    var a = JSON.stringify(list); if (a === JSON.stringify(PAGES.map(function (p) { return [p.s, p.t]; }))) return;
    setPages(list); lset('fe-nav-v1', list); if (CUR) setAccent(CUR.slug); renderNav();
  }

  function land(st, el, animate) {
    if (el._self) { el._self = false; return; }
    var txt = el.textContent || '', waiting = txt.indexOf('불러오는 중') >= 0;
    el.classList.toggle('fe-wait', waiting);
    if (!txt.trim() || waiting) { el.classList.remove('fe-chips'); return; }
    try { chipify(st, el); } catch (x) {}
    if (!animate || RM || el._off) return;
    var now = Date.now(); el._hits = (el._hits || []).filter(function (x) { return now - x < 20000; }); el._hits.push(now);
    if (el._hits.length > 3) { el._off = true; return; }                          // 쉴 새 없이 바뀌는 줄(초읽기 등)은 건드리지 않는다
    if (el._at && now - el._at < 1500) return; el._at = now;
    el.classList.remove('fe-land'); void el.offsetWidth; el.classList.add('fe-land');
    setTimeout(function () { el.classList.remove('fe-land'); }, 1100);
  }
  /* 큰 숫자가 굴러서 자리 잡는다. 글자 자체는 그대로 두고(읽히는 값은 늘 진짜 값), 굴리는 그림만 얹었다가 끝나면 원래대로 되돌린다 */
  function rollIn(st, b) {
    if (b.childNodes.length !== 1 || b.firstChild.nodeType !== 3) return;
    var d = st.doc, txt = b.textContent, frag = d.createDocumentFragment(), k = 0;
    for (var i = 0; i < txt.length; i++) {
      var c = txt.charAt(i);
      if (c >= '0' && c <= '9') { var sp = d.createElement('span'); sp.className = 'fe-od'; sp.textContent = c; var e = +c + 10; sp.style.cssText = '--e:' + e + ';--s:' + (e - 4 - (k % 3) * 2) + ';--i:' + k; frag.appendChild(sp); k++; }
      else frag.appendChild(d.createTextNode(c));
    }
    b.style.setProperty('--fe-ink', st.win.getComputedStyle(b).color);
    b.textContent = ''; b.appendChild(frag);
    setTimeout(function () { if (b.isConnected && b.querySelector('.fe-od') && b.textContent === txt) { b.textContent = txt; b.style.removeProperty('--fe-ink'); } }, 1000 + k * 45);
  }
  function enliven(st) {                                // 원래 있던 큰 숫자가 들어올 때 한 번 굴러서 자리 잡는다
    if (RM || st.dead || st.rolled || !st.shown || !st.doc) return; st.rolled = true;
    $$('.kv4 .v, .tile .v, .tiles .v', st.doc).slice(0, 14).forEach(function (b) { rollIn(st, b); });
  }

  /* 그래프: 최근 쪽부터 보이게 → 화면에 들어올 때 한 번 드러내기. 그 뒤로는 그래프 위에 아무것도 올리지 않는다 */
  function onPlot(st, gd) {
    var box = gd.closest('.plotbox'), t = box || gd, pp = gd.closest('.panel'); if (pp) pp.classList.add('fe-plotp');
    if (box && box.scrollWidth > box.clientWidth + 4 && !box.dataset.moved) { box.scrollLeft = box.scrollWidth; box.dataset.moved = 1; }
    if (!RM && st.win.IntersectionObserver && !t.dataset.feDrawn) {
      t.dataset.feDrawn = '1'; t.classList.add('fe-veil'); st.veiled.push(t); getIO(st).observe(t);
      setTimeout(function () { checkVeiled(st); }, 60);
    }
  }
  function getIO(st) {
    if (!st.io) st.io = new st.win.IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && st.shown) draw(st, e.target); }); }, { threshold: [0, 0.08] });
    return st.io;
  }
  function draw(st, t) {
    var i = st.veiled.indexOf(t); if (i < 0) return; st.veiled.splice(i, 1); if (st.io) st.io.unobserve(t);
    if (t.classList.contains('fe-hide')) {                // 칸: 빛을 받으며 떠오른다(한꺼번에 여러 칸이면 차례로)
      st.popN = (st.popN || 0) + 1; if (st.popN === 1) setTimeout(function () { st.popN = 0; }, 60);
      t.style.animationDelay = ((st.popN - 1) * 90) + 'ms'; t.classList.remove('fe-hide'); t.classList.add('fe-pop');
      setTimeout(function () { t.classList.remove('fe-pop'); t.style.animationDelay = ''; }, 1000 + st.popN * 90); return;
    }
    t.classList.remove('fe-veil'); t.classList.add('fe-draw'); setTimeout(function () { t.classList.remove('fe-draw'); }, 950);
  }
  function checkVeiled(st) {                             // 화면에 걸친 것은 드러낸다(관찰자가 놓쳐도 여기서 잡힘)
    if (!st || st.dead || !st.shown || !st.veiled.length) return;
    var fr = st.f.getBoundingClientRect(), vh = W.innerHeight;
    st.veiled.slice().forEach(function (t) { var r = t.getBoundingClientRect(), top = fr.top + r.top; if (top < vh * 0.94 && top + r.height > 0) draw(st, t); });
  }
  /* 지금 보고 있는 칸(화면 가운데쯤에 걸친 칸)을 찾아 테두리에 빛을 돌린다 — 움직이는 것은 그 칸 하나뿐 */
  function focusScan() {
    var st = CUR; if (RM || !st || st.dead || !st.shown || !st.doc) return;
    var fr = st.f.getBoundingClientRect(), mid = W.innerHeight * 0.42 - fr.top, best = null, bd = 1e9;
    $$('.fe-show, .wrap > .panel', st.doc).forEach(function (el) {
      if (el.classList.contains('fe-hide')) return; var r = el.getBoundingClientRect(); if (!r.height) return;
      var dd = mid < r.top ? r.top - mid : mid > r.bottom ? mid - r.bottom : 0; if (dd < bd) { bd = dd; best = el; }
    });
    if (bd > W.innerHeight * 0.5) best = null;
    if (best !== st.focus) { if (st.focus) st.focus.classList.remove('fe-focus'); st.focus = best; if (best) best.classList.add('fe-focus'); }
    if (!best) return;
    if (!st.run) st.run = ['t', 'r', 'b', 'l', 's'].map(function (k) { var i = st.doc.createElement('i'); i.className = 'fe-run ' + k; i.setAttribute('aria-hidden', 'true'); return i; });
    var bw = Math.round(best.offsetWidth), bh = Math.round(best.offsetHeight);
    if (st.run[0].parentNode !== best) {
      var plot = best.classList.contains('fe-plotp') || !!best.querySelector('.js-plotly-plot');     // 그래프가 있는 칸: 빛은 맨 위 테두리(제목 줄 위)로만 지나간다
      st.run.forEach(function (i) { if (plot && !i.classList.contains('t')) { if (i.parentNode) i.parentNode.removeChild(i); return; } best.appendChild(i); });
      best._fw = 0;
    }
    if (best._fw !== bw || best._fh !== bh) { best._fw = bw; best._fh = bh; best.style.setProperty('--fw', bw + 'px'); best.style.setProperty('--fh', bh + 'px'); }
  }
  setInterval(function () { if (!D.hidden) { focusScan(); skyAvoid(); } }, 1500);

  /* ───────── 5-2. 양식 바꾸기 ─────────
     원래 화면의 글자·순서는 그대로 두고 담는 모양만 바꾼다.
     · 요약 줄('a · b · c'로 이어 쓴 줄) → 조각 알약 여러 개(가운뎃점은 숨겨 둘 뿐 지우지 않는다)
     · 칸 제목 → 접기·펴기 단추
     · 제목 아래 → 그 화면의 칸으로 바로 가는 차례 단추 */
  function chipify(st, el) {
    var d = st.doc; if (!d || el.querySelector('.fe-chip') || el.querySelector('table,div,ul,ol,p,details,input,select,button,textarea')) return;
    var txt = el.textContent || '', b0 = el.firstElementChild;
    if (!/\s·\s/.test(txt) || txt.indexOf('불러오는 중') >= 0 || !(b0 && b0.tagName === 'B' && el.firstChild === b0 && NUM.test(b0.textContent))) { el.classList.remove('fe-chips'); return; }   // 맨 앞이 굵은 숫자인 '시세 줄'만
    var groups = [[]], depth = 0;
    Array.prototype.slice.call(el.childNodes).forEach(function (n) {
      if (n.nodeName === 'BR') { groups.push([]); return; }
      if (n.nodeType !== 3) { groups[groups.length - 1].push(n); return; }
      var v = n.nodeValue, buf = '';
      for (var i = 0; i < v.length; i++) {                 // 괄호 안의 가운뎃점에서는 자르지 않는다
        var ch = v.charAt(i);
        if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
        if (ch === '·' && !depth && /\s/.test(v.charAt(i - 1) || ' ') && /\s/.test(v.charAt(i + 1) || ' ')) { if (buf.trim()) groups[groups.length - 1].push(d.createTextNode(buf.replace(/\s+$/, ''))); groups.push([]); buf = ''; i++; continue; }
        buf += ch;
      }
      if (buf) groups[groups.length - 1].push(d.createTextNode(buf));
    });
    groups = groups.filter(function (g) { return g.some(function (n) { return n.nodeType !== 3 || n.nodeValue.trim(); }); });
    if (groups.length < 2) return;
    el._self = true; el.textContent = '';
    groups.forEach(function (g, j) {
      if (j) { var sp = d.createElement('i'); sp.className = 'fe-sep'; sp.textContent = ' · '; el.appendChild(sp); }
      var c = d.createElement('span'); c.className = 'fe-chip'; c.style.setProperty('--j', j); g.forEach(function (n) { c.appendChild(n); }); el.appendChild(c);
    });
    el.classList.add('fe-chips');
  }
  function jumpTo(st, pn) {
    if (pn.classList.contains('fe-fold')) foldSet(st, pn, false);
    var fr = st.f.getBoundingClientRect(), r = pn.getBoundingClientRect();
    W.scrollTo({ top: Math.max(0, W.scrollY + fr.top + r.top - 64), behavior: RM ? 'auto' : 'smooth' });
    pn.classList.remove('fe-flash'); void pn.offsetWidth; pn.classList.add('fe-flash'); setTimeout(function () { pn.classList.remove('fe-flash'); }, 1600);
  }
  function foldSet(st, pn, fold) {
    pn.classList.toggle('fe-fold', fold); var b = pn.querySelector(':scope > h2 .fe-fold-b'); if (b) b.setAttribute('aria-expanded', fold ? 'false' : 'true');
    if (!fold) { try { $$('.js-plotly-plot', pn).forEach(function (gd) { if (st.win.Plotly && gd.data) st.win.Plotly.Plots.resize(gd); }); } catch (e) {} setTimeout(function () { checkVeiled(st); }, 60); }
    if (st.sync) st.sync(); focusScan();
  }
  function reformat(st, d) {
    var wrap = d.querySelector('.wrap'); if (!wrap) return;
    var panels = $$('.wrap > .panel', d).filter(function (pn) { return pn.firstElementChild && pn.firstElementChild.tagName === 'H2'; });
    panels.forEach(function (pn) {
      var h2 = pn.firstElementChild, b = d.createElement('button'); b.type = 'button'; b.className = 'fe-fold-b'; b.setAttribute('aria-label', '이 칸 접기·펴기'); b.setAttribute('aria-expanded', 'true');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'; h2.appendChild(b);
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); buzz(); foldSet(st, pn, !pn.classList.contains('fe-fold')); });
    });
    if (panels.length >= 3) {
      var nav = d.createElement('nav'); nav.className = 'fe-jump'; nav.setAttribute('aria-label', '이 화면의 칸으로 바로 가기');
      panels.forEach(function (pn) {
        var h = pn.firstElementChild.cloneNode(true); $$('.desc,button,small,.tools', h).forEach(function (x) { x.remove(); });
        var t = (h.textContent || '').replace(/\s+/g, ' ').trim(); if (t.length > 16) t = t.slice(0, 15) + '…';
        var b = d.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', function () { buzz(); jumpTo(st, pn); }); nav.appendChild(b);
      });
      var hd = wrap.querySelector(':scope > header'); wrap.insertBefore(nav, hd ? hd.nextSibling : wrap.firstChild);
    }
  }

  /* ───────── 6. 메뉴: 아래 탭(묶음) + 위 줄(묶음 안의 화면) ───────── */
  var ICON = {
    stk: '<svg viewBox="0 0 24 24"><g class="a1"><path d="M6 5v14"/><rect x="4" y="8" width="4" height="7" rx="1"/></g><g class="a2"><path d="M12 3v16"/><rect x="10" y="6" width="4" height="8" rx="1"/></g><g class="a3"><path d="M18 8v13"/><rect x="16" y="11" width="4" height="6" rx="1"/></g></svg>',
    sig: '<svg viewBox="0 0 24 24"><path class="dr" d="M3 17l5.5-5.5 4 3.5L20 7"/><path class="dr" d="M15 7h5v5"/><path d="M3 21h18" opacity=".5"/></svg>',
    mood: '<svg viewBox="0 0 24 24"><path d="M4 16a8 8 0 0 1 16 0"/><path class="nd" d="M12 16l4-6"/><circle cx="12" cy="16" r="1.3" fill="currentColor"/></svg>',
    more: '<svg viewBox="0 0 24 24"><rect class="a1" x="4" y="4" width="6.5" height="6.5" rx="2"/><rect class="a2" x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect class="a3" x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect class="a2" x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/></svg>'
  };
  var tabs = $('#tabs'), subIn = $('#sub-in'), rail = $('#rail'), navKey = '', grpShown = '';
  function firstOf(g) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].g === g) return PAGES[i].s; return null; }
  function renderNav() {
    var s = CUR ? CUR.slug : HOME, p = page(s), g = p ? p.g : 'more', key = PAGES.map(function (x) { return x.s + x.t; }).join('|');
    if (navKey !== key) {                                // 목록이 달라졌을 때만 다시 짠다
      navKey = key; grpShown = '';
      tabs.innerHTML = '<i class="blob"></i><i class="lit"></i>' + GROUPS.map(function (G) { return '<button type="button" data-g="' + G.id + '">' + ICON[G.id] + '<span>' + G.t + '</span></button>'; }).join('');
      rail.innerHTML = '<div class="wm">페스타</div>' + GROUPS.map(function (G) {
        var l = PAGES.filter(function (x) { return x.g === G.id; }); if (!l.length) return '';
        return '<h3>' + G.t + '</h3>' + l.map(function (x) { return '<a href="#' + x.s + '" data-s="' + x.s + '">' + esc(x.t) + '</a>'; }).join('');
      }).join('');
    }
    var gi = 0; GROUPS.forEach(function (G, i) { if (G.id === g) gi = i; });
    $$('button', tabs).forEach(function (b) {
      var on = b.dataset.g === g; if (on && !b.classList.contains('on') && !RM) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    tabs.style.setProperty('--i', gi);
    $$('a', rail).forEach(function (a) { var on = a.dataset.s === s; a.classList.toggle('cur', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var fresh = grpShown !== g;
    if (fresh) {
      grpShown = g;
      subIn.innerHTML = '<i class="ind snap"></i>' + PAGES.filter(function (x) { return x.g === g; }).map(function (x) { return '<a href="#' + x.s + '" data-s="' + x.s + '">' + esc(x.t) + '</a>'; }).join('');
    }
    $$('a', subIn).forEach(function (a) { var on = a.dataset.s === s; a.classList.toggle('cur', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    placeInd(fresh);
  }
  function placeInd(snap) {
    var ind = $('.ind', subIn), cur = $('a.cur', subIn); if (!ind) return;
    if (!cur) { ind.style.width = '0px'; return; }
    if (snap) ind.classList.add('snap');
    ind.style.width = cur.offsetWidth + 'px'; ind.style.transform = 'translate3d(' + cur.offsetLeft + 'px,0,0)';
    if (snap) { void ind.offsetWidth; ind.classList.remove('snap'); }
    var l = cur.offsetLeft - 16, r = cur.offsetLeft + cur.offsetWidth + 16;                     // 지금 화면 이름이 가려지지 않게
    if (l < subIn.scrollLeft) subIn.scrollTo({ left: l, behavior: snap || RM ? 'auto' : 'smooth' });
    else if (r > subIn.scrollLeft + subIn.clientWidth) subIn.scrollTo({ left: r - subIn.clientWidth, behavior: snap || RM ? 'auto' : 'smooth' });
    subFade();
  }
  function subFade() { subIn.classList.toggle('sc', subIn.scrollLeft > 4); }      // 옆으로 밀려 있으면 왼쪽 끝도 흐리게(왼쪽에 더 있다는 표시)
  subIn.addEventListener('scroll', subFade, { passive: true });
  tabs.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-g]') : null; if (!b) return;
    buzz(); var p = CUR ? page(CUR.slug) : null;
    if (p && p.g === b.dataset.g) { W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return; }
    var s = lastOf[b.dataset.g]; go(s && page(s) && page(s).g === b.dataset.g ? s : firstOf(b.dataset.g));
  });
  D.addEventListener('click', function (e) {             // 껍데기 안의 #이름 링크는 '사용자가 고른 이동'으로 표시(맨 위에서 시작)
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null; if (!a) return;
    var s = a.getAttribute('href').slice(1); if (CUR && CUR.slug === s) { e.preventDefault(); W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return; }
    byUser = true; buzz();
  });
  /* 내려 읽을 땐 아래 탭이 비켜나고, 올리면 돌아온다 */
  var lastY = 0, acc = 0, vt = 0;
  function tabsShow() { tabs.classList.remove('away'); acc = 0; }
  W.addEventListener('scroll', function () {
    var y = W.scrollY, dy = y - lastY; lastY = y; Sky.scrolled();
    if ((dy > 0) !== (acc > 0)) acc = 0; acc += dy;
    if (y < 80 || acc < -14 || y + W.innerHeight > D.documentElement.scrollHeight - 30) tabs.classList.remove('away'); else if (acc > 70) tabs.classList.add('away');
    if (!vt) vt = setTimeout(function () { vt = 0; checkVeiled(CUR); focusScan(); skyAvoid(); }, 140);
  }, { passive: true });

  function foot(s) {
    $('#foot-orig').href = '../' + s + '.html'; $('#foot-live').href = '../live/' + s + '.html'; $('#foot-pulse').href = '../pulse/#' + s; $('#foot-dash').href = '../dash/#' + s;
    $('#foot-neon').href = '../neon/#' + s; $('#foot-lux').href = '../lux/#' + s; $('#foot-show').href = '../show/#' + s;
  }

  /* 누른 자리: 고리 하나 + 사방으로 튀었다 떨어지는 별 */
  var rip = $('#rip'), RCOL = ['#ffd166', '#ff5fb7', '#45e8ff', '#a48bff', '#9dff8a', '#ffffff'];
  function ripple(x, y) {
    if (RM) return;
    var box = D.createElement('div'); box.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px'; box.innerHTML = '<span></span>'; rip.appendChild(box);
    for (var i = 0; i < 10; i++) {
      var s = D.createElement('i'), a = Math.random() * 6.283, d = 30 + Math.random() * 44, dx = Math.cos(a) * d, dy = Math.sin(a) * d, sc = 0.5 + Math.random() * 0.9;
      s.style.setProperty('--c', RCOL[i % RCOL.length]); s.style.opacity = '0'; box.appendChild(s);
      if (s.animate) s.animate([{ transform: 'translate3d(0,0,0) scale(0) rotate(0deg)', opacity: 1 }, { transform: 'translate3d(' + (dx * 0.75).toFixed(1) + 'px,' + (dy * 0.75).toFixed(1) + 'px,0) scale(' + sc.toFixed(2) + ') rotate(80deg)', opacity: 1, offset: 0.42 },
        { transform: 'translate3d(' + dx.toFixed(1) + 'px,' + (dy + 26).toFixed(1) + 'px,0) scale(0) rotate(170deg)', opacity: 0 }], { duration: 560 + Math.random() * 300, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'forwards' });
    }
    setTimeout(function () { box.remove(); }, 950);
  }
  function buzz() { try { if (!RM && navigator.vibrate) navigator.vibrate(8); } catch (e) {} }   // 화면을 옮길 때 손끝에 '톡'
  D.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('button,a')) ripple(e.clientX, e.clientY); }, { passive: true });

  /* ───────── 7. 시세: 각 화면이 읽는 것과 같은 자료 파일에서 마지막 값만 뽑는다(계산식도 그 화면들과 같게) ───────── */
  var KEY = 'fe-data-v1', TTL = 9 * 60000, T = null, base = null;
  function price(v) { return v >= 10000 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function val(i) { return i.p != null ? i.p : i.v != null ? i.v : i.plate; }
  function sig(t) { return t && t.items ? t.items.map(function (i) { return (i.k || i.plate) + ':' + val(i); }).join('|') : ''; }
  function getJSON(name) { return fetch('../' + name + '?' + Math.floor(Date.now() / 600000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function pct(a, b) { return Math.round((a / b - 1) * 10000) / 100; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function stamp(d) { var t = d && d.updated ? Date.parse(d.updated) : NaN; return isNaN(t) ? 0 : t; }
  function tail(a, n) { return a.slice(-n).filter(function (v) { return typeof v === 'number' && isFinite(v); }).map(function (v) { return +v.toPrecision(6); }); }
  function daily(k, slug, d, key, n, S) {               // d.ohlc[key] = [[ts,o,h,l,c],…] 일봉 → 마지막 종가와 전일 대비
    var rows = d && d.ohlc && d.ohlc[key], m = rows ? rows.length : 0; if (m < 2 || !rows[m - 1][4] || !rows[m - 2][4]) return null;
    S[k] = tail(rows.slice(-n).map(function (r) { return r[4]; }), n);
    return { k: k, p: r2(rows[m - 1][4]), c: pct(rows[m - 1][4], rows[m - 2][4]), slug: slug };
  }
  function chartItem(k, slug, ch, f, S) {               // tq.json 의 차트 배열 → 마지막 값과 전일 대비
    var a = ch && ch[f], m = a ? a.length : 0; if (m < 2 || !a[m - 1] || !a[m - 2]) return null;
    S[k] = tail(a, 126);
    return { k: k, p: r2(a[m - 1]), c: pct(a[m - 1], a[m - 2]), slug: slug };
  }
  function zone5(v, a, b, c, d) { return v < a ? 0 : v < b ? 1 : v < c ? 2 : v < d ? 3 : 4; }
  var ZCOL = ['#f23645', '#f0a030', '#c9cfd8', '#8be37a', '#5ad445'], ZKR = ['극단적 공포', '공포', '중립', '탐욕', '극단적 탐욕'];
  function compose(R) {                                 // R = 받은 자료 묶음. 없는 것은 그 칸만 빠진다
    var items = [], S = {}, ts = 0, sc = R.sc && R.sc.data, tq = R.tq, cf = R.cf;
    [R.tq, R.cf, R.so, R.ms, R.bt].forEach(function (d) { ts = Math.max(ts, stamp(d)); });
    if (R.sc && R.sc.at) ts = Math.max(ts, Date.parse(R.sc.at) || 0);
    var date = (tq && tq.spx && tq.spx.date) || (sc && sc.date), dl = date ? (+date.slice(5, 7)) + '/' + (+date.slice(8, 10)) + ' ' + (sc && sc.bar_final === false ? '장중' : '종가') : '';
    if (tq && tq.spx) items.push(chartItem('S&P500', 'vol', tq.spx.chart, 'idx', S));
    if (tq && tq.qqq) items.push(chartItem('QQQ', 'qqq', tq.qqq.chart, 'idx', S));
    if (tq && tq.spx) items.push(chartItem('TQQQ', 'analysis', tq.spx.chart, 'tq', S));
    items.push(daily('SOXL', 'soxl', R.so, 'SOXL_1d', 126, S), daily('MSTR', 'mstr', R.ms, 'MSTR_1d', 126, S), daily('BTC', 'btc', R.bt, 'BTC_1d', 182, S));
    var fg = tq && tq.fg, mood = null;                  // 공탐: fg.html 과 같은 값·같은 색 기준
    if (fg && fg.score != null) {
      var z = zone5(fg.score, 25, 45, 55, 75), kr = { 'extreme fear': ZKR[0], 'fear': ZKR[1], 'neutral': ZKR[2], 'greed': ZKR[3], 'extreme greed': ZKR[4] }[fg.rating] || fg.rating || '';
      items.push({ plate: '공탐', v: +fg.score.toFixed(0), z: kr, col: ZCOL[z], slug: 'fg' }); mood = ZCOL[z];
    }
    if (cf && cf.v && cf.v.length) {                    // 가상자산 공탐: cfg.html 과 같은 값·같은 기준
      var v = cf.now && cf.now.v != null ? cf.now.v : cf.v[cf.v.length - 1], zc = zone5(v, 20, 40, 60, 80);
      items.push({ plate: '가상자산 공탐', v: v, z: ZKR[zc], col: ZCOL[zc], slug: 'cfg' }); S.CFG = tail(cf.v, 182);
    }
    var mkt = R.vs && R.vs.market && R.vs.at ? { v: R.vs.market, at: Date.parse(R.vs.at) || 0 } : null;
    return { ts: ts || Date.now(), at: Date.now(), date: dl, mood: mood, mkt: mkt, items: items.filter(Boolean), s: S };
  }
  var polling = null;
  function poll() {
    if (polling) return polling;
    var prev = T, R = {};
    polling = Promise.all([getJSON('simple_check.json'), getJSON('tq.json'), getJSON('cfg_hist.json'), getJSON('verify_summary.json')]).then(function (a) {
      R.sc = a[0]; R.tq = a[1]; R.cf = a[2]; R.vs = a[3];
      if (!T) { var t1 = compose(R); if (t1.items.length) show(t1, null); }             // 가벼운 것부터 먼저 띄우고, 무거운 일봉 파일은 뒤이어
      return Promise.all([getJSON('soxl_data.json'), getJSON('mstr_data.json'), getJSON('btc_data.json')]);
    }).then(function (a) {
      R.so = a[0]; R.ms = a[1]; R.bt = a[2];
      var t2 = compose(R); if (!t2.items.length) return null;
      show(t2, prev && sig(prev) !== sig(t2) ? prev : null); lset(KEY, t2); if (base == null) base = sig(t2);
      return t2;
    }).catch(function () { return null; }).then(function (t) { polling = null; return t; });
    return polling;
  }
  function stale() { return !T || !T.at || Date.now() - T.at > TTL; }
  function show(t, prev) {
    T = t; var old = {}; if (prev && prev.items) prev.items.forEach(function (i) { old[i.k || i.plate] = val(i); });
    t.items.forEach(function (i) { var o = old[i.k || i.plate]; i._chg = o != null && o !== val(i); });
    if (t.mood) { root.style.setProperty('--mood', t.mood); MOOD = unhex(t.mood) || MOOD; }
    tkShow(true); renderGrid(); age(); applyDir(); if (CUR) setTrace(CUR.slug); mkTick(true);
    if (prev) Sky.volley(3);                              // 새 시세가 들어오면 축포 세 발
  }

  /* 굴러가는 숫자(껍데기 쪽) */
  function odo(str, on) {
    if (!on || RM) return esc(str); var k = 0;
    return String(str).replace(/[\d]|[^\d]+/g, function (c) {
      if (c >= '0' && c <= '9') { var e = +c + 10; return '<span class="od" style="--e:' + e + ';--s:' + (e - 4 - (k % 3) * 2) + ';--i:' + (k++) + '">' + c + '</span>'; }
      return esc(c);
    });
  }
  function itemHTML(it, roll) {
    if (it.plate) {
      var col = /^#[0-9a-f]{3,8}$/i.test(it.col || '') ? it.col : '#f8f5ff';
      return '<b class="ko">' + esc(it.plate) + '</b><span class="p" style="color:' + col + ';--ink:' + col + '">' + odo(it.v, roll) + '</span><span class="z" style="color:' + col + '">' + esc(it.z || '') + '</span>';
    }
    var c = it.c, dir = c > 0.004 ? 'up' : c < -0.004 ? 'dn' : 'fl';
    return '<b>' + esc(it.k) + '</b><span class="p">' + odo(price(it.p), roll) + '</span>' + (c == null ? '' : '<span class="c ' + dir + '">' + Math.abs(c).toFixed(2) + '%</span>');
  }
  function say(it) {
    return it.plate ? it.plate + ' ' + it.v + ' ' + (it.z || '') : it.k + ' ' + price(it.p) + (it.c == null ? '' : (it.c > 0.004 ? ' 상승 ' : it.c < -0.004 ? ' 하락 ' : ' 보합 ') + Math.abs(it.c).toFixed(2) + '%');
  }

  /* 쉬지 않고 흐르는 시세 띠(누르면 한눈에 보기) */
  var tk = $('#tk'), tape = $('#tape'), sheet = $('#sheet'), tapeSig = '';
  function tkShow() {
    if (!T || !T.items.length) return;
    var sg = sig(T); if (sg === tapeSig) return; tapeSig = sg;
    var one = T.items.map(function (it) { return '<span class="tk-it">' + itemHTML(it, false) + '</span>'; }).join('');
    tape.innerHTML = one + one;                           // 두 벌을 이어 붙여 끊김 없이
    tape.style.setProperty('--dur', Math.max(14, Math.round(tape.scrollWidth / 2 / 46)) + 's');
    tk.setAttribute('aria-label', '시세 한눈에 보기 — ' + T.items.map(say).join(', '));
  }

  /* 한눈에 보기 */
  var grid = $('#grid');
  function spark(a) {
    if (!a || a.length < 5) return '';
    var lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), sp = hi - lo || 1, n = a.length, d = '';
    for (var i = 0; i < n; i++) d += (i ? 'L' : 'M') + (i / (n - 1) * 100).toFixed(1) + ' ' + (31 - (a[i] - lo) / sp * 28).toFixed(1);
    return '<svg class="sp" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" vector-effect="non-scaling-stroke" d="' + d + '"/></svg>';
  }
  function renderGrid() {
    if (!T) return;
    grid.innerHTML = T.items.map(function (it, i) {
      var hc = hex(accOf(it.slug)), head = '<button type="button" class="card" data-s="' + it.slug + '" style="--k:' + i + ';--hc:' + hc + '" aria-label="' + esc(say(it)) + ' — 이 화면으로">';
      if (it.plate) {
        var col = /^#[0-9a-f]{3,8}$/i.test(it.col || '') ? it.col : '#f8f5ff';
        return head + '<span class="sym ko">' + esc(it.plate) + '</span><span class="p" style="color:' + col + ';--ink:' + col + '">' + odo(it.v, it._chg) + '</span><span class="z" style="color:' + col + '">' + esc(it.z || '') + '</span>' +
          '<span class="meter"><i data-v="' + clamp(+it.v || 0, 0, 100) + '"></i></span></button>';
      }
      var c = it.c, dir = c > 0.004 ? 'up' : c < -0.004 ? 'dn' : 'fl';
      return head + '<span class="sym">' + esc(it.k) + '</span><span class="p">' + odo(price(it.p), it._chg) + '</span>' + (c == null ? '' : '<span class="c ' + dir + '">' + Math.abs(c).toFixed(2) + '%</span>') + spark(T.s && T.s[it.k]) + '</button>';
    }).join('');
    if (sheet.classList.contains('on')) meters();
  }
  function meters() { requestAnimationFrame(function () { $$('.meter i', grid).forEach(function (i) { i.style.left = i.dataset.v + '%'; }); }); }
  function sheetSet(on) {
    sheet.classList.toggle('on', on); tk.setAttribute('aria-expanded', on ? 'true' : 'false'); sheet.inert = !on;
    if (on) { renderGrid(); meters(); } else $$('.meter i', grid).forEach(function (i) { i.style.left = ''; });
  }
  sheet.removeAttribute('hidden'); sheet.inert = true; $('#pill').removeAttribute('hidden');
  tk.addEventListener('click', function () { sheetSet(!sheet.classList.contains('on')); });
  grid.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('.card') : null; if (!b) return; buzz(); sheetSet(false); go(b.dataset.s); });
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet.classList.contains('on')) { sheetSet(false); tk.focus(); } });

  function age() {
    var el = $('#foot-age'), note = $('#sheet-note'); if (!T || !T.ts) { el.textContent = ''; return; }
    var m = Math.max(0, Math.round((Date.now() - T.ts) / 60000));
    var a = m < 1 ? '방금 갱신' : m < 60 ? m + '분 전 갱신' : m < 60 * 36 ? Math.round(m / 60) + '시간 전 갱신' : Math.round(m / 1440) + '일 전 갱신';
    el.textContent = '시세 자료 ' + a; note.textContent = (T.date ? T.date + ' 기준 · ' : '') + a + ' · 누르면 그 화면으로 갑니다';
  }

  /* 새 시세가 왔을 때 */
  var pill = $('#pill');
  function refreshPage() {
    hidePill(); base = sig(T); if (!CUR || !CUR.doc) return;
    var b = CUR.doc.querySelector('#refresh'); if (b) { b.click(); return; }
    route(CUR.slug, false, true);                        // 새로고침 단추가 없는 화면은 본문을 다시 불러온다(보던 자리는 그대로)
  }
  function showPill() { pill.classList.add('on'); }
  function hidePill() { pill.classList.remove('on'); }
  function changed(t) { return !!(t && base != null && sig(t) !== base); }
  pill.addEventListener('click', refreshPage);
  var hiddenAt = 0;
  D.addEventListener('visibilitychange', function () {
    if (D.hidden) { hiddenAt = Date.now(); return; }
    age(); mkTick(true); kick();
    var away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (stale()) poll().then(function (t) { if (changed(t)) { if (away > 60000) refreshPage(); else showPill(); } });   // 1분 넘게 자리를 비웠다 돌아왔고 시세가 달라졌으면 알아서 갱신
  });
  setInterval(function () { age(); if (!D.hidden && stale()) poll().then(function (t) { if (changed(t)) showPill(); }); }, 30000);

  /* ───────── 8. 미국 장 시간: 지금 상태와 다음 개장·마감까지 남은 시간 ───────── */
  // 휴장일·조기 마감(오후 1시)은 뉴욕증권거래소 공지 기준(../neon/neon.js 와 같은 목록). 목록에 없는 해는 주말만 가린다.
  var HOL = '2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 ' +
    '2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 ' +
    '2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25';
  var EARLY = '2026-11-27 2026-12-24 2027-11-26 2028-07-03 2028-11-24';
  var nyFmt = null; try { nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) {}
  function ny(ts) {
    var o = {}; nyFmt.formatToParts(new Date(ts)).forEach(function (p) { o[p.type] = p.value; });
    var h = +o.hour % 24; return { wd: o.weekday, key: o.year + '-' + o.month + '-' + o.day, sec: h * 3600 + (+o.minute) * 60 + (+o.second) };
  }
  function trading(p) { return p.wd !== 'Sat' && p.wd !== 'Sun' && HOL.indexOf(p.key) < 0; }
  function at(ts, p, addDays, sec) {                    // 뉴욕 시각 (오늘+addDays일) sec초 지점의 실제 시각(서머타임 넘어가도 맞게)
    var g = ts + ((addDays * 86400) + sec - p.sec) * 1000, q = ny(g), diff = sec - q.sec;
    if (diff > 43200) diff -= 86400; if (diff < -43200) diff += 86400; return g + diff * 1000;
  }
  var MK = { until: 0 }, mk = $('#mk'), mkT = $('#mk-t'), mkC = $('#mk-c');
  function mkCalc(now) {
    var p = ny(now), OPEN = 34200, close = EARLY.indexOf(p.key) >= 0 ? 46800 : 57600, tr = trading(p);
    if (tr && p.sec >= OPEN && p.sec < close) return { s: 'open', t: '정규장', l: '마감', until: at(now, p, 0, close), key: p.key };
    if (tr && p.sec < OPEN) return { s: p.sec >= 14400 ? 'pre' : 'closed', t: p.sec >= 14400 ? '프리마켓' : '장 마감', l: '개장', until: at(now, p, 0, OPEN), key: p.key };
    for (var k = 1; k < 12; k++) { var q = ny(at(now, p, k, 43200)); if (trading(q)) break; }
    var post = tr && p.sec >= close && p.sec < 72000;
    return { s: post ? 'post' : 'closed', t: post ? '애프터마켓' : tr ? '장 마감' : '휴장', l: '개장', until: at(now, p, k, OPEN), key: p.key };
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function mkTick(force) {
    if (!nyFmt) { mkT.textContent = ''; return; }
    var now = Date.now();
    if (force || !MK.until || now >= MK.until || now - MK.at > 60000) {
      MK = mkCalc(now); MK.at = now;
      // 장중이어야 할 시간인데 자료 점검(15분마다 도는 로봇)이 '닫힘'이라고 알려 왔으면 → 임시 휴장으로 본다
      if (MK.s === 'open' && T && T.mkt && T.mkt.v === 'closed' && now - T.mkt.at < 25 * 60000) { MK.s = 'closed'; MK.t = '휴장'; MK.until = 0; MK.l = ''; }
      mkT.textContent = MK.t;
    }
    var left = MK.until ? Math.max(0, Math.round((MK.until - now) / 1000)) : -1, s = MK.s;
    if (left < 0) mkC.textContent = '';
    else { var d = Math.floor(left / 86400), h = Math.floor(left % 86400 / 3600), m = Math.floor(left % 3600 / 60); mkC.textContent = MK.l + ' ' + (d ? d + '일 ' : '') + h + ':' + two(m) + ':' + two(left % 60); }
    if ((s === 'pre' || s === 'closed') && left >= 0 && left <= 1800) s = 'soon';                 // 개장 30분 전부터는 금빛으로 뜀
    if (mk.dataset.s !== s) mk.dataset.s = s;
    mk.title = '미국 정규장(뉴욕 9:30~16:00) 기준';
  }
  setInterval(function () { if (!D.hidden) mkTick(false); }, 1000);

  /* ───────── 9. 제목 뒤를 지나가는 시세선: 이 화면 종목의 최근 6개월 종가(진짜 값)를 불꽃 궤적처럼 ───────── */
  var SER = { analysis: 'TQQQ', board: 'TQQQ', soxl: 'SOXL', mstr: 'MSTR', btc: 'BTC', cfg: 'CFG', fg: 'FG' };
  var SNAME = { 'S&P500': 'S&P 500', CFG: '가상자산 공포·탐욕 지수', FG: '공포·탐욕 지수' };
  var cv = $('#trace'), cx = cv.getContext ? cv.getContext('2d') : null, cap = $('#cap');
  var TR = { a: null, key: '', t0: 0, raf: 0, vis: true, w: 0, h: 0, sp: [], lap: -1 }, fgP = null;
  function setTrace(slug) {
    var key = SER[slug] || 'S&P500', a = T && T.s ? T.s[key] : null, c = null;
    if (key === 'FG' && !a) {                           // 공탐 기록은 그 화면에서만 필요 → 그때 받는다
      if (!fgP) fgP = getJSON('fg_hist.json').then(function (d) { if (d && d.v && T) { T.s = T.s || {}; T.s.FG = tail(d.v, 126); if (CUR && CUR.slug === 'fg') setTrace('fg'); } fgP = null; });
      a = null;
    }
    if (T && T.items) T.items.forEach(function (i) { if (i.k === key && i.c != null) c = i.c; });
    var id = key + ':' + (a ? a.length + ':' + a[a.length - 1] : '-') + ':' + ACC.hex + HOT.hex + c;
    if (id === TR.key) return; TR.key = id; TR.a = a && a.length > 8 ? a : null; TR.rgb = ACC.rgb.slice(); TR.hot = HOT.rgb.slice(); TR.sp.length = 0; TR.lap = -1;
    cap.innerHTML = TR.a ? '<span>' + esc(SNAME[key] || key) + ' · 최근 6개월</span>' + (c == null ? '' : '<b class="' + (c >= 0 ? 'up' : 'dn') + '">' + (c >= 0 ? '▲' : '▼') + ' ' + Math.abs(c).toFixed(2) + '%</b>') : '';
    cap.classList.toggle('on', !!TR.a);
    TR.t0 = performance.now(); kick();
  }
  function size() {
    var r = cv.getBoundingClientRect(), dpr = Math.min(2, W.devicePixelRatio || 1); if (!r.width) return false;
    if (TR.w !== r.width || TR.h !== r.height || TR.dpr !== dpr) { TR.w = r.width; TR.h = r.height; TR.dpr = dpr; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    return true;
  }
  function kick() { if (!cx || TR.raf) return; TR.raf = requestAnimationFrame(frame); }
  function beat() { if (RM) return; TR.lap = -1; TR.t0 = performance.now() - 1200; kick(); }
  function glintAt(x, y, r, rot, col) {                 // 네 갈래 반짝임(✦)
    cx.save(); cx.translate(x, y); cx.rotate(rot);
    for (var i = 0; i < 2; i++) { cx.save(); cx.rotate(i * Math.PI / 2); cx.scale(1, 0.11); var g = cx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, col(0.9)); g.addColorStop(1, col(0)); cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, r, 0, 6.2832); cx.fill(); cx.restore(); }
    cx.restore();
  }
  function frame(now) {
    TR.raf = 0; if (!size()) return;
    if (TR.drawn && now - TR.t0 > 1200 && now - TR.drawn < 30 && !D.hidden && TR.vis) { TR.raf = requestAnimationFrame(frame); return; }   // 다 그려진 뒤엔 초당 30장쯤
    var dt = TR.drawn ? Math.min(0.06, (now - TR.drawn) / 1000) : 0.016; TR.drawn = now;
    var w = TR.w, h = TR.h, a = TR.a, c = TR.rgb || ACC.rgb, col = function (o) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + o + ')'; };
    cx.setTransform(TR.dpr, 0, 0, TR.dpr, 0, 0); cx.clearRect(0, 0, w, h);
    if (!a) return;
    var p = RM ? 1 : clamp((now - TR.t0) / 1100, 0, 1); p = 1 - Math.pow(1 - p, 3);
    var n = a.length, lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), sp = hi - lo || 1, x1 = w - 22, x0 = Math.max(-2, x1 - 640), y0 = 30, y1 = 88, hc = TR.hot || c, hot = function (o) { return 'rgba(' + hc[0] + ',' + hc[1] + ',' + hc[2] + ',' + o + ')'; }, gold = function (o) { return 'rgba(255,209,102,' + o + ')'; };
    function X(i) { return x0 + (x1 - x0) * i / (n - 1); } function Y(v) { return y1 - (v - lo) / sp * (y1 - y0); }
    cx.save(); cx.beginPath(); cx.rect(0, 0, x0 + (x1 - x0) * p + 1, h); cx.clip();
    cx.beginPath(); for (var i = 0; i < n; i++) { if (i) cx.lineTo(X(i), Y(a[i])); else cx.moveTo(X(i), Y(a[i])); }
    var gs = cx.createLinearGradient(x0, 0, x1, 0); gs.addColorStop(0, col(1)); gs.addColorStop(0.5, gold(1)); gs.addColorStop(1, hot(1));
    cx.lineJoin = 'round'; cx.lineCap = 'round'; cx.lineWidth = 3; cx.strokeStyle = gs; cx.shadowColor = hot(1); cx.shadowBlur = 16; cx.stroke(); cx.stroke(); cx.shadowBlur = 0;
    cx.lineTo(X(n - 1), h); cx.lineTo(X(0), h); cx.closePath();
    var g = cx.createLinearGradient(0, y0, 0, h); g.addColorStop(0, hot(0.3)); g.addColorStop(0.55, gold(0.08)); g.addColorStop(1, col(0)); cx.fillStyle = g; cx.fill();
    cx.restore();
    /* 5.6초마다 빛 한 점이 선을 따라 달려와 끝점(지금)에 닿으면 불티가 한 번 튄다. 끝점에는 별 하나가 천천히 숨 쉰다(깜빡이지 않는다) */
    var again = p < 1, ex = X(n - 1), ey = Y(a[n - 1]);
    if (!RM && p >= 1) {
      again = true; var tt = (now - TR.t0 - 1100) / 1000, lap = Math.floor(tt / 5.6), q = (tt - lap * 5.6) / 1.5;
      if (q >= 0 && q < 1) {
        var e2 = q * q * (3 - 2 * q), head = e2 * (n - 1), from = Math.max(0, head - n * 0.09), st = Math.floor(from);
        cx.beginPath(); for (var j = st; j <= Math.floor(head); j++) { if (j === st) cx.moveTo(X(j), Y(a[j])); else cx.lineTo(X(j), Y(a[j])); }
        cx.lineWidth = 4; cx.strokeStyle = 'rgba(255,255,255,.95)'; cx.shadowColor = '#fff'; cx.shadowBlur = 14; cx.stroke(); cx.shadowBlur = 0;
      } else if (q >= 1 && TR.lap !== lap) {
        TR.lap = lap; for (var k = 0; k < 14; k++) { var an = rnd(0, 6.283), sv = rnd(40, 150); TR.sp.push({ x: ex, y: ey, vx: Math.cos(an) * sv, vy: Math.sin(an) * sv - 30, l: 0, m: rnd(0.4, 0.8), g: k % 3 === 0 }); }
      }
      cx.globalCompositeOperation = 'lighter';
      for (var s2 = TR.sp.length - 1; s2 >= 0; s2--) {
        var o = TR.sp[s2]; o.l += dt; if (o.l >= o.m) { TR.sp.splice(s2, 1); continue; }
        o.vx *= 0.95; o.vy = o.vy * 0.95 + 190 * dt; o.x += o.vx * dt; o.y += o.vy * dt; var al = 1 - o.l / o.m;
        cx.strokeStyle = o.g ? gold(al) : hot(al); cx.lineWidth = 1.8; cx.beginPath(); cx.moveTo(o.x - o.vx * 0.045, o.y - o.vy * 0.045); cx.lineTo(o.x, o.y); cx.stroke();
      }
      cx.globalCompositeOperation = 'source-over';
    }
    if (p > 0.97) {
      var br = RM ? 1 : 1 + 0.14 * Math.sin((now - TR.t0) / 900);
      glintAt(ex, ey, 19 * br, RM ? 0 : (now - TR.t0) / 5200, hot);
      cx.beginPath(); cx.arc(ex, ey, 4.6, 0, 6.2832); cx.fillStyle = '#fff'; cx.shadowColor = hot(1); cx.shadowBlur = 18; cx.fill(); cx.fill(); cx.shadowBlur = 0;
    }
    /* 왼쪽(오래된 쪽)은 흐리게 → 제목 글자를 가리지 않는다 */
    cx.globalCompositeOperation = 'destination-in'; var m = cx.createLinearGradient(0, 0, w, 0); var f0 = clamp(x0 / w, 0, .9); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(f0, 'rgba(0,0,0,' + (f0 > 0.01 ? 0 : 0.1) + ')'); m.addColorStop(f0 + (1 - f0) * 0.42, 'rgba(0,0,0,.34)'); m.addColorStop(f0 + (1 - f0) * 0.8, 'rgba(0,0,0,1)');
    cx.fillStyle = m; cx.fillRect(0, 0, w, h); cx.globalCompositeOperation = 'source-over';
    if (D.hidden || !TR.vis) return;
    if (again) TR.raf = requestAnimationFrame(frame);
  }
  if (W.IntersectionObserver) new IntersectionObserver(function (es) { TR.vis = es[0].isIntersecting; if (TR.vis) kick(); }).observe(cv);
  W.addEventListener('resize', function () { placeInd(true); kick(); if (CUR && CUR.sync) CUR.sync(); focusScan(); });
  if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { placeInd(true); });

  /* ───────── 10. 불꽃놀이 켜기·끄기(고른 대로 기억한다) + 터질 때마다 화면에 닿는 빛 ───────── */
  var fxb = $('#fxb'), fxt = $('#fxt'), litSub = $('#lit-sub');
  function fxLabel() {
    var on = Sky.isOn(), t = on ? '불꽃놀이 끄기' : '불꽃놀이 켜기';
    if (fxb) { fxb.textContent = t; fxb.classList.toggle('off', !on); }
    if (fxt) { fxt.classList.toggle('off', !on); fxt.setAttribute('aria-label', t); fxt.title = t; }
  }
  function fxToggle() {
    var on = !Sky.isOn(); Sky.enable(on); lset(FXKEY, on ? 'on' : 'off'); fxLabel(); buzz();
    if (fxt && !RM) { fxt.classList.remove('pop'); void fxt.offsetWidth; fxt.classList.add('pop'); }
    if (on) Sky.finale(4);
  }
  fxLabel();
  [fxb, fxt].forEach(function (b) { if (!b) return; if (RM) { b.hidden = true; return; } b.addEventListener('click', fxToggle); });

  function titleBox() {                                  // 큰 제목이 지금 화면의 어디에 있는지(화면 좌표). 안 보이면 null
    var st = CUR; if (!st || st.dead || !st.shown || !st.doc) return null;
    var h1 = st.doc.querySelector('.wrap > header h1'); if (!h1) return null;
    var fr = st.f.getBoundingClientRect(), r = h1.getBoundingClientRect(), y0 = fr.top + r.top, y1 = fr.top + r.bottom;
    return !r.width || y1 < 0 || y0 > W.innerHeight ? null : { el: h1, x0: fr.left + r.left, y0: y0, x1: fr.left + r.right, y1: y1 };
  }
  var TB = null, litAt = 0;                              // 제목 자리는 스크롤할 때·1.5초마다만 다시 잰다(터지는 순간에는 재지 않는다)
  function skyAvoid() { var b = TB = titleBox(); Sky.avoid(b ? { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 } : null); }   // 제목 글자 바로 뒤에서는 터뜨리지 않는다
  /* 한 발이 터지면: 위 줄(화면 이름 줄)의 아래 가장자리와 아래 탭의 테두리가 그 색으로 한 번 밝아지고, 가까이 있는 큰 제목도 빛을 받는다.
     그래프·본문 위에는 아무것도 올리지 않는다 */
  Sky.hear(function (x, y, c, z) {
    if (RM || D.hidden) return;
    var now = performance.now(); if (now - litAt < 240) return; litAt = now;       // 연달아 터질 때는 한 번만
    var col = c[0] + ' ' + c[1] + ' ' + c[2], k = clamp(0.5 + 0.5 * (z || 1), 0.6, 1.15), lx = Math.round(clamp(x / (W.innerWidth || 1), 0, 1) * 100) + '%', ease = 'cubic-bezier(.2,.7,.3,1)';
    [litSub, tabs.querySelector('.lit')].forEach(function (el, i) {
      if (!el || !el.animate) return;
      el.style.setProperty('--lit', col); el.style.setProperty('--lx', lx);
      el.animate([{ opacity: 0 }, { opacity: Math.min(1, k * (i ? 0.8 : 0.95)), offset: 0.13 }, { opacity: 0 }], { duration: 1000, easing: ease });
    });
    var b = TB; if (!b || !b.el.isConnected || !b.el.animate || !CUR || !CUR.win) return;
    var dx = x - (b.x0 + b.x1) / 2, dy = y - (b.y0 + b.y1) / 2, s = clamp(1 - Math.sqrt(dx * dx + dy * dy) / 480, 0, 1) * k; if (s < 0.2) return;
    if (b.el._f0 == null) { var f = CUR.win.getComputedStyle(b.el).filter; b.el._f0 = f && f !== 'none' ? f + ' ' : ''; }
    b.el.animate([{ filter: b.el._f0 + 'brightness(1)' }, { filter: b.el._f0 + 'brightness(' + (1 + 0.6 * s).toFixed(2) + ')', offset: 0.14 }, { filter: b.el._f0 + 'brightness(1)' }], { duration: 1000, easing: ease });
  });

  /* ───────── 시작 ───────── */
  mkTick(true);
  var c0 = lget(KEY); if (c0 && c0.items && c0.at) { show(c0, null); if (!stale()) base = sig(c0); }
  route(slugFromHash(), true);
  if (stale()) setTimeout(poll, c0 ? 900 : 0);
  W.__festa = { Sky: Sky };
})();
