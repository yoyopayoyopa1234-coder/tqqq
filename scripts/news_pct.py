"""뉴스 % → news_pct.json  (news.html 용 · 15분마다, news_sum.py 뒤에 실행)

1) 다음 FOMC 인상·동결·인하 % = 연방기금 선물 계산값(fedwatch.json) × (1-w) + 뉴스 제목 비율 × w
   w = 최대 0.2. 방향이 읽히는 연준 소식이 10가지보다 적으면 그만큼 줄인다(없으면 선물 값 그대로).
   제목에 'FedWatch 확률 87%' 같은 숫자가 든 기사는 선물 값을 되풀이한 것이라 세지 않는다.
2) 분야별 호재 % = 호재 제목 무게 ÷ (호재 + 악재). 같은 사건은 하나로 묶고, 하루 지날 때마다 무게가 절반이 된다.
   제목이 적을 때 0%·100% 로 튀지 않게 양쪽에 1씩 더한다. 물음표 제목·방향이 안 읽히는 제목은 '중립'으로 빼고 센다.
뉴스가 이미 나온 일을 전하는 비율일 뿐, 앞으로 오를 확률이 아니다."""
import json, math, os, re, sys, time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from urllib.parse import quote
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from news_sum import clean, cluster, age_h, HAN, ODDS, LOCAL, BAD
from kr_news import get

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); FN = os.path.join(ROOT, "news_pct.json")
HOURS, WMAX, NFULL = 48, .20, 10
# 분야: (이름, 이어지는 화면, 새로 찾는 검색어, 제목에 꼭 있어야 하는 말)
FIELDS = [("us", "미국 증시", "ndx", ["뉴욕증시 나스닥", "나스닥 S&P500 마감"], r"뉴욕 ?증시|나스닥|s&p|다우|미국 ?(증시|주식|장)|美 ?증시|월가|월스트리트|기술주|빅테크"),
          ("semi", "반도체·AI", "soxl", ["엔비디아 반도체 주가", "필라델피아 반도체지수"], r"반도체|엔비디아|하이닉스|삼성전자|hbm|브로드컴|마이크론|tsmc|\bamd\b|ai (거품|투자|수요)"),
          ("btc", "비트코인", "btc", ["비트코인 시세", "비트코인 ETF"], r"비트코인|\bbtc\b|스트래티지|mstr|가상자산|암호화폐"),
          ("kr", "한국 증시", None, ["코스피 외국인"], r"코스피|코스닥|국장"),
          ("home", "집값", "realty", ["서울 아파트값", "집값 전망"], r"집값|아파트값|매매가|아파트 (거래|가격|매매)|부동산 시장|주택 ?(시장|가격)|매수세")]

UPW = r"급등|상승|오름|올라|오른|올랐|반등|강세|랠리|최고|돌파|신고가|훈풍|호조|호황|회복|순매수|유입|수혜|기대감|활황|껑충|뛰었|뛴|상향|웃돌"
DNW = r"급락|하락|내림|내려|내렸|떨어|약세|폭락|최악|최저|붕괴|반납|밀려|밀린|밀리|순매도|매도세|유출|위축|악재|패닉|쇼크|흔들|부진|손실|하향|거품|위기|긴장|공습|낙폭|꺾이|꺾인|꺾였|내리고|주춤|털렸|실종|먹구름|청산|절벽|얼어붙|냉각|압박|밑돌|적자|감소|우려|경고"
COST = r"(국채 ?(금리|수익률)|\d+년물|수익률|금리|유가|오일|물가|인플레이션|인플레|환율)"      # 오르면 주식에 짐이 되는 것들


def tone(t, home=False):
    """제목 → +1 호재 / -1 악재 / 0 중립 (집값은 오름 +1 / 내림 -1)"""
    s = clean(t).lower(); p = n = 0
    if home: s = re.sub(r"(전[·ㆍ]?월세|전셋값|전세|월세)[^,…·]*", " ", s)      # 전셋값 얘기는 떼고 집값만 본다
    if re.search(r"\?|까(?=\W|$)|더니|시험대|관건|갈림길|혼조|종목별|희비|향방|일정|개장일|휴장", s): return 0
    s = re.sub(r"공매도|상승률|하락률|최고(위|경영|재무|의원)|회복세? 난망|시총|세계 최고|최고치를", " ", s)
    for rx, a, b in ((r"(우려|긴장|불안|압박)[가-힣]{0,2} ?(완화|해소|덜|진정)|(낙폭|하락폭|감소폭) ?(축소|줄)|하락세? ?(멈|진정)|저가 ?매수|규제 ?(완화|해제)", 1, 0),
                     (r"(상승폭|오름폭) ?(축소|반납|줄)|상승세? ?(꺾|멈|제한|둔화|주춤)|반등 ?(실패|무산)|기대 ?(후퇴|꺾|낮)|랠리 ?(실종|무산|대신)|차익 ?실현|규제 ?(강화|확대)", 0, 1),
                     (COST + r"[가-힣]{0,2}[^가-힣]{0,2}( ?추가)? ?(급등|상승|인상|오름|올라|치솟|돌파|스파이크|점프|압박|우려|\d[\d.]*% ?돌파)|긴축|매파|고금리", 0, 1),
                     (COST + r"[가-힣]{0,2}( ?추가)? ?(급락|하락|인하|내림|안정|둔화)|비둘기", 1, 0)):
        s, k = re.subn(rx, " ", s); p += a * k; n += b * k
    p += len(re.findall(UPW, s)); n += len(re.findall(DNW, s))
    return (p > n) - (p < n)


FEDCTX = re.compile(r"연준|\bfed\b|fomc|워시|월가|골드만|모건|트레이더|미국|美|국채|10년물")
OTHER = re.compile(r"영란은행|한은|한국은행|금통위|ecb|유럽중앙|일본은행|일은|boj|호주|파운드|페소|rba|스왑|총정리|주담대|대출금리")


def fedtone(t):
    """연준 기사 제목 → hike / hold / cut / None"""
    s = clean(t).lower()
    if not FEDCTX.search(s) or OTHER.search(s) or ODDS.search(s) or LOCAL.search(s) or re.search(r"\?|까요?$|까[\s'\"”’]", s): return None
    if re.search(r"인하[가-힣 ]{0,8}('?원점|지연|후퇴|물 ?건너|멀어|불발|무산|일축)", s): return "hike"
    if re.search(r"인상[가-힣 ]{0,6}(중단|종료|끝|멈|반대|보류|우려 ?완화)", s): return "hold"
    pos = sorted((m.start(), k) for k, rx in (("hike", r"인상|빅스텝"), ("cut", r"인하"), ("hold", r"동결")) for m in [re.search(rx, s)] if m)
    if pos: return pos[0][1]                                # '1월 인상 뒤 11월 인하' → 먼저 오는 일(다음 회의 쪽)
    if re.search(r"매파|긴축|(물가|인플레이션|인플레)[가-힣]{0,2} ?(급등|상승|우려|재점화|압력)|(국채 ?(금리|수익률)|10년물|수익률)[^,…]{0,14}(급등|상승|최고|돌파)|고용 ?(호조|서프라이즈)", s): return "hike"
    if re.search(r"비둘기|(물가|인플레이션|인플레)[가-힣]{0,2} ?(둔화|안정|하락)|고용 ?(부진|쇼크|둔화)|실업률 ?(상승|급등)|(국채 ?(금리|수익률)|10년물)[^,…]{0,10}(하락|급락)", s): return "hold"
    return None


def search(q):
    rows = []
    for it in ET.fromstring(get(f"https://news.google.com/rss/search?q={quote(q + ' when:2d')}&hl=ko&gl=KR&ceid=KR:ko")).iter("item"):
        try: ts = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
        except Exception: continue
        s = it.find("source"); src = (s.text if s is not None else "") or ""; t = (it.findtext("title") or "").strip()
        if src and t.endswith(" - " + src): t = t[:-len(src) - 3].strip()
        if t: rows.append(dict(title=t, src=src, link=it.findtext("link") or "", ts=ts.isoformat(timespec="minutes")))
    return rows


def tidy(rows, now, need=None):
    out, seen = [], set()
    for x in rows:
        t = clean(x["title"]); key = re.sub(r"\W", "", t)[:28]
        if len(t) < 10 or not HAN.search(t) or key in seen or age_h(x, now) > HOURS or BAD.search(x["src"] + " " + x["title"]): continue
        if need and not re.search(need, t.lower()): continue
        seen.add(key); out.append(x)
    return out


def events(rows, now, lab):
    """같은 사건 묶음 → [{t, lab, w, n, src, link, ts}] · 묶음의 방향은 제목들의 다수결"""
    out = []
    for g in cluster(rows) if rows else []:
        c = {}
        for x in g:
            k = lab(x["title"])
            if k: c[k] = c.get(k, 0) + 1
        top = max(c.values()) if c else 0; best = [k for k, v in c.items() if v == top]
        k = best[0] if len(best) == 1 else None
        rep = next((x for x in g if lab(x["title"]) == k), g[0]); m = len({x["src"] for x in g})
        w = (1 + math.log(m)) * .5 ** (min(age_h(x, now) for x in g) / 24)
        out.append(dict(t=clean(rep["title"]), lab=k or 0, w=round(w, 2), n=m, src=rep["src"].strip(), link=rep["link"], ts=max(x["ts"] for x in g)))
    return sorted(out, key=lambda e: -e["w"])


def main():
    now = datetime.now(timezone.utc); iso = now.isoformat(timespec="minutes")
    rd = lambda f: json.load(open(os.path.join(ROOT, f), encoding="utf-8"))
    try: old = json.load(open(FN, encoding="utf-8"))
    except Exception: old = {}
    fw, kr = rd("fedwatch.json"), rd("kr_news.json")
    fnews = [dict(title=x.get("title_ko") or re.sub(r"\s+-\s+[^-]+$", "", x["title"]), src=x["src"], link=x["link"], ts=x["ts"]) for x in fw.get("news") or []]
    pool = list(fnews) + list(kr.get("econ") or []) + [x for v in (kr.get("econ_pool") or {}).values() for x in v]
    got = {}
    for k, _, _, qs, _ in [("fed", "", None, ["연준 금리 FOMC", "연준 기준금리 전망"], "")] + FIELDS:
        got[k] = []
        for q in qs:
            try: got[k] += search(q); time.sleep(.7)
            except Exception as e: print("검색 실패", q, repr(e)[:90])
    out = {"updated": iso, "hours": HOURS}
    # 1) 금리
    ms = [m for m in (fw.get("fw") or {}).get("meets") or [] if m["date"] >= (now - timedelta(hours=20)).strftime("%Y-%m-%d")]
    ev = events(tidy(fnews + got["fed"], now), now, fedtone); ev = [e for e in ev if e["lab"]]
    if ms:
        m = ms[0]; W = sum(e["w"] for e in ev); w = WMAX * min(1, len(ev) / NFULL) if W else 0
        nw = {k: round(100 * sum(e["w"] for e in ev if e["lab"] == k) / W, 1) if W else None for k in ("hike", "hold", "cut")}
        mix = {k: round((1 - w) * m[k] + w * (nw[k] or 0), 1) for k in nw}
        out["rate"] = dict(date=m["date"], mix=mix, fut={k: round(m[k], 1) for k in mix}, news=nw, w=round(w, 3), n=len(ev), asof=fw["fw"].get("asof"), ev=ev[:30])
    elif old.get("rate"): out["rate"] = old["rate"]
    # 2) 분야별
    out["fields"] = []
    for k, name, page, _, need in FIELDS:
        R = tidy(got[k] + pool, now, need)
        if k != "home": R = [x for x in R if not re.search(r"아파트|부동산|집값|주거지|공업용수", x["title"])]
        if k == "us": R = [x for x in R if not re.search(r"^금[은이값 ]|금값|비트코인", clean(x["title"]))]
        E = events(R, now, (lambda t: tone(t, True)) if k == "home" else tone)
        g = sum(e["w"] for e in E if e["lab"] == 1); b = sum(e["w"] for e in E if e["lab"] == -1)
        ng, nb = sum(e["lab"] == 1 for e in E), sum(e["lab"] == -1 for e in E)
        pct = round(100 * (g + 1) / (g + b + 2)) if ng + nb >= 4 else None      # 방향이 읽힌 소식이 4가지도 안 되면 % 를 내지 않는다
        S = sorted(E, key=lambda e: (e["lab"] == 0, -e["w"]))[:30]
        out["fields"].append(dict(k=k, name=name, page=page, pct=pct, good=ng, bad=nb, flat=len(E) - ng - nb, ev=S))
        print("──", name, pct, "호재", ng, "악재", nb, "중립", len(E) - ng - nb)
        for e in S[:14]: print("  ", {1: "+", -1: "-", 0: "·"}[e["lab"]], e["w"], e["t"])
    # 3) 기록 (1시간에 하나 · 30일)
    H = [h for h in old.get("hist") or [] if datetime.fromisoformat(h["t"]) > now - timedelta(days=30)]
    rec = {"t": iso, "f": {f["k"]: f["pct"] for f in out["fields"]}}
    if out.get("rate"): rec["d"] = out["rate"]["date"]; rec["r"] = out["rate"]["mix"]["hike"]
    if not H or now - datetime.fromisoformat(H[-1]["t"]) >= timedelta(minutes=55): H.append(rec)
    out["hist"] = H
    if out.get("rate"):
        r = out["rate"]; print("── 금리", r["date"], "종합", r["mix"], "선물", r["fut"], "뉴스", r["news"], "w", r["w"], "n", r["n"])
        for e in r["ev"]: print("  ", e["lab"], e["w"], e["t"])
    json.dump(out, open(FN, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
