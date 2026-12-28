/* live.js — "전광판" 스킨의 움직임.
   원본 페이지의 계산 코드는 건드리지 않고 겉에서만 거든다: 전광판 띠, 칸마다 달린 등, 값이 들어올 때의 훑기, 그래프 드러내기, 새 시세 알림.
   scripts/build_live.py 가 이 파일을 각 live/*.html 의 전광판 띠·메뉴 바로 뒤에 그대로 넣는다(띠와 메뉴가 첫 화면부터 제자리에 있도록). */
(function () {
  'use strict';
  var D = document, W = window;
  var RM = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function $(s, el) { return (el || D).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || D).querySelectorAll(s)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }

  /* ───────── 0. 첫 화면: 메뉴 띠 제자리 ───────── */
  var navIn = $('.lv-nav-in'), cur = $('.lv-nav a.cur');
  if (navIn) {
    var keep = parseFloat(ss('lv-nav-x')); if (keep > 0) navIn.scrollLeft = keep;      // 직전 쪽에서 보던 자리 그대로
    if (cur) {                                                                          // 지금 쪽 이름이 가려져 있으면 가운데로
      var r = cur.getBoundingClientRect(), n = navIn.getBoundingClientRect();
      if (r.left < n.left + 16 || r.right > n.right - 16) navIn.scrollLeft += (r.left - n.left) - (n.width - r.width) / 2;
    }
    W.addEventListener('pagehide', function () { ss('lv-nav-x', String(navIn.scrollLeft)); });
  }

  /* ───────── 1. 전광판 띠 ───────── */
  var KEY = 'lv-ticker-v2', tape = $('#lv-tape'), run = $('#lv-run'), track = $('#lv-track'), ageEl = $('#lv-age');
  var T = null;          // 지금 띠에 보이는 시세
  var base = null;       // 이 화면의 본문이 그려질 때의 시세 서명 (새 시세가 오면 이것과 비교)
  var SPEED = 46;        // 초당 픽셀

  // 점글자(Doto)의 소수점은 '+'처럼 보여서, 네모 점 하나로 바꿔 그린다
  function led(s) { return esc(s).replace(/\./g, '<i class="lv-pt"></i>'); }
  function price(v) { return v >= 10000 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function val(i) { return i.p != null ? i.p : i.v != null ? i.v : i.plate; }
  function sig(t) { return t && t.items ? t.items.map(function (i) { return (i.k || i.plate) + ':' + val(i); }).join('|') : ''; }

  function itemHTML(it, changed) {
    var cls = 'lv-it' + (changed ? ' chg' : ''), tag = it.href ? 'a' : 'span', href = it.href ? ' href="' + esc(it.href) + '"' : '';
    var say = it.plate ? it.plate + (it.v != null ? ' ' + it.v : '') + (it.z ? ' ' + it.z : '')
                       : it.k + ' ' + price(it.p) + (it.c == null ? '' : it.c > 0.004 ? ' 상승 ' : it.c < -0.004 ? ' 하락 ' : ' 보합 ') + (it.c == null ? '' : Math.abs(it.c).toFixed(2) + '%');
    href += ' aria-label="' + esc(say) + '"';
    if (it.plate) {                                   // 한글 이름표(+값): 공탐, 종가 날짜 등
      var col = /^#[0-9a-f]{3,8}$/i.test(it.col || '') ? it.col : '';
      var v = it.v != null ? '<span class="p"' + (col ? ' style="color:' + col + ';text-shadow:0 0 9px ' + col + '99"' : '') + '>' + led(String(it.v)) + '</span>' : '';
      var z = it.z ? '<span class="lv-plate z"' + (col ? ' style="color:' + col + '"' : '') + '>' + esc(it.z) + '</span>' : '';
      return '<' + tag + ' class="' + cls + '"' + href + '><span class="lv-plate">' + esc(it.plate) + '</span>' + v + z + '</' + tag + '>';
    }
    var c = it.c, dir = c > 0.004 ? 'up' : c < -0.004 ? 'dn' : 'fl';
    return '<' + tag + ' class="' + cls + '"' + href + '><b>' + led(it.k) + '</b><span class="p">' + led(price(it.p)) + '</span>' +
      (c == null ? '' : '<span class="c ' + dir + '">' + led(Math.abs(c).toFixed(2)) + '%</span>') + '</' + tag + '>';
  }
  function render(t, prev) {
    if (!track || !t || !t.items || !t.items.length) return;
    var old = {}; if (prev && prev.items) prev.items.forEach(function (i) { old[i.k || i.plate] = val(i); });
    var one = t.items.map(function (i) { var o = old[i.k || i.plate]; return itemHTML(i, o != null && o !== val(i)); }).join('');
    track.innerHTML = '<div class="lv-set">' + one + '</div>';
    T = t; fit(); tick();
  }
  // 띠 길이에 맞춰 벌 수와 속도를 정하고, 위치를 시계에 맞춘다 → 다른 쪽으로 넘어가도 같은 자리에서 이어 흐름
  function fit() {
    if (!track || !track.firstElementChild) return;
    var set = track.firstElementChild, w = set.getBoundingClientRect().width; if (!w) return;
    if (RM) { while (track.children.length > 1) track.removeChild(track.lastChild); return; }
    var need = Math.max(2, Math.ceil((run ? run.clientWidth : 0) / w) + 1);
    while (track.children.length < need) { var c = set.cloneNode(true); c.setAttribute('aria-hidden', 'true'); track.appendChild(c); }
    while (track.children.length > need) track.removeChild(track.lastChild);
    var dur = w / SPEED;
    track.style.setProperty('--lv-w', w.toFixed(1) + 'px');
    track.style.setProperty('--lv-dur', dur.toFixed(2) + 's');
    track.style.animationDelay = (-((Date.now() / 1000) % dur)).toFixed(2) + 's';
  }
  function tick() {
    if (!tape || !ageEl) return;
    if (!T || !T.ts) { ageEl.textContent = '연결 중'; tape.dataset.state = 'wait'; return; }
    var m = Math.max(0, Math.round((Date.now() - T.ts) / 60000));
    ageEl.textContent = m < 1 ? '방금 갱신' : m < 60 ? m + '분 전' : m < 60 * 36 ? Math.round(m / 60) + '시간 전' : Math.round(m / 1440) + '일 전';
    tape.dataset.state = m <= 50 ? 'live' : m <= 60 * 26 ? 'late' : 'dead';
    tape.title = '시세 자료가 마지막으로 갱신된 때: ' + new Date(T.ts).toLocaleString('ko-KR');
  }
  /* 띠에 흐르는 값: 각 쪽이 읽는 것과 같은 자료 파일에서 마지막 값만 뽑는다(계산식도 그 쪽들과 같게).
     live/ticker.json 이 있고 40분 안에 만들어진 것이면(= scripts/build_live.py 가 주기적으로 도는 중) 그걸 먼저 쓴다 — 훨씬 가볍다. */
  var TTL = 9 * 60000;                                // 자료 파일은 10분 단위로 새로 받게 되어 있다
  function save(t) { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {} }
  function cached() { try { var t = JSON.parse(localStorage.getItem(KEY) || 'null'); return t && t.items && t.at ? t : null; } catch (e) { return null; } }
  function getJSON(name) {                            // 상대 주소 → (머리의 fetch 보정으로) 한 단계 위 폴더의 원본 자료
    return fetch(name + '?' + Math.floor(Date.now() / 600000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function pct(a, b) { return Math.round((a / b - 1) * 10000) / 100; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function stamp(d) { var t = d && d.updated ? Date.parse(d.updated) : NaN; return isNaN(t) ? 0 : t; }
  function daily(k, href, d, key) {                   // d.ohlc[key] = [[ts,o,h,l,c],…] 일봉 → 마지막 종가와 전일 대비
    var rows = d && d.ohlc && d.ohlc[key], n = rows ? rows.length : 0;
    return n >= 2 && rows[n - 1][4] && rows[n - 2][4] ? { k: k, p: r2(rows[n - 1][4]), c: pct(rows[n - 1][4], rows[n - 2][4]), href: href } : null;
  }
  function chartItem(k, href, ch, f) {                // tq.json 의 차트 배열 → 마지막 값과 전일 대비
    var a = ch && ch[f], n = a ? a.length : 0;
    return n >= 2 && a[n - 1] && a[n - 2] ? { k: k, p: r2(a[n - 1]), c: pct(a[n - 1], a[n - 2]), href: href } : null;
  }
  function zone5(v, a, b, c, d) { return v < a ? 0 : v < b ? 1 : v < c ? 2 : v < d ? 3 : 4; }
  var ZCOL = ['#f23645', '#f0a030', '#c9cfd8', '#8be37a', '#5ad445'], ZKR = ['극단적 공포', '공포', '중립', '탐욕', '극단적 탐욕'];
  function compose(S) {                               // S = 받은 자료 묶음. 없는 것은 그 칸만 빠진다
    var items = [], ts = 0, sc = S.sc && S.sc.data, tq = S.tq, cf = S.cf;
    [S.tq, S.cf, S.so, S.ms, S.bt].forEach(function (d) { ts = Math.max(ts, stamp(d)); });
    if (S.sc && S.sc.at) ts = Math.max(ts, Date.parse(S.sc.at) || 0);
    var date = (sc && sc.date) || (tq && tq.spx && tq.spx.date);
    if (date) items.push({ plate: (+date.slice(5, 7)) + '/' + (+date.slice(8, 10)) + ' ' + (sc && sc.bar_final === false ? '장중' : '종가'), href: 'spband.html' });
    if (tq && tq.spx) items.push(chartItem('S&P500', 'spband.html', tq.spx.chart, 'idx'));
    if (tq && tq.qqq) items.push(chartItem('QQQ', 'ndx.html', tq.qqq.chart, 'idx'));   // QQQ 화면은 없앴다 → 같은 지수를 다루는 NDX 화면으로
    if (tq && tq.spx) items.push(chartItem('TQQQ', 'analysis.html', tq.spx.chart, 'tq'));
    items.push(daily('SOXL', 'soxl.html', S.so, 'SOXL_1d'), daily('MSTR', 'mstr.html', S.ms, 'MSTR_1d'), daily('BTC', 'btc.html', S.bt, 'BTC_1d'));
    var fg = tq && tq.fg;                             // 공탐: fg.html 과 같은 값·같은 색 기준
    if (fg && fg.score != null) {
      var z = zone5(fg.score, 25, 45, 55, 75), kr = { 'extreme fear': ZKR[0], 'fear': ZKR[1], 'neutral': ZKR[2], 'greed': ZKR[3], 'extreme greed': ZKR[4] }[fg.rating] || fg.rating || '';
      items.push({ plate: '공탐', v: +fg.score.toFixed(0), z: kr, col: ZCOL[z], href: 'fg.html' });
    }
    if (cf && cf.v && cf.v.length) {                  // 가상자산 공탐: cfg.html 과 같은 값·같은 기준
      var v = cf.now && cf.now.v != null ? cf.now.v : cf.v[cf.v.length - 1], zc = zone5(v, 20, 40, 60, 80);
      items.push({ plate: '가상자산 공탐', v: v, z: ZKR[zc], col: ZCOL[zc], href: 'cfg.html' });
    }
    return { ts: ts || Date.now(), at: Date.now(), items: items.filter(Boolean) };
  }

  var polling = null;
  function poll() {
    if (polling) return polling;
    var prev = T;
    function show(t, final) {
      if (!t.items.length) return;
      render(t, final && prev && sig(prev) !== sig(t) ? prev : null);
      if (final) { save(t); if (base == null) base = sig(t); }
    }
    polling = fetch(new URL('ticker.json', location.href).href + '?' + Math.floor(Date.now() / 60000), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (t) {
        if (t && t.items && t.ts && Date.now() - t.ts < 40 * 60000) { t.at = Date.now(); show(t, true); return t; }
        var S = {};                                   // 가벼운 것부터 받아 먼저 띄우고, 무거운 일봉 파일은 뒤이어
        return Promise.all([getJSON('simple_check.json'), getJSON('tq.json'), getJSON('cfg_hist.json')]).then(function (a) {
          S.sc = a[0]; S.tq = a[1]; S.cf = a[2];
          if (!T) show(compose(S), false);
          return Promise.all([getJSON('soxl_data.json'), getJSON('mstr_data.json'), getJSON('btc_data.json')]);
        }).then(function (a) {
          S.so = a[0]; S.ms = a[1]; S.bt = a[2];
          var t2 = compose(S); show(t2, true); return t2.items.length ? t2 : null;
        });
      }).catch(function () { return null; }).then(function (t) { polling = null; return t; });
    return polling;
  }
  function stale() { return !T || !T.at || Date.now() - T.at > TTL; }

  /* ───────── 2. 새 시세가 왔을 때 ───────── */
  var pill = null;
  function refreshPage() {
    var b = $('#refresh'); hidePill(); base = sig(T);
    if (b) b.click(); else location.reload();
  }
  function showPill() {
    if (!pill) {
      pill = D.createElement('button'); pill.type = 'button'; pill.className = 'lv-new';
      pill.innerHTML = '<i></i>새 시세가 들어왔어요 · 화면 갱신';
      pill.addEventListener('click', refreshPage); D.body.appendChild(pill);
    }
    requestAnimationFrame(function () { pill.classList.add('on'); });
  }
  function hidePill() { if (pill) pill.classList.remove('on'); }
  function changed(t) { return !!(t && base != null && sig(t) !== base); }

  var hiddenAt = 0;
  D.addEventListener('visibilitychange', function () {
    if (D.hidden) { hiddenAt = Date.now(); return; }
    fit(); tick();
    var away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (stale()) poll().then(function (t) {          // 1분 넘게 자리를 비웠다 돌아왔고 시세가 달라졌으면 알아서 갱신
      if (changed(t)) { if (away > 60000) refreshPage(); else showPill(); }
    });
  });
  setInterval(function () {
    tick();
    if (!D.hidden && stale()) poll().then(function (t) { if (changed(t)) showPill(); });
  }, 30000);

  /* ───────── 3. 그래프가 그려지는 순간 (Plotly가 js-plotly-plot 클래스를 붙이면 CSS 신호 lv-plot 이 한 번 뜬다) ───────── */
  D.addEventListener('animationstart', function (e) {
    if (e.animationName !== 'lv-plot') return;
    var gd = e.target, box = gd.closest ? gd.closest('.plotbox') : null;
    if (gd.dataset.lvPlot) return; gd.dataset.lvPlot = '1';                 // 그래프 하나에 한 번만 (CSS 신호도 이 표시가 붙으면 꺼진다)
    if (box && box.scrollWidth > box.clientWidth + 4 && !box.dataset.moved) { box.scrollLeft = box.scrollWidth; box.dataset.moved = 1; }   // 휴대폰: 최근 쪽부터
    if (RM) return;
    var t = box || gd; t.classList.add('lv-draw');
    setTimeout(function () { t.classList.remove('lv-draw'); }, 1250);
  }, true);

  /* ───────── 4. 본문이 준비되면: 칸마다 달린 등 + 값이 들어올 때 훑기 ───────── */
  var NUM = /^[\s$₩]*[+\-−]?[\d,]+(\.\d+)?%?\s*$/;
  function land(el, animate) {
    var txt = el.textContent || '';
    if (!txt.trim() || txt.indexOf('불러오는 중') >= 0) return;
    var b = el.firstElementChild;                    // 맨 앞이 굵은 숫자면 '시세 줄'로 크게
    var isQuote = !!(b && b.tagName === 'B' && el.firstChild === b && NUM.test(b.textContent));
    el.classList.toggle('lv-quote', isQuote);
    if (!animate || RM || el._lvOff) return;
    var now = Date.now(); el._lvHits = (el._lvHits || []).filter(function (x) { return now - x < 20000; }); el._lvHits.push(now);
    if (el._lvHits.length > 3) { el._lvOff = true; return; }                       // 쉴 새 없이 바뀌는 줄(초읽기 등)은 훑지 않는다
    if (el._lvAt && now - el._lvAt < 1500) return; el._lvAt = now;
    el.classList.remove('lv-land'); void el.offsetWidth; el.classList.add('lv-land');
    setTimeout(function () { el.classList.remove('lv-land'); }, 1100);
  }
  function paneState(p) {
    if (p.querySelector('.err')) return 'err';
    return (p.textContent || '').indexOf('불러오는 중') >= 0 ? 'load' : 'ok';
  }
  function boot() {
    $$('.wrap div.sum').forEach(function (el) {
      land(el, false);                               // 이미 그려진 줄은 조용히 모양만
      new MutationObserver(function () { land(el, true); }).observe(el, { childList: true });
    });
    var timer = 0, wrap = $('.wrap');
    function scan() { timer = 0; $$('.wrap .panel').forEach(function (p) { var s = paneState(p); if (p.dataset.lv !== s) p.dataset.lv = s; }); }
    if (wrap) new MutationObserver(function () { if (!timer) timer = setTimeout(scan, 350); }).observe(wrap, { childList: true, subtree: true, characterData: true });
    scan();
    D.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('#refresh') : null;
      if (b) { b.classList.add('lv-busy'); setTimeout(function () { b.classList.remove('lv-busy'); }, 1200); }
    });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();

  if (D.fonts && D.fonts.ready) D.fonts.ready.then(fit);
  W.addEventListener('resize', fit);
  W.addEventListener('pageshow', function (e) { if (e.persisted) { fit(); tick(); if (stale()) poll(); } });

  // 시작: 저장해 둔 시세로 곧바로 띠를 켜고(본문과 같은 때의 값으로 본다), 오래됐으면 새로 받아 온다
  var c0 = cached();
  if (c0) { render(c0, null); if (!stale()) base = sig(c0); } else tick();
  if (stale()) poll();
})();
