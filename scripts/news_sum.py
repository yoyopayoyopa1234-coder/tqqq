"""뉴스 요약(FedWatch 5줄 · 경제·유튜브 10줄) → news_sum.json  (fedwatch.html 용 · 15분마다, fedwatch.py 와 kr_news.py 뒤에 실행)

FedWatch·경제·유튜브 뉴스를 나열하지 않고 FedWatch 5줄, 경제·유튜브 10줄로 줄인다.
  · 같은 사건을 다룬 제목끼리 묶고(겹치는 낱말의 희귀도 기준) 많이 다뤄진 묶음부터 한 줄씩 쓴다.
  · 문장은 기사 제목에서 군더더기([속보]·날짜·방송사 이름·해시태그)만 떼어 쓴다. 없는 말이나 숫자를 지어내지 않는다.
  · FedWatch 앞쪽 줄은 fedwatch.json 의 계산값으로 쓴다.
줄 하나 = {k: 갈래, t: 문장, n: 묶인 기사 수, v: 조회수 합(유튜브), src, link, ts}
"""
import json, math, os, re
from collections import Counter
from datetime import datetime, timezone, timedelta

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
N = 10
HAN = re.compile(r"[가-힣]")
JOSA = re.compile(r"(?<=[가-힣]{2})(에서는|에서도|에게서|으로는|으로도|이라는|라는|에서|에게|까지|부터|보다|으로|처럼|마저|조차|이나|에는|에도|이라|은|는|이|가|을|를|의|에|도|로|와|과|만)$")
STOP = set("오늘 내일 어제 이번 지금 뉴스 속보 단독 영상 현장 라이브 생중계 풀영상 기자회견 관련 올해 내년 지난 최근 이유 위해 대한 통해 이후 때문 한국 정부 미국 대통령 이재명 이대통령 기자 앵커 이슈 브리핑 백브리핑 논란 시각 다시 결국 무슨 어떻게 있다 없다 했다 한다 된다 입장 발표 추가 최대 이상 이하 만에 전망 the and for with from that news live".split())


def clean(t):
    t = re.sub(r"[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200d]", "", t or "")
    t = re.sub(r"^\s*(\[[^\]]{1,24}\]|\([^)]{1,8}\)|【[^】]*】|<[^>]{1,20}>)\s*", "", t)
    t = re.sub(r"\[[^\]]{1,40}\]|\((?=[^)]*(?:20\d\d|MBC|KBS|SBS|JTBC|YTN|연합뉴스|미국장|26\.))[^)]*\)", " ", t)
    t = re.sub(r"#[^\s#]+", " ", t)
    t = re.split(r"\s*[｜|ㅣ]\s*|\s+/\s*(?=(?:SBS|KBS|MBC|YTN|JTBC|연합뉴스|채널A|MBN|TV|뉴스|현장|지금|풀|이슈|20\d\d|$))|/20\d\d년|\s+-\s*(?=\[|MBC|KBS|SBS|JTBC|YTN|LIVE)|\s+[–-]\s+[^–-]*뉴스룸", t)[0]
    return re.sub(r"\s+", " ", t).strip(" ·-/…,") 


def toks(t):
    out = set()
    for w in re.findall(r"[가-힣]+|[A-Za-z]{2,}|\d+(?:\.\d+)?%?", clean(t).replace("‘", "").replace("’", "")):
        w = w.lower()
        if HAN.search(w): w = JOSA.sub("", w)
        if len(w) >= 2 and w not in STOP and not re.fullmatch(r"\d{1,2}", w): out.add(w)
    return out


def age_h(x, now):
    return max(0.0, (now - datetime.fromisoformat(x["ts"])).total_seconds() / 3600)


def cluster(rows):
    """rows → 같은 사건 묶음. 묶음의 어느 한 제목과 '흔치 않은 낱말'을 충분히 나누면 같은 묶음."""
    T = [toks(r["title"]) for r in rows]; df = Counter(w for s in T for w in s); n = max(2, len(rows))
    idf = lambda w: math.log(n / df[w]) + .3
    W = [sum(idf(w) for w in s) or 1 for s in T]; groups = []
    for i, s in enumerate(T):
        best = None
        for g in groups:
            c = 0
            for j in g:
                sh = s & T[j]
                if len(sh) >= 2: c = max(c, sum(map(idf, sh)) / min(W[i], W[j]))
            if c >= .36 and (best is None or c > best[0]): best = (c, g)
        if best: best[1].append(i)
        else: groups.append([i])
    # 묶음 안에서 대표 제목: 묶음의 공통 낱말을 많이 담고, 길이가 알맞고, 생중계·물음표가 아닌 것
    out = []
    for g in groups:
        c = Counter(w for i in g for w in T[i])
        def q(i):
            t = clean(rows[i]["title"]); s = sum(c[w] - 1 for w in T[i]) / (len(T[i]) or 1)
            if not 16 <= len(t) <= 62: s -= 1.2
            if re.search(r"live|라이브|생중계|풀영상|현장연결|백브리핑|중계방송|shorts", rows[i]["title"], re.I): s -= 1.5
            if "?" in t: s -= .8
            return s
        g = sorted(g, key=q, reverse=True); out.append([rows[i] for i in g])
    return out


def second(g):
    """같은 묶음에서 새 내용을 더하는 두 번째 제목(없으면 None)"""
    a = toks(g[0]["title"]); first = clean(g[0]["title"])
    for x in g[1:8]:
        t = clean(x["title"]); b = toks(t)
        if 12 <= len(t) <= 42 and len(first) + len(t) <= 92 and "?" not in t and b and len(b - a) / len(b) >= .65 and not re.search(r"live|라이브|생중계|중계방송|연결", x["title"], re.I): return t
    return None


def line(k, g, views=False):
    t = clean(g[0]["title"]); s = second(g)
    d = dict(k=k, t=t + (" · " + s if s else ""), n=len(g), src=g[0]["src"].strip(), link=g[0]["link"], ts=max(x["ts"] for x in g))
    if views: d["v"] = sum(x.get("views", 0) for x in g)
    return d


TH = [("증시", r"코스피|코스닥|증시|주가|뉴욕증시|나스닥|다우|s&p|외국인.{0,8}(팔|매도|매수)|개미|산타랠리|상장"), ("금리·환율", r"금리|환율|국채|달러|원화|한국은행|한은|연준"),
      ("부동산", r"집값|전세|전셋|월세|아파트|주택|부동산|오피스텔|분양|재건축|가구"), ("반도체·AI", r"반도체|삼성전자|하이닉스|\bai\b|인공지능|오픈ai|엔비디아|hbm"),
      ("물가·소비", r"물가|소비|가격|자영업|소상공인|할인|유통|마트"), ("금융·보험", r"은행|보험|카드(?:사|론|값|대금)|대출|금융|채무|코인|비트코인"),
      ("일자리", r"고용|취업|임금|노동|일자리|노조|파업|육아휴직"), ("정책·세금", r"세금|세제|체납|예산|정책|규제|공정위|국세청|지원"), ("산업·기업", r"현대차|기아|조선|방산|수출|공장|투자|한화|lg|sk|롯데|배터리|자동차|항공|기업")]
theme = lambda t: next((k for k, rx in TH if re.search(rx, t.lower())), "경제")


BAD = re.compile(r"뉴스룸|samsung\.com|네이버 프리미엄|kb think|vietnam|블로그|나무위키", re.I)
SOFT = re.compile(r"\?|따져보니|알고 보니|이득일까|언제까지|봤더니|이럴 ?수가|충격|\[?영상\]?|포토|인사|부고|추천주|특징주|운세")


def econ(kr, now):
    """갈래(증시·금리…)마다 여러 매체가 가장 많이 다룬 사건 하나씩, 남는 자리는 다음으로 큰 사건"""
    P = kr.get("econ_pool") or {}; ok = lambda x: age_h(x, now) <= 26 and not BAD.search(x["src"] + " " + x["title"])
    seen = set(); by = {k: [] for k, _ in TH}
    for k, rows in list(P.items()) + [(None, kr.get("econ", []))]:
        for x in rows:
            key = re.sub(r"\W", "", clean(x["title"]))[:28]
            if not ok(x) or key in seen: continue
            kk = k if k in by and re.search(dict(TH)[k], clean(x["title"]).lower()) else theme(clean(x["title"]))
            if kk not in by: continue
            seen.add(key); by[kk].append(x)
    def sc(g): return len({x["src"] for x in g}) * 1.0 - min(age_h(x, now) for x in g) / 10 - (2.5 if SOFT.search(g[0]["title"]) else 0)
    G = {k: sorted(cluster(v), key=sc, reverse=True) for k, v in by.items() if v}
    pick, used = [], []
    def take(k, g):
        t = toks(g[0]["title"])
        if any(len(t & u) >= 3 for u in used): return False
        used.append(t); pick.append((k, g)); return True
    for k, _ in TH:
        for g in G.get(k, []):
            if take(k, g): break
    for g, k in sorted(((g, k) for k, L in G.items() for g in L), key=lambda p: sc(p[0]), reverse=True):
        if len(pick) >= N: break
        if not any(g is h for _, h in pick): take(k, g)
    order = [k for k, _ in TH]; pick = pick[:N]; pick.sort(key=lambda p: order.index(p[0]))
    return [line(k, g) for k, g in pick]


YTH = [("날씨", r"날씨|기상청|눈보라|한파|미세먼지|폭설|태풍|호우|출근길"), ("정치", r"탄핵|국회|국힘|국민의힘|민주당|대통령|헌재|필리버스터|의원|의장석|본회의|총학생회|시국|선관위|여야|총리"), ("경제", "|".join(rx for k, rx in TH[:6] if k != "일자리")),
       ("국제", r"미국|美|트럼프|중국|일본|日|러시아|우크라|이란|이스라엘|북한|北|주한미군|호르무즈"), ("사건·사고", r"경찰|체포|구속|화재|사고|사망|검찰|재판|수사|숨진|실종"), ("스포츠·연예", r"축구|야구|월드컵|손흥민|배우|가수|콘서트")]


def yt(kr, now):
    pool = [x for x in (kr.get("yt_pool") or kr.get("yt") or []) if age_h(x, now) <= 24] or kr.get("yt", [])
    gs = cluster(pool); sc = lambda g: sum(x.get("views", 0) for x in g) * (1 + .12 * min(len(g) - 1, 8))
    gs.sort(key=sc, reverse=True)
    k = lambda g: next((a for a, rx in YTH if re.search(rx, " ".join(clean(x["title"]) for x in g[:4]).lower())), "사회·생활")
    out, cnt, used = [], Counter(), []
    for g in gs:                               # 한 갈래가 10줄을 다 차지하지 않게 4줄까지
        a = k(g)
        u = toks(g[0]["title"])
        if cnt[a] >= 4 or len(clean(g[0]["title"])) < 10 or any(len(u & w) >= 2 for w in used): continue
        cnt[a] += 1; used.append(u); out.append(line(a, g, True))
        if len(out) == N: break
    return out


FTH = [("국채·달러", r"국채|10년물|달러 ?(강세|약세|인덱스)|환율|유로|treasury|외환|채권"), ("물가 지표", r"pce|cpi|물가|인플레"), ("연준 발언·전망", r"연준|연은|fed|총재|의장|월가|웰스|골드만|tom lee|fomc"),
       ("금", r"금값|금 가격|금 선물|금은|국제 금|금 시세"), ("증시", r"증시|나스닥|다우|s&p|기술주|코스피|월스트리트"), ("비트코인", r"비트코인|코인|btc|암호화폐"), ("예측시장", r"폴리마켓|칼시|예측")]


def fed(fw, now):
    out = []; F = fw.get("fw") or {}; M = F.get("meets") or []; asof = F.get("asof"); f1 = lambda v: f"{v:.1f}"
    md = lambda s: f"{int(s[5:7])}/{int(s[8:10])}"; add = lambda k, t, **kw: out.append(dict(k=k, t=t, ts=asof, calc=True, **kw))
    if M:
        m = M[0]; past = None
        for h in fw.get("hist") or []:         # 하루 전(24시간 이상 지난 것 중 가장 최근) 기록
            r = next((x for x in h.get("f") or [] if x[0] == m["date"]), None)
            if r and timedelta(hours=24) <= now - datetime.fromisoformat(h["t"]) <= timedelta(hours=36): past = r[1]
        s = f"{md(m['date'])} 회의 인상 {f1(m['hike'])}% · 동결 {f1(m['hold'])}% · 인하 {f1(m['cut'])}%"
        if past is not None: s += f" (하루 전 인상 {f1(past)}%, {m['hike'] - past:+.1f}%p)"
        add("다음 회의", s)
        if len(M) > 1:
            top = lambda x: max(x["probs"].items(), key=lambda p: p[1]); rg = lambda b: f"{int(b) / 100:.2f}~{int(b) / 100 + .25:.2f}%"
            add("그다음 회의", " · ".join(f"{md(x['date'])} {rg(top(x)[0])} 유력({top(x)[1]:.0f}%)" for x in M[1:3]) + f" — 지금은 {F['lo']:.2f}~{F['hi']:.2f}%")
            hi = max(M, key=lambda x: x["exp"]); la = M[-1]
            add("금리 경로", f"예상 금리는 {hi['date'][:7].replace('-', '.')} {hi['exp']:.2f}%로 가장 높고, {la['date'][:7].replace('-', '.')}에는 {la['exp']:.2f}% (지금 실효금리 {F['effr']}%)")
        w = fw.get("why") or {}
        if w.get("l1") and w.get("meet") == m["date"]: add("움직인 이유", w["l1"])
    rows = []; seen = set()
    for x in fw.get("news") or []:
        t = x.get("title_ko") or re.sub(r"\s+-\s+[^-]+$", "", x["title"])
        key = re.sub(r"\W", "", t)[:30]
        if not HAN.search(t) or key in seen or age_h(x, now) > 48: continue
        seen.add(key); rows.append(dict(title=t, src=x["src"], link=x["link"], ts=x["ts"], tr=bool(x.get("title_ko"))))
    left = list(rows)
    def pick(k, rx):
        nonlocal left
        G = [x for x in left if re.search(rx, clean(x["title"]).lower())]
        if not G: return None
        left = [x for x in left if x not in G]
        G.sort(key=lambda x: (x["tr"], not re.search(r"\d", x["title"]), bool(re.search(r"\?|:0$", x["title"])), not 16 <= len(clean(x["title"])) <= 62, age_h(x, now)))
        return line(k, G)
    # 좁은 갈래부터 집어야 '금리' 기사가 금·코인 기사를 삼키지 않는다. 보여 주는 순서는 FTH 순
    got = {k: pick(k, rx) for k, rx in sorted(FTH, key=lambda p: ["예측시장", "비트코인", "금", "증시", "물가 지표", "국채·달러", "연준 발언·전망"].index(p[0]))}
    # 5줄: 다음 회의 · 이후 경로 · 국채·달러 · 물가·연준 · 시장 반응
    calc = {x["k"]: x for x in out}; res = [calc[k] for k in ("다음 회의", "그다음 회의") if k in calc]
    def join(k, ks):
        L = [got[x] for x in ks if got.get(x)]
        if L: res.append(dict(L[0], k=k, t=" · ".join(x["t"].split(" · ")[0] for x in L), n=sum(x["n"] for x in L), ts=max(x["ts"] for x in L)))
    join("국채·달러", ["국채·달러"]); join("물가·연준", ["물가 지표", "연준 발언·전망"]); join("시장 반응", ["증시", "금", "비트코인"])
    for k in ("금리 경로", "움직인 이유"):      # 기사가 모자란 날은 계산값으로 채움
        if len(res) < 5 and k in calc: res.append(calc[k])
    return res[:5]


def main():
    now = datetime.now(timezone.utc); rd = lambda f: json.load(open(os.path.join(ROOT, f), encoding="utf-8")); fn = os.path.join(ROOT, "news_sum.json")
    try: old = rd("news_sum.json")
    except Exception: old = {}
    out = {"updated": now.isoformat(timespec="minutes")}
    for k, f, fun in (("fed", "fedwatch.json", fed), ("econ", "kr_news.json", econ), ("yt", "kr_news.json", yt)):
        try:
            J = rd(f); L = fun(J, now); assert L
            up = J.get("updated") or datetime.fromtimestamp(J["ts"], timezone.utc).isoformat(timespec="minutes")
            out[k] = {"lines": L, "updated": up}
        except Exception as e:
            print("요약 실패", k, repr(e)[:160]); out[k] = old.get(k) or {"lines": [], "updated": None}
        print("──", k, len(out[k]["lines"]))
        for x in out[k]["lines"]: print("  ", x["k"], "|", x["t"], "|", x.get("n", ""), x.get("v", ""))
    json.dump(out, open(fn, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
