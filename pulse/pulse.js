/* pulse.js — "맥박" 화면.
   원래 화면(../*.html)을 그대로 불러와(같은 주소의 iframe) 겉모습(page.css)과 움직임만 입힌다. 계산·자료는 원래 화면의 것 그대로.
   원래 화면을 고치면 여기에도 바로 반영된다(따로 만들어 두는 사본이 없다). */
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
  var savedNav = lget('pu-nav-v1');
  savedNav = savedNav && savedNav.filter(function (p) { return p[0] !== 'spband'; });   // 없앤 화면
  setPages(savedNav && savedNav.length ? savedNav : DEF.map(function (p) { return [p[0], p[1]]; }));
  var lastOf = lget('pu-last-v1') || {};

  /* ───────── 2. 색: 화면마다 색상만 다르고 밝기·선명도는 같다 ───────── */
  function oklch(L, C, H) {
    var h = H * Math.PI / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    var l = L + 0.3963377774 * a + 0.2158037573 * b, m = L - 0.1055613458 * a - 0.0638541728 * b, s = L - 0.0894841775 * a - 1.2914855480 * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    function g(x) { x = clamp(x, 0, 1); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); }
    return [g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), g(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
  }
  function hex(c) { return '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function accOf(s) { var p = page(alias(s)); return oklch(0.82, 0.135, p ? p.h : 240); }
  var ACC = { rgb: [169, 180, 255], hex: '#a9b4ff' };
  function setAccent(s) { ACC.rgb = accOf(s); ACC.hex = hex(ACC.rgb); root.style.setProperty('--acc', ACC.hex); }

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
    setAccent(s); renderNav(); setTrace(s); foot(s);
    var p = page(s); if (p) { lastOf[p.g] = s; lset('pu-last-v1', lastOf); }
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
    var r = st.doc.documentElement;
    if (!RM) { r.classList.add('pu-in'); setTimeout(function () { r.classList.remove('pu-in'); }, 1400); }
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
    r.classList.add('pu'); r.style.setProperty('--acc', ACC.hex); r.style.setProperty('--dx', (st.dir * 22) + 'px');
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
      D.title = (d.title || '맥박') + ' · 맥박';

      /* 높이를 본문에 맞춘다 → 스크롤은 바깥 화면 하나로만 */
      st.sync = function () {
        if (st.dead) return; var h = Math.ceil(r.getBoundingClientRect().height);
        if (h > 0 && h !== st.h) { st.h = h; st.f.style.height = h + 'px'; }
      };
      if (w.ResizeObserver) { var ro = new w.ResizeObserver(st.sync); ro.observe(r); if (d.body) ro.observe(d.body); }
      var n = 0, iv = setInterval(function () { if (st.dead || ++n > 40) { clearInterval(iv); return; } st.sync(); }, 500);
      st.sync();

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
        if (!loading && st === CUR) delete body.dataset.busy;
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
        if (b) { b.classList.add('pu-busy'); setTimeout(function () { b.classList.remove('pu-busy'); }, 1200); hidePill(); base = sig(T); beat(); }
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
    setPages(list); lset('pu-nav-v1', list); if (CUR) setAccent(CUR.slug); renderNav();
  }

  function land(st, el, animate) {
    var txt = el.textContent || '', waiting = txt.indexOf('불러오는 중') >= 0;
    el.classList.toggle('pu-wait', waiting);
    if (!txt.trim() || waiting) return;
    var b = el.firstElementChild;                       // 맨 앞이 굵은 숫자면 '시세 줄'로 크게
    var q = !!(b && b.tagName === 'B' && el.firstChild === b && NUM.test(b.textContent));
    el.classList.toggle('pu-quote', q);
    if (!animate || RM || el._off) return;
    var now = Date.now(); el._hits = (el._hits || []).filter(function (x) { return now - x < 20000; }); el._hits.push(now);
    if (el._hits.length > 3) { el._off = true; return; }                          // 쉴 새 없이 바뀌는 줄(초읽기 등)은 건드리지 않는다
    if (el._at && now - el._at < 1500) return; el._at = now;
    el.classList.remove('pu-land'); void el.offsetWidth; el.classList.add('pu-land');
    setTimeout(function () { el.classList.remove('pu-land'); }, 1100);
    if (q) rollIn(st, b);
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
      t.dataset.puDrawn = '1'; t.classList.add('pu-veil'); st.veiled.push(t);
      if (!st.io) st.io = new st.win.IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && st.shown) draw(st, e.target); }); }, { threshold: 0.08 });
      st.io.observe(t);
      setTimeout(function () { checkVeiled(st); }, 60);
    }
    dots(st, gd);
    if (gd.on) gd.on('plotly_afterplot', function () { if (gd._puRaf) return; gd._puRaf = requestAnimationFrame(function () { gd._puRaf = 0; if (!st.dead) dots(st, gd); }); });
  }
  function draw(st, t) {
    var i = st.veiled.indexOf(t); if (i < 0) return; st.veiled.splice(i, 1); if (st.io) st.io.unobserve(t);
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
      rail.innerHTML = '<div class="wm"><i></i>맥박</div>' + GROUPS.map(function (G) {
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
    var p = CUR ? page(CUR.slug) : null;
    if (p && p.g === b.dataset.g) { W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return; }
    var s = lastOf[b.dataset.g]; go(s && page(s) && page(s).g === b.dataset.g ? s : firstOf(b.dataset.g));
  });
  D.addEventListener('click', function (e) {             // 껍데기 안의 #이름 링크는 '사용자가 고른 이동'으로 표시(맨 위에서 시작)
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null; if (!a) return;
    var s = a.getAttribute('href').slice(1); if (CUR && CUR.slug === s) { e.preventDefault(); W.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return; }
    byUser = true;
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

  function foot(s) { $('#foot-orig').href = '../' + s + '.html'; $('#foot-live').href = '../live/' + s + '.html'; }

  /* 누른 자리의 물결 */
  var rip = $('#rip');
  function ripple(x, y) {
    if (RM) return; var sp = D.createElement('span'); sp.style.left = x + 'px'; sp.style.top = y + 'px'; rip.appendChild(sp);
    setTimeout(function () { sp.remove(); }, 600);
  }
  D.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('button,a')) ripple(e.clientX, e.clientY); }, { passive: true });

  /* ───────── 7. 시세: 각 화면이 읽는 것과 같은 자료 파일에서 마지막 값만 뽑는다(계산식도 그 화면들과 같게) ───────── */
  var KEY = 'pu-data-v1', TTL = 9 * 60000, T = null, base = null;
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
    tkShow(true); renderGrid(); age(); if (CUR) setTrace(CUR.slug); mkTick(true);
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

  /* 위 줄에서 하나씩 올라오는 시세 */
  var tk = $('#tk'), tkWin = $('#tk-win'), tkI = -1, tkTimer = 0, sheet = $('#sheet');
  function tkShow(restart) {
    if (!T || !T.items.length) return;
    if (restart) { clearInterval(tkTimer); tkTimer = setInterval(function () { if (!D.hidden && !sheet.classList.contains('on')) tkNext(); }, RM ? 6000 : 3200); if (tkI < 0) tkI = 0; tkPut(true); return; }
    tkPut(false);
  }
  function tkNext() { if (!T) return; tkI = (tkI + 1) % T.items.length; tkPut(false); }
  function tkPut(same) {
    var it = T.items[tkI % T.items.length], el = D.createElement('span'); el.className = 'tk-it' + (RM ? '' : ' in');
    el.innerHTML = itemHTML(it, same && it._chg);
    $$('.tk-it', tkWin).forEach(function (o) { if (RM) { o.remove(); return; } o.classList.remove('in'); o.classList.add('out'); setTimeout(function () { o.remove(); }, 330); });
    tkWin.appendChild(el); tk.setAttribute('aria-label', '시세 한눈에 보기 — ' + say(it));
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
  grid.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('.card') : null; if (!b) return; sheetSet(false); go(b.dataset.s); });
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
    var id = key + ':' + (a ? a.length + ':' + a[a.length - 1] : '-') + ':' + ACC.hex;
    if (id === TR.key) return; TR.key = id; TR.a = a && a.length > 8 ? a : null; TR.rgb = ACC.rgb.slice();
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
    var w = TR.w, h = TR.h, a = TR.a, c = TR.rgb || ACC.rgb, col = function (o) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + o + ')'; };
    cx.setTransform(TR.dpr, 0, 0, TR.dpr, 0, 0); cx.clearRect(0, 0, w, h);
    if (!a) return;
    var p = RM ? 1 : clamp((now - TR.t0) / 1100, 0, 1); p = 1 - Math.pow(1 - p, 3);
    var n = a.length, lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), sp = hi - lo || 1, x1 = w - 16, x0 = Math.max(-2, x1 - 620), y0 = 12, y1 = 58;
    function X(i) { return x0 + (x1 - x0) * i / (n - 1); } function Y(v) { return y1 - (v - lo) / sp * (y1 - y0); }
    cx.save(); cx.beginPath(); cx.rect(0, 0, x0 + (x1 - x0) * p + 1, h); cx.clip();
    cx.beginPath(); for (var i = 0; i < n; i++) { if (i) cx.lineTo(X(i), Y(a[i])); else cx.moveTo(X(i), Y(a[i])); }
    cx.lineJoin = 'round'; cx.lineCap = 'round'; cx.lineWidth = 2; cx.strokeStyle = col(0.95); cx.shadowColor = col(0.8); cx.shadowBlur = 10; cx.stroke(); cx.shadowBlur = 0;
    cx.lineTo(X(n - 1), h); cx.lineTo(X(0), h); cx.closePath();
    var g = cx.createLinearGradient(0, y0, 0, h); g.addColorStop(0, col(0.2)); g.addColorStop(1, col(0)); cx.fillStyle = g; cx.fill();
    cx.restore();
    /* 맥박: 빛 한 줄기가 선을 따라 지나가 끝점에서 퍼진다 */
    var again = p < 1, bt = now - TR.beatAt, CY = 4200;
    if (!RM && p >= 1 && bt >= 0) {
      var ph = bt % CY;
      if (ph < 1300) {
        var q = ph / 1300, head = q * (n - 1), from = Math.max(0, head - n * 0.16);
        cx.beginPath(); var st = Math.floor(from);
        for (var j = st; j <= Math.floor(head); j++) { if (j === st) cx.moveTo(X(j), Y(a[j])); else cx.lineTo(X(j), Y(a[j])); }
        cx.lineWidth = 3.2; cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.shadowColor = col(1); cx.shadowBlur = 14; cx.stroke(); cx.shadowBlur = 0; again = true;
      } else if (ph < 2300) {
        var k = (ph - 1300) / 1000; cx.beginPath(); cx.arc(X(n - 1), Y(a[n - 1]), 4 + k * 18, 0, 6.2832); cx.lineWidth = 1.6; cx.strokeStyle = col(0.8 * (1 - k)); cx.stroke(); again = true;
      }
    }
    if (p > 0.97) { cx.beginPath(); cx.arc(X(n - 1), Y(a[n - 1]), 4, 0, 6.2832); cx.fillStyle = '#fff'; cx.shadowColor = col(1); cx.shadowBlur = 12; cx.fill(); cx.shadowBlur = 0; }
    /* 왼쪽(오래된 쪽)은 흐리게 → 제목 글자를 가리지 않는다 */
    cx.globalCompositeOperation = 'destination-in'; var m = cx.createLinearGradient(0, 0, w, 0); var f0 = clamp(x0 / w, 0, .9); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(f0, 'rgba(0,0,0,' + (f0 > 0.01 ? 0 : 0.1) + ')'); m.addColorStop(f0 + (1 - f0) * 0.42, 'rgba(0,0,0,.34)'); m.addColorStop(f0 + (1 - f0) * 0.8, 'rgba(0,0,0,1)');
    cx.fillStyle = m; cx.fillRect(0, 0, w, h); cx.globalCompositeOperation = 'source-over';
    if (D.hidden || !TR.vis) return;
    if (again) TR.raf = requestAnimationFrame(frame);
    else if (!RM) TR.timer = setTimeout(kick, Math.max(30, CY - ((now - TR.beatAt) % CY)));
  }
  if (W.IntersectionObserver) new IntersectionObserver(function (es) { TR.vis = es[0].isIntersecting; if (TR.vis) kick(); }).observe(cv);
  W.addEventListener('resize', function () { placeInd(true); kick(); if (CUR && CUR.sync) CUR.sync(); });
  if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { placeInd(true); });

  /* ───────── 시작 ───────── */
  mkTick(true);
  var c0 = lget(KEY); if (c0 && c0.items && c0.at) { show(c0, null); if (!stale()) base = sig(c0); }
  route(slugFromHash(), true);
  if (stale()) setTimeout(poll, c0 ? 900 : 0);
})();
