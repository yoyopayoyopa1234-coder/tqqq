"""live/ 화면 만들기 — 루트의 각 *.html(원본)에 '전광판' 스킨을 입혀 live/ 에 다시 쓴다.

- 원본의 계산·데이터 코드는 한 글자도 바꾸지 않는다 → live 화면의 숫자와 신호는 원본과 같다.
  바꾸는 것은 겉뿐: 메뉴(한 줄 띠로), 전광판 띠, 스타일(live/live.css), 움직임(live/live.js), 자료 주소(한 단계 위 폴더).
- 사람이 고치는 파일: live/live.css · live/live.js · live/fonts/  /  이 스크립트가 만드는 파일: live/*.html · live/ticker.json
- 원본 페이지나 스킨을 고친 뒤에는 이 스크립트를 한 번 돌려야 live 쪽이 따라 바뀐다:  python scripts/build_live.py
  (워크플로에 넣어 두면 자동으로 따라간다. 넣지 않았다면 고칠 때마다 손으로 돌릴 것.)
- live/ticker.json(전광판 띠 시세)은 이 스크립트가 주기적으로 돌 때만 쓰인다. 40분 넘게 묵으면 화면이 자료 파일에서 직접 계산한다(live.js).
- 표준 라이브러리만 쓴다. 한 쪽에서 문제가 생겨도 그 쪽만 건너뛰고 나머지는 계속 만든다.
"""
import glob, html, json, math, os, re, sys, time
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = os.path.join(ROOT, "live")

NAV_RE = re.compile(r'<style>\.nav \.more.*?</style>\s*<nav class="nav">(.*?)</nav>\s*<script>.*?</script>\s*(?:<span style="flex-basis:100%;height:0"></span>)?', re.S)
LINK_RE = re.compile(r'<a href="([^"]+)"(?: class="cur")?>(.*?)</a>', re.S)
SHIM = ("<script>/* live: 자료(json)는 원본과 같은 것을 쓴다 — 상대 주소를 한 단계 위 폴더 기준으로 읽음 */"
        "(function(){var B=new URL('../',location.href),f=window.fetch;if(!f)return;"
        "window.fetch=function(u,o){try{if(typeof u==='string'&&!/^[a-z][a-z0-9+.-]*:|^\\/|^#/i.test(u))u=new URL(u,B).href;}catch(e){}return f.call(this,u,o);};})();</script>")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def write_if_changed(path, text):
    try:
        if read(path) == text:
            return False
    except OSError:
        pass
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    os.replace(tmp, path)
    return True


def nav_html(inner, page):
    """원본 메뉴(<nav class="nav">…)의 링크를 그대로 읽어 한 줄 띠로 다시 짠다. '기타' 묶음은 구분선 뒤에 펼친다."""
    m = re.search(r'<details class="more">.*?<div>(.*?)</div>\s*</details>', inner, re.S)
    main = LINK_RE.findall(inner[:m.start()] if m else inner)
    more = LINK_RE.findall(m.group(1)) if m else []
    if not main:
        raise ValueError("메뉴 링크를 찾지 못함")

    def a(href, label):
        if href == page:
            return f'<a href="{href}" class="cur" aria-current="page">{label}<i class="lv-ind"></i></a>'
        return f'<a href="{href}">{label}</a>'
    out = "".join(a(h, l) for h, l in main)
    if more:
        out += '<span class="lv-sep" aria-hidden="true"></span>' + "".join(a(h, l) for h, l in more)
    return f'<nav class="lv-nav" aria-label="쪽 이동"><div class="lv-nav-in">{out}</div></nav>'


TAPE = ('<div class="lv-tape" id="lv-tape" data-state="wait" role="region" aria-label="시세 전광판">'
        '<div class="lv-cap"><i class="lv-lamp"></i><span id="lv-age">연결 중</span></div>'
        '<div class="lv-run" id="lv-run"><div class="lv-track" id="lv-track"></div></div></div>')


def build_page(name, css, js):
    src = read(os.path.join(ROOT, name))
    m = NAV_RE.search(src)
    if not m:
        raise ValueError("원본 메뉴 블록을 찾지 못함")
    nav = nav_html(m.group(1), name)
    out = src[:m.start()] + src[m.end():]                                   # 머리글 안의 옛 메뉴는 뺀다
    out = re.sub(r'(href|src)="\.\./', r'\1="../../', out)                   # 폴더가 한 단계 깊어졌으니 바깥 링크도 한 단계 더
    if "<html" not in out or "</head>" not in out or "<body>" not in out or "</body>" not in out:
        raise ValueError("문서 뼈대가 예상과 다름")
    out = out.replace("<html", '<html class="lv"', 1)
    head = (f'\n<!-- 자동 생성: scripts/build_live.py 가 ../{name}(원본)에 전광판 스킨을 입혀 만든 파일. 직접 고치지 말고 원본이나 live/live.css · live/live.js 를 고칠 것. -->\n'
            '<meta name="theme-color" content="#07080a">\n'
            '<link rel="preload" href="fonts/oxanium.woff" as="font" type="font/woff" crossorigin>\n'
            '<link rel="preload" href="fonts/doto-led.woff" as="font" type="font/woff" crossorigin>\n' + SHIM + "\n")
    i = out.index(">", out.index("<meta charset")) + 1
    out = out[:i] + head + out[i:]
    out = out.replace("</head>", f'<style id="lv-css">\n{css}\n</style>\n</head>', 1)
    out = out.replace("<body>", f'<body>\n{TAPE}\n{nav}\n<script id="lv-js">\n{js}\n</script>', 1)
    foot = (f'<footer class="lv-foot"><span>숫자와 신호는 기존 화면과 같은 계산을 그대로 씁니다.</span>'
            f'<a href="../{name}">기존 화면으로 보기</a></footer>\n')
    k = out.rindex("</body>")
    return out[:k] + foot + out[k:]


# ── 전광판 띠에 흐르는 시세: 각 페이지가 읽는 것과 같은 자료 파일에서 마지막 값만 뽑는다 ──
def load(name):
    try:
        return json.loads(read(os.path.join(ROOT, name)))
    except Exception as e:                                                   # 자료가 아직 없거나 깨졌으면 그 항목만 건너뜀
        print("  ticker: skip", name, type(e).__name__)
        return None


def js_round(x):
    return int(math.floor(x + 0.5))                                          # JS toFixed(0) 과 같은 반올림(양수)


def ticker():
    items, stamps = [], []

    def px(key, href, rows):                                                 # rows = [[ts, o, h, l, c], …] 일봉
        if rows and len(rows) >= 2 and rows[-1][4] and rows[-2][4]:
            c, p = rows[-1][4], rows[-2][4]
            items.append({"k": key, "p": round(c, 2), "c": round((c / p - 1) * 100, 2), "href": href})

    def stamp(d):
        try:
            stamps.append(datetime.fromisoformat(d["updated"]).timestamp())
        except Exception:
            pass

    t40 = load("tq40.json")
    if t40 and t40.get("bar_date"):
        mm, dd = t40["bar_date"][5:7], t40["bar_date"][8:10]
        items.append({"plate": f"{int(mm)}/{int(dd)} " + ("종가" if t40.get("bar_final") else "장중"), "href": "spband.html"})
        sp = t40.get("spx") or []
        if len(sp) >= 2 and sp[-1] and sp[-2]:
            items.append({"k": "S&P500", "p": round(sp[-1], 2), "c": round((sp[-1] / sp[-2] - 1) * 100, 2), "href": "spband.html"})
        if t40.get("ts"):
            stamps.append(float(t40["ts"]))
    tq = load("tqqq_data.json")
    if tq:
        stamp(tq); px("QQQ", "ndx.html", tq["ohlc"].get("QQQ_1d")); px("TQQQ", "analysis.html", tq["ohlc"].get("TQQQ_1d"))   # QQQ 화면은 없앴다 → 같은 지수를 다루는 NDX 화면으로
    so = load("soxl_data.json")
    if so:
        stamp(so); px("SOXL", "soxl.html", so["ohlc"].get("SOXL_1d"))
    ms = load("mstr_data.json")
    if ms:
        stamp(ms); px("MSTR", "mstr.html", ms["ohlc"].get("MSTR_1d"))
    bt = load("btc_data.json")
    if bt:
        stamp(bt); px("BTC", "btc.html", bt["ohlc"].get("BTC_1d"))
    j = load("tq.json")                                                      # 공탐: fg.html 과 같은 값·같은 색 기준
    fg = (j or {}).get("fg") or {}
    if fg.get("score") is not None:
        s = fg["score"]
        kr = {"extreme fear": "극단적 공포", "fear": "공포", "neutral": "중립", "greed": "탐욕", "extreme greed": "극단적 탐욕"}.get(fg.get("rating"), fg.get("rating") or "")
        col = "#f23645" if s < 25 else "#f0a030" if s < 45 else "#c9cfd8" if s < 55 else "#8be37a" if s < 75 else "#5ad445"
        items.append({"plate": "공탐", "v": js_round(s), "z": kr, "col": col, "href": "fg.html"})
    cf = load("cfg_hist.json")                                               # 가상자산 공탐: cfg.html 과 같은 값·같은 기준
    if cf and cf.get("v"):
        now = cf.get("now") or {}
        v = now["v"] if now.get("v") is not None else cf["v"][-1]
        kr = "극단적 공포" if v < 20 else "공포" if v < 40 else "중립" if v < 60 else "탐욕" if v < 80 else "극단적 탐욕"
        col = "#f23645" if v < 20 else "#f0a030" if v < 40 else "#c9cfd8" if v < 60 else "#8be37a" if v < 80 else "#5ad445"
        items.append({"plate": "가상자산 공탐", "v": v, "z": kr, "col": col, "href": "cfg.html"})
    ts = max(stamps) if stamps else time.time()
    return {"ts": int(ts * 1000), "updated": datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="minutes"), "items": items}


def main():
    os.makedirs(LIVE, exist_ok=True)
    css, js = read(os.path.join(LIVE, "live.css")).strip(), read(os.path.join(LIVE, "live.js")).strip()
    if "</style" in css.lower() or "</script" in js.lower():
        raise SystemExit("live.css / live.js 안에 닫는 태그 문자열이 있으면 안 됩니다")
    made = changed = 0
    for path in sorted(glob.glob(os.path.join(ROOT, "*.html"))):
        name = os.path.basename(path)
        try:
            text = read(path) if name == "index.html" else build_page(name, css, js)   # index 는 '이동' 쪽이라 그대로 복사
            changed += write_if_changed(os.path.join(LIVE, name), text); made += 1
        except Exception as e:
            print("  SKIP", name, "—", e)
    keep = {os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "*.html"))}
    for path in glob.glob(os.path.join(LIVE, "*.html")):                     # 원본이 사라진 쪽은 live 에서도 지운다
        if os.path.basename(path) not in keep:
            os.remove(path); print("  removed", os.path.basename(path))
    t = ticker()
    if t["items"]:
        write_if_changed(os.path.join(LIVE, "ticker.json"), json.dumps(t, ensure_ascii=False, separators=(",", ":")))
    print(f"live: {made}쪽 (바뀐 쪽 {changed}) · 띠 {len(t['items'])}칸 · {t['updated']}")


if __name__ == "__main__":
    main()
