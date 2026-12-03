"""
로컬 검증 스크립트 (개발용)
- python3 -m http.server 로 사이트를 띄우고
- headless Chromium(Playwright)에서 탭 전환·계산 정확도·모바일 뷰포트·다크모드를 확인
- screenshots/ 에 스크린샷 저장

실행:
  PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
  LD_LIBRARY_PATH=/workspace/.cache/libs/usr/lib/x86_64-linux-gnu \
  python3 scripts/verify_ui.py
"""
import os
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8765
BASE = f"http://127.0.0.1:{PORT}/"
SHOTS = os.path.join(ROOT, "screenshots")
os.makedirs(SHOTS, exist_ok=True)

server = subprocess.Popen(
    [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
    cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)
for _ in range(30):
    try:
        urllib.request.urlopen(BASE, timeout=1)
        break
    except Exception:
        time.sleep(0.3)

errors = []
results = []

def check(name, actual, expected):
    norm = lambda v: str(v).replace("\u00a0", " ").strip()
    ok = norm(actual) == norm(expected)
    results.append((ok, name, actual, expected))
    return ok

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 1000}, device_scale_factor=1)
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.goto(BASE, wait_until="networkidle")

        check("title", page.title(), "내집마련·지원금 계산기 | 청약 가점 84점·대출 한도·월세 세액공제·고향사랑기부 한 번에")
        check("h1", page.inner_text("h1").replace("\n", " "), "내 집, 얼마가 필요할까?")

        # ---- 청약 가점: 기본값 ----
        check("score default", page.inner_text("#scoreTotal"), "20")
        page.screenshot(path=os.path.join(SHOTS, "01-desktop-top.png"))

        el = page.query_selector("#score-calc")
        el.screenshot(path=os.path.join(SHOTS, "02-score-default.png"))

        # ---- 청약 가점: 만점 ----
        page.fill("#noHomeYears", "15")
        page.fill("#noHomeMonths", "0")
        page.select_option("#familyCount", "6")
        page.fill("#acctYears", "15")
        page.dispatch_event("#acctYears", "input")
        page.wait_for_timeout(150)
        check("score max", page.inner_text("#scoreTotal"), "84")
        el.screenshot(path=os.path.join(SHOTS, "03-score-max.png"))

        # ---- 청약 가점: 배우자 합산 ----
        page.click(".advanced summary")
        page.fill("#noHomeYears", "4")
        page.fill("#acctYears", "3")
        page.fill("#spouseYears", "3")
        page.dispatch_event("#spouseYears", "input")
        page.wait_for_timeout(150)
        # 무주택 4년=10, 부양 6명=35, 통장 3년=5 + 배우자 3점 = 8 → 53
        check("score spouse", page.inner_text("#scoreTotal"), "53")

        # ---- 자금 계산기: 기본값 ----
        money = page.query_selector("#money-calc")
        page.click('button[data-reset="money"]')
        page.wait_for_timeout(200)
        check("money bank limit", page.inner_text("#loanLimit"), "4억 1,892만 원")
        check("money ltv", page.inner_text("#tLtv"), "70% (수도권 비규제 · 생애최초)")
        check("money total", page.inner_text("#tTotal"), "6억 1,080만 원")
        check("money need loan", page.inner_text("#tLoanNeed"), "4억 9,080만 원")
        check("money gap has shortage", "부족" in page.inner_text("#gapBox"), True)
        money.screenshot(path=os.path.join(SHOTS, "04-money-default.png"))

        # ---- 자금 계산기: 규제지역 + 신생아 특례 ----
        page.select_option("#region", "regulated")
        page.check("#newborn")
        page.fill("#price", "50000")
        page.dispatch_event("#price", "input")
        page.fill("#income", "5000")
        page.dispatch_event("#income", "input")
        page.wait_for_timeout(200)
        check("money regulated ltv", page.inner_text("#tLtv"), "70% (규제지역 · 생애최초)")
        policy_text = page.inner_text("#policyGrid")
        check("newborn eligible", "신생아 특례 디딤돌" in policy_text and policy_text.count("조건 충족") >= 1, True)
        money.screenshot(path=os.path.join(SHOTS, "05-money-regulated.png"))

        # ---- 탭2 ----
        page.click("#tab-benefit")
        page.wait_for_timeout(250)
        check("tab2 visible", page.is_visible("#panel-benefit"), True)
        check("tab1 hidden", page.is_hidden("#panel-home"), True)
        check("rent credit", page.inner_text("#rentCredit"), "122만 원")
        check("rent base", page.inner_text("#rentBase"), "720만 원")
        check("gohyang net", page.inner_text("#giftNet"), "+30,000원")
        page.fill("#donation", "20")
        page.dispatch_event("#donation", "input")
        page.wait_for_timeout(150)
        check("gohyang 20 net", page.inner_text("#giftNet"), "+4,000원")
        page.screenshot(path=os.path.join(SHOTS, "06-benefit-tab.png"))

        # ---- 지원금 필터 ----
        check("cards total", page.eval_on_selector_all(".benefit-card:not([hidden])", "els => els.length"), 12)
        page.click('.chip[data-tag="senior"]')
        page.wait_for_timeout(100)
        check("filter senior", page.eval_on_selector_all(".benefit-card:not([hidden])", "els => els.length"), 2)
        page.click('.chip[data-tag="senior"]')
        page.wait_for_timeout(100)
        check("filter reset", page.eval_on_selector_all(".benefit-card:not([hidden])", "els => els.length"), 12)

        # ---- 다크 모드 ----
        page.click("#tab-home")
        page.click("#themeToggle")
        page.wait_for_timeout(200)
        check("theme dark", page.get_attribute("html", "data-theme"), "dark")
        page.screenshot(path=os.path.join(SHOTS, "07-dark.png"), full_page=False)
        page.query_selector(".hero").screenshot(path=os.path.join(SHOTS, "08-dark-hero.png"))
        page.click("#themeToggle")

        # ---- 모바일 ----
        mob = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        mob.on("pageerror", lambda e: errors.append(f"mobile pageerror: {e}"))
        mob.goto(BASE, wait_until="networkidle")
        mob.screenshot(path=os.path.join(SHOTS, "09-mobile-top.png"))
        mob.query_selector("#score-calc").screenshot(path=os.path.join(SHOTS, "10-mobile-score.png"))
        mob.query_selector("#money-calc").screenshot(path=os.path.join(SHOTS, "11-mobile-money.png"))
        mob.click("#tab-benefit")
        mob.wait_for_timeout(250)
        mob.screenshot(path=os.path.join(SHOTS, "12-mobile-benefit.png"))
        # 가로 스크롤 발생 여부
        overflow = mob.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check("mobile no h-scroll", overflow <= 1, True)
        check("mobile rent credit", mob.inner_text("#rentCredit"), "122만 원")

        # ---- FAQ / 출처 ----
        page.click("#tab-home")
        page.query_selector("#faq").scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        page.screenshot(path=os.path.join(SHOTS, "13-faq.png"))
        check("faq count", page.eval_on_selector_all(".faq details", "els => els.length"), 10)

        browser.close()
finally:
    server.terminate()
    try:
        server.wait(timeout=5)
    except Exception:
        server.kill()

print("\n=== 검증 결과 ===")
failed = 0
for ok, name, actual, expected in results:
    print(("PASS " if ok else "FAIL ") + name + f" | 실제: {actual!r} 기대: {expected!r}")
    if not ok:
        failed += 1
print(f"\n{len(results) - failed}/{len(results)} 통과")
if errors:
    print("\n콘솔 오류/경고:")
    for e in errors[:20]:
        print(" -", e)
else:
    print("\n콘솔 오류 없음")
sys.exit(1 if failed or errors else 0)
