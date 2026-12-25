/* 럭스(lux) 화면: 원래 화면(../<주소>.html)을 같은 주소의 iframe 으로 불러와 page.css 만 입힌다. */
(function () {
  'use strict';
  var D = document, W = window, $ = function (s) { return D.querySelector(s); };
  var G = [['stk', '종목'], ['sig', '신호'], ['mood', '심리'], ['more', '더보기']];
  var P = [['analysis', 'TQQQ', 'stk'], ['soxl', 'SOXL', 'stk'], ['qqq', 'QQQ', 'stk'], ['ndx', 'NDX', 'stk'], ['mstr', 'MSTR', 'stk'], ['btc', 'BTC', 'stk'], ['disp', '이격도', 'stk'], ['tax', '절세', 'stk'], ['realty', '부동산', 'stk'],
    ['spband', 'S&P 반반형 진입탈출선', 'sig'],
    ['fedwatch', 'FedWatch', 'mood'], ['fg', '공탐', 'mood'],
    ['cfg', '가상자산 공탐', 'more'], ['banban', '반반형', 'more'], ['simple', '간단지표', 'more'], ['board', 'TQQQ 신호판', 'more'], ['limits', '매매법 한계', 'more'], ['quotes', '명언', 'more']];
  var HOME = 'analysis', cur = null, frame = null, ro = null;
  var by = {}; P.forEach(function (p) { by[p[0]] = p; });
  var cssP = fetch('page.css?v=2').then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; });
  var slug = function () { var s = location.hash.replace(/^#/, ''); return by[s] ? s : HOME; };

  function nav(s) {
    var g = by[s][2];
    $('#groups').innerHTML = G.map(function (x) { return '<button type="button" data-g="' + x[0] + '" class="' + (x[0] === g ? 'on' : '') + '">' + x[1] + '</button>'; }).join('');
    $('#pages').innerHTML = P.filter(function (p) { return p[2] === g; }).map(function (p) { return '<a href="#' + p[0] + '" class="' + (p[0] === s ? 'on' : '') + '">' + p[1] + '</a>'; }).join('');
    var on = $('#pages a.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    D.title = by[s][1] + ' · 럭스';
    $('#f-orig').href = '../' + s + '.html'; $('#f-neon').href = '../neon/#' + s; $('#f-dash').href = '../dash/#' + s; $('#f-pulse').href = '../pulse/#' + s;
  }
  $('#groups').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var first = P.filter(function (p) { return p[2] === b.dataset.g; })[0]; if (first) location.hash = first[0];
  });

  function show(s) {
    if (s === cur) return; cur = s; nav(s);
    if (ro) { ro.disconnect(); ro = null; }
    var old = frame, f = D.createElement('iframe'); frame = f; f.title = by[s][1]; f.setAttribute('scrolling', 'no');
    f.src = '../' + s + '.html?' + Math.floor(Date.now() / 60000); f.style.height = '70vh';
    $('#load').hidden = false;
    f.addEventListener('load', function () {
      if (frame !== f) return; var d; try { d = f.contentDocument; } catch (e) { return; }
      cssP.then(function (css) {
        if (frame !== f || !d || !d.head) return;
        var st = d.createElement('style'); st.textContent = css; d.head.appendChild(st);
        d.addEventListener('click', function (e) {            // 본문 안에서 다른 화면으로 가는 링크는 이 화면 안에서 연다
          var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
          var m = /^([a-z0-9]+)\.html$/.exec(a.getAttribute('href') || ''); if (m && by[m[1]]) { e.preventDefault(); location.hash = m[1]; }
        });
        var sync = function () { var h = Math.max(d.documentElement.scrollHeight, d.body ? d.body.scrollHeight : 0); if (h) f.style.height = h + 'px'; };
        sync(); if (f.contentWindow.ResizeObserver) { ro = new f.contentWindow.ResizeObserver(sync); ro.observe(d.documentElement); if (d.body) ro.observe(d.body); }
        var n = 0, t = setInterval(function () { if (frame !== f || ++n > 20) return clearInterval(t); sync(); }, 500);
        f.classList.add('in'); $('#load').hidden = true; if (old) old.remove();
      });
    });
    $('#stage').appendChild(f); if (old) { old.style.display = 'none'; }
    W.scrollTo(0, 0);
  }
  W.addEventListener('hashchange', function () { show(slug()); });
  show(slug());

  /* 위쪽 지표: tq.json (원래 화면들이 쓰는 그 파일) */
  function quotes() {
    fetch('../tq.json?' + Math.floor(Date.now() / 300000)).then(function (r) { return r.json(); }).then(function (j) {
      var it = [], f2 = function (v) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
      var dir = function (v) { return v > 0 ? 'up' : v < 0 ? 'dn' : ''; }, sg = function (v) { return (v > 0 ? '+' : '') + Number(v).toFixed(2) + '%'; };
      if (j.spx) it.push(['S&P 500', f2(j.spx.idx), '200일선 ' + sg(j.spx.dist_ma), dir(j.spx.dist_ma)]);
      if (j.qqq) it.push(['QQQ', f2(j.qqq.idx), '200일선 ' + sg(j.qqq.dist_ma), dir(j.qqq.dist_ma)]);
      if (j.fg) it.push(['공포·탐욕', Math.round(j.fg.score), ({ 'extreme fear': '극단적 공포', fear: '공포', neutral: '중립', greed: '탐욕', 'extreme greed': '극단적 탐욕' })[j.fg.rating] || '', '']);
      Object.keys(j.extra || {}).forEach(function (k) { var x = j.extra[k]; it.push([k, f2(x.px), sg(x.chg), dir(x.chg)]); });
      $('#quotes').innerHTML = it.map(function (x) { return '<div class="q"><small>' + x[0] + '</small><b>' + x[1] + '</b><i class="' + x[3] + '">' + x[2] + '</i></div>'; }).join('');
      if (j.updated) { var m = Math.max(0, Math.round((Date.now() - new Date(j.updated)) / 60000)); $('#age').textContent = '자료 ' + (m < 60 ? m + '분' : Math.round(m / 60) + '시간') + ' 전 갱신 · 숫자와 계산은 원래 화면 그대로입니다'; }
    }).catch(function () {});
  }
  function clock() {
    var t = new Date().toLocaleString('ko-KR', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    $('#mk').textContent = 'NEW YORK ' + t.replace(/[()]/g, '');
  }
  quotes(); clock(); setInterval(quotes, 300000); setInterval(clock, 30000);
})();
