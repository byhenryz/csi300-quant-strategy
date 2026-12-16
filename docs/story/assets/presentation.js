/* ==========================================================================
   EnTech · M4 Five-Act Presentation Controller (Release v3)
   Implements ALL 6 Round 2 independent audit fixes + lossless deep links
   into Research Lab.
   ========================================================================== */
(function (global) {
  "use strict";

  const E = global.M4Engine;
  const DS = E.DS;
  const dates = E.dates;
  const endIdx = dates.length - 1;

  // Decoded real series (net_10bp default)
  const ivNav = E.getSeries("iv", "net_10bp");
  const gmvpNav = E.getSeries("gmvp", "net_10bp");
  const tieredNav = E.getSeries("tiered", "net_10bp");
  const hs300Nav = E.getSeries("hs", "net_10bp");

  const ivUW = E.computeUnderwater(ivNav, "iv_net10");
  const gmvpUW = E.computeUnderwater(gmvpNav, "gmvp_net10");
  const hs300UW = E.computeUnderwater(hs300Nav, "hs_net10");

  const peakIdx = ivUW.peakIdx; // 2025-08-25
  const troughIdx = ivUW.troughIdx; // 2026-06-30
  const m2606 = E.computeMonth(ivNav, "2026-06");
  const m2607 = E.computeMonth(ivNav, "2026-07");
  const julEndIdx = m2607.endIdx; // 2026-07-31
  const peakNav = ivNav[peakIdx];
  const reqRebound = peakNav / ivNav[troughIdx] - 1;

  const ddStops = [
    {
      idx: peakIdx,
      date: dates[peakIdx],
      short: "25-08-25 前高",
      tag: "节点 01 / 04 · 样本前高水位",
      nextLabel: `下一步：推进至 ${dates[troughIdx]} 最深谷底`,
      headline: `${dates[peakIdx]}：IV 净值创下全期高点 ${E.fmtNav(peakNav, 4)}`,
      body: `至此累计净收益达 ${E.fmtPct(peakNav - 1, 2, true)}，站在全期高水位线（0.00%）上。此后市场风格转向高弹性成长，偏防御的价值低波组合进入持续回撤阶段。`,
    },
    {
      idx: troughIdx,
      date: dates[troughIdx],
      short: "26-06-30 谷底",
      tag: "节点 02 / 04 · 最深回撤谷底",
      nextLabel: `下一步：推进至 ${dates[julEndIdx]}（7 月反弹）`,
      headline: `${dates[troughIdx]}：水下历时 ${troughIdx - peakIdx} 个交易日，回撤达 ${E.fmtPct(ivUW.maxDD, 2, true)}`,
      body: `净值自 ${E.fmtNav(peakNav, 4)} 回落至 ${E.fmtNav(ivNav[troughIdx], 4)}，其中 2026 年 6 月单月 ${E.fmtPct(m2606.ret, 2, true)}。此时暂未揭晓 7 月与样本末走势，可点击「下一步」或切换「全期轨迹」继续检验。`,
    },
    {
      idx: julEndIdx,
      date: dates[julEndIdx],
      short: "26-07-31 反弹",
      tag: "节点 03 / 04 · 7 月单月反弹",
      nextLabel: `下一步：推进至 ${dates[endIdx]} 样本终点`,
      headline: `2026 年 7 月单月 ${E.fmtPct(m2607.ret, 2, true)}，按 2025-08-25 前高仍处 ${E.fmtPct(ivNav[julEndIdx] / peakNav - 1, 2, true)} 水下`,
      body: `从 −15.23% 谷底回到前高需要上涨 ${E.fmtPct(reqRebound, 2, true)}。7 月末净值反弹至 ${E.fmtNav(ivNav[julEndIdx], 4)}，明显收窄失地，但仍低于 ${E.fmtNav(peakNav, 4)}，不能将单月反弹表述为完全修复。`,
    },
    {
      idx: endIdx,
      date: dates[endIdx],
      short: "26-10-30 样本末",
      tag: "节点 04 / 04 · 样本终点",
      nextLabel: "进入第五幕：验证与边界",
      headline: `${dates[endIdx]} 样本末收于 ${E.fmtNav(ivNav[endIdx], 4)}，距前高仍差 ${E.fmtPct(ivNav[endIdx] / peakNav - 1, 2, true)}`,
      body: `自 2025-08-25 前高起算，至样本末累计水下 ${endIdx - peakIdx} 个交易日，尚差 ${E.fmtNav(peakNav - ivNav[endIdx], 4)} 未创新高（同期 GMVP 距自身 2025-11-12 前高亦差 ${E.fmtPct(gmvpUW.terminalDD, 2, true)}）。`,
    },
  ];

  const EXPRESS_META = [
    { label: "第 1 / 5 步 · 开场初选" },
    { label: "第 2 / 5 步 · 3 亿单日" },
    { label: "第 3 / 5 步 · 三日拆单" },
    { label: "第 4 / 5 步 · 团队判断" },
    { label: "第 5 / 5 步 · 银行集中" },
  ];

  const defaultState = () => ({
    act: 1,
    express: false,
    expressStep: 0,
    pick: null, // null | 'IV' | 'GMVP'
    a1Cursor: endIdx,
    // Act 2
    a2Sub: 0, // 0=bars, 1=verdict revealed
    cap: "3", // '1'|'2'|'3'|'5'|'10'
    win: 0, // 0=1d, 1=3d, 2=5d
    // Act 3
    rank: 51,
    role: "incumbent", // 'incumbent' | 'newcomer'
    m1Clean: true,
    // Act 4
    a4Sub: 0, // 0=4A bank, 1=4B drawdown
    bankTab: "headline", // 'headline' | 'samepool' | 'crosspool'
    ddStop: 1, // 0..3
    ddCursor: troughIdx,
    ddHoverIdx: null, // ephemeral hover (NEVER persisted!)
    ddLockIdx: null, // explicitly clicked observation date (persisted in URL!)
    ddMode: "underwater", // 'underwater' | 'nav'
    ddReveal: "progressive", // 'progressive' | 'full'
    ddGMVP: false,
    ddHS300: false,
  });

  let state = defaultState();
  let callbacks = {
    onStateChange: () => {},
    onOpenResearch: () => {},
    onOpenEvidence: () => {},
  };

  function getState() {
    return state;
  }

  function snapshot() {
    return { ...state, ddHoverIdx: null, scrollY: window.scrollY };
  }

  function restoreSnapshot(snap) {
    if (!snap) return;
    const { scrollY, ...rest } = snap;
    state = { ...defaultState(), ...rest, ddHoverIdx: null };
    renderAll(false);
    if (typeof scrollY === "number") {
      requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: "auto" }));
    }
  }

  function formatReturnLabel(st = state, compact = false) {
    const cnNum = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五" };
    const n = cnNum[st.act] || String(st.act);
    if (st.express) {
      const exShort = ["初选", "3亿单日", "三日拆单", "团队判断", "银行集中"][st.expressStep] || "";
      return compact ? `← 返回 90秒` : `← 返回 90 秒 · ${exShort}`;
    }
    if (compact) return `← 返回第${n}幕`;
    if (st.act === 4 && st.a4Sub === 1) {
      const stopShort = ["前高水位", "6 月谷底", "7 月反弹", "样本终点"][st.ddStop] || "回撤回放";
      return `← 返回第${n}幕 · ${stopShort}`;
    }
    if (st.act === 4) return `← 返回第${n}幕 · 银行集中`;
    if (st.act === 2) {
      const wn = ["单日", "三日", "五日"][st.win];
      return `← 返回第${n}幕 · ${st.cap}亿${wn}`;
    }
    if (st.act === 3) return `← 返回第${n}幕 · 第 ${st.rank} 名`;
    if (st.act === 1) return `← 返回第${n}幕 · 方案选择`;
    return `← 返回第${n}幕 · 验证边界`;
  }

  function getReturnLabel(snapOverride = null) {
    return formatReturnLabel(snapOverride || state, false);
  }

  function getShortReturnLabel(snapOverride = null) {
    const st = snapOverride || state;
    if (window.innerWidth <= 680) return formatReturnLabel(st, true);
    return formatReturnLabel(st, false);
  }

  // =========================================================================
  // URL ENCODE / DECODE (Fixes Round 2 Reload Loss + Backward Compatible!)
  // =========================================================================
  function writeParams(p) {
    p.set("act", String(state.act));
    if (state.express) p.set("ex", String(state.expressStep));
    if (state.pick) p.set("pick", state.pick);
    if (state.a2Sub) p.set("a2", "1");
    if (state.cap !== "3") p.set("cap", state.cap);
    if (state.win !== 0) p.set("win", String(state.win));
    if (state.rank !== 51) p.set("rank", String(state.rank));
    if (state.role !== "incumbent") p.set("role", state.role);
    if (state.a4Sub) p.set("a4", "1");
    if (state.bankTab !== "headline") p.set("bt", state.bankTab);
    if (state.ddStop !== 1) p.set("stop", String(state.ddStop));
    if (state.ddMode !== "underwater") p.set("ddm", state.ddMode);
    if (state.ddReveal !== "progressive") p.set("ddr", state.ddReveal);
    const ov = [];
    if (state.ddGMVP) ov.push("gmvp");
    if (state.ddHS300) ov.push("hs");
    if (ov.length) p.set("ov", ov.join(","));
    if (state.ddLockIdx !== null && state.ddLockIdx >= 0 && state.ddLockIdx <= endIdx) {
      p.set("ddlock", dates[state.ddLockIdx]);
    }
  }

  function loadParams(p) {
    state = defaultState();
    const act = Number(p.get("act"));
    if (act >= 1 && act <= 5) state.act = act;
    if (p.has("ex")) {
      state.express = true;
      state.expressStep = Math.max(0, Math.min(4, Number(p.get("ex")) || 0));
      applyCanonicalExpressFields(state.expressStep);
    }
    const pick = p.get("pick");
    if (pick === "IV" || pick === "GMVP") state.pick = pick;
    state.a2Sub = p.get("a2") === "1" ? 1 : 0;
    const cap = p.get("cap");
    if (cap && cap in DS.capacity.stress.iv) state.cap = cap;
    const win = Number(p.get("win"));
    if (win === 0 || win === 1 || win === 2) state.win = win;
    const rank = Number(p.get("rank"));
    if (rank >= 1 && rank <= 90) state.rank = rank;
    const role = p.get("role");
    if (role === "incumbent" || role === "newcomer") state.role = role;
    state.a4Sub = p.get("a4") === "1" ? 1 : 0;
    const bt = p.get("bt");
    if (bt === "headline" || bt === "samepool" || bt === "crosspool") state.bankTab = bt;
    const stop = Number(p.get("stop"));
    if (!Number.isNaN(stop) && p.has("stop") && stop >= 0 && stop <= 3) {
      state.ddStop = stop;
      state.ddCursor = ddStops[stop].idx;
    }
    if (p.get("ddm") === "nav") state.ddMode = "nav";
    if (p.get("ddr") === "full") state.ddReveal = "full";
    // Restore overlays (FIXED!)
    const ov = (p.get("ov") || "").split(",").filter(Boolean);
    state.ddGMVP = ov.includes("gmvp") || p.get("ddg") === "1";
    state.ddHS300 = ov.includes("hs") || p.get("ddh") === "1";
    // Restore explicitly locked date (not temporary hover!)
    const lockDate = p.get("ddlock");
    if (lockDate) {
      const idx = E.findDateIndex(lockDate);
      if (idx >= 0) {
        const lim = state.ddReveal === "progressive" ? ddStops[state.ddStop].idx : endIdx;
        state.ddLockIdx = Math.min(idx, lim);
        state.ddCursor = state.ddLockIdx;
      }
    }
  }

  // =========================================================================
  // HYDRATE VERIFIED METRICS (Zero Hardcoding)
  // =========================================================================
  function hydrateStatic() {
    const ivP = DS.perf.IV.net_10bp.all;
    const gmP = DS.perf.GMVP.net_10bp.all;
    const ewP = DS.perf["等权"].net_10bp.all;
    const ivD = DS.diag.IV;
    const gmD = DS.diag.GMVP;

    // Act 1
    document.getElementById("a1AnnIV").textContent = E.fmtPct(ivP.ann);
    document.getElementById("a1DdIV").textContent = E.fmtPct(ivP.dd);
    document.getElementById("a1AnnGMVP").textContent = E.fmtPct(gmP.ann);
    document.getElementById("a1DdGMVP").textContent = E.fmtPct(gmP.dd);
    const annDiff = (gmP.ann - ivP.ann) * 100;
    const ddDiff = (gmP.dd - ivP.dd) * 100; // signed GMVP - IV (>0 means GMVP drawdown is shallower)
    document.getElementById("a1DiffLine").innerHTML =
      `GMVP 全期净几何年化高 <strong>${E.fmtNum(annDiff, 2)} pp</strong>、回撤浅 <strong>${E.fmtNum(ddDiff, 2)} pp</strong>。<br>如果还得在一天内完成 <strong>3 亿元</strong> 组合的调仓，你会改选吗？`;

    // Act 2
    document.getElementById("a2TurnIV").textContent = E.fmtPct(ivP.turn, 2, false);
    document.getElementById("a2TurnGMVP").innerHTML = `${E.fmtPct(gmP.turn, 2, false)}<small>约为 IV 的 ${E.fmtNum(gmP.turn / ivP.turn, 1)} 倍</small>`;
    document.getElementById("a2EffIV").innerHTML = `${E.fmtNum(ivD.eff_n_mean, 1)} 只<small>权重较分散（${ivD.hit_cap7_max} 次顶满 7%）</small>`;
    document.getElementById("a2EffGMVP").innerHTML = `${E.fmtNum(gmD.eff_n_mean, 1)} 只<small>权重更集中（均 ${E.fmtNum(gmD.hit_cap7_mean, 1)} 只顶满 7%）</small>`;
    document.getElementById("a2Cap1IV").innerHTML = `${E.fmtNum(DS.capacity.v4.m4_30_iv.p10_1d_5pct_yi, 2)} 亿<small>五日清仓 ${E.fmtNum(DS.capacity.v4.m4_30_iv.p10_5d_liq_yi, 2)} 亿</small>`;
    document.getElementById("a2Cap1GMVP").innerHTML = `${E.fmtNum(DS.capacity.v4.m4_30_gmvp.p10_1d_5pct_yi, 2)} 亿<small>五日清仓 ${E.fmtNum(DS.capacity.v4.m4_30_gmvp.p10_5d_liq_yi, 2)} 亿</small>`;
    document.getElementById("a2RefIV").textContent = `${E.fmtPct(ivP.ann)} / ${E.fmtPct(ivP.dd)}`;
    document.getElementById("a2RefGMVP").textContent = `${E.fmtPct(gmP.ann)} / ${E.fmtPct(gmP.dd)}`;

    // Act 3 compact summary + real case buttons
    const ann50 = DS.base_metrics.hs.M4.ann_geom;
    const tTrunc = DS.holdings.tracking[2].turn;
    const tBuf = DS.holdings.tracking[1].turn;
    document.getElementById("a3CompactFact").innerHTML =
      `同池年化阶梯：50股等权 <strong>${E.fmtPct(ann50)}</strong> → 30股等权 <strong>${E.fmtPct(ewP.ann)}</strong> → 30股 IV <strong class="is-iv">${E.fmtPct(ivP.ann)}</strong>` +
      ` ｜ 30股分层加 45 名缓冲换手 ${E.fmtPct(tTrunc, 2, false)} → ${E.fmtPct(tBuf, 2, false)}`;

    const rb = DS.holdings.rebalance_summary;
    document.getElementById("a3RealCaseBtns").innerHTML = rb.buffer_retained
      .map(
        (rec) =>
          `<button type="button" class="preset-pill is-case" data-case-rank="${rec.full_universe_rank}" data-case-code="${rec.code}">${rec.name} · 全池第 ${rec.full_universe_rank}</button>`
      )
      .join("");

    // Act 4A static side readout
    const indIV = DS.industry.v4_summary.IV;
    document.getElementById("a4DaysIV").textContent = `${indIV.bank_over_35pct_days} / ${DS.meta.n_days} 天`;

    // Act 5
    const ivVal = DS.perf.IV.net_10bp.validation;
    const gmVal = DS.perf.GMVP.net_10bp.validation;
    const ivSeen = DS.perf.IV.net_10bp.seen;
    const gmSeen = DS.perf.GMVP.net_10bp.seen;
    document.getElementById("a5ValMetric").textContent = `IV ${E.fmtPct(ivVal.ann)} · GMVP ${E.fmtPct(gmVal.ann)}`;
    document.getElementById("a5SeenMetric").textContent = `IV ${E.fmtPct(ivSeen.ann)} · GMVP ${E.fmtPct(gmSeen.ann)}`;
    document.getElementById("a5SnowDate").textContent = `${DS.snow.build} 建仓 · ${DS.snow.date} 归档`;
    document.getElementById("a5SnowMetric").textContent = `净值 ${E.fmtNav(DS.snow.nav, 4)}（累计 ${E.fmtPct(DS.snow.cum, 2, true)}）`;

    document.getElementById("a5TeamList").innerHTML = DS.meta.members
      .map((m) => `<div><strong>${m.name}</strong> · ${m.role}</div>`)
      .join("");
    document.getElementById("a5CourseMeta").textContent =
      `${DS.meta.brand} ｜ ${DS.meta.course} ｜ 指导教师：${DS.meta.instructor}`;
  }

  // =========================================================================
  // ACT 1: CHOICE & TWIN NAV CHART
  // =========================================================================
  let a1Geo = null;

  function renderAct1UI() {
    document.getElementById("a1ColIV").classList.toggle("is-picked", state.pick === "IV");
    document.getElementById("a1ColGMVP").classList.toggle("is-picked", state.pick === "GMVP");
    document.querySelectorAll("[data-pick]").forEach((btn) => {
      const active = btn.dataset.pick === state.pick;
      btn.setAttribute("aria-pressed", String(active));
      btn.textContent = active ? `✓ 已选 ${btn.dataset.pick}` : `选 ${btn.dataset.pick}`;
    });
    document.getElementById("a1PickHint").textContent = state.pick
      ? `已标记你的初选（${state.pick}），下一步进入 3 亿元单日执行约束检验；不记录个人信息。`
      : "可先点选一方，也可直接跳过进入 3 亿元单日执行约束检验；不记录个人信息。";
  }

  function drawAct1Chart() {
    const svg = document.getElementById("act1Svg");
    if (!svg || document.getElementById("act1").hidden || document.getElementById("presStage").hidden) return;
    const rect = svg.getBoundingClientRect();
    const W = Math.max(300, Math.round(rect.width || 1180));
    const H = Math.max(220, Math.round(rect.height || 336));
    const isNarrow = W < 540;

    const pad = { top: 22, right: isNarrow ? 88 : 148, bottom: 28, left: isNarrow ? 38 : 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const minV = 0.96;
    const maxV = 2.02;
    const xOf = (i) => pad.left + (i / endIdx) * plotW;
    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    const seenIdx = E.findDateIndex(DS.meta.seen_start);
    if (seenIdx > 0) {
      const sx = xOf(seenIdx);
      svg.appendChild(E.svgEl("rect", { x: sx, y: pad.top, width: pad.left + plotW - sx, height: plotH, fill: "rgba(25,27,27,0.032)" }));
      svg.appendChild(E.svgEl("line", { x1: sx, y1: pad.top, x2: sx, y2: pad.top + plotH, stroke: "rgba(25,27,27,0.16)", "stroke-dasharray": "4 4" }));
      if (!isNarrow) {
        svg.appendChild(E.svgEl("text", { x: pad.left + (sx - pad.left) * 0.5, y: pad.top + 14, "text-anchor": "middle", "font-size": 12, fill: "#6C7173" }, "验证期 2023–2024"));
        svg.appendChild(E.svgEl("text", { x: sx + (pad.left + plotW - sx) * 0.5, y: pad.top + 14, "text-anchor": "middle", "font-size": 12, fill: "#6C7173" }, "历史留后区间 2025–2026.10"));
      }
    }

    [1.0, 1.25, 1.5, 1.75, 2.0].forEach((v) => {
      const y = yOf(v);
      const isBase = Math.abs(v - 1.0) < 1e-6;
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: pad.left + plotW, y2: y, stroke: isBase ? "rgba(25,27,27,0.28)" : "rgba(25,27,27,0.09)", "stroke-width": isBase ? 1.2 : 1 }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", "font-size": isNarrow ? 11 : 12, fill: isBase ? "#191B1B" : "#6C7173", "font-family": "var(--mono)" }, v.toFixed(2)));
    });

    const tickDates = isNarrow
      ? ["2023-01-09", "2024-01-02", "2025-01-02", "2026-01-05"]
      : ["2023-01-09", "2024-01-02", "2025-01-02", "2026-01-05", "2026-10-30"];
    const minGap = isNarrow ? 44 : 70;
    let prevX = -Infinity;
    tickDates.forEach((td, i) => {
      const idx = dates.findIndex((d) => d >= td);
      if (idx < 0) return;
      const x = xOf(idx);
      const isLast = !isNarrow && i === tickDates.length - 1;
      if (x - prevX < minGap) return;
      prevX = x;
      svg.appendChild(E.svgEl("line", { x1: x, y1: pad.top + plotH, x2: x, y2: pad.top + plotH + 5, stroke: "rgba(25,27,27,0.25)" }));
      svg.appendChild(E.svgEl("text", { x, y: pad.top + plotH + 19, "text-anchor": idx === 0 ? "start" : isLast ? "end" : "middle", "font-size": isNarrow ? 11 : 12, fill: "#6C7173", "font-family": "var(--mono)" }, isNarrow ? td.slice(0, 4) : td.slice(0, 7)));
    });

    const buildLine = (arr) => arr.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join("");
    svg.appendChild(E.svgEl("path", { d: buildLine(gmvpNav), fill: "none", stroke: "#22577B", "stroke-width": 2.7, "stroke-dasharray": "8 4", "stroke-linejoin": "round" }));
    svg.appendChild(E.svgEl("path", { d: buildLine(ivNav), fill: "none", stroke: "#A0442C", "stroke-width": 2.9, "stroke-linejoin": "round" }));

    const endX = xOf(endIdx);
    const items = E.avoidOverlap(
      [
        { label: "GMVP", val: gmvpNav[endIdx], color: "#22577B", y: yOf(gmvpNav[endIdx]) },
        { label: "IV", val: ivNav[endIdx], color: "#A0442C", y: yOf(ivNav[endIdx]) },
      ],
      isNarrow ? 22 : 26,
      pad.top + 14,
      pad.top + plotH - 10
    );
    items.forEach((it) => {
      svg.appendChild(E.svgEl("circle", { cx: endX, cy: it.y, r: 3.5, fill: it.color }));
      svg.appendChild(E.svgEl("path", { d: `M${(endX + 4).toFixed(1)},${it.y.toFixed(1)} L${(endX + 10).toFixed(1)},${it.labelY.toFixed(1)} L${(endX + 14).toFixed(1)},${it.labelY.toFixed(1)}`, fill: "none", stroke: it.color, "stroke-width": 1.1, opacity: 0.7 }));
      svg.appendChild(E.svgEl("text", { x: endX + 18, y: it.labelY + 5, "font-size": isNarrow ? 11 : 14, "font-weight": 700, fill: it.color, "font-family": "var(--mono)" }, isNarrow ? `${it.label} ${it.val.toFixed(2)}` : `${it.label} ${it.val.toFixed(4)}`));
    });

    const cursorGroup = E.svgEl("g");
    svg.appendChild(cursorGroup);
    a1Geo = { W, pad, plotW, plotH, xOf, yOf, cursorGroup };
    updateAct1Cursor(state.a1Cursor);
  }

  function updateAct1Cursor(idx) {
    if (!a1Geo) return;
    const c = Math.max(0, Math.min(endIdx, idx));
    state.a1Cursor = c;
    const { pad, plotH, xOf, yOf, cursorGroup } = a1Geo;
    const cx = xOf(c);
    const vIV = ivNav[c];
    const vGM = gmvpNav[c];
    const diff = vGM - vIV;

    document.getElementById("a1Date").textContent = dates[c];
    document.getElementById("a1NavIV").textContent = E.fmtNav(vIV, 4);
    document.getElementById("a1NavGMVP").textContent = E.fmtNav(vGM, 4);
    document.getElementById("a1Spread").textContent = `GMVP − IV ${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(4)}`;

    cursorGroup.innerHTML = "";
    cursorGroup.appendChild(E.svgEl("line", { x1: cx, y1: pad.top, x2: cx, y2: pad.top + plotH, stroke: "rgba(25,27,27,0.34)", "stroke-width": 1.1, "stroke-dasharray": "3 3" }));
    cursorGroup.appendChild(E.svgEl("circle", { cx, cy: yOf(vGM), r: 5, fill: "#FCFBF8", stroke: "#22577B", "stroke-width": 2.4 }));
    cursorGroup.appendChild(E.svgEl("circle", { cx, cy: yOf(vIV), r: 5, fill: "#FCFBF8", stroke: "#A0442C", "stroke-width": 2.4 }));
  }

  // =========================================================================
  // ACT 2: EXECUTION CONSTRAINTS (With Fixed 3-Yi Entry Separate from Free Restore!)
  // =========================================================================
  function enterFixedAct2Scenario(opts = {}) {
    state.act = 2;
    state.cap = opts.cap || "3";
    state.win = typeof opts.win === "number" ? opts.win : 0;
    state.a2Sub = typeof opts.a2Sub === "number" ? opts.a2Sub : 0;
    if (opts.clearExpress) state.express = false;
    window.scrollTo({ top: 0, behavior: "auto" });
    renderAll(true, window.innerWidth <= 820 ? "a2StressStage" : null);
  }

  function renderAct2UI() {
    // Regular rebalance bars strictly animate 1-day (0) <-> 3-day (1) on locked 184-period scale!
    // Five-day liquidation (185 periods) sits cleanly separated underneath — never chained onto the same bar animation!
    const regWin = state.win === 1 ? 1 : 0;
    const winMeta = [
      { name: "单日调仓", scope: "常规调仓（184 期）", denomLabel: "常规调仓 · 分母 184 期" },
      { name: "三日拆单", scope: "常规调仓（184 期）", denomLabel: "常规调仓 · 分母 184 期" },
    ][regWin];

    const [ivHit, denom] = DS.capacity.stress.iv[state.cap][regWin];
    const [gmHit] = DS.capacity.stress.gmvp[state.cap][regWin];
    const [iv1] = DS.capacity.stress.iv[state.cap][0];
    const [gm1] = DS.capacity.stress.gmvp[state.cap][0];
    const [ivLiq, denomLiq] = DS.capacity.stress.iv[state.cap][2];
    const [gmLiq] = DS.capacity.stress.gmvp[state.cap][2];

    const ivPct = (ivHit / denom) * 100;
    const gmPct = (gmHit / denom) * 100;

    const h1 = document.getElementById("a2Title");
    if (state.a2Sub === 1) {
      h1.textContent = "GMVP 年化更高、回撤更浅，为什么选 IV？";
    } else {
      h1.textContent = `如果资金有 ${state.cap} 亿元，两边还能同样顺畅调仓吗？`;
    }

    document.getElementById("a2ScenarioTitle").textContent = `${state.cap} 亿元 · ${winMeta.name}超限期数（5% 参与率）`;
    document.getElementById("a2DenomTag").textContent = winMeta.denomLabel;
    document.getElementById("a2ScopeLine").textContent = `5% 参与率假设 · ${winMeta.scope}`;
    document.getElementById("a2PickSummary").textContent = state.pick ? `你的初选：M4-30 ${state.pick}` : "未作初选（直接对比）";

    document.getElementById("a2UserIV").hidden = state.pick !== "IV";
    document.getElementById("a2UserGMVP").hidden = state.pick !== "GMVP";

    // Strict true-scale proportional widths (ZERO artificial 1.5% floor! 1/184 = 0.5435%, 0/184 = 0%!)
    document.getElementById("a2BarIV").style.width = `${ivPct.toFixed(4)}%`;
    document.getElementById("a2BarGMVP").style.width = `${gmPct.toFixed(4)}%`;

    // Crisp external endpoint hair-marker ONLY for tiny non-zero bars (<1.5%) without inflating bar geometry
    const tipIV = document.getElementById("a2TipIV");
    const tipGM = document.getElementById("a2TipGMVP");
    if (tipIV) {
      tipIV.hidden = !(ivHit > 0 && ivPct < 1.5);
      tipIV.style.left = `${ivPct.toFixed(4)}%`;
    }
    if (tipGM) {
      tipGM.hidden = !(gmHit > 0 && gmPct < 1.5);
      tipGM.style.left = `${gmPct.toFixed(4)}%`;
    }

    document.getElementById("a2FracIV").textContent = `${ivHit} / ${denom}`;
    document.getElementById("a2FracGMVP").textContent = `${gmHit} / ${denom}`;
    document.getElementById("a2PctIV").textContent = `${ivPct.toFixed(1)}% 期数超限`;
    document.getElementById("a2PctGMVP").textContent = `${gmPct.toFixed(1)}% 期数超限`;

    // Strengthened single-day reference layer (0 -> 1-day value) beneath solid 3-day overlay!
    // Completely hidden when back on 1-day view so zero 3-day artifacts remain.
    const showGhost = regWin === 1;
    const layerLegend = document.getElementById("a2LayerLegend");
    if (layerLegend) layerLegend.hidden = !showGhost;
    const gIv = document.getElementById("a2GhostIV");
    const gGm = document.getElementById("a2GhostGMVP");
    gIv.hidden = !showGhost;
    gGm.hidden = !showGhost;
    if (showGhost) {
      const iv1Pct = (iv1 / denom) * 100;
      const gm1Pct = (gm1 / denom) * 100;
      gIv.style.width = `${iv1Pct.toFixed(4)}%`;
      gGm.style.width = `${gm1Pct.toFixed(4)}%`;
      const lblIv = document.getElementById("a2GhostLblIV");
      const lblGm = document.getElementById("a2GhostLblGMVP");
      lblIv.textContent = `单日 ${iv1}/${denom}`;
      lblGm.textContent = `单日 ${gm1}/${denom}`;
      // Edge-safe alignment so small values (e.g. 1亿 4/184) or large values (10亿 88.6%) never clip on 360px mobile!
      lblIv.classList.toggle("is-align-left", iv1Pct < 10);
      lblIv.classList.toggle("is-align-right", iv1Pct > 82);
      lblGm.classList.toggle("is-align-left", gm1Pct < 10);
      lblGm.classList.toggle("is-align-right", gm1Pct > 82);
    }

    // Independent 5-day liquidation scenario (185 periods)
    document.getElementById("a2LiqIV").textContent = `${ivLiq} / ${denomLiq}（${((ivLiq / denomLiq) * 100).toFixed(1)}%）`;
    document.getElementById("a2LiqGMVP").textContent = `${gmLiq} / ${denomLiq}（${((gmLiq / denomLiq) * 100).toFixed(1)}%）`;

    document.querySelectorAll("#a2CapPills [data-cap]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.cap === state.cap);
    });
    document.querySelectorAll("#a2WinPills [data-win]").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.win) === regWin);
    });

    const revealed = state.a2Sub === 1;
    document.getElementById("a2PromptStrip").hidden = revealed;
    document.getElementById("a2VerdictBand").hidden = !revealed;

    const quick3d = document.getElementById("a2Quick3dBtn");
    if (regWin === 1) {
      document.getElementById("a2PromptText").textContent =
        `已切至 ${state.cap} 亿元三日拆单：实色条缩至 IV ${ivHit}/${denom}、GMVP ${gmHit}/${denom}（浅色底条保留同规模单日 ${iv1}/${denom} 与 ${gm1}/${denom} 参照）。`;
      quick3d.textContent = "切回单日调仓";
    } else {
      document.getElementById("a2PromptText").textContent =
        `当前为 ${state.cap} 亿元单日调仓情景（IV ${ivHit}/${denom} 对 GMVP ${gmHit}/${denom}）；可切至「三日拆单」观察同刻度回落，再揭晓团队判断。`;
      quick3d.textContent = "切至三日拆单对照";
    }

    // Personalized verdict: ALL 3 paths (IV / GMVP / skipped) acknowledge BOTH GMVP advantages AND sync live with current cap & window!
    const ivP = DS.perf.IV.net_10bp.all;
    const gmP = DS.perf.GMVP.net_10bp.all;
    const annDiff = ((gmP.ann - ivP.ann) * 100).toFixed(2);
    const ddDiff = ((gmP.dd - ivP.dd) * 100).toFixed(2);
    const leadPick = state.pick === "GMVP"
      ? `如果你起初选了 GMVP，这很自然：GMVP 全期净几何年化高约 ${annDiff} 个百分点、最大回撤浅约 ${ddDiff} 个百分点。但在当前执行约束下，`
      : state.pick === "IV"
      ? `你的初选与团队一致：即便 GMVP 全期净几何年化高约 ${annDiff} 个百分点、最大回撤浅约 ${ddDiff} 个百分点，在当前执行约束下，`
      : `直接对照可见：GMVP 全期净几何年化高约 ${annDiff} 个百分点、最大回撤浅约 ${ddDiff} 个百分点；但在当前执行约束下，`;
    const curScenarioNote = regWin === 1
      ? `${state.cap} 亿元三日拆单下双方虽同步改善至 IV ${ivHit}/${denom} 对 GMVP ${gmHit}/${denom}（单日为 ${iv1}/${denom} 对 ${gm1}/${denom}），差距仍在`
      : `${state.cap} 亿元单日调仓下 IV 超限 ${ivHit}/${denom} 期、GMVP 达 ${gmHit}/${denom} 期`;
    document.getElementById("a2VerdictCopy").textContent =
      `${leadPick}团队更看重低换手（3.85% 对 10.05%）、更分散的权重分布（有效持股数 28.5 对 18.1 只）与更宽的调仓余量（${curScenarioNote}；独立五日清仓 ${ivLiq}/${denomLiq} 对 ${gmLiq}/${denomLiq}），因此选 M4-30 IV。`;

    const pBtn = document.getElementById("a2PrimaryActionBtn");
    const pLbl = document.getElementById("a2PrimaryActionLabel");
    if (!revealed) {
      pLbl.textContent = "看团队的选择";
      pBtn.classList.add("is-iv");
    } else {
      pLbl.textContent = state.express ? "下一步：银行集中度代价" : "进入第三幕：双轨缓冲机制";
      pBtn.classList.remove("is-iv");
    }
  }

  // =========================================================================
  // ACT 3: DUAL-TRACK FULL-UNIVERSE RANKING (Fixes Newcomer Track Wording & Clutter!)
  // =========================================================================
  const mobilePins = {};
  let activeCaseCode = null;

  function initAct3Rails() {
    document.querySelectorAll("#act3 .rail-box").forEach((rail) => {
      const pin = document.createElement("div");
      pin.style.cssText =
        "position:absolute;top:0;bottom:0;width:2.5px;background:var(--ink);transform:translateX(-50%);pointer-events:none;z-index:4;transition:left 160ms var(--ease);";
      rail.appendChild(pin);
      mobilePins[rail.dataset.rail] = pin;

      let drag = false;
      const setByX = (clientX) => {
        const rect = rail.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        state.rank = Math.max(1, Math.min(90, Math.round(1 + ratio * 89)));
        renderAct3UI();
        callbacks.onStateChange(false);
      };
      rail.addEventListener("pointerdown", (e) => {
        drag = true;
        rail.setPointerCapture(e.pointerId);
        setByX(e.clientX);
      });
      rail.addEventListener("pointermove", (e) => {
        if (drag) setByX(e.clientX);
      });
      rail.addEventListener("pointerup", () => {
        drag = false;
      });
    });
  }

  function evalTrack(rank, role, coreK, bufK) {
    if (role === "incumbent") {
      if (rank <= coreK) return { cls: "is-keep", label: "保留在目标组合", sub: `位于前 ${coreK} 核心区（权重仍按规则重算）` };
      if (rank <= bufK) return { cls: "is-keep", label: "保留在目标组合", sub: rank === bufK ? `恰好卡在第 ${bufK} 名保留线` : `落入 ${coreK + 1}–${bufK} 缓冲带` };
      return { cls: "is-out", label: "移出目标组合", sub: `超出第 ${bufK} 名保留线` };
    }
    if (rank <= coreK) return { cls: "is-cand", label: "有资格候补", sub: `进入前 ${coreK}，需有空出席位并按顺序补入` };
    if (rank <= bufK) return { cls: "is-wait", label: "暂不候补", sub: `${coreK + 1}–${bufK} 缓冲带仅保留上期持仓` };
    return { cls: "is-wait", label: "暂不候补", sub: `排名位于第 ${bufK} 名之外` };
  }

  function renderAct3UI() {
    const r = state.rank;
    const isInc = state.role === "incumbent";

    // Sync headline & dynamic track core labels (FIXED: "可候补" for newcomer!)
    document.getElementById("a3Title").textContent = isInc
      ? `全池排在第 ${r} 位，这只合资格老持仓还留吗？`
      : `全池排在第 ${r} 位，这只合资格新候选股具备候补资格吗？`;
    document.getElementById("a3ZoneCore30").textContent = isInc ? "1–30 核心保留" : "1–30 可候补";
    document.getElementById("a3ZoneCore50").textContent = isInc ? "1–50 核心保留" : "1–50 可候补";

    document.getElementById("a3RankDisplay").textContent = `第 ${r} 名`;
    const slider = document.getElementById("a3Slider");
    slider.value = String(r);
    slider.setAttribute("aria-label", `模拟${isInc ? "合资格老持仓" : "合资格新候选股"}的全池四因子排名，当前第 ${r} 名，范围 1 至 90`);

    const pct = ((r - 1) / 89) * 100;
    document.getElementById("a3Beam").style.left = `${pct.toFixed(3)}%`;
    document.getElementById("a3BeamFlag").textContent = `#${r}`;
    Object.values(mobilePins).forEach((p) => (p.style.left = `${pct.toFixed(3)}%`));
    document.querySelectorAll("#a3ScaleTicks [data-t]").forEach((sp) => {
      sp.classList.toggle("is-dim", Math.abs(Number(sp.dataset.t) - r) <= 4);
    });

    document.querySelectorAll("#act3 [data-role]").forEach((b) => {
      const act = b.dataset.role === state.role;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    document.querySelectorAll("#a3Presets [data-rank]").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.rank) === r);
    });
    document.querySelectorAll("#a3RealCaseBtns [data-case-rank]").forEach((b) => {
      b.classList.toggle("is-active", isInc && Number(b.dataset.caseRank) === r);
    });

    const d30 = evalTrack(r, state.role, 30, 45);
    const d50 = evalTrack(r, state.role, 50, 75);
    document.getElementById("a3Dec30").innerHTML = `<span class="dec-tag ${d30.cls}">${d30.label}</span><span class="dec-sub">${d30.sub}</span>`;
    document.getElementById("a3Dec50").innerHTML = `<span class="dec-tag ${d50.cls}">${d50.label}</span><span class="dec-sub">${d50.sub}</span>`;

    let msg = "";
    if (!isInc) {
      if (r <= 30) {
        msg = `合资格新候选股全池排第 ${r} 位，同时具备 30/45 与 50/75 的候补资格；能否补入仍取决于当期老持仓空出多少席位，并按未保留者排序依次补齐。`;
      } else if (r <= 50) {
        msg = `合资格新候选股全池排第 ${r} 位：在 30/45 下已超前 30 门槛暂不候补（31–45 缓冲带仅保护上期老持仓）；在 50/75 底座下位于前 50，具备候补资格。`;
      } else {
        msg = `合资格新候选股全池排第 ${r} 位，位于两套规则的新进候补区之外，当期暂不候补。`;
      }
    } else if (r <= 30) {
      msg = `合资格老持仓全池排第 ${r} 位，稳居双轨核心区，继续保留在目标组合内；在 M4-30 IV 中仍会按当期 60 日波动率倒数重新计算权重。`;
    } else if (r <= 45) {
      msg = r === 45
        ? "第 45 位是 30/45 专户的最后保留边界：老持仓继续保留；再滑落 1 位到第 46 位，30/45 将翻转为移出目标组合。"
        : `全池排第 ${r} 位：虽已滑出前 30，但仍在 30/45 的前 45 名缓冲带内继续保留；在 50/75 底座下仍居前 50 核心区。`;
    } else if (r <= 50) {
      msg = r === 46
        ? "从第 45 位跌至第 46 位仅差 1 名：30/45 轨道翻转为「移出目标组合」；50/75 底座仍在核心前 50 区继续保留。"
        : `全池排第 ${r} 位：30/45 轨道因跌破第 45 位而移出；50/75 底座仍位于前 50 核心区。`;
    } else if (r <= 75) {
      msg = r === 51
        ? "全池第 51 位是两套规则的典型分歧点：30/45 精选版早已移出目标组合，而 50/75 底座恰好落入 51–75 缓冲带继续保留。"
        : r === 75
        ? "第 75 位是 50/75 标准底座的最后保留边界；再向后 1 位到第 76 位，两套规则都将移出目标组合。"
        : `全池排第 ${r} 位：30/45 轨道移出目标组合；50/75 底座仍在 51–75 缓冲带内保留。`;
    } else {
      msg = `全池排第 ${r} 位，已超出 50/75 的第 75 位底线，两套规则均将该持仓移出目标组合。`;
    }
    document.getElementById("a3ExplainMain").textContent = msg;

    // Clean empirical callout (zero internal JSON field names!) + Direct Locate button
    const wrap = document.getElementById("a3RealCaseWrap");
    const callout = document.getElementById("a3RealCaseCallout");
    const rb = DS.holdings.rebalance_summary;
    const matched = isInc ? rb.buffer_retained.find((x) => x.full_universe_rank === r) : null;
    if (matched) {
      activeCaseCode = matched.code;
      wrap.hidden = false;
      callout.textContent =
        `当期实证（${rb.signal_date} 信号 / ${rb.execution_date} 执行，全池 ${rb.valid_scores} 只有效评分，保留 ${rb.kept_count} 只、补入 ${rb.added_count} 只）：` +
        `${matched.name}（${matched.code}，${matched.industry}）全池排第 ${matched.full_universe_rank} 名（50 股表内序号第 ${matched.rank_within_50}），因属上期 30 股目标且 ≤45 而保留，历史 IV 目标权重 ${E.fmtPct(matched.iv_target_weight, 2, false)}。`;
    } else {
      activeCaseCode = null;
      wrap.hidden = true;
    }
  }

  // =========================================================================
  // ACT 4A: BANK CONCENTRATION + DECOMPOSITION (Fixes #3 & #4!)
  // =========================================================================
  function renderAct4aBars() {
    const ivS = DS.industry.v4_summary.IV;
    const gmS = DS.industry.v4_summary.GMVP;
    const ewS = DS.industry.v4_summary["等权"];
    const hs50 = DS.industry.pool_summary.hs300_m4_50;
    const zz50 = DS.industry.pool_summary.zz500_m4_50;

    document.querySelectorAll("#a4BankModePills [data-bank-tab]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.bankTab === state.bankTab);
    });

    const heading = document.getElementById("a4BankHeading");
    const finNote = document.getElementById("a4FinNote");
    const barsEl = document.getElementById("a4BankBars");
    const footEl = document.getElementById("a4UnclassNote");

    let rows = [];
    if (state.bankTab === "headline") {
      heading.textContent = "申万一级「银行」全期平均权重（主对照）";
      finNote.textContent = `同口径金融合计（银行+非银，另列备查，不与下方银行权重混用）：IV ${E.fmtPct(ivS.finance_full_mean, 1, false)} 对 GMVP ${E.fmtPct(gmS.finance_full_mean, 1, false)}`;
      rows = [
        {
          name: "M4-30 IV（沪深 300）",
          sub: `全期 921/921 天超 35% · 未分类 ${E.fmtPct(ivS.unclassified_full_mean, 1, false)}`,
          val: ivS.bank_full_mean,
          cls: "is-iv",
          delta: "",
        },
        {
          name: "M4-30 GMVP（沪深 300）",
          sub: `全期 742/921 天超 35% · 未分类 ${E.fmtPct(gmS.unclassified_full_mean, 1, false)}`,
          val: gmS.bank_full_mean,
          cls: "is-gmvp",
          delta: `${E.fmtPP((gmS.bank_full_mean - ivS.bank_full_mean) * 100, 1)}`,
        },
      ];
      footEl.textContent =
        "口径：全期 921 日开盘权重均值（分母含未分类）；35% 为拟议上限，当前回测未实施。申万一级 45 自然日快照口径详见右上「依据」。";
    } else if (state.bankTab === "samepool") {
      heading.textContent = "同池分步拆解（沪深 300 · 全期银行平均权重）";
      finNote.textContent = "①→② 同步变更持仓数与缓冲（非单一因果）；②→③ 固定 30 股名单比较配权";
      rows = [
        {
          name: "① M4-50 等权（50/75 缓冲）",
          sub: `研究底座 · 未分类 ${E.fmtPct(hs50.unclassified_full_mean, 1, false)}`,
          val: hs50.bank_full_mean,
          cls: "is-base",
          delta: "基准",
        },
        {
          name: "② M4-30 等权（30/45 缓冲）",
          sub: `浓缩持仓与缓冲同步变化 · 未分类 ${E.fmtPct(ewS.unclassified_full_mean, 1, false)}`,
          val: ewS.bank_full_mean,
          cls: "is-ew",
          delta: `${E.fmtPP((ewS.bank_full_mean - hs50.bank_full_mean) * 100, 1)}`,
        },
        {
          name: "③ M4-30 IV（同名单逆波动率）",
          sub: `相同 30/45 名单改配权 · 未分类 ${E.fmtPct(ivS.unclassified_full_mean, 1, false)}`,
          val: ivS.bank_full_mean,
          cls: "is-iv",
          delta: `${E.fmtPP((ivS.bank_full_mean - ewS.bank_full_mean) * 100, 1)}`,
        },
        {
          name: "对照 · M4-30 GMVP（同名单）",
          sub: `相同 30/45 名单改最小方差 · 未分类 ${E.fmtPct(gmS.unclassified_full_mean, 1, false)}`,
          val: gmS.bank_full_mean,
          cls: "is-gmvp",
          delta: `${E.fmtPP((gmS.bank_full_mean - ewS.bank_full_mean) * 100, 1)}`,
        },
      ];
      footEl.textContent =
        "注：①→② 同时改变了目标股数（50→30）与缓冲（75→45），不宣称单一因果；②→③ 及 GMVP 在同一 30 股名单下比较配权。快照口径详见「依据」。";
    } else {
      heading.textContent = "跨池同规则对照（固定 M4-50 等权 · 全期银行平均权重）";
      finNote.textContent = `同口径金融合计（另列备查，不混入下方银行条）：沪深 300 ${E.fmtPct(hs50.finance_full_mean, 1, false)} 对 中证 500 ${E.fmtPct(zz50.finance_full_mean, 1, false)}`;
      rows = [
        {
          name: "沪深 300 · M4-50 等权",
          sub: `50/75 缓冲 · 未分类 ${E.fmtPct(hs50.unclassified_full_mean, 1, false)}`,
          val: hs50.bank_full_mean,
          cls: "is-base",
          delta: "",
        },
        {
          name: "中证 500 · M4-50 等权",
          sub: `同四因子与 50/75 规则 · 未分类 ${E.fmtPct(zz50.unclassified_full_mean, 1, false)}`,
          val: zz50.bank_full_mean,
          cls: "is-zz",
          delta: `${E.fmtPP((zz50.bank_full_mean - hs50.bank_full_mean) * 100, 1)}`,
        },
      ];
      footEl.textContent =
        "注：固定选股、持股数（50）与等权规则，但两池行业构成、市值分布与样本量均不同，仅作描述性对照不作单一归因。快照口径详见「依据」。";
    }

    // Update Act 4A -> 4B CTA wording clearly for Express Step 5 (optional wrap-up!) vs Full 5-Act Mode
    const isExpressEnd = state.express && state.expressStep === 4;
    const nk = document.getElementById("a4bNextKicker");
    const nd = document.getElementById("a4bNextDesc");
    const nl = document.getElementById("a4bEnterLabel");
    if (nk && nd && nl) {
      if (isExpressEnd) {
        nk.textContent = "90 秒路线末步 · 讲完可停";
        nd.textContent = "90 秒核心答辩至此可自然收束；如需展开 2026-06 谷底与 7 月反弹，可按需退出 90 秒进入深色回撤复盘。";
        nl.textContent = "可选：展开回撤复盘（退出 90 秒）";
      } else {
        nk.textContent = "下一个必检问题";
        nd.textContent = "回测期间最大回撤有多深，持续了多久？切入深色回撤回放逐段查验。";
        nl.textContent = "查看最深回撤时间回放";
      }
    }

    barsEl.innerHTML = rows
      .map(
        (r, idx) => `
      <div class="bank-row">
        <div class="bank-row-id">
          <strong class="${r.cls === "is-iv" ? "is-iv" : r.cls === "is-gmvp" ? "is-gmvp" : ""}">${r.name}</strong>
          <span>${r.sub}</span>
        </div>
        <div class="bank-track">
          <div class="bank-fill ${r.cls}" style="width:${(r.val * 100).toFixed(1)}%"></div>
          <div class="cap35-line"></div>
          ${idx === 0 ? '<span class="cap35-tag">拟议 35% 上限（未施加）</span>' : ""}
        </div>
        <div class="bank-val-wrap num">
          <div class="bank-val ${r.cls === "is-iv" ? "is-iv" : r.cls === "is-gmvp" ? "is-gmvp" : ""}">${E.fmtPct(r.val, 1, false)}</div>
          ${r.delta ? `<span class="bank-delta">${r.delta}</span>` : ""}
        </div>
      </div>`
      )
      .join("");
  }

  // =========================================================================
  // ACT 4B: OBSIDIAN DRAWDOWN PLAYBACK (Fixes Reload, Overlay Readouts & Stop/Hover Separation!)
  // =========================================================================
  let a4bGeo = null;

  function renderAct4UI() {
    const is4B = state.a4Sub === 1;
    document.getElementById("act4aView").hidden = is4B;
    document.getElementById("act4bView").hidden = !is4B;
    const isDark = state.act === 4 && is4B && !document.getElementById("presStage").hidden;
    document.body.classList.toggle("is-dark-act", isDark);
    document.documentElement.classList.toggle("is-dark-act", isDark);

    if (!is4B) {
      renderAct4aBars();
    } else {
      renderAct4bText();
      drawAct4bChart();
    }
  }

  function renderAct4bText() {
    const st = ddStops[state.ddStop];
    const stopIdx = st.idx;
    const drawLimit = state.ddReveal === "progressive" ? stopIdx : endIdx;

    // 1. Top-Right Narrative Conclusion clearly separates Distance-from-Peak vs Monthly Return!
    const stopDD = ivUW.dd[stopIdx];
    const mPill = document.getElementById("a4bHeroMonthPill");
    if (mPill) {
      if (state.ddStop === 2) {
        mPill.hidden = false;
        mPill.textContent = `7 月单月 ${E.fmtPct(m2607.ret, 2, true)}`;
        mPill.className = "dd-month-pill is-up";
      } else if (state.ddStop === 1) {
        mPill.hidden = false;
        mPill.textContent = `6 月单月 ${E.fmtPct(m2606.ret, 2, true)}`;
        mPill.className = "dd-month-pill is-down";
      } else {
        mPill.hidden = true;
      }
    }
    document.getElementById("a4bHeroTag").textContent = `距原峰 · ${dates[stopIdx]}`;
    document.getElementById("a4bHeroNum").textContent = E.fmtPct(stopDD, 2, true);
    document.getElementById("a4bHeroBasis").textContent = `距 ${dates[peakIdx]} 前高（${E.fmtNav(peakNav, 4)}）距离`;

    // 2. Observation Telemetry Strip cleanly distinguishes Node vs Hover vs Locked Date,
    //    AND shows ALL active overlaid series' same-day values!
    const activeIdx = Math.min(
      state.ddHoverIdx !== null ? state.ddHoverIdx : state.ddLockIdx !== null ? state.ddLockIdx : stopIdx,
      drawLimit
    );
    const isHover = state.ddHoverIdx !== null;
    const isLocked = !isHover && state.ddLockIdx !== null;

    const badge = document.getElementById("a4bTelBadge");
    badge.textContent = isHover ? "指针观察日" : isLocked ? "已锁定观察日" : "节点日";
    badge.classList.toggle("is-scrub", isHover || isLocked);
    document.getElementById("a4bTelDate").textContent = dates[activeIdx];
    document.getElementById("a4bUnlockBtn").hidden = !isLocked;

    const isUW = state.ddMode === "underwater";
    const parts = [];
    if (isUW) {
      parts.push(
        `<span>IV <strong class="t-iv">${E.fmtPct(ivUW.dd[activeIdx], 2, true)}</strong> <small>(净值 ${E.fmtNav(ivNav[activeIdx], 4)} · 相对 ${ivUW.runPeakDate[activeIdx]} 峰 ${E.fmtNav(ivUW.runPeakVal[activeIdx], 4)})</small></span>`
      );
      if (state.ddGMVP) {
        parts.push(`<span>GMVP <strong class="t-gmvp">${E.fmtPct(gmvpUW.dd[activeIdx], 2, true)}</strong></span>`);
      }
      if (state.ddHS300) {
        parts.push(`<span>沪深 300 <strong class="t-hs">${E.fmtPct(hs300UW.dd[activeIdx], 2, true)}</strong></span>`);
      }
    } else {
      // Full-period NAV mode (2026-07-31 -> IV 1.8117, GMVP 1.8672, HS300 1.1475!)
      parts.push(
        `<span>全期净值 · IV <strong class="t-iv">${E.fmtNav(ivNav[activeIdx], 4)}</strong> <small>(距当日峰 ${E.fmtPct(ivUW.dd[activeIdx], 2, true)})</small></span>`
      );
      if (state.ddGMVP) {
        parts.push(`<span>GMVP <strong class="t-gmvp">${E.fmtNav(gmvpNav[activeIdx], 4)}</strong></span>`);
      }
      if (state.ddHS300) {
        parts.push(`<span>沪深 300 <strong class="t-hs">${E.fmtNav(hs300Nav[activeIdx], 4)}</strong></span>`);
      }
    }
    document.getElementById("a4bTelSeries").innerHTML = parts.join(" · ");

    // Story panel & controls
    document.getElementById("a4bStoryTag").textContent = st.tag;
    document.getElementById("a4bStoryH").textContent = st.headline;
    document.getElementById("a4bStoryP").textContent = st.body;
    document.getElementById("a4bAdvanceLabel").textContent = st.nextLabel;

    document.querySelectorAll("#act4bView [data-stop]").forEach((b) => {
      const act = Number(b.dataset.stop) === state.ddStop;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-selected", String(act));
    });
    document.querySelectorAll("#act4bView [data-ddmode]").forEach((b) => {
      const act = b.dataset.ddmode === state.ddMode;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    document.querySelectorAll("#act4bView [data-ddreveal]").forEach((b) => {
      const act = b.dataset.ddreveal === state.ddReveal;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    const btnG = document.getElementById("a4bToggleGMVP");
    btnG.classList.toggle("is-active", state.ddGMVP);
    btnG.setAttribute("aria-pressed", String(state.ddGMVP));
    btnG.textContent = state.ddGMVP ? "✓ GMVP" : "+ GMVP";

    const btnH = document.getElementById("a4bToggleHS300");
    btnH.classList.toggle("is-active", state.ddHS300);
    btnH.setAttribute("aria-pressed", String(state.ddHS300));
    btnH.textContent = state.ddHS300 ? "✓ 沪深 300" : "+ 沪深 300";
  }

  function drawAct4bChart() {
    const svg = document.getElementById("act4bSvg");
    if (!svg || document.getElementById("act4").hidden || document.getElementById("act4bView").hidden || document.getElementById("presStage").hidden) return;
    const rect = svg.getBoundingClientRect();
    const W = Math.max(300, Math.round(rect.width || 1100));
    const H = Math.max(210, Math.round(rect.height || 292));
    const isNarrow = W < 540;

    const pad = { top: 30, right: isNarrow ? 68 : 122, bottom: 26, left: isNarrow ? 44 : 54 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const xOf = (i) => pad.left + (i / endIdx) * plotW;

    const isUW = state.ddMode === "underwater";
    const minV = isUW ? (state.ddHS300 ? -0.27 : -0.18) : (state.ddHS300 ? 0.74 : 0.94);
    const maxV = isUW ? 0.01 : 1.98;
    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    const stopIdx = ddStops[state.ddStop].idx;
    const drawLimit = state.ddReveal === "progressive" ? stopIdx : endIdx;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    const defs = E.svgEl("defs");
    const grad = E.svgEl("linearGradient", { id: "a4bUwGrad", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(E.svgEl("stop", { offset: "0%", "stop-color": "#E87455", "stop-opacity": "0.10" }));
    grad.appendChild(E.svgEl("stop", { offset: "100%", "stop-color": "#E87455", "stop-opacity": "0.45" }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    if (drawLimit < endIdx) {
      const fx = xOf(drawLimit);
      svg.appendChild(E.svgEl("rect", { x: fx, y: pad.top, width: pad.left + plotW - fx, height: plotH, fill: "rgba(242,238,229,0.035)" }));
      if (!isNarrow && pad.left + plotW - fx > 86) {
        svg.appendChild(E.svgEl("text", { x: fx + (pad.left + plotW - fx) / 2, y: pad.top + plotH * 0.5, "text-anchor": "middle", "font-size": 11.5, fill: "#7D8790" }, "后续未展开"));
      }
    }

    const yTicks = isUW
      ? (state.ddHS300 ? [0, -0.05, -0.1, -0.15, -0.2, -0.25] : [0, -0.04, -0.08, -0.12, -0.16])
      : (state.ddHS300 ? [0.8, 1.0, 1.25, 1.5, 1.75, 1.95] : [1.0, 1.25, 1.5, 1.75, 1.95]);
    yTicks.forEach((v) => {
      const y = yOf(v);
      const isZero = isUW && Math.abs(v) < 1e-6;
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: pad.left + plotW, y2: y, stroke: isZero ? "#E6B86A" : "rgba(242,238,229,0.14)", "stroke-width": isZero ? 1.5 : 1 }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", "font-size": isNarrow ? 10 : 12, fill: isZero ? "#E6B86A" : "#B6BFC6", "font-family": "var(--mono)" }, isUW ? (isZero ? "0.0%" : `−${Math.abs(v * 100).toFixed(0)}%`) : v.toFixed(2)));
    });

    if (!isUW) {
      const yPk = yOf(peakNav);
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: yPk, x2: pad.left + plotW, y2: yPk, stroke: "#E6B86A", "stroke-width": 1.3, "stroke-dasharray": "5 4" }));
      svg.appendChild(E.svgEl("text", { x: pad.left + 8, y: yPk - 6, "font-size": isNarrow ? 10 : 11.5, fill: "#E6B86A", "font-family": "var(--mono)" }, `2025-08-25 前高水位 ${peakNav.toFixed(4)}`));
    }

    const tickDates = isNarrow
      ? ["2023-01-09", "2024-01-02", "2025-01-02", "2026-01-05"]
      : ["2023-01-09", "2024-01-02", "2025-01-02", "2025-08-25", "2026-06-30", "2026-10-30"];
    const minGap = isNarrow ? 44 : 72;
    let prevX = -Infinity;
    tickDates.forEach((td, i) => {
      const idx = dates.findIndex((d) => d >= td);
      if (idx < 0) return;
      const x = xOf(idx);
      const isLast = !isNarrow && i === tickDates.length - 1;
      if (x - prevX < minGap) return;
      prevX = x;
      svg.appendChild(E.svgEl("line", { x1: x, y1: pad.top + plotH, x2: x, y2: pad.top + plotH + 4, stroke: "rgba(242,238,229,0.24)" }));
      svg.appendChild(E.svgEl("text", { x, y: pad.top + plotH + 17, "text-anchor": idx === 0 ? "start" : isLast ? "end" : "middle", "font-size": isNarrow ? 10 : 11.5, fill: td === "2025-08-25" || td === "2026-06-30" ? "#E6B86A" : "#B6BFC6", "font-family": "var(--mono)" }, isNarrow ? td.slice(0, 4) : td.slice(0, 7)));
    });

    const buildSlice = (arr, limit) => {
      let s = "";
      for (let i = 0; i <= limit; i++) s += (i === 0 ? "M" : "L") + `${xOf(i).toFixed(1)},${yOf(arr[i]).toFixed(1)}`;
      return s;
    };

    const primaryArr = isUW ? ivUW.dd : ivNav;
    const gmvpArr = isUW ? gmvpUW.dd : gmvpNav;
    const hsArr = isUW ? hs300UW.dd : hs300Nav;

    const endLabels = [];
    if (state.ddHS300) {
      svg.appendChild(E.svgEl("path", { d: buildSlice(hsArr, drawLimit), fill: "none", stroke: "#B5BDC4", "stroke-width": 1.8, "stroke-dasharray": "4 4" }));
      if (drawLimit === endIdx) {
        const v = hsArr[endIdx];
        endLabels.push({ txt: isUW ? `沪深300 ${E.fmtPct(v, 1, true)}` : `沪深300 ${v.toFixed(2)}`, color: "#C8D0D6", y: yOf(v) });
      }
    }
    if (state.ddGMVP) {
      svg.appendChild(E.svgEl("path", { d: buildSlice(gmvpArr, drawLimit), fill: "none", stroke: "#62B0E0", "stroke-width": 2.1, "stroke-dasharray": "7 4" }));
      if (drawLimit === endIdx) {
        const v = gmvpArr[endIdx];
        endLabels.push({ txt: isUW ? `GMVP ${E.fmtPct(v, isNarrow ? 1 : 2, true)}` : `GMVP ${v.toFixed(isNarrow ? 2 : 4)}`, color: "#62B0E0", y: yOf(v) });
      }
    }

    const pStr = buildSlice(primaryArr, drawLimit);
    if (isUW) {
      const zY = yOf(0).toFixed(1);
      svg.appendChild(E.svgEl("path", { d: `${pStr} L${xOf(drawLimit).toFixed(1)},${zY} L${xOf(0).toFixed(1)},${zY} Z`, fill: "url(#a4bUwGrad)" }));
    }
    svg.appendChild(E.svgEl("path", { d: pStr, fill: "none", stroke: "#E87455", "stroke-width": 2.4, "stroke-linejoin": "round" }));

    if (drawLimit === endIdx) {
      const v = primaryArr[endIdx];
      endLabels.push({
        txt: isUW ? (isNarrow ? `10末 ${E.fmtPct(v, 1, true)}` : `10-30 IV ${E.fmtPct(v, 2, true)}`) : (isNarrow ? `10末 ${v.toFixed(2)}` : `10-30 IV ${v.toFixed(4)}`),
        color: "#E87455",
        y: yOf(v),
      });
      const resolved = E.avoidOverlap(endLabels, 20, pad.top + 14, pad.top + plotH - 8);
      const ex = xOf(endIdx);
      resolved.forEach((it) => {
        svg.appendChild(E.svgEl("circle", { cx: ex, cy: it.y, r: 3, fill: it.color }));
        svg.appendChild(E.svgEl("text", { x: ex + 8, y: it.labelY + 4, "font-size": isNarrow ? 10 : 11.5, "font-weight": 700, fill: it.color, "font-family": "var(--mono)" }, it.txt));
      });
    }

    ddStops.forEach((st, i) => {
      if (st.idx > drawLimit) return;
      const mx = xOf(st.idx);
      const my = yOf(primaryArr[st.idx]);
      svg.appendChild(E.svgEl("circle", { cx: mx, cy: my, r: 4, fill: "#141A1F", stroke: "#E6B86A", "stroke-width": 1.8 }));
      if (i === 0 && !isNarrow) {
        svg.appendChild(E.svgEl("text", { x: mx - 10, y: my - 8, "text-anchor": "end", "font-size": 11, "font-weight": 600, fill: "#E6B86A", "font-family": "var(--mono)" }, "25-08-25 前高 1.8861"));
      }
    });

    const cursorLayer = E.svgEl("g");
    svg.appendChild(cursorLayer);
    a4bGeo = { W, pad, plotW, plotH, xOf, yOf, primaryArr, gmvpArr, hsArr, cursorLayer, drawLimit, isUW };
    drawAct4bCursor();
  }

  function drawAct4bCursor() {
    if (!a4bGeo) return;
    const { pad, plotH, xOf, yOf, primaryArr, gmvpArr, hsArr, cursorLayer, drawLimit, isUW } = a4bGeo;
    const stopIdx = ddStops[state.ddStop].idx;
    const idx = Math.min(state.ddHoverIdx !== null ? state.ddHoverIdx : state.ddLockIdx !== null ? state.ddLockIdx : stopIdx, drawLimit);
    const cx = xOf(idx);
    const cy = yOf(primaryArr[idx]);

    cursorLayer.innerHTML = "";
    cursorLayer.appendChild(E.svgEl("line", { x1: cx, y1: pad.top, x2: cx, y2: pad.top + plotH, stroke: "rgba(230,184,106,0.65)", "stroke-width": 1.3, "stroke-dasharray": "4 3" }));
    if (state.ddHS300) cursorLayer.appendChild(E.svgEl("circle", { cx, cy: yOf(hsArr[idx]), r: 4, fill: "#141A1F", stroke: "#A7B0B8", "stroke-width": 2 }));
    if (state.ddGMVP) cursorLayer.appendChild(E.svgEl("circle", { cx, cy: yOf(gmvpArr[idx]), r: 4.5, fill: "#141A1F", stroke: "#62B0E0", "stroke-width": 2.2 }));
    cursorLayer.appendChild(E.svgEl("circle", { cx, cy, r: 9, fill: "rgba(232,116,85,0.22)" }));
    cursorLayer.appendChild(E.svgEl("circle", { cx, cy, r: 5, fill: "#FAF7F0", stroke: "#E87455", "stroke-width": 2.4 }));

    const valTxt = isUW ? E.fmtPct(ivUW.dd[idx], 2, true) : E.fmtNav(ivNav[idx], 4);
    const labelTxt = `${dates[idx].slice(2)} · IV ${valTxt}`;
    const pillW = labelTxt.length * 7.6 + 16;
    const pillH = 22;
    const flipLeft = cx > a4bGeo.W * 0.56;
    const bx = flipLeft ? cx - 12 - pillW : cx + 12;
    const nearTop = cy < pad.top + 54;
    const by = nearTop ? cy + 14 : cy - pillH - 10;

    cursorLayer.appendChild(E.svgEl("rect", { x: bx, y: by, width: pillW, height: pillH, rx: 3, fill: "rgba(17, 21, 24, 0.94)", stroke: "rgba(232, 116, 85, 0.68)", "stroke-width": 1.1 }));
    cursorLayer.appendChild(E.svgEl("text", { x: bx + pillW / 2, y: by + 15, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: "#FAF7F0", "font-family": "var(--mono)" }, labelTxt));
  }

  // =========================================================================
  // RENDER ALL & STEPPING + 90-SECOND EXPRESS MODE (Mobile Single-Row!)
  // =========================================================================
  function renderAll(pushHash = false, focusTarget = null) {
    const presVisible = !document.getElementById("presStage").hidden;

    document.querySelectorAll("[data-act-panel]").forEach((sec) => {
      sec.hidden = Number(sec.dataset.actPanel) !== state.act;
    });

    const isDark = presVisible && state.act === 4 && state.a4Sub === 1;
    document.body.classList.toggle("is-dark-act", isDark);
    document.documentElement.classList.toggle("is-dark-act", isDark);
    document.body.classList.toggle("has-express", presVisible && state.express);

    // Strictly ONE navigation bar active in header!
    if (presVisible) {
      document.getElementById("presNav").hidden = state.express;
      document.getElementById("expressNav").hidden = !state.express;
    }

    document.querySelectorAll("#presNav .act-tab").forEach((tab) => {
      const active = Number(tab.dataset.act) === state.act;
      tab.classList.toggle("is-active", active);
      if (active) tab.setAttribute("aria-current", "step");
      else tab.removeAttribute("aria-current");
    });

    const exBtn = document.getElementById("expressBtn");
    exBtn.classList.toggle("is-active", state.express);
    exBtn.setAttribute("aria-pressed", String(state.express));

    document.querySelectorAll("#expressDesktopSteps .ex-chip, #exMobileMenu .ex-menu-item").forEach((c) => {
      c.classList.toggle("is-current", Number(c.dataset.ex) === state.expressStep);
    });
    document.getElementById("exMobileLabel").textContent = EXPRESS_META[state.expressStep].label;
    if (!state.express) {
      document.getElementById("exMobileMenu").hidden = true;
      document.getElementById("exMobileTrigger").setAttribute("aria-expanded", "false");
    }

    document.getElementById("prevBtn").disabled = !state.express && state.act === 1;
    const nextBtnEl = document.getElementById("nextBtn");
    nextBtnEl.disabled = !state.express && state.act === 5;
    nextBtnEl.title = state.express && state.expressStep === 4 ? "可选：展开回撤复盘（退出 90 秒）" : "下一步 (→)";
    nextBtnEl.setAttribute("aria-label", state.express && state.expressStep === 4 ? "可选：展开回撤复盘（退出 90 秒）" : "下一步");

    if (presVisible) {
      if (state.act === 1) {
        renderAct1UI();
        drawAct1Chart();
      } else if (state.act === 2) {
        renderAct2UI();
      } else if (state.act === 3) {
        renderAct3UI();
      } else if (state.act === 4) {
        renderAct4UI();
      }
    }

    callbacks.onStateChange(pushHash);

    if (focusTarget) {
      const el = document.getElementById(focusTarget);
      if (el) el.focus({ preventScroll: false });
    }
  }

  // Single canonical contract for every 90-second Express Step (NEVER inherits stale 5亿/五日/跨池!)
  function applyCanonicalExpressFields(stepIdx) {
    const s = Math.max(0, Math.min(4, stepIdx));
    state.expressStep = s;
    if (s === 0) {
      state.act = 1;
    } else if (s === 1) {
      state.act = 2;
      state.cap = "3";
      state.win = 0;
      state.a2Sub = 0;
    } else if (s === 2) {
      state.act = 2;
      state.cap = "3";
      state.win = 1;
      state.a2Sub = 0;
    } else if (s === 3) {
      state.act = 2;
      state.cap = "3";
      state.win = 1;
      state.a2Sub = 1;
    } else if (s === 4) {
      state.act = 4;
      state.a4Sub = 0;
      state.bankTab = "headline";
    }
  }

  function applyExpressStep(stepIdx) {
    state.express = true;
    document.getElementById("exMobileMenu").hidden = true;
    document.getElementById("exMobileTrigger").setAttribute("aria-expanded", "false");
    applyCanonicalExpressFields(stepIdx);
    window.scrollTo({ top: 0, behavior: "auto" });
    renderAll(true);
  }

  function stepForward() {
    if (state.express) {
      if (state.expressStep < 4) {
        applyExpressStep(state.expressStep + 1);
      } else {
        state.express = false;
        state.act = 4;
        state.a4Sub = 1;
        state.ddStop = 1;
        state.ddCursor = ddStops[1].idx;
        state.ddHoverIdx = null;
        state.ddLockIdx = null;
        renderAll(true);
      }
      return;
    }

    if (state.act === 1) {
      // From Act 1 stepping forward enters fixed 3-Yi 1-day unrevealed
      enterFixedAct2Scenario({ cap: "3", win: 0, a2Sub: 0 });
    } else if (state.act === 2) {
      if (state.a2Sub === 0) {
        state.a2Sub = 1;
        renderAll(false);
      } else {
        state.act = 3;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      }
    } else if (state.act === 3) {
      state.act = 4;
      state.a4Sub = 0;
      window.scrollTo({ top: 0, behavior: "auto" });
      renderAll(true);
    } else if (state.act === 4) {
      if (state.a4Sub === 0) {
        state.a4Sub = 1;
        state.ddStop = 1;
        state.ddCursor = ddStops[1].idx;
        state.ddHoverIdx = null;
        state.ddLockIdx = null;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      } else if (state.ddStop < 3) {
        state.ddStop += 1;
        state.ddCursor = ddStops[state.ddStop].idx;
        state.ddHoverIdx = null;
        state.ddLockIdx = null;
        renderAll(false);
      } else {
        state.act = 5;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      }
    }
  }

  function stepBackward() {
    if (state.express) {
      if (state.expressStep > 0) applyExpressStep(state.expressStep - 1);
      return;
    }

    if (state.act === 5) {
      state.act = 4;
      state.a4Sub = 1;
      state.ddStop = 3;
      state.ddCursor = ddStops[3].idx;
      state.ddHoverIdx = null;
      state.ddLockIdx = null;
      window.scrollTo({ top: 0, behavior: "auto" });
      renderAll(true);
    } else if (state.act === 4) {
      if (state.a4Sub === 1) {
        if (state.ddStop > 0) {
          state.ddStop -= 1;
          state.ddCursor = ddStops[state.ddStop].idx;
          state.ddHoverIdx = null;
          state.ddLockIdx = null;
          renderAll(false);
        } else {
          state.a4Sub = 0;
          window.scrollTo({ top: 0, behavior: "auto" });
          renderAll(false);
        }
      } else {
        state.act = 3;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      }
    } else if (state.act === 3) {
      // Free backward navigation restores previous Act 2 scene!
      state.act = 2;
      window.scrollTo({ top: 0, behavior: "auto" });
      renderAll(true);
    } else if (state.act === 2) {
      if (state.a2Sub === 1) {
        state.a2Sub = 0;
        renderAll(false);
      } else {
        state.act = 1;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      }
    }
  }

  function resetAll() {
    state = defaultState();
    window.scrollTo({ top: 0, behavior: "auto" });
    renderAll(true);
  }

  function jumpToAct(actNum, extra = {}) {
    state.express = false;
    state.act = actNum;
    if (extra.a4Sub !== undefined) state.a4Sub = extra.a4Sub;
    if (extra.rank !== undefined) state.rank = extra.rank;
    if (extra.role !== undefined) state.role = extra.role;
    if (extra.ddStop !== undefined) {
      state.ddStop = extra.ddStop;
      state.ddCursor = ddStops[extra.ddStop].idx;
      state.ddHoverIdx = null;
      state.ddLockIdx = null;
    }
    window.scrollTo({ top: 0, behavior: "auto" });
    renderAll(true);
  }

  // =========================================================================
  // BIND EVENTS
  // =========================================================================
  function init(cbs) {
    callbacks = { ...callbacks, ...cbs };
    hydrateStatic();
    initAct3Rails();

    // Top 5-Act Tabs: FREE chapter switch restores existing state!
    document.querySelectorAll("#presNav .act-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.express = false;
        state.act = Number(tab.dataset.act);
        if (state.act === 4 && state.a4Sub !== 0 && state.a4Sub !== 1) state.a4Sub = 0;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      });
    });

    document.getElementById("prevBtn").addEventListener("click", stepBackward);
    document.getElementById("nextBtn").addEventListener("click", stepForward);
    document.getElementById("resetBtn").addEventListener("click", resetAll);

    document.getElementById("expressBtn").addEventListener("click", () => {
      if (state.express) {
        state.express = false;
        renderAll(false);
      } else {
        applyExpressStep(0);
      }
    });

    document.querySelectorAll("#expressDesktopSteps .ex-chip, #exMobileMenu .ex-menu-item").forEach((chip) => {
      chip.addEventListener("click", () => applyExpressStep(Number(chip.dataset.ex)));
    });

    const exTrigger = document.getElementById("exMobileTrigger");
    const exMenu = document.getElementById("exMobileMenu");
    exTrigger.addEventListener("click", () => {
      const open = exMenu.hidden;
      exMenu.hidden = !open;
      exTrigger.setAttribute("aria-expanded", String(open));
    });
    document.getElementById("exMobileExitBtn").addEventListener("click", () => {
      state.express = false;
      renderAll(false);
    });
    document.getElementById("exMobileEvBtn").addEventListener("click", (e) => callbacks.onOpenEvidence("context", e.currentTarget));
    document.getElementById("exMobileResetBtn").addEventListener("click", resetAll);

    // Act 1
    document.querySelectorAll("[data-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pick = state.pick === btn.dataset.pick ? null : btn.dataset.pick;
        renderAct1UI();
        callbacks.onStateChange(false);
      });
    });

    // FIXED #1: "加入 3 亿元执行约束" ALWAYS enters 3亿 / 单日 / 未揭晓 (preserving user pick)!
    document.getElementById("enterAct2Btn").addEventListener("click", () => {
      if (state.express) {
        applyExpressStep(1);
      } else {
        enterFixedAct2Scenario({ cap: "3", win: 0, a2Sub: 0 });
      }
    });

    document.getElementById("a1DeepBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "weighting", layer: "v4_30", fee: "net_10bp", stage: "all" });
    });
    const precBtn = document.getElementById("a1OpenPrecBtn");
    if (precBtn) {
      precBtn.addEventListener("click", (e) => callbacks.onOpenEvidence("stats", e.currentTarget));
    }

    const act1Svg = document.getElementById("act1Svg");
    const a1IdxFromX = (clientX) => {
      if (!a1Geo) return state.a1Cursor;
      const rect = act1Svg.getBoundingClientRect();
      const rx = ((clientX - rect.left) / rect.width) * a1Geo.W;
      return Math.round(Math.max(0, Math.min(1, (rx - a1Geo.pad.left) / a1Geo.plotW)) * endIdx);
    };
    act1Svg.addEventListener("pointermove", (e) => updateAct1Cursor(a1IdxFromX(e.clientX)));
    act1Svg.addEventListener("pointerdown", (e) => updateAct1Cursor(a1IdxFromX(e.clientX)));
    act1Svg.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 1 : 10;
      if (e.key === "ArrowLeft") { e.preventDefault(); updateAct1Cursor(state.a1Cursor - step); }
      else if (e.key === "ArrowRight") { e.preventDefault(); updateAct1Cursor(state.a1Cursor + step); }
      else if (e.key === "Home") { e.preventDefault(); updateAct1Cursor(0); }
      else if (e.key === "End") { e.preventDefault(); updateAct1Cursor(endIdx); }
    });

    // Act 2
    document.querySelectorAll("#a2CapPills [data-cap]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cap = btn.dataset.cap;
        renderAct2UI();
        callbacks.onStateChange(false);
      });
    });
    document.querySelectorAll("#a2WinPills [data-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.win = Number(btn.dataset.win);
        if (state.express && state.cap === "3" && state.a2Sub === 0) {
          state.expressStep = state.win === 1 ? 2 : 1;
        }
        renderAll(false);
      });
    });
    document.getElementById("a2Quick3dBtn").addEventListener("click", () => {
      state.win = state.win === 1 ? 0 : 1;
      if (state.express && state.cap === "3" && state.a2Sub === 0) {
        state.expressStep = state.win === 1 ? 2 : 1;
      }
      renderAll(false);
    });
    document.getElementById("a2LiqDeepBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "execution", cap: state.cap, win: 2, focusTarget: "leStressCard" });
    });
    document.getElementById("a2PrimaryActionBtn").addEventListener("click", () => {
      if (state.a2Sub === 0) {
        if (state.express) {
          applyExpressStep(3);
        } else {
          state.a2Sub = 1;
          renderAll(false);
        }
      } else if (state.express) {
        applyExpressStep(4);
      } else {
        state.act = 3;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      }
    });
    document.getElementById("a2OpenStatBtn").addEventListener("click", (e) => callbacks.onOpenEvidence("stats", e.currentTarget));
    document.getElementById("a2DeepExecBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "execution", cap: state.cap, win: state.win, focusTarget: "leStressCard" });
    });
    document.getElementById("a2DeepBaseBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "execution", cap: state.cap, win: state.win, focusTarget: "leStressCard" });
    });

    // Act 3
    document.getElementById("a3DownBtn").addEventListener("click", () => { state.rank = Math.max(1, state.rank - 1); renderAct3UI(); callbacks.onStateChange(false); });
    document.getElementById("a3UpBtn").addEventListener("click", () => { state.rank = Math.min(90, state.rank + 1); renderAct3UI(); callbacks.onStateChange(false); });
    document.getElementById("a3Slider").addEventListener("input", (e) => { state.rank = Number(e.target.value); renderAct3UI(); callbacks.onStateChange(false); });
    document.querySelectorAll("#a3Presets [data-rank]").forEach((btn) => {
      btn.addEventListener("click", () => { state.rank = Number(btn.dataset.rank); renderAct3UI(); callbacks.onStateChange(false); });
    });
    document.getElementById("a3RealCaseBtns").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-case-rank]");
      if (!btn) return;
      state.role = "incumbent";
      state.rank = Number(btn.dataset.caseRank);
      renderAct3UI();
      callbacks.onStateChange(false);
    });
    document.querySelectorAll("#act3 [data-role]").forEach((btn) => {
      btn.addEventListener("click", () => { state.role = btn.dataset.role; renderAct3UI(); callbacks.onStateChange(false); });
    });
    document.getElementById("a3LocateStockBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "holdings", htab: "space", stock: activeCaseCode || "601009.SH" });
    });
    document.getElementById("openM1Btn").addEventListener("click", (e) => callbacks.onOpenEvidence("m1", e.currentTarget));
    document.getElementById("a3DeepHoldingsBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "holdings", htab: "space", stock: activeCaseCode || null });
    });
    document.getElementById("act3NextBtn").addEventListener("click", () => {
      state.act = 4;
      state.a4Sub = 0;
      window.scrollTo({ top: 0, behavior: "auto" });
      renderAll(true);
    });

    // Act 4A
    document.querySelectorAll("#a4BankModePills [data-bank-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.bankTab = btn.dataset.bankTab;
        renderAct4aBars();
        callbacks.onStateChange(false);
      });
    });
    document.getElementById("a4DeepRiskBtn").addEventListener("click", () => {
      callbacks.onOpenResearch({ tab: "risk", rbtab: state.bankTab === "crosspool" ? "crosspool" : "samepool" });
    });
    document.getElementById("enterAct4bBtn").addEventListener("click", () => {
      state.express = false;
      state.a4Sub = 1;
      state.ddStop = 1;
      state.ddCursor = ddStops[1].idx;
      state.ddHoverIdx = null;
      state.ddLockIdx = null;
      window.scrollTo({ top: 0, behavior: "auto" });
      renderAll(true);
    });

    // Act 4B
    document.getElementById("a4bBackBankBtn").addEventListener("click", () => {
      state.a4Sub = 0;
      window.scrollTo({ top: 0, behavior: "auto" });
      renderAll(false);
    });
    // Signature User Journey: Act 4B July -> Research Lab Calendar/Range (June-July review carrying active overlays!)
    document.getElementById("a4bDeepCalendarBtn").addEventListener("click", () => {
      const carrySeries = ["iv"];
      if (state.ddGMVP) carrySeries.push("gmvp");
      if (state.ddHS300) carrySeries.push("hs");
      if (carrySeries.length === 1) carrySeries.push("gmvp", "hs");
      callbacks.onOpenResearch({
        tab: "calendar",
        strat: "iv",
        basis: "abs",
        start: "2026-06-01",
        end: "2026-07-31",
        series: carrySeries,
        focusTarget: "lcRangeSection",
      });
    });
    document.getElementById("a4bAdvanceBtn").addEventListener("click", () => {
      if (state.ddStop < 3) {
        state.ddStop += 1;
        state.ddCursor = ddStops[state.ddStop].idx;
        state.ddHoverIdx = null;
        state.ddLockIdx = null;
        renderAll(false);
      } else {
        state.act = 5;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      }
    });
    document.querySelectorAll("#act4bView [data-stop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.ddStop = Number(btn.dataset.stop);
        state.ddCursor = ddStops[state.ddStop].idx;
        state.ddHoverIdx = null;
        state.ddLockIdx = null;
        renderAll(false);
      });
    });
    document.querySelectorAll("#act4bView [data-ddmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.ddMode = btn.dataset.ddmode;
        renderAll(false);
      });
    });
    document.querySelectorAll("#act4bView [data-ddreveal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.ddReveal = btn.dataset.ddreveal;
        renderAll(false);
      });
    });
    document.getElementById("a4bToggleGMVP").addEventListener("click", () => {
      state.ddGMVP = !state.ddGMVP;
      renderAll(false);
    });
    document.getElementById("a4bToggleHS300").addEventListener("click", () => {
      state.ddHS300 = !state.ddHS300;
      renderAll(false);
    });
    document.getElementById("a4bUnlockBtn").addEventListener("click", () => {
      state.ddLockIdx = null;
      state.ddHoverIdx = null;
      renderAct4bText();
      drawAct4bCursor();
      callbacks.onStateChange(false);
    });

    // Act 4B hover (NEVER writes URL!) vs click-to-lock (writes ddlock via replaceState!)
    const act4bSvg = document.getElementById("act4bSvg");
    const a4bIdxFromX = (clientX) => {
      if (!a4bGeo) return ddStops[state.ddStop].idx;
      const rect = act4bSvg.getBoundingClientRect();
      const rx = ((clientX - rect.left) / rect.width) * a4bGeo.W;
      const raw = Math.round(Math.max(0, Math.min(1, (rx - a4bGeo.pad.left) / a4bGeo.plotW)) * endIdx);
      return Math.min(raw, a4bGeo.drawLimit);
    };
    act4bSvg.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      state.ddHoverIdx = a4bIdxFromX(e.clientX);
      renderAct4bText();
      drawAct4bCursor();
    });
    act4bSvg.addEventListener("pointerleave", () => {
      if (state.ddHoverIdx !== null) {
        state.ddHoverIdx = null;
        renderAct4bText();
        drawAct4bCursor();
      }
    });
    act4bSvg.addEventListener("pointerdown", (e) => {
      const idx = a4bIdxFromX(e.clientX);
      state.ddHoverIdx = null;
      state.ddLockIdx = idx;
      renderAct4bText();
      drawAct4bCursor();
      callbacks.onStateChange(false);
    });
    act4bSvg.addEventListener("keydown", (e) => {
      if (!a4bGeo) return;
      const step = e.shiftKey ? 1 : 8;
      const cur = state.ddLockIdx !== null ? state.ddLockIdx : ddStops[state.ddStop].idx;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        state.ddLockIdx = Math.max(0, cur - step);
        renderAct4bText();
        drawAct4bCursor();
        callbacks.onStateChange(false);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        state.ddLockIdx = Math.min(a4bGeo.drawLimit, cur + step);
        renderAct4bText();
        drawAct4bCursor();
        callbacks.onStateChange(false);
      } else if (e.key === "Home") {
        e.preventDefault();
        state.ddLockIdx = 0;
        renderAct4bText();
        drawAct4bCursor();
        callbacks.onStateChange(false);
      } else if (e.key === "End") {
        e.preventDefault();
        state.ddLockIdx = a4bGeo.drawLimit;
        renderAct4bText();
        drawAct4bCursor();
        callbacks.onStateChange(false);
      }
    });

    // Act 5
    document.querySelectorAll("[data-open-lab]").forEach((btn) => {
      btn.addEventListener("click", () => callbacks.onOpenResearch({ tab: btn.dataset.openLab }));
    });
    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.express = false;
        state.act = Number(btn.dataset.jump);
        if (state.act === 4) state.a4Sub = 0;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderAll(true);
      });
    });
    // FIXED #1: Act 5 "回看 3 亿压测" ALWAYS enters fixed 3亿 / 单日 / 未揭晓!
    document.querySelectorAll("[data-jump-fixed]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.jumpFixed === "act2-3yi") {
          enterFixedAct2Scenario({ cap: "3", win: 0, a2Sub: 0, clearExpress: true });
        }
      });
    });
  }

  function onResize() {
    if (document.getElementById("presStage").hidden) return;
    if (state.act === 1) drawAct1Chart();
    if (state.act === 4 && state.a4Sub === 1) drawAct4bChart();
  }

  global.M4Presentation = {
    init,
    getState,
    snapshot,
    restoreSnapshot,
    getReturnLabel,
    getShortReturnLabel,
    writeParams,
    loadParams,
    renderAll,
    applyExpressStep,
    enterFixedAct2Scenario,
    jumpToAct,
    stepForward,
    stepBackward,
    resetAll,
    onResize,
    ddStops,
  };
})(window);
