/* show.js — '불꽃쇼' 화면의 껍데기.
   원래 화면(../*.html)을 같은 주소의 iframe 으로 불러와 옷(page.css)을 입히고, 그 뒤에 자료로 움직이는 하늘(sky.js)을 띄운다.
     · 드론 숫자 = 그 화면의 핵심 값(FedWatch: 인상 확률 / 종목: 오늘 등락 / 공탐: 지수)
     · 도시의 탑 = FedWatch 는 회의별 목표금리 구간 확률, 나머지는 최근 42거래일 종가
     · 불꽃      = FedWatch 는 100발 가운데 확률만큼의 색, 나머지는 하루에 한 발(크기 = 그날 등락 폭)
   숫자·계산·자료는 원래 화면의 것 그대로이고 여기서 새로 계산하지 않는다. */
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
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  /* ───────── 1. 화면 목록과 묶음 ───────── */
  var GROUPS = [{ id: 'stk', t: '종목' }, { id: 'sig', t: '신호' }, { id: 'mood', t: '심리' }, { id: 'more', t: '더보기' }];
  // [주소, 이름, 묶음, 이 화면의 색] — 이름·순서는 원래 화면의 메뉴를 읽어 그때그때 맞춘다
  var DEF = [['vol', '변동성형', 'sig', '#ffd24a'], ['soxl', 'SOXL', 'stk', '#4fb8ff'], ['analysis', 'TQQQ', 'stk', '#ffc94d'], ['ndx', 'NDX', 'stk', '#7fa8ff'], ['mstr', 'MSTR', 'stk', '#ff9a3d'],
    ['disp', '이격도', 'stk', '#ff7fb0'], ['btc', 'BTC', 'stk', '#ffb02e'], ['fg', '공탐', 'mood', '#9dff7a'], ['cfg', '가상자산 공탐', 'more', '#ffd24a'], ['fedwatch', 'FedWatch', 'mood', '#ff9a2e'], ['news', '뉴스', 'mood', '#7ff0ff'],
    ['banban', '반반형', 'more', '#8df0a0'], ['simple', '간단지표', 'more', '#ffd24a'], ['board', 'TQQQ 신호판', 'more', '#d59bff'], ['limits', '매매법 한계', 'more', '#ff8fa3'], ['quotes', '명언', 'more', '#ffe08a'], ['tax', '절세', 'stk', '#5fd8ff'], ['realty', '부동산', 'stk', '#ffa97a']];
  var META = {}; DEF.forEach(function (p) { META[p[0]] = { g: p[2], c: p[3] }; });
  var GONE = { qqq: 'ndx' };                           // 없앤 화면 → 옛 주소나 시세 칸으로 들어오면 대신 여는 화면 (QQQ 화면은 없앴다 — 같은 지수를 다루는 NDX 로)
  function alias(s) { return Object.prototype.hasOwnProperty.call(GONE, s) ? GONE[s] : s; }
  var HOME = 'analysis', PAGES = [];
  function setPages(list) { PAGES = list.filter(function (p) { return alias(p[0]) === p[0]; }).map(function (p) { var m = META[p[0]] || { g: 'more', c: '#ffcf5a' }; return { s: p[0], t: p[1], g: m.g, c: m.c }; }); }
  function page(s) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].s === s) return PAGES[i]; return null; }
  function idx(s) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].s === s) return i; return -1; }
  var savedNav = lget('sw-nav-v1');
  savedNav = savedNav && savedNav.filter(function (p) { return p[0] !== 'spband'; });   // 없앤 화면
  setPages(savedNav && savedNav.length ? savedNav : DEF.map(function (p) { return [p[0], p[1]]; }));
  var lastOf = lget('sw-last-v1') || {};
  function accOf(s) { var p = page(alias(s)); return p ? p.c : '#ffcf5a'; }

  /* ───────── 2. 불꽃 색: 뜻이 같은 색끼리 묶어 두고 한 발마다 골라 쓴다 ───────── */
  var FIRE = {
    hike: ['#ff9a2e', '#ffc53d', '#ff6a1f', '#ff3d2e', '#ff4f7b'], hold: ['#c3d3ff', '#e3eaff', '#a8bfff'], cut: ['#3fa9ff', '#46d6ff', '#7f8cff'],
    up: ['#2ef29a', '#9dff5a', '#2ee6d6'], dn: ['#ff3d4f', '#ff5a8a', '#ff6a2e'], gold: ['#ffc53d', '#ffe08a', '#ff9a2e'],
    z0: ['#ff3350', '#ff5a6e'], z1: ['#ff9a2e', '#ffb84d'], z2: ['#e6ecff', '#cfdcff'], z3: ['#b6ff6a', '#8dff9a'], z4: ['#2ef27a', '#5affb0']
  };
  var UPC = '#2ef29a', DNC = '#ff4560';

  /* ───────── 3. 본문에 입힐 옷(page.css)을 미리 받아 둔다 ───────── */
  var CSS = '';
  var cssP = fetch('page.css?v=2').then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; })
    .then(function (t) { CSS = t.replace(/url\(fonts\//g, 'url(' + new URL('fonts/', location.href).href); });

  /* ───────── 4. 길 찾기: 주소 끝의 #이름 이 곧 화면 ───────── */
  var BASE = new URL('../', location.href), stage = $('#stage'), fuse = $('#fuse'), CUR = null, scrollOf = {}, byUser = false;
  function slugFromHash() { var m = /^#\/?([a-z0-9_-]{1,40})(?:\.html)?$/i.exec(location.hash), s = m ? m[1].toLowerCase() : HOME; return s === 'index' ? HOME : alias(s); }
  function toTop() { W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); }
  function go(s) { if (!s) return; s = alias(s); byUser = true; if (CUR && CUR.slug === s) { toTop(); byUser = false; return; } location.hash = s; }
  W.addEventListener('hashchange', function () { route(slugFromHash(), false); });

  function route(s, first, force) {
    if (CUR && CUR.slug === s && !CUR.failed && !force) { byUser = false; return; }
    var old = CUR; if (old) scrollOf[old.slug] = W.scrollY;
    var boot = first && W.__sw && W.__sw.slug === s ? W.__sw.f : null;
    var st = CUR = { slug: s, prev: old, h: 0, veiled: [], shown: false, ready: false, restore: force ? W.scrollY : byUser || first ? 0 : (scrollOf[s] || 0) };
    if (first && W.__sw && !boot) W.__sw.f.remove();
    st.f = boot || makeFrame(s);
    if (old && old.failed) old = st.prev = null;
    if (old) { old.dead = true; old.f.classList.add('out'); setTimeout(function () { old.f.remove(); old.gone = true; maybeShow(st); }, RM ? 0 : 170); }
    $('#fail').hidden = true; stage.dataset.s = 'load'; burn(true);
    root.style.setProperty('--acc', accOf(s)); renderNav(); foot(s); heroFor(s, !force);
    var p = page(s); if (p) { lastOf[p.g] = s; lset('sw-last-v1', lastOf); }
    if (!first && (byUser || !st.restore)) W.scrollTo(0, 0);
    byUser = false; tabsShow();
    cssP.then(function () { watch(st); });
    setTimeout(function () { if (st === CUR && !st.shown && st.doc) { st.ready = true; maybeShow(st); } }, 4500);   // 너무 오래 걸리면 있는 대로 보여 줌
  }
  function makeFrame(s) {
    var f = D.createElement('iframe'); f.className = 'pg wait'; f.setAttribute('scrolling', 'no'); f.title = '본문'; f.src = '../' + s + '.html?' + Math.floor(Date.now() / 60000);   // 1분마다 새 주소 — 고친 화면이 저장된 옛 판으로 안 보이게
    stage.appendChild(f); return f;
  }
  function watch(st) {                                  // 본문 문서가 생기자마자(그려지기 전에) 옷을 입힌다
    var n = 0;
    (function tick() {
      if (st.dead || st.doc) return; var d = null; try { d = st.f.contentDocument; } catch (e) {}
      if (d && d.URL !== 'about:blank' && d.documentElement && d.head) { attach(st, d); return; }
      if (++n < 1500) requestAnimationFrame(tick);
    })();
    st.f.addEventListener('load', function () {
      if (st.dead) return; var d = null; try { d = st.f.contentDocument; } catch (e) {}
      if (!d || d.URL === 'about:blank' || !d.querySelector('.wrap')) { failed(st); return; }
      if (!st.doc) attach(st, d); if (st.sync) st.sync();
    });
  }
  function failed(st) { if (st !== CUR) return; st.failed = true; $('#fail').hidden = false; stage.dataset.s = 'fail'; burn(false); st.f.remove(); }
  $('#retry').addEventListener('click', function () { route(CUR ? CUR.slug : HOME, false, true); });
  function maybeShow(st) {
    if (st !== CUR || st.shown || !st.ready) return; if (st.prev && !st.prev.gone) return;
    st.shown = true; stage.dataset.s = 'ok'; st.f.classList.remove('wait'); if (!RM) st.f.classList.add('in');
    var r = st.doc.documentElement; r.classList.add('sw-go');
    if (st.loaded) enliven(st); if (st.sync) st.sync(); checkVeiled(st);
    if (st.restore) {                                    // 뒤로 가기로 돌아온 화면은 보던 자리로
      var y = st.restore, t0 = Date.now();
      (function back() { if (st.dead) return; if (D.documentElement.scrollHeight - W.innerHeight >= y - 4 || Date.now() - t0 > 2500) { W.scrollTo(0, y); return; } setTimeout(back, 120); })();
    }
  }
  /* 불러오는 동안 도화선이 타들어 가고, 다 타면 한 발 터진다 */
  var fz = { p: 0, raf: 0, on: false };
  function burn(on) {
    if (on) { fz.on = true; fz.p = 0; fz.t = performance.now(); fuse.className = 'fuse on'; if (!fz.raf) fz.raf = requestAnimationFrame(burnStep); return; }
    if (!fz.on) return; fz.on = false; fz.p = 1; fuse.style.setProperty('--p', 1); fuse.className = 'fuse end'; setTimeout(function () { if (!fz.on) fuse.className = 'fuse'; }, 520);
    if (SKY && sky.on && !RM) volley(3);
  }
  function burnStep(t) { fz.raf = 0; if (!fz.on) return; var k = (t - fz.t) / 1000; fz.p = 0.94 * (1 - Math.exp(-k / 1.7)); fuse.style.setProperty('--p', fz.p.toFixed(4)); fz.raf = requestAnimationFrame(burnStep); }

  /* ───────── 5. 본문 안에서 하는 일 ───────── */
  var NUM = /^[\s$₩]*[+\-−]?[\d,]+(\.\d+)?%?\s*$/;
  function attach(st, d) {
    st.doc = d; var w = st.win = st.f.contentWindow, r = d.documentElement;
    r.classList.add('sw'); r.dataset.p = st.slug; r.style.setProperty('--acc', accOf(st.slug));
    var sk = d.createElement('style'); sk.id = 'sw-skin'; sk.textContent = CSS; (d.head || r).appendChild(sk);
    try { hookPlotly(w); } catch (x) {}
    d.addEventListener('animationstart', function (e) {   // 그래프가 그려지는 순간
      if (e.animationName !== 'sw-plot') return; var gd = e.target; if (gd.dataset.sw) return; gd.dataset.sw = '1'; try { onPlot(st, gd); } catch (x) {}
    }, true);

    function ready() {
      if (st.dead) return;
      if (d.head && d.head.lastElementChild !== sk) d.head.appendChild(sk);   // 원래 화면의 스타일보다 뒤에 오도록
      learnNav(d); D.title = (d.title || '화면') + ' · 불꽃쇼';
      st.sync = function () { if (st.dead) return; var h = Math.ceil(r.getBoundingClientRect().height); if (h > 0 && h !== st.h) { st.h = h; st.f.style.height = h + 'px'; } };   // 높이를 본문에 맞춘다 → 스크롤은 바깥 하나로만
      if (w.ResizeObserver) { var ro = new w.ResizeObserver(st.sync); ro.observe(r); if (d.body) ro.observe(d.body); st.hro = new w.ResizeObserver(function (es) { es.forEach(function (e) { var p = e.target.parentNode; if (p && p.style) p.style.setProperty('--hh', e.target.offsetHeight + 'px'); }); }); }
      var n = 0, iv = setInterval(function () { if (st.dead || ++n > 40) { clearInterval(iv); return; } st.sync(); }, 500);
      st.sync();
      try { heroTitle(d); } catch (x) {}
      try { dress(st, d, true); } catch (x) {}
      if (st.slug === 'fedwatch') try { fwPage(st, d, w); } catch (x) {}
      $$('.wrap div.sum', d).forEach(function (el) { land(st, el, false); new w.MutationObserver(function () { land(st, el, true); }).observe(el, { childList: true }); });
      /* 칸마다의 상태(불러오는 중 / 다 뜸 / 문제) */
      var timer = 0, wrap = d.querySelector('.wrap');
      function scan() {
        timer = 0; if (st.dead) return; var loading = 0;
        $$('.wrap .panel', d).forEach(function (p) {
          var s = p.querySelector('.err') ? 'err' : (p.textContent || '').indexOf('불러오는 중') >= 0 ? 'load' : 'ok';
          if (s === 'load') loading++; if (p.dataset.sw !== s) p.dataset.sw = s;
        });
        try { dress(st, d, false); } catch (x) {}
        if (!loading) { st.loaded = true; enliven(st); if (st === CUR) burn(false); }
      }
      if (wrap) new w.MutationObserver(function () { if (!timer) timer = setTimeout(scan, 300); }).observe(wrap, { childList: true, subtree: true, characterData: true });
      scan(); setTimeout(function () { if (st === CUR) burn(false); }, 7000);
      /* 본문 안의 링크·버튼 */
      d.addEventListener('click', function (e) {
        var t = e.target; if (!t || !t.closest) return; var a = t.closest('a[href]');
        if (a) {
          var u = null; try { u = new URL(a.href); } catch (x) {}
          var m = u && u.origin === location.origin && u.pathname.indexOf(BASE.pathname) === 0 && /^([a-z0-9_-]+)\.html$/i.exec(u.pathname.slice(BASE.pathname.length));
          if (m && !a.target && (page(m[1].toLowerCase()) || m[1] === 'index')) { e.preventDefault(); go(m[1] === 'index' ? HOME : m[1].toLowerCase()); }
          else if (!a.target || a.target === '_self') a.target = '_top';
        }
        var b = t.closest('#refresh'); if (b) { b.classList.add('sw-busy'); setTimeout(function () { b.classList.remove('sw-busy'); }, 1200); hidePill(); base = sig(T); volley(4); }
      }, true);
      d.addEventListener('pointerdown', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('button,.btn,a,summary,select,label,input') : null; if (!t) return;
        var fr = st.f.getBoundingClientRect(); sparks(fr.left + e.clientX, fr.top + e.clientY);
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
    if (list.length < 3 || JSON.stringify(list) === JSON.stringify(PAGES.map(function (p) { return [p.s, p.t]; }))) return;
    setPages(list); lset('sw-nav-v1', list); renderNav();
  }
  function land(st, el, animate) {
    if (el._self) { el._self = false; return; }
    var txt = el.textContent || '', waiting = txt.indexOf('불러오는 중') >= 0; el.classList.toggle('sw-wait', waiting);
    if (!txt.trim() || waiting) { el.classList.remove('sw-chips'); return; }
    try { chipify(st, el); } catch (x) {}
    if (!animate || RM || el._off) return;
    var now = Date.now(); el._hits = (el._hits || []).filter(function (x) { return now - x < 20000; }); el._hits.push(now);
    if (el._hits.length > 3) { el._off = true; return; }                          // 쉴 새 없이 바뀌는 줄(초읽기 등)은 건드리지 않는다
    if (el._at && now - el._at < 1500) return; el._at = now;
    el.classList.remove('sw-land'); void el.offsetWidth; el.classList.add('sw-land'); setTimeout(function () { el.classList.remove('sw-land'); }, 1200);
  }
  /* 'a · b · c' 로 이어 쓴 시세 줄 → 맨 앞 큰 숫자 + 조각(가운뎃점은 숨겨 둘 뿐 지우지 않는다) */
  function chipify(st, el) {
    var d = st.doc; if (!d || el.querySelector('.sw-chip') || el.querySelector('table,div,ul,ol,p,details,input,select,button,textarea')) return;
    var txt = el.textContent || '', b0 = el.firstElementChild;
    if (!/\s·\s/.test(txt) || !(b0 && b0.tagName === 'B' && el.firstChild === b0 && NUM.test(b0.textContent))) { el.classList.remove('sw-chips'); return; }
    var groups = [[]], depth = 0;
    Array.prototype.slice.call(el.childNodes).forEach(function (n) {
      if (n.nodeName === 'BR') { groups.push([]); return; }
      if (n.nodeType !== 3) { groups[groups.length - 1].push(n); return; }
      var v = n.nodeValue, buf = '';
      for (var i = 0; i < v.length; i++) {                 // 괄호 안의 가운뎃점에서는 자르지 않는다
        var ch = v.charAt(i); if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
        if (ch === '·' && !depth && /\s/.test(v.charAt(i - 1) || ' ') && /\s/.test(v.charAt(i + 1) || ' ')) { if (buf.trim()) groups[groups.length - 1].push(d.createTextNode(buf.replace(/\s+$/, ''))); groups.push([]); buf = ''; i++; continue; }
        buf += ch;
      }
      if (buf) groups[groups.length - 1].push(d.createTextNode(buf));
    });
    groups = groups.filter(function (g) { return g.some(function (n) { return n.nodeType !== 3 || n.nodeValue.trim(); }); }); if (groups.length < 2) return;
    el._self = true; el.textContent = '';
    groups.forEach(function (g, j) {
      if (j) { var sp = d.createElement('i'); sp.className = 'sw-sep'; sp.textContent = ' · '; el.appendChild(sp); }
      var c = d.createElement('span'); c.className = 'sw-chip'; g.forEach(function (n) { c.appendChild(n); }); el.appendChild(c);
    });
    el.classList.add('sw-chips');
  }
  /* 큰 숫자가 굴러서 자리 잡는다(글자 자체는 늘 진짜 값, 끝나면 원래대로) */
  function rollIn(st, b) {
    if (b.childNodes.length !== 1 || b.firstChild.nodeType !== 3) return;
    var d = st.doc, txt = b.textContent, frag = d.createDocumentFragment(), k = 0;
    for (var i = 0; i < txt.length; i++) { var c = txt.charAt(i); if (c >= '0' && c <= '9') { var sp = d.createElement('span'), e = +c + 10; sp.className = 'sw-od'; sp.textContent = c; sp.style.cssText = '--e:' + e + ';--s:' + (e - 4 - (k % 3) * 2) + ';--i:' + k; frag.appendChild(sp); k++; } else frag.appendChild(d.createTextNode(c)); }
    b.style.setProperty('--ink', st.win.getComputedStyle(b).color); b.textContent = ''; b.appendChild(frag);
    setTimeout(function () { if (b.isConnected && b.querySelector('.sw-od') && b.textContent === txt) { b.textContent = txt; b.style.removeProperty('--ink'); } }, 1000 + k * 45);
  }
  function enliven(st) { if (RM || st.dead || st.rolled || !st.shown || !st.doc) return; st.rolled = true; $$('.kv4 .v, .tile .v, .tiles .v, .fwc .v', st.doc).slice(0, 14).forEach(function (b) { rollIn(st, b); }); }

  /* 그래프: 최근 쪽부터 보이게 → 화면에 들어올 때 왼쪽에서 오른쪽으로 드러낸다 */
  function onPlot(st, gd) {
    var bx = gd.closest('.plotbox'), t = bx || gd;
    if (bx && bx.scrollWidth > bx.clientWidth + 4 && !bx.dataset.moved) { bx.scrollLeft = bx.scrollWidth; bx.dataset.moved = 1; }
    if (!RM && st.win.IntersectionObserver && !t.dataset.swDrawn) { t.dataset.swDrawn = '1'; t.classList.add('sw-veil'); st.veiled.push(t); getIO(st).observe(t); setTimeout(function () { checkVeiled(st); }, 60); }
    if (gd.id === 'plot-d') { st.gd = gd; if (st === CUR && st.slug === 'ndx') heroFor('ndx', false); }
  }
  function getIO(st) { if (!st.io) st.io = new st.win.IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && st.shown) unveil(st, e.target); }); }, { threshold: [0, 0.08] }); return st.io; }
  function unveil(st, t) { var i = st.veiled.indexOf(t); if (i < 0) return; st.veiled.splice(i, 1); if (st.io) st.io.unobserve(t); t.classList.remove('sw-veil'); t.classList.add(t.dataset.swIn || 'sw-draw'); setTimeout(function () { t.classList.remove('sw-draw'); }, 1000); }
  function checkVeiled(st) {                             // 화면에 걸친 것은 드러낸다(관찰자가 놓쳐도 여기서 잡힘)
    if (!st || st.dead || !st.shown || !st.veiled.length) return; var fr = st.f.getBoundingClientRect(), vh = W.innerHeight;
    st.veiled.slice().forEach(function (t) { var r = t.getBoundingClientRect(), top = fr.top + r.top; if (top < vh * 0.94 && top + r.height > 0) unveil(st, t); });
  }

  /* 칸: 제목은 밤하늘에 떠 있고 내용만 유리 위에 놓인다. 불꽃이 터지면 그 빛(.sw-lt)을 받는다 */
  function jumpTo(st, pn) {
    if (pn.classList.contains('sw-fold')) foldSet(st, pn, false);
    var fr = st.f.getBoundingClientRect(), r = pn.getBoundingClientRect(); W.scrollTo({ top: Math.max(0, W.scrollY + fr.top + r.top - 62), behavior: RM ? 'auto' : 'smooth' });
  }
  function foldSet(st, pn, fold) {
    pn.classList.toggle('sw-fold', fold); var b = pn.querySelector(':scope > h2 .sw-fold-b'); if (b) b.setAttribute('aria-expanded', fold ? 'false' : 'true');
    if (!fold) { try { $$('.js-plotly-plot', pn).forEach(function (gd) { if (st.win.Plotly && gd.data) st.win.Plotly.Plots.resize(gd); }); } catch (e) {} setTimeout(function () { checkVeiled(st); }, 60); }
    if (st.sync) st.sync();
  }
  function dress(st, d, first) {
    $$('.wrap .panel, .wrap > .hero', d).forEach(function (pn) {
      if (!pn.querySelector(':scope > .sw-lt')) { var l = d.createElement('i'); l.className = 'sw-lt'; l.setAttribute('aria-hidden', 'true'); l.innerHTML = '<b></b><u></u>'; pn.appendChild(l); }
      var h2 = pn.firstElementChild; if (!h2 || h2.tagName !== 'H2') { pn.style.setProperty('--hh', '0px'); return; }
      if (h2._sw) return; h2._sw = 1; Array.prototype.slice.call(h2.childNodes).forEach(function (n) { if (n.nodeType === 3 && n.nodeValue.trim()) { var sp = d.createElement('span'); sp.className = 'sw-t'; sp.textContent = n.nodeValue.trim(); h2.replaceChild(sp, n); } }); pn.style.setProperty('--hh', h2.offsetHeight + 'px'); if (st.hro) st.hro.observe(h2);
      if (pn.parentNode !== d.querySelector('.wrap')) return;
      var b = d.createElement('button'); b.type = 'button'; b.className = 'sw-fold-b'; b.setAttribute('aria-label', '이 칸 접기·펴기'); b.setAttribute('aria-expanded', 'true');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'; h2.appendChild(b);
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); buzz(); foldSet(st, pn, !pn.classList.contains('sw-fold')); });
    });
    if (!first) return;
    var wrap = d.querySelector('.wrap'), live = $$('.wrap > .panel', d).filter(function (pn) { return pn.firstElementChild && pn.firstElementChild.tagName === 'H2'; });
    if (!wrap || live.length < 3) return;
    var nav = d.createElement('nav'); nav.className = 'sw-jump'; nav.setAttribute('aria-label', '이 화면의 칸으로 바로 가기');
    live.forEach(function (pn) {
      var h = pn.firstElementChild.cloneNode(true); $$('.desc,button,small,.tools', h).forEach(function (x) { x.remove(); });
      var t = (h.textContent || '').replace(/\s+/g, ' ').trim(); t = t.split(' — ')[0]; if (t.length > 16) t = t.slice(0, 15) + '…';
      var b = d.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', function () { buzz(); jumpTo(st, pn); }); nav.appendChild(b);
    });
    var hd = wrap.querySelector(':scope > header'); wrap.insertBefore(nav, hd ? hd.nextSibling : wrap.firstChild);
  }
  /* 불꽃 한 발의 빛을 화면에 보이는 칸들에 비춘다: 터진 자리를 중심으로 테두리와 안쪽이 그 색으로 밝아졌다 꺼진다 */
  function lightUp(b) {
    var st = CUR; if (RM || !st || !st.doc || !st.shown || D.hidden) return; var fr = st.f.getBoundingClientRect(), vh = W.innerHeight, n = 0;
    if (fr.top > vh) return;
    $$('.sw-lt', st.doc).some(function (l) {
      var r = l.getBoundingClientRect(), top = fr.top + r.top; if (top > vh || top + r.height < 40 || !r.width) return false;
      /* 휴대폰에서도 가볍게: 작은 빛 동그라미(160px) 하나를 옮기고 키우기만 하고, 테두리는 가까울수록 밝게 */
      var g = l.firstChild, u = l.lastChild, k = (b.R * 2.6 + 150) / 80, near = clamp(1.25 - Math.max(0, top - b.y, b.y - top - r.height) / (b.R * 3 + 120), 0, 1), T0 = 'translate(' + (b.x - fr.left - r.left - 80).toFixed(0) + 'px,' + (b.y - top - 80).toFixed(0) + 'px) scale(' + k.toFixed(2) + ')'; if (near <= 0.05 || !g || !g.animate) return false;
      l.style.setProperty('--c', b.c); g.animate([{ transform: T0, opacity: 0 }, { transform: T0, opacity: near, offset: 0.07 }, { transform: T0, opacity: 0 }], { duration: 1500, easing: 'cubic-bezier(.2,.5,.4,1)' });
      if (r.height < 1300) u.animate([{ opacity: 0 }, { opacity: near * Math.min(1, 0.6 + b.sz * 0.35), offset: 0.07 }, { opacity: 0 }], { duration: 1500, easing: 'cubic-bezier(.2,.5,.4,1)' });
      var tt = l.parentNode.querySelector(':scope > h2 > .sw-t'); if (tt && tt.animate && Math.abs(b.y - top) < b.R * 3.2) { var g0 = 'drop-shadow(0 1px 2px #03040d) drop-shadow(0 0 9px rgba(3,4,13,.9))'; tt.animate([{ filter: 'brightness(1) ' + g0 }, { filter: 'brightness(1.5) drop-shadow(0 1px 2px #03040d) drop-shadow(0 0 16px ' + b.c + ')', offset: 0.08 }, { filter: 'brightness(1) ' + g0 }], { duration: 1100, easing: 'ease-out' }); }
      return ++n >= 4;
    });
  }

  /* ───────── 6. 그래프 색(Plotly): 색상은 그대로 두고 더 밝고 진하게 ─────────
     본문 설명이 색 이름("초록선 = 진입선")으로 되어 있으므로 색상(hue)은 바꾸지 않는다. */
  function l2s(c) { c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return c; }
  function s2l(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function vividRGB(r, g, b) {
    r = s2l(r); g = s2l(g); b = s2l(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    var L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, C = Math.sqrt(A * A + B * B), h = Math.atan2(B, A);
    if (C < 0.035) return null; if (L > 0.32) L = L < 0.72 ? Math.max(0.64, L + 0.065 * (0.72 - L) / 0.12 * 0.9) : L; C = Math.min(C * 1.3, 0.27);
    for (var i = 0; i < 9; i++) {                         // 화면이 낼 수 있는 색 안으로
      var a = C * Math.cos(h), q = C * Math.sin(h), l1 = L + 0.3963377774 * a + 0.2158037573 * q, m1 = L - 0.1055613458 * a - 0.0638541728 * q, s1 = L - 0.0894841775 * a - 1.291485548 * q; l1 *= l1 * l1; m1 *= m1 * m1; s1 *= s1 * s1;
      var R = 4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1, G2 = -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1, B2 = -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1;
      if (i === 8 || (R > -0.002 && G2 > -0.002 && B2 > -0.002 && R < 1.004 && G2 < 1.004 && B2 < 1.004)) return [R, G2, B2].map(function (v) { return clamp(Math.round(l2s(clamp(v, 0, 1)) * 255), 0, 255); }); C *= 0.88;
    }
  }
  var vmemo = {};
  function vivid(str) {
    if (vmemo[str] !== undefined) return vmemo[str]; var s = String(str).trim(), m, c = null, a = 1;
    if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s))) { var x = m[1]; if (x.length === 3) x = x[0] + x[0] + x[1] + x[1] + x[2] + x[2]; c = [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4), 16)]; }
    else if ((m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s))) { c = [+m[1], +m[2], +m[3]]; a = m[4] == null ? 1 : +m[4]; }
    var v = c && a > 0 ? vividRGB(c[0], c[1], c[2]) : null; return (vmemo[str] = v ? (a < 1 ? 'rgba(' + v.join(',') + ',' + a + ')' : 'rgb(' + v.join(',') + ')') : str);
  }
  var CK = /color|colorway/i, AX = /^[xy]axis\d*$/, FONT = '"PU Num","Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(cw, o) { var n = new cw.Object(); if (o) for (var k in o) if (own(o, k)) n[k] = o[k]; return n; }
  function tint(cw, v, key, dep) {                        // 바뀐 곳만 새로 만들어 돌려준다(원본·자료 배열은 그대로)
    if (typeof v === 'string') return key && CK.test(key) ? vivid(v) : v; if (!v || typeof v !== 'object' || dep > 7) return v;
    if (Array.isArray(v)) {
      if (!v.length) return v; var f = v[0]; if (!(key && CK.test(key)) && (f === null || typeof f !== 'object')) return v; if (typeof f === 'number') return v;
      var out = null; for (var i = 0; i < v.length; i++) { var n = tint(cw, v[i], key, dep + 1); if (n !== v[i]) { if (!out) { out = new cw.Array(v.length); for (var j = 0; j < v.length; j++) out[j] = v[j]; } out[i] = n; } } return out || v;
    }
    if (v.nodeType || ArrayBuffer.isView(v) || Object.prototype.toString.call(v) !== '[object Object]') return v;
    var o = null; for (var k in v) { if (!own(v, k)) continue; var n2 = tint(cw, v[k], k, dep + 1); if (n2 !== v[k]) { if (!o) o = copy(cw, v); o[k] = n2; } } return o || v;
  }
  function fixLayout(cw, L0) {
    if (L0 && L0._sw) return L0; var L = tint(cw, L0 || new cw.Object(), null, 0); if (L === L0) L = copy(cw, L0);
    L.paper_bgcolor = 'rgba(0,0,0,0)'; L.plot_bgcolor = 'rgba(0,0,0,0)'; var fo = copy(cw, L.font); fo.family = FONT; fo.color = '#cfc6dd'; L.font = fo;
    for (var k in L) if (own(L, k) && AX.test(k) && L[k] && typeof L[k] === 'object') { var a = copy(cw, L[k]); a.gridcolor = 'rgba(255,220,160,.09)'; a.zerolinecolor = 'rgba(255,220,160,.22)'; a.linecolor = 'rgba(255,220,160,.2)'; L[k] = a; }
    var hl = copy(cw, L.hoverlabel); hl.bgcolor = '#1b1330'; hl.bordercolor = '#ffcf5a'; var hf = copy(cw, hl.font); hf.color = '#fff6e4'; hf.family = FONT; hl.font = hf; L.hoverlabel = hl; L._sw = 1; return L;
  }
  function fixData(cw, data) {
    if (!Array.isArray(data)) return data; var out = new cw.Array(data.length);
    for (var i = 0; i < data.length; i++) { var t = data[i]; if (t && t._sw) { out[i] = t; continue; } var n = tint(cw, t, null, 0); if (n === t) n = copy(cw, t); if (n) n._sw = 1; out[i] = n; } return out;
  }
  function patchPlotly(P, cw) {
    if (!P || P.__sw || typeof P.react !== 'function') return; try { P.__sw = 1; } catch (e) { return; }
    ['react', 'newPlot'].forEach(function (name) { var f = P[name]; if (typeof f !== 'function') return; P[name] = function (gd, data, layout, config) { try { if (Array.isArray(data)) { data = fixData(cw, data); layout = fixLayout(cw, layout); if (gd === 'path' || (gd && gd.id === 'path')) { var xs = data[0].x, xa = layout.xaxis; xa.tickmode = 'array'; xa.tickvals = xs; xa.ticktext = tint(cw, cw.Array.from(xs, mdOf), null, 0); xa.tickangle = 0; } } } catch (e) {} return f.call(P, gd, data, layout, config); }; });
    ['relayout', 'restyle'].forEach(function (name) { var f = P[name]; if (typeof f !== 'function') return; P[name] = function (gd, a, b, c) { try { if (a && typeof a === 'object') { var o = copy(cw, a); for (var k in o) if (own(o, k)) o[k] = tint(cw, o[k], CK.test(k.slice(k.lastIndexOf('.') + 1)) ? 'color' : null, 0); a = o; } } catch (e) {} return f.call(P, gd, a, b, c); }; });
    try { $$('.js-plotly-plot', cw.document).forEach(function (gd) { if (gd.data && !(gd.layout && gd.layout._sw)) P.react(gd, gd.data, gd.layout); }); } catch (e) {}      // 옷보다 먼저 그려진 그래프가 있으면 다시 칠한다
  }
  function hookPlotly(cw) {                               // 본문 창에 '차트 라이브러리가 들어오는 순간'을 잡는 덫
    if (cw.__sw) return; cw.__sw = 1; var cur = cw.Plotly; if (cur) { patchPlotly(cur, cw); return; }
    Object.defineProperty(cw, 'Plotly', { configurable: true, enumerable: true, get: function () { return cur; }, set: function (v) { cur = v; try { patchPlotly(v, cw); } catch (e) {} } });
  }

  /* ───────── 7. 메뉴: 아래 묶음 + 위 화면 이름 ───────── */
  var ICON = {
    stk: '<svg viewBox="0 0 24 24"><path d="M6 4v16M12 3v15M18 7v14"/><rect x="4" y="8" width="4" height="7" rx="1"/><rect x="10" y="6" width="4" height="8" rx="1"/><rect x="16" y="11" width="4" height="6" rx="1"/></svg>',
    sig: '<svg viewBox="0 0 24 24"><path d="M3 17l5.5-5.5 4 3.5L20 7M15 7h5v5"/></svg>',
    mood: '<svg viewBox="0 0 24 24"><path d="M4 17a8 8 0 0 1 16 0M12 17l4-6"/></svg>',
    more: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/></svg>'
  };
  var tabs = $('#tabs'), subIn = $('#sub-in'), rail = $('#rail'), navKey = '', grpShown = '';
  function firstOf(g) { for (var i = 0; i < PAGES.length; i++) if (PAGES[i].g === g) return PAGES[i].s; return null; }
  function mark(a, on) { a.classList.toggle('cur', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  function renderNav() {
    var s = CUR ? CUR.slug : HOME, p = page(s), g = p ? p.g : 'more', key = PAGES.map(function (x) { return x.s + x.t; }).join('|');
    if (navKey !== key) {
      navKey = key; grpShown = '';
      tabs.innerHTML = '<i class="burnt"></i><i class="spk"></i>' + GROUPS.map(function (G) { return '<button type="button" data-g="' + G.id + '">' + ICON[G.id] + '<span>' + G.t + '</span></button>'; }).join('');
      rail.innerHTML = '<div class="wm">불꽃쇼</div>' + GROUPS.map(function (G) { var l = PAGES.filter(function (x) { return x.g === G.id; }); return l.length ? '<h3>' + G.t + '</h3>' + l.map(function (x) { return '<a href="#' + x.s + '" data-s="' + x.s + '">' + esc(x.t) + '</a>'; }).join('') : ''; }).join('');
    }
    var gi = 0; GROUPS.forEach(function (G, i) { if (G.id === g) gi = i; });
    $$('button', tabs).forEach(function (b) { var on = b.dataset.g === g; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    var oi = +(tabs.dataset.i || gi); tabs.dataset.i = gi; tabs.style.setProperty('--i', gi);
    if (oi !== gi && !RM) { var bn = $('.burnt', tabs), a = Math.min(oi, gi), z = Math.max(oi, gi); bn.style.left = (a * 25 + 12.5) + '%'; bn.style.width = ((z - a) * 25) + '%'; if (bn.animate) bn.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' }); }
    $$('a', rail).forEach(function (a) { mark(a, a.dataset.s === s); });
    var fresh = grpShown !== g;
    if (fresh) { grpShown = g; subIn.innerHTML = '<i class="ind snap"></i>' + PAGES.filter(function (x) { return x.g === g; }).map(function (x) { return '<a href="#' + x.s + '" data-s="' + x.s + '">' + esc(x.t) + '</a>'; }).join(''); }
    $$('a', subIn).forEach(function (a) { mark(a, a.dataset.s === s); }); placeInd(fresh);
  }
  function placeInd(snap) {
    var ind = $('.ind', subIn), cur = $('a.cur', subIn); if (!ind) return; if (!cur) { ind.style.width = '0px'; return; }
    if (snap) ind.classList.add('snap'); ind.style.width = cur.offsetWidth + 'px'; ind.style.transform = 'translate3d(' + cur.offsetLeft + 'px,0,0)'; if (snap) { void ind.offsetWidth; ind.classList.remove('snap'); }
    var l = cur.offsetLeft - 18, r = cur.offsetLeft + cur.offsetWidth + 18, bh = snap || RM ? 'auto' : 'smooth';
    if (l < subIn.scrollLeft) subIn.scrollTo({ left: l, behavior: bh }); else if (r > subIn.scrollLeft + subIn.clientWidth) subIn.scrollTo({ left: r - subIn.clientWidth, behavior: bh });
  }
  tabs.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-g]') : null; if (!b) return; buzz(); var p = CUR ? page(CUR.slug) : null;
    if (p && p.g === b.dataset.g) { toTop(); return; } var s = lastOf[b.dataset.g]; go(s && page(s) && page(s).g === b.dataset.g ? s : firstOf(b.dataset.g));
  });
  D.addEventListener('click', function (e) {             // 껍데기 안의 #이름 링크는 '사용자가 고른 이동'으로 표시(맨 위에서 시작)
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null; if (!a) return; var s = a.getAttribute('href').slice(1);
    if (CUR && CUR.slug === s) { e.preventDefault(); toTop(); return; } byUser = true; buzz();
  });
  var lastY = 0, acc = 0, vt = 0;                          // 내려 읽을 땐 아래 묶음이 비켜나고, 올리면 돌아온다
  function tabsShow() { tabs.classList.remove('away'); acc = 0; }
  W.addEventListener('scroll', function () {
    var y = W.scrollY, dy = y - lastY; lastY = y; if ((dy > 0) !== (acc > 0)) acc = 0; acc += dy;
    if (y < 80 || acc < -14 || y + W.innerHeight > D.documentElement.scrollHeight - 30) tabs.classList.remove('away'); else if (acc > 70 && y > HERO.h * 0.5) tabs.classList.add('away');
    if (!vt) vt = setTimeout(function () { vt = 0; checkVeiled(CUR); }, 140); if (SKY && !sky.on) stillFrame();
  }, { passive: true });
  function foot(s) {
    $('#foot-orig').href = '../' + s + '.html'; $('#foot-live').href = '../live/' + s + '.html'; ['neon', 'lux', 'dash', 'pulse'].forEach(function (k) { $('#foot-' + k).href = '../' + k + '/#' + s; });
    $('#foot-how').textContent = s === 'fedwatch' ? '하늘 읽는 법: 불꽃 색은 확률대로 섞입니다(불빛 인상, 은빛 동결, 파란빛 인하). 강 위 발사관은 100개로, 한 개가 1%입니다. 도시의 탑 높이는 목표금리 구간별 확률이고 앞줄이 고른 회의, 뒤로 갈수록 다음 회의입니다. 숫자는 아래 표와 같습니다.'
      : s === 'fg' || s === 'cfg' ? '하늘 읽는 법: 탑 하나가 하루의 지수이고, 불꽃 색은 그날의 구간(빨강 공포, 초록 탐욕)입니다. 숫자는 원래 화면에 찍힌 값 그대로입니다.'
      : '하늘 읽는 법: 탑 하나가 하루 종가, 불꽃 한 발도 하루입니다. 초록은 오른 날, 빨강은 내린 날이고 크기는 그날 등락 폭입니다. 숫자는 원래 화면에 찍힌 값 그대로입니다.';
  }
  function buzz() { try { if (!RM && navigator.vibrate) navigator.vibrate(8); } catch (e) {} }
  /* 누른 자리에서 튀는 불티 */
  var rip = $('#rip');
  function sparks(x, y) {
    if (RM || !rip.animate) return; var col = ['#fff3c4', '#ffcf5a', '#ff9a2e', '#ff5a1f'];
    for (var i = 0; i < 12; i++) {
      var e = D.createElement('i'), a = Math.random() * 6.283, d = 18 + Math.random() * 44, dx = Math.cos(a) * d, dy = Math.sin(a) * d; e.style.cssText = 'left:' + x + 'px;top:' + y + 'px;background:' + col[i % 4] + ';color:' + col[i % 4]; rip.appendChild(e);
      e.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + dx * 0.85 + 'px,' + (dy * 0.85) + 'px) scale(.9)', opacity: 1, offset: 0.4 }, { transform: 'translate(' + dx + 'px,' + (dy + 26) + 'px) scale(.2)', opacity: 0 }], { duration: 520 + Math.random() * 260, easing: 'cubic-bezier(.1,.7,.4,1)' }).onfinish = (function (el) { return function () { el.remove(); }; })(e);
    }
  }
  D.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('button,a')) sparks(e.clientX, e.clientY); }, { passive: true });

  /* ───────── 8. 시세: 각 화면이 읽는 것과 같은 자료 파일에서 마지막 값과 최근 42거래일만 뽑는다 ───────── */
  var KEY = 'sw-data-v1', TTL = 9 * 60000, T = null, base = null, NDAY = 42;
  function price(v) { return v >= 10000 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function val(i) { return i.p != null ? i.p : i.v; }
  function sig(t) { return t && t.items ? t.items.map(function (i) { return i.k + ':' + val(i); }).join('|') : ''; }
  function getJSON(name) { return fetch('../' + name + '?' + Math.floor(Date.now() / 600000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function pct(a, b) { return Math.round((a / b - 1) * 10000) / 100; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function stamp(d) { var t = d && d.updated ? Date.parse(d.updated) : NaN; return isNaN(t) ? 0 : t; }
  function mdOf(x) { if (x && typeof x.getTime === 'function') x = x.getTime(); if (typeof x === 'number') { var d = new Date(x < 1e11 ? x * 1000 : x); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); } var m = /^\d{4}-(\d\d)-(\d\d)/.exec(String(x)); return m ? (+m[1]) + '/' + (+m[2]) : ''; }
  function series(v, d) { var n = Math.min(NDAY + 1, v.length), o = { v: [], d: [] }; for (var i = v.length - n; i < v.length; i++) if (typeof v[i] === 'number' && isFinite(v[i])) { o.v.push(+v[i].toPrecision(7)); o.d.push(mdOf(d[i])); } return o.v.length > 5 ? o : null; }
  function daily(k, slug, d, key, S) {                    // d.ohlc[key] = [[ts,o,h,l,c],…] 일봉
    var rows = d && d.ohlc && d.ohlc[key], m = rows ? rows.length : 0; if (m < 2 || !rows[m - 1][4] || !rows[m - 2][4]) return null; var t = rows.slice(-NDAY - 1);
    S[k] = series(t.map(function (r) { return r[4]; }), t.map(function (r) { return r[0]; })); return { k: k, p: r2(rows[m - 1][4]), c: pct(rows[m - 1][4], rows[m - 2][4]), slug: slug };
  }
  function chartItem(k, slug, ch, f, S) {                 // tq.json 의 차트 배열
    var a = ch && ch[f], m = a ? a.length : 0; if (m < 2 || !a[m - 1] || !a[m - 2]) return null; S[k] = series(a.slice(-NDAY - 1), ch.d.slice(-NDAY - 1)); return { k: k, p: r2(a[m - 1]), c: pct(a[m - 1], a[m - 2]), slug: slug };
  }
  function zone5(v, a, b, c, d) { return v < a ? 0 : v < b ? 1 : v < c ? 2 : v < d ? 3 : 4; }
  var ZCOL = ['#ff4560', '#ffa53d', '#dfe6ff', '#b6ff6a', '#3ef28a'], ZKR = ['극단적 공포', '공포', '중립', '탐욕', '극단적 탐욕'];
  function compose(R) {                                   // R = 받은 자료 묶음. 없는 것은 그 칸만 빠진다
    var items = [], S = {}, ts = 0, sc = R.sc && R.sc.data, tq = R.tq, cf = R.cf; [R.tq, R.cf, R.so, R.ms, R.bt].forEach(function (d) { ts = Math.max(ts, stamp(d)); }); if (R.sc && R.sc.at) ts = Math.max(ts, Date.parse(R.sc.at) || 0);
    var live = !!(sc && sc.bar_final === false);
    if (tq && tq.spx) items.push(chartItem('S&P500', 'vol', tq.spx.chart, 'idx', S)); if (tq && tq.qqq) items.push(chartItem('QQQ', 'qqq', tq.qqq.chart, 'idx', S)); if (tq && tq.spx) items.push(chartItem('TQQQ', 'analysis', tq.spx.chart, 'tq', S));
    items.push(daily('SOXL', 'soxl', R.so, 'SOXL_1d', S), daily('MSTR', 'mstr', R.ms, 'MSTR_1d', S), daily('BTC', 'btc', R.bt, 'BTC_1d', S));
    var fg = tq && tq.fg; if (fg && fg.score != null) { var z = zone5(fg.score, 25, 45, 55, 75); items.push({ k: '공탐', v: +fg.score.toFixed(0), z: z, slug: 'fg' }); }                      // fg.html 과 같은 값·같은 기준
    if (cf && cf.v && cf.v.length) { var v = cf.now && cf.now.v != null ? cf.now.v : cf.v[cf.v.length - 1]; items.push({ k: '가상자산 공탐', v: v, z: zone5(v, 20, 40, 60, 80), slug: 'cfg' }); S.CFG = series(cf.v, cf.d); }   // cfg.html 과 같은 값·같은 기준
    var mkt = R.vs && R.vs.market && R.vs.at ? { v: R.vs.market, at: Date.parse(R.vs.at) || 0 } : null;
    return { ts: ts || Date.now(), at: Date.now(), live: live, mkt: mkt, items: items.filter(Boolean), s: S };
  }
  var polling = null;
  function poll() {
    if (polling) return polling; var prev = T, R = {};
    polling = Promise.all([getJSON('simple_check.json'), getJSON('tq.json'), getJSON('cfg_hist.json'), getJSON('verify_summary.json')]).then(function (a) {
      R.sc = a[0]; R.tq = a[1]; R.cf = a[2]; R.vs = a[3]; if (!T) { var t1 = compose(R); if (t1.items.length) show(t1, null); }      // 가벼운 것부터 먼저 띄우고, 무거운 일봉 파일은 뒤이어
      return Promise.all([getJSON('soxl_data.json'), getJSON('mstr_data.json'), getJSON('btc_data.json')]);
    }).then(function (a) { R.so = a[0]; R.ms = a[1]; R.bt = a[2]; var t2 = compose(R); if (!t2.items.length) return null; show(t2, prev && sig(prev) !== sig(t2) ? prev : null); lset(KEY, t2); if (base == null) base = sig(t2); return t2; })
      .catch(function () { return null; }).then(function (t) { polling = null; return t; });
    return polling;
  }
  function stale() { return !T || !T.at || Date.now() - T.at > TTL; }
  function show(t, prev) {
    T = t; var old = {}; if (prev && prev.items) prev.items.forEach(function (i) { old[i.k] = val(i); }); t.items.forEach(function (i) { i._chg = old[i.k] != null && old[i.k] !== val(i); });
    tkShow(); renderGrid(); age(); mkTick(true); if (CUR && CUR.slug !== 'fedwatch') heroFor(CUR.slug, false);
  }
  function itemHTML(it) {
    if (it.z != null) return '<b>' + esc(it.k) + '</b><span class="p" style="color:' + ZCOL[it.z] + '">' + it.v + '</span><span class="z">' + ZKR[it.z] + '</span>';
    var c = it.c, dir = c > 0.004 ? 'up' : c < -0.004 ? 'dn' : 'fl'; return '<b>' + esc(it.k) + '</b><span class="p">' + price(it.p) + '</span>' + (c == null ? '' : '<span class="c ' + dir + '">' + Math.abs(c).toFixed(2) + '%</span>');
  }
  function say(it) { return it.z != null ? it.k + ' ' + it.v + ' ' + ZKR[it.z] : it.k + ' ' + price(it.p) + (it.c == null ? '' : (it.c > 0.004 ? ' 상승 ' : it.c < -0.004 ? ' 하락 ' : ' 보합 ') + Math.abs(it.c).toFixed(2) + '%'); }
  var tk = $('#tk'), tape = $('#tape'), sheet = $('#sheet'), tapeSig = '', grid = $('#grid');
  function tkShow() {
    if (!T || !T.items.length) return; var sg = sig(T); if (sg === tapeSig) return; tapeSig = sg;
    var one = T.items.map(function (it) { return '<span class="tk-it">' + itemHTML(it) + '</span>'; }).join(''); tape.innerHTML = one + one;      // 두 벌을 이어 붙여 끊김 없이
    tape.style.setProperty('--dur', Math.max(16, Math.round(tape.scrollWidth / 2 / 42)) + 's'); tk.setAttribute('aria-label', '시세 한눈에 보기. ' + T.items.map(say).join(', '));
  }
  function bars(s) {                                      // 최근 42거래일을 작은 도시로
    if (!s || s.v.length < 6) return ''; var v = s.v.slice(-NDAY - 1), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), sp = hi - lo || 1, n = v.length - 1, h = '';
    for (var i = 1; i <= n; i++) { var t = 4 + (v[i] - lo) / sp * 30; h += '<rect class="' + (v[i] >= v[i - 1] ? 'u' : 'd') + '" x="' + ((i - 1) / n * 100).toFixed(2) + '" y="' + (36 - t).toFixed(1) + '" width="' + (72 / n).toFixed(2) + '" height="' + t.toFixed(1) + '"/>'; }
    return '<svg class="sp" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">' + h + '</svg>';
  }
  function renderGrid() {
    if (!T) return;
    grid.innerHTML = T.items.map(function (it, i) {
      var head = '<button type="button" class="card" data-s="' + it.slug + '" style="--k:' + i + ';--hc:' + accOf(it.slug) + '" aria-label="' + esc(say(it)) + ', 이 화면으로">';
      if (it.z != null) return head + '<span class="sym">' + esc(it.k) + '</span><span class="p" style="color:' + ZCOL[it.z] + '">' + it.v + '</span><span class="z">' + ZKR[it.z] + '</span><span class="meter"><i data-v="' + clamp(+it.v || 0, 0, 100) + '"></i></span></button>';
      var c = it.c, dir = c > 0.004 ? 'up' : c < -0.004 ? 'dn' : 'fl'; return head + '<span class="sym">' + esc(it.k) + '</span><span class="p">' + price(it.p) + '</span>' + (c == null ? '' : '<span class="c ' + dir + '">' + Math.abs(c).toFixed(2) + '%</span>') + bars(T.s && T.s[it.k]) + '</button>';
    }).join(''); if (sheet.classList.contains('on')) meters();
  }
  function meters() { requestAnimationFrame(function () { $$('.meter i', grid).forEach(function (i) { i.style.left = i.dataset.v + '%'; }); }); }
  function sheetSet(on) { sheet.classList.toggle('on', on); tk.setAttribute('aria-expanded', on ? 'true' : 'false'); sheet.inert = !on; if (on) { renderGrid(); meters(); } var t0 = performance.now(); (function follow() { measure(); var b = $('#barge'); if (b) b._x = null; if (!sky.on) stillFrame(); if (performance.now() - t0 < 460) requestAnimationFrame(follow); })(); }
  sheet.removeAttribute('hidden'); sheet.inert = true; $('#pill').removeAttribute('hidden');
  tk.addEventListener('click', function () { sheetSet(!sheet.classList.contains('on')); });
  grid.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('.card') : null; if (!b) return; buzz(); sheetSet(false); go(b.dataset.s); });
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet.classList.contains('on')) { sheetSet(false); tk.focus(); } });
  function age() {
    if (!T || !T.ts) return; var m = Math.max(0, Math.round((Date.now() - T.ts) / 60000)), a = m < 1 ? '방금 갱신' : m < 60 ? m + '분 전 갱신' : m < 60 * 36 ? Math.round(m / 60) + '시간 전 갱신' : Math.round(m / 1440) + '일 전 갱신';
    $('#foot-age').textContent = '시세 자료 ' + a; $('#sheet-note').textContent = a + '. 누르면 그 화면으로 갑니다. 작은 탑은 최근 ' + NDAY + '거래일 종가입니다.';
  }
  var pill = $('#pill');                                   // 새 시세가 왔을 때
  function refreshPage() { hidePill(); base = sig(T); if (!CUR || !CUR.doc) return; var b = CUR.doc.querySelector('#refresh'); if (b) { b.click(); return; } route(CUR.slug, false, true); }
  function showPill() { pill.classList.add('on'); }
  function hidePill() { pill.classList.remove('on'); }
  function changed(t) { return !!(t && base != null && sig(t) !== base); }
  pill.addEventListener('click', refreshPage);
  var hiddenAt = 0;
  D.addEventListener('visibilitychange', function () {
    if (D.hidden) { hiddenAt = Date.now(); return; } age(); mkTick(true); kick(); var away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (stale()) poll().then(function (t) { if (changed(t)) { if (away > 60000) refreshPage(); else showPill(); } });   // 1분 넘게 자리를 비웠다 돌아왔고 시세가 달라졌으면 알아서 갱신
  });
  setInterval(function () { age(); if (!D.hidden && stale()) poll().then(function (t) { if (changed(t)) showPill(); }); }, 30000);

  /* ───────── 9. 미국 장 시간 ───────── */
  // 휴장일·조기 마감(오후 1시)은 뉴욕증권거래소 공지 기준(../neon/neon.js 와 같은 목록). 목록에 없는 해는 주말만 가린다.
  var HOL = '2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25';
  var EARLY = '2026-11-27 2026-12-24 2027-11-26 2028-07-03 2028-11-24';
  var nyFmt = null; try { nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) {}
  function ny(ts) { var o = {}; nyFmt.formatToParts(new Date(ts)).forEach(function (p) { o[p.type] = p.value; }); return { wd: o.weekday, key: o.year + '-' + o.month + '-' + o.day, sec: (+o.hour % 24) * 3600 + (+o.minute) * 60 + (+o.second) }; }
  function trading(p) { return p.wd !== 'Sat' && p.wd !== 'Sun' && HOL.indexOf(p.key) < 0; }
  function at(ts, p, addDays, sec) { var g = ts + ((addDays * 86400) + sec - p.sec) * 1000, q = ny(g), diff = sec - q.sec; if (diff > 43200) diff -= 86400; if (diff < -43200) diff += 86400; return g + diff * 1000; }   // 뉴욕 시각의 실제 시각(서머타임을 넘어가도 맞게)
  var MK = { until: 0 }, mk = $('#mk'), mkT = $('#mk-t'), mkC = $('#mk-c');
  function mkCalc(now) {
    var p = ny(now), OPEN = 34200, close = EARLY.indexOf(p.key) >= 0 ? 46800 : 57600, tr = trading(p);
    if (tr && p.sec >= OPEN && p.sec < close) return { s: 'open', t: '정규장', l: '마감', until: at(now, p, 0, close) };
    if (tr && p.sec < OPEN) return { s: p.sec >= 14400 ? 'pre' : 'closed', t: p.sec >= 14400 ? '프리마켓' : '장 마감', l: '개장', until: at(now, p, 0, OPEN) };
    for (var k = 1; k < 12; k++) { if (trading(ny(at(now, p, k, 43200)))) break; } var post = tr && p.sec >= close && p.sec < 72000;
    return { s: post ? 'post' : 'closed', t: post ? '애프터마켓' : tr ? '장 마감' : '휴장', l: '개장', until: at(now, p, k, OPEN) };
  }
  function mkTick(force) {
    if (!nyFmt) { mkT.textContent = ''; return; } var now = Date.now();
    if (force || !MK.until || now >= MK.until || now - MK.at > 60000) {
      MK = mkCalc(now); MK.at = now;
      if (MK.s === 'open' && T && T.mkt && T.mkt.v === 'closed' && now - T.mkt.at < 25 * 60000) { MK.s = 'closed'; MK.t = '휴장'; MK.until = 0; MK.l = ''; }   // 자료 점검 로봇이 '닫힘'이라고 알려 왔으면 임시 휴장으로 본다
      mkT.textContent = MK.t;
    }
    var left = MK.until ? Math.max(0, Math.round((MK.until - now) / 1000)) : -1, s = MK.s;
    if (left < 0) mkC.textContent = ''; else { var d = Math.floor(left / 86400), h = Math.floor(left % 86400 / 3600), m = Math.floor(left % 3600 / 60); mkC.textContent = MK.l + ' ' + (d ? d + '일 ' : '') + h + ':' + two(m) + ':' + two(left % 60); }
    if ((s === 'pre' || s === 'closed') && left >= 0 && left <= 1800) s = 'soon'; if (mk.dataset.s !== s) mk.dataset.s = s;
  }
  setInterval(function () { if (!D.hidden) { mkTick(false); fwClock(); } }, 1000);

  /* ───────── 10. 무대: 화면 맨 위의 하늘(드론 숫자 · 도시 · 강) ───────── */
  var hero = $('#hero'), hT = $('#h-t'), hS = $('#h-s'), hN = $('#h-num'), sigs = $('#sigs'), riv = $('#riv');
  var HERO = { kind: '', h: 0, top: 0, hy: 0, w: 0, key: '' }, SKY = null, GLOK = !!(W.SkyShow && W.WebGL2RenderingContext), DISP = '"SW Disp","Black Han Sans","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
  function heroH(kind) {
    if (!GLOK) return kind === 'fw' ? 372 : 176;
    var vh = W.innerHeight, wide = W.innerWidth >= 960;
    if (kind === 'fw') return Math.round(wide ? clamp(vh - 92, 600, 880) : clamp(vh - 90 - 58, 540, 780));
    return wide ? 318 : 252;
  }
  function skyTall() { return HERO.w > 700 ? 104 : 74; }                   // 종가 도시의 키
  function measure() {                                    // 무대의 크기와 물가의 자리(문서 기준)
    var r = hero.getBoundingClientRect(); HERO.top = r.top + W.scrollY; HERO.left = r.left; HERO.w = r.width; HERO.h = r.height; HERO.hy = HERO.top + HERO.h - (HERO.kind === 'fw' ? (W.innerWidth >= 960 ? 150 : 152) : 34);
    if (SKY) { SKY.place({ hy: HERO.hy, rb: HERO.top + HERO.h + (HERO.kind === 'fw' ? 130 : 70), cx: HERO.left + HERO.w / 2 - W.innerWidth / 2 }); if (HERO.num) SKY.formAt(HERO.left + HERO.w / 2, HERO.top + HERO.num.ry); }
  }
  function heroTitle(d) { var h = d.querySelector('.wrap > header h1'); if (CUR.slug === 'fedwatch' || !h) return; var c = h.cloneNode(true); $$('.tag,small', c).forEach(function (x) { x.remove(); }); var t = (c.textContent || '').replace(/\s+/g, ' ').trim(); if (t) hT.textContent = t; }

  var SER = { analysis: 'TQQQ', board: 'TQQQ', soxl: 'SOXL', mstr: 'MSTR', btc: 'BTC', cfg: 'CFG', fg: 'FG' }, fgP = null;
  function fromPlot(st) {                                 // 자료 묶음에 없는 종목(NDX)은 본문 일봉 그래프에 올라와 있는 종가로
    var gd = st && st.gd, t = gd && gd.data && gd.data.filter(function (x) { return x.close && x.close.length > 45; })[0]; if (!t) return null; var n = t.close.length;
    return series(Array.prototype.slice.call(t.close, n - NDAY - 1), Array.prototype.slice.call(t.x, n - NDAY - 1));
  }
  function serOf(slug, quiet) {
    if (slug === 'ndx') { var s = fromPlot(CUR); return s ? { k: 'NDX', s: s, name: '나스닥100' } : null; }
    var k = SER[slug] || 'S&P500', a = T && T.s ? T.s[k] : null;
    if (k === 'FG' && !a && T && !quiet && !fgP) fgP = getJSON('fg_hist.json').then(function (d) { fgP = null; if (d && d.v && T) { T.s.FG = series(d.v, d.d); if (CUR && CUR.slug === 'fg') heroFor('fg', false); } });
    return a ? { k: k, s: a, name: k === 'S&P500' ? 'S&P500' : k } : null;
  }
  function itemOf(k) { return T ? T.items.filter(function (i) { return i.k === k; })[0] : null; }
  function kday(md) { var p = String(md).split('/'); return p[0] + '월 ' + p[1] + '일'; }

  function heroFor(slug, fresh) {
    var kind = slug === 'fedwatch' ? 'fw' : 'day', p = page(slug);
    if (fresh || HERO.kind !== kind) {
      HERO.kind = kind; HERO.key = ''; hero.dataset.kind = kind; hero.style.height = heroH(kind) + 'px'; sigs.innerHTML = ''; PG.day = null; PG.i = 0; hN.textContent = '';
      if (kind === 'fw') { hT.textContent = '다음 FOMC에서 금리를 올릴 확률'; hS.innerHTML = '&nbsp;'; riv.innerHTML = '<div class="barge" id="barge" aria-hidden="true"></div><div class="odds" id="odds" role="group" aria-label="결과별 확률, 누르면 드론이 그 숫자로 바뀝니다"></div><div class="meets" id="meets" role="group" aria-label="FOMC 회의 고르기"></div>'; }
      else { hT.textContent = p ? p.t : slug; hS.textContent = ''; riv.innerHTML = '<p class="cap" id="cap"></p>'; if (CUR && CUR.slug === slug && CUR.doc) try { heroTitle(CUR.doc); } catch (e) {} }
      measure(); if (SKY) { SKY.clear(); SKY.formOff(); SKY.city({ kind: 'none', list: [] }); }
    }
    if (kind === 'fw') { fwBoot(); return; }
    var z = slug === 'fg' || slug === 'cfg', q = serOf(slug), it = z ? itemOf(slug === 'fg' ? '공탐' : '가상자산 공탐') : q ? itemOf(q.k) : null;
    if (!q && !it) return; var v = q ? q.s.v : [], d = q ? q.s.d : [], n = v.length, c = z ? null : it ? it.c : pct(v[n - 1], v[n - 2]);
    var key = slug + (z ? it && it.v : c + ':' + v[n - 1]) + n + HERO.w; if (key === HERO.key) return; HERO.key = key;
    var day = d[n - 1] ? kday(d[n - 1]) : '', fin = q && q.k !== 'BTC' && !z ? (T && T.live ? ' 장중 ' : ' 종가 ') : ' ';
    hS.textContent = z ? (it ? (slug === 'fg' ? '오늘 지수, ' : '지금 지수, ') + ZKR[it.z] : '') : (q.k === 'S&P500' ? 'S&P500 ' : '') + day + fin + (q.k === 'BTC' ? '시세 ' : '') + price(it ? it.p : v[n - 1]);
    var txt = z ? String(it ? it.v : Math.round(v[n - 1])) : (c > 0.004 ? '▲' : c < -0.004 ? '▼' : '') + Math.abs(c).toFixed(2) + '%', zi = z ? (it ? it.z : 2) : null;
    var col = z ? [['#ff8a5a', '#ff1f3f'], ['#ffd24a', '#ff7a1a'], ['#ffffff', '#8fa8ff'], ['#e6ff5a', '#4ae06a'], ['#a8ff5a', '#00c86a']][zi] : c >= 0 ? ['#c6ff4a', '#00cf7a'] : ['#ff9a4a', '#ff1742'];
    hN.textContent = txt; hN.style.color = z ? ZCOL[zi] : c >= 0 ? UPC : DNC;
    PG.day = q ? { v: v, d: d, z: z ? (slug === 'fg' ? [25, 45, 55, 75] : [20, 40, 60, 80]) : null, mx: 0 } : null; if (PG.day) for (var i = 1; i < n; i++) PG.day.mx = Math.max(PG.day.mx, Math.abs(v[i] / v[i - 1] - 1));
    if (PG.day) { PG.day.cap = z ? '탑 하나가 하루, 최근 ' + (n - 1) + '일' : (q.k === 'S&P500' ? 'S&P500 ' : '') + '탑 하나가 하루, 최근 ' + (n - 1) + (q.k === 'BTC' ? '일' : '거래일'); capSet(n - 1); }
    if (!SKY) return; SKY.place({ hc: z ? ZCOL[zi] : c >= 0 ? '#1fd38a' : '#ff3350' }); if (PG.day) dayCity(); droneText(txt, col, fresh); stillFrame();
  }
  function capSet(i) {                                     // 지금 터진 불꽃이 어느 날인지
    var c = $('#cap'), P = PG.day; if (!c || !P) return; var g = P.z ? null : pct(P.v[i], P.v[i - 1]);
    c.innerHTML = '<span>' + esc(P.cap) + '</span><b class="' + (P.z ? '' : g >= 0 ? 'up' : 'dn') + '">' + kday(P.d[i]) + ' ' + (P.z ? Math.round(P.v[i]) : (g >= 0 ? '▲' : '▼') + Math.abs(g).toFixed(2) + '%') + '</b>';
  }
  function dayCity() {                                     // 하루 = 탑 하나. 앞뒤로 흩어 두되 화면에 보이는 높이는 값 그대로가 되게 깊이만큼 늘린다
    var P = PG.day, v = P.v, n = v.length - 1, u = HERO.w * 0.95 / n, px = skyTall(), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), sp = hi - lo || 1, zf = 60, list = [];
    for (var i = 1; i <= n; i++) {
      var z = ((i * 0.618) % 1) * 9, c = P.z ? ZCOL[zone5.apply(null, [v[i]].concat(P.z))] : v[i] >= v[i - 1] ? '#1fe08c' : '#ff3d55', h = (10 + (v[i] - lo) / sp * (px - 10)) / u * (zf + z) / zf;
      list.push({ x: (i - (n + 1) / 2) * (zf + z) / zf, z: z, w: 0.8, d: 0.8, h: h, c: c, k: i === n ? 1.5 : 0.85, dens: 0.78, row: null, seed: (i * 0.377) % 1 });
    }
    P.u = u; P.px = px; SKY.city({ kind: 'day' + n, list: list, u: u, zf: zf, dz: 1, camY: 1.1, camX: 0, sway: 0.5, cell: Math.max(1, 26 / u), quay: P.z ? '#ffcf5a' : v[n] >= v[n - 1] ? '#2ef29a' : '#ff4560' });
  }
  function droneText(txt, col, burst) {
    if (!SKY || !txt) return; var fw = HERO.kind === 'fw', wide = HERO.w > 700, top = fw ? 96 : wide ? 92 : 66, bot = fw ? HERO.hy - HERO.top - fwTall() - 26 : HERO.h - 34 - skyTall() + (wide ? 4 : 2);
    var o = { lines: [{ t: txt, s: 100 }], font: DISP, c: col, x: HERO.left + HERO.w / 2, y: HERO.top + (top + bot) / 2, w: Math.min(HERO.w * 0.9, fw ? 640 : 420), h: Math.min(bot - top, fw ? 230 : 120), pitch: fw ? (wide ? 6.2 : 4.5) : (wide ? 4.4 : 3.6), dur: RM ? 0.01 : burst ? 1.9 : 1.6 };
    if (burst && !RM && sky.on) { o.from = 'burst'; } o.ry = o.y - HERO.top; HERO.num = o; loadDisp().then(function () { if (HERO.num === o) { SKY.form(o); stillFrame(); } });
  }
  var dispP = null;
  function loadDisp() { if (!dispP) dispP = D.fonts && D.fonts.load ? Promise.race([D.fonts.load('40px "SW Disp"', '85.0%'), new Promise(function (r) { setTimeout(r, 1800); })]).catch(function () {}) : Promise.resolve(); return dispP; }

  /* ── FedWatch 무대 ── */
  var FW = { J: null, k: 0, o: 'hike', key: '', t: 0 }, ON = { hike: '인상', hold: '동결', cut: '인하' };
  var DCOL = { hike: ['#ffe066', '#ff4d00'], hold: ['#ffffff', '#8fa8ff'], cut: ['#a8ecff', '#1f6bff'] };
  function f1(v) { return (+v).toFixed(1); }
  function nthSunday(y, m, n) { var d = new Date(Date.UTC(y, m, 1)); return Date.UTC(y, m, 1 + (7 - d.getUTCDay()) % 7 + 7 * (n - 1)); }
  function announce(ds) { var a = ds.split('-').map(Number), t = Date.UTC(a[0], a[1] - 1, a[2]), dst = t >= nthSunday(a[0], 2, 2) && t < nthSunday(a[0], 10, 1); return Date.UTC(a[0], a[1] - 1, a[2], dst ? 18 : 19); }   // 원래 화면과 같은 식(미국 동부 오후 2시)
  function fwTall() { return clamp((HERO.hy - HERO.top) * 0.36, 120, 270); }
  function fwBoot() {
    if (FW.J) { fwShow(FW.J, true); return; } var c = lget('sw-fw-v1'); if (c && c.fw && c.fw.meets && c.fw.meets.length && announce(c.fw.meets[0].date) > Date.now() - 864e5) fwShow(c, true);
    fetch('../fedwatch.json?' + Math.floor(Date.now() / 60000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (J) { if (J) fwShow(J, !FW.J); });
  }
  function fwShow(J, fresh) {
    var F = J && J.fw; if (!F || !F.meets || !F.meets.length) { if (!FW.J) hS.textContent = '선물 가격을 아직 받지 못했습니다. 15분 안에 다시 계산합니다.'; return; }
    FW.J = { ts: J.ts, fw: F }; lset('sw-fw-v1', FW.J); if (HERO.kind !== 'fw') return; if (FW.k >= F.meets.length) FW.k = 0;
    fwCity(F, fresh); fwPanel(fresh);
  }
  function fwPanel(burst) {                                // 고른 회의·결과를 글과 드론에
    var F = FW.J.fw, M = F.meets, k = FW.k, m = M[k], o = FW.o, dd = m.date.split('-'), when = (+dd[1]) + '월 ' + (+dd[2]) + '일';
    hT.textContent = k ? when + ' 회의 뒤 금리가 ' + { hike: '지금보다 높을', hold: '지금 그대로일', cut: '지금보다 낮을' }[o] + ' 확률' : '다음 FOMC에서 금리를 ' + { hike: '올릴', hold: '그대로 둘', cut: '내릴' }[o] + ' 확률';
    fwClock(); var txt = f1(m[o]) + '%', bar = $('#barge'), od = $('#odds'), mt = $('#meets'); hN.textContent = txt; hN.style.color = { hike: '#ff9a2e', hold: '#dfe6ff', cut: '#4ab8ff' }[o];
    var un = units([m.cut, m.hold, m.hike]), cl = ['cut', 'hold', 'hike'], h = ''; un.forEach(function (n, i) { for (var j = 0; j < n; j++) h += '<i class="' + cl[i] + '"></i>'; }); if (bar._h !== h) { bar._h = h; bar.innerHTML = h; bar._x = null; }
    od.innerHTML = cl.map(function (c) { return '<button type="button" data-o="' + c + '" class="' + c + '" aria-pressed="' + (c === o) + '"><i></i>' + ON[c] + ' <b>' + f1(m[c]) + '%</b></button>'; }).join('');
    mt.innerHTML = M.map(function (x, i) { return '<button type="button" data-k="' + i + '" aria-pressed="' + (i === k) + '" aria-label="' + esc(x.date) + ' 회의, 인상 ' + f1(x.hike) + '%"><b>' + mdOf(x.date) + '</b><span>' + f1(x.hike) + '</span></button>'; }).join('');
    if (SKY) { SKY.focus(k, fwCenter(m)); droneText(txt, DCOL[o], burst); SKY.place({ hc: '#ff7a2e' }); fwSigs(); stillFrame(); }
  }
  function units(p) { var s = p[0] + p[1] + p[2] || 1, q = p.map(function (v) { return v / s * 100; }), f = q.map(Math.floor), left = 100 - f[0] - f[1] - f[2], ord = [0, 1, 2].sort(function (a, b) { return (q[b] - f[b]) - (q[a] - f[a]); }); for (var i = 0; i < left; i++) f[ord[i % 3]]++; return f; }
  function fwClock() {
    if (HERO.kind !== 'fw' || !FW.J) return; var m = FW.J.fw.meets[FW.k], t = announce(m.date), ms = t - Date.now(), q = new Date(t + 9 * 36e5), wd = '일월화수목금토'.charAt(q.getUTCDay());
    var s = Math.floor(Math.max(0, ms) / 1000), d = Math.floor(s / 86400), tx = '한국 ' + (q.getUTCMonth() + 1) + '월 ' + q.getUTCDate() + '일(' + wd + ') ' + two(q.getUTCHours()) + ':' + two(q.getUTCMinutes()) + ' 발표';
    hS.innerHTML = tx + (ms > 0 ? ' <b>' + (d ? d + '일 ' : '') + two(Math.floor(s % 86400 / 3600)) + ':' + two(Math.floor(s % 3600 / 60)) + ':' + two(s % 60) + '</b> 남음' : ' <b>발표됨</b>');
  }
  var FC = { ks: [], u: 1, H: 1, n: 0 };
  function fwCenter(m) { var a = 0, b = 0; FC.ks.forEach(function (k, i) { var p = m.probs[k] || 0; a += p * (i - (FC.n - 1) / 2); b += p; }); return b ? clamp(a / b, -2, 2) * 0.75 : 0; }
  function fwCity(F) {
    if (!SKY) return; var M = F.meets, cur = Math.round(F.lo * 100), set = {}, n, list = [], s = 5, r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    M.forEach(function (m) { Object.keys(m.probs).forEach(function (k) { if (m.probs[k] >= 0.5) set[k] = 1; }); }); var ks = Object.keys(set).map(Number).sort(function (a, b) { return a - b; }); set = {}; for (var x = ks[0]; x <= ks[ks.length - 1]; x += 25) set[x] = 1; ks = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
    n = ks.length; var u = Math.min(HERO.w * 0.94 / Math.max(n, 5), 104), Hu = fwTall() / u; FC = { ks: ks, u: u, H: Hu, n: n, cur: cur };
    M.forEach(function (m, row) {
      var best = null; ks.forEach(function (k, i) {
        var p = m.probs[k] || 0; if (p < 0.05) return; var st = Math.round((k - cur) / 25), c = st < 0 ? '#2f9bff' : st === 0 ? '#dbe4ff' : ['#ffae3a', '#ff7a1a', '#ff4a24', '#ff2f4a', '#ff3d8a'][Math.min(4, st - 1)], b = { x: i - (n - 1) / 2, z: 0, w: 0.66, d: 0.62, h: p / 100 * Hu + 0.03, c: c, k: 1, dens: 0.8, row: row, seed: (row * 7 + i * 3) * 0.137 % 1 };
        list.push(b); if (!best || b.h > best.h) best = b;
      });
      if (best) list.push({ x: best.x, z: 0, w: 0.05, d: 0.05, h: best.h + 0.3 * Math.min(1, 60 / u), c: best.c, k: 1.4, dens: 0, row: row, seed: 0.5 });   // 회의마다 가장 유력한 구간에는 첨탑
    });
    for (var i = 0; i < 150; i++) { var z = 1 + r() * 13, bx = (r() - 0.5) * (26 + z * 2.2); if (Math.abs(bx) < n / 2 + 0.5 && z < 13) { r(); r(); r(); r(); r(); continue; } list.push({ x: bx, z: z, w: 0.5 + r() * 0.6, d: 0.5 + r() * 0.5, h: (0.35 + Math.pow(r(), 2.2) * 2.4) * Hu / 3.2, c: '#8fa4ff', k: 0, dens: 0.1 + r() * 0.32, row: null, seed: r() }); }   // 둘레의 어두운 건물은 배경(값 아님)
    for (i = 0; i < 80; i++) list.push({ x: (r() - 0.5) * 46, z: 13.5 + r() * 4, w: 0.8 + r() * 1.1, d: 0.6, h: (0.5 + Math.pow(r(), 1.6) * 3) * Hu / 3.2, c: '#8fa4ff', k: 0, dens: 0.1 + r() * 0.25, row: null, seed: r() });
    SKY.city({ kind: 'fw' + n + list.length, list: list, u: u, zf: 9, dz: 1.5, camY: 2.2 * Math.max(0.7, Hu / 3.2), camX: fwCenter(M[FW.k]), quay: '#ffb14a', cell: 1.1 * Math.max(0.8, 52 / u) });
  }
  function fwSigs() {                                      // 앞줄 탑 위의 이름표: 구간과 확률
    var m = FW.J.fw.meets[FW.k], l = FC.ks.map(function (k, i) { return { k: k, i: i, p: m.probs[k] || 0 }; }).filter(function (x) { return x.p >= 7; }).sort(function (a, b) { return b.p - a.p; }).slice(0, 4);
    sigs.innerHTML = l.map(function (x) { return '<span data-x="' + (x.i - (FC.n - 1) / 2) + '" data-h="' + (x.p / 100 * FC.H + 0.03) + '"><b>' + f1(x.p) + '%</b>' + (x.k / 100).toFixed(2) + '~' + ((x.k + 25) / 100).toFixed(2) + '</span>'; }).join('');
  }
  function sigPlace() {
    if (HERO.kind !== 'fw' || !SKY || !sigs.firstChild) return; var q = SKY.state(), off = Math.abs(q.row - q.rowTo), y0 = HERO.top - W.scrollY; sigs.style.opacity = clamp(1 - off * 2.4, 0, 1).toFixed(2);
    for (var e = sigs.firstChild; e; e = e.nextSibling) { var p = SKY.project(+e.dataset.x, q.row, +e.dataset.h); e.style.transform = 'translate3d(' + (p.x - HERO.left).toFixed(1) + 'px,' + (p.y - y0).toFixed(1) + 'px,0)'; }
  }
  riv.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button') : null; if (!b || !FW.J) return; buzz();
    if (b.dataset.o) FW.o = b.dataset.o; if (b.dataset.k) { FW.k = +b.dataset.k; if (!(FW.J.fw.meets[FW.k][FW.o] >= 0.05)) FW.o = 'hike'; } FW.t = sky.t; PG.bag = []; fwPanel(false); volley(3);
  });

  /* 본문(FedWatch): 다음 회의 셋에는 불꽃 그림, 뉴스에는 갈래 색 */
  function burstSVG(p) {                                   // 살 100개 = 100%. 길이는 모양일 뿐, 색의 수가 값이다
    var n = units(p), cl = ['cut', 'hold', 'hike'], s = '', i = 0;
    n.forEach(function (c, j) { for (var q = 0; q < c; q++, i++) { var a = (i + 0.5) / 100 * 6.28318 - 1.5708, l = 35 + ((i * 37) % 11), x = Math.cos(a), y = Math.sin(a); s += '<g class="' + cl[j] + '" style="--i:' + i + '"><path d="M' + (50 + x * 12).toFixed(1) + ' ' + (50 + y * 12).toFixed(1) + 'L' + (50 + x * l).toFixed(1) + ' ' + (50 + y * l).toFixed(1) + '" pathLength="1"/><circle cx="' + (50 + x * (l + 1.5)).toFixed(1) + '" cy="' + (50 + y * (l + 1.5)).toFixed(1) + '" r="1.05"/></g>'; } });
    return '<svg class="sw-burst" viewBox="0 0 100 100" aria-hidden="true">' + s + '</svg>';
  }
  var CATS = [[/연준|금리|환율|금융|보험/, 'c1'], [/증시|비트코인|산업|기업|경제/, 'c2'], [/물가|소비|부동산/, 'c3'], [/반도체|AI|일자리/, 'c4'], [/정책|세금|정치/, 'c5']];
  function fwPage(st, d, w) {
    var hr = d.getElementById('hero'), mn = d.getElementById('minis'); if (st.slug === 'fedwatch') d.documentElement.classList.add('sw-fw');
    d.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="sw-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb347" stop-opacity=".62"/><stop offset=".2" stop-color="#ff7a1f" stop-opacity=".34"/><stop offset="1" stop-color="#c4210a" stop-opacity=".06"/></linearGradient></defs></svg>');
    function minis() { $$('.mini', mn).forEach(function (m) { if (m.querySelector('.sw-burst')) return; var p = $$('.bar3 i', m).map(function (i) { return parseFloat(i.style.width) || 0; }); if (p.length !== 3) return; m.insertAdjacentHTML('afterbegin', burstSVG(p)); var g = m.querySelector('.sw-burst'); g.dataset.swIn = 'sw-open'; if (!RM && w.IntersectionObserver) { g.classList.add('sw-veil'); st.veiled.push(g); getIO(st).observe(g); } else g.classList.add('sw-open'); }); checkVeiled(st); }
    function heads() { $$('.s10 li > b', d).forEach(function (b) { if (b.dataset.c) return; var t = b.textContent, c = 'c0'; CATS.some(function (x) { if (x[0].test(t)) { c = x[1]; return true; } return false; }); b.dataset.c = c; }); $$('.blkw a', d).forEach(function (a, i) { a.style.setProperty('--k', i); }); }
    function sync() { var F = null; try { F = w.eval('FW'); } catch (e) {} if (F && F.fw && st === CUR && (!FW.J || F.ts !== FW.J.ts)) fwShow(F, false); }
    if (mn) new w.MutationObserver(minis).observe(mn, { childList: true }); if (hr) new w.MutationObserver(function () { setTimeout(sync, 0); }).observe(hr, { childList: true });
    new w.MutationObserver(heads).observe(d.querySelector('.wrap'), { childList: true, subtree: true }); minis(); heads();
  }

  /* ───────── 11. 불꽃 순서 ───────── */
  var PG = { next: 0, i: 0, n: 0, bag: [], day: null }, sky = { on: lget('sw-on') !== false && !RM, t: 0, last: 0, raf: 0, slow: 0, cnt: 0, cap: 0, err: 0 }, CAPS = [2, 1.5, 1.15, 0.85];
  var BIG = ['mum', 'willow', 'dahlia', 'palm', 'willow'], MID = ['peony', 'mum', 'strobe', 'dahlia', 'willow', 'saturn', 'peony'], SMALL = ['pop', 'peony', 'strobe'];
  function fwDraw() {                                      // 스무 발 묶음 안의 색 비율을 확률에 맞춘다(섞어서)
    if (!PG.bag.length) { var m = FW.J.fw.meets[FW.k], u = [m.cut, m.hold, m.hike].map(function (v) { return v / 5; }), f = u.map(Math.round), cl = ['cut', 'hold', 'hike']; f.forEach(function (n, i) { for (var j = 0; j < n; j++) PG.bag.push(cl[i]); }); if (!PG.bag.length) PG.bag.push('hike'); PG.bag.sort(function () { return Math.random() - 0.5; }); }
    return PG.bag.pop();
  }
  function tube(o) {                                       // 바지선의 발사관 하나(그 색 가운데 아무거나) → 화면 자리
    var b = $('#barge'); if (!b || !b.children.length) return null; if (!b._x) { var r0 = b.getBoundingClientRect(); b._x = { l: r0.left, w: r0.width / b.children.length, y: r0.top + W.scrollY }; }
    var c = [], i; for (i = 0; i < b.children.length; i++) if (b.children[i].className === o) c.push(i); if (!c.length) return null; i = pick(c); var e = b.children[i]; if (e.animate) e.animate([{ transform: 'translateY(0) scaleY(1)', filter: 'brightness(3)' }, { transform: 'translateY(-7px) scaleY(1.5)', filter: 'brightness(4)', offset: 0.18 }, { transform: 'none', filter: 'brightness(1)' }], { duration: 760, easing: 'ease-out' });
    return { x: b._x.l + (i + 0.5) * b._x.w, y: b._x.y - W.scrollY };
  }
  function isAway() { return W.scrollY > (HERO.kind === 'fw' ? HERO.top + HERO.h - W.innerHeight * 0.42 : HERO.h * 0.55); }   // 무대를 지나 본문을 읽는 중인가
  function shot(o) {                                       // o = { force: 어느 색, wait }
    if (!SKY) return; o = o || {}; var y = W.scrollY, w = W.innerWidth, vh = W.innerHeight, away = isAway(), fw = HERO.kind === 'fw', q = { wait: o.wait || 0 }, pal, big = o.big || Math.random() < 0.3;
    if (fw && FW.J) {
      var k = o.force || fwDraw(); pal = FIRE[k]; q.kind = pick(big ? BIG : MID); q.size = big ? rnd(1.1, 1.45) : rnd(0.66, 1.05); q.c = pick(pal); q.c2 = pick(pal); q.tag = k;
      if (!away) { var t = tube(k); if (t) { q.sx = t.x; q.sy = t.y; } var g0 = HERO.top - y, sk = HERO.hy - y; q.x = clamp((t ? t.x : w / 2) + rnd(-90, 90), HERO.left + 34, HERO.left + HERO.w - 34); q.y = clamp(rnd(g0 + 128, sk - fwTall() * 0.6), 150, vh * 0.7); }
    } else if (PG.day) {
      var P = PG.day, n = P.v.length - 1; PG.i = PG.i >= n ? 1 : PG.i + 1; var i = PG.i, g = P.v[i] / P.v[i - 1] - 1, a = P.mx ? Math.abs(g) / P.mx : 0.5, z = P.z ? zone5.apply(null, [P.v[i]].concat(P.z)) : 0; pal = P.z ? FIRE['z' + z] : FIRE[g >= 0 ? 'up' : 'dn']; if (P.z) a = Math.abs(P.v[i] - 50) / 50;
      q.kind = a > 0.6 ? pick(BIG) : a > 0.25 ? pick(MID) : pick(SMALL); q.size = 0.5 + a * 0.8; q.c = pick(pal); q.c2 = pick(pal); q.day = i;
      if (!away) { var pr = SKY.project((i - (n + 1) / 2), 0, 0); q.sx = pr.x; q.sy = HERO.hy - y - 8; q.x = clamp(pr.x + rnd(-24, 24), HERO.left + 20, HERO.left + HERO.w - 20); q.R = HERO.w > 700 ? 120 : 84; q.y = clamp(HERO.top - y + rnd(70, 150), 60, vh); q.rise = 0.7; }
      setTimeout(function () { if (PG.day === P && HERO.kind === 'day') { capSet(i); SKY.hot(i - 1); } }, (q.wait + (away ? 0.95 : 0.7)) * 1000);
      if (!away && Math.random() < 0.6) { var g2 = skyGap(vh, HERO.top + HERO.h - y); SKY.fire({ kind: pick(MID), c: q.c, c2: q.c2, size: rnd(0.7, 1.1), x: rnd(0.08, 0.92) * w, y: g2 ? rnd(g2[0], g2[1]) : rnd(0.55, 0.85) * vh, sy: vh + 10, wait: 0.45 + q.wait }); }   // 본문 쪽 하늘에서도 한 발
    } else { pal = FIRE.gold; q.kind = pick(MID); q.size = rnd(0.6, 1); q.c = pick(pal); q.c2 = pick(pal); }
    if (q.x == null) {                                      // 본문을 읽는 중: 유리 칸에 가리지 않는 하늘(제목 자리·칸 사이)을 골라 터진다
      var gap = Math.random() < 0.75 ? skyGap(vh) : null; q.x = rnd(0.08, 0.92) * w; q.y = gap ? rnd(gap[0], gap[1]) : rnd(0.14, 0.72) * vh; q.sy = vh + 10; if (gap) q.size = Math.max(q.size || 1, 0.8);
    }
    SKY.fire(q);
  }
  function fan() {                                         // 바지선을 따라 솟는 분수: 발사관 색 그대로
    var b = $('#barge'); if (!SKY || !b || !b.children.length) return; var r = b.getBoundingClientRect(), n = HERO.w > 700 ? 9 : 6; if (r.top < 0 || r.top > W.innerHeight) return;
    for (var i = 0; i < n; i++) { var f = (i + 0.5) / n, c = b.children[Math.min(99, Math.floor(f * 100))].className, p = FIRE[c] || FIRE.gold; SKY.fire({ kind: 'mine', c: pick(p), c2: pick(p), size: rnd(0.85, 1.1), R: HERO.w > 700 ? 190 : 122, x: r.left + f * r.width, y: r.top + 4, rise: 0, wait: Math.abs(i - (n - 1) / 2) * 0.09, front: true }); }
  }
  function skyGap(vh, from) {
    var st = CUR; if (!st || !st.doc || !st.shown) return null; var fr = st.f.getBoundingClientRect(), r = [], y = Math.max(92, from || 0), g = [];
    $$('.sw-lt, .sw-fw .minis', st.doc).forEach(function (l) { var b = l.getBoundingClientRect(); if (!b.height) return; var a = fr.top + b.top, z = a + b.height; if (z > y && a < vh) r.push([a, z]); }); r.sort(function (a, b) { return a[0] - b[0]; });
    r.forEach(function (x) { if (x[0] - y > 44) g.push([y + 10, x[0] - 14]); y = Math.max(y, x[1]); }); if (vh - 60 - y > 60) g.push([y + 14, vh - 80]); return g.length ? pick(g) : null;
  }
  function volley(n) { if (!SKY || !sky.on || D.hidden) return; for (var i = 0; i < n; i++) shot({ wait: i * 0.16 }); PG.next = sky.t + 1.4; }
  function program(t) {
    if (t < PG.next) return; if (SKY.busy() > (SKY.S.lite ? 4 : 9)) { PG.next = t + 0.25; return; } PG.n++; var away = isAway();
    if (HERO.kind === 'fw' && !away) {
      if (PG.n % 13 === 0) { fan(); for (var i = 0; i < 4; i++) shot({ wait: 0.5 + i * 0.16, big: true }); PG.next = t + 2.3; }     // 열세 발마다 한바탕: 바지선에서 분수가 솟고 큰 꽃이 이어진다
      else { shot(); PG.next = t + rnd(0.32, 0.85); }
    }
    else { shot(); PG.next = t + (away ? rnd(0.8, 1.7) : rnd(0.75, 1.1)); }
  }
  hero.addEventListener('click', function (e) {            // 하늘을 톡 누르면 그 자리에서 터진다(밀어 올릴 때는 아님)
    if (!SKY || !sky.on || (e.target.closest && e.target.closest('button'))) return; var pal = HERO.kind === 'fw' ? FIRE[FW.o] : FIRE.gold; SKY.fire({ kind: pick(MID), c: pick(pal), c2: pick(pal), size: rnd(0.8, 1.15), x: e.clientX, y: e.clientY, rise: 0.5 });
  });

  /* ───────── 12. 돌리기 ───────── */
  function resize() {
    var c = $('#sky'), w = c.clientWidth, h = c.clientHeight; if (SKY && (SKY.S.w !== w || Math.abs(SKY.S.h - h) > 2)) SKY.resize(w, h);
    var nh = heroH(HERO.kind || 'day'), wc = HERO.vw !== W.innerWidth; if (wc || Math.abs(nh - HERO.h) > 90) hero.style.height = nh + 'px'; HERO.vw = W.innerWidth; var ow = HERO.w; measure(); var b = $('#barge'); if (b) b._x = null;
    if (ow !== HERO.w || wc) { HERO.key = ''; if (HERO.kind === 'fw' && FW.J) { fwCity(FW.J.fw); fwPanel(false); } else if (HERO.kind === 'day' && CUR) heroFor(CUR.slug, false); }
    placeInd(true); if (CUR && CUR.sync) CUR.sync(); stillFrame();
  }
  function draw(dt) {
    var y = W.scrollY; SKY.place({ scroll: y, dim: 1 - 0.2 * clamp((y - HERO.h * 0.55) / 300, 0, 1) }); SKY.frame(sky.t, dt); sigPlace();
  }
  function loop(ts) {
    sky.raf = 0; if (D.hidden || !sky.on || !SKY) return; sky.raf = requestAnimationFrame(loop); var gap = ts - sky.last, inHero = W.scrollY < HERO.top + HERO.h - 80, idle = ts - sky.touch > 180000;
    if (gap < (SKY.soft && !W.__hq ? 62 : idle ? 48 : inHero ? 14 : 30)) return; var dt = Math.min(0.1, gap / 1000); sky.last = ts; sky.t += dt; try { program(sky.t); draw(dt); sky.err = 0; } catch (e) { if (++sky.err > 5) { if (W.console) console.error(e); cancelAnimationFrame(sky.raf); sky.raf = 0; skyFail(); return; } }
    /* 기기가 버거워하면 그림의 곱기를 한 단계씩 낮춘다 */
    if (inHero && !idle && gap < 300) { sky.slow = sky.slow * 0.95 + gap * 0.05; if (++sky.cnt > 70 && sky.slow > 38 && sky.cap < CAPS.length - 1 && !W.__hq) { sky.cap++; SKY.cap(CAPS[sky.cap]); SKY.S.lite = sky.cap >= 2; sky.cnt = 0; sky.slow = 16; } }
  }
  sky.touch = performance.now(); ['pointerdown', 'scroll', 'keydown', 'touchstart'].forEach(function (n) { W.addEventListener(n, function () { sky.touch = performance.now(); }, { passive: true, capture: true }); });
  function kick() { if (!SKY || sky.raf || D.hidden || !sky.on) return; sky.last = performance.now() - 16; sky.raf = requestAnimationFrame(loop); }
  var stT = 0;
  function stillFrame() { if (!SKY || sky.on || stT) return; stT = requestAnimationFrame(function () { stT = 0; sky.t += 3; draw(1); sky.t += 0.01; draw(1); }); }   // 꺼 둔 동안에는 바뀔 때만 한 장
  var tog = $('#tog');
  function togSet() { tog.setAttribute('aria-pressed', sky.on ? 'true' : 'false'); tog.setAttribute('aria-label', sky.on ? '불꽃 끄기' : '불꽃 켜기'); tog.title = sky.on ? '불꽃 끄기' : '불꽃 켜기'; }
  tog.addEventListener('click', function () { sky.on = !sky.on; lset('sw-on', sky.on); togSet(); buzz(); if (sky.on) { kick(); volley(5); } else if (SKY) { SKY.clear(); stillFrame(); } });

  togSet(); mkTick(true);
  function skyFail() { SKY = null; GLOK = false; root.classList.remove('gl'); sigs.innerHTML = ''; hero.style.height = heroH(HERO.kind) + 'px'; measure(); }   // 하늘을 못 그리는 기기: 숫자를 글자로 보여 준다
  function skyStart() {                                    // 글과 본문부터 띄우고, 하늘은 그다음 숨에
    try { SKY = W.SkyShow($('#sky'), { dpr: CAPS[0], still: RM }); } catch (e) { SKY = null; }
    if (SKY) { var c0 = $('#sky'); SKY.resize(c0.clientWidth, c0.clientHeight); try { SKY.check(); } catch (e) { if (W.console) console.error(e); SKY = null; } }
    if (!SKY) { skyFail(); return; }
    if (SKY.soft && !W.__hq) { SKY.cap(0.8); SKY.S.lite = true; } SKY.onburst = lightUp; HERO.key = ''; measure(); if (CUR) heroFor(CUR.slug, true);
    PG.next = sky.t + 0.05; kick(); if (!sky.on) stillFrame();
  }
  if (GLOK) root.classList.add('gl');
  HERO.vw = W.innerWidth; W.__show = { sky: sky, get SKY() { return SKY; }, HERO: HERO, FW: FW, draw: draw, program: program, shot: shot };
  var k0 = lget(KEY); if (k0 && k0.items && k0.at && k0.s) { T = k0; }
  route(slugFromHash(), true);
  if (T) { show(T, null); if (!stale()) base = sig(T); }
  if (stale()) setTimeout(poll, k0 ? 900 : 0);
  W.addEventListener('resize', resize); if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { placeInd(true); });
  if (GLOK) requestAnimationFrame(function () { setTimeout(skyStart, 0); });
})();
