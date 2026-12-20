"""한국 주요 뉴스·경제 뉴스 → kr_news.json  (fedwatch.html 용)
Google 뉴스 한국판의 '주요 뉴스'와 '비즈니스(경제)' RSS를 받아 최신순으로 남긴다. 받지 못한 쪽은 기존 값을 유지."""
import json, gzip, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

FN = "kr_news.json"
SRC = {"econ": "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=ko&gl=KR&ceid=KR:ko",
       "top": "https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko"}
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36", "Accept-Encoding": "gzip"}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
        b = r.read()
        return (gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b).decode("utf-8", "replace")

def main():
    try: old = json.load(open(FN))
    except Exception: old = {}
    out = {"updated": datetime.now(timezone.utc).isoformat(timespec="minutes")}
    got = 0
    for k, url in SRC.items():
        try:
            rows = []
            for it in ET.fromstring(get(url)).iter("item"):
                try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
                except Exception: continue
                s = it.find("source"); src = (s.text if s is not None else "") or ""
                title = (it.findtext("title") or "").strip()
                if src and title.endswith(" - " + src): title = title[:-len(src) - 3].strip()
                if title: rows.append({"title": title, "src": src, "link": it.findtext("link") or "", "ts": ts.isoformat(timespec="minutes")})
            assert rows
            if k != "top": rows.sort(key=lambda x: x["ts"], reverse=True)   # 주요 뉴스는 Google이 매긴 중요도 순서 그대로
            out[k] = rows[:40]; got += 1; print(k, len(rows), rows[0]["title"][:50])
        except Exception as e:
            print("실패", k, repr(e)[:120]); out[k] = old.get(k, [])
    if not got: raise SystemExit("kr_news: 받지 못함 — 기존 파일 유지")
    json.dump(out, open(FN, "w"), ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main()
