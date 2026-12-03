/* =========================================================
   내집마련·지원금 계산기 — app.js
   모든 계산은 브라우저에서만 이루어집니다.
   ========================================================= */
(function () {
  "use strict";

  /* ---------------- 공통 유틸 ---------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const num = (el, fallback = 0, min = 0, max = Infinity) => {
    if (!el) return fallback;
    let v = parseFloat(String(el.value).replace(/,/g, ""));
    if (!isFinite(v)) v = fallback;
    return Math.min(max, Math.max(min, v));
  };

  // 만원 단위 → "6억 2,000만 원" (숫자와 '원' 사이는 줄바꿈되지 않게 묶음)
  function won(manwon) {
    const v = Math.round(manwon);
    if (!isFinite(v)) return "–";
    if (v === 0) return "0원";
    const eok = Math.floor(v / 10000);
    const rest = v % 10000;
    const parts = [];
    if (eok) parts.push(eok.toLocaleString("ko-KR") + "억");
    if (rest) parts.push(rest.toLocaleString("ko-KR") + "만");
    return parts.join(" ") + "\u00A0원";
  }

  // 원 단위 표시
  const wonRaw = (wonValue) => Math.round(wonValue).toLocaleString("ko-KR") + "원";

  // 원리금균등 월 상환액 (대출액·금리·기간 → 월 납입액)
  function monthlyPayment(principal, annualRate, years) {
    if (principal <= 0) return 0;
    const r = annualRate / 100 / 12;
    const n = years * 12;
    if (r === 0) return principal / n;
    return (principal * r) / (1 - Math.pow(1 + r, -n));
  }

  // 월 납입액·금리·기간 → 대출 가능 원금
  function principalFromPayment(payment, annualRate, years) {
    if (payment <= 0) return 0;
    const r = annualRate / 100 / 12;
    const n = years * 12;
    if (r === 0) return payment * n;
    return (payment * (1 - Math.pow(1 + r, -n))) / r;
  }

  /* ---------------- 테마 ---------------- */
  const themeToggle = $("#themeToggle");
  const themeIcon = $("#themeIcon");

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    if (themeIcon) themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
    if (themeToggle) {
      themeToggle.setAttribute("aria-label", theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환");
    }
  }

  (function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem("mc-theme"); } catch (e) { /* ignore */ }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
  })();

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem("mc-theme", next); } catch (e) { /* ignore */ }
    });
  }

  /* ---------------- 탭 ---------------- */
  const tabButtons = $$(".tab");
  const panels = { home: $("#panel-home"), benefit: $("#panel-benefit") };

  function activateTab(name, scroll) {
    if (!panels[name]) name = "home";
    Object.keys(panels).forEach((key) => {
      const on = key === name;
      panels[key].hidden = !on;
      const btn = $('[data-tab="' + key + '"]');
      if (btn) {
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-selected", on ? "true" : "false");
      }
    });
    try {
      history.replaceState(null, "", name === "benefit" ? "#benefit" : "#home");
    } catch (e) { /* ignore */ }
    if (scroll) {
      const tabs = $(".tabs");
      if (tabs) window.scrollTo({ top: tabs.getBoundingClientRect().top + window.scrollY - 70, behavior: "smooth" });
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tab, false));
  });

  $$("[data-tab-link]").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      activateTab(link.dataset.tabLink, true);
    });
  });

  (function initTabFromHash() {
    const h = (location.hash || "").replace("#", "");
    if (h === "benefit") activateTab("benefit", false);
    else activateTab("home", false);
  })();

  /* =========================================================
     1. 청약 가점 계산기
     ========================================================= */
  const scoreEls = {
    years: $("#noHomeYears"),
    months: $("#noHomeMonths"),
    family: $("#familyCount"),
    acctYears: $("#acctYears"),
    acctMonths: $("#acctMonths"),
    spouseYears: $("#spouseYears"),
    spouseMonths: $("#spouseMonths"),
    total: $("#scoreTotal"),
    ring: $("#scoreRing"),
    verdict: $("#scoreVerdict"),
    sNoHome: $("#sNoHome"),
    sFamily: $("#sFamily"),
    sAcct: $("#sAcct"),
    bNoHome: $("#bNoHome"),
    bFamily: $("#bFamily"),
    bAcct: $("#bAcct"),
  };

  const scoreNoHome = (m) => (m <= 0 ? 0 : m < 12 ? 2 : Math.min(32, 2 + 2 * Math.floor(m / 12)));
  const scoreAcct = (m) => (m < 6 ? 1 : m < 12 ? 2 : Math.min(17, 2 + Math.floor(m / 12)));
  function scoreSpouse(m) {
    if (m <= 0) return 0;
    const half = m / 2;
    if (half < 6) return 1;
    if (half < 12) return 2;
    return 3;
  }
  const scoreFamily = (n) => Math.min(35, 5 + 5 * n);

  let lastScore = null;

  function calcScore() {
    if (!scoreEls.total) return;
    const noHomeMonths = num(scoreEls.years, 0, 0, 40) * 12 + num(scoreEls.months, 0, 0, 11);
    const acctMonths = num(scoreEls.acctYears, 0, 0, 40) * 12 + num(scoreEls.acctMonths, 0, 0, 11);
    const spouseMonths = num(scoreEls.spouseYears, 0, 0, 40) * 12 + num(scoreEls.spouseMonths, 0, 0, 11);
    const family = num(scoreEls.family, 0, 0, 6);

    const sNoHome = scoreNoHome(noHomeMonths);
    const sFamily = scoreFamily(family);
    const baseAcct = scoreAcct(acctMonths);
    const sAcct = Math.min(17, baseAcct + scoreSpouse(spouseMonths));
    const total = sNoHome + sFamily + sAcct;

    scoreEls.total.textContent = total;
    scoreEls.ring.style.setProperty("--pct", ((total / 84) * 100).toFixed(1));

    scoreEls.sNoHome.innerHTML = sNoHome + '<span> / 32</span>';
    scoreEls.sFamily.innerHTML = sFamily + '<span> / 35</span>';
    scoreEls.sAcct.innerHTML = sAcct + '<span> / 17</span>';
    scoreEls.bNoHome.style.width = (sNoHome / 32) * 100 + "%";
    scoreEls.bFamily.style.width = (sFamily / 35) * 100 + "%";
    scoreEls.bAcct.style.width = (sAcct / 17) * 100 + "%";

    let verdict;
    if (total >= 60) verdict = "서울 인기 단지도 노려볼 수 있는 상위권 점수입니다.";
    else if (total >= 50) verdict = "수도권 주요 단지에서 충분히 경쟁력이 있습니다.";
    else if (total >= 40) verdict = "수도권 외곽·지방 단지에서 유리한 점수입니다.";
    else if (total >= 30) verdict = "가점보다 특별공급·추첨제를 함께 노려보세요.";
    else verdict = "특별공급(신혼·생애최초)과 추첨제 전략이 현실적입니다.";
    scoreEls.verdict.textContent = verdict;

    const note = spouseMonths > 0 ? " (배우자 통장 " + scoreSpouse(spouseMonths) + "점 합산)" : "";
    lastScore = {
      total,
      noHome: sNoHome,
      family: sFamily,
      acct: sAcct,
      verdict,
      note,
      years: Math.floor(noHomeMonths / 12),
      months: noHomeMonths % 12,
    };
  }

  ["#noHomeYears", "#noHomeMonths", "#familyCount", "#acctYears", "#acctMonths", "#spouseYears", "#spouseMonths"].forEach((sel) => {
    const el = $(sel);
    if (el) {
      el.addEventListener("input", calcScore);
      el.addEventListener("change", calcScore);
    }
  });

  /* =========================================================
     2. 내집마련 자금·대출 계산기
     ========================================================= */
  const money = {
    price: $("#price"),
    priceRange: $("#priceRange"),
    priceHelp: $("#priceHelp"),
    cash: $("#cash"),
    region: $("#region"),
    income: $("#income"),
    firstTime: $("#firstTime"),
    newlyWed: $("#newlyWed"),
    hasChild: $("#hasChild"),
    multiChild: $("#multiChild"),
    newborn: $("#newborn"),
    rate: $("#rate"),
    rateLabel: $("#rateLabel"),
    term: $("#term"),
    downPct: $("#downPct"),
    midPct: $("#midPct"),
  };

  const moneyOut = {
    needCash: $("#needCash"),
    needCashSub: $("#needCashSub"),
    loanLimit: $("#loanLimit"),
    loanLimitSub: $("#loanLimitSub"),
    monthly: $("#monthly"),
    monthlySub: $("#monthlySub"),
    gap: $("#gapBox"),
    tPrice: $("#tPrice"),
    tDown: $("#tDown"),
    tDownPct: $("#tDownPct"),
    tMid: $("#tMid"),
    tMidPct: $("#tMidPct"),
    tRest: $("#tRest"),
    tCost: $("#tCost"),
    tTotal: $("#tTotal"),
    tCash: $("#tCash"),
    tLoanNeed: $("#tLoanNeed"),
    tLtv: $("#tLtv"),
    tLtvAmt: $("#tLtvAmt"),
    tCap: $("#tCap"),
    tBank: $("#tBank"),
    tDsr: $("#tDsr"),
    taxNote: $("#taxNote"),
    policyGrid: $("#policyGrid"),
  };

  const LTV_LABEL = { regulated: "규제지역", metro: "수도권 비규제", local: "지방 비규제" };

  function ltvFor(region, firstTime) {
    if (firstTime) return region === "local" ? 0.8 : 0.7;
    return region === "regulated" ? 0.4 : 0.7;
  }

  // 수도권·규제지역 주택가격별 금액 상한 (만원)
  function priceCap(region, price, firstTime) {
    if (region === "local") return firstTime ? 60000 : Infinity;
    if (price <= 150000) return 60000;
    if (price <= 250000) return 40000;
    return 20000;
  }

  function deedTaxRate(price) {
    if (price <= 60000) return 0.01;
    if (price <= 90000) return 0.02;
    return 0.03;
  }

  // 정책대출 금리표(30년 기준, 만원 소득 구간)
  const DIP_RATE = { // 디딤돌: [10,15,20,30년] × 소득구간(2천/4천/7천/8.5천)
    10: [2.85, 3.20, 3.55, 3.90],
    15: [2.95, 3.30, 3.65, 4.00],
    20: [3.05, 3.40, 3.75, 4.10],
    30: [3.10, 3.45, 3.80, 4.15],
  };
  const NEWBORN_RATE = [2.05, 2.40, 2.65, 2.90, 3.20, 3.50]; // 2천/4천/6천/8.5천/1억/1.3억
  const BOGUM_RATE = { 10: 5.0, 15: 5.1, 20: 5.15, 30: 5.2, 40: 5.25, 50: 5.3 };

  function pickTerm(table, term) {
    const keys = [10, 15, 20, 30];
    let best = 30;
    keys.forEach((k) => { if (Math.abs(k - term) <= Math.abs(best - term)) best = k; });
    return table[best] || table[30];
  }

  function policyProducts(o) {
    const list = [];
    const years = o.term;

    /* --- 내집마련 디딤돌 --- */
    {
      const incomeLimit = o.newlyWed ? 8500 : (o.firstTime || o.multiChild ? 7000 : 6000);
      const priceLimit = o.newlyWed || o.multiChild ? 60000 : 50000;
      const limit = o.newlyWed || o.multiChild ? 32000 : o.firstTime ? 24000 : 20000;
      const ltv = o.firstTime ? (o.region === "local" ? 0.8 : 0.7) : 0.7;
      const rateTable = pickTerm(DIP_RATE, years);
      const bracket = o.income <= 2000 ? 0 : o.income <= 4000 ? 1 : o.income <= 7000 ? 2 : 3;
      const rate = rateTable[bracket];
      const reasons = [];
      if (o.income > incomeLimit) reasons.push("부부합산 소득 " + won(incomeLimit) + " 이하 조건");
      if (o.price > priceLimit) reasons.push("주택가격 " + won(priceLimit) + " 이하 조건");
      const ok = reasons.length === 0;
      const dtiCap = principalFromPayment((o.income / 12) * 0.6, rate, years);
      const amount = ok ? Math.max(0, Math.min(limit, o.price * ltv, dtiCap)) : 0;
      list.push({
        key: "didimdol",
        name: "내집마련 디딤돌",
        ok,
        rate,
        amount,
        limit,
        note: ok
          ? "한도 " + won(limit) + " · LTV " + Math.round(ltv * 100) + "% · 금리 연 " + rate.toFixed(2) + "%"
          : reasons.join(" / "),
        reasons,
      });
    }

    /* --- 신생아 특례 디딤돌 --- */
    {
      const incomeLimit = 13000;
      const priceLimit = 90000;
      const limit = 40000;
      const rate = o.income <= 2000 ? NEWBORN_RATE[0]
        : o.income <= 4000 ? NEWBORN_RATE[1]
        : o.income <= 6000 ? NEWBORN_RATE[2]
        : o.income <= 8500 ? NEWBORN_RATE[3]
        : o.income <= 10000 ? NEWBORN_RATE[4] : NEWBORN_RATE[5];
      const reasons = [];
      if (!o.newborn) reasons.push("대출 접수일 기준 2년 내 출산·입양");
      if (o.income > incomeLimit) reasons.push("부부합산 소득 " + won(incomeLimit) + " 이하(맞벌이 2억)");
      if (o.price > priceLimit) reasons.push("주택가격 " + won(priceLimit) + " 이하");
      const ok = reasons.length === 0;
      const ltv = o.firstTime ? (o.region === "local" ? 0.8 : 0.7) : 0.7;
      const dtiCap = principalFromPayment((o.income / 12) * 0.6, rate, years);
      const amount = ok ? Math.max(0, Math.min(limit, o.price * ltv, dtiCap)) : 0;
      list.push({
        key: "newborn",
        name: "신생아 특례 디딤돌",
        ok,
        rate,
        amount,
        limit,
        note: ok
          ? "한도 " + won(limit) + " · 금리 연 " + rate.toFixed(2) + "% (특례 5년)"
          : reasons.join(" / "),
        reasons,
      });
    }

    /* --- 보금자리론 --- */
    {
      const incomeLimit = o.multiChild ? 10000 : o.hasChild ? 9000 : o.newlyWed ? 8500 : 7000;
      const limit = o.firstTime ? 42000 : 36000;
      const rate = BOGUM_RATE[Math.min(50, Math.max(10, years))] || 5.2;
      const reasons = [];
      if (o.income > incomeLimit) reasons.push("부부합산 소득 " + won(incomeLimit) + " 이하");
      if (o.price > 60000) reasons.push("담보주택 6억 원 이하");
      const ok = reasons.length === 0;
      const ltv = o.firstTime ? (o.region === "local" ? 0.8 : 0.7) : 0.7;
      const dtiCap = principalFromPayment((o.income / 12) * 0.5, rate, years);
      const amount = ok ? Math.max(0, Math.min(limit, o.price * ltv, dtiCap)) : 0;
      list.push({
        key: "bogum",
        name: "보금자리론",
        ok,
        rate,
        amount,
        limit,
        note: ok
          ? "한도 " + won(limit) + " · 고정금리 연 " + rate.toFixed(2) + "%"
          : reasons.join(" / "),
        reasons,
      });
    }

    return list;
  }

  let lastMoney = null;

  function calcMoney() {
    if (!moneyOut.tPrice) return;

    const price = num(money.price, 60000, 1000, 400000);
    const cash = num(money.cash, 0, 0, 400000);
    const region = money.region.value;
    const income = num(money.income, 0, 0, 30000);
    const firstTime = money.firstTime.checked;
    const newlyWed = money.newlyWed.checked;
    const multiChild = money.multiChild.checked;
    const newborn = money.newborn.checked;
    const rate = num(money.rate, 4, 1, 10);
    const term = parseInt(money.term.value, 10) || 30;
    const downPct = parseInt(money.downPct.value, 10);
    const midPct = parseInt(money.midPct.value, 10);

    if (money.newborn.checked && !money.hasChild.checked) money.hasChild.checked = true;
    const hasChildFinal = money.hasChild.checked;

    if (money.priceHelp) money.priceHelp.textContent = won(price);
    if (money.rateLabel) money.rateLabel.textContent = rate.toFixed(1) + "%";
    if (money.priceRange && document.activeElement !== money.priceRange) {
      money.priceRange.value = Math.min(200000, Math.max(10000, price));
    }

    const ltv = ltvFor(region, firstTime);
    const cap = priceCap(region, price, firstTime);
    const ltvAmount = price * ltv;
    const bankLimit = Math.min(ltvAmount, cap);

    const taxRate = deedTaxRate(price);
    const tax = price * taxRate;
    const etc = price * 0.008; // 중개보수·법무·인지세 등 추정
    const cost = tax + etc;

    const down = price * (downPct / 100);
    const mid = price * (midPct / 100);
    const rest = price - down - mid;
    const totalNeed = price + cost;

    const loanNeed = Math.max(0, totalNeed - cash);
    const dsrLimit = income > 0 ? principalFromPayment((income / 12) * 0.4, rate, term) : Infinity;
    const effectiveBankLimit = Math.min(bankLimit, dsrLimit);
    const usedBank = Math.min(loanNeed, effectiveBankLimit);
    const needCash = totalNeed - usedBank;

    /* 정책대출 */
    const products = policyProducts({
      region, price, income, firstTime, newlyWed, hasChild: hasChildFinal, multiChild, newborn, term,
    });
    const usable = products.filter((p) => p.ok && p.amount > 0).sort((a, b) => a.rate - b.rate);
    // 정책대출이 은행 금리보다 쌀 때만 추천 구성에 넣는다.
    const best = usable.find((p) => p.rate < rate) || null;
    const cheaperPolicy = usable.find((p) => p.rate >= rate) || null;

    let policyAmount = 0;
    let bankAmount = 0;
    let monthly = 0;

    if (best) {
      policyAmount = Math.min(best.amount, Math.min(loanNeed, effectiveBankLimit));
      const remainingNeed = Math.max(0, Math.min(loanNeed, effectiveBankLimit) - policyAmount);
      bankAmount = Math.min(remainingNeed, Math.max(0, effectiveBankLimit - policyAmount));
      monthly = monthlyPayment(policyAmount, best.rate, term) + monthlyPayment(bankAmount, rate, term);
    } else {
      bankAmount = Math.min(loanNeed, effectiveBankLimit);
      monthly = monthlyPayment(bankAmount, rate, term);
    }
    const financed = policyAmount + bankAmount;
    const unfinanced = Math.max(0, loanNeed - financed);

    /* ---- 요약 카드 ---- */
    moneyOut.needCash.textContent = won(totalNeed - financed);
    moneyOut.needCashSub.textContent = "총 필요자금 " + won(totalNeed) + " − 대출 " + won(financed);
    moneyOut.loanLimit.textContent = won(effectiveBankLimit);
    moneyOut.loanLimitSub.textContent = "LTV " + Math.round(ltv * 100) + "%" + (isFinite(dsrLimit) && dsrLimit < bankLimit ? " · DSR 반영" : " · " + LTV_LABEL[region]);
    moneyOut.monthly.textContent = won(monthly);
    moneyOut.monthlySub.textContent = "원리금균등 · " + term + "년" + (policyAmount > 0 ? " · 정책대출 포함" : "");

    /* ---- 안내 박스 ---- */
    const gap = moneyOut.gap;
    gap.classList.remove("is-warn");
    let gapHtml = "";
    if (unfinanced > 0) {
      gap.classList.add("is-warn");
      gapHtml = "<b>" + won(unfinanced) + "이 부족합니다.</b> 대출 한도(LTV·금액 상한) 안에서 살 수 있는 금액은 약 <b>"
        + won(Math.min(price, financed + cash - cost)) + "</b>입니다. 매매가를 낮추거나 자기자본을 더 준비하세요.";
    } else if (monthly > (income / 12) * 0.4 && income > 0) {
      gap.classList.add("is-warn");
      gapHtml = "월 상환액이 <b>연소득의 40%(DSR)</b>를 넘습니다. 은행 심사에서 한도가 줄어들 수 있어요. 기간을 늘리거나 매매가를 조정해 보세요.";
    } else {
      gapHtml = "대출 한도 안에서 자금 계획이 가능합니다. 남는 현금은 <b>" + won(Math.max(0, cash - (totalNeed - financed))) + "</b>입니다.";
    }
    if (policyAmount > 0 && best) {
      gapHtml += "<br><span style='font-weight:600'>추천 구성: " + best.name + " " + won(policyAmount)
        + " (연 " + best.rate.toFixed(2) + "%)";
      if (bankAmount > 0) gapHtml += " + 은행 주담대 " + won(bankAmount) + " (연 " + rate.toFixed(1) + "%)";
      gapHtml += "</span>";
    } else if (bankAmount > 0) {
      if (cheaperPolicy) {
        gapHtml += "<br><span style='font-weight:600'>" + cheaperPolicy.name + " 조건은 되지만 금리(연 " + cheaperPolicy.rate.toFixed(2)
          + "%)가 은행(연 " + rate.toFixed(1) + "%)보다 높아 은행 주담대 " + won(bankAmount) + " 기준으로 계산했어요.</span>";
      } else {
        gapHtml += "<br><span style='font-weight:600'>정책대출 조건을 충족하지 않아 은행 주담대 " + won(bankAmount) + " (연 " + rate.toFixed(1) + "%) 기준으로 계산했어요.</span>";
      }
    }
    gap.innerHTML = gapHtml;

    /* ---- 자금 흐름 표 ---- */
    moneyOut.tPrice.textContent = won(price);
    moneyOut.tDownPct.textContent = "(" + downPct + "%)";
    moneyOut.tMidPct.textContent = "(" + midPct + "%)";
    moneyOut.tDown.textContent = won(down);
    moneyOut.tMid.textContent = midPct > 0 ? won(mid) : "–";
    moneyOut.tRest.textContent = won(rest);
    moneyOut.tCost.textContent = won(cost);
    moneyOut.tTotal.textContent = won(totalNeed);
    moneyOut.tCash.textContent = won(cash);
    moneyOut.tLoanNeed.textContent = won(loanNeed);
    moneyOut.taxNote.textContent = "취득세 " + (taxRate * 100).toFixed(0) + "%(" + won(tax) + ") + 중개·법무 등 약 0.8%(" + won(etc) + ")로 추정했습니다.";

    /* ---- 대출 표 ---- */
    moneyOut.tLtv.textContent = Math.round(ltv * 100) + "% (" + LTV_LABEL[region] + (firstTime ? " · 생애최초" : "") + ")";
    moneyOut.tLtvAmt.textContent = won(ltvAmount);
    moneyOut.tCap.textContent = isFinite(cap) ? won(cap) : "해당 없음";
    moneyOut.tBank.textContent = won(bankLimit);
    moneyOut.tDsr.textContent = income > 0 ? won(dsrLimit) : "소득 미입력";

    /* ---- 정책대출 카드 ---- */
    moneyOut.policyGrid.innerHTML = products.map((p) => {
      const stateClass = p.ok ? "ok" : "no";
      const stateText = p.ok ? "조건 충족" : "조건 미충족";
      const amountLine = p.ok
        ? '<p class="policy-amt">예상 한도 ' + won(p.amount) + ' · 금리 연 ' + p.rate.toFixed(2) + '%</p>'
        : "";
      return '<div class="policy">'
        + '<div class="policy-top"><span class="policy-name">' + p.name + '</span>'
        + '<span class="policy-state ' + stateClass + '">' + stateText + '</span></div>'
        + '<ul class="policy-list">'
        + (p.ok ? "<li>" + p.note + "</li>" : p.reasons.map((r) => '<li class="bad">' + r + "</li>").join(""))
        + "</ul>"
        + amountLine
        + "</div>";
    }).join("");

    lastMoney = {
      price, cash, region, income, firstTime, newlyWed, hasChild: hasChildFinal, multiChild, newborn,
      rate, term, downPct, midPct,
      ltv, cap, bankLimit, dsrLimit, tax, etc, cost, down, mid, rest, totalNeed,
      loanNeed, financed, unfinanced, needCash, monthly, policyAmount, bankAmount, best,
    };
  }

  Object.values(money).forEach((el) => {
    if (!el) return;
    el.addEventListener("input", calcMoney);
    el.addEventListener("change", calcMoney);
  });

  if (money.priceRange && money.price) {
    money.priceRange.addEventListener("input", () => {
      money.price.value = money.priceRange.value;
      calcMoney();
    });
  }

  /* =========================================================
     3. 월세 세액공제
     ========================================================= */
  const rent = {
    salary: $("#salary"),
    rent: $("#rent"),
    rentRange: $("#rentRange"),
    credit: $("#rentCredit"),
    rate: $("#rentRate"),
    rateVal: $("#rentRateVal"),
    year: $("#rentYear"),
    base: $("#rentBase"),
    note: $("#rentNote"),
  };

  let lastRent = null;

  function calcRent() {
    if (!rent.credit) return;
    const salary = num(rent.salary, 4800, 0, 30000);
    const monthly = num(rent.rent, 60, 0, 1000);
    const year = monthly * 12;
    const limit = 1000; // 만원
    let rate = 0;
    let noteText = "";

    if (salary <= 5500) rate = 0.17;
    else if (salary <= 8000) rate = 0.15;

    if (rate === 0) {
      rent.credit.textContent = "대상 아님";
      rent.rate.textContent = "총급여 8,000만 원 초과";
      rent.rateVal.textContent = "–";
      rent.year.textContent = won(year);
      rent.base.textContent = "–";
      rent.note.textContent = "총급여 8,000만 원(종합소득금액 7,000만 원)을 넘으면 월세 세액공제를 받을 수 없습니다. 다만 주택임차차입금 원리금 상환액 공제 등 다른 항목을 확인해 보세요.";
      lastRent = null;
    } else {
      const base = Math.min(year, limit);
      const credit = base * rate;
      rent.credit.textContent = Math.round(credit).toLocaleString("ko-KR") + "만 원";
      rent.rate.textContent = "월세 " + Math.round(monthly) + "만 원 · 공제율 " + Math.round(rate * 100) + "%";
      rent.rateVal.textContent = Math.round(rate * 100) + "%";
      rent.year.textContent = won(year);
      rent.base.textContent = won(base) + (year > limit ? " (한도 적용)" : "");
      rent.note.textContent = year > limit
        ? "연간 월세가 1,000만 원을 넘어 한도까지만 공제됩니다. 실제 환급액은 결정세액에 따라 달라집니다."
        : "연간 월세가 한도(1,000만 원) 안이라 전액 공제 대상입니다. 실제 환급액은 결정세액에 따라 달라집니다.";
      lastRent = { salary, monthly, year, base, rate, credit };
    }

    if (rent.rentRange && document.activeElement !== rent.rentRange) {
      rent.rentRange.value = Math.min(200, Math.max(10, monthly));
    }
  }

  [rent.salary, rent.rent].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", calcRent);
    el.addEventListener("change", calcRent);
  });
  if (rent.rentRange) {
    rent.rentRange.addEventListener("input", () => {
      rent.rent.value = rent.rentRange.value;
      calcRent();
    });
  }

  /* =========================================================
     4. 고향사랑기부제
     ========================================================= */
  const goh = {
    donation: $("#donation"),
    net: $("#giftNet"),
    netSub: $("#giftNetSub"),
    tax: $("#giftTax"),
    t1: $("#giftT1"),
    t2: $("#giftT2"),
    t3: $("#giftT3"),
    gift: $("#giftGift"),
    cost: $("#giftCost"),
  };

  let lastGohyang = null;

  function calcGohyang() {
    if (!goh.net) return;
    let d = num(goh.donation, 10, 0, 2000);
    if (d > 2000) d = 2000;

    const t1 = Math.min(d, 10) * 1.0;
    const t2 = Math.max(0, Math.min(d, 20) - 10) * 0.44;
    const t3 = Math.max(0, d - 20) * 0.165;
    const tax = t1 + t2 + t3;
    const gift = d * 0.3;
    const net = tax + gift - d;

    goh.net.textContent = (net >= 0 ? "+" : "−") + Math.abs(Math.round(net * 10000)).toLocaleString("ko-KR") + "원";
    goh.netSub.textContent = net >= 0
      ? "기부 " + won(d) + "보다 " + Math.round(net * 10000).toLocaleString("ko-KR") + "원 더 받습니다"
      : "기부 " + won(d) + " 대비 " + Math.abs(Math.round(net * 10000)).toLocaleString("ko-KR") + "원 부담";
    goh.tax.textContent = wonRaw(tax * 10000);
    goh.t1.textContent = wonRaw(t1 * 10000);
    goh.t2.textContent = wonRaw(t2 * 10000);
    goh.t3.textContent = wonRaw(t3 * 10000);
    goh.gift.textContent = wonRaw(gift * 10000);
    goh.cost.textContent = wonRaw((d - tax) * 10000);

    lastGohyang = { d, t1, t2, t3, tax, gift, net };
  }

  if (goh.donation) {
    goh.donation.addEventListener("input", calcGohyang);
    goh.donation.addEventListener("change", calcGohyang);
  }
  $$("[data-donation]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (goh.donation) {
        goh.donation.value = btn.dataset.donation;
        calcGohyang();
      }
    });
  });

  /* =========================================================
     5. 지원금 필터
     ========================================================= */
  const chipWrap = $("#benefitFilters");
  const benefitCards = $$(".benefit-card");
  const filterStatus = $("#filterStatus");
  const filterEmpty = $("#filterEmpty");

  function applyFilters() {
    if (!chipWrap) return;
    const on = $$(".chip.is-on", chipWrap).map((c) => c.dataset.tag);
    let shown = 0;
    benefitCards.forEach((card) => {
      const tags = (card.dataset.tags || "").split(/\s+/);
      const match = on.length === 0 || tags.includes("all") || on.some((t) => tags.includes(t));
      card.hidden = !match;
      if (match) shown++;
    });
    if (filterStatus) {
      filterStatus.textContent = on.length === 0
        ? "전체 " + shown + "개 지원금을 보여드리고 있습니다."
        : "선택한 조건에 맞는 지원금 " + shown + "개를 보여드리고 있습니다.";
    }
    if (filterEmpty) filterEmpty.hidden = shown > 0;
  }

  if (chipWrap) {
    chipWrap.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      chip.classList.toggle("is-on");
      chip.setAttribute("aria-pressed", chip.classList.contains("is-on") ? "true" : "false");
      applyFilters();
    });
  }

  const resetFilters = $("#resetFilters");
  if (resetFilters) {
    resetFilters.addEventListener("click", () => {
      $$(".chip", chipWrap).forEach((c) => {
        c.classList.remove("is-on");
        c.setAttribute("aria-pressed", "false");
      });
      applyFilters();
    });
  }

  $$("[data-goto]").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const target = link.dataset.goto === "rent" ? "#rent-calc" : "#gohyang-calc";
      const el = $(target);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        const firstInput = el.querySelector("input[type=number]");
        if (firstInput) setTimeout(() => firstInput.focus({ preventScroll: true }), 450);
      }
    });
  });

  /* =========================================================
     6. 결과 복사
     ========================================================= */
  const copyTexts = {
    score() {
      if (!lastScore) return "청약 가점 계산 결과가 없습니다.";
      return [
        "[청약 가점 계산 결과]",
        "총점: " + lastScore.total + " / 84점",
        "- 무주택기간: " + lastScore.noHome + "점 / 32",
        "- 부양가족: " + lastScore.family + "점 / 35",
        "- 청약통장: " + lastScore.acct + "점 / 17" + lastScore.note,
        "해석: " + lastScore.verdict,
        "출처: 내집마련·지원금 계산기",
      ].join("\n");
    },
    money() {
      if (!lastMoney) return "자금 계산 결과가 없습니다.";
      const m = lastMoney;
      const lines = [
        "[내집마련 자금 계산 결과]",
        "매매가: " + won(m.price) + " / 보유 현금: " + won(m.cash),
        "지역: " + LTV_LABEL[m.region] + (m.firstTime ? " · 생애최초" : ""),
        "총 필요자금(부대비용 포함): " + won(m.totalNeed),
        "필요 대출: " + won(m.loanNeed) + " / 가능 대출: " + won(m.financed),
        "적용 LTV: " + Math.round(m.ltv * 100) + "% · 은행 한도: " + won(m.bankLimit),
        "월 예상 상환액: " + won(m.monthly) + " (" + m.term + "년 원리금균등)",
      ];
      if (m.best && m.policyAmount > 0) {
        lines.push("추천 구성: " + m.best.name + " " + won(m.policyAmount) + " (연 " + m.best.rate.toFixed(2) + "%)"
          + (m.bankAmount > 0 ? " + 은행 " + won(m.bankAmount) + " (연 " + m.rate.toFixed(1) + "%)" : ""));
      }
      if (m.unfinanced > 0) lines.push("부족액: " + won(m.unfinanced));
      lines.push("출처: 내집마련·지원금 계산기 (참고용 추정치)");
      return lines.join("\n");
    },
    rent() {
      if (!lastRent) return "월세 세액공제 대상이 아닙니다. (총급여 8,000만 원 초과)";
      const r = lastRent;
      return [
        "[월세 세액공제 계산 결과]",
        "총급여: " + won(r.salary) + " / 월세: " + won(r.monthly),
        "공제율: " + Math.round(r.rate * 100) + "%",
        "공제대상 월세: " + won(r.base),
        "예상 세액공제: " + Math.round(r.credit).toLocaleString("ko-KR") + "만 원",
        "출처: 내집마련·지원금 계산기 (실제 환급액은 결정세액에 따라 달라짐)",
      ].join("\n");
    },
    gohyang() {
      if (!lastGohyang) return "고향사랑기부 계산 결과가 없습니다.";
      const g = lastGohyang;
      return [
        "[고향사랑기부제 혜택 계산 결과]",
        "기부금: " + won(g.d),
        "세액공제: " + wonRaw(g.tax * 10000),
        "- 10만 원까지: " + wonRaw(g.t1 * 10000),
        "- 10~20만 원(44%): " + wonRaw(g.t2 * 10000),
        "- 20만 원 초과(16.5%): " + wonRaw(g.t3 * 10000),
        "답례품(30%): " + wonRaw(g.gift * 10000),
        "실질 혜택: " + wonRaw(g.net * 10000),
        "출처: 내집마련·지원금 계산기",
      ].join("\n");
    },
  };

  $$("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.dataset.copy;
      const text = copyTexts[key] ? copyTexts[key]() : "";
      if (!text) return;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        const original = btn.textContent;
        btn.textContent = "복사했어요 ✓";
        btn.classList.add("is-done");
        setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove("is-done");
        }, 1800);
      } catch (e) {
        btn.textContent = "복사 실패 — 길게 눌러 선택하세요";
      }
    });
  });

  /* =========================================================
     7. 초기화 버튼
     ========================================================= */
  const defaults = {
    score: { "#noHomeYears": 3, "#noHomeMonths": 0, "#familyCount": 0, "#acctYears": 5, "#acctMonths": 0, "#spouseYears": 0, "#spouseMonths": 0 },
    money: {
      "#price": 60000, "#cash": 12000, "#region": "metro", "#income": 6000,
      "#rate": 4, "#term": "30", "#downPct": "10", "#midPct": "60",
    },
    rent: { "#salary": 4800, "#rent": 60 },
    gohyang: { "#donation": 10 },
  };

  $$("[data-reset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.reset;
      const set = defaults[kind];
      if (!set) return;
      Object.entries(set).forEach(([sel, val]) => {
        const el = $(sel);
        if (!el) return;
        if (el.type === "checkbox") el.checked = Boolean(val);
        else el.value = val;
      });
      if (kind === "score") calcScore();
      if (kind === "money") {
        money.firstTime.checked = true;
        money.newlyWed.checked = false;
        money.hasChild.checked = false;
        money.multiChild.checked = false;
        money.newborn.checked = false;
        if (money.priceRange) money.priceRange.value = 60000;
        calcMoney();
      }
      if (kind === "rent") calcRent();
      if (kind === "gohyang") calcGohyang();
    });
  });

  /* =========================================================
     초기 실행
     ========================================================= */
  calcScore();
  calcMoney();
  calcRent();
  calcGohyang();
  applyFilters();
  $$(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));

  // 해시로 계산기 섹션에 바로 진입
  if (location.hash === "#support" || location.hash === "#benefit") {
    activateTab("benefit", false);
  }
})();
