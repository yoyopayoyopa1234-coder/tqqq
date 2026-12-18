"""FedWatch 페이지 자료 → fedwatch.json (매 실행 · 15분마다).

CME FedWatch 사이트(확률 화면)는 막혀 있어서, 그 숫자를 인용한 글을 여기저기서 긁어 모은다.
  · 뉴스: Google 뉴스 RSS(제목) · Bing 뉴스 RSS(제목+요약) · 네이버/다음 뉴스 검색(미리보기 문장)
  · 검색: DuckDuckGo(최근 1일) · Google 검색(되면)
  · 커뮤니티: 디시인사이드 통합검색(제목+본문 미리보기) · 에펨코리아(직접 수집은 막혀 있어 검색엔진이 색인한 제목·요약만)
각 글에서 'FedWatch·페드워치·확률·odds' 근처의 퍼센트를 인상/동결/인하로 나누고, 어느 회의(달) 얘기인지 붙인다.
회의마다 최근 인용 숫자의 가운데값 = 'FedWatch 기준 인상 확률(인용값)'.
그 밖에 언급 수(검색어별 24시간/7일), 반응 뉴스, 커뮤니티 글도 저장. 기록은 30일 쌓아 추이를 그린다.
화면에 내보내는 글 가운데 한글이 아닌 제목·요약은 한국어로 자동 번역해 title_ko·text_ko 로 덧붙인다(원문은 그대로 둠 · 숫자 뽑기와 집계는 원문으로만).
"""
import json, os, re, sys, gzip, time
import html as H
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from urllib.parse import quote
sys.path.insert(0, os.path.dirname(__file__))
from yahoo_data import get

ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "fedwatch.json")
KST = timezone(timedelta(hours=9))
# FOMC 결정일(미국 날짜, 발표 = 한국 다음 날 새벽 3~4시). 2027년은 연준 일정 기준 — 바뀌면 여기만 고치면 됨
FOMC = ["2026-10-28", "2026-12-09", "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-10-27", "2027-12-08"]  # CME FedWatch 표와 같은 날짜
DIAG = []


def note(*a):
    m = " ".join(str(x) for x in a); print(m); DIAG.append(m[:400])


# ── 숫자 뽑기 ──
MON = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12}
MRE = re.compile(r"\b(january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\b|(\d{1,2})월")
REL_THIS = re.compile(r"이달|이번 ?달|this month|이번 ?(회의|fomc)|this week|이번 ?주|next week|다음 ?주|tomorrow|내일|오늘|today|wednesday|수요일|this meeting|upcoming meeting|next meeting|다음 ?회의|이번 ?금리 ?결정")
REL_NEXT = re.compile(r"다음 ?달|next month")
PCT = re.compile(r"(\d{1,3}(?:\.\d+)?)\s?%")
KW = {"cut": ["cut", "cuts", "easing", "lower rates", "reduction", "인하"], "hold": ["hold", "pause", "unchanged", "steady", "동결", "유지"], "hike": ["hike", "raise", "increase", "tighten", "인상"]}
EXW = ["cpi", "pce", "gdp", "물가", "실업", "yield", "수익률", "inflation", "인플레", "성장률", "지지율", "상승률", "하락률", "점유율", "증가율", "주가", "올랐", "내렸", "상승", "하락"]
CUE = ("fedwatch", "fed watch", "페드워치", "페드와치", "odds", "probability", "chance", "확률", "가능성", "price in", "priced", "bets", "futures", "traders", "선물", "kalshi", "polymarket")


def next_fomc(d):
    """그 날짜(미국) 기준 아직 결정 전인 첫 FOMC"""
    return next((x for x in FOMC if x >= d.isoformat()), None)


def kind_after(t, pos):
    best = None
    for k, ws in KW.items():
        for w in ws:
            j = t.find(w, pos)
            if 0 <= j - pos <= 20 and (best is None or j < best[0]): best = (j, k)
    return best[1] if best else None


def month_of(t, pos, ts, kind=None, end=None):
    """숫자 앞 40자 안의 가장 가까운 달 이름 → (달, 확실?). 없으면 '이달·다음 주·내일' 같은 말 → 그때의 다음 회의. 그것도 없으면 None"""
    best = None
    for m in MRE.finditer(t):
        if m.start() >= pos: break
        mo = MON[m.group(1)[:3]] if m.group(1) else int(m.group(2))
        if 1 <= mo <= 12 and pos - m.start() <= 40: best = mo
    if best: return best, True
    # 숫자 뒤 'chance of a December hike' — 그 달 바로 뒤 말이 숫자의 종류와 같을 때만
    if end is not None:
        stop = end + 35
        for ch in ".,/;·|\n(":
            j = t.find(ch, end)
            if 0 <= j < stop: stop = j
        for m in MRE.finditer(t, end, min(len(t), stop)):
            mo = MON[m.group(1)[:3]] if m.group(1) else int(m.group(2))
            if 1 <= mo <= 12 and kind_after(t, m.end()) == kind: return mo, True
    win = t[max(0, pos - 60): pos + 40]
    us = (ts - timedelta(hours=5)).date()
    if REL_NEXT.search(win):
        return (us.month % 12) + 1, True
    if REL_THIS.search(win):
        nf = next_fomc(us); return (int(nf[5:7]) if nf else None), True
    return None, False


def classify(raw, ts):
    """'동결 약 86% / 25bp 인상 약 14%' · 'Price 90% Odds of a Hold' → [[종류, 값, 달, 달 확실?]]. %p(포인트)·CPI 같은 숫자는 뺌"""
    t = raw.lower(); out = []
    if not any(c in t for c in CUE): return out
    for m in PCT.finditer(raw):
        if raw[m.end():m.end() + 1] in ("p", "P", "대"): continue
        # 금리 수준(3.75~4.00%, 4.00%)은 확률이 아님
        if re.search(r"[~\-–]\s*$", raw[max(0, m.start() - 2):m.start()]) or re.match(r"\s*[~\-–]\s*\d", raw[m.end():m.end() + 4]): continue
        if re.fullmatch(r"\d\.\d\d", m.group(1)) and float(m.group(1)) < 10: continue
        # 오래된 날짜를 인용한 숫자(‘9월 24일 기준’)는 뺌: 숫자 앞 60자 안의 날짜가 글 시각보다 5일 넘게 이르면
        old = False
        for dm in re.finditer(r"(\d{1,2})월\s?(\d{1,2})일", raw[max(0, m.start() - 60):m.start()]):
            try:
                dd = datetime(ts.year, int(dm.group(1)), int(dm.group(2)), tzinfo=timezone.utc)
                if dd > ts + timedelta(days=60): dd = dd.replace(year=ts.year - 1)
                if ts - dd > timedelta(days=5): old = True
            except ValueError: pass
        if old: continue
        val = float(m.group(1))
        if val > 100: continue
        cands = []
        for k, ws in list(KW.items()) + [("ex", EXW)]:
            for w in ws:
                for mm in re.finditer(re.escape(w), t):
                    if mm.end() <= m.start(): dist = m.start() - mm.end(); side = "b"
                    elif mm.start() >= m.end(): dist = mm.start() - m.end(); side = "a"
                    else: continue
                    if dist <= 25: cands.append((dist, side, k))
        if not cands: continue
        before = sorted(c for c in cands if c[1] == "b")
        pick = before[0] if before and before[0][0] <= 12 else min(cands)
        if pick[2] == "ex": continue
        # 숫자 주변 80자 안에 확률 쪽 말이 있어야 (기사 속 다른 퍼센트 배제)
        if not any(c in t[max(0, m.start() - 80): m.end() + 80] for c in CUE): continue
        mo, sure = month_of(t, m.start(), ts, pick[2], m.end())
        out.append([pick[2], val, mo, sure])
    return out


# ── 가져오기 ──
BH = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8"}


def fetch(url, ref=None):
    h = dict(BH)
    if ref: h["Referer"] = ref
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=20) as r:
        b = r.read()
        if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
        return b.decode("utf-8", "replace")


def strip(x):
    x = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", x, flags=re.S | re.I)
    x = re.sub(r"<(br|/p|/li|/div|/h\d|/tr)[^>]*>", "\n", x, flags=re.I)
    return re.sub(r"[ \t\r\f\v]+", " ", H.unescape(re.sub(r"<[^>]+>", " ", x))).strip()


ITEMS = []   # 모든 출처의 글: dict(src, kind(news/search/comm), title, text, link, ts, probs, q)


def add(src, kind, title, text, link, ts, q=None):
    ITEMS.append(dict(src=src, kind=kind, title=title.strip(), text=(text or "").strip()[:400], link=link, ts=ts, q=q,
                      probs=classify(title + " \n " + (text or ""), ts)))


GN = [("en", "FedWatch"), ("en", "FedWatch rate hike probability"), ("en", "\"rate cut\" odds Fed"), ("en", "fed funds futures"),
      ("ko", "페드워치"), ("ko", "금리 인상 확률 연준"), ("ko", "금리 인하 확률 연준")]


def google_news():
    for lang, q in GN:
        url = (f"https://news.google.com/rss/search?q={quote(q)}+when:7d&hl=en-US&gl=US&ceid=US:en" if lang == "en"
               else f"https://news.google.com/rss/search?q={quote(q)}+when:7d&hl=ko&gl=KR&ceid=KR:ko")
        try: root = ET.fromstring(get(url))
        except Exception as e: note("구글뉴스 실패", q, type(e).__name__, str(e)[:80]); continue
        n = 0
        for it in root.iter("item"):
            try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
            except Exception: continue
            s = it.find("source")
            add((s.text if s is not None else "") or "Google 뉴스", "news", it.findtext("title") or "", "", it.findtext("link") or "", ts, q); n += 1
        note("구글뉴스", q, n)


def bing_news():
    for q in ("FedWatch", "CME FedWatch probability", "Fed rate hike odds", "페드워치"):
        url = f"https://www.bing.com/news/search?q={quote(q)}&format=rss&qft=sortbydate%3d%221%22"
        try: root = ET.fromstring(fetch(url))
        except Exception as e: note("빙뉴스 실패", q, type(e).__name__, str(e)[:80]); continue
        n = 0
        for it in root.iter("item"):
            try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
            except Exception: ts = datetime.now(timezone.utc)
            src = ""
            for ch in it:
                if ch.tag.endswith("Source"): src = ch.text or ""
            add(src or "Bing 뉴스", "news", strip(it.findtext("title") or ""), strip(it.findtext("description") or ""), it.findtext("link") or "", ts, q); n += 1
        note("빙뉴스", q, n)


RELT = re.compile(r"(\d+)\s?(분|시간|일)\s?전|(\d+)\s?(minutes?|mins?|hours?|days?)\s?ago")


def rel_ts(s, now):
    m = RELT.search(s)
    if not m: return None
    n = int(m.group(1) or m.group(3)); u = m.group(2) or m.group(4)
    return now - (timedelta(minutes=n) if u.startswith(("분", "min")) else timedelta(hours=n) if u.startswith(("시간", "hour")) else timedelta(days=n))


def windows(src, kind, page, url, now, cue, default_age):
    """검색 결과 페이지에서 단서 단어 둘레 문장을 잘라 숫자 뽑기 (구조가 자주 바뀌는 사이트용)"""
    text = strip(page); n = 0; seen = set()
    # 네이버·다음 화면 문구 정리
    text = re.sub(r"새 창 열림|Keep에 (저장|바로가기)|언론사 선정|언론사가 선정한 주요기사 혹은 심층기획 기사입니다\.?|네이버 메인에서 보고 싶은 언론사 를 구독하세요\.?|구독하세요|관련뉴스 \d+건 전체보기|Naver|네이버뉴스", " ", text)
    text = re.sub(r"[ \t]{2,}", " ", text)
    for m in re.finditer(cue, text, re.I):
        w = text[max(0, m.start() - 220): m.end() + 260].replace("\n", " ")
        key = re.sub(r"\W", "", w[150:330])
        if key in seen: continue
        seen.add(key)
        ts = rel_ts(text[max(0, m.start() - 400): m.end() + 400], now) or (now - default_age)
        add(src, kind, "", w, url, ts); n += 1
    return n


def kr_search(now):
    for nm, url in (("네이버 뉴스", "https://search.naver.com/search.naver?where=news&query={q}&sort=1&pd=4"),
                    ("다음 뉴스", "https://search.daum.net/search?w=news&q={q}&sort=recency&period=d")):
        for q in ("페드워치", "페드워치 인상 확률"):
            u = url.format(q=quote(q))
            try: page = fetch(u)
            except Exception as e: note(nm, "실패", q, type(e).__name__, str(e)[:80]); continue
            n = windows(nm, "search", page, u, now, r"페드워치|fedwatch", timedelta(hours=12))
            note(nm, q, "길이", len(page), "문장", n)


def web_search(now):
    for nm, url in (("DuckDuckGo", "https://html.duckduckgo.com/html/?q={q}&df=d"),
                    ("Google 검색", "https://www.google.com/search?q={q}&tbs=qdr:d&hl=ko&num=20")):
        for q in ("CME FedWatch rate hike probability", "페드워치 금리 인상 확률"):
            u = url.format(q=quote(q))
            try: page = fetch(u, "https://duckduckgo.com/" if "duck" in u else "https://www.google.com/")
            except Exception as e: note(nm, "실패", q, type(e).__name__, str(e)[:80]); continue
            n = windows(nm, "search", page, u, now, r"fedwatch|fed watch|페드워치", timedelta(hours=12))
            note(nm, q, "길이", len(page), "문장", n, "| 앞:", re.sub(r"\s+", " ", strip(page)[:120]))


def fmk_via_search(now):
    """에펨코리아는 직접 수집을 막아서(430), 검색엔진이 색인한 에펨 글(제목·요약)만 가져옴 — Bing 웹검색 RSS · DuckDuckGo"""
    n = 0
    for q in ("site:fmkorea.com 페드워치", "site:fmkorea.com fedwatch", "site:fmkorea.com 금리 인상 확률"):
        url = f"https://www.bing.com/search?q={quote(q)}&format=rss&setlang=ko&filters=ex1%3a%22ez1%22"
        try:
            root = ET.fromstring(fetch(url)); k = 0
            for it in root.iter("item"):
                link = it.findtext("link") or ""
                if "fmkorea" not in link: continue
                try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
                except Exception: ts = now - timedelta(hours=12)
                add("에펨 (Bing 경유)", "comm", strip(it.findtext("title") or ""), strip(it.findtext("description") or ""), link, ts, q); k += 1
            note("에펨-빙", q, k); n += k
        except Exception as e:
            note("에펨-빙 실패", q, type(e).__name__, str(e)[:80])
        url = f"https://html.duckduckgo.com/html/?q={quote(q)}&df=w"
        try:
            t = fetch(url, "https://duckduckgo.com/"); k = 0
            for m in re.finditer(r'<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>.*?<a[^>]*class="result__snippet"[^>]*>(.*?)</a>', t, re.S):
                link = H.unescape(m.group(1))
                if "fmkorea" not in link: continue
                add("에펨 (DuckDuckGo 경유)", "comm", strip(m.group(2)), strip(m.group(3)), link, rel_ts(strip(m.group(3)), now) or (now - timedelta(days=2)), q); k += 1
            note("에펨-덕덕고", q, k, "길이", len(t)); n += k
        except Exception as e:
            note("에펨-덕덕고 실패", q, type(e).__name__, str(e)[:80])
    return n


def dcinside(now):
    for kw in ("fedwatch", "페드워치", "페드와치"):
        enc = quote(kw).replace("%", ".")
        url = f"https://search.dcinside.com/post/p/1/sort/latest/q/{enc}"
        try: t = fetch(url, "https://search.dcinside.com/")
        except Exception as e: note("디시 실패", kw, type(e).__name__, str(e)[:80]); continue
        n = 0
        for it in re.findall(r"<li>(.*?)</li>", t, re.S):
            a = re.search(r'<a href="([^"]+)"[^>]*class="tit_txt"[^>]*>(.*?)</a>', it, re.S)
            d = re.search(r'<span class="date_time">\s*([0-9.: ]+)</span>', it)
            g = re.search(r'<a [^>]*class="sub_txt"[^>]*>(.*?)</a>', it, re.S)
            sn = re.search(r'<p class="link_dsc_txt[^"]*"[^>]*>(.*?)</p>', it, re.S)
            if not a or not d: continue
            try: ts = datetime.strptime(d.group(1).strip()[:16], "%Y.%m.%d %H:%M").replace(tzinfo=KST).astimezone(timezone.utc)
            except Exception: continue
            add("디시 " + (strip(g.group(1)) if g else ""), "comm", strip(a.group(2)), strip(sn.group(1)) if sn else "", a.group(1).replace("&amp;", "&"), ts, kw); n += 1
        note("디시", kw, n)


# ── 회의별 인상 확률(인용값) ──
def estimate(items, now):
    us_today = (now - timedelta(hours=5)).date()
    meets = [x for x in FOMC if x >= us_today.isoformat()][:3]
    figs = []; dup = set()
    for it in items:
        for k, v, mo, sure in it["probs"]:
            usd = (it["ts"] - timedelta(hours=5)).date()
            if mo is None:   # 달이 안 적힌 숫자는 그때의 다음 회의 얘기로 봄(대부분의 헤드라인)
                nf = next_fomc(usd); mo = int(nf[5:7]) if nf else None
            mt = next((x for x in FOMC if int(x[5:7]) == mo and x >= usd.isoformat()), None)
            if mt is None or mt not in meets: continue
            key = (mt, k, v, it["src"], it["ts"].strftime("%m%d%H"))
            if key in dup: continue   # 같은 문장이 겹쳐 잘린 중복
            dup.add(key)
            figs.append(dict(meet=mt, kind=k, v=v, sure=sure, ts=it["ts"], src=it["src"], title=it["title"] or it["text"][:120],
                             text=it["text"], link=it["link"], skind=it["kind"]))
    res = []
    for mt in meets:
        F = [f for f in figs if f["meet"] == mt]
        row = dict(date=mt, n=len(F), window=None)
        G = []
        for win in (24, 72, 24 * 7):
            G = [f for f in F if now - f["ts"] <= timedelta(hours=win)]
            if G: row["window"] = win; break
        for k in ("hike", "hold", "cut"):
            v = sorted(f["v"] for f in G if f["kind"] == k)
            row[k] = (v[len(v) // 2] if len(v) % 2 else round((v[len(v) // 2 - 1] + v[len(v) // 2]) / 2, 1)) if v else None; row[k + "_n"] = len(v)
        # 인상 숫자가 없으면 '100 − 동결 − 인하'로 (인하 숫자가 없으면 0으로 봄) — 표시할 때 ≈ 표시
        row["hike_est"] = row["hike"]; row["derived"] = False
        if row["hike"] is None and row["hold"] is not None:
            row["hike_est"] = round(max(0.0, 100 - row["hold"] - (row["cut"] or 0)), 1); row["derived"] = True
        row["latest"] = max((f["ts"] for f in G), default=None)
        res.append(row)
    return res, figs


# ── FedWatch 재현: 연방기금 선물 가격 → 회의별 금리 구간 확률 (CME 계산법) ──
MC = "FGHJKMNQUVXZ"


def yahoo_price(sym):
    try:
        j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(sym)}?range=5d&interval=1d"))
        m = j["chart"]["result"][0]["meta"]; p = m.get("regularMarketPrice")
        return (float(p), m.get("regularMarketTime")) if p else (None, None)
    except Exception as e:
        note("선물 실패", sym, type(e).__name__, str(e)[:60]); return None, None


def effr_now():
    """실효 연방기금금리(EFFR)와 목표 구간 — 뉴욕 연은 API, 안 되면 FRED"""
    try:
        j = json.loads(get("https://markets.newyorkfed.org/api/rates/unsecured/effr/last/1.json"))
        r = j["refRates"][0]
        return float(r["percentRate"]), float(r.get("targetRateFrom") or 0), float(r.get("targetRateTo") or 0), r["effectiveDate"]
    except Exception as e:
        note("뉴욕연은 EFFR 실패", type(e).__name__, str(e)[:60])
    try:
        rows = [l.split(",") for l in get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFF").strip().splitlines()[1:]]
        rows = [r for r in rows if r[1] not in (".", "")]
        v = float(rows[-1][1]); lo = int(v / 0.25) * 0.25
        return v, lo, lo + 0.25, rows[-1][0]
    except Exception as e:
        note("FRED EFFR 실패", type(e).__name__, str(e)[:60]); return None, None, None, None


# ── CME FedWatch 계산 방식 (회의 없는 달 선물로 구간 금리를 잡고, 회의 달 선물로 역산) ──
import calendar
from datetime import date
def cme_levels(R, meets, effr, today, allm=None):
    """CME 방식: 회의 사이 구간마다 금리 수준 L[k] (L[0]=첫 회의 전, L[k]=k번째 회의 뒤).
    ① 구간 안에 회의 없는 온전한 달 선물이 있으면 그 달 금리 ② 없으면 뒤 회의 달 선물에서 역산(뒤 구간 금리 알 때) ③ 앞 회의 달에서 순산"""
    ds = [date.fromisoformat(x) for x in meets]; mm = {x[:7] for x in (allm or meets)}; n = len(ds)
    def mk(y, m): return f"{y}-{m:02d}"
    def nxt(y, m): return (y + (m == 12), m % 12 + 1)
    L = [None] * (n + 1)
    for k in range(n + 1):
        a = (today.year, today.month) if k == 0 else nxt(ds[k-1].year, ds[k-1].month)
        if k == 0 and mk(*a) in mm: a = nxt(*a)
        b = (ds[k].year, ds[k].month) if k < n else nxt(*nxt(ds[-1].year, ds[-1].month))
        y, m = a
        while (y, m) < b:
            if mk(y, m) not in mm and mk(y, m) in R: L[k] = R[mk(y, m)]; break
            y, m = nxt(y, m)
    def split(i):  # i번째 회의 달: 평균*N = 앞*d + 뒤*(N-d)
        d = ds[i]; N = calendar.monthrange(d.year, d.month)[1]; return R.get(mk(d.year, d.month)), N, d.day
    for _ in range(3 * n + 3):
        ch = False
        for k in range(n + 1):
            if L[k] is not None: continue
            if k < n and L[k+1] is not None:
                r, N, dd = split(k)
                if r is not None and dd > 0: L[k] = (r * N - L[k+1] * (N - dd)) / dd; ch = True; continue
            if k > 0 and L[k-1] is not None:
                r, N, dd = split(k-1)
                if r is not None and N - dd > 0: L[k] = (r * N - L[k-1] * dd) / (N - dd); ch = True
        if not ch: break
    if L[0] is None: L[0] = effr
    return L
def cme_probs(L, lo):
    out = []; dist = {0: 1.0}
    for k in range(1, len(L)):
        if L[k] is None: break
        steps = (L[k] - L[k-1]) / 0.25; i = int(steps // 1); f = steps - i; nd = {}
        for lv, pr in dist.items():
            nd[lv+i] = nd.get(lv+i, 0) + pr*(1-f); nd[lv+i+1] = nd.get(lv+i+1, 0) + pr*f
        dist = {a: b for a, b in nd.items() if b > 1e-6}; t = sum(dist.values()); dist = {a: b/t for a, b in dist.items()}
        out.append((L[k-1], L[k], dict(dist)))
    return out

def fedwatch_calc(now, old):
    from datetime import date
    us = (now - timedelta(hours=5)).date()
    # 결정 발표(미국 오후 2시 = UTC 18~19시)가 지난 회의는 빼기 — CME 표와 같게
    meets = [x for x in FOMC if now.astimezone(timezone.utc) < datetime.fromisoformat(x + "T19:00:00+00:00")]
    if not meets: return None
    last = date.fromisoformat(meets[-1]); months = []
    y, m = us.year, us.month
    while (y, m) <= (last.year, last.month + 1 if last.month < 12 else last.month):
        months.append((y, m)); y, m = (y + (m == 12), m % 12 + 1)
    fut = []
    for (y, m) in months:
        sym = f"ZQ{MC[m - 1]}{y % 100:02d}.CBT"
        p, t = yahoo_price(sym)
        fut.append(dict(code=f"ZQ{MC[m - 1]}{y % 10}", month=f"{y}-{m:02d}", price=p, rate=None if p is None else round(100 - p, 4), t=t))
    got = sum(1 for f in fut if f["price"] is not None)
    if got < 2:
        note("선물 가격 부족", got); return old.get("fw")
    effr, lo, hi, edate = effr_now()
    if effr is None: return old.get("fw")
    R = {f["month"]: f["rate"] for f in fut if f["rate"] is not None}
    L = cme_levels(R, meets, effr, us, FOMC)
    res = []
    for ds, (start, end, dist) in zip(meets, cme_probs(L, lo)):
        probs = {f"{round((lo + 0.25 * a) * 100)}": round(b * 100, 2) for a, b in sorted(dist.items())}
        res.append(dict(date=ds, start=round(start, 4), end=round(end, 4), probs=probs,
                        hike=round(sum(b for a, b in dist.items() if a > 0) * 100, 2), hold=round(dist.get(0, 0) * 100, 2),
                        cut=round(sum(b for a, b in dist.items() if a < 0) * 100, 2),
                        exp=round(lo + 0.125 + 0.25 * sum(a * b for a, b in dist.items()), 4)))
    note("FedWatch 재현", effr, lo, hi, [(r["date"], r["hike"], r["hold"]) for r in res[:3]], "선물", got, "/", len(fut))
    return dict(asof=now.isoformat(timespec="minutes"), effr=effr, effr_date=edate, lo=lo, hi=hi, futures=fut, meets=res)


def why_calc(fw, old, news, now, hist):
    """인상 확률이 0.5%p 이상 바뀔 때마다 이유 3줄(선물 변화 1줄 + 최신 관련 뉴스 제목 2줄)을 남긴다."""
    prev = old.get("why")
    try:
        m = fw["meets"][0]; cur = m["hike"]; fut = {f["code"]: [f["month"], f["rate"]] for f in fw["futures"][:3]}
    except Exception: return prev
    if prev and prev.get("meet") == m["date"]:
        if abs(cur - prev["to"]) < 0.5: return prev
        frm, pfut, since = prev["to"], prev.get("fut") or {}, prev["t"]
    else:                                   # 처음이거나 회의가 바뀜 → 약 하루 전 기록과 비교
        frm, pfut, since = None, {}, None
        for h in hist:
            if now - datetime.fromisoformat(h["t"]) <= timedelta(hours=24):
                f0 = next((x for x in h.get("f", []) if x[0] == m["date"]), None)
                if f0: frm, since = f0[1], h["t"]
                break
        if frm is None: frm = cur
    d = round(cur - frm, 1); up = d > 0
    mv = [f"{int(mo[5:])}월물 {pfut[c][1]:.3f}→{r:.3f}%" for c, (mo, r) in fut.items() if c in pfut and abs(r - pfut[c][1]) >= 0.0025]
    if mv: l1 = "연방기금 선물 내재금리 " + " · ".join(mv[:2]) + (" — 선물 시장이 인상 쪽으로 더 기울었음" if up else " — 선물 시장의 인상 베팅이 줄었음")
    else: l1 = f"연방기금 선물 가격이 {'인상' if up else '동결'} 쪽으로 소폭 움직임 (회의 뒤 예상 금리 {m['exp']:.2f}%)" if d else f"회의 뒤 예상 금리 {m['exp']:.2f}% (지금 실효금리 {fw['effr']}%)"
    rel = re.compile(r"fed|fomc|rate hike|rate cut|inflation|cpi|pce|payroll|jobs|powell|treasury|yield|연준|금리|인상|인하|물가|고용|파월|국채", re.I)
    cand = [x for x in news if now - x["ts"] <= timedelta(hours=36) and rel.search(x["title"])]
    cand.sort(key=lambda x: (0 if re.search(r"[가-힣]", x["title"]) else 1, -x["ts"].timestamp()))
    heads, seen = [], set()
    for x in cand:
        t = re.sub(r"\s[-|–]\s[^-|–]{2,40}$", "", x["title"]).strip(); k = re.sub(r"[^0-9a-z가-힣]", "", t.lower())[:40]
        if k in seen or len(t) < 12: continue
        seen.add(k); heads.append(dict(t=t[:140], src=x["src"], link=x["link"]))
        if len(heads) == 2: break
    return dict(t=now.isoformat(timespec="minutes"), since=since, meet=m["date"], **{"from": frm}, to=cur, d=d, fut=fut, l1=l1, heads=heads)


# ── 번역: 한글이 아닌 제목·요약 → 한국어 (화면 표시용. 숫자 뽑기·집계에는 원문만 쓴다) ──
HAN = re.compile(r"[가-힣]")
CUT = lambda t: re.sub(r"\s+-\s+[^-]+$", "", t or "").strip()      # 제목 끝의 ' - 언론사' 떼기(화면에서도 같은 식으로 뗀다)
SNIP = lambda t: (t or "")[:240]                                     # 요약은 화면에 150자쯤만 보이므로 앞부분만 번역


TR_V = 2   # 번역 방식이 바뀌면 올린다 → 영향을 받는 문장만 한 번 다시 번역
# 기계 번역이 자주 틀리는 시황 기사 말투를 번역 전에 평범한 말로 바꿔 보낸다(원문 제목 자체는 그대로 저장) — 예: 'Gold slips' 가 '금 전표'로 번역되던 것
_NEXT = r"(?=\s+(?:on|as|after|amid|ahead|to|from|by|below|above|past|over|with|despite|while|following|but|and|\d|[$€£₩])|\s*[,;:]|\s*$)"
_NOUN = r"(?<!the )(?<!\ba )(?<!\ban )"            # 'buy the dips', 'a rally' 같은 명사 쓰임은 건드리지 않는다
GLOSS = [(re.compile(_NOUN + r"\b(?:slips|dips|slides|sinks|skids|eases|retreats)" + _NEXT, re.I), "falls"), (re.compile(_NOUN + r"\b(?:slip|dip|slide|sink|skid|ease|retreat)" + _NEXT, re.I), "fall"),
         (re.compile(_NOUN + r"\b(?:tumbles|plunges|slumps|plummets)" + _NEXT, re.I), "falls sharply"), (re.compile(_NOUN + r"\b(?:tumble|plunge|slump|plummet)" + _NEXT, re.I), "fall sharply"),
         (re.compile(_NOUN + r"\b(?:soars|surges|jumps|spikes|rallies)" + _NEXT, re.I), "rises sharply"), (re.compile(_NOUN + r"\b(?:soar|surge|jump|spike|rally)" + _NEXT, re.I), "rise sharply"),
         (re.compile(r"\b(?:edges?|inch(?:es)?|ticks?|creeps?) (?:up|higher)\b", re.I), "rises slightly"), (re.compile(r"\b(?:edges?|inch(?:es)?|ticks?|creeps?) (?:down|lower)\b", re.I), "falls slightly"),
         (re.compile(r"\bholds? (?:steady|firm|ground|its ground)\b", re.I), "stays steady"), (re.compile(r"\bsteadies\b", re.I), "stays steady"),
         (re.compile(r"\beyes(?=\s+(?:a|an|the|record|fresh|new|more|further|fed|rate|\d|[$€£₩]))", re.I), "targets"),
         (re.compile(r"\bgreenback\b", re.I), "US dollar"), (re.compile(r"\b(?:bullion|yellow metal)\b", re.I), "gold"), (re.compile(r"\bloonie\b", re.I), "Canadian dollar"), (re.compile(r"\bkiwi\b", re.I), "New Zealand dollar"),
         (re.compile(r"\bAussie\b"), "Australian dollar"), (re.compile(r"(?:\b(?:US|U\.S\.)\s+)?\bTreasur(?:y|ies) yields?\b", re.I), "US government bond yields")]


def plain_en(s):
    """번역기에 보낼 문장: 시황 기사 특유의 동사·별명을 평범한 말로."""
    s = re.sub(r"\s+", " ", s or "").strip()
    if not re.search(r"[A-Za-z]{3}", s): return s
    for rx, to in GLOSS: s = rx.sub(to, s)
    return s


def need_ko(s):
    s = (s or "").strip()
    return len(s) >= 8 and not HAN.search(s) and bool(re.search(r"[^\W\d_]{3}", s))


def tfetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=dict(BH)), timeout=8) as r:
        b = r.read()
        if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
        return b.decode("utf-8", "replace")


def gtx(texts):
    """Google 번역 웹 엔드포인트(키 없음). 여러 줄을 한 번에 보내고, 돌아온 줄 수가 같을 때만 받아들인다."""
    q = "\n".join(plain_en(t) for t in texts)
    data = json.loads(tfetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t&q=" + quote(q)))
    out = [x.strip() for x in "".join(seg[0] for seg in data[0] if seg and seg[0]).split("\n")]
    if len(out) != len(texts): raise ValueError(f"줄 수 다름 {len(out)}/{len(texts)}")
    return out


def gtx2(text):
    """예비 1: Google 번역의 다른 웹 엔드포인트(한 줄씩). gtx 가 막혔을 때 쓴다."""
    data = json.loads(tfetch("https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=ko&q=" + quote(plain_en(text))))
    while isinstance(data, list) and data: data = data[0]      # ["번역"] 또는 [["번역","en"]] 꼴
    if not isinstance(data, str) or not data.strip(): raise ValueError("빈 응답")
    return data.strip()


def mymemory(text):
    """예비: MyMemory 무료 번역(영어→한국어, 한 번에 500바이트까지)."""
    j = json.loads(tfetch("https://api.mymemory.translated.net/get?langpair=en|ko&q=" + quote(plain_en(text)[:450])))
    if str(j.get("responseStatus")) != "200": raise ValueError(str(j.get("responseDetails"))[:80])
    return (j.get("responseData") or {}).get("translatedText") or ""


def translate_all(strings, cache, budget=90, secs=45):
    """strings 가운데 cache 에 없는 것을 번역해 cache[원문] = 한국어 로 넣는다. 한 번 실행에 budget 개·secs 초까지만(나머지는 다음 실행에)."""
    todo = [s for s in dict.fromkeys(strings) if s and s not in cache][:budget]
    if not todo: return
    t0 = time.monotonic(); ok = fail = 0; err = err2 = ""; g_bad = m_bad = g2_bad = 0; i = 0
    while i < len(todo) and time.monotonic() - t0 < secs and (g_bad < 2 or m_bad < 2 or g2_bad < 3):
        batch, n = [], 0
        while i < len(todo) and len(batch) < 12 and (not batch or n + len(todo[i]) <= 1300): batch.append(todo[i]); n += len(todo[i]) + 1; i += 1
        res = None
        if g_bad < 2:
            try: res = gtx(batch); g_bad = 0
            except Exception as e: err = f"google {type(e).__name__} {str(e)[:60]}"; g_bad += 1
        if res is None:                                  # 묶음이 안 되면 한 줄씩: Google → 안 되면 MyMemory
            res = []
            for s in batch:
                k = None
                if g_bad < 2 and len(batch) > 1:
                    try: k = gtx([s])[0]; g_bad = 0
                    except Exception as e: err = f"google {type(e).__name__} {str(e)[:60]}"; g_bad += 1
                if k is None and g2_bad < 3:
                    try: k = gtx2(s); g2_bad = 0
                    except Exception as e: err2 = f"google2 {type(e).__name__} {str(e)[:60]}"; g2_bad += 1
                if k is None and m_bad < 2 and re.search(r"[A-Za-z]{3}", s):
                    try: k = mymemory(s); m_bad = 0
                    except Exception as e: err = f"mymemory {type(e).__name__} {str(e)[:60]}"; m_bad += 1
                res.append(k)
        for s, k in zip(batch, res):
            k = H.unescape(k or "").strip()
            if k.endswith(".") and not s.rstrip().endswith("."): k = k[:-1].rstrip()      # 제목은 마침표 없이
            if k and HAN.search(k): cache[s] = k; ok += 1
            elif k: cache[s] = ""; fail += 1             # 번역은 됐는데 한글이 없음(고유명사뿐인 줄 등) → 다음부터 다시 묻지 않는다
            else: fail += 1
        time.sleep(0.3)
    note("번역", f"새로 {ok}개 · 실패 {fail}개 · 남음 {len(todo) - ok - fail}개", err, err2)


def add_korean(news_out, figs_out, why, old):
    """내보낼 뉴스·인용 문장·이유 줄에 한국어 번역을 덧붙인다. 지난번에 번역해 둔 것은 다시 번역하지 않는다."""
    cache = {}
    same_v = old.get("tr_v") == TR_V
    keep = lambda src: same_v or plain_en(src) == re.sub(r"\s+", " ", src).strip()      # 번역 방식이 바뀌었으면, 바뀐 방식에 걸리는 문장은 버리고 다시
    for x in (old.get("news") or []) + (old.get("figs") or []):
        if x.get("title_ko") and keep(CUT(x.get("title"))): cache[CUT(x.get("title"))] = x["title_ko"]
        if x.get("text_ko") and keep(SNIP(x.get("text"))): cache[SNIP(x.get("text"))] = x["text_ko"]
    for h in ((old.get("why") or {}).get("heads") or []):
        if h.get("t_ko") and keep(h["t"]): cache[h["t"]] = h["t_ko"]
    for sk in old.get("tr_skip") or []: cache.setdefault(sk, "")
    heads = (why or {}).get("heads") or []
    want = [h["t"] for h in heads if need_ko(h["t"])]
    want += [CUT(x.get("title")) for x in news_out if need_ko(CUT(x.get("title")))]              # 제목부터(화면에 먼저 보이는 것)
    want += [CUT(x.get("title")) for x in figs_out if need_ko(CUT(x.get("title")))]
    want += [SNIP(x.get("text")) for x in news_out + figs_out if x.get("text") and x.get("text") != x.get("title") and need_ko(SNIP(x.get("text")))]
    translate_all(want, cache)
    for x in news_out + figs_out:
        t, sn = CUT(x.get("title")), SNIP(x.get("text"))
        if need_ko(t) and cache.get(t): x["title_ko"] = cache[t]
        if x.get("text") and need_ko(sn) and cache.get(sn): x["text_ko"] = cache[sn]
    for h in heads:
        if need_ko(h["t"]) and cache.get(h["t"]): h["t_ko"] = cache[h["t"]]
        else: h.pop("t_ko", None)
    return [w for w in dict.fromkeys(want) if cache.get(w) == ""][:100]


def main():
    now = datetime.now(timezone.utc)
    try: old = json.load(open(OUT))
    except Exception: old = {}
    for fn in (google_news, bing_news, lambda: kr_search(now), lambda: web_search(now)):
        try: fn()
        except Exception as e: note("출처 실패", type(e).__name__, str(e)[:120])
    # 같은 글 합치기 (제목 앞부분, 없으면 문장)
    seen = {}
    for it in ITEMS:
        key = re.sub(r"\s+-\s+[^-]+$", "", it["title"]).lower()[:80] or re.sub(r"\W", "", it["text"])[:80]
        if key in seen:
            if it["q"]: seen[key]["qs"].add(it["q"])
            if len(it["probs"]) > len(seen[key]["probs"]): seen[key]["probs"] = it["probs"]; seen[key]["text"] = it["text"]
            continue
        it["qs"] = {it["q"]} if it["q"] else set(); seen[key] = it
    items = [x for x in seen.values() if now - x["ts"] <= timedelta(days=8)]
    items.sort(key=lambda x: x["ts"], reverse=True)
    meets, figs = estimate(items, now)
    if not items and old.get("meets"):
        note("모든 출처 실패 — 이전 값 유지"); meets = old["meets"]
    age = lambda x: now - x["ts"]
    news = [x for x in items if x["kind"] == "news" and x["title"]]
    comm = [x for x in items if x["kind"] == "comm"]
    fwq = lambda x: any(q and re.search(r"fedwatch|페드워치|페드와치", q, re.I) for q in x["qs"]) or bool(re.search(r"fedwatch|fed watch|페드워치|페드와치", x["title"] + x["text"], re.I))
    cnt = dict(n24=sum(1 for x in news if age(x) <= timedelta(hours=24)), n7d=len(news),
               fw24=sum(1 for x in news if age(x) <= timedelta(hours=24) and fwq(x)), fw7d=sum(1 for x in news if fwq(x)),
               c24=sum(1 for x in comm if age(x) <= timedelta(hours=24)), c7d=len(comm),
               byq={q: dict(h24=sum(1 for x in news if q in x["qs"] and age(x) <= timedelta(hours=24)), d7=sum(1 for x in news if q in x["qs"])) for _, q in GN})
    bysrc = {}
    for f in figs:
        if now - f["ts"] <= timedelta(hours=72): bysrc[f["skind"]] = bysrc.get(f["skind"], 0) + 1
    ser = lambda x: {**{k: v for k, v in x.items() if k not in ("ts", "qs", "q")}, "ts": x["ts"].isoformat(timespec="minutes")}
    iso = lambda v: v.isoformat(timespec="minutes") if isinstance(v, datetime) else v
    try: fw = fedwatch_calc(now, old)
    except Exception as e: fw = old.get("fw"); note("FedWatch 재현 실패", type(e).__name__, str(e)[:120])
    snap = dict(t=now.isoformat(timespec="minutes"), n24=cnt["n24"], fw24=cnt["fw24"], c24=cnt["c24"],
                f=[[m["date"], m["hike"], m["hold"], m["cut"], m["exp"]] for m in (fw or {}).get("meets", [])[:4]],
                m=[[m["date"], m["hike_est"], m["hold"], m["cut"]] for m in meets])
    hist = [h for h in old.get("hist", []) if "m" in h and datetime.fromisoformat(h["t"]) >= now - timedelta(days=30)] + [snap]
    try: why = why_calc(fw, old, news, now, hist)
    except Exception as e: why = old.get("why"); note("이유 요약 실패", type(e).__name__, str(e)[:120])
    news_out = [ser(x) for x in news[:50]]
    figs_out = [{k: iso(v) for k, v in f.items()} for f in sorted(figs, key=lambda f: f["ts"], reverse=True)[:60]]
    tr_skip = old.get("tr_skip") or []
    try: tr_skip = add_korean(news_out, figs_out, why, old)
    except Exception as e: note("번역 실패", type(e).__name__, str(e)[:120])
    out = dict(ts=int(now.timestamp()), fw=fw, why=why, meets=[{k: iso(v) for k, v in m.items()} for m in meets],
               figs=figs_out, counts=cnt, fig_src=bysrc, news=news_out, comm=[ser(x) for x in comm[:30]], tr_skip=tr_skip, tr_v=TR_V, diag=DIAG, hist=hist[-3000:])
    json.dump(out, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    for m in meets:
        print("FedWatch 인용", m["date"], "인상", m["hike_est"], ("(≈100−동결)" if m["derived"] else ""), "동결", m["hold"], "인하", m["cut"], "| 숫자", m["n"], "개")
    print("뉴스 24시간", cnt["n24"], "· FedWatch 언급", cnt["fw24"], "· 커뮤니티", cnt["c24"], "· 출처별 숫자", bysrc)


if __name__ == "__main__":
    main()
