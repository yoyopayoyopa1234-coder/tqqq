"""변동성형(vol.html) 2차 검증 → vol_check.json (15분마다)

규칙: S&P500 200일선 ±2.5% 밴드로 들어가고 나온다(S&P 반반형과 같음). 투자 중 QQQ 비중 = 20 ÷ 나스닥100 20일 변동성(연율 %), 최대 100%, 나머지 SGOV.
      비중은 들어가는 날과 매달 마지막 거래일 종가에만 다시 맞춘다.
vol.html 의 자바스크립트와 따로 계산해 두고, 페이지가 둘을 맞대 본다."""
import json, math, statistics, time
from datetime import date, datetime, timedelta, timezone

KST = timezone(timedelta(hours=9)); TARGET, NV, BAND = 20.0, 20, 0.025


def easter(y):
    a = y % 19; b, c = divmod(y, 100); d, e = divmod(b, 4); g = (8 * b + 13) // 25; h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4); l = (32 + 2 * e + 2 * i - h - k) % 7; m = (a + 11 * h + 22 * l) // 451; mo, da = divmod(h + l - 7 * m + 114, 31)
    return date(y, mo, da + 1)


def month_end(s):
    """s 가 그 달의 마지막 거래일인가 — 다음 거래일의 달이 다르면 참 (월말에 걸리는 휴장: 성금요일·메모리얼데이)"""
    d = date.fromisoformat(s); n = d + timedelta(days=1)
    while n.weekday() > 4 or n == easter(n.year) - timedelta(days=2) or (n.month == 5 and n.weekday() == 0 and n.day > 24): n += timedelta(days=1)
    return n.month != d.month


def main():
    J = json.load(open("tq40.json")); adj = json.load(open("bt_data.json"))["adj"]["QQQ"]
    qqq = {datetime.fromtimestamp(r[0], timezone.utc).date().isoformat(): r[1] for r in adj}
    d, sp, nd, dff = J["d"], J["spx"], J["ndx"], J["dff"]; n = len(d); real = d.index(J["start"])
    vol = lambda i: statistics.stdev(math.log(nd[k] / nd[k - 1]) for k in range(i - NV + 1, i + 1)) * math.sqrt(252) * 100
    on = False; w = 0.0; since = None; setday = None; q = 0.0; c = 1.0; top = 1.0; mdd = 0.0; a0 = next(i for i, x in enumerate(d) if x >= "1986-10-01")
    for i in range(199, n):
        if i > a0:
            a, b = d[i], d[i - 1]
            q *= qqq[a] / qqq[b] if i > real and a in qqq and b in qqq else nd[i] / nd[i - 1]
            c *= 1 + dff[i - 1] / 36000 * (date.fromisoformat(a) - date.fromisoformat(b)).days
            top = max(top, q + c); mdd = min(mdd, (q + c) / top - 1)
        ma = sum(sp[i - 199:i + 1]) / 200; was = on
        on = sp[i] > ma * (1 - BAND) if on and sp[i] != ma * (1 - BAND) else (on or sp[i] > ma * (1 + BAND))
        if on != was: since = d[i]
        last = d[i + 1][:7] != d[i][:7] if i < n - 1 else month_end(d[i])
        if on and (not was or last): w = min(1.0, TARGET / vol(i)); setday = d[i]; new = True
        else: new = False
        if i >= a0:
            v = q + c
            if not on: q, c = 0.0, v
            elif new or i == a0: q, c = v * w, v * (1 - w)
    yrs = (date.fromisoformat(d[-1]) - date.fromisoformat(d[a0])).days / 365.25; v = vol(n - 1)
    out = dict(ts=int(time.time()), at_kst=datetime.now(KST).strftime("%m-%d %H:%M"), bar_final=J.get("bar_final"), date=d[-1], state="IN" if on else "OUT", since=since,
               vol=round(v, 2), w=round(w * 100, 1) if on else None, set=setday if on else None, w_now=round(min(1, TARGET / v) * 100, 1),
               cagr=round(((q + c) ** (1 / yrs) - 1) * 100, 2), mdd=round(mdd * 100, 2))
    json.dump(out, open("vol_check.json", "w"), ensure_ascii=False, separators=(",", ":")); print("vol_check", out)


if __name__ == "__main__":
    main()
