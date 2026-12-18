"""KB부동산 데이터허브 'KB아파트담보대출PIR'(서울·경기·인천, 분기) → kb_pir.json  (realty.html 용)
원본 화면: https://data.kbland.kr/kbstats/pir  ·  그 화면이 쓰는 통계 API를 그대로 받아 적는다.
분기 자료지만 새 분기가 뜨면 바로 잡히도록 하루에 한 번 받는다. 받지 못하면 기존 파일을 그대로 둔다."""
import json, sys, time, urllib.request
from datetime import datetime, timezone

FN = "kb_pir.json"
API = "https://data-api.kbland.kr/bfmstat/weekMnthlyHuseTrnd/husScurlnPir"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      "Accept": "application/json, text/plain, */*", "Referer": "https://data.kbland.kr/", "Origin": "https://data.kbland.kr"}

def main():
    try: old = json.load(open(FN))
    except Exception: old = {}
    if old.get("raw") and time.time() - old.get("ts", 0) < 20 * 3600 and "--force" not in sys.argv:
        print("kb_pir: 최근에 받음 — 건너뜀"); return
    last = None
    for i in range(3):
        try:
            body = json.loads(urllib.request.urlopen(urllib.request.Request(API, headers=UA), timeout=30).read().decode("utf-8"))
            d = body["dataBody"]["data"]
            assert d["날짜리스트"] and d["데이터리스트"]
            print("kb_pir:", len(d["날짜리스트"]), "분기 ·", d["날짜리스트"][0], "~", d["날짜리스트"][-1])
            print(json.dumps(d, ensure_ascii=False)[:600])
            json.dump({"ts": int(time.time()), "updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "raw": d}, open(FN, "w"), ensure_ascii=False, separators=(",", ":"))
            return
        except Exception as e:
            last = e; print("kb_pir: 실패", i + 1, repr(e)[:200]); time.sleep(5)
    raise SystemExit(f"kb_pir: 받지 못함 — 기존 파일 유지 ({last!r})")

if __name__ == "__main__":
    main()
