/* EnTech M4 research story. The two charts share a scroll strip, not a scale.
   Manual scenarios inherit the visible window. URL updates are explicit. */
(function (global) {
  "use strict";

  const E = global.M4Engine;
  const DS = E.DS;
  const dates = E.dates;
  const N = E.N;
  const endIdx = N - 1;

  // Live decoded series from shared engine (fixed net_10bp default)
  const ivNav = E.getSeries("iv", "net_10bp");
  const gmvpNav = E.getSeries("gmvp", "net_10bp");
  const tieredNav = E.getSeries("tiered", "net_10bp");
  const ivUW = E.computeUnderwater(ivNav, "iv_net10");
  const gmvpUW = E.computeUnderwater(gmvpNav, "gmvp_net10");

  // Verified dynamic milestones
  const ddStartIdx = E.findDateIndex("2025-07-01");
  const peakIdx = ivUW.peakIdx; // 2025-08-25
  const troughIdx = ivUW.troughIdx; // 2026-06-30
  const m2606 = E.computeMonth(ivNav, "2026-06");
  const m2607 = E.computeMonth(ivNav, "2026-07");
  const julEndIdx = m2607.endIdx; // 2026-07-31
  const peakNav = ivNav[peakIdx];
  const troughNav = ivNav[troughIdx];
  const julNav = ivNav[julEndIdx];
  const endNav = ivNav[endIdx];
  const reqRebound = peakNav / troughNav - 1;

  const ddStopIndices = [peakIdx, troughIdx, julEndIdx, endIdx];
  const ddStopIds = ["dd-peak", "dd-june", "dd-july", "dd-end"];
  const ddStopNames = ["前高", "六月谷底", "七月反弹", "样本末"];
  const ddStopShort = ["前高", "六月", "七月", "样本末"];

  const CHAPTERS = [
    { id: "opening", num: "01", label: "矛盾" },
    { id: "execution", num: "02", label: "执行" },
    { id: "buffer", num: "03", label: "缓冲" },
    { id: "concentration", num: "04", label: "银行" },
    { id: "drawdown", num: "05", label: "回撤" },
    { id: "judgment", num: "06", label: "判断" },
  ];

  const reducedQuery = global.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ease = (u) => {
    const x = clamp(u, 0, 1);
    return x * x * (3 - 2 * x);
  };

  function defaultState() {
    return {
      section: "opening",
      pick: null, // null | "IV" | "GMVP"
      // Chapter 2 Execution
      execManual: false,
      execCap: "3", // "1" | "2" | "3" | "5" | "10"
      execWin: 0, // 0=1d, 1=3d (only authoritative when execManual===true)
      // Chapter 3 Buffer
      rank: 51,
      role: "incumbent",
      activeCaseCode: null,
      // Chapter 4 Concentration
      snapMode: "stocks",
      selectedStockCode: null,
      bankShowGmvp: false,
      bankShowZz: false,
      // Chapter 5 Drawdown
      ddStop: 0,
      ddOvGmvp: false,
      ddOvTiered: false,
    };
  }

  let state = defaultState();
  let callbacks = {
    onStateChange: () => {},
    onOpenResearch: () => {},
    onOpenPresentation: () => {},
    onOpenEvidence: () => {},
  };

  // Cached DOM references (populated once at init to keep rAF super fast!)
  const dom = {};

  // Runtime ephemeral state
  let isActive = false;
  let rafId = 0;
  let lastScrollY = 0;
  let lastHeroP = 0;
  let lastHeroExecKey = "";
  let lastHeroStage = -1;
  let currentChapterId = "opening";
  let isDarkHeader = false;
  let lastProgStr = "";

  // Hero SVG geometry & on-demand scrub
  let heroSvgGeo = null;
  let heroScrubActive = false;
  let heroScrubIdx = endIdx;
  let heroScrollQuietUntil = 0;

  // Drawdown SVG handles & playback state machine
  let ddGeo = null;
  let ddStoryIdx = peakIdx;
  let ddManualIdx = null;
  let ddPaintedIdx = -1;
  let ddPlaying = false;
  let ddPausedIdx = null;
  let ddPlayRaf = 0;
  let ddScrubbing = false;
  let ddActiveStop = 0;
  let ddSettledStop = 0;
  let lastDdBadgeKey = "";
  let ddProgramLockStop = -1;
  let ddProgramLockUntil = 0;

  function clearDdProgramLock() {
    ddProgramLockStop = -1;
    ddProgramLockUntil = 0;
  }

  // =========================================================================
  // PUBLIC STATE, URL & SNAPSHOT CONTRACT
  // =========================================================================
  function getState() {
    return state;
  }

  function getEffectiveExecState(p = lastHeroP) {
    const autoWin = p >= 0.74 ? 1 : 0;
    if (state.execManual) {
      return { cap: state.execCap, win: state.execWin, isManual: true };
    }
    return { cap: "3", win: autoWin, isManual: false };
  }

  function snapshot() {
    return {
      ...state,
      section: currentChapterId,
      ddStop: ddActiveStop,
      scrollY: global.scrollY,
    };
  }

  function restoreSnapshot(snap) {
    if (!snap) return;
    const { scrollY, ...rest } = snap;
    state = { ...defaultState(), ...rest };
    currentChapterId = state.section || "opening";
    ddActiveStop = typeof state.ddStop === "number" ? clamp(state.ddStop, 0, 3) : 1;
    ddManualIdx = null;
    stopDdPlay(false);
    renderAllStaticAndInteractive();
    if (typeof scrollY === "number") {
      global.scrollTo({ top: scrollY, behavior: "auto" });
      lastScrollY = scrollY;
      updateScrollFrame(true);
      requestAnimationFrame(() => {
        global.scrollTo({ top: scrollY, behavior: "auto" });
        lastScrollY = scrollY;
        updateScrollFrame(true);
      });
    } else {
      updateScrollFrame(true);
    }
  }

  function getReturnLabel(snapOverride = null, compact = false) {
    const st = snapOverride || { section: currentChapterId, ddStop: ddActiveStop };
    const ch = CHAPTERS.find((c) => c.id === st.section);
    if (compact) return "← 返回专题";
    if (st.section === "drawdown") {
      return `← 返回专题 · ${ddStopNames[st.ddStop] || "回撤复盘"}`;
    }
    if (ch && ch.id !== "opening") {
      return `← 返回专题 · ${ch.num} ${ch.label}`;
    }
    return "← 返回研究专题";
  }

  function writeParams(p) {
    if (state.pick) p.set("pick", state.pick);
    if (state.execManual) {
      p.set("cap", state.execCap);
      p.set("win", String(state.execWin));
    }
    if (state.rank !== 51) p.set("rank", String(state.rank));
    if (state.role !== "incumbent") p.set("role", state.role);
    if (state.ddOvGmvp || state.ddOvTiered) {
      const ov = [];
      if (state.ddOvGmvp) ov.push("gmvp");
      if (state.ddOvTiered) ov.push("tiered");
      p.set("dov", ov.join(","));
    }
    if (state.section && state.section !== "opening") {
      p.set("sec", state.section);
      if (state.section === "drawdown") {
        p.set("dstop", String(state.ddStop));
      }
    }
  }

  function loadParams(p) {
    state = defaultState();
    const pick = p.get("pick");
    if (pick === "IV" || pick === "GMVP") state.pick = pick;
    const cap = p.get("cap");
    const win = p.get("win");
    if (cap && Object.hasOwn(DS.capacity.stress.iv, cap)) {
      state.execCap = cap;
      state.execManual = true;
    }
    if (win === "0" || win === "1") {
      state.execWin = Number(win);
      state.execManual = true;
    }
    const rank = Number(p.get("rank"));
    if (Number.isInteger(rank) && rank >= 1 && rank <= 90) state.rank = rank;
    const role = p.get("role");
    if (role === "incumbent" || role === "newcomer") state.role = role;
    const dov = (p.get("dov") || "").split(",").filter(Boolean);
    state.ddOvGmvp = dov.includes("gmvp");
    state.ddOvTiered = dov.includes("tiered");
    const sec = p.get("sec");
    if (sec && CHAPTERS.some((c) => c.id === sec)) state.section = sec;
    const dstop = Number(p.get("dstop"));
    if (p.has("dstop") && Number.isInteger(dstop) && dstop >= 0 && dstop <= 3) {
      state.ddStop = dstop;
      ddActiveStop = dstop;
    }
  }

  // =========================================================================
  // HYDRATE VERIFIED REAL DATA INTO DOM
  // =========================================================================
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setHtml(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  function hydrateCopy() {
    const ivP = DS.perf.IV.net_10bp.all;
    const gmP = DS.perf.GMVP.net_10bp.all;
    const annDiffPP = (gmP.ann - ivP.ann) * 100;
    const ddDiffPP = (gmP.dd - ivP.dd) * 100;

    setText("v9LeadGmAnn", `${(gmP.ann * 100).toFixed(2)}%`);
    setText("v9LeadIvAnn", `${(ivP.ann * 100).toFixed(2)}%`);
    setText("v9TagNavGm", gmvpNav[endIdx].toFixed(4));
    setText("v9TagNavIv", ivNav[endIdx].toFixed(4));
    setText("v9MobNavGm", gmvpNav[endIdx].toFixed(4));
    setText("v9MobNavIv", ivNav[endIdx].toFixed(4));

    // Tradeoff structural table (Chapter 2B)
    const ivD = DS.diag.IV;
    const gmD = DS.diag.GMVP;
    setText("v9TblAnnGm", E.fmtPct(gmP.ann));
    setText("v9TblAnnIv", E.fmtPct(ivP.ann));
    setText("v9TblDdGm", E.fmtPct(gmP.dd));
    setText("v9TblDdIv", E.fmtPct(ivP.dd));
    setText("v9TblTurnGm", E.fmtPct(gmP.turn, 2, false));
    setText("v9TblTurnIv", E.fmtPct(ivP.turn, 2, false));
    setText("v9TblEffGm", `${gmD.eff_n_mean.toFixed(1)} 只`);
    setText("v9TblEffIv", `${ivD.eff_n_mean.toFixed(1)} 只`);
    setText("v9TblCapGm", `${DS.capacity.v4.m4_30_gmvp.p10_1d_5pct_yi.toFixed(2)} 亿`);
    setText("v9TblCapIv", `${DS.capacity.v4.m4_30_iv.p10_1d_5pct_yi.toFixed(2)} 亿`);

    // Chapter 3 empirical turnover & buffer cases
    const tTrunc = DS.holdings.tracking[2].turn;
    const tBuf = DS.holdings.tracking[1].turn;
    setText(
      "stBufTurnNote",
      `同池对照：30 股分层加入前 45 名缓冲后，平均单边换手由 ${E.fmtPct(tTrunc, 2, false)} 降至 ${E.fmtPct(tBuf, 2, false)}。`
    );
    const rb = DS.holdings.rebalance_summary;
    const caseBtns = document.getElementById("stRealCaseBtns");
    if (caseBtns) {
      caseBtns.innerHTML = rb.buffer_retained
        .map(
          (rec) =>
            `<button type="button" class="st-case-btn" data-st-case="${rec.code}" aria-expanded="false">` +
            `查看案例：${rec.name} · 全池第 ${rec.full_universe_rank} 名</button>`
        )
        .join("");
    }

    // Chapter 4A snapshot summary
    const iv30 = DS.holdings.stocks_50.filter((s) => s.in_iv30);
    const minW = Math.min(...iv30.map((s) => s.iv_target_weight));
    const maxW = Math.max(...iv30.map((s) => s.iv_target_weight));
    const bank30 = iv30.filter((s) => s.industry === "银行");
    const bank30Sum = bank30.reduce((acc, s) => acc + s.iv_target_weight, 0);
    setText(
      "stSnapSubtitle",
      `信号日 ${DS.holdings.signal_date} / 执行日 ${DS.holdings.execution_date} · 30 只个股单股权重 ${E.fmtPct(minW, 2, false)}–${E.fmtPct(maxW, 2, false)}；同日 ${bank30.length} 只银行股合计 ${E.fmtPct(bank30Sum, 2, false)}。`
    );

    // Chapter 5 dynamic trading-day milestones
    const ddPeakToTroughDays = troughIdx - peakIdx;
    const ddPeakToEndDays = endIdx - peakIdx;
    const ddJulFromPeak = julNav / peakNav - 1;
    const ddEndFromPeak = endNav / peakNav - 1;
    setText("stDdDaysDown", `${ddPeakToTroughDays}`);
    setText("stDdPeakValText", peakNav.toFixed(4));
    setText("stDdTroughValText", troughNav.toFixed(4));
    setText("stDdMaxDdText", `${Math.abs(ivUW.maxDD * 100).toFixed(2)}%`);
    setText("stDdReqRebound", `${(reqRebound * 100).toFixed(2)}%`);
    setText("stDdJulRetEm", `${(m2607.ret * 100).toFixed(2)}%`);
    setText("stDdJulGapEm", `${Math.abs(ddJulFromPeak * 100).toFixed(2)}%`);
    setText("stDdJulRetText", `+${(m2607.ret * 100).toFixed(2)}%`);
    setText("stDdJulNavText", julNav.toFixed(4));
    setText("stDdJulUnitMonth", `+${(m2607.ret * 100).toFixed(2)}%`);
    setText("stDdJulUnitPeak", `−${Math.abs(ddJulFromPeak * 100).toFixed(2)}%`);
    setText("stDdEndGapEm", `${Math.abs(ddEndFromPeak * 100).toFixed(2)}%`);
    setText("stDdEndNavText", endNav.toFixed(4));
    setText("stDdEndDaysTotal", `${ddPeakToEndDays}`);
    setText("stDdEndNavGap", (peakNav - endNav).toFixed(4));

    // Chapter 6 colophon & boundaries
    const indIV = DS.industry.v4_summary.IV;
    setText("stColophonMembers", DS.meta.members.map((m) => `${m.name}（${m.role}）`).join(" · "));
    setText("stColophonMeta", `${DS.meta.brand} ｜ ${DS.meta.course} ｜ 指导教师：${DS.meta.instructor}`);
    setText(
      "stColophonDates",
      `回测区间：${DS.meta.date_start} — ${DS.meta.date_end}（${DS.meta.n_days} 交易日） · 模拟盘归档：${DS.snow.date} · ${DS.meta.ledgers} 组账户残差 0.0`
    );
    setText("stBoundBankNum", `${E.fmtPct(indIV.bank_full_mean, 1, false)}（全期 ${indIV.bank_over_35pct_days} / ${DS.meta.n_days} 天高于 35%）`);
    setText("stBoundSnowNum", `净值 ${DS.snow.nav.toFixed(4)}（建仓以来 ${E.fmtPct(DS.snow.cum, 2, true)}）`);

    // Also store formatted diffs for dynamic responses
    dom._annDiffStr = annDiffPP.toFixed(2);
    dom._ddDiffStr = ddDiffPP.toFixed(2);
  }

  // =========================================================================
  // CHAPTER 1 · COVER TWIN NAV SVG (Dynamic Real Data + On-Demand Scrub + Direct Pick)
  // =========================================================================
  // Normalized vertical endpoint anchors inside SVG viewBox (0..500)
  // True end dots: GMVP=1.9050 -> y=72.2; IV=1.8674 -> y=89.2
  // Clean leader elbows separate labels without touching real data dots!
  const ENDPOINT_LABEL_Y_NORM = [0.11, 0.255]; // GMVP top (11%), IV below (25.5%)

  function buildHeroNavSvg() {
    const svg = dom.navSvg;
    if (!svg || !isActive) return;
    const W = 1000;
    const H = 500;
    const base = 472;
    const yOf = (v) => base - (v - 0.99) * 442;
    const xOf = (i) => (i * W) / endIdx;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren();

    // Faint seen-holdout divider (2025-01-02)
    const seenIdx = E.findDateIndex(DS.meta.seen_start);
    if (seenIdx > 0) {
      const sx = xOf(seenIdx);
      svg.appendChild(
        E.svgEl("rect", {
          x: sx.toFixed(1),
          y: 16,
          width: (W - sx).toFixed(1),
          height: base - 16,
          fill: "rgba(26, 32, 29, 0.028)",
        })
      );
      svg.appendChild(
        E.svgEl("line", {
          x1: sx.toFixed(1),
          x2: sx.toFixed(1),
          y1: 16,
          y2: base,
          stroke: "rgba(26, 32, 29, 0.14)",
          "stroke-dasharray": "3 5",
          "vector-effect": "non-scaling-stroke",
        })
      );
    }

    // Subtle Y reference gridlines (1.00 baseline + 1.50 + 1.90)
    [1.0, 1.5, 1.9].forEach((v) => {
      const y = yOf(v);
      const isBase = Math.abs(v - 1.0) < 1e-6;
      svg.appendChild(
        E.svgEl("line", {
          x1: isBase || global.innerWidth <= 850 ? 0 : W * 0.455,
          x2: W,
          y1: y.toFixed(1),
          y2: y.toFixed(1),
          stroke: isBase ? "rgba(26, 32, 29, 0.30)" : "rgba(26, 32, 29, 0.08)",
          "stroke-width": isBase ? 1.1 : 1,
          "vector-effect": "non-scaling-stroke",
        })
      );
    });

    const dGM = gmvpNav.map((v, i) => `${i ? "L" : "M"}${xOf(i).toFixed(2)} ${yOf(v).toFixed(2)}`).join("");
    const dIV = ivNav.map((v, i) => `${i ? "L" : "M"}${xOf(i).toFixed(2)} ${yOf(v).toFixed(2)}`).join("");

    // Curves + crisp angled leader elbows to endpoints (true dots stay at exact NAV!)
    const pathGM = E.svgEl("path", {
      d: dGM,
      fill: "none",
      stroke: "#22577B",
      "stroke-width": 2.15,
      "stroke-dasharray": "5 3.5",
      "stroke-linejoin": "round",
      "vector-effect": "non-scaling-stroke",
    });
    const pathIV = E.svgEl("path", {
      d: dIV,
      fill: "none",
      stroke: "#A0442C",
      "stroke-width": 2.35,
      "stroke-linejoin": "round",
      "vector-effect": "non-scaling-stroke",
    });

    const endGmY = yOf(gmvpNav[endIdx]);
    const endIvY = yOf(ivNav[endIdx]);
    const lblGmY = ENDPOINT_LABEL_Y_NORM[0] * H;
    const lblIvY = ENDPOINT_LABEL_Y_NORM[1] * H;

    const leaderGroup = E.svgEl("g");
    leaderGroup.appendChild(
      E.svgEl("path", {
        d: `M${W} ${endGmY.toFixed(1)} L${W + 16} ${lblGmY.toFixed(1)} H${W + 26}`,
        fill: "none",
        stroke: "#22577B",
        "stroke-width": 1.3,
        "vector-effect": "non-scaling-stroke",
      })
    );
    leaderGroup.appendChild(
      E.svgEl("circle", { cx: W, cy: endGmY.toFixed(1), r: 3.6, fill: "#22577B", "vector-effect": "non-scaling-stroke" })
    );
    leaderGroup.appendChild(
      E.svgEl("path", {
        d: `M${W} ${endIvY.toFixed(1)} L${W + 16} ${lblIvY.toFixed(1)} H${W + 26}`,
        fill: "none",
        stroke: "#A0442C",
        "stroke-width": 1.3,
        "vector-effect": "non-scaling-stroke",
      })
    );
    leaderGroup.appendChild(
      E.svgEl("circle", { cx: W, cy: endIvY.toFixed(1), r: 3.6, fill: "#A0442C", "vector-effect": "non-scaling-stroke" })
    );

    // Wide transparent hit paths so clicking directly on either line selects/toggles pick!
    const hitGM = E.svgEl("path", {
      d: dGM,
      fill: "none",
      stroke: "transparent",
      "stroke-width": 18,
      "vector-effect": "non-scaling-stroke",
      style: "cursor:pointer",
      "data-v9-hit-pick": "GMVP",
    });
    const hitIV = E.svgEl("path", {
      d: dIV,
      fill: "none",
      stroke: "transparent",
      "stroke-width": 18,
      "vector-effect": "non-scaling-stroke",
      style: "cursor:pointer",
      "data-v9-hit-pick": "IV",
    });

    // On-demand hover/keyboard crosshair (hidden at rest!)
    const cursorG = E.svgEl("g", { style: "pointer-events:none;opacity:0" });
    const cLine = E.svgEl("line", {
      y1: 16,
      y2: base,
      stroke: "rgba(26, 32, 29, 0.32)",
      "stroke-width": 1,
      "stroke-dasharray": "3 3",
      "vector-effect": "non-scaling-stroke",
    });
    const cDotGm = E.svgEl("circle", { r: 4.5, fill: "#F6F4ED", stroke: "#22577B", "stroke-width": 2.2, "vector-effect": "non-scaling-stroke" });
    const cDotIv = E.svgEl("circle", { r: 4.5, fill: "#F6F4ED", stroke: "#A0442C", "stroke-width": 2.2, "vector-effect": "non-scaling-stroke" });
    cursorG.append(cLine, cDotGm, cDotIv);

    svg.append(pathGM, pathIV, leaderGroup, hitGM, hitIV, cursorG);
    heroSvgGeo = { W, H, xOf, yOf, pathGM, pathIV, leaderGroup, cursorG, cLine, cDotGm, cDotIv };
    applyPickUI();
  }

  function showHeroScrub(idx) {
    if (!heroSvgGeo || lastHeroP > 0.18) return;
    heroScrubActive = true;
    heroScrubIdx = clamp(idx, 0, endIdx);
    const x = heroSvgGeo.xOf(heroScrubIdx);
    const vGM = gmvpNav[heroScrubIdx];
    const vIV = ivNav[heroScrubIdx];
    heroSvgGeo.cLine.setAttribute("x1", x.toFixed(1));
    heroSvgGeo.cLine.setAttribute("x2", x.toFixed(1));
    heroSvgGeo.cDotGm.setAttribute("cx", x.toFixed(1));
    heroSvgGeo.cDotGm.setAttribute("cy", heroSvgGeo.yOf(vGM).toFixed(1));
    heroSvgGeo.cDotIv.setAttribute("cx", x.toFixed(1));
    heroSvgGeo.cDotIv.setAttribute("cy", heroSvgGeo.yOf(vIV).toFixed(1));
    heroSvgGeo.cursorG.style.opacity = "1";

    if (dom.hoverPill) {
      const diff = vGM - vIV;
      dom.hoverPill.innerHTML =
        `<span>${dates[heroScrubIdx].replaceAll("-", ".")}</span>` +
        `<span class="is-gm">GMVP ${vGM.toFixed(4)}</span>` +
        `<span class="is-iv">IV ${vIV.toFixed(4)}</span>` +
        `<span>差 ${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(4)}</span>`;
      dom.hoverPill.classList.add("is-visible");
    }
  }

  function hideHeroScrub() {
    if (!heroScrubActive) return;
    heroScrubActive = false;
    if (heroSvgGeo) heroSvgGeo.cursorG.style.opacity = "0";
    if (dom.hoverPill) dom.hoverPill.classList.remove("is-visible");
  }

  function setPick(choice) {
    state.pick = state.pick === choice ? null : choice;
    applyPickUI();
    callbacks.onStateChange(false);
  }

  function applyPickUI() {
    const p = state.pick;
    if (dom.tagGm) dom.tagGm.setAttribute("aria-pressed", String(p === "GMVP"));
    if (dom.tagIv) dom.tagIv.setAttribute("aria-pressed", String(p === "IV"));
    if (dom.tagPickGm) dom.tagPickGm.hidden = p !== "GMVP";
    if (dom.tagPickIv) dom.tagPickIv.hidden = p !== "IV";
    if (dom.mobPickGm) dom.mobPickGm.parentElement.setAttribute("aria-pressed", String(p === "GMVP"));
    if (dom.mobPickIv) dom.mobPickIv.parentElement.setAttribute("aria-pressed", String(p === "IV"));
    if (dom.mobPickGm) dom.mobPickGm.hidden = p !== "GMVP";
    if (dom.mobPickIv) dom.mobPickIv.hidden = p !== "IV";

    if (heroSvgGeo) {
      heroSvgGeo.pathGM.setAttribute("stroke-width", p === "GMVP" ? "3.0" : p === "IV" ? "1.6" : "2.15");
      heroSvgGeo.pathGM.setAttribute("opacity", p === "IV" ? "0.42" : "1");
      heroSvgGeo.pathIV.setAttribute("stroke-width", p === "IV" ? "3.1" : p === "GMVP" ? "1.7" : "2.35");
      heroSvgGeo.pathIV.setAttribute("opacity", p === "GMVP" ? "0.42" : "1");
    }

    if (dom.heroStatus) {
      dom.heroStatus.classList.toggle("is-picked", Boolean(p));
      dom.heroStatus.classList.toggle("is-gm", p === "GMVP");
      dom.heroStatus.classList.toggle("is-iv", p === "IV");
      if (p === "GMVP") {
        dom.heroStatus.innerHTML =
          `<span><strong>你选了 GMVP。</strong>接下来看看调仓压力。</span>` +
          `<button type="button" class="v9-text-link is-subtle" id="v9ClearPickBtn">取消初选</button>` +
          `<button type="button" class="v9-text-link" id="v9OpenPrecBtn">复算依据</button>`;
      } else if (p === "IV") {
        dom.heroStatus.innerHTML =
          `<span><strong>你选了 IV。</strong>接下来看看调仓压力。</span>` +
          `<button type="button" class="v9-text-link is-subtle" id="v9ClearPickBtn">取消初选</button>` +
          `<button type="button" class="v9-text-link" id="v9OpenPrecBtn">复算依据</button>`;
      } else {
        dom.heroStatus.innerHTML =
          `<span>年化差 ${dom._annDiffStr || "0.65"} · 回撤差 ${dom._ddDiffStr || "1.59"} 个百分点（按原值计）</span>` +
          `<span>点击曲线或右侧端标可初选 · <button type="button" class="v9-text-link" id="v9OpenPrecBtn">复算依据</button></span>`;
      }
      const clearBtn = document.getElementById("v9ClearPickBtn");
      if (clearBtn) clearBtn.addEventListener("click", () => setPick(state.pick));
      const precBtn = document.getElementById("v9OpenPrecBtn");
      if (precBtn) precBtn.addEventListener("click", (e) => callbacks.onOpenEvidence("stats", e.currentTarget));
    }

    updateTradeoffAndClosingCopy();
  }

  // =========================================================================
  // CHAPTER 1 -> 2 UNIFIED CHOREOGRAPHY + SYNCHRONIZED EXECUTION SCENARIO
  // =========================================================================
  function renderExecScenario(p = lastHeroP, force = false) {
    const eff = getEffectiveExecState(p);
    const key = `${eff.cap}:${eff.win}:${eff.isManual}:${state.pick || ""}`;
    if (!force && key === lastHeroExecKey) return;
    lastHeroExecKey = key;

    const { cap, win, isManual } = eff;
    const [gm1, denom] = DS.capacity.stress.gmvp[cap][0];
    const [iv1] = DS.capacity.stress.iv[cap][0];
    const [gm3] = DS.capacity.stress.gmvp[cap][1];
    const [iv3] = DS.capacity.stress.iv[cap][1];
    const [gmLiq, denomLiq] = DS.capacity.stress.gmvp[cap][2];
    const [ivLiq] = DS.capacity.stress.iv[cap][2];

    const is3d = win === 1;
    const gmActive = is3d ? gm3 : gm1;
    const ivActive = is3d ? iv3 : iv1;

    // 1) Synchronized heading & subtitle (ALWAYS matches active cap + window!)
    setHtml("v9ExecTitle", `规模 ${cap} 亿元，<br>有多少期会超限？`);
    setText(
      "v9ExecSub",
      is3d
        ? `分三天调仓。浅色是单日超限期数，深色是三日超限期数。`
        : `要求在一个交易日内完成调仓。`
    );

    // 2) Fixed real endpoint bar layers (ZERO scroll-interpolated fake widths!)
    const gm1Pct = (gm1 / denom) * 100;
    const gm3Pct = (gm3 / denom) * 100;
    const iv1Pct = (iv1 / denom) * 100;
    const iv3Pct = (iv3 / denom) * 100;

    const isMobTrack = global.innerWidth <= 850;
    const leftEdgeCut = isMobTrack ? 26 : 12;
    const rightEdgeCut = isMobTrack ? 72 : 84;

    if (dom.railGm) {
      dom.railGm.classList.toggle("is-3d", is3d);
      dom.barGmGhost.style.width = `${gm1Pct.toFixed(4)}%`;
      dom.barGm1d.style.width = `${gm1Pct.toFixed(4)}%`;
      dom.barGm3d.style.width = `${gm3Pct.toFixed(4)}%`;
      const showHairGm = is3d && gm3 > 0 && gm3Pct < 1.5;
      dom.hairGm.hidden = !showHairGm;
      if (showHairGm) dom.hairGm.style.left = `${gm3Pct.toFixed(4)}%`;
      dom.ghostTagGm.textContent = `单日 ${gm1}/${denom}`;
      dom.ghostTagGm.style.left = `${gm1Pct.toFixed(4)}%`;
      dom.ghostTagGm.classList.toggle("is-left", gm1Pct < leftEdgeCut);
      dom.ghostTagGm.classList.toggle("is-right", gm1Pct > rightEdgeCut);
      dom.numGm.innerHTML = `<strong>${gmActive}</strong><small>/ ${denom}</small><span class="v9-rail-pct">${((gmActive / denom) * 100).toFixed(1)}% 期数超限</span>`;
    }

    if (dom.railIv) {
      dom.railIv.classList.toggle("is-3d", is3d);
      dom.barIvGhost.style.width = `${iv1Pct.toFixed(4)}%`;
      dom.barIv1d.style.width = `${iv1Pct.toFixed(4)}%`;
      dom.barIv3d.style.width = `${iv3Pct.toFixed(4)}%`;
      const showHairIv = is3d && iv3 > 0 && iv3Pct < 1.5;
      dom.hairIv.hidden = !showHairIv;
      if (showHairIv) dom.hairIv.style.left = `${iv3Pct.toFixed(4)}%`;
      dom.ghostTagIv.textContent = `单日 ${iv1}/${denom}`;
      dom.ghostTagIv.style.left = `${iv1Pct.toFixed(4)}%`;
      dom.ghostTagIv.classList.toggle("is-left", iv1Pct < leftEdgeCut);
      dom.ghostTagIv.classList.toggle("is-right", iv1Pct > rightEdgeCut);
      dom.numIv.innerHTML = `<strong>${ivActive}</strong><small>/ ${denom}</small><span class="v9-rail-pct">${((ivActive / denom) * 100).toFixed(1)}% 期数超限</span>`;
    }

    // 3) Synchronized takeaway sentence
    const diffHits = gmActive - ivActive;
    if (cap === "3" && !isManual) {
      setText(
        "v9ExecExplain",
        is3d
          ? `同样拆成三天，IV 仍少 ${diffHits} 期超限（${ivActive} 对 ${gmActive}）。`
          : `同样一天调完，IV 少了 ${diffHits} 期超限（${ivActive} 对 ${gmActive}）。`
      );
    } else {
      const wTxt = is3d ? "三日拆单" : "单日调仓";
      setText(
        "v9ExecExplain",
        `${cap} 亿元${wTxt}下，GMVP 超限 ${gmActive} / ${denom} 期，IV 为 ${ivActive} / ${denom} 期（IV 少 ${diffHits} 期）。`
      );
    }

    // 4) Independent 5-day liquidation strip (185 periods — strictly separate denominator!)
    setHtml(
      "v9LiqInline",
      `<strong>五日清仓（独立 ${denomLiq} 期含建仓）：</strong>` +
        `GMVP <span class="is-gm">${gmLiq}/${denomLiq}</span>（${((gmLiq / denomLiq) * 100).toFixed(1)}%） · ` +
        `IV <span class="is-iv">${ivLiq}/${denomLiq}</span>（${((ivLiq / denomLiq) * 100).toFixed(1)}%）`
    );

    // 5) Synchronized manual buttons & reset pill
    const mark = (button, active) => {
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    };
    dom.winBtns.forEach(b => mark(b, Number(b.dataset.v9Win) === win));
    dom.capBtns.forEach(b => mark(b, b.dataset.v9Cap === cap));
    if (dom.manualPill) dom.manualPill.hidden = !isManual;

    updateTradeoffAndClosingCopy();
    updateHeroFooter(p, true);
  }

  function updateHeroFooter(p = lastHeroP, force = false) {
    const stage = p < 0.26 ? 0 : p < 0.5 ? 0.5 : p < 0.74 ? 1 : 2;
    const eff = getEffectiveExecState(p);
    const compact = global.innerWidth <= 520;
    const stageKey = `${stage}:${eff.cap}:${eff.win}:${eff.isManual}:${compact ? 1 : 0}`;
    if (!force && stageKey === lastHeroStage) return;
    lastHeroStage = stageKey;

    if (stage < 1) {
      setText("v9StageWhere", stage === 0 ? "01　配权选择" : "02　执行约束");
      const prompt = eff.isManual
        ? `继续看 ${eff.cap} 亿${eff.win === 1 ? "三日" : "单日"}`
        : stage === 0 ? "如果放到 3 亿元呢？" : "看单日调仓";
      setHtml("v9StageNextBtn", prompt + ' <b>↓</b>');
      dom.stageNextBtn.dataset.v9NextAction = eff.win ? "to-3d" : "to-1d";
    } else if (stage === 1 && !eff.isManual) {
      setText("v9StageWhere", compact ? "02 单日 · 3亿元" : "02　单日调仓 · 3 亿元");
      setHtml("v9StageNextBtn", '分三天呢？ <b>↓</b>');
      dom.stageNextBtn.dataset.v9NextAction = "to-3d";
    } else {
      const label = eff.isManual
        ? compact
          ? `02 手动 · ${eff.cap}亿${eff.win === 1 ? "三日" : "单日"}`
          : `02　手动情景 · ${eff.cap} 亿元${eff.win === 1 ? "三日拆单" : "单日调仓"}`
        : compact
        ? "02 三日 · 3亿元"
        : "02　三日拆单 · 3 亿元";
      setText("v9StageWhere", label);
      setHtml("v9StageNextBtn", compact ? '看理由与缓冲 <b>↓</b>' : '看选择理由与双轨缓冲 <b>↓</b>');
      dom.stageNextBtn.dataset.v9NextAction = "to-tradeoff";
    }
  }

  function updateHeroMotion(p, force = false) {
    lastHeroP = p;
    const reduced = reducedQuery.matches;
    const mobile = global.innerWidth <= 850;
    // A continuous strip: each chart travels with its own labels and units.
    // Reduce motion to a single cut at the same chapter boundary.
    const u = clamp(p / 0.50, 0, 1);
    const t = reduced ? Number(p >= 0.26) : 0.72 * u + 0.28 * ease(u);
    if (p > 0.03 && heroScrubActive) hideHeroScrub();
    dom.navLayer.style.transform = `translate3d(0,${-100 * t}%,0)`;
    dom.execLayer.style.transform = `translate3d(0,${100 * (1 - t)}%,0)`;
    dom.execLayer.style.opacity = t > 0 ? "1" : "0";
    dom.execLayer.classList.toggle("is-interactive", t > 0.96);

    // The plot endpoints leave first. Avoid focusing controls above or below
    // the clipped viewport, including the hidden form during the transition.
    for (const [el, disabled] of [[dom.navLayer, t > 0.10], [dom.execLayer, t < 0.96]]) {
      if (disabled && el.contains(document.activeElement)) dom.stageNextBtn.focus({ preventScroll: true });
      if (el.inert !== disabled) el.inert = disabled;
    }
    for (const [i, tag] of [dom.tagGm, dom.tagIv].entries()) {
      tag.style.left = mobile ? "74%" : "84.2%";
      tag.style.top = ((mobile ? 39 : 7) + (mobile ? 45 : 79) * ENDPOINT_LABEL_Y_NORM[i]) + "%";
    }

    renderExecScenario(p, force);
    updateHeroFooter(p, force);
  }

  function updateTradeoffAndClosingCopy() {
    const annDiff = dom._annDiffStr || "0.65";
    const ddDiff = dom._ddDiffStr || "1.59";
    const eff = getEffectiveExecState(lastHeroP);
    const [gmHit, denom] = DS.capacity.stress.gmvp[eff.cap][eff.win];
    const [ivHit] = DS.capacity.stress.iv[eff.cap][eff.win];
    const wName = eff.win === 1 ? "三日拆单" : "单日调仓";

    if (dom.tradeoffBody) {
      const lead =
        state.pick === "GMVP"
          ? `如果你在封面选了 <strong>GMVP</strong>，这完全合乎直觉：GMVP 全期净几何年化高出 <strong>${annDiff} 个百分点</strong>，最大回撤也浅 <strong>${ddDiff} 个百分点</strong>。`
          : state.pick === "IV"
          ? `你的初选与团队一致：即便 <strong>GMVP</strong> 全期年化高出 <strong>${annDiff} 个百分点</strong>、最大回撤浅 <strong>${ddDiff} 个百分点</strong>，`
          : `把净值与执行放在一起看：<strong>GMVP</strong> 确实保有年化高 <strong>${annDiff} 个百分点</strong>、回撤浅 <strong>${ddDiff} 个百分点</strong>的历史优势；`;
      dom.tradeoffBody.innerHTML =
        `${lead}但在当前 <strong>${eff.cap} 亿元${wName}</strong> 情景下，GMVP 超限 <strong>${gmHit}/${denom}</strong> 期而 IV 仅 <strong>${ivHit}/${denom}</strong> 期；` +
        `全期口径下，IV 换手低逾六成（<strong>3.85%</strong> 对 10.05%）、有效持股更分散（<strong>28.5</strong> 对 18.1 只，衡量权重集中度）。团队选择 <strong>M4-30 IV</strong>，是用有限的历史收益差换取更高的实盘可执行性与资金余量。`;
    }

    if (dom.closingEcho) {
      if (state.pick === "GMVP") {
        dom.closingEcho.innerHTML =
          `回到开篇的选择：你最初点选了 <strong>M4-30 GMVP</strong>。按纯历史净值看，它确实高出 ${annDiff} 个百分点年化、回撤浅 ${ddDiff} 个百分点。我们改选 <strong>M4-30 IV</strong>，理由落在低换手（3.85% 对 10.05%）与更宽的调仓余量；与此同时，它也保留着 53.3% 的银行集中度代价与尚未创出新高的回撤考验。`;
      } else if (state.pick === "IV") {
        dom.closingEcho.innerHTML =
          `回到开篇的选择：你最初点选的 <strong>M4-30 IV</strong> 与团队一致。选择 IV 的理由是更低的换手与更顺畅的容量落地，但它并不意味着“省心低险”——高银行暴露与长达 ${endIdx - peakIdx} 个交易日的水下修复期，正是必须直面的代价。`;
      } else {
        dom.closingEcho.innerHTML =
          `回到开篇的问题：年化高 ${annDiff} 个百分点、回撤浅 ${ddDiff} 个百分点，我们为什么没选 GMVP？答案是把收益数字放回真实资金容量中权衡——选择 <strong>M4-30 IV</strong> 换取低换手与执行余量，同时把银行集中度与未验边界摊开在这里，把最终判断留给你。`;
      }
    }
  }

  // =========================================================================
  // CHAPTER 3 · DUAL-TRACK BUFFER EXPERIMENT
  // =========================================================================
  function evalBufferTrack(rank, role, coreK, bufK) {
    if (role === "incumbent") {
      if (rank <= coreK) return { cls: "is-keep", label: "保留在目标组合", sub: `位于前 ${coreK} 核心区` };
      if (rank <= bufK)
        return {
          cls: "is-keep",
          label: "保留在目标组合",
          sub: rank === bufK ? `恰好压在第 ${bufK} 名保留线` : `落入 ${coreK + 1}–${bufK} 缓冲带`,
        };
      return { cls: "is-out", label: "移出目标组合", sub: `跌破第 ${bufK} 名保留线` };
    }
    if (rank <= coreK) return { cls: "is-cand", label: "有资格候补", sub: `进入前 ${coreK}，待空位按序补入` };
    if (rank <= bufK) return { cls: "is-wait", label: "暂不候补", sub: `${coreK + 1}–${bufK} 缓冲带仅保老持仓` };
    return { cls: "is-wait", label: "暂不候补", sub: `位于第 ${bufK} 名之外` };
  }

  function renderBufferUI() {
    const r = state.rank;
    const isInc = state.role === "incumbent";
    const pct = ((r - 1) / 89) * 100;

    setText("stBufRankBig", `第 ${r} 名`);
    const slider = document.getElementById("stBufSlider");
    if (slider) {
      slider.value = String(r);
      slider.setAttribute("aria-valuenow", String(r));
      slider.setAttribute("aria-valuetext", `${isInc ? "合资格老持仓" : "合资格新候选股"}，全池第 ${r} 名`);
    }

    const beam = document.getElementById("stBufBeam");
    if (beam) beam.style.left = `${pct.toFixed(3)}%`;
    setText("stBufBeamFlag", `#${r}`);
    document.querySelectorAll(".st-buf-mobile-pin").forEach((pin) => {
      pin.style.left = `${pct.toFixed(3)}%`;
    });
    document.querySelectorAll("#stBufTicks [data-bt]").forEach((sp) => {
      sp.classList.toggle("is-dim", Math.abs(Number(sp.dataset.bt) - r) <= 4);
    });

    setText("stZoneCore30", isInc ? "1–30 核心保留" : "1–30 可候补");
    setText("stZoneCore50", isInc ? "1–50 核心保留" : "1–50 可候补");
    document.querySelectorAll("[data-st-role]").forEach((b) => {
      const act = b.dataset.stRole === state.role;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    document.querySelectorAll("[data-st-rank]").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.stRank) === r);
    });

    const d30 = evalBufferTrack(r, state.role, 30, 45);
    const d50 = evalBufferTrack(r, state.role, 50, 75);
    setHtml("stBufDec30", `<span class="st-dec-pill ${d30.cls}">${d30.label}</span><span class="st-dec-sub">${d30.sub}</span>`);
    setHtml("stBufDec50", `<span class="st-dec-pill ${d50.cls}">${d50.label}</span><span class="st-dec-sub">${d50.sub}</span>`);

    const expEl = document.getElementById("stBufExplain");
    let flipTag = "";
    let msg = "";
    if (!isInc) {
      if (r <= 30) msg = `合资格新候选股排在全池第 ${r} 名，同时具备 M4-30 与 M4-50 的新进候补资格；能否补入取决于老持仓空出多少席位，按未保留者排序补齐。`;
      else if (r <= 50) msg = `合资格新候选股排在全池第 ${r} 名：在 30/45 下已落出前 30 暂不候补（31–45 缓冲带仅保护上期老持仓）；在 50/75 底座下仍具候补资格。`;
      else msg = `合资格新候选股排在全池第 ${r} 名，两套规则下均暂不候补。`;
    } else if (r === 45) {
      flipTag = "边界 45 / 46";
      msg = "第 45 名是 M4-30（30/45）的最后保留线：老持仓继续保留；只要再滑落 1 位到第 46 名，M4-30 立刻由「保留」翻转为「移出」。";
    } else if (r === 46) {
      flipTag = "状态翻转 · 45 → 46";
      msg = "跨过第 45 名保留线仅差 1 位：M4-30（30/45）翻转为「移出目标组合」，而 M4-50（50/75）仍在前 50 核心区继续保留。";
    } else if (r === 51) {
      flipTag = "典型分歧 · 第 51 名";
      msg = "全池第 51 名正好拉开两套规则的差距：M4-30 早在第 46 名便已移出；M4-50 则恰好落入 51–75 缓冲带继续保留。";
    } else if (r === 75) {
      flipTag = "边界 75 / 76";
      msg = "第 75 名是 M4-50（50/75）的最后保留线：再向后滑落 1 位到第 76 名，两套规则都会将其移出。";
    } else if (r === 76) {
      flipTag = "状态翻转 · 75 → 76";
      msg = "跨过第 75 名底线：M4-50 也由「保留」翻转为「移出目标组合」，两套规则至此一致清出。";
    } else if (r <= 30) {
      msg = `合资格老持仓排在全池第 ${r} 名，稳居双轨核心保留区；在 M4-30 IV 中，入选后仍按当期 60 日波动率倒数重新计算权重。`;
    } else if (r < 45) {
      msg = `全池第 ${r} 名：已滑出前 30，但在 M4-30 的 31–45 缓冲带内免于频繁换手；在 M4-50 中仍属前 50 核心区。`;
    } else if (r <= 50) {
      msg = `全池第 ${r} 名：M4-30 已移出目标组合；M4-50 仍在 1–50 核心区继续保留。`;
    } else if (r < 75) {
      msg = `全池第 ${r} 名：M4-30 移出目标组合；M4-50 仍在 51–75 缓冲带内保留。`;
    } else {
      msg = `全池第 ${r} 名，已超出两套规则保留线，双轨均移出目标组合。`;
    }
    if (expEl) {
      expEl.classList.toggle("is-flip", Boolean(flipTag));
      expEl.innerHTML = `${flipTag ? `<span class="st-buf-flip-tag">${flipTag}</span>` : ""}${msg}`;
    }
  }

  function renderRealCaseDrawer() {
    const drawer = document.getElementById("stCaseDrawer");
    const rb = DS.holdings.rebalance_summary;
    const rec = state.activeCaseCode ? rb.buffer_retained.find((x) => x.code === state.activeCaseCode) : null;
    document.querySelectorAll("[data-st-case]").forEach((btn) => {
      btn.setAttribute("aria-expanded", String(btn.dataset.stCase === state.activeCaseCode));
    });
    if (!drawer) return;
    if (!rec) {
      drawer.hidden = true;
      return;
    }
    drawer.hidden = false;
    drawer.innerHTML =
      `<div><strong>${rec.name}（${rec.code} · ${rec.industry}）</strong> — 信号日 ${rb.signal_date} 在全部 ${rb.valid_scores} 只有效评分股中排在<strong>全池第 ${rec.full_universe_rank} 名</strong>（50 股持仓表内序号第 ${rec.rank_within_50}）。因属于上期 30 股持仓且排名 ≤ 45，当期（${rb.execution_date} 执行）在 30/45 缓冲规则下获得保留，历史 IV 目标权重为 <strong class="num">${E.fmtPct(rec.iv_target_weight, 2, false)}</strong>。</div>` +
      `<div class="st-case-drawer-foot">` +
      `<span>注：本案例为 ${rb.signal_date} 固定截面实证，不随上方规则标尺拖动改变历史名次。</span>` +
      `<button type="button" class="v9-text-link" id="stCaseLocateBtn">在研究终端 50 股因子空间定位 ${rec.name} →</button>` +
      `</div>`;
    const locBtn = document.getElementById("stCaseLocateBtn");
    if (locBtn) {
      locBtn.addEventListener("click", () => callbacks.onOpenResearch({ tab: "holdings", htab: "space", stock: rec.code }));
    }
  }

  // =========================================================================
  // CHAPTER 4 · CONCENTRATION (Same-Day 30 Stocks -> Sectors + Separate 921-Day Avg)
  // =========================================================================
  const iv30Snapshot = DS.holdings.stocks_50
    .filter((s) => s.in_iv30)
    .slice()
    .sort((a, b) => b.iv_target_weight - a.iv_target_weight);

  const iv30Sectors = (() => {
    const map = new Map();
    iv30Snapshot.forEach((s) => {
      if (!map.has(s.industry)) map.set(s.industry, { industry: s.industry, weight: 0, stocks: [] });
      const g = map.get(s.industry);
      g.weight += s.iv_target_weight;
      g.stocks.push(s);
    });
    return [...map.values()].sort((a, b) => b.weight - a.weight);
  })();

  function renderSnapshotView() {
    document.querySelectorAll("[data-st-snap]").forEach((b) => {
      const act = b.dataset.stSnap === state.snapMode;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    const host = document.getElementById("stSnapViz");
    if (!host) return;

    if (state.snapMode === "stocks") {
      const maxAxis = 0.07;
      const cap5PctTop = ((maxAxis - 0.05) / maxAxis) * 100;
      const sel = iv30Snapshot.find((s) => s.code === state.selectedStockCode) || iv30Snapshot[0];
      const barsHtml = iv30Snapshot
        .map((s) => {
          const hPct = (s.iv_target_weight / maxAxis) * 100;
          const isBank = s.industry === "银行";
          const isSel = sel && sel.code === s.code;
          return `<div class="st-stock-col ${isBank ? "is-bank" : ""} ${isSel ? "is-selected" : ""}" data-snap-code="${s.code}" title="${s.name}（${s.industry}） ${E.fmtPct(s.iv_target_weight, 2, false)}"><div class="st-stock-bar" style="height:${hPct.toFixed(2)}%"></div></div>`;
        })
        .join("");

      host.innerHTML =
        `<div class="st-stock-bars">` +
        `<div class="st-stock-cap-line" style="top:${cap5PctTop.toFixed(1)}%"><span>5% 参考线（最高单股 ${E.fmtPct(iv30Snapshot[0].iv_target_weight, 2, false)}）</span></div>` +
        barsHtml +
        `</div>` +
        `<div class="st-snap-inspect num">` +
        `<span>2026-10-30 目标权重：<strong>${sel.name}（${sel.code} · ${sel.industry}）</strong> · 权重 <strong>${E.fmtPct(sel.iv_target_weight, 2, false)}</strong> · 全池第 ${sel.full_universe_rank} 名</span>` +
        `<span>陶红色柱 = 银行股（共 15 只，单只均在 2.6%–3.9%）· 点击任一柱可查看</span>` +
        `</div>`;

      host.querySelectorAll("[data-snap-code]").forEach((el) => {
        el.addEventListener("click", () => {
          state.selectedStockCode = el.dataset.snapCode;
          renderSnapshotView();
        });
      });
    } else {
      const maxAxis = 0.55;
      host.innerHTML =
        `<div class="st-ind-stack">` +
        iv30Sectors
          .map((g) => {
            const isBank = g.industry === "银行";
            const wPct = Math.min(100, (g.weight / maxAxis) * 100);
            const segs = g.stocks
              .map((s) => `<div class="st-ind-seg" style="flex:${(s.iv_target_weight * 1000).toFixed(0)}" title="${s.name} ${E.fmtPct(s.iv_target_weight, 2, false)}"></div>`)
              .join("");
            return `<div class="st-ind-row ${isBank ? "is-bank" : ""}"><strong>${g.industry}</strong><div class="st-ind-track"><div class="st-ind-fill" style="width:${wPct.toFixed(2)}%">${segs}</div></div><div class="st-ind-val"><strong>${E.fmtPct(g.weight, 2, false)}</strong><small>${g.stocks.length}只</small></div></div>`;
          })
          .join("") +
        `</div>` +
        `<div class="st-snap-inspect"><span>同一天把 30 只个股按申万一级归并：<strong>15 只银行股叠成 47.94%</strong>（每段格子代表其中一只个股）。</span></div>`;
    }
  }

  function renderBankProgression() {
    const hs50 = DS.industry.pool_summary.hs300_m4_50;
    const zz50 = DS.industry.pool_summary.zz500_m4_50;
    const ew30 = DS.industry.v4_summary["等权"];
    const iv30 = DS.industry.v4_summary.IV;
    const gm30 = DS.industry.v4_summary.GMVP;

    const rows = [
      { title: "① M4-50 等权（沪深 300）", sub: `50/75 缓冲研究底座 · 未分类 ${E.fmtPct(hs50.unclassified_full_mean, 1, false)}`, val: hs50.bank_full_mean, cls: "is-base", delta: "同池起点" },
      { title: "② M4-30 等权（沪深 300）", sub: "数量 50→30 与缓冲 75→45 同步变更（非单一因果）", val: ew30.bank_full_mean, cls: "is-ew", delta: E.fmtPP((ew30.bank_full_mean - hs50.bank_full_mean) * 100, 1) },
      { title: "③ M4-30 IV（同 30 股名单）", sub: `全期 ${iv30.bank_over_35pct_days} / ${DS.meta.n_days} 天超过 35% 线`, val: iv30.bank_full_mean, cls: "is-iv", delta: E.fmtPP((iv30.bank_full_mean - ew30.bank_full_mean) * 100, 1) },
    ];
    if (state.bankShowGmvp) {
      rows.push({ title: "对照 · M4-30 GMVP（同名单）", sub: `全期 ${gm30.bank_over_35pct_days} / ${DS.meta.n_days} 天超 35% 线`, val: gm30.bank_full_mean, cls: "is-gmvp", delta: E.fmtPP((gm30.bank_full_mean - iv30.bank_full_mean) * 100, 1) + " 对 IV" });
    }
    if (state.bankShowZz) {
      rows.push({ title: "跨池对照 · 中证 500 M4-50", sub: "相同四因子与 50/75 缓冲 · 换池即回落", val: zz50.bank_full_mean, cls: "is-zz", delta: E.fmtPP((zz50.bank_full_mean - hs50.bank_full_mean) * 100, 1) + " 对沪深300" });
    }

    const host = document.getElementById("stBankRows");
    if (!host) return;
    host.innerHTML = rows
      .map((r, i) => {
        const wPct = Math.min(100, (r.val / 0.7) * 100);
        return `<div class="st-bank-row"><div class="st-bank-label"><strong>${r.title}</strong><small>${r.sub}</small></div><div class="st-bank-track"><span class="st-cap35-line" aria-hidden="true">${i === 0 ? '<span class="st-cap35-lbl">35% 拟议上限（未实施）</span>' : ""}</span><div class="st-bank-fill ${r.cls}" style="width:${wPct.toFixed(2)}%"></div></div><div class="st-bank-val"><strong class="${r.cls === "is-iv" ? "is-iv" : ""}">${E.fmtPct(r.val, 1, false)}</strong><small>${r.delta}</small></div></div>`;
      })
      .join("");

    const bGm = document.getElementById("stBankToggleGmvp");
    const bZz = document.getElementById("stBankToggleZz");
    if (bGm) bGm.setAttribute("aria-pressed", String(state.bankShowGmvp));
    if (bZz) bZz.setAttribute("aria-pressed", String(state.bankShowZz));
  }

  // =========================================================================
  // CHAPTER 5 · OBSIDIAN DRAWDOWN CLIMAX (Clean Playback Landing & Priority)
  // =========================================================================
  function buildDrawdownChart() {
    const svg = dom.ddSvg;
    if (!svg || !isActive) return;
    const W = svg.clientWidth;
    const H = svg.clientHeight;
    if (!W || !H) return;

    const narrow = W < 520;
    const L = narrow ? 34 : 48;
    const R = narrow ? 10 : 18;
    const base = H - 30;
    const count = endIdx - ddStartIdx;
    const minY = state.ddOvTiered ? 1.50 : 1.57;
    const maxY = state.ddOvGmvp ? 1.94 : 1.91;

    const xOf = (globalIdx) => L + ((W - R - L) * (globalIdx - ddStartIdx)) / count;
    const yOf = (v) => base - ((v - minY) / (maxY - minY)) * (base - 24);

    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("aria-valuemin", String(peakIdx));
    svg.setAttribute("aria-valuemax", String(endIdx));

    const defs = E.svgEl("defs");
    const grad = E.svgEl("linearGradient", { id: "v9DdShade", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(E.svgEl("stop", { offset: "0%", "stop-color": "#FF825D", "stop-opacity": "0.26" }));
    grad.appendChild(E.svgEl("stop", { offset: "100%", "stop-color": "#FF825D", "stop-opacity": "0.008" }));
    defs.appendChild(grad);

    const clip = E.svgEl("clipPath", { id: "v9DdClip" });
    const clipRect = E.svgEl("rect", { x: 0, y: 0, width: 0, height: H });
    clip.appendChild(clipRect);
    defs.appendChild(clip);
    svg.appendChild(defs);

    const font = narrow ? 10 : 11.5;
    const tag = (x, y, txt, anchor = "start", fill = "#98A6A2") =>
      E.svgEl("text", { x, y, "font-size": font, "text-anchor": anchor, fill }, txt);

    const yTicks = state.ddOvTiered ? [1.55, 1.65, 1.75, 1.85] : [1.6, 1.7, 1.8];
    yTicks.forEach((v) => {
      svg.appendChild(E.svgEl("line", { x1: L, y1: yOf(v), x2: W - R, y2: yOf(v), stroke: "#263335" }));
      svg.appendChild(tag(L - 7, yOf(v) + 4, v.toFixed(2), "end"));
    });

    const xMilestones = [ddStartIdx, E.findDateIndex("2026-01-05"), troughIdx, endIdx];
    xMilestones.forEach((idx, k) => {
      const x = xOf(idx);
      svg.appendChild(E.svgEl("line", { x1: x, x2: x, y1: yOf(peakNav) + 2, y2: base, stroke: "#323F41", "stroke-dasharray": "2 5" }));
      svg.appendChild(tag(x, H - 9, dates[idx].slice(narrow ? 2 : 0, 7).replace("-", "."), k === 0 ? "start" : k === xMilestones.length - 1 ? "end" : "middle"));
    });

    const buildSlicePath = (arr) => {
      let d = "";
      for (let i = ddStartIdx; i <= endIdx; i++) {
        d += `${i === ddStartIdx ? "M" : "L"}${xOf(i).toFixed(2)} ${yOf(arr[i]).toFixed(2)}`;
      }
      return d;
    };

    const gClip = E.svgEl("g", { "clip-path": "url(#v9DdClip)" });
    if (state.ddOvTiered) {
      gClip.appendChild(E.svgEl("path", { d: buildSlicePath(tieredNav), fill: "none", stroke: "#7AC29C", "stroke-width": narrow ? 1.4 : 1.7, "stroke-dasharray": "2 4", opacity: "0.86" }));
    }
    if (state.ddOvGmvp) {
      gClip.appendChild(E.svgEl("path", { d: buildSlicePath(gmvpNav), fill: "none", stroke: "#6CB7E6", "stroke-width": narrow ? 1.5 : 1.9, "stroke-dasharray": "6 4", opacity: "0.9" }));
    }
    const ivPathD = buildSlicePath(ivNav);
    gClip.appendChild(E.svgEl("path", { d: `${ivPathD} L${xOf(endIdx).toFixed(2)} ${base} L${xOf(ddStartIdx).toFixed(2)} ${base} Z`, fill: "url(#v9DdShade)" }));
    gClip.appendChild(E.svgEl("path", { d: ivPathD, fill: "none", stroke: "#FF906E", "stroke-width": narrow ? 1.9 : 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    gClip.appendChild(E.svgEl("circle", { cx: xOf(troughIdx), cy: yOf(troughNav), r: 3.2, fill: "#FF906E" }));
    svg.appendChild(gClip);

    // Single fixed Champagne Gold Peak Line (2025.08.25 · 1.8861)
    const py = yOf(peakNav);
    svg.appendChild(E.svgEl("line", { x1: L, x2: W - R, y1: py, y2: py, stroke: "#E6C384", "stroke-dasharray": "5 5", "stroke-width": 1.2 }));
    svg.appendChild(E.svgEl("circle", { cx: xOf(peakIdx), cy: py, r: 4, stroke: "#E6C384", fill: "#101719", "stroke-width": 2 }));
    svg.appendChild(tag(xOf(peakIdx) - 2, py - 10, `${dates[peakIdx].replaceAll("-", ".")}　前高 ${peakNav.toFixed(4)}`, "start", "#E6C384"));

    const cursorG = E.svgEl("g", { style: "pointer-events:none" });
    const gapLine = E.svgEl("line", { stroke: "#F4C39E", "stroke-width": 1.2, "stroke-dasharray": "3 3" });
    cursorG.appendChild(gapLine);
    cursorG.appendChild(E.svgEl("circle", { r: narrow ? 9 : 13, fill: "#FF906E", opacity: "0.17" }));
    cursorG.appendChild(E.svgEl("circle", { r: narrow ? 4 : 5, fill: "#101719", stroke: "#FF956F", "stroke-width": 2.4 }));
    svg.appendChild(cursorG);

    ddGeo = { W, H, L, R, base, count, xOf, yOf, clipRect, cursorG, gapLine };
    ddPaintedIdx = -1;
    paintDrawdownDay(ddManualIdx !== null ? ddManualIdx : ddStoryIdx);
  }

  function updateDdDayBadge(globalIdx) {
    if (!dom.ddDayBadge) return;
    let cls = "v9-dd-day-badge";
    let text = "";
    const exactAnchor = ddStopIndices.indexOf(globalIdx);

    if (ddPlaying) {
      cls += " is-inspect";
      text = "七月反弹回放中";
    } else if (ddPausedIdx !== null) {
      cls += " is-inspect";
      text = "已暂停回放 · 可继续或查日";
    } else if (ddManualIdx !== null) {
      cls += " is-inspect";
      text = "逐日观察 · 不改变左侧结论";
    } else if (exactAnchor >= 0) {
      cls += " is-anchor";
      text = `${ddStopNames[exactAnchor]} · 锚点`;
    } else {
      text = "区间过渡日";
    }

    const key = `${cls}|${text}`;
    if (key !== lastDdBadgeKey) {
      lastDdBadgeKey = key;
      dom.ddDayBadge.className = cls;
      dom.ddDayBadge.textContent = text;
    }
  }

  function paintDrawdownDay(globalIdx) {
    if (!ddGeo) return;
    const idx = clamp(globalIdx, ddStartIdx, endIdx);
    updateDdDayBadge(idx);
    if (idx === ddPaintedIdx) return;
    ddPaintedIdx = idx;

    const v = ivNav[idx];
    const ddVal = v / peakNav - 1;
    const ddText = Math.abs(ddVal) < 1e-6 ? "0.00%" : `−${(Math.abs(ddVal) * 100).toFixed(2)}%`;

    const cx = ddGeo.xOf(idx);
    const cy = ddGeo.yOf(v);
    ddGeo.clipRect.setAttribute("width", (cx + 0.5).toFixed(2));
    ddGeo.cursorG.setAttribute("transform", `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`);
    ddGeo.gapLine.setAttribute("y2", (ddGeo.yOf(peakNav) - cy).toFixed(2));

    if (dom.ddTime) {
      dom.ddTime.textContent = dates[idx].replaceAll("-", ".");
      dom.ddTime.dateTime = dates[idx];
    }
    if (dom.ddNav) dom.ddNav.textContent = v.toFixed(4);
    if (dom.ddDraw) dom.ddDraw.textContent = ddText;

    if (dom.ddOvReadout) {
      const parts = [];
      if (state.ddOvGmvp) {
        parts.push(`<span class="is-gm">GMVP ${gmvpNav[idx].toFixed(4)}（距自峰 ${E.fmtPct(gmvpUW.dd[idx], 2, true)}）</span>`);
      }
      if (state.ddOvTiered) {
        parts.push(`<span class="is-tiered">分层 ${tieredNav[idx].toFixed(4)}</span>`);
      }
      dom.ddOvReadout.hidden = parts.length === 0;
      dom.ddOvReadout.innerHTML = parts.join("");
    }

    if (dom.ddSvg) {
      dom.ddSvg.setAttribute("aria-valuenow", String(idx));
      dom.ddSvg.setAttribute("aria-valuetext", `${dates[idx]} 单位净值 ${v.toFixed(4)} 距前高 ${ddText}`);
    }
  }

  function updateDdPlayButton() {
    if (!dom.ddPlayBtn) return;
    if (reducedQuery.matches) dom.ddPlayBtn.textContent = "看七月末";
    else if (ddPlaying) dom.ddPlayBtn.textContent = "Ⅱ 暂停回放";
    else if (ddPausedIdx !== null) dom.ddPlayBtn.textContent = "▶ 继续回放";
    else dom.ddPlayBtn.textContent = "▶ 回放七月反弹";
  }

  function stopDdPlay(clearPause = true) {
    cancelAnimationFrame(ddPlayRaf);
    ddPlaying = false;
    if (clearPause) ddPausedIdx = null;
    updateDdPlayButton();
  }

  function clearDdManual() {
    stopDdPlay(true);
    ddManualIdx = null;
    if (dom.ddResumeBtn) dom.ddResumeBtn.hidden = true;
    paintDrawdownDay(ddStoryIdx);
  }

  function exploreDdDay(idx) {
    ddManualIdx = clamp(idx, peakIdx, endIdx);
    if (dom.ddResumeBtn) dom.ddResumeBtn.hidden = false;
    paintDrawdownDay(ddManualIdx);
  }

  function setActiveDdStopUI(stopIdx, settled) {
    ddActiveStop = stopIdx;
    ddSettledStop = settled ? stopIdx : -1;
    state.ddStop = stopIdx;
    dom.ddStepEls.forEach((el, i) => {
      el.classList.toggle("is-active", i === stopIdx);
      el.classList.toggle("is-settled", i === ddSettledStop);
    });
    dom.ddJumpBtns.forEach((btn) => {
      if (Number(btn.dataset.ddJump) === stopIdx) btn.setAttribute("aria-current", "step");
      else btn.removeAttribute("aria-current");
    });
  }

  // Round 9 CRITICAL FIX: Natural replay completion === clicking "03 七月"!
  // Sets date/curve/active tab/headline/conclusion all to July (2026-07-31 / 1.8117 / −3.94%),
  // clears "逐日观察" badge, updates URL cleanly, and ONLY runs if user did NOT interrupt!
  function finishDdPlayToJuly() {
    stopDdPlay(true);
    ddManualIdx = null;
    if (dom.ddResumeBtn) dom.ddResumeBtn.hidden = true;
    ddStoryIdx = julEndIdx;
    ddProgramLockStop = 2;
    ddProgramLockUntil = performance.now() + 650;
    heroScrollQuietUntil = performance.now() + 500;
    setActiveDdStopUI(2, true);
    state.section = "drawdown";
    state.ddStop = 2;
    paintDrawdownDay(julEndIdx);
    scrollToTarget("dd-july", true);
    lastScrollY = global.scrollY;
    callbacks.onStateChange(false);
  }

  function toggleDdPlay() {
    if (reducedQuery.matches) {
      jumpToDdStop(2);
      return;
    }
    if (ddPlaying) {
      const pauseAt = ddPaintedIdx >= troughIdx ? ddPaintedIdx : troughIdx;
      stopDdPlay(false);
      ddPausedIdx = pauseAt;
      updateDdPlayButton();
      updateDdDayBadge(pauseAt);
      return;
    }
    const from = ddPausedIdx !== null && ddPausedIdx < julEndIdx ? ddPausedIdx : troughIdx;
    cancelAnimationFrame(ddPlayRaf);
    ddPlaying = true;
    ddPausedIdx = null;
    exploreDdDay(from);
    updateDdPlayButton();

    const duration = 2400;
    const span = julEndIdx - troughIdx;
    const startMs = performance.now() - ((from - troughIdx) / span) * duration;

    const tick = (now) => {
      if (!ddPlaying) return;
      const u = clamp((now - startMs) / duration, 0, 1);
      exploreDdDay(troughIdx + Math.round(u * span));
      if (u < 1) {
        ddPlayRaf = requestAnimationFrame(tick);
      } else {
        finishDdPlayToJuly();
      }
    };
    ddPlayRaf = requestAnimationFrame(tick);
  }

  function jumpToDdStop(stopIdx) {
    const idx = clamp(stopIdx, 0, 3);
    clearDdManual();
    ddProgramLockStop = idx;
    ddProgramLockUntil = performance.now() + 900;
    heroScrollQuietUntil = performance.now() + 500;
    state.section = "drawdown";
    state.ddStop = idx;
    setActiveDdStopUI(idx, true);
    ddStoryIdx = ddStopIndices[idx];
    paintDrawdownDay(ddStoryIdx);
    scrollToTarget(ddStopIds[idx], false);
    callbacks.onStateChange(false);
  }

  // =========================================================================
  // VIEWPORT-GATED, CACHED UNIFIED SCROLL ENGINE (Zero Off-Screen Churn!)
  // =========================================================================
  function getStickyOffsetFor(el) {
    const headerH = parseFloat(getComputedStyle(dom.heroStage).top) || 50;
    if (global.innerWidth > 850 || !el) return headerH;
    if (el.closest("#drawdown") && dom.ddGraphic) {
      return headerH + dom.ddGraphic.getBoundingClientRect().height;
    }
    return headerH;
  }

  function computeDdProgress() {
    const els = dom.ddStepEls;
    if (els.length < 2) return { u: 0, activeIndex: 0, settled: true };
    const isMob = global.innerWidth <= 850;
    const stickyBottom = isMob ? getStickyOffsetFor(els[0]) : 0;
    const anchorY = isMob ? stickyBottom + 84 : global.innerHeight * 0.46;
    const centers = els.map((el) => {
      const r = el.getBoundingClientRect();
      return isMob ? r.top + 76 : r.top + r.height * 0.42;
    });

    if (anchorY <= centers[0]) return { u: 0, activeIndex: 0, settled: true };
    const last = centers.length - 1;
    if (anchorY >= centers[last]) return { u: last, activeIndex: last, settled: true };

    for (let i = 0; i < last; i++) {
      if (anchorY >= centers[i] && anchorY <= centers[i + 1]) {
        const span = Math.max(1, centers[i + 1] - centers[i]);
        const frac = clamp((anchorY - centers[i]) / span, 0, 1);
        const u = i + frac;
        const activeIndex = Math.round(u);
        const settled = Math.abs(u - activeIndex) < 0.08;
        return { u, activeIndex, settled };
      }
    }
    return { u: 0, activeIndex: 0, settled: true };
  }

  function updateScrollFrame(force = false) {
    rafId = 0;
    if (!isActive) return;

    const y = global.scrollY;
    const scrollDelta = Math.abs(y - lastScrollY);
    if (!force && scrollDelta > 8) {
      heroScrollQuietUntil = Math.max(heroScrollQuietUntil, performance.now() + 220);
      if (heroScrubActive) hideHeroScrub();
      // User actively scrolling cancels drawdown playback/scrubbing immediately (NEVER pulls user back!)
      if (ddPlaying || ddPausedIdx !== null || ddManualIdx !== null) {
        clearDdManual();
      }
    }
    lastScrollY = y;

    const vh = global.innerHeight;
    const headerH = parseFloat(getComputedStyle(dom.heroStage).top) || 50;

    // 1) Global reading progress hairline (write only if changed)
    const docMax = Math.max(1, document.documentElement.scrollHeight - vh);
    const progStr = clamp(y / docMax, 0, 1).toFixed(4);
    if (progStr !== lastProgStr && dom.progress) {
      lastProgStr = progStr;
      dom.progress.style.transform = `scaleX(${progStr})`;
    }

    // 2) Chapter 1 -> 2 Unified Hero Runway (viewport-gated!)
    const runwayRect = dom.heroRunway.getBoundingClientRect();
    const heroSpan = Math.max(1, dom.heroRunway.offsetHeight - dom.heroStage.offsetHeight);
    const heroP = clamp((headerH - runwayRect.top) / heroSpan, 0, 1);
    if (force || (runwayRect.bottom > -120 && runwayRect.top < vh + 120)) {
      updateHeroMotion(heroP, force);
    } else {
      lastHeroP = heroP;
    }

    // 3) Active Chapter Detection & Obsidian Header Polarity
    let activeChap = heroP >= 0.26 ? "execution" : "opening";
    for (let i = 2; i < CHAPTERS.length; i++) {
      const el = dom.chapterEls[i];
      if (!el) continue;
      if (el.getBoundingClientRect().top <= vh * 0.36) activeChap = CHAPTERS[i].id;
    }
    if (activeChap !== currentChapterId || force) {
      currentChapterId = activeChap;
      state.section = activeChap;
      dom.tocLinks.forEach((a) => {
        if (a.dataset.stSec === activeChap) a.setAttribute("aria-current", "step");
        else a.removeAttribute("aria-current");
      });
      const chObj = CHAPTERS.find((c) => c.id === activeChap) || CHAPTERS[0];
      setText("storyMobileTocLabel", `${chObj.num} ${chObj.label}`);
    }

    const ddRect = dom.drawdownSec.getBoundingClientRect();
    const shouldDark = ddRect.top <= headerH + 10 && ddRect.bottom > headerH + 24;
    if (shouldDark !== isDarkHeader || force) {
      isDarkHeader = shouldDark;
      document.body.classList.toggle("is-story-dark", shouldDark);
    }

    // 4) Chapter 5 Obsidian Drawdown (viewport-gated!)
    if (force || (ddRect.bottom > -140 && ddRect.top < vh + 140)) {
      const ddLocked = ddProgramLockStop >= 0 && performance.now() < ddProgramLockUntil;
      if (ddLocked) {
        if (ddActiveStop !== ddProgramLockStop || ddSettledStop !== ddProgramLockStop || force) {
          setActiveDdStopUI(ddProgramLockStop, true);
        }
        ddStoryIdx = ddStopIndices[ddProgramLockStop];
        if (ddManualIdx === null && !ddPlaying) {
          paintDrawdownDay(ddStoryIdx);
        }
      } else {
        if (ddProgramLockStop >= 0) clearDdProgramLock();
        const ddRes = computeDdProgress();
        if (ddRes.activeIndex !== ddActiveStop || (ddRes.settled ? ddRes.activeIndex : -1) !== ddSettledStop || force) {
          setActiveDdStopUI(ddRes.activeIndex, ddRes.settled);
        }

        const uDD = clamp(ddRes.u, 0, ddStopIndices.length - 1);
        if (reducedQuery.matches) {
          ddStoryIdx = ddStopIndices[ddRes.activeIndex];
        } else if (ddRes.settled) {
          ddStoryIdx = ddStopIndices[ddRes.activeIndex];
        } else {
          const seg = Math.min(ddStopIndices.length - 2, Math.floor(uDD));
          const frac = ease(uDD - seg);
          ddStoryIdx = Math.round(ddStopIndices[seg] + (ddStopIndices[seg + 1] - ddStopIndices[seg]) * frac);
        }
        if (ddManualIdx === null && !ddPlaying) {
          paintDrawdownDay(ddStoryIdx);
        }
      }
    }
  }

  function scheduleScroll() {
    if (!isActive || rafId) return;
    rafId = requestAnimationFrame(() => updateScrollFrame(false));
  }

  function scrollToHeroFraction(frac, instant = false) {
    const headerH = parseFloat(getComputedStyle(dom.heroStage).top) || 50;
    const runwayTop = global.scrollY + dom.heroRunway.getBoundingClientRect().top - headerH;
    const heroSpan = Math.max(1, dom.heroRunway.offsetHeight - dom.heroStage.offsetHeight);
    const targetY = Math.max(0, runwayTop + heroSpan * clamp(frac, 0, 1));
    global.scrollTo({
      top: targetY,
      behavior: instant || reducedQuery.matches ? "auto" : "smooth",
    });
  }

  function scrollToTarget(id, instant = false) {
    if (id === "opening") {
      scrollToHeroFraction(0, instant);
      return;
    }
    if (id === "execution") {
      scrollToHeroFraction(state.execManual && state.execWin ? 0.92 : 0.58, instant);
      return;
    }
    const el = document.getElementById(id);
    if (!el) return;
    const headerH = parseFloat(getComputedStyle(dom.heroStage).top) || 50;
    const isDdStep = el.classList.contains("v9-dd-step");
    let top;
    if (isDdStep && global.innerWidth > 850) {
      const rect = el.getBoundingClientRect();
      top = global.scrollY + rect.top + rect.height * 0.42 - global.innerHeight * 0.46;
    } else if (isDdStep) {
      const stickyBottom = getStickyOffsetFor(el);
      top = global.scrollY + el.getBoundingClientRect().top - stickyBottom - 8;
    } else {
      top = global.scrollY + el.getBoundingClientRect().top - headerH - 6;
    }
    const finalTop = Math.max(0, top);
    const farJump = Math.abs(finalTop - global.scrollY) > global.innerHeight * 1.15;
    const useAuto = instant || farJump || reducedQuery.matches;
    heroScrollQuietUntil = Math.max(heroScrollQuietUntil, performance.now() + 500);
    global.scrollTo({
      top: finalTop,
      behavior: useAuto ? "auto" : "smooth",
    });
    if (useAuto) lastScrollY = global.scrollY;
  }

  // Explicit TOC/chapter navigation (updates URL hash cleanly via replaceState!)
  function navigateToChapter(secId, dstop = null) {
    clearDdManual();
    state.section = secId;
    if (secId === "drawdown") {
      const stopIdx = typeof dstop === "number" ? clamp(dstop, 0, 3) : 0;
      ddProgramLockStop = stopIdx;
      ddProgramLockUntil = performance.now() + 850;
      state.ddStop = stopIdx;
      setActiveDdStopUI(stopIdx, true);
      ddStoryIdx = ddStopIndices[stopIdx];
      paintDrawdownDay(ddStoryIdx);
      scrollToTarget(ddStopIds[stopIdx], false);
    } else {
      clearDdProgramLock();
      scrollToTarget(secId, false);
    }
    callbacks.onStateChange(false);
  }

  // =========================================================================
  // RENDER ALL & LIFECYCLE
  // =========================================================================
  function renderAllStaticAndInteractive() {
    hydrateCopy();
    applyPickUI();
    renderBufferUI();
    renderRealCaseDrawer();
    renderSnapshotView();
    renderBankProgression();
    updateDdOverlayButtons();
    updateDdPlayButton();
    if (isActive) {
      buildHeroNavSvg();
      buildDrawdownChart();
      updateScrollFrame(true);
    }
  }

  function updateDdOverlayButtons() {
    const bGm = document.getElementById("v9DdOvGmvp");
    const bTi = document.getElementById("v9DdOvTiered");
    if (bGm) bGm.setAttribute("aria-pressed", String(state.ddOvGmvp));
    if (bTi) bTi.setAttribute("aria-pressed", String(state.ddOvTiered));
  }

  function setActive(active) {
    isActive = active;
    if (!active) {
      stopDdPlay(true);
      cancelAnimationFrame(rafId);
      rafId = 0;
      document.body.classList.remove("is-story-dark");
      isDarkHeader = false;
      return;
    }
    requestAnimationFrame(() => {
      buildHeroNavSvg();
      buildDrawdownChart();
      updateScrollFrame(true);
    });
  }

  function onResize() {
    if (!isActive) return;
    buildHeroNavSvg();
    buildDrawdownChart();
    updateScrollFrame(true);
  }

  // =========================================================================
  // INIT & EVENT WIRING
  // =========================================================================
  function cacheDom() {
    dom.progress = document.getElementById("storyProgress");
    dom.tocLinks = [...document.querySelectorAll(".story-toc-link[data-st-sec]")];
    dom.chapterEls = CHAPTERS.map((c) => document.getElementById(c.id));

    dom.heroRunway = document.getElementById("heroRunway");
    dom.heroStage = document.getElementById("v9Stage");
    dom.navLayer = document.getElementById("v9NavLayer");
    dom.navSvg = document.getElementById("v9NavSvg");
    dom.heroCopy = document.getElementById("v9HeroCopy");
    dom.heroStatus = document.getElementById("v9HeroStatus");
    dom.hoverPill = document.getElementById("v9HoverPill");
    dom.navDates = document.getElementById("v9NavDates");
    dom.navCaption = document.getElementById("v9NavCaption");

    dom.tagGm = document.getElementById("v9TagGm");
    dom.tagIv = document.getElementById("v9TagIv");
    dom.tagNavGm = document.getElementById("v9TagNavGm");
    dom.tagNavIv = document.getElementById("v9TagNavIv");
    dom.tagPickGm = document.getElementById("v9TagPickGm");
    dom.tagPickIv = document.getElementById("v9TagPickIv");
    dom.mobPickGm = document.getElementById("v9MobPickGm");
    dom.mobPickIv = document.getElementById("v9MobPickIv");

    dom.execLayer = document.getElementById("v9ExecLayer");
    dom.execHead = document.getElementById("v9ExecHead");
    dom.railsWrap = document.getElementById("v9RailsWrap");
    dom.execBottom = document.getElementById("v9ExecBottom");
    dom.railGm = document.getElementById("v9RailGm");
    dom.railIv = document.getElementById("v9RailIv");
    dom.barGmGhost = document.getElementById("v9BarGmGhost");
    dom.barGm1d = document.getElementById("v9BarGm1d");
    dom.barGm3d = document.getElementById("v9BarGm3d");
    dom.hairGm = document.getElementById("v9HairGm");
    dom.ghostTagGm = document.getElementById("v9GhostTagGm");
    dom.numGm = document.getElementById("v9NumGm");

    dom.barIvGhost = document.getElementById("v9BarIvGhost");
    dom.barIv1d = document.getElementById("v9BarIv1d");
    dom.barIv3d = document.getElementById("v9BarIv3d");
    dom.hairIv = document.getElementById("v9HairIv");
    dom.ghostTagIv = document.getElementById("v9GhostTagIv");
    dom.numIv = document.getElementById("v9NumIv");

    dom.winBtns = [...document.querySelectorAll("[data-v9-win]")];
    dom.capBtns = [...document.querySelectorAll("[data-v9-cap]")];
    dom.manualPill = document.getElementById("v9ManualPill");
    dom.stageNextBtn = document.getElementById("v9StageNextBtn");

    dom.tradeoffBody = document.getElementById("v9TradeoffBody");
    dom.closingEcho = document.getElementById("stClosingEcho");

    dom.drawdownSec = document.getElementById("drawdown");
    dom.ddGraphic = document.getElementById("v9DdGraphic");
    dom.ddStepEls = ddStopIds.map((id) => document.getElementById(id));
    dom.ddJumpBtns = [...document.querySelectorAll("[data-dd-jump]")];
    dom.ddDayBadge = document.getElementById("v9DdDayBadge");
    dom.ddTime = document.getElementById("v9DdTime");
    dom.ddNav = document.getElementById("v9DdNav");
    dom.ddDraw = document.getElementById("v9DdDraw");
    dom.ddOvReadout = document.getElementById("v9DdOvReadout");
    dom.ddSvg = document.getElementById("v9DdSvg");
    dom.ddPlayBtn = document.getElementById("v9DdPlayBtn");
    dom.ddResumeBtn = document.getElementById("v9DdResumeBtn");
  }

  function init(cbs) {
    callbacks = { ...callbacks, ...cbs };
    cacheDom();
    hydrateCopy();

    // Chapter 1: Endpoint tags & direct-on-curve pick + touch-safe on-demand hover/keyboard scrub
    for (const [label, choice] of [[dom.mobPickGm, "GMVP"], [dom.mobPickIv, "IV"]]) {
      label.parentElement.addEventListener("click", () => setPick(choice));
    }
    dom.tagGm.addEventListener("click", () => setPick("GMVP"));
    dom.tagIv.addEventListener("click", () => setPick("IV"));

    const navIdxFromX = (clientX) => {
      const rect = dom.navSvg.getBoundingClientRect();
      return Math.round(clamp((clientX - rect.left) / rect.width, 0, 1) * endIdx);
    };
    dom.navSvg.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || lastHeroP > 0.03) return;
      if (performance.now() < heroScrollQuietUntil) return;
      showHeroScrub(navIdxFromX(e.clientX));
    });
    dom.navSvg.addEventListener("pointerleave", () => hideHeroScrub());
    dom.navSvg.addEventListener("click", (e) => {
      const hit = e.target.closest("[data-v9-hit-pick]");
      if (hit) {
        setPick(hit.getAttribute("data-v9-hit-pick"));
        return;
      }
      if (e.pointerType === "touch" || global.innerWidth <= 850) {
        showHeroScrub(navIdxFromX(e.clientX));
      }
    });
    dom.navSvg.addEventListener("keydown", (e) => {
      const cur = heroScrubActive ? heroScrubIdx : endIdx;
      const step = e.shiftKey ? 1 : 10;
      if (e.key === "ArrowLeft") { e.preventDefault(); showHeroScrub(cur - step); }
      else if (e.key === "ArrowRight") { e.preventDefault(); showHeroScrub(cur + step); }
      else if (e.key === "Home") { e.preventDefault(); showHeroScrub(0); }
      else if (e.key === "End") { e.preventDefault(); showHeroScrub(endIdx); }
      else if (e.key === "Escape") { e.preventDefault(); hideHeroScrub(); }
    });

    // Chapter 2: Manual Execution Controls (CRITICAL Round 9 Inheritance Fix!)
    dom.capBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const eff = getEffectiveExecState(lastHeroP); // Inherit CURRENT on-screen window!
        state.execManual = true;
        state.execCap = btn.dataset.v9Cap;
        state.execWin = eff.win;
        state.section = "execution";
        renderExecScenario(lastHeroP, true);
        callbacks.onStateChange(false);
      });
    });
    dom.winBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const eff = getEffectiveExecState(lastHeroP); // Inherit CURRENT on-screen cap!
        state.execManual = true;
        state.execCap = eff.cap;
        state.execWin = Number(btn.dataset.v9Win);
        state.section = "execution";
        renderExecScenario(lastHeroP, true);
        callbacks.onStateChange(false);
      });
    });
    const resetExecBtn = document.getElementById("v9ExecResetBtn");
    if (resetExecBtn) {
      resetExecBtn.addEventListener("click", () => {
        state.execManual = false;
        state.execCap = "3";
        state.execWin = lastHeroP >= 0.74 ? 1 : 0;
        renderExecScenario(lastHeroP, true);
        dom.winBtns[state.execWin].focus({preventScroll:true});
        callbacks.onStateChange(false);
      });
    }

    const openExecLab = () => {
      const eff = getEffectiveExecState(lastHeroP);
      callbacks.onOpenResearch({
        tab: "execution",
        cap: eff.cap,
        win: eff.win,
        focusTarget: "leStressCard",
      });
    };
    document.querySelectorAll("[data-v9-deep-exec]").forEach((btn) => {
      btn.addEventListener("click", openExecLab);
    });
    const execNwBtn = document.getElementById("v9ExecNwBtn");
    if (execNwBtn) execNwBtn.addEventListener("click", (e) => callbacks.onOpenEvidence("stats", e.currentTarget));

    // Bottom Stage Continuation Button
    dom.stageNextBtn.addEventListener("click", () => {
      const act = dom.stageNextBtn.dataset.v9NextAction;
      if (act === "to-1d") {
        state.section = "execution";
        scrollToHeroFraction(0.58, false);
        callbacks.onStateChange(false);
      } else if (act === "to-3d") {
        state.section = "execution";
        scrollToHeroFraction(0.92, false);
        callbacks.onStateChange(false);
      } else {
        scrollToTarget("exec-tradeoff", false);
      }
    });

    // Chapter 3: Dual-Track Buffer Experiment
    const setRank = (r) => {
      state.rank = clamp(r, 1, 90);
      renderBufferUI();
      callbacks.onStateChange(false);
    };
    document.getElementById("stBufDown").addEventListener("click", () => setRank(state.rank - 1));
    document.getElementById("stBufUp").addEventListener("click", () => setRank(state.rank + 1));
    document.getElementById("stBufSlider").addEventListener("input", (e) => setRank(Number(e.target.value)));
    document.querySelectorAll("[data-st-rank]").forEach((btn) => {
      btn.addEventListener("click", () => setRank(Number(btn.dataset.stRank)));
    });
    document.querySelectorAll("[data-st-role]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.role = btn.dataset.stRole;
        renderBufferUI();
        callbacks.onStateChange(false);
      });
    });
    document.querySelectorAll(".st-buf-track").forEach((track) => {
      let dragging = false;
      const updateFromX = (clientX) => {
        const rect = track.getBoundingClientRect();
        setRank(Math.round(1 + clamp((clientX - rect.left) / rect.width, 0, 1) * 89));
      };
      track.addEventListener("pointerdown", (e) => {
        dragging = true;
        track.setPointerCapture(e.pointerId);
        updateFromX(e.clientX);
      });
      track.addEventListener("pointermove", (e) => { if (dragging) updateFromX(e.clientX); });
      track.addEventListener("lostpointercapture", () => { dragging = false; });
    });
    document.getElementById("stRealCaseBtns").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-st-case]");
      if (!btn) return;
      state.activeCaseCode = state.activeCaseCode === btn.dataset.stCase ? null : btn.dataset.stCase;
      renderRealCaseDrawer();
    });
    document.getElementById("stBufM1Btn").addEventListener("click", (e) => callbacks.onOpenEvidence("m1", e.currentTarget));

    // Chapter 4: Snapshot & Bank Progression
    document.querySelectorAll("[data-st-snap]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.snapMode = btn.dataset.stSnap;
        renderSnapshotView();
      });
    });
    document.getElementById("stBankToggleGmvp").addEventListener("click", () => {
      state.bankShowGmvp = !state.bankShowGmvp;
      renderBankProgression();
    });
    document.getElementById("stBankToggleZz").addEventListener("click", () => {
      state.bankShowZz = !state.bankShowZz;
      renderBankProgression();
    });
    document.getElementById("stBankDeepBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({
        tab: "risk",
        rbtab: state.bankShowZz ? "crosspool" : "samepool",
        focusTarget: "lrBankCard",
      });
    });

    // Chapter 5: Drawdown Classroom Nodes, Playback, Overlays & Calendar Link
    dom.ddJumpBtns.forEach((btn) => {
      btn.addEventListener("click", () => jumpToDdStop(Number(btn.dataset.ddJump)));
    });
    dom.ddPlayBtn.addEventListener("click", toggleDdPlay);
    dom.ddResumeBtn.addEventListener("click", clearDdManual);
    document.getElementById("v9DdOvGmvp").addEventListener("click", () => {
      state.ddOvGmvp = !state.ddOvGmvp;
      updateDdOverlayButtons();
      buildDrawdownChart();
      callbacks.onStateChange(false);
    });
    document.getElementById("v9DdOvTiered").addEventListener("click", () => {
      state.ddOvTiered = !state.ddOvTiered;
      updateDdOverlayButtons();
      buildDrawdownChart();
      callbacks.onStateChange(false);
    });

    const openJuneJulyCalendar = () => {
      const carry = ["iv"];
      if (state.ddOvGmvp) carry.push("gmvp");
      if (state.ddOvTiered) carry.push("tiered");
      if (carry.length === 1) carry.push("gmvp", "tiered", "hs");
      else carry.push("hs");
      callbacks.onOpenResearch({
        tab: "calendar",
        strat: "iv",
        basis: "abs",
        start: "2026-06-01",
        end: "2026-07-31",
        series: carry,
        focusTarget: "lcRangeSection",
      });
    };
    document.querySelectorAll("[data-st-open-jun-jul]").forEach((btn) => {
      btn.addEventListener("click", openJuneJulyCalendar);
    });

    // Drawdown pointer & keyboard scrub (cancels playback cleanly; never blocks vertical touch scroll!)
    const ddIdxFromX = (clientX) => {
      if (!ddGeo) return ddStoryIdx;
      const rect = dom.ddSvg.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left - ddGeo.L) / (ddGeo.W - ddGeo.R - ddGeo.L), 0, 1);
      return ddStartIdx + Math.round(ratio * ddGeo.count);
    };
    dom.ddSvg.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") {
        stopDdPlay(true);
        exploreDdDay(ddIdxFromX(e.clientX));
        return;
      }
      ddScrubbing = true;
      dom.ddSvg.setPointerCapture(e.pointerId);
      stopDdPlay(true);
      exploreDdDay(ddIdxFromX(e.clientX));
    });
    dom.ddSvg.addEventListener("pointermove", (e) => {
      if (ddScrubbing || (e.pointerType === "mouse" && !ddPlaying)) {
        if (performance.now() < heroScrollQuietUntil) return;
        if (ddPausedIdx !== null) stopDdPlay(true);
        exploreDdDay(ddIdxFromX(e.clientX));
      }
    });
    dom.ddSvg.addEventListener("lostpointercapture", () => { ddScrubbing = false; });
    dom.ddSvg.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse" && !ddScrubbing && !ddPlaying && ddPausedIdx === null) {
        clearDdManual();
      }
    });
    dom.ddSvg.addEventListener("keydown", (e) => {
      const cur = ddManualIdx !== null ? ddManualIdx : ddStoryIdx;
      const step = e.shiftKey ? 1 : 5;
      if (e.key === "ArrowRight") { e.preventDefault(); stopDdPlay(true); exploreDdDay(cur + step); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stopDdPlay(true); exploreDdDay(cur - step); }
      else if (e.key === "Home") { e.preventDefault(); stopDdPlay(true); exploreDdDay(peakIdx); }
      else if (e.key === "End") { e.preventDefault(); stopDdPlay(true); exploreDdDay(endIdx); }
      else if (e.key === "Escape") { e.preventDefault(); clearDdManual(); }
    });

    // Internal anchor links inside Drawdown narrative
    document.querySelectorAll("[data-st-jump]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        const target = link.dataset.stJump;
        const ddIdx = ddStopIds.indexOf(target);
        if (ddIdx >= 0) jumpToDdStop(ddIdx);
        else navigateToChapter(target);
      });
    });

    // Chapter 6: Problem-indexed evidence links
    document.querySelectorAll("[data-st-ev-lab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const spec = btn.dataset.stEvLab;
        if (spec === "jun-jul") openJuneJulyCalendar();
        else if (spec === "weighting") callbacks.onOpenResearch({ tab: "weighting", layer: "v4_30", fee: "net_10bp", stage: "all" });
        else if (spec === "execution") openExecLab();
        else if (spec === "holdings") callbacks.onOpenResearch({ tab: "holdings", htab: "space", stock: "601009.SH" });
        else if (spec === "risk") callbacks.onOpenResearch({ tab: "risk", rbtab: "samepool", focusTarget: "lrBankCard" });
        else if (spec === "qa") callbacks.onOpenResearch({ tab: "qa" });
      });
    });
    document.querySelectorAll("[data-st-ev-pres]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const spec = btn.dataset.stEvPres;
        if (spec === "express") callbacks.onOpenPresentation({ act: 1, express: true, expressStep: 0 });
        else callbacks.onOpenPresentation({ act: 1, express: false });
      });
    });
    document.querySelectorAll("[data-st-ev-drawer]").forEach((btn) => {
      btn.addEventListener("click", (e) => callbacks.onOpenEvidence(btn.dataset.stEvDrawer, e.currentTarget));
    });

    // Passive scroll, user-gesture interrupt & reduced motion listeners
    global.addEventListener("scroll", scheduleScroll, { passive: true });
    const onUserScrollIntent = () => {
      clearDdProgramLock();
      if (ddPlaying) clearDdManual();
    };
    global.addEventListener("wheel", onUserScrollIntent, { passive: true });
    global.addEventListener("touchstart", onUserScrollIntent, { passive: true });
    reducedQuery.addEventListener("change", () => {
      clearDdManual();
      updateDdPlayButton();
      updateScrollFrame(true);
    });

    renderAllStaticAndInteractive();
  }

  global.M4Story = {
    init,
    setActive,
    onResize,
    getState,
    snapshot,
    restoreSnapshot,
    getReturnLabel,
    writeParams,
    loadParams,
    scrollToTarget,
    navigateToChapter,
    jumpToDdStop,
    renderAllStaticAndInteractive,
    CHAPTERS,
    ddStopIds,
  };
})(window);
