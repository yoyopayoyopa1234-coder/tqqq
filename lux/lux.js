/* 럭스(lux) 화면 — 원래 화면(../<주소>.html)을 같은 주소의 iframe 으로 불러와 '신문 경제면'처럼 다시 입힌다.
   · 글꼴·여백·선: page.css 를 본문에 넣는다.
   · 색: 원래 화면이 쓰는 색(스타일 묶음, 요소에 직접 적힌 색, 차트)을 전부 tone() 한 군데로 통과시켜 다시 칠한다.
         야간판(dark) = 채도를 낮추고 회색을 따뜻하게, 조간판(light) = 밝기를 뒤집어 종이 위 잉크로.
         색상(빨강·파랑·초록…)은 그대로 두므로 본문 설명("빨강은 오름")과 어긋나지 않는다.
   · 숫자·계산·자료는 원래 화면 것 그대로. */
(function () {
  'use strict';
  var D = document, W = window, $ = function (s) { return D.querySelector(s); };
  var root = D.documentElement, THEME = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  var RM = W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ───────── 1. 색: tone() ───────── */
  function s2l(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function l2s(c) { c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(c * 255))); }
  function toLCH(r, g, b) {
    r = s2l(r); g = s2l(g); b = s2l(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    var L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.sqrt(A * A + B * B), Math.atan2(B, A)];
  }
  function toRGB(L, C, h) {
    var A = C * Math.cos(h), B = C * Math.sin(h);
    var l = L + 0.3963377774 * A + 0.2158037573 * B, m = L - 0.1055613458 * A - 0.0638541728 * B, s = L - 0.0894841775 * A - 1.291485548 * B;
    l = l * l * l; m = m * m * m; s = s * s * s;
    return [l2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), l2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), l2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
  }
  var NAMED = { white: [255, 255, 255], black: [0, 0, 0], gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], lightgray: [211, 211, 211], lightgrey: [211, 211, 211], darkgray: [169, 169, 169], darkgrey: [169, 169, 169], dimgray: [105, 105, 105],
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
  /* 밝기 지도(원래 밝기 → 새 밝기, OKLCH 의 L). 원래 화면의 기준값: 바탕 0.18 · 칸 0.22 · 줄 0.29 · 흐린 글자 0.66 · 글자 0.93 */
  var TONE = {
    dark: {  // 야간판: 검정 종이. 가장 어두운 회색은 검정으로 가라앉히고, 흰색은 상아색으로
      nL: [[0, 0], [0.19, 0], [0.24, 0.13], [0.3, 0.25], [0.5, 0.47], [0.68, 0.66], [0.86, 0.83], [1, 0.925]], nC: 0.016, nH: 1.5,
      cL: [[0, 0], [0.3, 0.3], [0.45, 0.56], [0.6, 0.67], [0.8, 0.8], [1, 0.88]], cK: 0.7, cMax: 0.118
    },
    light: { // 조간판: 밝기를 뒤집는다(어두운 바탕 → 종이, 밝은 글자 → 잉크)
      nL: [[0, 1], [0.19, 0.972], [0.23, 0.94], [0.3, 0.855], [0.45, 0.7], [0.66, 0.5], [0.85, 0.33], [0.93, 0.215], [1, 0.16]], nC: 0.008, nH: 1.4,
      cL: [[0, 0.97], [0.2, 0.93], [0.35, 0.82], [0.5, 0.63], [0.62, 0.53], [0.8, 0.43], [0.92, 0.35], [1, 0.3]], cK: 0.9, cMax: 0.15
    }
  };
  var T = TONE[THEME], memo = {};
  function tone(str) {                                    // 색 문자열 하나 → 다시 칠한 색. 색이 아니면 그대로
    var hit = memo[str]; if (hit !== undefined) return hit;
    var c = parse(str), out = str;
    if (c && c[3] > 0) {
      var q = toLCH(c[0], c[1], c[2]), L = q[0], C = q[1], rgb;
      if (C < 0.034) { var nl = curve(L, T.nL); rgb = toRGB(nl, T.nC * Math.min(1, nl * 3, (1.02 - nl) * 6), T.nH); }
      else rgb = toRGB(curve(L, T.cL), Math.min(C * T.cK, T.cMax), q[2]);
      out = c[3] >= 0.999 ? 'rgb(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ')' : 'rgba(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ', ' + (Math.round(c[3] * 1000) / 1000) + ')';
    }
    memo[str] = out; return out;
  }
  var CRE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\([^()]*\)|hsla?\([^()]*\)/gi, CRE1 = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i;
  function toneDecl(t) { return t.replace(CRE, tone); }
  function toneCss(css) {                                 // 스타일 묶음 글: 중괄호 안(선언)에 있는 색만 바꾼다(#아이디 선택자는 건드리지 않음)
    var p = css.split(/([{}])/), out = '';
    for (var i = 0; i < p.length; i += 2) out += (p[i + 1] === '}' ? toneDecl(p[i]) : p[i]) + (p[i + 1] || '');
    return out;
  }
  /* 종이·잉크(껍데기와 본문이 함께 쓰는 값) */
  var K = THEME === 'light'
    ? { paper: '#f2f0eb', ink: '#191813', ink2: '#3b392f', mut: '#716d63', grid: 'rgba(25,24,19,.10)', gridx: 'rgba(25,24,19,.05)', zero: 'rgba(25,24,19,.28)', hover: '#fbfaf7' }
    : { paper: '#000000', ink: '#ebe6da', ink2: '#c9c4b8', mut: '#928c80', grid: 'rgba(235,230,218,.10)', gridx: 'rgba(235,230,218,.05)', zero: 'rgba(235,230,218,.26)', hover: '#141311' };
  var SANS = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
  root.style.setProperty('--up', tone('#089981')); root.style.setProperty('--dn', tone('#f23645'));

  /* ───────── 2. 차트(Plotly): 그리기 직전에 색·글꼴·격자를 집안 양식으로 ───────── */
  var CK = /color|colorway|^colorscale$/i, AX = /^[xy]axis\d*$/;
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(cw, o) { var n = new cw.Object(); if (o) for (var k in o) if (own(o, k)) n[k] = o[k]; return n; }
  function toneFig(cw, v, key) {                          // 바뀐 곳만 새로 만들어 돌려준다(원본·자료 배열은 그대로)
    if (typeof v === 'string') return key && CK.test(key) ? tone(v) : v;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      if (!v.length) return v;
      var colorish = key && CK.test(key), f = v[0];
      if (!colorish && (f === null || typeof f !== 'object')) return v;          // x·y·값 배열
      if (colorish && typeof f === 'number' && v.length > 2) return v;            // 숫자로 준 색(색띠에 매김)
      var out = null;
      for (var i = 0; i < v.length; i++) { var n = toneFig(cw, v[i], key); if (n !== v[i]) { if (!out) { out = new cw.Array(v.length); for (var j = 0; j < v.length; j++) out[j] = v[j]; } out[i] = n; } }
      return out || v;
    }
    if (v.nodeType || (W.ArrayBuffer && ArrayBuffer.isView && ArrayBuffer.isView(v)) || Object.prototype.toString.call(v) !== '[object Object]') return v;
    var o = null;
    for (var k in v) { if (!own(v, k)) continue; var n2 = toneFig(cw, v[k], k); if (n2 !== v[k]) { if (!o) o = copy(cw, v); o[k] = n2; } }
    return o || v;
  }
  function fixLayout(cw, L0) {
    if (L0 && L0._lx) return L0;
    var L = toneFig(cw, L0 || new cw.Object(), null); if (L === L0 || !L) L = copy(cw, L0);
    L.paper_bgcolor = 'rgba(0,0,0,0)'; L.plot_bgcolor = 'rgba(0,0,0,0)';
    var font = copy(cw, L.font); font.family = SANS; font.color = K.mut; L.font = font;
    for (var k in L) if (own(L, k) && AX.test(k) && L[k] && typeof L[k] === 'object') {
      var a = copy(cw, L[k]); a.gridcolor = k.charAt(0) === 'x' ? K.gridx : K.grid; a.zerolinecolor = K.zero; a.linecolor = K.zero; a.tickcolor = K.zero; a.griddash = 'dot'; a.showline = false; a.ticks = '';
      if (a.spikecolor) a.spikecolor = K.mut; L[k] = a;
    }
    var hl = copy(cw, L.hoverlabel); hl.bgcolor = K.hover; hl.bordercolor = K.zero; var hf = copy(cw, hl.font); hf.family = SANS; hf.color = K.ink; hl.font = hf; L.hoverlabel = hl;
    if (!L.colorway) L.colorway = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'].map(tone);
    L._lx = 1; return L;
  }
  function slim(w) { return Math.round((1 + (w - 1) * 0.6) * 10) / 10; }
  function thin(cw, side, def) {
    var o = copy(cw, side), ln = copy(cw, o.line); if (!ln.color) ln.color = tone(def); if (!(ln.width <= 1)) ln.width = 1; o.line = ln; return o;
  }
  function fixData(cw, data) {
    if (!Array.isArray(data)) return data;
    var out = new cw.Array(data.length);
    for (var i = 0; i < data.length; i++) {
      var t = data[i]; if (t && t._lx) { out[i] = t; continue; }
      var n = toneFig(cw, t, null); if (n === t) n = copy(cw, t);
      if (n && (n.type === 'candlestick' || n.type === 'ohlc')) {                 // 봉: 색을 안 줬으면 기본색도 같은 양식으로, 테두리는 가늘게
        n.increasing = thin(cw, n.increasing, '#3D9970'); n.decreasing = thin(cw, n.decreasing, '#FF4136');
      } else if (n && n.line && typeof n.line.width === 'number' && n.line.width > 1.6) { var ln = copy(cw, n.line); ln.width = slim(ln.width); n.line = ln; }   // 굵은 선은 조금 가늘게
      if (n) n._lx = 1; out[i] = n;
    }
    return out;
  }
  function flat(cw, a) {                                  // relayout·restyle 에 주는 바꿀 값 묶음
    if (!a || typeof a !== 'object' || Array.isArray(a)) return a;
    var o = null;
    for (var k in a) { if (!own(a, k)) continue; var last = k.slice(k.lastIndexOf('.') + 1), n = toneFig(cw, a[k], CK.test(last) ? last : null); if (n !== a[k]) { if (!o) o = copy(cw, a); o[k] = n; } }
    return o || a;
  }
  function patchPlotly(P, cw) {
    if (!P || P.__lux || typeof P.react !== 'function') return;
    try { P.__lux = 1; } catch (e) { return; }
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
        try { if (typeof a === 'string') { if (CK.test(a.slice(a.lastIndexOf('.') + 1))) b = toneFig(cw, b, 'color'); } else a = flat(cw, a); } catch (e) {}
        return orig.call(P, gd, a, b, c);
      };
    });
    if (typeof P.update === 'function') { var up = P.update; P.update = function (gd, a, b, c) { try { a = flat(cw, a); b = flat(cw, b); } catch (e) {} return up.call(P, gd, a, b, c); }; }
    try {                                                 // 이미 그려진 차트가 있으면(늦게 끼어든 경우) 다시 그린다
      var done = cw.document.querySelectorAll('.js-plotly-plot');
      for (var i = 0; i < done.length; i++) { var gd = done[i]; if (gd.data && !(gd.layout && gd.layout._lx)) { W.__luxLate = (W.__luxLate || 0) + 1; P.react(gd, gd.data, gd.layout); } }
    } catch (e) {}
  }
  function hookWindow(cw) {                               // 본문 창에 '차트 라이브러리가 들어오는 순간'을 잡는 덫을 놓는다
    try { cw.__lux = 1; } catch (e) { return; }
    var cur = cw.Plotly; if (cur) { patchPlotly(cur, cw); return; }
    try {
      Object.defineProperty(cw, 'Plotly', { configurable: true, enumerable: true, get: function () { return cur; }, set: function (v) { cur = v; try { patchPlotly(v, cw); } catch (e) {} } });
    } catch (e) {}
  }

  /* ───────── 3. 본문에 입히기: 스타일 묶음·직접 적힌 색 다시 칠하기 ───────── */
  var cssP = fetch('page.css?v=3').then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; });
  var FONT_CSS = ['https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css', 'https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@300;400;500&display=swap'];
  var REC = new WeakMap();
  function inPlot(el) { return el.namespaceURI === 'http://www.w3.org/2000/svg' || (el.closest && el.closest('.js-plotly-plot')); }
  function toneEl(el) {                                   // 요소에 직접 적힌 색. 이미 바꿔 둔 값은 건너뛴다(같은 값을 두 번 뒤집지 않게)
    var st = el.style; if (!st || !st.length) return;
    var names = [], i, rec = REC.get(el);
    for (i = 0; i < st.length; i++) names.push(st[i]);
    for (i = 0; i < names.length; i++) {
      var p = names[i], v = st.getPropertyValue(p); if (!v || (rec && rec[p] === v) || !CRE1.test(v)) continue;
      var nv = toneDecl(v); if (nv !== v) st.setProperty(p, nv, st.getPropertyPriority(p));
      if (!rec) { rec = {}; REC.set(el, rec); } rec[p] = st.getPropertyValue(p);
    }
  }
  function toneStyleEl(s) {
    if (s.__lx || s.hasAttribute('data-lux') || /^plotly/i.test(s.id || '')) return;
    s.__lx = 1; var t = s.textContent; if (t && CRE1.test(t)) s.textContent = toneCss(t);
  }
  function skin(st, cw, d, css) {
    d.documentElement.setAttribute('data-lux', THEME);
    FONT_CSS.forEach(function (u) { var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = u; l.media = 'print'; l.setAttribute('data-lux', ''); l.onload = function () { l.media = 'all'; }; d.head.appendChild(l); });
    var el = d.createElement('style'); el.setAttribute('data-lux', ''); el.textContent = css; d.head.appendChild(el);
    var i, list = d.querySelectorAll('style'); for (i = 0; i < list.length; i++) toneStyleEl(list[i]);
    list = d.querySelectorAll('[style]'); for (i = 0; i < list.length; i++) if (!inPlot(list[i])) toneEl(list[i]);
    if (cw.MutationObserver) {
      st.mo = new cw.MutationObserver(function (recs) {
        var seen = new Set(), i, j, k, r, n, q;
        for (i = 0; i < recs.length; i++) {
          r = recs[i];
          if (r.type === 'attributes') { n = r.target; if (!seen.has(n)) { seen.add(n); if (!inPlot(n)) toneEl(n); } continue; }
          for (j = 0; j < r.addedNodes.length; j++) {
            n = r.addedNodes[j]; if (n.nodeType !== 1 || seen.has(n)) continue; seen.add(n);
            if (n.tagName === 'STYLE') { toneStyleEl(n); continue; }
            if (inPlot(n)) continue;
            if (n.hasAttribute('style')) toneEl(n);
            q = n.querySelectorAll('[style]'); for (k = 0; k < q.length; k++) if (!seen.has(q[k])) { seen.add(q[k]); if (!inPlot(q[k])) toneEl(q[k]); }
          }
        }
      });
      st.mo.observe(d.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
    }
    cw.addEventListener('pagehide', function () { if (st.rearm) st.rearm(); });
    d.addEventListener('click', function (e) {             // 본문 안에서 다른 화면으로 가는 링크는 이 화면 안에서 연다
      var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
      var m = /^([a-z0-9]+)\.html$/.exec(a.getAttribute('href') || ''); if (m && by[m[1]]) { e.preventDefault(); location.hash = m[1]; }
    });
  }

  /* ───────── 4. 화면 목록·주소 ───────── */
  var G = [['stk', '종목'], ['sig', '신호'], ['mood', '심리'], ['more', '더보기']];
  var P = [['analysis', 'TQQQ', 'stk'], ['soxl', 'SOXL', 'stk'], ['ndx', 'NDX', 'stk'], ['mstr', 'MSTR', 'stk'], ['btc', 'BTC', 'stk'], ['disp', '이격도', 'stk'], ['tax', '절세', 'stk'], ['realty', '부동산', 'stk'],
    ['spband', 'S&P 반반형 진입탈출선', 'sig'], ['vol', '변동성형', 'sig'],
    ['fedwatch', 'FedWatch', 'mood'], ['news', '뉴스', 'mood'], ['fg', '공탐', 'mood'],
    ['cfg', '가상자산 공탐', 'more'], ['banban', '반반형', 'more'], ['simple', '간단지표', 'more'], ['board', 'TQQQ 신호판', 'more'], ['limits', '매매법 한계', 'more'], ['quotes', '명언', 'more']];
  var HOME = 'analysis', by = {}; P.forEach(function (p) { by[p[0]] = p; });
  var slug = function () { var s = location.hash.replace(/^#/, ''); if (s === 'qqq') s = 'ndx'; return by[s] ? s : HOME; };   // QQQ 화면은 없앴다 — 옛 주소는 같은 지수를 다루는 NDX 로
  var pagesEl = $('#pages'), groupsEl = $('#groups'), stage = $('#stage'), loadEl = $('#load');
  var curG = null;
  function nav(s) {
    var g = by[s][2], gi = 0;
    if (!groupsEl.firstChild) groupsEl.innerHTML = G.map(function (x) { return '<button type="button" data-g="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '<i class="ind" aria-hidden="true"></i>';
    [].forEach.call(groupsEl.querySelectorAll('button'), function (b, i) { var on = b.dataset.g === g; b.classList.toggle('on', on); if (on) { gi = i; b.setAttribute('aria-current', 'true'); } else b.removeAttribute('aria-current'); });
    groupsEl.style.setProperty('--i', gi);
    var fresh = g !== curG;
    if (fresh) {
      curG = g;
      pagesEl.innerHTML = '<div class="pages-in">' + P.filter(function (p) { return p[2] === g; }).map(function (p) { return '<a href="#' + p[0] + '" data-s="' + p[0] + '">' + p[1] + '</a>'; }).join('') + '<i class="ind" aria-hidden="true"></i></div>';
    }
    var on = null; [].forEach.call(pagesEl.querySelectorAll('a'), function (a) { var o = a.dataset.s === s; a.classList.toggle('on', o); if (o) { on = a; a.setAttribute('aria-current', 'page'); } else a.removeAttribute('aria-current'); });
    var ind = pagesEl.querySelector('.ind'), box = pagesEl.querySelector('.pages-in');
    if (on && ind) {
      if (fresh) ind.style.transition = 'none';
      ind.style.width = on.offsetWidth + 'px'; ind.style.transform = 'translateX(' + on.offsetLeft + 'px)';
      if (fresh) { void ind.offsetWidth; ind.style.transition = ''; } var x = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2; if (box.scrollTo) box.scrollTo({ left: Math.max(0, x), behavior: RM ? 'auto' : 'smooth' }); else box.scrollLeft = Math.max(0, x);
    }
    D.title = by[s][1] + ' · TQQQ 저널';
    $('#f-orig').href = '../' + s + '.html'; $('#f-neon').href = '../neon/#' + s; $('#f-dash').href = '../dash/#' + s; $('#f-pulse').href = '../pulse/#' + s;
  }
  groupsEl.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var first = P.filter(function (p) { return p[2] === b.dataset.g; })[0]; if (first) location.hash = first[0];
  });

  /* ───────── 5. 화면 불러오기 ───────── */
  var cur = null, live = null;
  function show(s, force) {
    if (s === cur && !force) return; cur = s; nav(s);
    var old = live, f = D.createElement('iframe'), st = { f: f, dead: false, doc: null, skinned: false, shown: false, mo: null, ro: null };
    live = st;
    if (old) { old.dead = true; if (old.mo) try { old.mo.disconnect(); } catch (e) {} if (old.ro) try { old.ro.disconnect(); } catch (e) {} stage.style.minHeight = old.f.offsetHeight + 'px'; old.f.classList.add('out'); }
    f.title = by[s][1]; f.setAttribute('scrolling', 'no'); f.style.height = '70vh';
    f.src = '../' + s + '.html?' + Math.floor(Date.now() / 60000);               // 1분마다 새 주소 — 고친 화면이 바로 보이게
    loadEl.hidden = false;
    var reveal = function () {
      if (st.shown || st.dead) return; st.shown = true;
      f.classList.add('in'); loadEl.hidden = true; stage.style.minHeight = '';
      if (old) { var o = old.f; setTimeout(function () { if (o.parentNode) o.parentNode.removeChild(o); }, 240); }
    };
    var sync = function () {
      if (st.dead) return; var d = null; try { d = f.contentDocument; } catch (e) {} if (!d || !d.documentElement) return;
      var h = Math.ceil(Math.max(d.documentElement.getBoundingClientRect().height, d.body ? d.body.getBoundingClientRect().height : 0)); if (h > 40) f.style.height = h + 'px';
    };
    var tick = function () {
      if (st.dead) return;
      var cw = null, d = null; try { cw = f.contentWindow; d = cw.document; } catch (e) {}
      if (cw && d) {
        if (!cw.__lux) hookWindow(cw); else if (cw.Plotly && !cw.Plotly.__lux) patchPlotly(cw.Plotly, cw);
        if (!st.skinned && d.head && d.body && d.readyState !== 'loading' && cw.location.href !== 'about:blank') {
          st.skinned = true;
          cssP.then(function (css) {
            if (st.dead) return;
            try { skin(st, cw, d, css); } catch (e) {}
            sync(); try { if (cw.ResizeObserver) { st.ro = new cw.ResizeObserver(sync); st.ro.observe(d.documentElement); if (d.body) st.ro.observe(d.body); } } catch (e) {}
            (W.requestAnimationFrame || setTimeout)(reveal);
          });
        }
      }
    };
    var n = 0, fast = function () { if (st.dead) return; tick(); if (!st.skinned && ++n < 600) (W.requestAnimationFrame || setTimeout)(fast); };
    st.rearm = function () {                              // 본문이 스스로 다시 불러와질 때: 가렸다가 새 문서에 다시 입힌다
      if (st.dead) return; st.skinned = false; st.shown = false; f.classList.remove('in'); loadEl.hidden = false;
      if (st.mo) try { st.mo.disconnect(); } catch (e) {} if (st.ro) try { st.ro.disconnect(); } catch (e) {} n = 0; fast();
    };
    f.addEventListener('load', function () { tick(); setTimeout(reveal, 1500); });
    stage.appendChild(f); fast();
    var m = 0, slow = setInterval(function () { if (st.dead || ++m > 80) return clearInterval(slow); tick(); sync(); }, 400);   // 늦게 오는 차트 라이브러리·높이 변화 대비
    var y = stage.getBoundingClientRect().top + W.scrollY - pagesEl.offsetHeight; if (W.scrollY > y) W.scrollTo(0, y);   // 내려가 있던 중이면 탭 줄 바로 아래부터 보이게
  }
  W.addEventListener('hashchange', function () { show(slug()); });
  W.addEventListener('resize', function () { if (cur) nav(cur); });
  if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { if (cur) nav(cur); });   // 글꼴이 들어오면 탭 밑줄 위치를 다시 잰다
  show(slug());

  /* ───────── 6. 시세표(맨 위 줄): 원래 화면들이 쓰는 그 자료 파일에서 ───────── */
  var tape = $('#tape'), KEY = 'lux-tape-1';
  function getJSON(name) { return fetch('../' + name + '?' + Math.floor(Date.now() / 600000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function pct(a, b) { return Math.round((a / b - 1) * 10000) / 100; }
  function lastTwo(a) { var m = a ? a.length : 0; return m >= 2 && a[m - 1] && a[m - 2] ? [a[m - 1], a[m - 2]] : null; }
  function daily(d, key) { var r = d && d.ohlc && d.ohlc[key], m = r ? r.length : 0; return m >= 2 && r[m - 1][4] && r[m - 2][4] ? [r[m - 1][4], r[m - 2][4]] : null; }
  var ZCOL = ['#f23645', '#f0a030', '#c9cfd8', '#8be37a', '#5ad445'], ZKR = ['극단적 공포', '공포', '중립', '탐욕', '극단적 탐욕'];
  function zone5(v, a, b, c, d) { return v < a ? 0 : v < b ? 1 : v < c ? 2 : v < d ? 3 : 4; }
  function compose(R, prev) {
    var it = [], keep = {}, tq = R.tq, add = function (k, s, pair, dec) { if (pair) it.push({ k: k, s: s, p: pair[0], c: pct(pair[0], pair[1]), d: dec }); else if (keep[k]) it.push(keep[k]); };
    if (prev && prev.items) prev.items.forEach(function (i) { keep[i.k] = i; });
    add('S&P 500', 'spband', tq && tq.spx && lastTwo(tq.spx.chart && tq.spx.chart.idx), 2);
    add('QQQ', 'ndx', tq && tq.qqq && lastTwo(tq.qqq.chart && tq.qqq.chart.idx), 2);
    add('TQQQ', 'analysis', tq && tq.spx && lastTwo(tq.spx.chart && tq.spx.chart.tq), 2);
    add('SOXL', 'soxl', daily(R.so, 'SOXL_1d'), 2); add('MSTR', 'mstr', daily(R.ms, 'MSTR_1d'), 2); add('BTC', 'btc', daily(R.bt, 'BTC_1d'), 0);
    var fg = tq && tq.fg;
    if (fg && fg.score != null) it.push({ k: '공포·탐욕', s: 'fg', v: Math.round(fg.score), z: zone5(fg.score, 25, 45, 55, 75) }); else if (keep['공포·탐욕']) it.push(keep['공포·탐욕']);
    var cf = R.cf; if (cf && cf.v && cf.v.length) { var v = cf.now && cf.now.v != null ? cf.now.v : cf.v[cf.v.length - 1]; it.push({ k: '가상자산 공포·탐욕', s: 'cfg', v: v, z: zone5(v, 20, 40, 60, 80) }); } else if (keep['가상자산 공포·탐욕']) it.push(keep['가상자산 공포·탐욕']);
    var date = tq && tq.spx && tq.spx.date, fin = !(R.sc && R.sc.data && R.sc.data.bar_final === false);
    return { at: Date.now(), ts: tq && tq.updated ? Date.parse(tq.updated) || 0 : (prev && prev.ts) || 0, note: date ? (+date.slice(5, 7)) + '월 ' + (+date.slice(8, 10)) + '일 ' + (fin ? '종가' : '장중') : (prev && prev.note) || '', items: it };
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function drawTape(t) {
    if (!t || !t.items || !t.items.length) return;
    tape.innerHTML = t.items.map(function (i) {
      var body = i.v != null
        ? '<b>' + i.v + '</b><i style="color:' + tone(ZCOL[i.z]) + '">' + ZKR[i.z] + '</i>'
        : '<b>' + Number(i.p).toLocaleString('en-US', { minimumFractionDigits: i.d, maximumFractionDigits: i.d }) + '</b><i class="' + (i.c > 0 ? 'up' : i.c < 0 ? 'dn' : '') + '">' + (i.c > 0 ? '+' : i.c < 0 ? '\u2212' : '') + Math.abs(i.c).toFixed(2) + '%</i>';
      return '<a class="q" role="listitem" href="#' + i.s + '"><small>' + esc(i.k) + '</small>' + body + '</a>';
    }).join('') + (t.note ? '<span class="q note" role="listitem"><small>기준</small><em>' + esc(t.note) + '</em></span>' : '');
    var m = t.ts ? Math.max(0, Math.round((Date.now() - t.ts) / 60000)) : null;
    $('#age').textContent = (m == null ? '' : '시세 자료는 ' + (m < 60 ? m + '분' : Math.round(m / 60) + '시간') + ' 전에 갱신됐습니다. ') + '숫자와 계산은 원래 화면 그대로입니다.';
  }
  var TP = null; try { TP = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (TP && Date.now() - TP.at < 86400000) drawTape(TP); else TP = null;
  function pollTape() {
    var R = {};
    Promise.all([getJSON('tq.json'), getJSON('cfg_hist.json'), getJSON('simple_check.json')]).then(function (a) {
      R.tq = a[0]; R.cf = a[1]; R.sc = a[2]; var t1 = compose(R, TP); if (t1.items.length) { TP = t1; drawTape(t1); }
      return new Promise(function (ok) { setTimeout(ok, 1200); });               // 무거운 일봉 파일은 화면이 뜬 뒤에
    }).then(function () { return Promise.all([getJSON('soxl_data.json'), getJSON('mstr_data.json'), getJSON('btc_data.json')]); }).then(function (a) {
      R.so = a[0]; R.ms = a[1]; R.bt = a[2]; var t2 = compose(R, TP); if (t2.items.length) { TP = t2; drawTape(t2); try { localStorage.setItem(KEY, JSON.stringify(t2)); } catch (e) {} }
    }).catch(function () {});
  }
  pollTape(); setInterval(function () { if (!D.hidden) pollTape(); }, 600000);

  /* ───────── 7. 날짜 줄: 오늘 날짜, 뉴욕 시각과 장 상태 ───────── */
  // 휴장일·조기 마감(오후 1시)은 뉴욕증권거래소 공지 기준(../neon/neon.js 와 같은 목록). 목록에 없는 해는 주말만 가린다.
  var HOL = '2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 ' +
    '2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 ' +
    '2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25';
  var EARLY = '2026-11-27 2026-12-24 2027-11-26 2028-07-03 2028-11-24', nyFmt = null;
  try { nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) {}
  function clock() {
    var now = new Date();
    try { $('#dl-date').textContent = now.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }); } catch (e) {}
    if (!nyFmt) return;
    var o = {}; nyFmt.formatToParts(now).forEach(function (p) { o[p.type] = p.value; });
    var h = +o.hour % 24, sec = h * 3600 + (+o.minute) * 60, key = o.year + '-' + o.month + '-' + o.day;
    var tr = o.weekday !== 'Sat' && o.weekday !== 'Sun' && HOL.indexOf(key) < 0, close = EARLY.indexOf(key) >= 0 ? 46800 : 57600;
    var s = !tr ? '휴장' : sec < 14400 ? '장 마감' : sec < 34200 ? '프리마켓' : sec < close ? '정규장' : sec < 72000 ? '애프터마켓' : '장 마감';
    $('#dl-mk').textContent = '뉴욕 ' + (h < 10 ? '0' : '') + h + ':' + o.minute + ' ' + s;
  }
  clock(); setInterval(clock, 20000);

  /* ───────── 8. 조간판·야간판 바꾸기 ───────── */
  var tgl = $('#tgl');
  function label() { tgl.setAttribute('aria-label', THEME === 'dark' ? '밝은 화면(조간판)으로 바꾸기' : '어두운 화면(야간판)으로 바꾸기'); tgl.title = THEME === 'dark' ? '밝게 보기' : '어둡게 보기'; }
  label();
  tgl.addEventListener('click', function () {
    try { localStorage.setItem('lux-theme', THEME === 'dark' ? 'light' : 'dark'); } catch (e) {}
    location.reload();                                    // 색 지도를 통째로 바꾸므로 새로 그리는 편이 가장 확실하다
  });
})();
