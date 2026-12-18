"""VIX · VIX3M(3개월 변동성 지수) → vix_data.json  (vix.html 용)
- 일봉: 받을 수 있는 전 기간의 시가·고가·저가·종가 (VIX 1990년~, VIX3M 2006년~)
- 1시간봉: 최근 730일(Yahoo 한도) — VIX3M 은 1시간봉이 거의 안 와서 참고용
- 스냅샷: 실행할 때마다 두 지수 현재가를 쌓아 둔다(4시간봉 비율용)
매 실행마다 새로 받는다(작은 파일)."""
import json, os, sys, time
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(__file__))
from yahoo_data import get

FN = "vix_data.json"
MIN_FN = "vix_min.json"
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
    # 스냅샷: 실행할 때마다(약 15분) 두 지수의 현재가를 한 줄씩 쌓는다 → 페이지가 4시간봉으로 묶어 본다. 최근 120일만 보관
    try: snap = json.load(open(FN)).get("snap", [])
    except Exception: snap = []
    v, m = live["vix"], live["v3m"]
    if v["p"] and m["p"] and v["t"] and m["t"] and abs(v["t"] - m["t"]) <= 1800 and (not snap or snap[-1][0] != v["t"]):
        snap.append([v["t"], r2(v["p"]), r2(m["p"])])
    out["snap"] = [x for x in snap if x[0] >= now - 120 * 86400]
    if len(out["day"]) < 5000: raise SystemExit("VIX 일봉이 너무 적음 — 저장하지 않음")
    # 분봉: 5분봉(최근 60일)·1분봉(최근 7일)을 받아 두 지수가 같은 시각에 다 있는 봉만 vix_min.json 에 누적
    #   m5 = [유닉스초, VIX 고·저·종, VIX3M 고·저·종] (최근 400일 보관) · m1 = 같은 꼴(최근 10일 보관)
    probe = {}
    try: old = json.load(open(MIN_FN))
    except Exception: old = {}
    mn = {"ts": now}
    for key, iv, rng, keep in (("m5", "5m", "60d", 400), ("m1", "1m", "7d", 10)):
        got = {}
        for k, s in SYMS.items():
            try: rows, _ = chart(s, f"range={rng}", iv)
            except Exception as e: print(k, iv, "실패", e); rows = []
            got[k] = {t: (h, l, c) for t, o, h, l, c in rows if h is not None and l is not None}
            probe[f"{k}_{iv}"] = [len(got[k]), min(got[k]) if got[k] else None, max(got[k]) if got[k] else None]
        merged = {r[0]: r for r in old.get(key, [])}
        for t in set(got["vix"]) & set(got["v3m"]):
            merged[t] = [t, *map(r2, got["vix"][t]), *map(r2, got["v3m"][t])]
        mn[key] = [merged[t] for t in sorted(merged) if t >= now - keep * 86400]
        probe[key] = len(mn[key])
    for k in SYMS:
        probe[f"{k}_60m"] = len(hour[k])
    mn["probe"] = probe; print(probe)
    json.dump(mn, open(MIN_FN, "w"), separators=(",", ":"))
    json.dump(out, open(FN, "w"), separators=(",", ":"))

if __name__ == "__main__":
    main()
