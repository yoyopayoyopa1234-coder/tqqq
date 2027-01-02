/* neon.js — "네온" 화면.
   원래 화면(../*.html)을 그대로 불러와(같은 주소의 iframe) 겉모습(page.css)을 입히고, 거기 찍힌 핵심 숫자를 맨 위에 게이지와 카드로 다시 짠다(여기까지는 ../dash/ 와 같은 뼈대).
   거기에 더해 화면 전체가 쉬지 않고 움직인다: 떠다니는 빛, 불꽃(그 종목의 오늘 등락 → 오르면 솟고 내리면 떨어짐, 많이 움직인 날일수록 많이), 흐르는 시세 띠, 달려오는 격자 바닥.
   계산·자료는 원래 화면의 것 그대로. */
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
  var savedNav = lget('ne-nav-v1');
  savedNav = savedNav && savedNav.filter(function (p) { return p[0] !== 'spband'; });   // 없앤 화면
  setPages(savedNav && savedNav.length ? savedNav : DEF.map(function (p) { return [p[0], p[1]]; }));
  var lastOf = lget('ne-last-v1') || {};

  /* ───────── 2. 색: 화면마다 색상만 다르고 밝기·선명도는 같다 ───────── */
  function oklch(L, C, H) {
    var h = H * Math.PI / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    var l = L + 0.3963377774 * a + 0.2158037573 * b, m = L - 0.1055613458 * a - 0.0638541728 * b, s = L - 0.0894841775 * a - 1.2914855480 * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    function g(x) { x = clamp(x, 0, 1); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); }
    return [g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), g(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
  }
  function hex(c) { return '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function accOf(s) { var p = page(alias(s)); return oklch(0.84, 0.19, p ? p.h : 240); }
  var ACC = { rgb: [169, 180, 255], hex: '#a9b4ff' };
  function setAccent(s) { ACC.rgb = accOf(s); ACC.hex = hex(ACC.rgb); root.style.setProperty('--acc', ACC.hex); }
  /* 이 화면 종목의 오늘 등락 → 화면의 '열기' 색과 불꽃의 방향·세기. 종목이 없는 화면은 S&P500 을 따른다 */
  var UPC = [39, 245, 163], DNC = [255, 59, 107], HOT = { rgb: [34, 225, 255], hex: '#22e1ff', c: null };
  function dayChg(s) {
    if (!T || !T.items) return null; var hit = null, spx = null;
    T.items.forEach(function (i) { if (i.c == null) return; if (i.slug === s || (s === 'board' && i.slug === 'analysis')) hit = i.c; if (i.slug === 'vol') spx = i.c; });
    return hit != null ? hit : spx;
  }
  function applyDir() {
    var c = CUR ? dayChg(CUR.slug) : null; HOT.c = c;
    HOT.rgb = c == null ? [34, 225, 255] : c >= 0 ? UPC : DNC; HOT.hex = hex(HOT.rgb);
    root.style.setProperty('--hot', HOT.hex); root.dataset.dir = c == null ? '' : c >= 0 ? 'up' : 'dn';
    if (CUR && CUR.doc) { var r = CUR.doc.documentElement; r.style.setProperty('--hot', HOT.hex); r.dataset.dir = root.dataset.dir; }
    fxSet(c);
  }

  /* ───────── 3. 본문에 입힐 겉모습(page.css)을 미리 받아 둔다 ───────── */
  var CSS = '';
  var cssP = fetch('page.css?v=2').then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; })
    .then(function (t) { CSS = t.replace(/url\(fonts\//g, 'url(' + new URL('fonts/', location.href).href); });

  /* ───────── 4. 길 찾기: 주소 끝의 #이름 이 곧 화면 ───────── */
  var BASE = new URL('../', location.href), stage = $('#stage'), CUR = null, scrollOf = {}, byUser = false;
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
    var st = CUR = { slug: s, dir: dir, prev: old, h: 0, veiled: [], shown: false, ready: false, restore: force ? W.scrollY : byUser || first ? 0 : (scrollOf[s] || 0) };
    if (first && W.__pu && !boot) W.__pu.f.remove();
    st.f = boot || makeFrame(s);
    if (old && old.failed) old = st.prev = null;
    if (old) {
      old.dead = true; old.f.style.setProperty('--dx', (-dir * 22) + 'px'); old.f.classList.add('out');
      setTimeout(function () { old.f.remove(); old.gone = true; maybeShow(st); }, RM ? 0 : 150);
    }
    $('#fail').hidden = true; stage.dataset.s = 'load'; body.dataset.busy = '';
    setAccent(s); applyDir(); renderNav(); setTrace(s); foot(s);
    var p = page(s); if (p) { lastOf[p.g] = s; lset('ne-last-v1', lastOf); }
    if (!first && (byUser || !st.restore)) W.scrollTo(0, 0);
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
    var r = st.doc.documentElement; r.classList.add('pu-go');                // 이때부터 계기판·게이지가 움직인다
    if (!RM) { r.classList.add('pu-in'); setTimeout(function () { r.classList.remove('pu-in'); }, 1400); }
    if (st.loaded) enliven(st);
    if (st.sync) st.sync();
    checkVeiled(st);
    if (st.restore) {                                    // 뒤로 가기로 돌아온 화면은 보던 자리로
      var y = st.restore, t0 = Date.now();
      (function back() { if (st.dead) return; if (D.documentElement.scrollHeight - W.innerHeight >= y - 4 || Date.now() - t0 > 2500) { W.scrollTo(0, y); return; } setTimeout(back, 120); })();
    }
  }

  /* ───────── 5. 본문 안에서 하는 일 ───────── */
  var NUM = /^[\s$₩]*[+\-−]?[\d,]+(\.\d+)?%?\s*$/;
  function attach(st, d) {
    st.doc = d; var w = st.win = st.f.contentWindow, r = d.documentElement;
    r.classList.add('pu'); r.style.setProperty('--acc', ACC.hex); r.style.setProperty('--hot', HOT.hex); r.dataset.dir = root.dataset.dir || ''; r.style.setProperty('--dx', (st.dir * 22) + 'px');
    var sk = d.createElement('style'); sk.id = 'pu-skin'; sk.textContent = CSS; (d.head || r).appendChild(sk);

    /* 그래프가 그려지는 순간 */
    d.addEventListener('animationstart', function (e) {
      if (e.animationName !== 'pu-plot') return; var gd = e.target; if (gd.dataset.pu) return; gd.dataset.pu = '1';
      try { onPlot(st, gd); } catch (x) {}
    }, true);

    function ready() {
      if (st.dead) return;
      if (d.head && sk.parentNode !== d.head || (d.head && d.head.lastElementChild !== sk)) d.head.appendChild(sk);   // 원래 화면의 스타일보다 뒤에 오도록
      learnNav(d);
      D.title = (d.title || '네온') + ' · 네온';

      /* 높이를 본문에 맞춘다 → 스크롤은 바깥 화면 하나로만 */
      st.sync = function () {
        if (st.dead) return; var h = Math.ceil(r.getBoundingClientRect().height);
        if (h > 0 && h !== st.h) { st.h = h; st.f.style.height = h + 'px'; }
      };
      if (w.ResizeObserver) { var ro = new w.ResizeObserver(st.sync); ro.observe(r); if (d.body) ro.observe(d.body); }
      var n = 0, iv = setInterval(function () { if (st.dead || ++n > 40) { clearInterval(iv); return; } st.sync(); }, 500);
      st.sync();

      try { heroInit(st, d); } catch (x) {}
      try { reformat(st, d); } catch (x) {}
      if (!RM && w.IntersectionObserver) {               // 칸마다 화면에 들어올 때 일어서게 — 혹시 놓쳐도 스크롤 때 다시 확인하고, 20초 뒤엔 무조건 다 보이게
        $$('.wrap > .panel', d).forEach(function (pn) { pn.classList.add('pu-hide'); st.veiled.push(pn); getIO(st).observe(pn); });
        setTimeout(function () { if (st.dead) return; st.veiled.slice().forEach(function (t) { if (t.classList.contains('pu-hide')) { t.classList.remove('pu-hide'); st.veiled.splice(st.veiled.indexOf(t), 1); } }); }, 20000);
      }

      /* 값이 들어오는 줄 */
      $$('.wrap div.sum', d).forEach(function (el) {
        land(st, el, false);
        new w.MutationObserver(function () { land(st, el, true); }).observe(el, { childList: true });
      });
      /* 칸마다의 상태(불러오는 중 / 다 뜸 / 문제) */
      var timer = 0, wrap = d.querySelector('.wrap');
      function scan() {
        timer = 0; if (st.dead) return; var loading = 0;
        $$('.wrap .panel', d).forEach(function (p) {
          var s = p.querySelector('.err') ? 'err' : (p.textContent || '').indexOf('불러오는 중') >= 0 ? 'load' : 'ok';
          if (s === 'load') loading++; if (p.dataset.pu !== s) p.dataset.pu = s;
        });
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
        if (b) { b.classList.add('pu-busy'); setTimeout(function () { b.classList.remove('pu-busy'); }, 1200); hidePill(); base = sig(T); beat(); if (st.heroReplay) setTimeout(function () { if (!st.dead) st.heroReplay(); }, 450); }
      }, true);
      d.addEventListener('pointerdown', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('button,.btn,a,summary,select,label,input') : null; if (!t) return;
        var fr = st.f.getBoundingClientRect(); ripple(fr.left + e.clientX, fr.top + e.clientY);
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
    setPages(list); lset('ne-nav-v1', list); if (CUR) setAccent(CUR.slug); renderNav();
  }

  function land(st, el, animate) {
    if (el._self) { el._self = false; return; }
    var txt = el.textContent || '', waiting = txt.indexOf('불러오는 중') >= 0;
    el.classList.toggle('pu-wait', waiting);
    if (!txt.trim() || waiting) { el.classList.remove('nx-chips'); return; }
    try { chipify(st, el); } catch (x) {}
    if (!animate || RM || el._off) return;
    var now = Date.now(); el._hits = (el._hits || []).filter(function (x) { return now - x < 20000; }); el._hits.push(now);
    if (el._hits.length > 3) { el._off = true; return; }                          // 쉴 새 없이 바뀌는 줄(초읽기 등)은 건드리지 않는다
    if (el._at && now - el._at < 1500) return; el._at = now;
    el.classList.remove('pu-land'); void el.offsetWidth; el.classList.add('pu-land');
    setTimeout(function () { el.classList.remove('pu-land'); }, 1100);
  }
  /* 큰 숫자가 굴러서 자리 잡는다. 글자 자체는 그대로 두고(읽히는 값은 늘 진짜 값), 굴리는 그림만 얹었다가 끝나면 원래대로 되돌린다 */
  function rollIn(st, b) {
    if (b.childNodes.length !== 1 || b.firstChild.nodeType !== 3) return;
    var d = st.doc, txt = b.textContent, frag = d.createDocumentFragment(), k = 0;
    for (var i = 0; i < txt.length; i++) {
      var c = txt.charAt(i);
      if (c >= '0' && c <= '9') { var sp = d.createElement('span'); sp.className = 'pu-od'; sp.textContent = c; var e = +c + 10; sp.style.cssText = '--e:' + e + ';--s:' + (e - 4 - (k % 3) * 2) + ';--i:' + k; frag.appendChild(sp); k++; }
      else frag.appendChild(d.createTextNode(c));
    }
    b.style.setProperty('--pu-ink', st.win.getComputedStyle(b).color);
    b.textContent = ''; b.appendChild(frag);
    setTimeout(function () { if (b.isConnected && b.querySelector('.pu-od') && b.textContent === txt) { b.textContent = txt; b.style.removeProperty('--pu-ink'); } }, 1000 + k * 45);
  }

  /* 그래프: 최근 쪽부터 보이게 → 화면에 들어올 때 드러내기 → 선 끝에 뛰는 점 */
  function onPlot(st, gd) {
    var box = gd.closest('.plotbox'), t = box || gd;
    if (box && box.scrollWidth > box.clientWidth + 4 && !box.dataset.moved) { box.scrollLeft = box.scrollWidth; box.dataset.moved = 1; }
    if (!RM && st.win.IntersectionObserver && !t.dataset.puDrawn) {
      t.dataset.puDrawn = '1'; t.classList.add('pu-veil'); st.veiled.push(t); getIO(st).observe(t);
      setTimeout(function () { checkVeiled(st); }, 60);
    }
    dots(st, gd);
    if (gd.on) gd.on('plotly_afterplot', function () { if (gd._puRaf) return; gd._puRaf = requestAnimationFrame(function () { gd._puRaf = 0; if (!st.dead) dots(st, gd); }); });
  }
  function getIO(st) {
    if (!st.io) st.io = new st.win.IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && st.shown) draw(st, e.target); }); }, { threshold: [0, 0.08] });
    return st.io;
  }
  function draw(st, t) {
    var i = st.veiled.indexOf(t); if (i < 0) return; st.veiled.splice(i, 1); if (st.io) st.io.unobserve(t);
    if (t.classList.contains('pu-hide')) {                // 칸: 눕혀 있다가 일어선다(한꺼번에 여러 칸이면 차례로)
      st.tiltN = (st.tiltN || 0) + 1; if (st.tiltN === 1) setTimeout(function () { st.tiltN = 0; }, 60);
      t.style.animationDelay = ((st.tiltN - 1) * 80) + 'ms'; t.classList.remove('pu-hide'); t.classList.add('pu-tilt');
      setTimeout(function () { t.classList.remove('pu-tilt'); t.style.animationDelay = ''; }, 1100 + st.tiltN * 80); return;
    }
    t.classList.remove('pu-veil'); t.classList.add('pu-draw'); setTimeout(function () { t.classList.remove('pu-draw'); }, 950);
  }
  function checkVeiled(st) {                             // 화면에 걸친 그래프는 드러낸다(관찰자가 놓쳐도 여기서 잡힘)
    if (!st || st.dead || !st.shown || !st.veiled.length) return;
    var fr = st.f.getBoundingClientRect(), vh = W.innerHeight;
    st.veiled.slice().forEach(function (t) { var r = t.getBoundingClientRect(), top = fr.top + r.top; if (top < vh * 0.94 && top + r.height > 0) draw(st, t); });
  }
  var AX = function (id, c) { return !id || id === c ? c + 'axis' : c + 'axis' + id.slice(1); };
  function dots(st, gd) {
    var fl = gd._fullLayout, data = gd._fullData, sc = gd.querySelector('.svg-container'); if (!fl || !data || !sc) return;
    var layer = sc.querySelector(':scope > .pu-dots'); if (!layer) { layer = st.doc.createElement('div'); layer.className = 'pu-dots'; sc.appendChild(layer); }
    var best = {}, out = '', AUX = /상단|하단|중심|진입선|탈출선|일선|이평|평균|밴드|band|range|^ma|^bb/i;
    for (var i = 0; i < data.length; i++) {              // 칸(축 한 쌍)마다 주인공 하나: 봉차트가 있으면 그것, 없으면 보조선이 아닌 첫 실선
      var t = data[i]; if (t.visible !== true) continue;
      var kind = t.type === 'candlestick' || t.type === 'ohlc' ? 3 : t.type === 'scatter' && t.mode && t.mode.indexOf('lines') >= 0 ? 2 : 0; if (!kind) continue;
      if (kind === 2 && ((t.line && t.line.dash && t.line.dash !== 'solid') || (t.fill && t.fill !== 'none') || t.hoverinfo === 'skip' || AUX.test(t.name || ''))) continue;
      var ys = kind === 3 ? t.close : t.y; if (!t.x || !ys || ys.length < 20) continue;
      var key = (t.xaxis || 'x') + (t.yaxis || 'y'); if (best[key] && best[key].kind >= kind) continue;
      best[key] = { t: t, kind: kind, ys: ys };
    }
    Object.keys(best).forEach(function (key) {
      var t = best[key].t, ys = best[key].ys, xs = t.x, j = ys.length - 1;
      while (j >= 0 && !(typeof ys[j] === 'number' && isFinite(ys[j]))) j--; if (j < 0) return;
      var xa = fl[AX(t.xaxis, 'x')], ya = fl[AX(t.yaxis, 'y')]; if (!xa || !ya || !xa.d2p || !ya.d2p) return;
      var px = xa.d2p(xs[j]), py = ya.d2p(ys[j]);
      if (!(px >= -1 && px <= xa._length + 1 && py >= -1 && py <= ya._length + 1)) return;
      var col = best[key].kind === 3 ? '#eef0ff' : (t.line && t.line.color) || '#eef0ff';
      if (!/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(col)) col = '#eef0ff';
      out += '<i class="pu-dot" style="left:' + (xa._offset + px).toFixed(1) + 'px;top:' + (ya._offset + py).toFixed(1) + 'px;--c:' + col + '"></i>';
    });
    if (layer._html !== out) { layer._html = out; layer.innerHTML = out; }
  }

  /* ───────── 5-2. 계기판 ─────────
     원래 화면에 찍힌 글자에서 핵심 숫자를 읽어, 제목 바로 아래에 게이지와 카드로 다시 짠다.
     · 숫자는 화면에 찍힌 글자 그대로 옮긴다(다시 계산하지 않는다). 읽지 못한 항목은 그 카드만 빠지고, 줄 모양이 달라져 아예 못 읽으면 계기판을 접는다.
     · 예외 하나: '52주 최고 종가 대비'는 그 화면의 일봉 그래프에 이미 올라와 있는 종가로 센다
       (간단지표 화면과 같은 정의 = 오늘 포함 최근 252거래일 종가 가운데 최고. 주말에도 거래되는 종목은 365일). */
  function TX(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function NV(s) { return s == null ? NaN : parseFloat(String(s).replace(/,/g, '').replace(/[−–]/g, '-').replace(/[^\d.\-]/g, '')); }
  function MN(s) { return esc(String(s).replace(/-/g, '−')); }
  function dirOf(s) { return NV(s) >= 0 ? 'up' : 'dn'; }                // 원래 화면의 색 규칙과 같게(0 이상 = 오름)
  function odi(str, on) {                                               // 굴러서 자리 잡는 숫자(계기판 안)
    str = String(str).replace(/-/g, '−'); if (!on || RM) return esc(str); var k = 0;
    return str.replace(/\d|[^\d]+/g, function (c) {
      if (c >= '0' && c <= '9') { var e = +c + 10; return '<span class="pu-od" style="--e:' + e + ';--s:' + (e - 4 - (k % 3) * 2) + ';--i:' + (k++) + '">' + c + '</span>'; }
      return esc(c);
    });
  }
  function PT(cx, cy, r, deg) { var a = deg * Math.PI / 180; return (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy - r * Math.sin(a)).toFixed(2); }
  function arcD(cx, cy, r, a0, a1) { return 'M' + PT(cx, cy, r, a0) + 'A' + r + ' ' + r + ' 0 ' + (Math.abs(a0 - a1) > 180 ? 1 : 0) + ' ' + (a0 > a1 ? 1 : 0) + ' ' + PT(cx, cy, r, a1); }
  /* 반원 게이지. o = { w, r, sw, pad, mn, mx, val, from, zero, zones:[[v0,v1,cls]], ticks:[[v,label]], dots:[[v,cls]], band:[v0,v1], pcls } — 왼쪽 끝 = mn, 오른쪽 끝 = mx */
  function dialSVG(o) {
    var w = o.w, r = o.r, sw = o.sw, cx = w / 2, cy = r + sw / 2 + (o.pad == null ? 18 : o.pad), h = cy + 9;
    function A(v) { return 180 - clamp((v - o.mn) / (o.mx - o.mn), 0, 1) * 180; }
    var s = '<svg class="hx-svg" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">';
    o.zones.forEach(function (z) {
      var a0 = A(z[0]) - (z[0] > o.mn ? 0.9 : 0), a1 = A(z[1]) + (z[1] < o.mx ? 0.9 : 0); if (a0 - a1 < 0.5) return;
      s += '<path class="hx-z ' + z[2] + (o.val != null && o.val >= z[0] && o.val <= z[1] ? ' act' : '') + '" d="' + arcD(cx, cy, r, a0, a1) + '" stroke-width="' + sw + '"/>';
    });
    if (o.minor) for (var mv = Math.ceil(o.mn / o.minor) * o.minor; mv <= o.mx; mv += o.minor) s += '<path class="hx-mt" d="M' + PT(cx, cy, r + sw / 2 + 2.5, A(mv)) + 'L' + PT(cx, cy, r + sw / 2 + 5.5, A(mv)) + '"/>';
    if (o.band) s += '<path class="hx-band" d="' + arcD(cx, cy, r + sw / 2 + 5, A(o.band[0]), A(o.band[1])) + '"/>';
    (o.ticks || []).forEach(function (t) {
      if (t[0] < o.mn || t[0] > o.mx) return; var a = A(t[0]);
      s += '<path class="hx-tk" d="M' + PT(cx, cy, r - sw / 2 - 2, a) + 'L' + PT(cx, cy, r + sw / 2 + 2, a) + '"/>';
      if (t[1]) { var q = PT(cx, cy, r + sw / 2 + 11, a).split(' '); s += '<text class="hx-tl" x="' + q[0] + '" y="' + (+q[1] + 3.5).toFixed(1) + '" text-anchor="' + (a > 100 ? 'end' : a < 80 ? 'start' : 'middle') + '">' + esc(t[1]) + '</text>'; }
    });
    (o.dots || []).forEach(function (t, i) {
      if (!(t[0] >= o.mn && t[0] <= o.mx)) return; var q = PT(cx, cy, r, A(t[0])).split(' ');
      s += '<circle class="hx-dot ' + (t[1] || '') + '" cx="' + q[0] + '" cy="' + q[1] + '" r="' + (o.dotR || 3.6) + '" style="--k:' + i + '"/>';
    });
    if (o.val != null && isFinite(o.val)) {
      var z0 = o.zero != null ? o.zero : null, a1 = A(o.val), f = A(o.from != null && isFinite(o.from) ? o.from : z0 != null ? z0 : (o.mn + o.mx) / 2);
      if (z0 != null && Math.abs(A(z0) - a1) > 0.8) { var pd = arcD(cx, cy, r - sw / 2 - 6, A(z0), a1); s += '<path class="hx-prog ' + (o.pcls || '') + '" pathLength="1" d="' + pd + '"/><path class="hx-run" pathLength="1" d="' + pd + '"/>'; }
      var L = r - sw / 2 - 12;
      s += '<g class="hx-ndl" style="transform-origin:' + cx + 'px ' + cy + 'px;--r0:' + (-f).toFixed(2) + 'deg;--r1:' + (-a1).toFixed(2) + 'deg"><path d="M' + cx + ' ' + (cy - 3.6) + 'L' + (cx + L) + ' ' + cy + 'L' + cx + ' ' + (cy + 3.6) + 'Z"/></g><circle class="hx-hub" cx="' + cx + '" cy="' + cy + '" r="' + (r > 60 ? 7 : 4.5) + '"/>';
    }
    return s + '</svg>';
  }

  /* ── 종목 화면(일봉·3일봉·월봉 요약 줄이 있는 화면) ── */
  function parseTicker(d) {
    var eD = d.getElementById('sum-d'), sd = TX(eD); if (!sd || sd.indexOf('불러오는 중') >= 0) return null;
    var NU = '(-?[\\d,]+(?:\\.\\d+)?)', PC = '([+\\-−]?[\\d.]+)%', m;
    m = new RegExp('^' + NU + '\\s*' + PC + '\\s*·\\s*200일선\\s*' + NU + '\\s*\\((위|아래),\\s*' + PC + '\\)\\s*(과열|과매도)?').exec(sd);
    if (!m) return false;
    var M = { price: m[1], chg: m[2], ma: m[3], side: m[4], disp: m[5], state: m[6] || '' };
    var h2 = TX(eD.parentNode ? eD.parentNode.querySelector('h2') : null), a = /=\s*\+\s*(\d+)/.exec(h2), b = /=\s*[−\-]\s*(\d+)/.exec(h2);
    M.hi = a ? +a[1] : null; M.lo = b ? -b[1] : null;                    // 제목 옆 설명 "(100=0 · 160=+60 · 50=−50)" → 과열선 +60, 과매도선 −50
    var sb = TX(d.getElementById('sum-b')), sc = TX(d.getElementById('sum-c')), sn = TX(d.getElementById('sum-n'));
    if ((m = new RegExp(PC + '\\s*\\(최근 3일\\)').exec(sb))) M.chg3 = m[1];
    if ((m = /Global M2\s*(\$[\d.,]+조)\s*\(([\d\-]+)/.exec(sb))) { M.m2 = m[1]; M.m2d = m[2]; }
    if ((m = new RegExp('3개월 전 대비\\s*' + PC).exec(sb))) M.m2q = m[1];
    if ((m = new RegExp('최근 1년 고점\\s*(\\$[\\d.,]+조)\\s*\\(([\\d\\-]+)\\)\\s*대비\\s*' + PC).exec(sb))) { M.m2p = m[1]; M.m2dd = m[3]; }
    if ((m = new RegExp(PC + '\\s*\\(이번 달\\)').exec(sc))) M.chgM = m[1];
    if ((m = new RegExp('BB\\s*' + NU + '\\s*/\\s*' + NU + '\\s*/\\s*' + NU + '\\s*\\(%b\\s*(-?[\\d.]+)\\)').exec(sc))) { M.bbU = m[1]; M.bbM = m[2]; M.bbL = m[3]; M.pb = m[4]; }
    if ((m = /(?:([A-Za-z0-9]+)\s+)?RSI\s*([\d.]+)\s*(과매수|과매도)?/.exec(sc))) { M.rsiOf = m[1] || ''; M.rsi = m[2]; M.rsiSt = m[3] || ''; }
    if ((m = /Vix Fix\s*([\d.]+)\s*\/\s*([\d.]+)\s*(신호 ON|꺼짐)/.exec(sc))) { M.wvf = m[1]; M.wth = m[2]; M.wtx = m[3]; M.won = m[3] === '신호 ON'; }
    if ((m = new RegExp('나스닥100\\s*' + NU + '\\s*·\\s*추세선\\s*' + NU + '\\s*·\\s*추세선 대비\\s*([+\\-−]?\\d+)%').exec(sn))) {
      M.ndx = m[1]; M.trend = m[2]; M.dev = m[3];
      if ((m = /역대 최고\s*([\d.]+)\s*([+\-−]?\d+)%\s*·\s*최저\s*([\d.]+)\s*([+\-−]?\d+)%/.exec(sn))) { M.devHiD = m[1]; M.devHi = m[2]; M.devLoD = m[3]; M.devLo = m[4]; }
    }
    try {                                                                 // 52주 최고 종가 대비: 일봉 그래프에 올라와 있는 종가로
      var gd = d.getElementById('plot-d'), t = gd && gd.data && gd.data[0], c = t && t.close, x = t && t.x, n = c ? c.length : 0, px = NV(M.price);
      if (n > 260 && x && Math.abs(c[n - 1] - px) <= 0.0051 + Math.abs(px) * 1e-9) {
        var tm = function (v) { return typeof v === 'number' ? v : Date.parse(v); }, every = (tm(x[n - 1]) - tm(x[n - 6])) / 86400000 <= 5.5, Wn = every ? 365 : 252, hi = -Infinity, hiI = -1;
        for (var i = n - Wn; i < n; i++) if (c[i] > hi) { hi = c[i]; hiI = i; }
        if (hi > 0) {
          M.dd52 = ((c[n - 1] / hi - 1) * 100).toFixed(1); M.ratio52 = c[n - 1] / hi; M.hi52 = hi.toLocaleString('en-US', { maximumFractionDigits: 2 });
          M.hi52d = typeof x[hiI] === 'string' ? x[hiI].slice(0, 10) : new Date(x[hiI]).toISOString().slice(0, 10); M.w52 = every ? '1년' : '52주';
        }
      } else if (gd && !n) M.retry = true;
    } catch (e) {}
    return M;
  }
  function chip(label, v) { return v == null ? '' : '<span><i>' + label + '</i><b class="' + dirOf(v) + '">' + MN(v) + '%</b></span>'; }
  function tickerCards(M, P0) {
    var cards = [], dcur = NV(M.disp), lo = M.lo, hi = M.hi;
    cards.push({ k: 'top', cls: 'hx-top', sig: [M.price, M.chg, M.chg3, M.chgM].join('|'), html:
      '<b class="hx-price">' + odi(M.price, 1) + '</b><span class="hx-chg ' + dirOf(M.chg) + '">' + odi(M.chg + '%', 1) + '<small>전일 대비</small></span>' +
      '<div class="hx-chips">' + chip('최근 3일', M.chg3) + chip('이번 달', M.chgM) + '</div>' });
    var mn = Math.min(lo != null ? lo * 1.7 : -30, dcur - 12), mx = Math.max(hi != null ? hi * 1.6 : 30, dcur + 12);
    mn = Math.max(-100, Math.floor(mn / 5) * 5); mx = Math.ceil(mx / 5) * 5;
    var zones = lo != null && hi != null ? [[mn, lo, 'g'], [lo, hi, 'n'], [hi, mx, 'r']] : [[mn, mx, 'n']], ticks = [[0, '0']];
    if (lo != null) ticks.push([lo, '−' + Math.abs(lo)]); if (hi != null) ticks.push([hi, '+' + hi]);
    cards.push({ k: 'disp', to: 'sum-d', cls: 'hx-main', sig: [M.disp, M.ma, M.side, M.state, lo, hi].join('|'), html:
      '<div class="hx-t"><span>200일선 이격도</span><small>200일선 ' + esc(M.ma) + ' ' + esc(M.side) + '</small></div>' +
      '<div class="hx-dial">' + dialSVG({ w: 320, r: 118, sw: 14, mn: mn, mx: mx, minor: mx - mn > 90 ? 10 : 5, zero: 0, val: dcur, from: P0 ? NV(P0.disp) : 0, zones: zones, ticks: ticks, pcls: lo != null && dcur <= lo ? 'g' : hi != null && dcur >= hi ? 'r' : 'a' }) + '</div>' +
      '<div class="hx-read"><b class="hx-val ' + dirOf(M.disp) + '">' + odi(M.disp + '%', 1) + '</b>' + (M.state ? '<span class="hx-st ' + (M.state === '과매도' ? 'on' : 'hot') + '">' + esc(M.state) + '</span>' : '') + '</div>' +
      (lo != null && hi != null ? '<div class="hx-lg"><span class="g">과매도 −' + Math.abs(lo) + '% 이하</span><span class="n">0 = 200일선</span><span class="r">과열 +' + hi + '% 이상</span></div>' : '') });
    if (M.rsi != null) {
      var rv = NV(M.rsi);
      cards.push({ k: 'rsi', to: 'sum-c', grid: 1, sig: [M.rsi, M.rsiSt, M.rsiOf].join('|'), html:
        '<div class="hx-t"><span>월봉 RSI' + (M.rsiOf ? ' <em>' + esc(M.rsiOf) + '</em>' : '') + '</span></div>' +
        '<div class="hx-mini">' + dialSVG({ w: 150, r: 50, sw: 9, pad: 13, mn: 0, mx: 100, val: rv, from: P0 && P0.rsi != null ? NV(P0.rsi) : 50, zones: [[0, 30, 'g'], [30, 70, 'n'], [70, 100, 'r']], ticks: [[30, '30'], [70, '70']] }) + '</div>' +
        '<div class="hx-read s"><b class="hx-v">' + odi(M.rsi, 1) + '</b>' + (M.rsiSt ? '<span class="hx-st ' + (M.rsiSt === '과매도' ? 'on' : 'hot') + '">' + esc(M.rsiSt) + '</span>' : '') + '</div>' });
    }
    if (M.pb != null) {
      var X = function (v) { return (clamp((v + 0.25) / 1.5, 0.02, 0.98) * 100).toFixed(2); };
      cards.push({ k: 'pb', to: 'sum-c', grid: 1, sig: [M.pb, M.bbU, M.bbM, M.bbL].join('|'), html:
        '<div class="hx-t"><span>볼린저 %b</span><small>월봉</small></div><b class="hx-v">' + odi(M.pb, 1) + '</b>' +
        '<div class="hx-trk bb"><i class="hx-e" style="left:16.67%"></i><i class="hx-e m" style="left:50%"></i><i class="hx-e" style="left:83.33%"></i><i class="hx-mk" style="left:' + X(NV(M.pb)) + '%;--from:' + (P0 && P0.pb != null ? X(NV(P0.pb)) : 50) + '%"></i></div>' +
        '<div class="hx-ends"><span>하단 ' + MN(M.bbL) + '</span><span>상단 ' + MN(M.bbU) + '</span></div><div class="hx-cap">중심 ' + MN(M.bbM) + '</div>' });
    }
    if (M.dd52 != null) {
      var rp = (clamp(M.ratio52, 0.02, 1) * 100).toFixed(2);
      cards.push({ k: 'dd', to: 'sum-d', grid: 1, sig: [M.dd52, M.hi52, M.hi52d].join('|'), html:
        '<div class="hx-t"><span>' + M.w52 + ' 최고 종가 대비</span></div><b class="hx-v ' + (NV(M.dd52) < 0 ? 'dn' : 'up') + '">' + odi(M.dd52 + '%', 1) + '</b>' +
        '<div class="hx-trk dd"><i class="hx-lost" style="left:' + rp + '%"></i><i class="hx-mk" style="left:' + rp + '%;--from:' + (P0 && P0.ratio52 ? (clamp(P0.ratio52, 0.02, 1) * 100).toFixed(2) : 100) + '%"></i></div>' +
        '<div class="hx-ends"><span>0</span><span>최고 ' + esc(M.hi52) + '</span></div><div class="hx-cap">' + esc(M.hi52d) + ' 종가</div>' });
    }
    if (M.wvf != null) {
      var wv = NV(M.wvf), wt = NV(M.wth), top = Math.max(wv, wt) * 1.16 || 1;
      cards.push({ k: 'wvf', to: 'sum-c', grid: 1, cls: M.won ? 'lit' : '', sig: [M.wvf, M.wth, M.wtx].join('|'), html:
        '<div class="hx-t"><span>Vix Fix</span><small>월봉</small></div><div class="hx-lamp' + (M.won ? ' on' : '') + '"><i></i><b>' + esc(M.wtx) + '</b></div>' +
        '<div class="hx-trk wv"><i class="hx-bar" style="width:' + (wv / top * 100).toFixed(1) + '%"></i><i class="hx-e th" style="left:' + (wt / top * 100).toFixed(1) + '%"></i></div>' +
        '<div class="hx-ends"><span>지금 ' + esc(M.wvf) + '</span></div><div class="hx-cap">RangeHigh ' + esc(M.wth) + '</div>' });
    }
    if (M.m2) cards.push({ k: 'm2', to: 'sum-b', grid: 1, cls: 'wide', sig: [M.m2, M.m2q, M.m2dd, M.m2p].join('|'), html:
      '<div class="hx-t"><span>Global M2</span><small>' + esc(M.m2d || '') + '</small></div><div class="hx-row2"><b class="hx-v">' + odi(M.m2, 1) + '</b>' +
      '<div class="hx-chips">' + chip('3개월 전 대비', M.m2q) + chip('1년 고점 ' + esc(M.m2p || '') + ' 대비', M.m2dd) + '</div></div>' });
    if (M.dev != null) {
      var dv = NV(M.dev), dlo = NV(M.devLo), dhi = NV(M.devHi), ok = isFinite(dlo) && isFinite(dhi) && dhi > dlo, Xd = function (v) { return (clamp((v - dlo) / (dhi - dlo), 0.01, 0.99) * 100).toFixed(2); };
      cards.push({ k: 'trend', to: 'sum-n', grid: 1, cls: 'wide', sig: [M.dev, M.ndx, M.trend, M.devLo, M.devHi].join('|'), html:
        '<div class="hx-t"><span>나스닥100 40년 추세선 대비</span></div>' +
        '<div class="hx-row2"><b class="hx-v ' + (dv >= 0 ? 'hot' : 'on') + '">' + odi(M.dev + '%', 1) + '</b><span class="hx-cap">나스닥100 ' + esc(M.ndx) + ' · 추세선 ' + esc(M.trend) + '</span></div>' +
        (ok ? '<div class="hx-trk tr"><i class="hx-e m" style="left:' + Xd(0) + '%"></i><i class="hx-mk" style="left:' + Xd(dv) + '%;--from:' + (P0 && P0.dev != null ? Xd(NV(P0.dev)) : Xd(0)) + '%"></i></div>' +
          '<div class="hx-ends"><span>역대 최저 ' + MN(M.devLo) + '% · ' + esc(M.devLoD) + '</span><span>역대 최고 ' + MN(M.devHi) + '% · ' + esc(M.devHiD) + '</span></div>' : '') });
    }
    cards.push({ k: 'legend', cls: 'hx-legend', sig: '', html: '<span class="hx-hint">카드를 누르면 그 숫자가 나온 그래프로 내려갑니다</span>' });
    return cards;
  }

  /* ── 이격도 화면: '한눈에' 표를 같은 눈금 위의 세 줄로 ── */
  function parseDisp(d) {
    return false;   // 이격도 화면의 세 줄 카드(SOXL·TQQQ·MSTR 눈금)는 쓰지 않음 — 원래 '한눈에' 표만 보여 준다
    var box = d.getElementById('sum-all'), tb = box ? box.querySelector('table') : null;
    if (!tb) { var t0 = TX(box); return !t0 || t0.indexOf('불러오는 중') >= 0 ? null : false; }
    var rows = tb.rows; if (rows.length < 2) return false;
    var head = Array.prototype.map.call(rows[0].cells, TX), col = function (nm) { return head.indexOf(nm); };
    var iN = col('종목'), iC = col('종가'), iD = col('현재 이격도'), iR = col('월봉 RSI'), iP = col('역대 위치'), iY = col('최근 1년 저점'), iM = col('과거 바닥 중앙값'), iL = col('과거 최저');
    if (iN < 0 || iD < 0) return false;
    var out = [];
    for (var i = 1; i < rows.length; i++) {
      var c = rows[i].cells, g = function (k) { return k >= 0 && c[k] ? TX(c[k]) : ''; }, name = g(iN), m = /^([+\-−]?[\d.]+)%\s*(과매도|과열)?/.exec(g(iD));
      if (!name || !m) continue;
      var o = { name: name, close: g(iC), disp: m[1], state: m[2] || '', rsi: g(iR), pos: g(iP), y1: g(iY), med: g(iM), low: g(iL), bottoms: [], chg: null };
      var se = d.getElementById('sum-' + name.toLowerCase()), s = TX(se), q;
      if (s && (q = /^-?[\d,.]+\s*([+\-−]?[\d.]+)%/.exec(s))) o.chg = q[1];
      if (s && (q = /과거 바닥\s*(.+)$/.exec(s))) q[1].split('/').forEach(function (p) { var z = /(\d{4})\s*([+\-−]?[\d.]+)%/.exec(p); if (z) o.bottoms.push([z[1], z[2]]); });
      o.to = se ? se.id : 'sum-all'; out.push(o);
    }
    if (!out.length) return false;
    var r = /점선은\s*\+(\d+)\s*\/\s*0\s*\/\s*[−\-](\d+)/.exec(TX(d.querySelector('.wrap > .status')));
    return { rows: out, hi: r ? +r[1] : null, lo: r ? -r[2] : null };
  }
  var NAMEHUE = { SOXL: 'soxl', TQQQ: 'analysis', QQQ: 'ndx', MSTR: 'mstr', BTC: 'btc' };
  function dispCards(M, P0) {
    var lo = M.lo, hi = M.hi, vals = [lo != null ? lo : -50, hi != null ? hi : 60];
    M.rows.forEach(function (o) { vals.push(NV(o.disp)); o.bottoms.forEach(function (b) { vals.push(NV(b[1])); }); vals.push(NV(o.low)); vals.push(NV(o.y1)); });
    vals = vals.filter(isFinite);
    var mn = Math.max(-100, Math.floor((Math.min.apply(null, vals) - 6) / 10) * 10), mx = Math.ceil((Math.max.apply(null, vals) + 8) / 10) * 10;
    function X(v) { return (clamp((v - mn) / (mx - mn), 0, 1) * 100).toFixed(2); }
    var old = {}; if (P0) P0.rows.forEach(function (o) { old[o.name] = o; });
    var cards = M.rows.map(function (o) {
      var hc = NAMEHUE[o.name] ? hex(accOf(NAMEHUE[o.name])) : ACC.hex, p = old[o.name], dv = NV(o.disp);
      var meta = [['역대 위치', o.pos], ['월봉 RSI', o.rsi], ['최근 1년 저점', o.y1], ['과거 바닥 중앙값', o.med], ['과거 최저', o.low]].filter(function (x) { return x[1]; })
        .map(function (x) { return '<span><i>' + x[0] + '</i><b>' + esc(x[1]) + '</b></span>'; }).join('');
      return { k: 'r-' + o.name, to: o.to, cls: 'hx-rowc', sig: JSON.stringify(o) + mn + mx, html:
        '<div class="hx-rh"><b class="hx-sym" style="color:' + hc + '">' + esc(o.name) + '</b><span class="hx-px">' + esc(o.close) + '</span>' + (o.chg != null ? '<span class="' + dirOf(o.chg) + '">' + MN(o.chg) + '%</span>' : '') +
        '<span class="hx-sp"></span><b class="hx-val ' + dirOf(o.disp) + '">' + odi(o.disp + '%', 1) + '</b>' + (o.state ? '<span class="hx-st ' + (o.state === '과매도' ? 'on' : 'hot') + '">' + esc(o.state) + '</span>' : '') + '</div>' +
        '<div class="hx-trk map" style="--lo:' + (lo != null ? X(lo) : 0) + '%;--hi:' + (hi != null ? X(hi) : 100) + '%"><i class="hx-e m" style="left:' + X(0) + '%"></i>' +
        o.bottoms.map(function (b, j) { return '<i class="hx-b" style="left:' + X(NV(b[1])) + '%;--k:' + j + '"></i>'; }).join('') +
        '<i class="hx-pin" style="left:' + X(dv) + '%;--from:' + (p ? X(NV(p.disp)) : X(0)) + '%"></i></div>' +
        '<div class="hx-ax">' + (lo != null ? '<span style="left:' + X(lo) + '%">−' + Math.abs(lo) + '</span>' : '') + '<span style="left:' + X(0) + '%">0</span>' + (hi != null ? '<span style="left:' + X(hi) + '%">+' + hi + '</span>' : '') + '</div>' +
        '<div class="hx-meta">' + meta + '</div>' };
    });
    cards.push({ k: 'legend', cls: 'hx-legend', sig: [lo, hi].join('|'), html: '<span class="hx-hint">줄을 누르면 그 종목 그래프로 내려갑니다</span>' +
      '<span><i class="b"></i>과거 바닥</span><span><i class="p"></i>지금</span>' + (lo != null ? '<span><i class="g"></i>과매도 −' + Math.abs(lo) + '% 이하</span>' : '') + (hi != null ? '<span><i class="r"></i>과열 +' + hi + '% 이상</span>' : '') + '<span>세 종목 같은 눈금</span>' });
    return cards;
  }

  /* ── 공포·탐욕 화면: 오늘 값을 큰 반원 게이지로 ── */
  function parseFG(d) {
    var box = d.getElementById('fg'); if (!box) return false;
    var sc = box.querySelector('.score'); if (!sc) { var t0 = TX(box); return !t0 || t0.indexOf('불러오는 중') >= 0 ? null : false; }
    var v = NV(TX(sc)); if (!isFinite(v)) return false;
    var mk = box.querySelector('.gauge .mark'), mv = mk ? parseFloat(mk.style.left) : NaN;
    var pn = box.closest('.panel'), h2 = pn ? pn.querySelector('h2') : null, desc = h2 ? TX(h2.querySelector('.desc')) : '', title = h2 ? TX(h2).replace(desc, '').trim() : '';
    var notes = Array.prototype.map.call(box.querySelectorAll('.note'), TX).filter(Boolean), all = notes.join(' · '), m;
    var bs = {}, re = /(\d+)\s*~\s*(\d+)/g, nt = TX(d.getElementById('fgh-note')); while ((m = re.exec(nt))) { bs[+m[1]] = 1; bs[+m[2]] = 1; }
    var th = Object.keys(bs).map(Number).filter(function (x) { return x > 0 && x < 100; }).sort(function (a, b) { return a - b; });
    var past = [], re2 = /(어제|1주 전|1달 전)\s*(\d+)/g; while ((m = re2.exec(all))) past.push([m[1], +m[2]]);
    var rg = /최저\s*(\d+)[^·]*·\s*최고\s*(\d+)/.exec(all), caps = Array.prototype.map.call(box.querySelectorAll('.cap span'), TX);
    return { v: isFinite(mv) ? mv : v, vt: TX(sc), lab: TX(box.querySelector('.fgrow b')), col: /^(#[0-9a-f]{3,8}|rgb\([\d\s,]+\))$/i.test(sc.style.color) ? sc.style.color : '', notes: notes, title: title, desc: desc,
      th: th.length === 4 ? th : null, past: past, rng: rg ? [+rg[1], +rg[2]] : null, caps: caps, panel: pn };
  }
  function fgCards(M, P0) {
    var th = M.th, zones = th ? [[0, th[0], 'z0'], [th[0], th[1], 'z1'], [th[1], th[2], 'z2'], [th[2], th[3], 'z3'], [th[3], 100, 'z4']] : [[0, 100, 'n']];
    var notes = M.notes.map(function (n) {
      return '<div>' + esc(n).replace(/(어제|1주 전|1달 전)(\s*\d+)/g, function (a, w, x) { var i = -1; M.past.forEach(function (p, j) { if (p[0] === w) i = j; }); return '<i class="hx-pd p' + i + '"></i>' + w + x; }) + '</div>';
    }).join('');
    return [{ k: 'fg', cls: 'hx-main hx-fg', sig: JSON.stringify([M.v, M.vt, M.lab, M.notes, M.th]), html:
      '<div class="hx-t col"><span>' + esc(M.title) + '</span><small>' + esc(M.desc) + '</small></div>' +
      '<div class="hx-dial">' + dialSVG({ w: 320, r: 118, sw: 16, mn: 0, mx: 100, minor: 5, val: M.v, from: P0 ? P0.v : 50, zones: zones, ticks: (th || []).map(function (t) { return [t, String(t)]; }), dots: M.past.map(function (p, i) { return [p[1], 'p' + i]; }), band: M.rng, dotR: 4.4 }) + '</div>' +
      '<div class="hx-read"><b class="hx-val" style="color:' + (M.col || '#eef0ff') + ';--pu-ink:' + (M.col || '#eef0ff') + '">' + odi(M.vt, 1) + '</b><span class="hx-fl" style="color:' + (M.col || '#eef0ff') + '">' + esc(M.lab) + '</span></div>' +
      (M.caps.length >= 2 ? '<div class="hx-ends big"><span>' + esc(M.caps[0]) + '</span><span>' + esc(M.caps[M.caps.length - 1]) + '</span></div>' : '') +
      '<div class="hx-notes">' + notes + (M.rng ? '<div><i class="hx-pd rg"></i>바깥 띠 = 최근 1년 범위</div>' : '') + '</div>' }];
  }

  function heroInit(st, d) {
    return;   // 화면 맨 위 계기판 카드(게이지·큰 숫자)는 쓰지 않음 — 원래 화면 내용만 보여 준다
    var kind = d.getElementById('sum-d') && d.getElementById('sum-c') ? 'ticker' : d.getElementById('sum-all') ? 'disp' : d.querySelector('#fg') && d.getElementById('fgh-note') ? 'fg' : '';
    var wrap = d.querySelector('.wrap'); if (!kind || !wrap) return;
    var el = d.createElement('section'); el.className = 'pu-hero hx-wait'; el.dataset.kind = kind; el.setAttribute('aria-label', '계기판');
    var hd = wrap.querySelector(':scope > header'), all = d.getElementById('sum-all'), before = kind === 'disp' && all && all.closest('.panel') ? all.closest('.panel') : hd ? hd.nextSibling : wrap.firstChild;
    wrap.insertBefore(el, before);
    var prev = null, slots = {}, keys = '', timer = 0, retried = 0, dup = null;
    function fold() { el.hidden = true; if (dup) { dup.classList.remove('pu-dup'); dup = null; } }
    function render() {
      timer = 0; if (st.dead) return;
      var M = null; try { M = kind === 'ticker' ? parseTicker(d) : kind === 'disp' ? parseDisp(d) : parseFG(d); } catch (e) { M = false; }
      if (M === null) return;                                              // 아직 불러오는 중
      if (M === false) { fold(); if (st.sync) st.sync(); return; }         // 못 읽음 → 계기판을 접고 원래 화면만
      var cards; try { cards = kind === 'ticker' ? tickerCards(M, prev) : kind === 'disp' ? dispCards(M, prev) : fgCards(M, prev); } catch (e) { fold(); return; }
      var ks = cards.map(function (c) { return c.k; }).join(',');
      if (ks !== keys) {                                                   // 처음이거나 카드 구성이 달라짐 → 통째로
        keys = ks; slots = {}; el.innerHTML = ''; el.classList.remove('hx-wait'); el.hidden = false; var grid = null;
        cards.forEach(function (c, i) {
          var n = d.createElement(c.to ? 'button' : 'div'); if (c.to) { n.type = 'button'; n.dataset.to = c.to; }
          n._base = (c.k === 'top' || c.k === 'legend' ? '' : 'hx-card '); n.className = n._base + (c.cls || ''); n.style.setProperty('--k', i); n.innerHTML = c.html; n._sig = c.sig; slots[c.k] = n;
          if (c.grid) { if (!grid) { grid = d.createElement('div'); grid.className = 'hx-grid'; el.appendChild(grid); } grid.appendChild(n); } else el.appendChild(n);
        });
      } else cards.forEach(function (c) {                                   // 값이 바뀐 카드만 다시 그린다(그 카드만 움직임)
        var n = slots[c.k]; if (!n || n._sig === c.sig) return;
        n._sig = c.sig; n.className = n._base + (c.cls || ''); n.innerHTML = c.html;
      });
      el.hidden = false;
      if (kind === 'fg' && M.panel && !dup) { dup = M.panel; dup.classList.add('pu-dup'); }   // 같은 내용이 두 번 보이지 않게 원래 칸은 접어 둠(글자는 그대로 남아 있음)
      prev = M; if (st.sync) st.sync();
      clearTimeout(el._settle); el._settle = setTimeout(function () {       // 다 굴렀으면 평범한 글자로 되돌린다(빛 번짐이 숫자 칸에 잘리지 않게)
        $$('.pu-od', el).forEach(function (o) { o.replaceWith(d.createTextNode(o.textContent)); }); el.normalize();
      }, 1900);
      if (M.retry && retried++ < 4) kick(700);
    }
    function kick(ms) { if (!timer) timer = setTimeout(render, ms > 0 ? ms : 140); }
    var srcs = kind === 'ticker' ? ['sum-d', 'sum-b', 'sum-c', 'sum-n'] : kind === 'disp' ? ['sum-all', 'sum-soxl', 'sum-tqqq', 'sum-mstr'] : ['fg', 'fgh-note'];
    srcs.forEach(function (id) { var e = d.getElementById(id); if (e) new st.win.MutationObserver(function () { kick(); }).observe(e, { childList: true, subtree: true, characterData: true }); });
    el.addEventListener('click', function (e) {                            // 카드를 누르면 그 숫자가 나온 칸으로
      var b = e.target.closest ? e.target.closest('[data-to]') : null, tg = b ? d.getElementById(b.dataset.to) : null, pn = tg ? tg.closest('.panel') : null; if (!pn) return;
      var fr = st.f.getBoundingClientRect(), r = pn.getBoundingClientRect();
      W.scrollTo({ top: Math.max(0, W.scrollY + fr.top + r.top - 58), behavior: RM ? 'auto' : 'smooth' });
      pn.classList.remove('pu-flash'); void pn.offsetWidth; pn.classList.add('pu-flash'); setTimeout(function () { pn.classList.remove('pu-flash'); }, 1600);
    });
    st.heroReplay = function () { prev = null; Object.keys(slots).forEach(function (k) { slots[k]._sig = null; }); render(); };   // 새로고침을 누르면 처음부터 다시 움직임
    render();
  }
  /* 계기판이 따로 없는 화면: 원래 있던 게이지·큰 숫자가 들어올 때 움직이게만 한다(자리 표시는 page.css) */
  function enliven(st) {
    if (RM || st.dead || st.rolled || !st.shown || !st.doc) return; st.rolled = true;
    $$('.kv4 .v, .tile .v, .tiles .v', st.doc).slice(0, 14).forEach(function (b) { rollIn(st, b); });
  }

  /* ───────── 5-3. 양식 바꾸기 ─────────
     원래 화면의 글자·순서는 그대로 두고 담는 모양만 바꾼다.
     · 요약 줄('a · b · c'로 이어 쓴 줄) → 조각 카드 여러 개(가운뎃점은 숨겨 둘 뿐 지우지 않는다)
     · 칸 제목 → 번호가 붙은 머리띠 + 접기·펴기 단추
     · 제목 아래 → 그 화면의 칸으로 바로 가는 차례 단추 */
  function chipify(st, el) {
    var d = st.doc; if (!d || el.querySelector('.nx-chip') || el.querySelector('table,div,ul,ol,p,details,input,select,button,textarea')) return;
    var txt = el.textContent || '', b0 = el.firstElementChild;
    if (!/\s·\s/.test(txt) || txt.indexOf('불러오는 중') >= 0 || !(b0 && b0.tagName === 'B' && el.firstChild === b0 && NUM.test(b0.textContent))) { el.classList.remove('nx-chips'); return; }   // 맨 앞이 굵은 숫자인 '시세 줄'만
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
      if (j) { var sp = d.createElement('i'); sp.className = 'nx-sep'; sp.textContent = ' · '; el.appendChild(sp); }
      var c = d.createElement('span'); c.className = 'nx-chip'; c.style.setProperty('--j', j); g.forEach(function (n) { c.appendChild(n); }); el.appendChild(c);
    });
    el.classList.add('nx-chips');
  }
  function jumpTo(st, pn) {
    if (pn.classList.contains('nx-fold')) foldSet(st, pn, false);
    var fr = st.f.getBoundingClientRect(), r = pn.getBoundingClientRect();
    W.scrollTo({ top: Math.max(0, W.scrollY + fr.top + r.top - 62), behavior: RM ? 'auto' : 'smooth' });
    pn.classList.remove('pu-flash'); void pn.offsetWidth; pn.classList.add('pu-flash'); setTimeout(function () { pn.classList.remove('pu-flash'); }, 1600);
  }
  function foldSet(st, pn, fold) {
    pn.classList.toggle('nx-fold', fold); var b = pn.querySelector(':scope > h2 .nx-fold-b'); if (b) b.setAttribute('aria-expanded', fold ? 'false' : 'true');
    if (!fold) { try { $$('.js-plotly-plot', pn).forEach(function (gd) { if (st.win.Plotly && gd.data) st.win.Plotly.Plots.resize(gd); }); } catch (e) {} setTimeout(function () { checkVeiled(st); }, 60); }
    if (st.sync) st.sync();
  }
  function reformat(st, d) {
    var wrap = d.querySelector('.wrap'); if (!wrap) return;
    var panels = $$('.wrap > .panel', d).filter(function (pn) { return pn.firstElementChild && pn.firstElementChild.tagName === 'H2'; });
    panels.forEach(function (pn) {
      var h2 = pn.firstElementChild, b = d.createElement('button'); b.type = 'button'; b.className = 'nx-fold-b'; b.setAttribute('aria-label', '이 칸 접기·펴기'); b.setAttribute('aria-expanded', 'true');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'; h2.appendChild(b);
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); buzz(); foldSet(st, pn, !pn.classList.contains('nx-fold')); });
    });
    var live = panels.filter(function (pn) { return !pn.classList.contains('pu-dup'); });
    if (live.length >= 3) {
      var nav = d.createElement('nav'); nav.className = 'nx-jump'; nav.setAttribute('aria-label', '이 화면의 칸으로 바로 가기');
      live.forEach(function (pn, i) {
        var h = pn.firstElementChild.cloneNode(true); $$('.desc,button,small', h).forEach(function (x) { x.remove(); });
        var t = (h.textContent || '').replace(/\s+/g, ' ').trim(); if (t.length > 16) t = t.slice(0, 15) + '…';
        var b = d.createElement('button'); b.type = 'button'; b.innerHTML = '<b>' + (i < 9 ? '0' : '') + (i + 1) + '</b>' + esc(t); b.addEventListener('click', function () { buzz(); jumpTo(st, pn); }); nav.appendChild(b);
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
      tabs.innerHTML = '<i class="blob"></i>' + GROUPS.map(function (G) { return '<button type="button" data-g="' + G.id + '">' + ICON[G.id] + '<span>' + G.t + '</span></button>'; }).join('');
      rail.innerHTML = '<div class="wm"><i></i>네온</div>' + GROUPS.map(function (G) {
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
  }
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
    var y = W.scrollY, dy = y - lastY; lastY = y;
    if ((dy > 0) !== (acc > 0)) acc = 0; acc += dy;
    if (y < 80 || acc < -14 || y + W.innerHeight > D.documentElement.scrollHeight - 30) tabs.classList.remove('away'); else if (acc > 70) tabs.classList.add('away');
    if (!vt) vt = setTimeout(function () { vt = 0; checkVeiled(CUR); }, 140);
  }, { passive: true });

  function foot(s) { $('#foot-orig').href = '../' + s + '.html'; $('#foot-live').href = '../live/' + s + '.html'; $('#foot-pulse').href = '../pulse/#' + s; $('#foot-dash').href = '../dash/#' + s; }

  /* 누른 자리의 물결 */
  var rip = $('#rip');
  function ripple(x, y) {
    if (RM) return; var h = '<span></span><span class="b"></span>';
    for (var i = 0; i < 7; i++) { var a = Math.random() * 6.283, d = 26 + Math.random() * 34; h += '<em style="--x:' + (Math.cos(a) * d).toFixed(0) + 'px;--y:' + (Math.sin(a) * d).toFixed(0) + 'px"></em>'; }
    var box = D.createElement('div'); box.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px'; box.innerHTML = h; rip.appendChild(box);
    setTimeout(function () { box.remove(); }, 900);
  }
  function buzz() { try { if (!RM && navigator.vibrate) navigator.vibrate(8); } catch (e) {} }   // 화면을 옮길 때 손끝에 '톡'
  D.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('button,a')) ripple(e.clientX, e.clientY); }, { passive: true });

  /* ───────── 7. 시세: 각 화면이 읽는 것과 같은 자료 파일에서 마지막 값만 뽑는다(계산식도 그 화면들과 같게) ───────── */
  var KEY = 'ne-data-v1', TTL = 9 * 60000, T = null, base = null;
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
    if (t.mood) root.style.setProperty('--mood', t.mood);
    tkShow(true); renderGrid(); age(); applyDir(); if (CUR) setTrace(CUR.slug); mkTick(true);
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
      var col = /^#[0-9a-f]{3,8}$/i.test(it.col || '') ? it.col : '#eef0ff';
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
        var col = /^#[0-9a-f]{3,8}$/i.test(it.col || '') ? it.col : '#eef0ff';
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
  // 휴장일·조기 마감(오후 1시)은 뉴욕증권거래소 공지 기준. 목록에 없는 해는 주말만 가린다.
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
    if ((s === 'pre' || s === 'closed') && left >= 0 && left <= 1800) s = 'soon';                 // 개장 30분 전부터는 등이 빨리 뜀
    if (mk.dataset.s !== s) mk.dataset.s = s;
    mk.title = '미국 정규장(뉴욕 9:30~16:00) 기준';
  }
  setInterval(function () { if (!D.hidden) mkTick(false); }, 1000);

  /* ───────── 9. 제목 뒤를 지나가는 시세선: 이 화면 종목의 최근 6개월 종가(진짜 값) ───────── */
  var SER = { analysis: 'TQQQ', board: 'TQQQ', soxl: 'SOXL', mstr: 'MSTR', btc: 'BTC', cfg: 'CFG', fg: 'FG' };
  var SNAME = { 'S&P500': 'S&P 500', CFG: '가상자산 공포·탐욕 지수', FG: '공포·탐욕 지수' };
  var cv = $('#trace'), cx = cv.getContext ? cv.getContext('2d') : null, cap = $('#cap');
  var TR = { a: null, key: '', t0: 0, raf: 0, timer: 0, vis: true, w: 0, h: 0 }, fgP = null;
  function setTrace(slug) {
    var key = SER[slug] || 'S&P500', a = T && T.s ? T.s[key] : null;
    if (key === 'FG' && !a) {                           // 공탐 기록은 그 화면에서만 필요 → 그때 받는다
      if (!fgP) fgP = getJSON('fg_hist.json').then(function (d) { if (d && d.v && T) { T.s = T.s || {}; T.s.FG = tail(d.v, 126); if (CUR && CUR.slug === 'fg') setTrace('fg'); } fgP = null; });
      a = null;
    }
    var id = key + ':' + (a ? a.length + ':' + a[a.length - 1] : '-') + ':' + ACC.hex + HOT.hex;
    if (id === TR.key) return; TR.key = id; TR.a = a && a.length > 8 ? a : null; TR.rgb = ACC.rgb.slice(); TR.hot = HOT.rgb.slice();
    cap.textContent = TR.a ? (SNAME[key] || key) + ' · 최근 6개월' : ''; cap.classList.toggle('on', !!TR.a);
    TR.t0 = performance.now(); TR.beatAt = TR.t0 + 1500; kick();
  }
  function size() {
    var r = cv.getBoundingClientRect(), dpr = Math.min(2, W.devicePixelRatio || 1); if (!r.width) return false;
    if (TR.w !== r.width || TR.h !== r.height || TR.dpr !== dpr) { TR.w = r.width; TR.h = r.height; TR.dpr = dpr; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    return true;
  }
  function kick() { if (!cx || TR.raf) return; clearTimeout(TR.timer); TR.raf = requestAnimationFrame(frame); }
  function beat() { if (RM) return; TR.beatAt = performance.now(); kick(); }
  function frame(now) {
    TR.raf = 0; if (!size()) return;
    if (TR.drawn && now - TR.t0 > 1200 && now - TR.drawn < 30 && !D.hidden && TR.vis) { TR.raf = requestAnimationFrame(frame); return; }   // 다 그려진 뒤엔 초당 30장쯤
    TR.drawn = now;
    var w = TR.w, h = TR.h, a = TR.a, c = TR.rgb || ACC.rgb, col = function (o) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + o + ')'; };
    cx.setTransform(TR.dpr, 0, 0, TR.dpr, 0, 0); cx.clearRect(0, 0, w, h);
    if (!a) return;
    var p = RM ? 1 : clamp((now - TR.t0) / 1100, 0, 1); p = 1 - Math.pow(1 - p, 3);
    var n = a.length, lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), sp = hi - lo || 1, x1 = w - 18, x0 = Math.max(-2, x1 - 620), y0 = 16, y1 = 70, hc = TR.hot || c, hot = function (o) { return 'rgba(' + hc[0] + ',' + hc[1] + ',' + hc[2] + ',' + o + ')'; };
    function X(i) { return x0 + (x1 - x0) * i / (n - 1); } function Y(v) { return y1 - (v - lo) / sp * (y1 - y0); }
    cx.save(); cx.beginPath(); cx.rect(0, 0, x0 + (x1 - x0) * p + 1, h); cx.clip();
    cx.beginPath(); for (var i = 0; i < n; i++) { if (i) cx.lineTo(X(i), Y(a[i])); else cx.moveTo(X(i), Y(a[i])); }
    var gs = cx.createLinearGradient(x0, 0, x1, 0); gs.addColorStop(0, col(1)); gs.addColorStop(0.55, col(1)); gs.addColorStop(1, hot(1));
    cx.lineJoin = 'round'; cx.lineCap = 'round'; cx.lineWidth = 3; cx.strokeStyle = gs; cx.shadowColor = hot(1); cx.shadowBlur = 16; cx.stroke(); cx.stroke(); cx.shadowBlur = 0;
    cx.lineTo(X(n - 1), h); cx.lineTo(X(0), h); cx.closePath();
    var g = cx.createLinearGradient(0, y0, 0, h); g.addColorStop(0, hot(0.34)); g.addColorStop(0.6, col(0.1)); g.addColorStop(1, col(0)); cx.fillStyle = g; cx.fill();
    cx.restore();
    /* 빛 구슬 셋이 선을 따라 쉬지 않고 흐르고, 끝점(지금)에서는 고리가 계속 퍼진다 */
    var again = p < 1;
    if (!RM && p >= 1) {
      again = true;
      for (var b = 0; b < 3; b++) {
        var q = ((now - TR.t0) / 2600 + b / 3) % 1, head = q * (n - 1), from = Math.max(0, head - n * 0.07), st = Math.floor(from);
        cx.beginPath(); for (var j = st; j <= Math.floor(head); j++) { if (j === st) cx.moveTo(X(j), Y(a[j])); else cx.lineTo(X(j), Y(a[j])); }
        cx.lineWidth = 4; cx.strokeStyle = 'rgba(255,255,255,.95)'; cx.shadowColor = '#fff'; cx.shadowBlur = 12; cx.stroke(); cx.shadowBlur = 0;
      }
      for (var r2 = 0; r2 < 2; r2++) { var k = ((now - TR.t0) / 1300 + r2 / 2) % 1; cx.beginPath(); cx.arc(X(n - 1), Y(a[n - 1]), 5 + k * 20, 0, 6.2832); cx.lineWidth = 2.2; cx.strokeStyle = hot(0.9 * (1 - k)); cx.stroke(); }
    }
    if (p > 0.97) { cx.beginPath(); cx.arc(X(n - 1), Y(a[n - 1]), 5.5, 0, 6.2832); cx.fillStyle = '#fff'; cx.shadowColor = hot(1); cx.shadowBlur = 18; cx.fill(); cx.fill(); cx.shadowBlur = 0; }
    /* 왼쪽(오래된 쪽)은 흐리게 → 제목 글자를 가리지 않는다 */
    cx.globalCompositeOperation = 'destination-in'; var m = cx.createLinearGradient(0, 0, w, 0); var f0 = clamp(x0 / w, 0, .9); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(f0, 'rgba(0,0,0,' + (f0 > 0.01 ? 0 : 0.1) + ')'); m.addColorStop(f0 + (1 - f0) * 0.42, 'rgba(0,0,0,.34)'); m.addColorStop(f0 + (1 - f0) * 0.8, 'rgba(0,0,0,1)');
    cx.fillStyle = m; cx.fillRect(0, 0, w, h); cx.globalCompositeOperation = 'source-over';
    if (D.hidden || !TR.vis) return;
    if (again) TR.raf = requestAnimationFrame(frame);
  }
  if (W.IntersectionObserver) new IntersectionObserver(function (es) { TR.vis = es[0].isIntersecting; if (TR.vis) kick(); }).observe(cv);
  W.addEventListener('resize', function () { placeInd(true); kick(); if (CUR && CUR.sync) CUR.sync(); });
  if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { placeInd(true); });


  /* ───────── 불꽃: 화면 전체에 떠다니는 빛 알갱이 ─────────
     방향 = 이 화면 종목의 오늘 등락(오르면 아래에서 솟고, 내리면 위에서 떨어진다) · 개수와 빠르기 = 등락 크기 · 색 = 등락 색 + 화면 색 */
  var fx = $('#fx'), fc = fx && fx.getContext ? fx.getContext('2d') : null, FX = { p: [], n: 0, dir: 1, mag: 0.4, raf: 0, last: 0, w: 0, h: 0, spr: {}, col: [[34, 225, 255]] };
  function sprite(rgb) {
    var k = rgb.join(','); if (FX.spr[k]) return FX.spr[k];
    var c = D.createElement('canvas'); c.width = c.height = 48; var g = c.getContext('2d'), gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(' + k + ',.95)'); gr.addColorStop(0.5, 'rgba(' + k + ',.28)'); gr.addColorStop(1, 'rgba(' + k + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, 48, 48); return (FX.spr[k] = c);
  }
  function fxNew(anywhere) {
    var up = FX.dir >= 0, sp = (16 + Math.random() * 46) * (0.7 + FX.mag * 0.3);
    return { x: Math.random() * FX.w, y: anywhere ? Math.random() * FX.h : up ? FX.h + 20 : -20, v: sp * (up ? -1 : 1), r: 2 + Math.random() * Math.random() * 9, a: 0.25 + Math.random() * 0.6,
      ph: Math.random() * 6.28, sw: 6 + Math.random() * 16, c: FX.col[(Math.random() * FX.col.length) | 0], st: Math.random() < 0.14 };
  }
  function fxSet(c) {
    FX.dir = c == null || c >= 0 ? 1 : -1; FX.mag = c == null ? 0.4 : Math.min(4, Math.abs(c));
    FX.n = Math.round(clamp(22 + FX.mag * 16, 22, 84) * (W.innerWidth > 900 ? 1.5 : 1)); FX.col = [HOT.rgb, HOT.rgb, ACC.rgb, [255, 255, 255]];
    FX.p.forEach(function (q) { q.v = Math.abs(q.v) * (FX.dir >= 0 ? -1 : 1); q.c = FX.col[(Math.random() * FX.col.length) | 0]; });
    fxKick();
  }
  function fxFrame(now) {
    FX.raf = 0; if (D.hidden || RM || !fc) return; FX.raf = requestAnimationFrame(fxFrame);
    if (now - FX.last < 31) return; var dt = Math.min(0.08, (now - FX.last) / 1000); FX.last = now;       // 초당 30장쯤이면 충분
    var dpr = Math.min(1.5, W.devicePixelRatio || 1), w = W.innerWidth, h = W.innerHeight;
    if (FX.w !== w || FX.h !== h) { FX.w = w; FX.h = h; fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr); }
    fc.setTransform(dpr, 0, 0, dpr, 0, 0); fc.clearRect(0, 0, w, h); fc.globalCompositeOperation = 'lighter';
    while (FX.p.length < FX.n) FX.p.push(fxNew(!FX.started));
    FX.started = true;
    for (var i = FX.p.length - 1; i >= 0; i--) {
      var q = FX.p[i]; q.y += q.v * dt * (q.st ? 2.6 : 1); q.ph += dt * 1.6;
      if (q.y < -40 || q.y > h + 40) { if (FX.p.length > FX.n) FX.p.splice(i, 1); else FX.p[i] = fxNew(false); continue; }
      var x = q.x + Math.sin(q.ph) * q.sw; fc.globalAlpha = q.a * (0.65 + 0.35 * Math.sin(q.ph * 2.3));
      if (q.st) { var L = q.r * 8; fc.drawImage(sprite(q.c), x - q.r * 0.6, q.v < 0 ? q.y : q.y - L, q.r * 1.2, L); }      // 길게 끌리는 불티
      else fc.drawImage(sprite(q.c), x - q.r * 2, q.y - q.r * 2, q.r * 4, q.r * 4);
    }
    fc.globalAlpha = 1; fc.globalCompositeOperation = 'source-over';
  }
  function fxKick() { if (!fc || RM || FX.raf || D.hidden) return; FX.last = performance.now() - 33; FX.raf = requestAnimationFrame(fxFrame); }
  D.addEventListener('visibilitychange', function () { if (!D.hidden) fxKick(); });

  /* ───────── 시작 ───────── */
  mkTick(true);
  var c0 = lget(KEY); if (c0 && c0.items && c0.at) { show(c0, null); if (!stale()) base = sig(c0); }
  route(slugFromHash(), true);
  if (stale()) setTimeout(poll, c0 ? 900 : 0);
})();
