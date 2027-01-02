/* 클리어(clear) 화면 — 원래 화면(../<주소>.html)을 같은 주소의 iframe 으로 불러와, 읽기 쉽고 단순한 모양으로 다시 입힌다.
   · 메뉴: 맨 위 한 줄에 모든 화면(원래 메뉴 순서 그대로) + '전체' 목록(오늘 시세 포함). 묶음·2단 메뉴·접는 칸 없음.
   · 색: 껍데기는 흰색·검정·회색만, 색은 자료(오름·내림·신호·그래프)에만. 원래 화면의 색(스타일 묶음, 요소에 직접 적힌 색, 차트)은
         tone() 한 군데를 통과시켜 밝은 판·어두운 판에 맞게 다시 칠한다. 색상(빨강·파랑·초록…)은 그대로 두므로 본문 설명과 어긋나지 않는다.
   · 글자·간격·칸 모양: page.css 를 본문에 넣는다. 움직임은 누른 것에만(배경 효과 없음).
   · 숫자·계산·자료는 원래 화면 것 그대로. 뼈대(색 다시 칠하기·차트 손보기)는 ../lux/lux.js 와 같다. */
(function () {
  'use strict';
  var D = document, W = window, $ = function (s, el) { return (el || D).querySelector(s); }, $$ = function (s, el) { return Array.prototype.slice.call((el || D).querySelectorAll(s)); };
  var root = D.documentElement, THEME = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  var RM = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var PAGE_CSS = 'page.css?v=2';
  function lget(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ───────── 1. 색: tone() ───────── */
  function s2l(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function l2s(c) { c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(c * 255))); }
  function toLCH(r, g, b) {
    r = s2l(r); g = s2l(g); b = s2l(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    var L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.sqrt(A * A + B * B), Math.atan2(B, A)];
  }
  function lrgb(L, C, h) {
    var A = C * Math.cos(h), B = C * Math.sin(h);
    var l = L + 0.3963377774 * A + 0.2158037573 * B, m = L - 0.1055613458 * A - 0.0638541728 * B, s = L - 0.0894841775 * A - 1.291485548 * B;
    l = l * l * l; m = m * m * m; s = s * s * s;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  function inG(c) { return c[0] > -0.0008 && c[0] < 1.0008 && c[1] > -0.0008 && c[1] < 1.0008 && c[2] > -0.0008 && c[2] < 1.0008; }
  function toRGB(L, C, h) {                               // 화면이 낼 수 없는 색이면 색상·밝기는 두고 진하기만 줄인다
    var c = lrgb(L, C, h);
    if (!inG(c)) { var lo = 0, hi = C, mid; for (var i = 0; i < 14; i++) { mid = (lo + hi) / 2; if (inG(lrgb(L, mid, h))) lo = mid; else hi = mid; } c = lrgb(L, lo, h); }
    return [l2s(c[0]), l2s(c[1]), l2s(c[2])];
  }
  var NAMED = { white: [255, 255, 255], black: [0, 0, 0], gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], lightgray: [211, 211, 211], lightgrey: [211, 211, 211], darkgray: [169, 169, 169], darkgrey: [169, 169, 169], dimgray: [105, 105, 105], dimgrey: [105, 105, 105],
    red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], orange: [255, 165, 0], yellow: [255, 255, 0], purple: [128, 0, 128], gold: [255, 215, 0], crimson: [220, 20, 60], lime: [0, 255, 0], cyan: [0, 255, 255], magenta: [255, 0, 255] };
  function parse(str) {                                   // → [r,g,b,a] 또는 null(색이 아님)
    var s = String(str).trim().toLowerCase(), m, h;
    if (s.charAt(0) === '#') {
      h = s.slice(1); if (!/^[0-9a-f]+$/.test(h)) return null;
      if (h.length === 3 || h.length === 4) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1];
      if (h.length === 6 || h.length === 8) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
      return null;
    }
    if ((m = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,\/]+([\d.]+%?))?\s*\)$/.exec(s))) {
      var f = function (v) { return v.slice(-1) === '%' ? parseFloat(v) * 2.55 : parseFloat(v); };
      return [f(m[1]), f(m[2]), f(m[3]), m[4] == null ? 1 : (m[4].slice(-1) === '%' ? parseFloat(m[4]) / 100 : parseFloat(m[4]))];
    }
    if ((m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,\/]+([\d.]+%?))?\s*\)$/.exec(s))) {
      var H = (parseFloat(m[1]) % 360) / 360, S = parseFloat(m[2]) / 100, Lh = parseFloat(m[3]) / 100, q = Lh < 0.5 ? Lh * (1 + S) : Lh + S - Lh * S, p = 2 * Lh - q;
      var hue = function (t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
      return [hue(H + 1 / 3) * 255, hue(H) * 255, hue(H - 1 / 3) * 255, m[4] == null ? 1 : (m[4].slice(-1) === '%' ? parseFloat(m[4]) / 100 : parseFloat(m[4]))];
    }
    return NAMED[s] ? NAMED[s].concat(1) : null;
  }
  function curve(x, p) {                                  // 꺾은선 보간: p = [[x0,y0],[x1,y1],…]
    if (x <= p[0][0]) return p[0][1];
    for (var i = 1; i < p.length; i++) if (x <= p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
    return p[p.length - 1][1];
  }
  /* 밝기 지도(원래 밝기 → 새 밝기, OKLCH 의 L). 원래 화면의 기준값: 바탕 0.18 · 칸 0.22 · 줄 0.29 · 흐린 글자 0.66 · 글자 0.93
     nL = 회색(색기 없는 색), tL = 글자·상자에 쓰인 색, gL = 그래프에 쓰인 색. 어두운 판은 원래 화면도 어두운 판이라 색은 그대로 둔다. */
  var TONE = {
    dark: { nL: [[0, 0], [0.18, 0], [0.222, 0.196], [0.26, 0.245], [0.3, 0.3], [0.5, 0.52], [0.66, 0.71], [0.86, 0.89], [0.93, 0.965], [1, 1]], nC: 0.006, nH: 4.6, tL: null, gL: null },
    light: {  // 밝은 판: 회색은 밝기를 뒤집고(어두운 바탕 → 흰 칸, 밝은 글자 → 검은 글자), 색은 흰 바탕에서 읽히는 밝기로 옮긴다
      nL: [[0, 1], [0.19, 0.955], [0.222, 1], [0.26, 0.957], [0.3, 0.9], [0.4, 0.74], [0.5, 0.6], [0.66, 0.54], [0.85, 0.36], [0.93, 0.2], [1, 0.16]], nC: 0.008, nH: 4.6,
      tL: [[0, 0.975], [0.2, 0.95], [0.34, 0.88], [0.5, 0.64], [0.6, 0.555], [1, 0.545]],
      gL: [[0, 0.95], [0.28, 0.84], [0.45, 0.62], [0.55, 0.555], [0.65, 0.565], [0.78, 0.62], [0.9, 0.655], [1, 0.68]]
    }
  };
  var T = TONE[THEME], memo = [{}, {}];
  function tone(str, g) {                                 // 색 문자열 하나 → 다시 칠한 색. 색이 아니면 그대로. g = 그래프에 쓰인 색
    var M = memo[g ? 1 : 0], hit = M[str]; if (hit !== undefined) return hit;
    var c = parse(str), out = str;
    if (c && c[3] > 0) {
      var q = toLCH(c[0], c[1], c[2]), L = q[0], C = q[1], rgb = null;
      if (C < 0.034) { var nl = curve(L, T.nL); rgb = toRGB(nl, T.nC * Math.min(1, nl * 3, (1.02 - nl) * 6), T.nH); }
      else { var cv = g ? T.gL : T.tL; if (cv) rgb = toRGB(curve(L, cv), C, q[2]); }
      if (rgb) out = c[3] >= 0.999 ? 'rgb(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ')' : 'rgba(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ', ' + (Math.round(c[3] * 1000) / 1000) + ')';
    }
    M[str] = out; return out;
  }
  var CRE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\([^()]*\)|hsla?\([^()]*\)/gi, CRE1 = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i;
  function toneDecl(t) { return t.replace(CRE, function (m) { return tone(m, false); }); }
  /* 글자 크기: 원래 화면의 작은 글자(10~15px)를 한 단계씩 키운다. 0(숨긴 글자)과 16px 이상은 그대로. 제목·큰 숫자는 page.css 가 따로 정한다 */
  function bump(px) { return !(px >= 8) || px >= 16 ? px : px <= 10.5 ? 12 : Math.min(16, px + 1.5); }
  var FS = /(font-size\s*:\s*)([\d.]+)px/gi;
  function sizeDecl(t) { return t.replace(FS, function (m, a, n) { var v = parseFloat(n), b = bump(v); return b === v ? m : a + b + 'px'; }); }
  function toneCss(css) {                                 // 스타일 묶음 글: 중괄호 안(선언)에 있는 색만 바꾼다(#아이디 선택자는 건드리지 않음)
    var p = css.split(/([{}])/), out = '';
    for (var i = 0; i < p.length; i += 2) out += (p[i + 1] === '}' ? sizeDecl(toneDecl(p[i])) : p[i]) + (p[i + 1] || '');
    return out;
  }
  /* 껍데기와 그래프가 함께 쓰는 값 */
  var K = THEME === 'light'
    ? { ink: '#14171c', ink2: '#3c424c', mut: '#646b77', grid: 'rgba(20,23,28,.075)', zero: 'rgba(20,23,28,.3)', hover: '#ffffff', hline: 'rgba(20,23,28,.22)' }
    : { ink: '#f4f5f7', ink2: '#c9cdd4', mut: '#9ba1ab', grid: 'rgba(255,255,255,.085)', zero: 'rgba(255,255,255,.32)', hover: '#24262b', hline: 'rgba(255,255,255,.26)' };
  var SANS = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
  root.style.setProperty('--up', tone('#089981')); root.style.setProperty('--dn', tone('#f23645'));

  /* ───────── 2. 차트(Plotly): 그리기 직전에 색·글꼴·격자를 이 화면 양식으로 ───────── */
  var CK = /color|colorway|^colorscale$/i, AX = /^[xy]axis\d*$/, FONT = /font$/i, TICK = 11;
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(cw, o) { var n = new cw.Object(); if (o) for (var k in o) if (own(o, k)) n[k] = o[k]; return n; }
  function toneFig(cw, v, key, txt) {                     // 바뀐 곳만 새로 만들어 돌려준다(원본·자료 배열은 그대로). txt = 글자색(글꼴 설정 안)
    if (typeof v === 'string') return key && CK.test(key) ? tone(v, !txt) : v;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      if (!v.length) return v;
      var colorish = key && CK.test(key), f = v[0];
      if (!colorish && (f === null || typeof f !== 'object')) return v;          // x·y·값 배열
      if (colorish && typeof f === 'number' && v.length > 2) return v;            // 숫자로 준 색(색띠에 매김)
      var out = null;
      for (var i = 0; i < v.length; i++) { var n = toneFig(cw, v[i], key, txt); if (n !== v[i]) { if (!out) { out = new cw.Array(v.length); for (var j = 0; j < v.length; j++) out[j] = v[j]; } out[i] = n; } }
      return out || v;
    }
    if (v.nodeType || (W.ArrayBuffer && ArrayBuffer.isView && ArrayBuffer.isView(v)) || Object.prototype.toString.call(v) !== '[object Object]') return v;
    var o = null;
    for (var k in v) { if (!own(v, k)) continue; var n2 = toneFig(cw, v[k], k, txt || FONT.test(k)); if (n2 !== v[k]) { if (!o) o = copy(cw, v); o[k] = n2; } }
    return o || v;
  }
  function fixLayout(cw, L0) {
    if (L0 && L0._cl) return L0;
    var L = toneFig(cw, L0 || new cw.Object(), null, false); if (L === L0 || !L) L = copy(cw, L0);
    L.paper_bgcolor = 'rgba(0,0,0,0)'; L.plot_bgcolor = 'rgba(0,0,0,0)';
    var font = copy(cw, L.font); font.family = SANS; font.color = K.mut; L.font = font;
    for (var k in L) if (own(L, k) && AX.test(k) && L[k] && typeof L[k] === 'object') {
      var a = copy(cw, L[k]); a.gridcolor = K.grid; a.zerolinecolor = K.zero; a.linecolor = K.zero; a.tickcolor = K.zero; a.showline = false; a.ticks = '';
      var tf = copy(cw, a.tickfont); if (!(tf.size >= TICK)) tf.size = TICK; if (!tf.color || parse(tf.color) && toLCH.apply(null, parse(tf.color))[1] < 0.034) tf.color = K.mut; a.tickfont = tf;   // 눈금 글자는 조금 키운다
      if (a.spikecolor) a.spikecolor = K.mut; L[k] = a;
    }
    if (L.legend && typeof L.legend === 'object') { var lg = copy(cw, L.legend), lf = copy(cw, lg.font); if (!(lf.size >= 12)) lf.size = 12; lf.color = K.ink2; lg.font = lf; L.legend = lg; }
    var hl = copy(cw, L.hoverlabel); hl.bgcolor = K.hover; hl.bordercolor = K.hline; var hf = copy(cw, hl.font); hf.family = SANS; hf.color = K.ink; if (!(hf.size >= 13)) hf.size = 13; hl.font = hf; L.hoverlabel = hl;
    if (!L.colorway) L.colorway = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'].map(function (c) { return tone(c, true); });
    L._cl = 1; return L;
  }
  function fixData(cw, data) {
    if (!Array.isArray(data)) return data;
    var out = new cw.Array(data.length);
    for (var i = 0; i < data.length; i++) {
      var t = data[i]; if (t && t._cl) { out[i] = t; continue; }
      var n = toneFig(cw, t, null, false); if (n === t) n = copy(cw, t);
      if (n) n._cl = 1; out[i] = n;
    }
    return out;
  }
  function flat(cw, a) {                                  // relayout·restyle 에 주는 바꿀 값 묶음
    if (!a || typeof a !== 'object' || Array.isArray(a)) return a;
    var o = null;
    for (var k in a) { if (!own(a, k)) continue; var last = k.slice(k.lastIndexOf('.') + 1), n = toneFig(cw, a[k], CK.test(last) ? last : null, /font\.[a-z]+$/i.test(k)); if (n !== a[k]) { if (!o) o = copy(cw, a); o[k] = n; } }
    return o || a;
  }
  function patchPlotly(P, cw) {
    if (!P || P.__cl || typeof P.react !== 'function') return;
    try { P.__cl = 1; } catch (e) { return; }
    ['react', 'newPlot'].forEach(function (name) {
      var orig = P[name]; if (typeof orig !== 'function') return;
      P[name] = function (gd, data, layout, config) {
        try {
          if (data && !Array.isArray(data) && typeof data === 'object' && (data.data || data.layout)) { var fg = copy(cw, data); fg.data = fixData(cw, data.data); fg.layout = fixLayout(cw, data.layout); data = fg; }
          else { data = fixData(cw, data); layout = fixLayout(cw, layout); }
        } catch (e) {}
        return orig.call(P, gd, data, layout, config);
      };
    });
    ['relayout', 'restyle'].forEach(function (name) {
      var orig = P[name]; if (typeof orig !== 'function') return;
      P[name] = function (gd, a, b, c) {
        try { if (typeof a === 'string') { if (CK.test(a.slice(a.lastIndexOf('.') + 1))) b = toneFig(cw, b, 'color', /font\.[a-z]+$/i.test(a)); } else a = flat(cw, a); } catch (e) {}
        return orig.call(P, gd, a, b, c);
      };
    });
    if (typeof P.update === 'function') { var up = P.update; P.update = function (gd, a, b, c) { try { a = flat(cw, a); b = flat(cw, b); } catch (e) {} return up.call(P, gd, a, b, c); }; }
    try {                                                 // 이미 그려진 차트가 있으면(늦게 끼어든 경우) 다시 그린다
      var done = cw.document.querySelectorAll('.js-plotly-plot');
      for (var i = 0; i < done.length; i++) { var gd = done[i]; if (gd.data && !(gd.layout && gd.layout._cl)) { W.__clLate = (W.__clLate || 0) + 1; P.react(gd, gd.data, gd.layout); } }
    } catch (e) {}
  }
  function hookWindow(cw) {                               // 본문 창에 '차트 라이브러리가 들어오는 순간'을 잡는 덫을 놓는다
    try { cw.__cl = 1; } catch (e) { return; }
    var cur = cw.Plotly; if (cur) { patchPlotly(cur, cw); return; }
    try {
      Object.defineProperty(cw, 'Plotly', { configurable: true, enumerable: true, get: function () { return cur; }, set: function (v) { cur = v; try { patchPlotly(v, cw); } catch (e) {} } });
    } catch (e) {}
  }

  /* ───────── 3. 본문에 입히기: 스타일 묶음·직접 적힌 색 다시 칠하기 ───────── */
  var cssP = fetch(PAGE_CSS).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; });
  var FONT_CSS = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';
  var REC = new WeakMap();
  /* 본문(iframe) 창에 거는 관찰자·이벤트의 콜백은 '본문 창에서 만든 함수'로 감싼다.
     바깥 창의 함수를 그대로 걸면, 그 콜백으로 처음 건네받은 요소가 바깥 창의 요소처럼 만들어져(브라우저의 포장 방식)
     차트 라이브러리가 자기 창의 요소가 아니라고 보고 너비를 못 재서 기본값(700px)으로 그린다. */
  function inRealm(cw, fn) { try { return new cw.Function('f', 'return function () { return f.apply(this, arguments); };')(fn); } catch (e) { return fn; } }
  function inPlot(el) { return el.namespaceURI === 'http://www.w3.org/2000/svg' || (el.closest && el.closest('.js-plotly-plot')); }
  function toneEl(el) {                                   // 요소에 직접 적힌 색. 이미 바꿔 둔 값은 건너뛴다(같은 값을 두 번 바꾸지 않게)
    var st = el.style; if (!st || !st.length) return;
    var names = [], i, rec = REC.get(el);
    for (i = 0; i < st.length; i++) names.push(st[i]);
    for (i = 0; i < names.length; i++) {
      var p = names[i], v = st.getPropertyValue(p), nv; if (!v || (rec && rec[p] === v)) continue;
      if (p === 'font-size') { var px = /^([\d.]+)px$/.exec(v.trim()); if (!px) continue; nv = bump(parseFloat(px[1])) + 'px'; }
      else { if (!CRE1.test(v)) continue; nv = toneDecl(v); }
      if (nv !== v) st.setProperty(p, nv, st.getPropertyPriority(p));
      if (!rec) { rec = {}; REC.set(el, rec); } rec[p] = st.getPropertyValue(p);
    }
  }
  function lead(el) {                                     // 시세 요약 줄: 맨 앞 '값 + 등락률'을 큰 글자 한 줄로 세우고, 나머지 설명은 다음 줄로
    var b = el.firstChild; if (!b || b.nodeType !== 1 || b.tagName !== 'B') return;
    var s = b.nextSibling; if (s && s.nodeType === 3 && !s.nodeValue.trim()) s = s.nextSibling;
    if (!s || s.nodeType !== 1 || !/(^|\s)(up|dn)(\s|$)/.test(s.className)) return;
    var rest = s.nextSibling, d = el.ownerDocument, w = d.createElement('span'); w.className = 'cl-lead';
    el.insertBefore(w, b); w.appendChild(b); w.appendChild(d.createTextNode(' ')); w.appendChild(s);
    if (rest && rest.nodeType === 3) rest.nodeValue = rest.nodeValue.replace(/^\s*·\s*/, '');
  }
  function toneStyleEl(s) {
    if (s.__cl || s.hasAttribute('data-cl') || /^plotly/i.test(s.id || '')) return;
    s.__cl = 1; var t = s.textContent; if (t && (CRE1.test(t) || /font-size/i.test(t))) s.textContent = toneCss(t);
  }
  function skin(st, cw, d, css) {
    d.documentElement.setAttribute('data-cl', THEME);
    var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_CSS; l.media = 'print'; l.setAttribute('data-cl', ''); l.onload = function () { l.media = 'all'; }; d.head.appendChild(l);
    var el = d.createElement('style'); el.setAttribute('data-cl', ''); el.textContent = css; d.head.appendChild(el);
    var i, list = d.querySelectorAll('style'); for (i = 0; i < list.length; i++) toneStyleEl(list[i]);
    list = d.querySelectorAll('[style]'); for (i = 0; i < list.length; i++) if (!inPlot(list[i])) toneEl(list[i]);
    list = d.querySelectorAll('.sum'); for (i = 0; i < list.length; i++) lead(list[i]);
    if (cw.MutationObserver) {
      st.mo = new cw.MutationObserver(inRealm(cw, function (recs) {
        var seen = new Set(), i, j, k, r, n, q;
        for (i = 0; i < recs.length; i++) {
          r = recs[i];
          if (r.type === 'attributes') { n = r.target; if (!seen.has(n)) { seen.add(n); if (!inPlot(n)) toneEl(n); } continue; }
          if (r.target.nodeType === 1 && r.target.classList.contains('sum')) lead(r.target);
          for (j = 0; j < r.addedNodes.length; j++) {
            n = r.addedNodes[j]; if (n.nodeType !== 1 || seen.has(n)) continue; seen.add(n);
            if (n.tagName === 'STYLE') { toneStyleEl(n); continue; }
            if (inPlot(n)) continue;
            if (n.hasAttribute('style')) toneEl(n);
            q = n.querySelectorAll('[style]'); for (k = 0; k < q.length; k++) if (!seen.has(q[k])) { seen.add(q[k]); if (!inPlot(q[k])) toneEl(q[k]); }
          }
        }
      }));
      st.mo.observe(d.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
    }
    cw.addEventListener('pagehide', inRealm(cw, function () { if (st.rearm) st.rearm(); }));
    d.addEventListener('click', inRealm(cw, function (e) {             // 본문 안에서 다른 화면으로 가는 링크는 이 화면 안에서 연다
      var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
      var m = /^([a-z0-9_-]+)\.html$/i.exec(a.getAttribute('href') || ''), s = m ? alias(m[1].toLowerCase()) : null; if (s && by[s]) { e.preventDefault(); location.hash = s; }
    }));
    try { learnNav(d); } catch (e) {}
  }

  /* ───────── 4. 화면 목록·주소 ───────── */
  // [주소, 이름, 기타(1)] — 원래 화면의 메뉴 순서 그대로. 화면이 늘거나 이름이 바뀌면 원래 메뉴를 읽어 따라간다(learnNav).
  var DEF = [['spband', 'S&P 반반형 진입탈출선', 0], ['vol', '변동성형', 0], ['soxl', 'SOXL', 0], ['analysis', 'TQQQ', 0], ['ndx', 'NDX', 0], ['mstr', 'MSTR', 0], ['disp', '이격도', 0], ['tax', '절세', 0], ['realty', '부동산', 0], ['btc', 'BTC', 0], ['fg', '공탐', 0], ['fedwatch', 'FedWatch', 0], ['news', '뉴스', 0],
    ['cfg', '가상자산 공탐', 1], ['banban', '반반형', 1], ['simple', '간단지표', 1], ['board', 'TQQQ 신호판', 1], ['limits', '매매법 한계', 1], ['quotes', '명언', 1]];
  var GONE = { qqq: 'ndx', index: 'analysis' };         // 없앤 화면 → 옛 주소로 들어오면 대신 여는 화면 (QQQ 화면은 없앴다 — 같은 지수를 다루는 NDX 로)
  function alias(s) { return own(GONE, s) ? GONE[s] : s; }
  var HOME = 'analysis', P = [], by = {}, NAVKEY = 'clear-nav-1';
  function setPages(list) { P = list.filter(function (p) { return p && p[0] && p[1] && alias(p[0]) === p[0]; }); by = {}; P.forEach(function (p) { by[p[0]] = p; }); }
  var saved = lget(NAVKEY); setPages(saved && saved.length > 2 ? saved : DEF); if (!by[HOME]) setPages(DEF);
  function slug() { var m = /^#\/?([a-z0-9_-]{1,40})(?:\.html)?$/i.exec(location.hash), s = alias(m ? m[1].toLowerCase() : HOME); return by[s] ? s : HOME; }
  function learnNav(d) {
    var list = [], seen = {};
    $$('header nav.nav a[href]', d).forEach(function (a) {
      var m = /^([a-z0-9_-]+)\.html$/i.exec(a.getAttribute('href') || ''); if (!m) return;
      var s = m[1].toLowerCase(), t = (a.textContent || '').replace(/\s+/g, ' ').trim(); if (seen[s] || !t) return; seen[s] = 1; list.push([s, t, a.closest('details') ? 1 : 0]);
    });
    if (list.length < 3 || JSON.stringify(list) === JSON.stringify(P)) return;
    setPages(list); lset(NAVKEY, list); if (by[cur]) nav(cur);
  }

  /* ───────── 5. 메뉴: 맨 위 한 줄 + 전체 목록 ───────── */
  var tabsEl = $('#tabs'), stage = $('#stage'), prog = $('#prog'), bar = $('#bar'), dlg = $('#all'), lists = $$('[data-list]'), Q = {};
  var ZCOL = ['#f23645', '#f0a030', '#c9cfd8', '#8be37a', '#5ad445'], ZKR = ['극단적 공포', '공포', '중립', '탐욕', '극단적 탐욕'];
  function num(v, d) { return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function quoteHTML(s, name) {
    var i = Q[s]; if (!i) return '';
    var cap = i.k && i.k !== name && !i.self ? '<small>' + esc(i.k) + '</small>' : '';
    if (i.v != null) return '<span class="q">' + cap + '<b>' + i.v + '</b><i style="color:' + tone(ZCOL[i.z], false) + '">' + ZKR[i.z] + '</i></span>';
    return '<span class="q">' + cap + '<b>' + num(i.p, i.d) + '</b><i class="' + (i.c > 0 ? 'up' : i.c < 0 ? 'dn' : '') + '">' + (i.c > 0 ? '▲ ' : i.c < 0 ? '▼ ' : '') + Math.abs(i.c).toFixed(2) + '%</i></span>';
  }
  function renderLists() {
    var html = '', more = false;
    P.forEach(function (p) {
      if (p[2] && !more) { more = true; html += '<p class="sub">기타</p>'; }
      html += '<a href="#' + p[0] + '" data-s="' + p[0] + '"' + (p[0] === cur ? ' class="on" aria-current="page"' : '') + '><span class="nm">' + esc(p[1]) + '</span>' + quoteHTML(p[0], p[1]) + '</a>';
    });
    lists.forEach(function (el) { el.innerHTML = html; });
  }
  function nav(s) {
    var sig = JSON.stringify(P);
    if (tabsEl.__sig !== sig) { tabsEl.__sig = sig; tabsEl.innerHTML = P.map(function (p) { return '<a href="#' + p[0] + '" data-s="' + p[0] + '">' + esc(p[1]) + '</a>'; }).join(''); }
    var on = null; $$('a', tabsEl).forEach(function (a) { var o = a.dataset.s === s; a.classList.toggle('on', o); if (o) { on = a; a.setAttribute('aria-current', 'page'); } else a.removeAttribute('aria-current'); });
    if (on) { var x = Math.max(0, on.offsetLeft - (tabsEl.clientWidth - on.offsetWidth) / 2); if (tabsEl.scrollTo && !tabsEl.__first) { tabsEl.__first = 1; tabsEl.scrollLeft = x; } else if (tabsEl.scrollTo) tabsEl.scrollTo({ left: x, behavior: RM ? 'auto' : 'smooth' }); else tabsEl.scrollLeft = x; }
    renderLists();
    D.title = by[s][1] === 'TQQQ' ? 'TQQQ' : by[s][1] + ' · TQQQ';
    $('#f-orig').href = '../' + s + '.html';
  }
  W.addEventListener('scroll', function () { bar.classList.toggle('stuck', W.scrollY > 4); }, { passive: true });
  function edge() { tabsEl.classList.toggle('sc', tabsEl.scrollLeft > 6); }                 // 옆으로 밀려 있으면 왼쪽 끝도 흐리게(왼쪽에 더 있다는 표시)
  tabsEl.addEventListener('scroll', edge, { passive: true });
  tabsEl.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a'); if (a && a.dataset.s === cur) { e.preventDefault(); W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); } });   // 지금 화면의 이름을 누르면 맨 위로

  function openAll() {
    if (dlg.open) return; renderLists(); dlg.classList.remove('out');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    root.classList.add('lock');
    var on = $('.list a.on', dlg); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'center' });
  }
  function closeAll(now) {
    if (!dlg.open) return;
    var done = function () { dlg.classList.remove('out'); if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); root.classList.remove('lock'); };
    if (now || RM) return done();
    dlg.classList.add('out'); setTimeout(done, 150);
  }
  $('#all-btn').addEventListener('click', openAll);
  $('#all-x').addEventListener('click', function () { closeAll(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) closeAll(); else if (e.target.closest && e.target.closest('.list a')) closeAll(true); });   // 바깥(어두운 곳)을 누르거나 화면을 고르면 닫는다
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeAll(); });
  dlg.addEventListener('close', function () { root.classList.remove('lock'); });

  /* ───────── 6. 화면 불러오기 ───────── */
  var cur = null, live = null;
  function show(s, force) {
    if (s === cur && !force) { W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return; }
    cur = s; nav(s);
    var pre = W.__cl0, early = !!(pre && pre.slug === s && pre.f.parentNode === stage); W.__cl0 = null;   // index.html 이 먼저 불러오기 시작한 본문이 있으면 그대로 쓴다
    if (pre && !early && pre.f.parentNode) pre.f.parentNode.removeChild(pre.f);
    var old = live, f = early ? pre.f : D.createElement('iframe'), st = { f: f, dead: false, skinned: false, shown: false, mo: null, ro: null };
    live = st;
    if (old) { old.dead = true; if (old.mo) try { old.mo.disconnect(); } catch (e) {} if (old.ro) try { old.ro.disconnect(); } catch (e) {} stage.style.minHeight = old.f.offsetHeight + 'px'; old.f.classList.add('out'); }
    f.title = by[s][1];
    if (!early) { f.setAttribute('scrolling', 'no'); f.style.height = '78vh'; f.src = '../' + s + '.html?' + Math.floor(Date.now() / 60000); }   // 1분마다 새 주소 — 고친 화면이 바로 보이게
    prog.hidden = false;
    var reveal = function () {
      if (st.shown || st.dead) return; st.shown = true;
      f.classList.add('in'); prog.hidden = true; stage.style.minHeight = '';
      if (old) { var o = old.f; setTimeout(function () { if (o.parentNode) o.parentNode.removeChild(o); }, 200); }
    };
    var sync = function () {
      if (st.dead) return; var d = null; try { d = f.contentDocument; } catch (e) {} if (!d || !d.documentElement) return;
      var h = Math.ceil(Math.max(d.documentElement.getBoundingClientRect().height, d.body ? d.body.getBoundingClientRect().height : 0)); if (h > 40) f.style.height = h + 'px';
    };
    var fit = function () {                               // 겉모습을 입히기 전에 그려져 칸 너비와 어긋난 차트는 칸에 맞춰 다시 잰다
      if (st.dead || !st.skinned) return; var cw = null, d = null; try { cw = f.contentWindow; d = cw.document; } catch (e) {} if (!cw || !d || !cw.Plotly || !cw.Plotly.Plots) return;
      var g = d.querySelectorAll('.js-plotly-plot');
      for (var i = 0; i < g.length; i++) { var fl = g[i]._fullLayout, w = g[i].getBoundingClientRect().width; if (fl && fl.autosize !== false && !(g[i].layout && g[i].layout.width) && w > 60 && Math.abs(fl.width - w) > 2) try { cw.Plotly.Plots.resize(g[i]); } catch (e) {} }
    };
    var tick = function () {
      if (st.dead) return;
      var cw = null, d = null; try { cw = f.contentWindow; d = cw.document; } catch (e) {}
      if (cw && d) {
        if (!cw.__cl) hookWindow(cw); else if (cw.Plotly && !cw.Plotly.__cl) patchPlotly(cw.Plotly, cw);
        if (!st.skinned && d.head && d.body && d.readyState !== 'loading' && cw.location.href !== 'about:blank') {
          st.skinned = true;
          cssP.then(function (css) {
            if (st.dead) return;
            try { skin(st, cw, d, css); } catch (e) {}
            sync(); try { if (cw.ResizeObserver) { st.ro = new cw.ResizeObserver(inRealm(cw, sync)); st.ro.observe(d.documentElement); if (d.body) st.ro.observe(d.body); } } catch (e) {}
            (W.requestAnimationFrame || setTimeout)(reveal);
          });
        }
      }
    };
    var n = 0, fast = function () { if (st.dead) return; tick(); if (!st.skinned && ++n < 600) (W.requestAnimationFrame || setTimeout)(fast); };
    st.rearm = function () {                              // 본문이 스스로 다시 불러와질 때(새로고침 단추 등): 가렸다가 새 문서에 다시 입힌다
      if (st.dead) return; st.skinned = false; st.shown = false; f.classList.remove('in'); prog.hidden = false;
      if (st.mo) try { st.mo.disconnect(); } catch (e) {} if (st.ro) try { st.ro.disconnect(); } catch (e) {} n = 0; fast();
    };
    f.addEventListener('load', function () { tick(); setTimeout(reveal, 1500); });
    if (early) setTimeout(reveal, 4000); else stage.appendChild(f);
    fast();
    var m = 0, slow = setInterval(function () { if (st.dead || ++m > 80) return clearInterval(slow); tick(); sync(); fit(); }, 400);   // 늦게 오는 차트 라이브러리·높이 변화 대비
    if (old && W.scrollY > 0) W.scrollTo(0, 0);                                    // 다른 화면으로 옮기면 맨 위부터
  }
  W.addEventListener('hashchange', function () { show(slug()); });
  show(slug());

  /* ───────── 7. 시세(전체 목록 오른쪽 숫자): 원래 화면들이 쓰는 그 자료 파일에서 ───────── */
  var KEY = 'clear-q-1', TP = null;
  function getJSON(name) { return fetch('../' + name + '?' + Math.floor(Date.now() / 600000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function pct(a, b) { return Math.round((a / b - 1) * 10000) / 100; }
  function lastTwo(a) { var m = a ? a.length : 0; return m >= 2 && a[m - 1] && a[m - 2] ? [a[m - 1], a[m - 2]] : null; }
  function daily(d, key) { var r = d && d.ohlc && d.ohlc[key], m = r ? r.length : 0; return m >= 2 && r[m - 1][4] && r[m - 2][4] ? [r[m - 1][4], r[m - 2][4]] : null; }
  function zone5(v, a, b, c, d) { return v < a ? 0 : v < b ? 1 : v < c ? 2 : v < d ? 3 : 4; }
  function compose(R, prev) {                             // 받은 자료 → 화면 주소별 숫자. 못 받은 것은 앞서 받아 둔 값을 그대로 둔다
    var it = {}, keep = (prev && prev.items) || {}, tq = R.tq;
    var add = function (s, k, pair, dec, self) { if (pair) it[s] = { k: k, p: pair[0], c: pct(pair[0], pair[1]), d: dec, self: self }; else if (keep[s]) it[s] = keep[s]; };
    add('spband', 'S&P 500', tq && tq.spx && lastTwo(tq.spx.chart && tq.spx.chart.idx), 2, 0);
    add('ndx', 'QQQ', tq && tq.qqq && lastTwo(tq.qqq.chart && tq.qqq.chart.idx), 2, 0);
    add('analysis', 'TQQQ', tq && tq.spx && lastTwo(tq.spx.chart && tq.spx.chart.tq), 2, 1);
    add('soxl', 'SOXL', daily(R.so, 'SOXL_1d'), 2, 1); add('mstr', 'MSTR', daily(R.ms, 'MSTR_1d'), 2, 1); add('btc', 'BTC', daily(R.bt, 'BTC_1d'), 0, 1);
    var fg = tq && tq.fg;                                 // 공탐: fg.html 과 같은 값·같은 구간
    if (fg && fg.score != null) it.fg = { k: '공포·탐욕', v: Math.round(fg.score), z: zone5(fg.score, 25, 45, 55, 75), self: 1 }; else if (keep.fg) it.fg = keep.fg;
    var cf = R.cf;                                        // 가상자산 공탐: cfg.html 과 같은 값·같은 구간
    if (cf && cf.v && cf.v.length) { var v = cf.now && cf.now.v != null ? cf.now.v : cf.v[cf.v.length - 1]; it.cfg = { k: '가상자산 공포·탐욕', v: v, z: zone5(v, 20, 40, 60, 80), self: 1 }; } else if (keep.cfg) it.cfg = keep.cfg;
    return { at: Date.now(), ts: tq && tq.updated ? Date.parse(tq.updated) || 0 : (prev && prev.ts) || 0, items: it };
  }
  function drawQ(t) {
    if (!t || !t.items) return; Q = t.items; renderLists();
    var m = t.ts ? Math.max(0, Math.round((Date.now() - t.ts) / 60000)) : null;
    $('#age').textContent = (m == null ? '' : '전체 목록의 시세는 ' + (m < 60 ? m + '분' : Math.round(m / 60) + '시간') + ' 전에 갱신된 자료입니다. ') + '숫자와 계산은 원래 화면 그대로입니다.';
  }
  TP = lget(KEY); if (TP && TP.items && Date.now() - TP.at < 86400000) drawQ(TP); else TP = null;
  function poll() {
    var R = {};
    Promise.all([getJSON('tq.json'), getJSON('cfg_hist.json')]).then(function (a) {
      R.tq = a[0]; R.cf = a[1]; var t1 = compose(R, TP); if (Object.keys(t1.items).length) { TP = t1; drawQ(t1); }
      return new Promise(function (ok) { setTimeout(ok, 2500); });               // 무거운 일봉 파일은 화면이 뜬 뒤에
    }).then(function () { return Promise.all([getJSON('soxl_data.json'), getJSON('mstr_data.json'), getJSON('btc_data.json')]); }).then(function (a) {
      R.so = a[0]; R.ms = a[1]; R.bt = a[2]; var t2 = compose(R, TP); if (Object.keys(t2.items).length) { TP = t2; drawQ(t2); lset(KEY, t2); }
    }).catch(function () {});
  }
  setTimeout(poll, 600); setInterval(function () { if (!D.hidden) poll(); }, 600000);

  /* ───────── 8. 미국 장 상태(전체 목록 위) ───────── */
  // 휴장일·조기 마감(오후 1시)은 뉴욕증권거래소 공지 기준(../neon/neon.js 와 같은 목록). 목록에 없는 해는 주말만 가린다.
  var HOL = '2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 ' +
    '2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 ' +
    '2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25';
  var EARLY = '2026-11-27 2026-12-24 2027-11-26 2028-07-03 2028-11-24', nyFmt = null, mks = $$('[data-mk]');
  try { nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) {}
  function clock() {
    if (!nyFmt) return;
    var o = {}; nyFmt.formatToParts(new Date()).forEach(function (p) { o[p.type] = p.value; });
    var h = +o.hour % 24, sec = h * 3600 + (+o.minute) * 60, key = o.year + '-' + o.month + '-' + o.day;
    var tr = o.weekday !== 'Sat' && o.weekday !== 'Sun' && HOL.indexOf(key) < 0, close = EARLY.indexOf(key) >= 0 ? 46800 : 57600;
    var s = !tr ? '휴장' : sec < 14400 ? '장 마감' : sec < 34200 ? '프리마켓' : sec < close ? '정규장' : sec < 72000 ? '애프터마켓' : '장 마감';
    var state = s === '정규장' ? 'open' : s === '프리마켓' || s === '애프터마켓' ? 'ext' : 'off';
    mks.forEach(function (el) { el.dataset.s = state; el.innerHTML = '<i></i>미국 장 ' + s + ' · 뉴욕 ' + (h < 10 ? '0' : '') + h + ':' + o.minute; });
  }
  clock(); setInterval(clock, 20000);

  /* ───────── 9. 밝은 판·어두운 판 바꾸기 ───────── */
  function setTheme(t) {
    if (t === THEME) return;
    try { localStorage.setItem('clear-theme', t); } catch (e) {}
    location.reload();                                    // 색 지도를 통째로 바꾸므로 새로 그리는 편이 가장 확실하다
  }
  $$('[data-th]').forEach(function (b) { var on = b.dataset.th === THEME; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.addEventListener('click', function () { setTheme(b.dataset.th); }); });
  var fth = $('#f-th'); fth.textContent = THEME === 'dark' ? '밝게 보기' : '어둡게 보기'; fth.addEventListener('click', function () { setTheme(THEME === 'dark' ? 'light' : 'dark'); });
})();
