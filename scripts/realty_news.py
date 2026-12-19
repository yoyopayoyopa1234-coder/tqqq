"""갭투자·규제지역(토지거래허가구역 등) 뉴스 → realty_news.json  (realty.html 용)
Google 뉴스 검색 RSS(한국어)에서 최근 2주 기사를 모아 제목에 관련 낱말이 있는 것만 최신순으로 남긴다. 받지 못하면 기존 파일 유지."""
import json, re, time, gzip, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote

FN = "realty_news.json"
QS = ["갭투자 규제지역", "토지거래허가구역", "갭투자 규제", "토허구역 지정", "규제지역 지정 아파트", "조정대상지역 투기과열지구"]
REL = re.compile(r"갭투자|토지거래허가|토허|규제지역|조정대상지역|투기과열|실거주 의무")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36", "Accept-Encoding": "gzip"}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
        b = r.read()
        return (gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b).decode("utf-8", "replace")

def main():
    items, ok = {}, 0
    for q in QS:
        try: root = ET.fromstring(get(f"https://news.google.com/rss/search?q={quote(q)}+when:14d&hl=ko&gl=KR&ceid=KR:ko"))
        except Exception as e: print("실패", q, repr(e)[:100]); continue
        ok += 1; n = 0
        for it in root.iter("item"):
            try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
            except Exception: continue
            s = it.find("source"); src = (s.text if s is not None else "") or ""
            title = (it.findtext("title") or "").strip()
            if src and title.endswith(" - " + src): title = title[:-len(src) - 3].strip()
            if not REL.search(title): continue
            key = re.sub(r"[^0-9A-Za-z가-힣]", "", title)[:28]
            if key not in items or ts < datetime.fromisoformat(items[key]["ts"]):
                items[key] = {"title": title, "src": src, "link": it.findtext("link") or "", "ts": ts.isoformat(timespec="minutes")}
            n += 1
        print(q, n); time.sleep(1)
    if not ok or not items: raise SystemExit("realty_news: 받지 못함 — 기존 파일 유지")
    out = sorted(items.values(), key=lambda x: x["ts"], reverse=True)[:60]
    json.dump({"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "news": out}, open(FN, "w"), ensure_ascii=False, separators=(",", ":"))
    print("realty_news:", len(out), "건 ·", out[0]["ts"], out[0]["title"][:50])

if __name__ == "__main__":
    main()
