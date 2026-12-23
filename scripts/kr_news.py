"""한국 경제 뉴스·유튜브 뉴스 순위 → kr_news.json  (fedwatch.html 용)
Google 뉴스 한국판의 '주요 뉴스'와 '비즈니스(경제)' RSS를 받아 최신순으로 남긴다. 받지 못한 쪽은 기존 값을 유지."""
import json, gzip, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

FN = "kr_news.json"
SRC = {"econ": "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=ko&gl=KR&ceid=KR:ko"}
# 10줄 요약(news_sum.py)용: 갈래별로 최근 하루 기사를 넓게 모은다. 갈래 이름은 news_sum.py 의 TH 와 같아야 한다.
POOL = {"증시": "코스피 마감", "금리·환율": "원달러 환율 OR 국고채 금리", "부동산": "아파트값 OR 전셋값", "반도체·AI": "삼성전자 SK하이닉스 반도체", "물가·소비": "소비자물가 OR 소비심리",
        "금융·보험": "은행 대출 금융위", "일자리": "고용 취업자 OR 임금", "정책·세금": "기재부 경제정책 OR 세제", "산업·기업": "수출 산업부 OR 현대차"}
# 유튜브 뉴스 순위: 아래 방송사 뉴스 채널의 공개 RSS(최근 영상 15개 + 조회수)를 모아, 최근 24시간에 올라온 영상을 조회수 순으로 줄 세운다.
YT = ["newskbs", "MBCNEWS11", "sbsnews8", "jtbc_news", "ytnnews24", "yonhapnewstv23", "channelA-news", "tvchosunnews", "mbn", "hkwowtv", "SBSBiz2021", "ohmynewsTV"]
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
            rows.sort(key=lambda x: x["ts"], reverse=True)
            out[k] = rows[:40]; got += 1; print(k, len(rows), rows[0]["title"][:50])
        except Exception as e:
            print("실패", k, repr(e)[:120]); out[k] = old.get(k, [])
    from urllib.parse import quote
    out["econ_pool"] = dict(old.get("econ_pool") or {})
    for k, qs in POOL.items():
        try:
            rows = []
            for it in ET.fromstring(get(f"https://news.google.com/rss/search?q={quote(qs + ' when:1d')}&hl=ko&gl=KR&ceid=KR:ko")).iter("item"):
                try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
                except Exception: continue
                s = it.find("source"); src = (s.text if s is not None else "") or ""; title = (it.findtext("title") or "").strip()
                if src and title.endswith(" - " + src): title = title[:-len(src) - 3].strip()
                if title: rows.append({"title": title, "src": src, "link": it.findtext("link") or "", "ts": ts.isoformat(timespec="minutes")})
            if rows: out["econ_pool"][k] = rows[:40]
            print("요약용", k, len(rows))
        except Exception as e: print("요약용 실패", k, repr(e)[:100])
    # ── 유튜브 뉴스 순위 ──
    import re, time
    ids = dict(old.get("yt_ids") or {}); NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "m": "http://search.yahoo.com/mrss/"}
    now = datetime.now(timezone.utc)
    # 피드가 자주 503을 내므로, 지난번에 받은 영상도 4일까지 들고 있다가 새로 받은 값으로 덮어쓴다
    vids = {v["link"][-11:]: v for v in (old.get("yt_pool") or []) if (now - datetime.fromisoformat(v["ts"])).total_seconds() <= 96 * 3600}
    for h in YT:
        try:
            if h not in ids:
                try: page = get("https://www.youtube.com/@" + h)
                except Exception as e: print("  채널 쪽 실패", h, repr(e)[:60]); continue
                m = re.search(r'"externalId":"(UC[\w-]{22})"|channel_id=(UC[\w-]{22})|/channel/(UC[\w-]{22})', page)
                if not m: print("유튜브 채널 못 찾음", h); continue
                ids[h] = next(g for g in m.groups() if g)
            root = None
            for u in ["channel_id=" + ids[h], "playlist_id=UU" + ids[h][2:]] * 4:
                try: root = ET.fromstring(get("https://www.youtube.com/feeds/videos.xml?" + u)); break
                except Exception as e: print("  피드 재시도", h, u[:12], repr(e)[:60]); time.sleep(2)
            if root is None: continue
            ch = root.findtext("a:title", "", NS); n = 0
            for e in root.findall("a:entry", NS):
                vid = e.findtext("yt:videoId", "", NS); st = e.find("m:group/m:community/m:statistics", NS)
                if not vid or st is None: continue
                ts = datetime.fromisoformat(e.findtext("a:published", "", NS)).astimezone(timezone.utc)
                vids[vid] = {"title": e.findtext("a:title", "", NS).strip(), "src": ch, "link": "https://www.youtube.com/watch?v=" + vid, "ts": ts.isoformat(timespec="minutes"), "views": int(st.get("views") or 0)}; n += 1
            print("유튜브", h, ids[h], ch, n)
        except Exception as e: print("유튜브 실패", h, repr(e)[:120])
        time.sleep(0.5)
    out["yt_ids"] = ids
    out["yt_pool"] = sorted(vids.values(), key=lambda x: x["ts"], reverse=True)[:400]
    for hrs in (24, 48, 96):
        rows = sorted((v for v in vids.values() if (now - datetime.fromisoformat(v["ts"])).total_seconds() <= hrs * 3600), key=lambda x: x["views"], reverse=True)
        if len(rows) >= 15: break
    if vids and rows: out["yt"] = rows[:30]; out["yt_hours"] = hrs; got += 1; print("유튜브 순위", len(rows), hrs, "시간 ·", rows[0]["views"], rows[0]["title"][:40])
    else: out["yt"] = old.get("yt", []); out["yt_hours"] = old.get("yt_hours", 24)
    # ── 블라인드 인기글 (토픽 베스트 → 조회수순). 막히면 Google 뉴스에서 '블라인드' 화제 기사로 대신 ──
    import html as _h
    from urllib.parse import quote as _q
    blind, bsrc = [], None
    try:
        page = get("https://www.teamblind.com/kr/topics/" + _q("토픽-베스트"))
        seen = {}
        for m in re.finditer(r'<a\b[^>]*href="(/kr/post/[^"#?]+)"[^>]*>(.*?)</a>', page, re.S):
            t = _h.unescape(re.sub(r"<[^>]+>", " ", m.group(2))); t = re.sub(r"\s+", " ", t).strip()
            if t: seen.setdefault(m.group(1), []).append(t)
        for slug, ts_ in seen.items():
            nums = [int(x.replace(",", "")) for t in ts_ for x in [re.sub(r"^(조회수|댓글)\s*", "", t)] if re.fullmatch(r"[\d,]+", x)]
            if not nums or len(ts_[0]) < 2: continue
            sn = ts_[1] if len(ts_) > 1 and " · " not in ts_[1] and not re.fullmatch(r"(조회수|댓글)?\s*[\d,]+", ts_[1]) else ""
            blind.append({"title": ts_[0], "snip": sn[:160], "link": "https://www.teamblind.com" + slug, "views": nums[0], "cmt": nums[1] if len(nums) > 1 else 0})
        blind.sort(key=lambda x: x["views"], reverse=True)
        if len(blind) >= 5: bsrc = "blind"
        print("블라인드", len(seen), "글 ·", len(blind), "건 파싱", blind[0] if blind else page[:200].replace("\n", " "))
    except Exception as e: print("블라인드 실패", repr(e)[:160])
    if not bsrc:
        try:
            blind = []
            for it in ET.fromstring(get("https://news.google.com/rss/search?q=" + _q("블라인드 직장인 글 화제") + "+when:3d&hl=ko&gl=KR&ceid=KR:ko")).iter("item"):
                s_ = it.find("source"); src = (s_.text if s_ is not None else "") or ""; title = (it.findtext("title") or "").strip()
                if src and title.endswith(" - " + src): title = title[:-len(src) - 3].strip()
                if "블라인드" not in title: continue
                try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc).isoformat(timespec="minutes")
                except Exception: continue
                blind.append({"title": title, "src": src, "link": it.findtext("link") or "", "ts": ts})
            blind.sort(key=lambda x: x["ts"], reverse=True)
            if blind: bsrc = "google"
            print("블라인드 대체(Google 뉴스)", len(blind))
        except Exception as e: print("블라인드 대체 실패", repr(e)[:160])
    if bsrc: out["blind"] = blind[:45]; out["blind_src"] = bsrc; got += 1
    else: out["blind"] = old.get("blind", []); out["blind_src"] = old.get("blind_src")
    if not got: raise SystemExit("kr_news: 받지 못함 — 기존 파일 유지")
    json.dump(out, open(FN, "w"), ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main()
