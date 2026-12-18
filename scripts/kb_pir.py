"""KB부동산 데이터허브 'KB아파트담보대출PIR'(서울·경기·인천, 분기) → kb_pir.json  (realty.html 용)
페이지(https://data.kbland.kr/kbstats/pir)를 브라우저로 열어, 그 페이지가 받아 오는 JSON 응답을 그대로 받아 적는다.
분기 자료라 하루에 한 번만 새로 받는다."""
import json, os, sys, time
from datetime import datetime, timezone

FN = "kb_pir.json"
URL = "https://data.kbland.kr/kbstats/pir"

def main():
    try: old = json.load(open(FN))
    except Exception: old = {}
    if old.get("raw") and time.time() - old.get("ts", 0) < 20 * 3600 and "--force" not in sys.argv:
        print("kb_pir: 최근에 받음 — 건너뜀"); return
    from playwright.sync_api import sync_playwright
    got = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(locale="ko-KR", viewport={"width": 1280, "height": 900})
        def on_resp(r):
            try:
                if "kbland" not in r.url or r.request.resource_type not in ("xhr", "fetch"): return
                if "json" not in (r.headers.get("content-type") or ""): return
                body = r.text()
                if len(body) < 400000: got.append({"url": r.url, "method": r.request.method, "post": r.request.post_data, "body": json.loads(body)})
            except Exception as e:
                print("응답 읽기 실패", r.url[:120], e)
        pg.on("response", on_resp)
        pg.goto(URL, wait_until="domcontentloaded", timeout=60000)
        pg.wait_for_timeout(15000)
        b.close()
    for g in got: print(g["method"], g["url"][:200], len(json.dumps(g["body"])))
    if not got: raise SystemExit("kb_pir: 받은 응답이 없음 — 저장하지 않음")
    json.dump({"ts": int(time.time()), "updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "raw": got}, open(FN, "w"), ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main()
