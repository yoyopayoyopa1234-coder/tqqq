"""뉴스 요약(FedWatch 5줄 · 경제·유튜브 10줄 · 블라인드·경제·유튜브 핫토픽 문구 15개씩) → news_sum.json  (fedwatch.html 용 · 15분마다, fedwatch.py 와 kr_news.py 뒤에 실행)

FedWatch·경제·유튜브 뉴스를 나열하지 않고 FedWatch 5줄, 경제·유튜브 10줄로 줄인다.
  · 같은 사건을 다룬 제목끼리 묶고(겹치는 낱말의 희귀도 기준) 많이 다뤄진 묶음부터 한 줄씩 쓴다.
  · 문장은 기사 제목에서 군더더기([속보]·날짜·방송사 이름·해시태그)만 떼어 쓴다. 없는 말이나 숫자를 지어내지 않는다.
  · FedWatch 줄도 기사 제목만 쓴다(확률 숫자는 화면 위쪽에 따로 있음).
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
        if 12 <= len(t) <= 42 and len(first) + len(t) <= 92 and "?" not in t and not re.search(r"확률|일까$", t) and b and len(b - a) / len(b) >= .65 and not re.search(r"live|라이브|생중계|중계방송|연결", x["title"], re.I): return t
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


ODDS = re.compile(r"확률|\d+% ?(반영|베팅)|페드워치")      # 금리 확률 숫자는 화면 위쪽에 이미 있으므로 뒤로 미룬다


LOCAL = re.compile(r"베트남|두바이|리라|디람|루피|캐나다")            # 다른 나라 현지 시세 기사는 뺀다


def fed(fw, now):
    """FedWatch 관련 기사 제목만으로 5줄 (확률·금리 경로 같은 계산값은 넣지 않는다)"""
    rows = []; seen = set()
    for x in fw.get("news") or []:
        t = x.get("title_ko") or re.sub(r"\s+-\s+[^-]+$", "", x["title"]); key = re.sub(r"\W", "", t)[:30]
        if not HAN.search(t) or key in seen or age_h(x, now) > 36 or LOCAL.search(t): continue
        ps = re.split(r"\s*(?:…|⋯|\.\.\.)\s*", t)      # '국채금리 5% 돌파…1월 인상 확률 83%' → 확률 토막만 떼고 앞 소식은 살린다
        keep = [q for q in ps if not ODDS.search(q)]
        if keep and len(keep) < len(ps) and len(clean("…".join(keep))) >= 12: t = "…".join(keep)
        seen.add(key); rows.append(dict(title=t, src=x["src"], link=x["link"], ts=x["ts"], tr=bool(x.get("title_ko"))))
    left = list(rows); got = {}
    # 좁은 갈래부터 집어야 '금리' 기사가 금·코인 기사를 삼키지 않는다
    for k in ("예측시장", "비트코인", "금", "증시", "물가 지표", "국채·달러", "연준 발언·전망"):
        rx = dict(FTH)[k]; got[k] = [x for x in left if re.search(rx, clean(x["title"]).lower())]
        left = [x for x in left if x not in got[k]]
    def order(x):
        t = clean(x["title"]); return (bool(ODDS.search(t)), x["tr"], bool(re.search(r"\?|일까|:0$", t)), not 14 <= len(t) <= 62, not re.search(r"\d", t), age_h(x, now))
    out = []
    for k, ks in (("연준·물가", ("연준 발언·전망", "물가 지표")), ("국채·달러", ("국채·달러",)), ("증시", ("증시",)), ("금", ("금",)), ("비트코인", ("비트코인",))):
        g = sorted((x for a in ks for x in got[a]), key=order)
        if g and not ODDS.search(clean(g[0]["title"])): out.append(line(k, g))
    for g in sorted(cluster([x for x in left if not x["tr"] and not ODDS.search(x["title"])]), key=len, reverse=True):
        if len(out) >= 5: break
        out.append(line("관련 소식", g))
    return out[:5]


BSTOP = STOP | set("많이 하나 조금 엄청 완전히 정말 아주 매우 그래서 그런데 그리고 하지만 말이 말이되냐 저기서 나오 평생 이유 느낌 필요 경우 문제 고민 결론 요새 원래 다시 계속 먼저 같이 보는 하는거 뭐가 왜들 무슨 어떤 누가 속보 투표 투표글 진짜 근데 솔직히 너무 사실 여기 이런 저런 그런 그냥 어때 어때요 어떰 절대 요즘 우리 다들 나만 내가 제가 본인 사람 사람들 생각 정도 이거 저거 그거 뭔가 약간 완전 제발 혹시 질문 후기 얘기 이야기 ㅋㅋ 블라 블라인드 형들 누나 언니 오빠 형님 여성분들 남자들 여자들 같은 같음 아님 아니다 있음 없음 인듯 바뀐듯 하는 하면 해야 한다 했다 되는 대상자들 핵심 하나도 못하는 싶다".split())


def btoks(t):
    """블라인드 글 제목 → 차례를 지킨 낱말(조사 떼고 군말 빼고)."""
    out = []
    for w in re.findall(r"[가-힣]{2,}|[A-Za-z]{2,}", t or ""):
        if HAN.search(w):
            w = re.sub(r"(?<=[가-힣]{2})(하는|하면|하고|한다|했다|해서|하다|하네|하냐|할까|되는|된다|됐다|인데|이냐|이야|입니다|네요|어요|아요|졌네요|됐네요|나오는|이랑|한테|랑|같은거|같음|인가|일까|임|함)$", "", w); w = JOSA.sub("", w)
        else: w = w.upper()
        if len(w) >= 2 and w not in BSTOP and w not in out: out.append(w)
    return out


def blind(kr, now):
    """블라인드 인기글(토픽 베스트) → 핫토픽 문구 15개. 여러 글에 되풀이되는 낱말을 조회수로 줄 세워, 같이 붙어 다니는 낱말과 이어 한 문구로 만든다."""
    P = [dict(x, T=btoks(x["title"]), A=set(btoks(x["title"] + " " + x.get("snip", "")))) for x in kr.get("blind") or []]
    P = [p for p in P if not re.search(r"섹스|업소|성괴|야동|성매매|자위|ㅂㅅ|ㅈㄴ|ㅅㅂ|존나|씨발|쌍욕", p["title"])]      # 낯뜨겁거나 욕이 든 글은 화제어에서 뺌
    if kr.get("blind_src") != "blind": P = [dict(x, views=1, cmt=0) for x in P]
    out, used, skip, left = [], set(), set(), list(P)
    has = lambda p, w, key="A": any(w in t for t in p[key])            # 낱말이 다른 낱말 안에 들어 있어도 같은 것으로(이전 ⊂ 지방이전)
    while len(out) < 40 and left:
        vocab = {w for p in left for w in p["T"] if w not in used and w not in skip}
        vocab |= {a for a in vocab for b in vocab if a != b and a in b}
        best = None
        for w in vocab:
            G = [p for p in left if has(p, w)]
            if len(G) < 2 or not any(sum(1 for p in G if t in p["A"]) >= 2 for t in {t for p in G for t in p["A"] if w in t}): continue      # 같은 꼴의 낱말이 두 글 이상에 있어야 묶음(친구 ≠ 여자친구)
            s_ = sum(p["views"] for p in G) * (1 + .1 * min(len(w), 4))
            if best is None or s_ > best[0]: best = (s_, w, G)
        if best:
            _, w, G = best
            longer = Counter(t for p in G for t in p["T"] if w in t and t != w)
            if longer and longer.most_common(1)[0][1] * 2 >= len(G): w = longer.most_common(1)[0][0]      # 묶음 절반 이상이 쓰는 더 긴 말
            co = Counter()
            for p in G:
                for v in p["T"]:
                    if v not in used and v not in w and w not in v and not any(v in u or u in v for u in used): co[v] += 1
            vs = [v for v, c in co.most_common() if c >= 2][:2]; vs = [v for i, v in enumerate(vs) if not any(v in u or u in v for u in vs[:i])]
            top = max(G, key=lambda p: p["views"]); order = [t for p in sorted(G, key=lambda p: -p["views"]) for t in p["T"]]
            words = sorted(vs, key=lambda z: order.index(z) if z in order else 99) + [w]
            if len(words) == 1:      # 짝이 없으면 가장 많이 본 글 제목에서 한두 낱말 더 붙임
                words = [t for t in top["T"] if t not in used and w not in t and t not in w and len(t) <= 6][:2] + [w]
            if len("".join(words)) < 4:      # '남편'·'평생'처럼 짧은 낱말 하나뿐이면 화제어로 쓰지 않음(아래에서 조회수 큰 글 제목으로 채움)
                skip.add(w); continue
        else:
            top = max(left, key=lambda p: p["views"]); G = [top]; words = sorted([t for t in top["T"] if t not in used and len(t) <= 6], key=len, reverse=True)[:3]; words.sort(key=top["T"].index)
            if len("".join(words)) < 4: left.remove(top); continue
        kw = "".join(words)[:24]; used.update(words)
        out.append({"k": str(len(out) + 1), "t": kw, "n": len(G), "v": sum(p["views"] for p in G) if kr.get("blind_src") == "blind" else 0, "src": top["title"][:40], "link": top["link"], "ts": kr.get("updated")})
        left = [p for p in left if p not in G]
    out.sort(key=lambda x: -x["v"]); out = out[:15]
    for i, x in enumerate(out): x["k"] = str(i + 1)
    return out


# ── 핫토픽 문구(블라인드 핫토픽과 같은 모양): 같은 사건 묶음마다 대표 제목에서 이어진 두세 어절을 그대로 떼어 쓴다(없는 말을 만들지 않음) ──
KBAD = re.compile(r"다시보기|풀버전|다시 ?보는|뉴스특보|모아보기|shorts|\blive\b|라이브|생중계|직캠|헤드라인|클로징|날씨와|이슈픽$", re.I)
# 문구가 이런 말로 끝나면 잘린 느낌이 나므로 뒤로 미룬다. NOUN 은 꼴은 같지만 멀쩡한 이름씨
TAIL = re.compile(r"([은는이가의에도로와과서며고라네나까다듯히게지만뿐]|[가-힣](?:한|된|진|인|질|할|될|린|친|킨|난|날|운|던|온|른|든|간|째|중)|vs|및|등|속|때|또|더|덜|올해|내년|지난해|최대|역대|사상|첫|약|총|전|후|두|세|한|위해|대해|통해|계속|이미|美|中|日|北)$")
NOUN = re.compile(r"(증가|평가|물가|주가|추가|국가|휴가|고가|유가|종가|시가|원가|단가|허가|회의|합의|논의|결의|동의|협의|강의|차이|효과|결과|성과|사과|통과|도로|경로|최고|광고|사고|재고|창고|경고|보고|신고|권고|해고|나라|북한|제한|시한|기한|권한|사진|부진|추진|지진|확인|승인|요인|원인|할인|개인|외국인|상인|노인|군인|법인|본인|첫날|재난|비난|품질|역할|인상안|기간|시간|공간|민간|주간|야간|집중|비중|열대야|한도|속도|제도|온도|보도|태도|의도|강도|무기|정지|유지|금지|복지|주지|폐지|저지|편지|배터리|대사|김정은|조사|군|배당|이스라엘|가격|미사|방사|게이트|성장주|기술주|은행주|개최|반등|발목)$")


def phrase(g, idf, mx=18):
    """묶음 g → 읽히는 짧은 문구. 여러 제목에 되풀이되는 낱말이 많이 든 토막일수록 좋다."""
    c = Counter(w for x in g for w in toks(x["title"])); best = None; key = [w for w, k_ in c.most_common(3) if k_ >= 2]
    for r_, x in enumerate(g[:6]):
        for ch in re.split(r"\s*(?:…|⋯|‥|·{2,}|\.{2,}|[,:;!?\"“”‘’'()<>〈〉「」『』\[\]~→])\s*|\s[-–—/]\s", re.sub(r"(?<=[가-힣])\([A-Za-z가-힣]{1,8}\)", "", clean(x["title"]))):
            W = ch.split()
            for a in range(len(W)):
                for b in range(a + 1, min(len(W), a + 4) + 1):
                    w = W[a:b]; last = w[-1]; t = " ".join(w)
                    m = re.sub(r"(?<=[가-힣]{2})(을|를|에서|에게)$", "", last)
                    if m != last: t = " ".join(w[:-1] + [m])
                    if not 6 <= len(t) <= mx or " " not in t: continue
                    k = toks(t); s_ = sum((1 + math.log(c[z] or 1)) * idf(z) for z in k)
                    if len(k) < 2 or len(HAN.findall(t)) < 4: continue
                    s_ /= (len(w) + 1.5) ** .55
                    if TAIL.search(t.split()[-1]) and not NOUN.search(t) and not (t.endswith("다") and b == len(W)): s_ *= .4
                    if len(g) == 1 and len(w) < 3: s_ *= .8                    # 영상·기사 하나뿐이면 두 어절로는 무슨 일인지 알기 어렵다
                    if key and not any(z in k for z in key): s_ *= .6      # 이 사건의 중심 낱말이 빠진 문구
                    if key and key[0] not in k: s_ *= .8
                    if re.search(r"[가-힣](에|에서|으로|에게)$", t): s_ *= .5      # 조사로 끝나 말이 덜 끝난 토막
                    if re.match(r"[\d\-+]", t): s_ *= .75
                    if a == 0: s_ *= 1.3 if mx > 18 else 1.12
                    if re.match(r"(차례|앞두고|따라|중|달러 규모|\S+(하며|하고|면서)\s)", t) or (a and re.fullmatch(r"두|세|한|첫|약|총|미국|美|\d+", W[a - 1])): s_ *= .6      # 앞말이 잘려 나간 토막
                    if b == len(W): s_ *= 1.15                          # 토막의 끝에서 끝나면 말이 덜 잘린다
                    s_ *= 1 - .06 * r_
                    if best is None or s_ > best[0]: best = (s_, t.strip(" ·-"))
    return best and best[1]


def hot(rows, gs, sc, k_of, cap, views, mx=18):
    T = [toks(x["title"]) for x in rows]; df = Counter(w for t in T for w in t); n = max(2, len(rows)); idf = lambda w: math.log(n / (df[w] or 1)) + .3
    out, cnt, used = [], Counter(), []
    for g in sorted(gs, key=sc, reverse=True):
        g = [x for x in g if not KBAD.search(x["title"])]
        if not g: continue
        a = k_of(g); t = phrase(g, idf, mx); c = Counter(w for x in g for w in toks(x["title"])); u = toks(t or "") | toks(g[0]["title"]) | {w for w, z in c.items() if z >= 3}
        if not t or cnt[a] >= cap or any(len(u & w) >= 2 for w in used): continue
        cnt[a] += 1; used.append(u); d = dict(k=str(len(out) + 1), t=t, n=len(g), src=clean(g[0]["title"])[:60], link=max(g, key=lambda x: x.get("views", 0))["link"] if views else g[0]["link"], ts=max(x["ts"] for x in g))
        if views: d["v"] = sum(x.get("views", 0) for x in g)
        out.append(d)
        if len(out) == 15: break
    if views:
        out.sort(key=lambda x: -x["v"])
        for i, x in enumerate(out): x["k"] = str(i + 1)
    return out


def yt_kw(kr, now):
    pool = [x for x in (kr.get("yt_pool") or kr.get("yt") or []) if age_h(x, now) <= 24] or kr.get("yt", [])
    return hot(pool, cluster(pool), lambda g: sum(x.get("views", 0) for x in g), lambda g: next((a for a, rx in YTH if re.search(rx, clean(g[0]["title"]).lower())), "사회·생활"), 5, True)


def econ_kw(kr, now):
    rows, seen = [], set()
    for x in [y for v in (kr.get("econ_pool") or {}).values() for y in v] + kr.get("econ", []):
        key = re.sub(r"\W", "", clean(x["title"]))[:28]
        if key in seen or age_h(x, now) > 26 or BAD.search(x["src"] + " " + x["title"]) or SOFT.search(x["title"]): continue
        seen.add(key); rows.append(x)
    return hot(rows, cluster(rows), lambda g: len({x["src"] for x in g}) - min(age_h(x, now) for x in g) / 24, lambda g: theme(clean(g[0]["title"])), 3, False)


def fed_kw(fw, now):
    """FedWatch 관련 기사 제목 → 문구 (5줄 요약의 fed 와 같은 거르기: 확률 숫자·다른 나라 현지 시세 기사는 뺀다)"""
    rows, seen = [], set()
    for x in fw.get("news") or []:
        t = re.sub(r"\s+-\s+[^-]+$", "", x["title"]); key = re.sub(r"\W", "", t)[:30]
        if x.get("title_ko") or not HAN.search(t) or re.search(r"(습니다|입니까|합니까|됩니다)\W*$", t) or key in seen or age_h(x, now) > 36 or LOCAL.search(t) or BAD.search(x["src"] + " " + t): continue      # 기계 번역한 외국 기사는 토막 내면 말이 안 되므로 뺀다
        ps = [q for q in re.split(r"\s*(?:…|⋯|‥|\.\.\.)\s*", t) if not ODDS.search(q)]; t = "…".join(ps)
        if len(clean(t)) < 10: continue
        seen.add(key); rows.append(dict(title=t, src=x["src"], link=x["link"], ts=x["ts"]))
    k_of = lambda g: next((k for k in ("예측시장", "비트코인", "금", "증시", "물가 지표", "국채·달러", "연준 발언·전망") if re.search(dict(FTH)[k], clean(g[0]["title"]).lower())), "관련 소식")
    return hot(rows, cluster(rows), lambda g: len({x["src"] for x in g}) - min(age_h(x, now) for x in g) / 24, k_of, 4, False, 22)


def main():
    now = datetime.now(timezone.utc); rd = lambda f: json.load(open(os.path.join(ROOT, f), encoding="utf-8")); fn = os.path.join(ROOT, "news_sum.json")
    try: old = rd("news_sum.json")
    except Exception: old = {}
    out = {"updated": now.isoformat(timespec="minutes")}
    for k, f, fun in (("fed", "fedwatch.json", fed), ("econ", "kr_news.json", econ), ("yt", "kr_news.json", yt), ("blind", "kr_news.json", blind),
                      ("fed_kw", "fedwatch.json", fed_kw), ("econ_kw", "kr_news.json", econ_kw), ("yt_kw", "kr_news.json", yt_kw)):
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
