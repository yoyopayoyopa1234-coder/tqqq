"""VIX · VIX3M(3개월 변동성 지수) → vix_data.json  (vix.html 용)
- 일봉: 받을 수 있는 전 기간의 시가·고가·저가·종가 (VIX 1990년~, VIX3M 2006년~)
- 1시간봉: 최근 730일(Yahoo 한도). 페이지에서 4시간봉으로 묶어 VIX ÷ VIX3M 을 본다.
매 실행마다 새로 받는다(작은 파일)."""
import json, os, sys, time
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(__file__))
from yahoo_data import get

FN = "vix_data.json"
SYMS = {"vix": "%5EVIX", "v3m": "%5EVIX3M"}

def chart(sym, span, iv):
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?{span}&interval={iv}"))
    r = j["chart"]["result"][0]; q = r["indicators"]["quote"][0]
    rows = [[t, o, h, l, c] for t, o, h, l, c in zip(r["timestamp"], q["open"], q["high"], q["low"], q["close"]) if c is not None]
    return rows, r.get("meta") or {}

def main():
    now = int(time.time()); out = {"ts": now, "updated": datetime.now(timezone.utc).isoformat(timespec="minutes")}
    day = {}; hour = {}; live = {}
    for k, s in SYMS.items():
        rows, meta = chart(s, f"period1=0&period2={now}", "1d")
        off = meta.get("gmtoffset", -18000) or -18000
        day[k] = {datetime.fromtimestamp(t + off, timezone.utc).date().isoformat(): (o, h, l, c) for t, o, h, l, c in rows}
        live[k] = {"p": meta.get("regularMarketPrice"), "t": meta.get("regularMarketTime")}
        try:
            hr, _ = chart(s, "range=730d", "60m")
        except Exception as e:
            print(k, "1시간봉 실패", e); hr = []
        hour[k] = {t: (o, h, l, c) for t, o, h, l, c in hr}
        print(k, "일봉", len(day[k]), "1시간봉", len(hour[k]))
    r2 = lambda x: None if x is None else round(x, 2)
    ds = sorted(day["vix"])
    # 일봉: [날짜, VIX 시·고·저·종, VIX3M 시·고·저·종(없으면 null)]
    out["day"] = [[d, *map(r2, day["vix"][d]), *map(r2, day["v3m"].get(d, (None,) * 4))] for d in ds]
    # 1시간봉: 두 지수가 같은 시각에 다 있는 봉만 [유닉스초, VIX 고·종, VIX3M 고·종]
    ts = sorted(set(hour["vix"]) & set(hour["v3m"]))
    out["hour"] = [[t, r2(hour["vix"][t][1]), r2(hour["vix"][t][3]), r2(hour["v3m"][t][1]), r2(hour["v3m"][t][3])] for t in ts]
    out["live"] = live
    if len(out["day"]) < 5000: raise SystemExit("VIX 일봉이 너무 적음 — 저장하지 않음")
    json.dump(out, open(FN, "w"), separators=(",", ":"))

if __name__ == "__main__":
    main()
