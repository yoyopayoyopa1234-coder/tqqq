"""CoinMarketCap 가상자산 공포·탐욕 지수 일별 기록 → cfg_hist.json
키 없는 공개 API(pro-api.coinmarketcap.com/public-api)를 500개씩 넘겨 받아 기존 값에 덮어써 합침."""
import json, time, urllib.request, urllib.error
from datetime import datetime, timezone

FN = "cfg_hist.json"
BASE = "https://pro-api.coinmarketcap.com/public-api/v3/fear-and-greed/"
HDR = {"Accept": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126 Safari/537.36"}

def get(path):
    for wait in (0, 1, 2, 4, 8):          # 429면 1·2·4·8초 쉬고 다시
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + path, headers=HDR), timeout=20) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
    raise RuntimeError("429 계속됨")

def day(ts):
    s = str(ts)
    t = datetime.fromtimestamp(int(s), timezone.utc) if s.isdigit() else datetime.fromisoformat(s.replace("Z", "+00:00"))
    return t.date().isoformat()

def main():
    try:
        h = json.load(open(FN))
    except Exception:
        h = {"d": [], "v": []}
    data = dict(zip(h["d"], h["v"]))
    n0 = len(data)
    # 기록이 이미 있으면 최근 500일만, 처음이면 끝까지 넘겨 받음
    for page in range(1 if n0 > 400 else 12):
        rows = (get(f"historical?start={page * 500 + 1}&limit=500") or {}).get("data") or []
        for p in rows:
            try:
                data[day(p["timestamp"])] = int(round(float(p["value"])))
            except Exception:
                pass
        if len(rows) < 500: break
        time.sleep(1)
    now = h.get("now")
    try:
        d = (get("latest") or {}).get("data") or {}
        if d.get("value") is not None:
            now = {"v": int(round(float(d["value"]))), "t": str(d.get("update_time") or "")}
    except Exception as e:
        print("latest 실패:", e)
    if not data: raise SystemExit("받은 값 없음")
    ks = sorted(data)
    h.update({"src": "CoinMarketCap CMC Crypto Fear and Greed Index (public-api)", "d": ks, "v": [data[k] for k in ks], "now": now,
              "updated": datetime.now(timezone.utc).isoformat(timespec="minutes")})
    json.dump(h, open(FN, "w"), separators=(",", ":"), ensure_ascii=False)
    print("cfg_hist", n0, "→", len(ks), ks[0], "~", ks[-1], "now", now)

if __name__ == "__main__":
    main()
