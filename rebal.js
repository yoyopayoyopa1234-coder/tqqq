/* 변동성형 월말 비중 조정 알림 — 모든 화면(../*.html)에 넣어 둔다. 자료: vol_check.json (15분마다)
   투자 중일 때만: 월말 3거래일 전부터 예고 → 당일 '오늘' → 지나고 3거래일까지 '했는지' 확인. [조정했어요]를 누르면 그달은 숨는다.
   변동성형 화면(#rebal 자리)에는 평소에도 다음 조정일을 적어 둔다. */
(function () {
  'use strict';
  var DAY = 864e5, iso = function (t) { return new Date(t).toISOString().slice(0, 10); }, ms = function (s) { return Date.parse(s + 'T00:00:00Z'); };
  function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), t = h + l - 7 * m + 114; return Date.UTC(y, Math.floor(t / 31) - 1, t % 31 + 1); }
  function open(t) { var x = new Date(t), w = x.getUTCDay(), m = x.getUTCMonth(), d = x.getUTCDate(), y = x.getUTCFullYear();      // 월말·월초에 걸리는 휴장만: 주말·설날·성금요일·메모리얼데이·독립기념일·노동절
    var ny = m === 0 && (d === 1 || (d === 2 && w === 1)), j4 = m === 6 && (d === 4 || (d === 5 && w === 1) || (d === 3 && w === 5));
    return !(w === 0 || w === 6 || ny || j4 || t === easter(y) - 2 * DAY || (m === 4 && w === 1 && d > 24) || (m === 8 && w === 1 && d < 8)); }
  function monthEnd(y, m) { var t = Date.UTC(y, m + 1, 0); while (!open(t)) t -= DAY; return t; }
  function gap(a, b) { var n = 0; for (var t = a + DAY; t <= b; t += DAY) if (open(t)) n++; return n; }     // a 다음날부터 b 까지 거래일 수
  function ny() { var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; }); return { t: ms(p.year + '-' + p.month + '-' + p.day), h: +p.hour }; }
  var ko = function (t) { var x = new Date(t); return (x.getUTCMonth() + 1) + '월 ' + x.getUTCDate() + '일'; };
  var closeKst = function (t) { var h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t + 17 * 36e5)); return ko(t + DAY) + ' 새벽 ' + (h === 13 ? 5 : 6) + '시'; };   // 뉴욕 오후 4시 = 한국 다음날 새벽 5시(여름)·6시(겨울)
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = function (k) { try { localStorage.setItem(k, '1'); } catch (e) {} };

  function plan(V) {
    var n = ny(), x = new Date(n.t), y = x.getUTCFullYear(), m = x.getUTCMonth(), cur = monthEnd(y, m), prev = monthEnd(y, m - 1);
    var done = n.t > cur || (n.t === cur && n.h >= 16), next = done ? monthEnd(y, m + 1) : cur, last = done ? cur : prev, since = gap(last, n.t);
    var mix = function (w) { return 'QQQ ' + Math.round(w) + '% · SGOV ' + (100 - Math.round(w)) + '%'; };
    var r = { next: next, IN: V.state === 'IN' };
    if (!r.IN) return r;
    if (since <= 3 && V.since < iso(last)) {                       // 지난 월말 조정을 했는지 (그날 들어갔으면 이미 맞춘 것)
      if (V.date < iso(last)) return Object.assign(r, { kind: 'wait', key: iso(last), title: '월말 비중 조정일이 지났습니다', text: '종가 기준 비중을 계산하는 중입니다. 잠시 뒤 다시 확인해 주세요.' });
      if (V.set === iso(last)) return Object.assign(r, { kind: 'late', key: iso(last), title: '월말 비중 조정, 하셨나요?', text: ko(last) + '(미국) 종가 기준 <b>' + mix(V.w) + '</b>입니다. 아직이면 다음 장에서 맞추세요.' });
    }
    var left = gap(n.t, next);
    if (left === 0) return Object.assign(r, { kind: 'today', key: iso(next), title: '오늘은 비중 조정하는 날입니다', text: '미국 장 마감(한국 ' + closeKst(next) + ') 직전에 <b>' + mix(V.date === iso(next) && V.w != null ? V.w : V.w_now) + '</b>로 맞추세요.<br>변동성 ' + V.vol.toFixed(1) + ' 기준이며 마감 전까지 조금 바뀔 수 있습니다.' });
    if (left <= 3) return Object.assign(r, { kind: 'soon', key: iso(next) + 's', title: '비중 조정까지 ' + left + '거래일', text: ko(next) + '(미국) 장 마감, 한국 시간 ' + closeKst(next) + '입니다. 지금 변동성이면 <b>' + mix(V.w_now) + '</b>.' });
    return r;
  }
  function draw(V) {
    var P = plan(V), slot = document.getElementById('rebal'), old = document.getElementById('rebal-box'); if (old) old.remove();
    if (slot) slot.innerHTML = '<b>다음 비중 조정일</b> ' + ko(P.next) + '(미국) · 한국 ' + closeKst(P.next) + (P.IN ? '' : '<br>지금은 SGOV 대기라 그때까지 안 들어가면 할 일이 없습니다.');
    if (!P.kind || get('rebal-' + P.key)) return;
    var hot = P.kind === 'today' || P.kind === 'late', c = hot ? '#ffb020' : '#5aa9ff', el = document.createElement('div'); el.id = 'rebal-box'; el.setAttribute('role', 'status');
    var S = function (e, o) { for (var k in o) e.style.setProperty(k, o[k], 'important'); return e; };
    S(el, { display: 'block', margin: '0 0 14px', padding: '14px 16px', 'border-radius': '14px', background: hot ? '#ffb020' : '#12324f', border: '1px solid ' + c, color: hot ? '#1a1304' : '#eaf4ff', 'font-size': '14px', 'line-height': '1.6', position: 'relative', 'z-index': '5' });
    var h = S(document.createElement('div'), { 'font-size': '17px', 'font-weight': '800', color: 'inherit' }); h.textContent = '변동성형 · ' + P.title;
    var p = S(document.createElement('div'), { color: 'inherit', 'margin-top': '4px', 'font-size': '14px' }); p.innerHTML = P.text; p.querySelectorAll('b').forEach(function (b) { S(b, { color: 'inherit', 'font-weight': '800' }); });
    el.appendChild(h); el.appendChild(p);
    if (P.kind !== 'wait') { var b = S(document.createElement('button'), { display: 'inline-block', 'margin-top': '10px', padding: '9px 16px', 'border-radius': '10px', border: '0', font: 'inherit', 'font-size': '14px', 'font-weight': '700', cursor: 'pointer', background: hot ? '#1a1304' : '#5aa9ff', color: hot ? '#ffd27a' : '#06182a' }); b.type = 'button'; b.textContent = P.kind === 'soon' ? '확인했어요' : '조정했어요'; b.onclick = function () { put('rebal-' + P.key); el.remove(); }; el.appendChild(b); }
    var w = document.querySelector('.wrap') || document.body, hd = w.querySelector(':scope > header'); if (hd) hd.after(el); else w.prepend(el);
  }
  function load() { fetch('vol_check.json?' + Math.floor(Date.now() / 3e5)).then(function (r) { return r.ok ? r.json() : null; }).then(function (V) { if (V) draw(V); }).catch(function () {}); }
  load(); setInterval(load, 10 * 60 * 1000);
})();
