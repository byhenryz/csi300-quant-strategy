/* ==========================================================================
   EnTech · M4 Research Lab Quantitative Terminal (Release v4)
   6 Native Interactive Quantitative Workspaces:
     1) weighting  : M4-30 Weighting & 50-Stock Dual-Pool Ablation
     2) calendar   : Monthly Heatmap (Desktop / Mobile 3x4) & Range Analyzer
     3) holdings   : 50-Stock 2D/3D Factor Space, Holdings X-Ray, Xueqiu Orders & 101-Factor Lab
     4) execution  : Discrete AUM Stress Matrix (Window Highlight), Impact Curve & 4-Tier HWM Fees
     5) risk       : Bank Decomposition, Shenwan L1 Top-10, Waterfall & Fama-MacBeth Attribution
     6) qa         : Fault-Tolerant Offline Search, NW Tests, Lineage & Problem-Grouped Evidence Index
   ========================================================================== */
(function (global) {
  "use strict";

  const E = global.M4Engine;
  const DS = E.DS;
  const dates = E.dates;
  const N = E.N;

  // =========================================================================
  // DEFAULTS & RESEARCH LAB STATE (Clean Defaults per Tab for URL Reproducibility)
  // =========================================================================
  function tabDefaults() {
    return {
      tab: "weighting",
      // Tab 1: Weighting & Ablation
      lwLayer: "v4_30",
      lwPool: "hs300_clean",
      lwFee: "net_10bp",
      lwStage: "all",
      lwCmode: "nav",
      lwVisibleV4: ["iv", "gmvp"],
      lwVisibleAbl: ["M4", "M5", "bench"],
      lwSolo: null,
      lwCursor: N - 1,
      lwLocked: false,
      // Tab 2: Monthly Calendar & Range Analyzer
      lcStrat: "iv",
      lcBasis: "abs",
      lcMobYear: "2026",
      lcActiveMonth: "2026-06",
      lcStart: E.findDateIndex("2026-06-01"),
      lcEnd: E.findDateIndex("2026-07-31"),
      lcRangeSeries: ["iv", "gmvp", "tiered", "hs"],
      lcRangeCursor: null,
      lcOriginMonth: null,
      lcShowAnn: false,
      lcEditOpen: false,
      // Tab 3: Holdings & Factor Space
      lhSubTab: "space",
      lhDim: "2d",
      lhSelectedCode: null,
      lhLastFocusEl: null,
      lhSearch: "",
      lhInd: "all",
      lhMember: "all",
      lhSort: "full_asc",
      lhOrderFilter: "all",
      lfPool: "hs300",
      lfStage: "train",
      lfAlpha: 15,
      lfM1Clean: true,
      // Tab 4: Execution & Fees
      leCap: "3",
      leWin: 0, // 0=1d, 1=3d, 2=5d highlighted window
      leImpactVer: "v4",
      leImpactY: "0.8",
      leFeeUniv: "iv_30",
      leFeeTier: "C",
      // Tab 5: Risk & Attribution
      lrBankTab: "samepool",
      lrBankExtra: "GMVP",
      lrIndScope: "iv_full",
      lrWaterPool: "hs300",
      lrWaterModel: "M4",
      lrFmModel: "M4",
      // Tab 6: Q&A
      lqQuery: "",
    };
  }

  let state = tabDefaults();
  let callbacks = {
    onStateChange: () => {},
    onJumpPresentation: () => {},
    onOpenLightbox: () => {},
  };

  function resetTabToDefaults(tabName) {
    const d = tabDefaults();
    if (tabName === "weighting") {
      Object.assign(state, {
        lwLayer: d.lwLayer, lwPool: d.lwPool, lwFee: d.lwFee, lwStage: d.lwStage,
        lwCmode: d.lwCmode, lwVisibleV4: d.lwVisibleV4.slice(), lwVisibleAbl: d.lwVisibleAbl.slice(),
        lwSolo: null, lwCursor: d.lwCursor, lwLocked: false,
      });
    } else if (tabName === "calendar") {
      Object.assign(state, {
        lcStrat: d.lcStrat, lcBasis: d.lcBasis, lcMobYear: d.lcMobYear, lcActiveMonth: d.lcActiveMonth,
        lcStart: d.lcStart, lcEnd: d.lcEnd, lcRangeSeries: d.lcRangeSeries.slice(),
        lcOriginMonth: null, lcShowAnn: false, lcEditOpen: false,
      });
    } else if (tabName === "holdings") {
      Object.assign(state, {
        lhSubTab: d.lhSubTab, lhDim: d.lhDim, lhSelectedCode: null, lhSearch: "",
        lhInd: "all", lhMember: "all", lhSort: "full_asc", lhOrderFilter: "all",
        lfPool: "hs300", lfStage: "train", lfAlpha: 15, lfM1Clean: true,
      });
    } else if (tabName === "execution") {
      Object.assign(state, {
        leCap: "3", leWin: 0, leImpactVer: "v4", leImpactY: "0.8", leFeeUniv: "iv_30", leFeeTier: "C",
      });
    } else if (tabName === "risk") {
      Object.assign(state, {
        lrBankTab: "samepool", lrBankExtra: "GMVP", lrIndScope: "iv_full",
        lrWaterPool: "hs300", lrWaterModel: "M4", lrFmModel: "M4",
      });
    } else if (tabName === "qa") {
      state.lqQuery = "";
    }
  }

  function focusLandingElement(id) {
    if (!id) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ behavior: "auto", block: "start" });
      if (typeof el.focus === "function") el.focus({ preventScroll: true });
      el.classList.remove("is-landing-flash");
      void el.offsetWidth;
      el.classList.add("is-landing-flash");
      setTimeout(() => el.classList.remove("is-landing-flash"), 900);
    });
  }

  // =========================================================================
  // COMPLETE REPRODUCIBLE URL ENCODE / DECODE (Every Display-Affecting Param!)
  // =========================================================================
  function writeParams(p) {
    p.set("tab", state.tab);
    if (state.tab === "weighting") {
      if (state.lwLayer !== "v4_30") p.set("layer", state.lwLayer);
      if (state.lwLayer === "ablation_50" && state.lwPool !== "hs300_clean") p.set("pool", state.lwPool);
      if (state.lwFee !== "net_10bp") p.set("fee", state.lwFee);
      if (state.lwStage !== "all") p.set("stage", state.lwStage);
      if (state.lwCmode !== "nav") p.set("cm", state.lwCmode);
      const vis = state.lwLayer === "v4_30" ? state.lwVisibleV4 : state.lwVisibleAbl;
      p.set("vis", vis.join(","));
      if (state.lwSolo) p.set("solo", state.lwSolo);
      if (state.lwLocked) p.set("cur", dates[state.lwCursor]);
    } else if (state.tab === "calendar") {
      p.set("strat", state.lcStrat);
      if (state.lcBasis !== "abs") p.set("basis", state.lcBasis);
      p.set("from", dates[state.lcStart]);
      p.set("to", dates[state.lcEnd]);
      p.set("rs", state.lcRangeSeries.join(","));
      if (state.lcOriginMonth) p.set("ym", state.lcOriginMonth);
      if (state.lcMobYear !== "2026") p.set("my", state.lcMobYear);
      if (state.lcShowAnn) p.set("ann", "1");
    } else if (state.tab === "holdings") {
      if (state.lhSubTab !== "space") p.set("htab", state.lhSubTab);
      if (state.lhSubTab === "space") {
        if (state.lhDim !== "2d") p.set("dim", state.lhDim);
        if (state.lhSelectedCode) p.set("stock", state.lhSelectedCode);
        if (state.lhInd !== "all") p.set("ind", state.lhInd);
        if (state.lhMember !== "all") p.set("mem", state.lhMember);
        if (state.lhSort !== "full_asc") p.set("sort", state.lhSort);
        if (state.lhSearch.trim()) p.set("hq", state.lhSearch.trim().slice(0, 24));
      } else if (state.lhSubTab === "xueqiu") {
        if (state.lhOrderFilter !== "all") p.set("of", state.lhOrderFilter);
      } else if (state.lhSubTab === "factorlab") {
        if (state.lfPool !== "hs300") p.set("fpool", state.lfPool);
        if (state.lfStage !== "train") p.set("fstage", state.lfStage);
        if (state.lfAlpha !== 15) p.set("alpha", String(state.lfAlpha));
        if (!state.lfM1Clean) p.set("m1", "0");
      }
    } else if (state.tab === "execution") {
      if (state.leCap !== "3") p.set("ecap", state.leCap);
      if (state.leWin !== 0) p.set("ewin", String(state.leWin));
      if (state.leImpactVer !== "v4") p.set("iver", state.leImpactVer);
      if (state.leImpactY !== "0.8") p.set("iy", state.leImpactY);
      if (state.leFeeUniv !== "iv_30") p.set("funiv", state.leFeeUniv);
      if (state.leFeeTier !== "C") p.set("ftier", state.leFeeTier);
    } else if (state.tab === "risk") {
      if (state.lrBankTab !== "samepool") p.set("rbtab", state.lrBankTab);
      if (state.lrBankExtra !== "GMVP") p.set("rbex", state.lrBankExtra);
      if (state.lrIndScope !== "iv_full") p.set("ind", state.lrIndScope);
      if (state.lrWaterPool !== "hs300") p.set("wp", state.lrWaterPool);
      if (state.lrWaterModel !== "M4") p.set("wm", state.lrWaterModel);
      if (state.lrFmModel !== "M4") p.set("fm", state.lrFmModel);
    }
  }

  function loadParams(p) {
    const validTabs = ["weighting", "calendar", "holdings", "execution", "risk", "qa"];
    const tab = p.get("tab");
    state.tab = tab && validTabs.includes(tab) ? tab : "weighting";

    // Always decode missing fields strictly as defaults for the active tab (zero stale bleed!)
    resetTabToDefaults(state.tab);

    if (state.tab === "weighting") {
      const layer = p.get("layer");
      if (layer === "v4_30" || layer === "ablation_50") state.lwLayer = layer;
      const pool = p.get("pool");
      if (pool && pool in DS.ledger_experiments) state.lwPool = pool;
      const fee = p.get("fee");
      if (fee && ["net_10bp", "net_histtax", "gross", "net_5bp"].includes(fee)) {
        state.lwFee = state.lwLayer === "v4_30" && fee === "net_5bp" ? "net_10bp" : fee;
      }
      const stage = p.get("stage");
      if (stage && stage in E.STAGE_RANGES) state.lwStage = stage;
      if (p.get("cm") === "dd") state.lwCmode = "dd";
      const allKeys = getLwPoolKeys();
      const vis = (p.get("vis") || "").split(",").filter((k) => allKeys.includes(k));
      if (vis.length) {
        if (state.lwLayer === "v4_30") state.lwVisibleV4 = vis;
        else state.lwVisibleAbl = vis;
      }
      const solo = p.get("solo");
      if (solo && allKeys.includes(solo)) state.lwSolo = solo;
      const cur = p.get("cur");
      if (cur) {
        const ci = E.findDateIndex(cur);
        if (ci >= 0) { state.lwCursor = ci; state.lwLocked = true; }
      }
    } else if (state.tab === "calendar") {
      const strat = p.get("strat");
      if (strat && ["iv", "gmvp", "tiered", "ew", "standard", "hs", "zz"].includes(strat)) {
        state.lcStrat = strat;
      }
      const basis = p.get("basis");
      if (basis && ["abs", "rel_hs", "rel_zz"].includes(basis)) state.lcBasis = basis;
      if (p.get("from") || p.get("to")) {
        const norm = E.normalizeDateRange(p.get("from"), p.get("to"));
        state.lcStart = norm.start;
        state.lcEnd = norm.end;
      }
      const rs = (p.get("rs") || "").split(",").filter((k) => ["iv", "gmvp", "tiered", "ew", "standard", "hs", "zz"].includes(k));
      if (rs.length) state.lcRangeSeries = rs;
      if (!state.lcRangeSeries.includes(state.lcStrat)) state.lcRangeSeries.unshift(state.lcStrat);
      const ym = p.get("ym");
      if (ym && E.MONTH_GROUPS.has(ym)) {
        state.lcOriginMonth = ym;
        state.lcActiveMonth = ym;
        state.lcMobYear = ym.slice(0, 4); // Auto-sync mobile calendar year!
      } else {
        state.lcOriginMonth = null;
        state.lcActiveMonth = null;
        if (dates[state.lcStart]) state.lcMobYear = dates[state.lcStart].slice(0, 4);
      }
      const my = p.get("my");
      if (my && E.YEAR_GROUPS.has(my)) state.lcMobYear = my;
      if (p.get("ann") === "1") state.lcShowAnn = true;
    } else if (state.tab === "holdings") {
      const htab = p.get("htab");
      if (htab && ["space", "xueqiu", "factorlab"].includes(htab)) state.lhSubTab = htab;
      if (p.get("dim") === "3d") state.lhDim = "3d";
      const stock = p.get("stock");
      if (stock && DS.holdings.stocks_50.some((s) => s.code === stock)) state.lhSelectedCode = stock;
      const ind = p.get("ind");
      if (ind && (ind === "all" || DS.holdings.stocks_50.some((s) => s.industry === ind))) state.lhInd = ind;
      const mem = p.get("mem");
      if (mem && ["all", "iv30", "buffer", "base_only"].includes(mem)) state.lhMember = mem;
      const sort = p.get("sort");
      if (sort && ["full_asc", "r50_asc", "ivw_desc", "score_desc"].includes(sort)) state.lhSort = sort;
      const hq = p.get("hq");
      if (hq) state.lhSearch = hq.slice(0, 24);
      const of = p.get("of");
      if (of && ["all", "sell", "buy", "keep"].includes(of)) state.lhOrderFilter = of;
      const fpool = p.get("fpool");
      if (fpool === "hs300" || fpool === "zz500") state.lfPool = fpool;
      const fstage = p.get("fstage");
      if (fstage === "train" || fstage === "validation" || fstage === "seen") state.lfStage = fstage;
      const alpha = Number(p.get("alpha"));
      if (Number.isInteger(alpha) && alpha >= 1 && alpha <= 101) state.lfAlpha = alpha;
      if (p.get("m1") === "0") state.lfM1Clean = false;
    } else if (state.tab === "execution") {
      const ecap = p.get("ecap");
      if (ecap && ["1", "2", "3", "5", "10", "15"].includes(ecap)) state.leCap = ecap;
      const ewin = Number(p.get("ewin"));
      if (ewin === 0 || ewin === 1 || ewin === 2) state.leWin = ewin;
      const iver = p.get("iver");
      if (iver === "v4" || iver === "legacy") state.leImpactVer = iver;
      const iy = p.get("iy");
      if (iy === "0.5" || iy === "0.8" || iy === "1.0") state.leImpactY = iy;
      const funiv = p.get("funiv");
      if (funiv === "iv_30" || funiv === "base_50") state.leFeeUniv = funiv;
      const ftier = p.get("ftier");
      if (ftier && ["A", "B", "C", "D"].includes(ftier)) state.leFeeTier = ftier;
    } else if (state.tab === "risk") {
      const rbtab = p.get("rbtab");
      if (rbtab === "samepool" || rbtab === "crosspool") state.lrBankTab = rbtab;
      const rbex = p.get("rbex");
      if (rbex && ["GMVP", "分层", "最大分散化"].includes(rbex)) state.lrBankExtra = rbex;
      const ind = p.get("ind");
      if (ind && ["iv_full", "iv_latest", "gmvp_full", "gmvp_latest", "hs50_full", "zz50_full"].includes(ind)) state.lrIndScope = ind;
      const wp = p.get("wp");
      if (wp === "hs300" || wp === "zz500") state.lrWaterPool = wp;
      const wm = p.get("wm");
      if (wm && ["M4", "M5", "M1", "M2", "M3b"].includes(wm)) state.lrWaterModel = wm;
      const fm = p.get("fm");
      if (fm && ["M4", "M5", "M1", "M2"].includes(fm)) state.lrFmModel = fm;
    }
  }

  function openWithContext(ctx = {}) {
    if (ctx.tab) state.tab = ctx.tab;

    // Weighting explicit overrides
    if (ctx.layer) state.lwLayer = ctx.layer;
    if (ctx.pool) state.lwPool = ctx.pool;
    if (ctx.fee) state.lwFee = ctx.fee;
    if (ctx.stage) state.lwStage = ctx.stage;
    if (ctx.cmode) state.lwCmode = ctx.cmode;
    if (ctx.vis && Array.isArray(ctx.vis)) {
      if (state.lwLayer === "v4_30") state.lwVisibleV4 = ctx.vis.slice();
      else state.lwVisibleAbl = ctx.vis.slice();
    }
    if (ctx.solo !== undefined) state.lwSolo = ctx.solo;

    // Calendar explicit overrides (NEVER silently switches basis unless explicitly requested!)
    if (ctx.strat) {
      state.lcStrat = ctx.strat;
      if (!state.lcRangeSeries.includes(ctx.strat)) state.lcRangeSeries.unshift(ctx.strat);
    }
    if (ctx.basis) state.lcBasis = ctx.basis;
    if (ctx.start || ctx.end) {
      const norm = E.normalizeDateRange(ctx.start, ctx.end);
      state.lcStart = norm.start;
      state.lcEnd = norm.end;
      state.lcOriginMonth = ctx.ym || null;
      state.lcActiveMonth = ctx.ym || (ctx.start && ctx.end && ctx.start.slice(0, 7) === ctx.end.slice(0, 7) ? ctx.start.slice(0, 7) : null);
      if (state.lcActiveMonth) state.lcMobYear = state.lcActiveMonth.slice(0, 4);
      else if (dates[state.lcStart]) state.lcMobYear = dates[state.lcStart].slice(0, 4);
      state.lcShowAnn = false;
    }
    if (ctx.series && Array.isArray(ctx.series) && ctx.series.length) {
      state.lcRangeSeries = Array.from(new Set(ctx.series));
      if (!state.lcRangeSeries.includes(state.lcStrat)) state.lcRangeSeries.unshift(state.lcStrat);
    }

    // Holdings / Factor Lab explicit overrides
    if (ctx.htab) state.lhSubTab = ctx.htab;
    if (ctx.stock !== undefined) {
      state.lhSelectedCode = ctx.stock;
      if (ctx.stock) {
        state.lhSearch = "";
        state.lhInd = "all";
        state.lhMember = "all";
      }
    }
    if (ctx.fpool) state.lfPool = ctx.fpool;
    if (ctx.fstage) state.lfStage = ctx.fstage;
    if (ctx.alpha) state.lfAlpha = ctx.alpha;

    // Execution explicit overrides (carries BOTH cap AND window!)
    if (ctx.cap !== undefined && ["1", "2", "3", "5", "10", "15"].includes(String(ctx.cap))) state.leCap = String(ctx.cap);
    if (ctx.win !== undefined && [0, 1, 2].includes(Number(ctx.win))) state.leWin = Number(ctx.win);
    if (ctx.funiv) state.leFeeUniv = ctx.funiv;
    if (ctx.ftier) state.leFeeTier = ctx.ftier;

    // Risk explicit overrides
    if (ctx.rbtab) state.lrBankTab = ctx.rbtab;
    if (ctx.fm) state.lrFmModel = ctx.fm;

    if (ctx.q !== undefined) state.lqQuery = ctx.q;

    renderActiveTab(true);
    if (ctx.focusTarget) focusLandingElement(ctx.focusTarget);
  }

  // =========================================================================
  // MODULE 1: WEIGHTING & DUAL-POOL BACKTEST WORKBENCH
  // =========================================================================
  const V4_ORDER = ["iv", "gmvp", "ew", "tiered", "md", "standard", "hs", "m5_iv", "m5_ew"];
  const ABL_COLORS = {
    M4: { name: "M4 四因子主推", color: "#A0442C", dash: "" },
    M5: { name: "M5 五因子", color: "#22577B", dash: "7 4" },
    M1: { name: "M1 基准", color: "#3A6B52", dash: "4 3" },
    M2: { name: "M2 纯价值", color: "#9C6B21", dash: "8 3 2 3" },
    M3b: { name: "M3b 价值+低波", color: "#6A4E85", dash: "2 3" },
    M3a: { name: "M3a 价值+换手", color: "#8B5E4B", dash: "6 2" },
    M0a: { name: "M0a 分层基线", color: "#6A755E", dash: "3 3" },
    M0b: { name: "M0b 高换手对照", color: "#52585B", dash: "2 2" },
    bench: { name: "基准价格指数", color: "#858C8F", dash: "3 4" },
  };
  let lwGeo = null;

  function estTextWidth(str, fontSize = 11.5) {
    let w = 0;
    for (const ch of String(str)) w += ch.charCodeAt(0) > 127 ? fontSize * 1.02 : fontSize * 0.62;
    return w;
  }

  function getLwPoolKeys() {
    if (state.lwLayer === "v4_30") return V4_ORDER;
    const models = Object.keys(DS.ledger_experiments[state.lwPool]);
    return [...models, "bench"];
  }

  function getLwSeriesArr(key) {
    if (state.lwLayer === "v4_30") return E.getSeries(key, state.lwFee);
    if (key === "bench") return E.getSeries(state.lwPool === "zz500" ? "zz" : "hs", state.lwFee);
    return E.getLedgerNav(state.lwPool, key, state.lwFee);
  }

  function getLwMeta(key) {
    if (state.lwLayer === "v4_30") {
      const m = E.SERIES_META[key];
      return { name: m.name, short: m.short, color: m.color, dash: m.dash, width: m.width };
    }
    if (key === "bench") {
      return {
        name: state.lwPool === "zz500" ? "中证 500 价格指数" : "沪深 300 价格指数",
        short: state.lwPool === "zz500" ? "中证500" : "沪深300",
        color: "#858C8F",
        dash: "3 4",
        width: 1.7,
      };
    }
    const a = ABL_COLORS[key] || { name: key, color: "#444", dash: "" };
    return { name: a.name, short: key, color: a.color, dash: a.dash, width: key === "M4" ? 2.5 : 2.0 };
  }

  function renderWeightingModule() {
    const isV4 = state.lwLayer === "v4_30";
    document.getElementById("lwPoolGroup").hidden = isV4;
    document.getElementById("lwFee5bpBtn").hidden = isV4;
    if (isV4 && state.lwFee === "net_5bp") state.lwFee = "net_10bp";

    const poolNames = { hs300_clean: "沪深 300 干净池", hs300_full: "沪深 300 原共同池", zz500: "中证 500" };
    document.getElementById("lwTitle").textContent = isV4
      ? `M4-30 五配权扩展对照（沪深 300 · ${E.FEE_SHORT[state.lwFee]}）`
      : `50 股模型消融回测（${poolNames[state.lwPool]} · ${E.FEE_SHORT[state.lwFee]}）`;

    document.querySelectorAll("#lwLayerPills [data-layer]").forEach((b) => b.classList.toggle("is-active", b.dataset.layer === state.lwLayer));
    document.querySelectorAll("#lwPoolPills [data-pool]").forEach((b) => b.classList.toggle("is-active", b.dataset.pool === state.lwPool));
    document.querySelectorAll("#lwFeePills [data-fee]").forEach((b) => b.classList.toggle("is-active", b.dataset.fee === state.lwFee));
    document.querySelectorAll("#lwStagePills [data-stage]").forEach((b) => b.classList.toggle("is-active", b.dataset.stage === state.lwStage));
    document.querySelectorAll("#lwChartModePills [data-cmode]").forEach((b) => b.classList.toggle("is-active", b.dataset.cmode === state.lwCmode));

    const allKeys = getLwPoolKeys();
    const visList = isV4 ? state.lwVisibleV4 : state.lwVisibleAbl;
    const validVis = visList.filter((k) => allKeys.includes(k));
    if (!validVis.length) validVis.push(allKeys[0]);
    if (isV4) state.lwVisibleV4 = validVis;
    else state.lwVisibleAbl = validVis;
    if (state.lwSolo && !allKeys.includes(state.lwSolo)) state.lwSolo = null;

    const legEl = document.getElementById("lwLegendStrip");
    legEl.innerHTML = allKeys
      .map((k) => {
        const m = getLwMeta(k);
        const on = state.lwSolo ? state.lwSolo === k : validVis.includes(k);
        return `<div class="leg-chip ${on ? "" : "is-off"}" data-leg-toggle="${k}">
          <span class="leg-line ${m.dash ? "is-dash" : ""}" style="--c:${m.color}"></span>
          <span>${m.name}</span>
          <button type="button" class="leg-solo" data-leg-solo="${k}" title="仅看该曲线">${state.lwSolo === k ? "已独看" : "独看"}</button>
        </div>`;
      })
      .join("");

    const activeKeys = state.lwSolo ? [state.lwSolo] : validVis;
    const stg = E.STAGE_RANGES[state.lwStage];
    if (state.lwCursor < stg.start || state.lwCursor > stg.end) {
      state.lwCursor = stg.end;
      state.lwLocked = false;
    }

    drawWeightingChart(activeKeys, stg);
    renderWeightingTables(allKeys, activeKeys, stg);
  }

  function drawWeightingChart(activeKeys, stg) {
    const svg = document.getElementById("lwChartSvg");
    if (!svg || document.getElementById("lab-weighting").hidden || document.getElementById("labStage").hidden) return;
    const rect = svg.getBoundingClientRect();
    const W = Math.max(290, Math.round(rect.width || 760));
    const H = Math.max(230, Math.round(rect.height || 376));
    const isNarrow = W < 520;

    const isDD = state.lwCmode === "dd";
    const seriesList = activeKeys
      .map((k) => {
        const full = getLwSeriesArr(k);
        if (!full) return null;
        const rebased = E.rebaseSlice(full, stg.start, stg.end);
        let vals = rebased;
        if (isDD) {
          let pk = 1.0;
          vals = rebased.map((v) => {
            if (v > pk) pk = v;
            return v / pk - 1;
          });
        }
        return { key: k, meta: getLwMeta(k), values: vals };
      })
      .filter(Boolean);

    // Measure longest right-edge label so ZERO clipping occurs on mobile or desktop!
    const labelFontSize = isNarrow ? 10.5 : 11.5;
    const rawLabels = seriesList.map((s) => {
      const lv = s.values[s.values.length - 1];
      return isNarrow ? s.meta.short : `${s.meta.short} ${isDD ? E.fmtPct(lv, 1) : lv.toFixed(4)}`;
    });
    const maxLblW = Math.max(44, ...rawLabels.map((t) => estTextWidth(t, labelFontSize)));
    const pad = {
      top: 20,
      right: Math.ceil(Math.min(W * 0.34, maxLblW + 16)),
      bottom: 28,
      left: isNarrow ? 40 : 52,
    };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allVals = seriesList.flatMap((s) => s.values);
    let minV = isDD ? Math.min(-0.05, ...allVals) * 1.08 : Math.min(0.98, ...allVals);
    let maxV = isDD ? 0.005 : Math.max(1.04, ...allVals);
    if (!isDD) {
      const span = maxV - minV || 0.1;
      minV -= span * 0.04;
      maxV += span * 0.05;
    }

    const len = stg.end - stg.start;
    const xOf = (relI) => pad.left + (len > 0 ? (relI / len) * plotW : 0);
    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    for (let t = 0; t <= 5; t++) {
      const v = minV + ((maxV - minV) * t) / 5;
      const y = yOf(v);
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: pad.left + plotW, y2: y, stroke: "rgba(25,27,27,0.09)" }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 7, y: y + 4, "text-anchor": "end", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, isDD ? `${(v * 100).toFixed(0)}%` : v.toFixed(2)));
    }
    if (!isDD && minV <= 1 && maxV >= 1) {
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: yOf(1), x2: pad.left + plotW, y2: yOf(1), stroke: "rgba(25,27,27,0.28)", "stroke-width": 1.2 }));
    }

    const xCount = isNarrow ? 3 : 5;
    for (let j = 0; j < xCount; j++) {
      const rel = Math.round((j * len) / (xCount - 1));
      const x = xOf(rel);
      svg.appendChild(E.svgEl("line", { x1: x, y1: pad.top + plotH, x2: x, y2: pad.top + plotH + 4, stroke: "rgba(25,27,27,0.24)" }));
      svg.appendChild(E.svgEl("text", { x, y: pad.top + plotH + 18, "text-anchor": j === 0 ? "start" : j === xCount - 1 ? "end" : "middle", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, dates[stg.start + rel].slice(0, isNarrow ? 4 : 7)));
    }

    const endItems = [];
    seriesList.forEach((s, idx) => {
      const d = s.values.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join("");
      svg.appendChild(E.svgEl("path", { d, fill: "none", stroke: s.meta.color, "stroke-width": s.meta.width, "stroke-dasharray": s.meta.dash || null, "stroke-linejoin": "round" }));
      endItems.push({ label: rawLabels[idx], color: s.meta.color, y: yOf(s.values[s.values.length - 1]) });
    });

    const resolved = E.avoidOverlap(endItems, 17, pad.top + 12, pad.top + plotH - 8);
    const ex = xOf(len);
    resolved.forEach((it) => {
      svg.appendChild(E.svgEl("circle", { cx: ex, cy: it.y, r: 3, fill: it.color }));
      svg.appendChild(E.svgEl("text", { x: ex + 7, y: it.labelY + 4, "font-size": labelFontSize, "font-weight": 700, fill: it.color, "font-family": "var(--mono)" }, it.label));
    });

    const cursorLayer = E.svgEl("g");
    svg.appendChild(cursorLayer);
    lwGeo = { W, pad, plotW, plotH, xOf, yOf, seriesList, stg, len, isDD, cursorLayer };
    updateWeightingCursor(state.lwCursor);
  }

  function updateWeightingCursor(globalIdx) {
    if (!lwGeo) return;
    const { pad, plotH, xOf, yOf, seriesList, stg, isDD, cursorLayer } = lwGeo;
    const c = Math.max(stg.start, Math.min(stg.end, globalIdx));
    state.lwCursor = c;
    const rel = c - stg.start;
    const cx = xOf(rel);

    cursorLayer.innerHTML = "";
    cursorLayer.appendChild(E.svgEl("line", { x1: cx, y1: pad.top, x2: cx, y2: pad.top + plotH, stroke: "rgba(25,27,27,0.34)", "stroke-dasharray": "3 3" }));

    const chips = seriesList.map((s) => {
      const v = s.values[rel];
      cursorLayer.appendChild(E.svgEl("circle", { cx, cy: yOf(v), r: 4.2, fill: "#FCFBF7", stroke: s.meta.color, "stroke-width": 2.2 }));
      return `<span class="tel-item" style="color:${s.meta.color}"><strong>${s.meta.short}</strong> ${isDD ? E.fmtPct(v, 2) : E.fmtNav(v, 4)}</span>`;
    });

    let spreadHtml = "";
    if (seriesList.length >= 2) {
      const a = seriesList[0], b = seriesList[1];
      const diff = a.values[rel] - b.values[rel];
      spreadHtml = `<span class="tel-spread">${a.meta.short} − ${b.meta.short} ${isDD ? E.fmtPP(diff * 100) : (diff >= 0 ? "+" : "−") + Math.abs(diff).toFixed(4)}</span>`;
    }
    const lockBtn = state.lwLocked ? `<button type="button" class="link-btn" id="lwUnlockBtn">已锁定 · 解锁</button>` : "";
    document.getElementById("lwTelemetry").innerHTML = `<span class="tel-date">${dates[c]}</span>${chips.join("")}${spreadHtml}${lockBtn}`;
    const ub = document.getElementById("lwUnlockBtn");
    if (ub) {
      ub.addEventListener("click", () => {
        state.lwLocked = false;
        updateWeightingCursor(stg.end);
        callbacks.onStateChange(false);
      });
    }
  }

  function renderWeightingTables(allKeys, activeKeys, stg) {
    document.getElementById("lwStatsScope").textContent = `${dates[stg.start]} — ${dates[stg.end]}（${stg.end - stg.start + 1}日）`;
    const tbody = document.querySelector("#lwStatsTable tbody");
    tbody.innerHTML = allKeys
      .map((k) => {
        const arr = getLwSeriesArr(k);
        if (!arr) return "";
        const st = E.computeRangeStats(arr, stg.start, stg.end);
        const m = getLwMeta(k);
        const isAct = activeKeys.includes(k);
        return `<tr class="${isAct ? "is-selected" : ""}">
          <td><span style="color:${m.color};font-weight:700">●</span> ${m.name}</td>
          <td>${E.fmtPct(st.cum)}</td>
          <td>${E.fmtPct(st.ann)}</td>
          <td>${E.fmtNum(st.sharpe, 2)}</td>
          <td>${E.fmtPct(st.rangeDD)}</td>
        </tr>`;
      })
      .join("");

    const diagBody = document.querySelector("#lwFixedDiagTable tbody");
    const isV4 = state.lwLayer === "v4_30";
    if (isV4) {
      const diagRows = [
        { name: "M4-30 IV", turn: DS.perf.IV.net_10bp.all.turn, eff: DS.diag.IV.eff_n_mean, cap7: DS.diag.IV.hit_cap7_mean, p10: DS.capacity.v4.m4_30_iv.p10_1d_5pct_yi },
        { name: "M4-30 GMVP", turn: DS.perf.GMVP.net_10bp.all.turn, eff: DS.diag.GMVP.eff_n_mean, cap7: DS.diag.GMVP.hit_cap7_mean, p10: DS.capacity.v4.m4_30_gmvp.p10_1d_5pct_yi },
        { name: "M4-30 等权", turn: DS.perf["等权"].net_10bp.all.turn, eff: DS.diag["等权"].eff_n_mean, cap7: DS.diag["等权"].hit_cap7_mean, p10: DS.capacity.v4.m4_30_ew.p10_1d_5pct_yi },
        { name: "M4-30 分层", turn: DS.perf["分层"].net_10bp.all.turn, eff: DS.diag["分层"].eff_n_mean, cap7: DS.diag["分层"].hit_cap7_mean, p10: DS.capacity.v4.m4_30_tiered.p10_1d_5pct_yi },
        { name: "M4-30 最大分散化", turn: DS.perf["最大分散化"].net_10bp.all.turn, eff: DS.diag["最大分散化"].eff_n_mean, cap7: DS.diag["最大分散化"].hit_cap7_mean, p10: null },
        { name: "M4-50 等权底座", turn: DS.base_metrics.hs.M4.mean_half_turn, eff: 50.0, cap7: 0.0, p10: DS.capacity.p10_v4.standard[0] },
      ];
      diagBody.innerHTML = diagRows
        .map((r) => `<tr><td>${r.name}</td><td>${E.fmtPct(r.turn, 2, false)}</td><td>${E.fmtNum(r.eff, 1)} 只</td><td>${E.fmtNum(r.cap7, 1)}</td><td>${r.p10 ? E.fmtNum(r.p10, 2) + " 亿" : "—"}</td></tr>`)
        .join("");
      const nw = DS.tests.find((t) => t.group === "M4-30" && t.exp === "GMVP" && t.ctrl === "IV");
      document.getElementById("lwNwSnippet").textContent =
        `全期净几何年化差（GMVP − IV）：约 +0.65 个百分点；5 阶 Newey–West 检验对象为年化净对数收益差：${E.fmtPP(nw.ann_log_diff * 100)}，95% 区间 [−2.46, +3.55] pp，p = ${E.fmtNum(nw.p_value, 3)}（区间含 0，现有证据不足以确认差异，亦不可据此断言二者等效）。`;
    } else {
      const exp = DS.ledger_experiments[state.lwPool];
      const models = Object.keys(exp);
      diagBody.innerHTML = models
        .map((m) => {
          const allM = exp[m].net_10bp.m.all;
          const annTurn = allM[6];
          return `<tr><td>${m}</td><td>${annTurn !== null && annTurn !== undefined ? E.fmtNum(annTurn, 2) + "×/年" : "—"}</td><td>50.0 只</td><td>—</td><td>${m === "M4" ? E.fmtNum(DS.capacity.p10_base[state.lwPool === "zz500" ? "zz" : "hs"]["1"], 2) + " 亿" : "—"}</td></tr>`;
        })
        .join("");
      document.getElementById("lwNwSnippet").textContent =
        "注：50 股底座全期指标按固定卖出千一归档；切换局部时段或成本时，本栏保持全期固定统计不变。";
    }
  }

  // =========================================================================
  // MODULE 2: MONTHLY CALENDAR & ARBITRARY RANGE ANALYZER
  // =========================================================================
  const RANGE_ALL_KEYS = ["iv", "gmvp", "tiered", "ew", "standard", "hs", "zz"];
  let lcGeo = null;

  function heatmapColor(val, isRel) {
    if (val === null || val === undefined) return { bg: "#EFECE3", fg: "#5C6163" };
    const cap = isRel ? 0.14 : 0.15;
    const t = Math.min(1, Math.abs(val) / cap);
    if (val >= 0) {
      // High-contrast sage tint for projection legibility
      const r = Math.round(246 + (46 - 246) * t * 0.48);
      const g = Math.round(245 + (107 - 245) * t * 0.48);
      const b = Math.round(239 + (79 - 239) * t * 0.48);
      return { bg: `rgb(${r},${g},${b})`, fg: t > 0.85 ? "#FFFFFF" : "#151717" };
    }
    // High-contrast terracotta tint
    const r = Math.round(248 + (160 - 248) * t * 0.52);
    const g = Math.round(242 + (68 - 242) * t * 0.52);
    const b = Math.round(237 + (44 - 237) * t * 0.52);
    return { bg: `rgb(${r},${g},${b})`, fg: t > 0.82 ? "#FFFFFF" : "#151717" };
  }

  function renderCalendarModule() {
    document.querySelectorAll("#lcStratPills [data-strat]").forEach((b) => b.classList.toggle("is-active", b.dataset.strat === state.lcStrat));
    document.querySelectorAll("#lcBasisPills [data-basis]").forEach((b) => b.classList.toggle("is-active", b.dataset.basis === state.lcBasis));

    const stratMeta = E.SERIES_META[state.lcStrat];
    const basisTitle = { abs: "月度绝对收益（%）", rel_hs: "相对沪深 300 价格指数累计收益差（pp）", rel_zz: "相对中证 500 价格指数累计收益差（pp）" }[state.lcBasis];
    document.getElementById("lcCalTitle").textContent = `${stratMeta.name} · ${basisTitle}`;

    const stratNav = E.getSeries(state.lcStrat, "net_10bp");
    const benchNav = state.lcBasis === "rel_hs" ? E.getSeries("hs", "net_10bp") : state.lcBasis === "rel_zz" ? E.getSeries("zz", "net_10bp") : null;
    const isRel = benchNav !== null;

    const years = ["2023", "2024", "2025", "2026"];
    const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

    const valForRange = (s, e) => {
      const d1 = s > 0 ? stratNav[s - 1] : 1.0;
      const r1 = stratNav[e] / d1 - 1;
      if (!benchNav) return r1;
      const d2 = s > 0 ? benchNav[s - 1] : 1.0;
      const r2 = benchNav[e] / d2 - 1;
      return r1 - r2;
    };

    const fmtCell = (v) => (isRel ? E.fmtPP(v * 100, 1).replace(" pp", "") : E.fmtPct(v, 1));

    // 1. Desktop Full Heatmap Matrix
    let dHtml = `<table class="heatmap-table num"><thead><tr><th style="width:74px;text-align:left">年份</th>${months.map((m) => `<th>${Number(m)}月</th>`).join("")}<th style="width:82px">年度</th></tr></thead><tbody>`;
    years.forEach((y) => {
      const yg = E.YEAR_GROUPS.get(y);
      const yVal = valForRange(yg.start, yg.end);
      dHtml += `<tr><td class="hm-year-cell">${y}${y === "2026" ? "<small>截至10-30</small>" : ""}</td>`;
      months.forEach((m) => {
        const ym = `${y}-${m}`;
        const mg = E.MONTH_GROUPS.get(ym);
        if (!mg) {
          dHtml += `<td><button type="button" class="hm-cell-btn" disabled title="${ym} 无回测样本">—</button></td>`;
        } else {
          const v = valForRange(mg.start, mg.end);
          const col = heatmapColor(v, isRel);
          const active = state.lcActiveMonth === ym ? "is-active-cell" : "";
          dHtml += `<td><button type="button" class="hm-cell-btn ${active}" data-ym="${ym}" style="background:${col.bg};color:${col.fg}" title="${ym}（${dates[mg.start]}—${dates[mg.end]}，${mg.end - mg.start + 1}日）: ${isRel ? E.fmtPP(v * 100, 2) : E.fmtPct(v, 2)}">${fmtCell(v)}</button></td>`;
        }
      });
      dHtml += `<td><button type="button" class="hm-annual-btn" data-yr="${y}" title="点击检视 ${y} 全年区间">${isRel ? E.fmtPP(yVal * 100, 1) : E.fmtPct(yVal, 1)}</button></td></tr>`;
    });
    dHtml += `</tbody></table>`;
    document.getElementById("lcHeatmapDesktop").innerHTML = dHtml;

    // 2. Mobile Single-Year Switcher + 3x4 Grid + Separate Annual Row
    if (!E.YEAR_GROUPS.has(state.lcMobYear)) state.lcMobYear = "2026";
    document.getElementById("lcMobileYearPills").innerHTML = years
      .map((y) => `<button type="button" class="seg-btn ${y === state.lcMobYear ? "is-active" : ""}" data-mob-yr="${y}">${y}</button>`)
      .join("");
    const ygMob = E.YEAR_GROUPS.get(state.lcMobYear);
    const yMobVal = valForRange(ygMob.start, ygMob.end);
    const mobCells = months
      .map((m) => {
        const ym = `${state.lcMobYear}-${m}`;
        const mg = E.MONTH_GROUPS.get(ym);
        if (!mg) {
          return `<button type="button" class="hm-mob-cell" disabled><small>${Number(m)}月</small><strong>—</strong></button>`;
        }
        const v = valForRange(mg.start, mg.end);
        const col = heatmapColor(v, isRel);
        const active = state.lcActiveMonth === ym ? "is-active-cell" : "";
        return `<button type="button" class="hm-mob-cell ${active}" data-ym="${ym}" style="background:${col.bg};color:${col.fg}"><small>${Number(m)}月</small><strong>${fmtCell(v)}</strong></button>`;
      })
      .join("");
    document.getElementById("lcHeatmapMobile").innerHTML =
      `<div class="hm-mob-grid num">${mobCells}</div>` +
      `<div class="hm-mob-annual num"><span><strong>${state.lcMobYear} 年度${state.lcMobYear === "2026" ? "（截至 10-30）" : ""}</strong></span><button type="button" class="ghost-btn is-sm" data-yr="${state.lcMobYear}">${isRel ? E.fmtPP(yMobVal * 100, 2) : E.fmtPct(yMobVal, 2)} · 看全年</button></div>`;

    renderRangeAnalyzer();
  }

  function renderRangeAnalyzer(snapNotes = []) {
    if (!state.lcRangeSeries.includes(state.lcStrat)) {
      state.lcRangeSeries.unshift(state.lcStrat);
    }

    const sDate = dates[state.lcStart];
    const eDate = dates[state.lcEnd];
    const nDays = state.lcEnd - state.lcStart + 1;
    const primaryMeta = E.SERIES_META[state.lcStrat];
    const isShort = nDays < 60;

    document.getElementById("lcStartInput").value = sDate;
    document.getElementById("lcEndInput").value = eDate;
    document.getElementById("lcDaysBadge").textContent = `${nDays} 个交易日`;

    const periodTitle = state.lcActiveMonth
      ? `${state.lcActiveMonth.slice(0, 4)} 年 ${Number(state.lcActiveMonth.slice(5, 7))} 月（${sDate} — ${eDate}）`
      : `${sDate} — ${eDate}`;
    const isBenchStrat = state.lcStrat === "hs" || state.lcStrat === "zz";
    document.getElementById("lcRangeHeading").textContent = `区间对比：${periodTitle}`;

    // Clearly separate Team Strategy (M4-30 IV) vs Currently Viewed Series (merged cleanly when both are IV!)
    const roleWrap = document.getElementById("lcRoleBadges");
    if (roleWrap) {
      if (state.lcStrat === "iv") {
        roleWrap.innerHTML = `<span class="role-pill is-team">团队方案 · 当前查看：IV</span>`;
      } else if (isBenchStrat) {
        roleWrap.innerHTML = `<span class="role-pill is-team">团队方案 · IV</span><span class="role-pill is-bench">基准 · 当前查看：${primaryMeta.short}</span>`;
      } else {
        roleWrap.innerHTML = `<span class="role-pill is-team">团队方案 · IV</span><span class="role-pill is-view">当前查看 · ${primaryMeta.short}</span>`;
      }
    }

    const basisLabel = state.lcBasis === "rel_hs" ? "沪深 300 价格指数" : state.lcBasis === "rel_zz" ? "中证 500 价格指数" : null;
    document.getElementById("lcRangeSubNote").textContent =
      `曲线按 ${state.lcStart > 0 ? dates[state.lcStart - 1] + " 收盘净值" : "2023-01-09 开盘 1.0000"} 重定基为 1.0000（计入首日收益）` +
      (basisLabel ? `；当前处于相对${basisLabel}模式，右表已附相对收益差列（pp）。` : "；拖动图表水平框选可聚焦子区间。");

    // Live Unrounded Key Takeaway Strip right above Range Chart!
    const primArr = E.getSeries(state.lcStrat, "net_10bp");
    const benchArr = state.lcBasis === "rel_zz" ? E.getSeries("zz", "net_10bp") : E.getSeries("hs", "net_10bp");
    const primSt = E.computeRangeStats(primArr, state.lcStart, state.lcEnd, benchArr, E.computeUnderwater(primArr, `${state.lcStrat}_net10`));

    // Pick best visible peer for direct unrounded spread
    const peerCandidates = ["iv", "gmvp", "tiered", "hs"].filter((k) => k !== state.lcStrat && state.lcRangeSeries.includes(k));
    const peerKey = peerCandidates[0] || (state.lcStrat === "iv" ? "gmvp" : "iv");
    const peerArr = E.getSeries(peerKey, "net_10bp");
    const peerSt = E.computeRangeStats(peerArr, state.lcStart, state.lcEnd);
    const peerMeta = E.SERIES_META[peerKey];
    const diffPP = (primSt.cum - peerSt.cum) * 100;
    const diffWord = Math.abs(diffPP) < 0.005 ? "持平" : diffPP > 0 ? `高 ${Math.abs(diffPP).toFixed(2)} 个百分点` : `低 ${Math.abs(diffPP).toFixed(2)} 个百分点`;

    const hwPart = primSt.histDDAtEnd >= -1e-6
      ? ` · 末日创前高/持平（0.00%）`
      : ` · 末日距历史前高 ${E.fmtPct(primSt.histDDAtEnd)}`;
    const relPart = basisLabel
      ? ` <span class="tk-sep">｜</span> 相对${basisLabel} <strong>${E.fmtPP(primSt.rel.excess * 100)}</strong>`
      : "";

    document.getElementById("lcKeyTakeaway").innerHTML =
      `<span class="tk-period">${state.lcActiveMonth ? state.lcActiveMonth.slice(0, 4) + " 年 " + Number(state.lcActiveMonth.slice(5, 7)) + " 月" : sDate.slice(2) + " 至 " + eDate.slice(2)}（${nDays} 日）</span>` +
      `<span class="tk-main" style="color:${primaryMeta.color}"><strong>${primaryMeta.short} ${E.fmtPct(primSt.cum)}</strong>（末值 ${E.fmtNav(primSt.rebasedEnd, 4)}）</span>` +
      `<span class="tk-peer">${peerMeta.short} ${E.fmtPct(peerSt.cum)} · ${primaryMeta.short}${diffWord}</span>` +
      `${relPart}<span class="tk-hw">${hwPart}</span>`;

    // Toggle annualization button ONLY for short windows (<60 days)
    const annBtn = document.getElementById("lcToggleAnnBtn");
    annBtn.hidden = !isShort;
    annBtn.setAttribute("aria-pressed", String(state.lcShowAnn));
    annBtn.textContent = state.lcShowAnn ? "收起年化折算" : "展开年化折算";

    const noticeEl = document.getElementById("lcSnapNotice");
    if (snapNotes.length) {
      noticeEl.hidden = false;
      noticeEl.textContent = snapNotes.join("；") + "。";
    } else {
      noticeEl.hidden = true;
    }

    document.getElementById("lcBackCellBtn").hidden = !state.lcOriginMonth;

    // Range Edit Drawer toggle indicator + Legend (all 7 native series including tiered!)
    const editBtn = document.getElementById("lcEditToggleBtn");
    const editDrawer = document.getElementById("lcEditDrawer");
    if (editBtn && editDrawer) {
      editDrawer.hidden = !state.lcEditOpen;
      editBtn.setAttribute("aria-expanded", String(state.lcEditOpen));
      editBtn.classList.toggle("is-active", state.lcEditOpen);
      editBtn.textContent = state.lcEditOpen
        ? "收起区间与曲线编辑 ▴"
        : `编辑区间与曲线（${state.lcRangeSeries.length} 线）▾`;
    }
    document.getElementById("lcRangeLegend").innerHTML = RANGE_ALL_KEYS.map((k) => {
      const m = E.SERIES_META[k];
      const on = state.lcRangeSeries.includes(k);
      const isPrim = k === state.lcStrat;
      return `<button type="button" class="leg-chip ${on ? "" : "is-off"}" data-rc-toggle="${k}" style="${isPrim ? "border-color:" + m.color + ";box-shadow:inset 0 0 0 1px " + m.color : ""}">
        <span class="leg-line ${m.dash ? "is-dash" : ""}" style="--c:${m.color}"></span>
        <span>${m.name}${isPrim ? " ★" : ""}</span>
      </button>`;
    }).join("");

    drawRangeChart();
    renderRangeTable(isShort);
  }

  function drawRangeChart() {
    const svg = document.getElementById("lcRangeSvg");
    if (!svg || document.getElementById("lab-calendar").hidden || document.getElementById("labStage").hidden) return;
    const rect = svg.getBoundingClientRect();
    const W = Math.max(290, Math.round(rect.width || 720));
    const H = Math.max(230, Math.round(rect.height || 360));
    const isNarrow = W < 520;

    const activeKeys = RANGE_ALL_KEYS.filter((k) => state.lcRangeSeries.includes(k));
    const seriesList = activeKeys.map((k) => {
      const full = E.getSeries(k, "net_10bp");
      const vals = E.rebaseSlice(full, state.lcStart, state.lcEnd);
      return { key: k, meta: E.SERIES_META[k], vals };
    });

    // Smart dynamic right margin: on narrow mobile use compact short name at line end (full 4-dec numbers sit in telemetry below!) so ZERO clipping occurs!
    const labelFontSize = isNarrow ? 10.5 : 11.5;
    const endLabelTexts = seriesList.map((s) => {
      const lv = s.vals[s.vals.length - 1];
      return isNarrow ? s.meta.short : `${s.meta.short} ${lv.toFixed(4)}`;
    });
    const maxLblW = Math.max(46, ...endLabelTexts.map((t) => estTextWidth(t, labelFontSize)));
    const pad = {
      top: 18,
      right: Math.ceil(Math.min(W * 0.36, maxLblW + 24)),
      bottom: 26,
      left: isNarrow ? 42 : 52,
    };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allV = seriesList.flatMap((s) => s.vals).concat([1.0]);
    let minV = Math.min(...allV);
    let maxV = Math.max(...allV);
    const span = maxV - minV || 0.04;
    minV -= span * 0.08;
    maxV += span * 0.08;

    const len = state.lcEnd - state.lcStart;
    const xOf = (relI) => pad.left + (len > 0 ? (relI / len) * plotW : plotW * 0.5);
    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    for (let t = 0; t <= 4; t++) {
      const v = minV + ((maxV - minV) * t) / 4;
      const y = yOf(v);
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: pad.left + plotW, y2: y, stroke: "rgba(25,27,27,0.09)" }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 7, y: y + 4, "text-anchor": "end", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, v.toFixed(3)));
    }
    svg.appendChild(E.svgEl("line", { x1: pad.left, y1: yOf(1), x2: pad.left + plotW, y2: yOf(1), stroke: "rgba(25,27,27,0.32)", "stroke-dasharray": "4 3" }));

    const tickN = len === 0 ? 1 : isNarrow ? 3 : Math.min(5, len + 1);
    for (let j = 0; j < tickN; j++) {
      const rel = tickN === 1 ? 0 : Math.round((j * len) / (tickN - 1));
      const x = xOf(rel);
      svg.appendChild(E.svgEl("text", { x, y: pad.top + plotH + 18, "text-anchor": j === 0 ? "start" : j === tickN - 1 ? "end" : "middle", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, dates[state.lcStart + rel].slice(len > 180 ? 0 : 2, len > 180 ? 7 : 10)));
    }

    const ordered = seriesList.map((s, idx) => ({ ...s, endTxt: endLabelTexts[idx] }))
      .sort((a, b) => (a.key === state.lcStrat ? 1 : b.key === state.lcStrat ? -1 : 0));

    const endItems = [];
    ordered.forEach((s) => {
      const isPrim = s.key === state.lcStrat;
      if (len === 0) {
        svg.appendChild(E.svgEl("circle", { cx: xOf(0), cy: yOf(s.vals[0]), r: isPrim ? 6 : 4, fill: s.meta.color }));
      } else {
        const d = s.vals.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join("");
        // Subtle warm-paper halo under primary curve keeps tight series (e.g. tiered vs IV) visually legible on real coordinates!
        if (isPrim) {
          svg.appendChild(E.svgEl("path", { d, fill: "none", stroke: "#FCFBF7", "stroke-width": 5.2, "stroke-linejoin": "round", opacity: 0.92 }));
        }
        svg.appendChild(E.svgEl("path", { d, fill: "none", stroke: s.meta.color, "stroke-width": isPrim ? 2.9 : 1.75, "stroke-dasharray": isPrim ? null : s.meta.dash || null, opacity: isPrim ? 1 : 0.76, "stroke-linejoin": "round" }));
      }
      endItems.push({ label: s.endTxt, color: s.meta.color, y: yOf(s.vals[s.vals.length - 1]), bold: isPrim });
    });

    const resolved = E.avoidOverlap(endItems, isNarrow ? 15 : 17, pad.top + 12, pad.top + plotH - 8);
    const ex = xOf(len);
    resolved.forEach((it) => {
      svg.appendChild(E.svgEl("circle", { cx: ex, cy: it.y, r: it.bold ? 3.8 : 2.6, fill: it.color }));
      // Elbow leader line anchors closely-spaced end labels unambiguously to their exact real endpoint!
      svg.appendChild(E.svgEl("path", { d: `M${(ex + 3).toFixed(1)},${it.y.toFixed(1)} L${(ex + 9).toFixed(1)},${it.labelY.toFixed(1)} L${(ex + 13).toFixed(1)},${it.labelY.toFixed(1)}`, fill: "none", stroke: it.color, "stroke-width": it.bold ? 1.25 : 0.9, opacity: it.bold ? 0.85 : 0.55 }));
      svg.appendChild(E.svgEl("text", { x: ex + 16, y: it.labelY + 4, "font-size": labelFontSize, "font-weight": it.bold ? 700 : 600, fill: it.color, "font-family": "var(--mono)" }, it.label));
    });

    const brushRect = E.svgEl("rect", { y: pad.top, height: plotH, fill: "rgba(160,68,44,0.14)", stroke: "#A0442C", "stroke-width": 1, display: "none" });
    const cursorLayer = E.svgEl("g");
    svg.appendChild(brushRect);
    svg.appendChild(cursorLayer);
    lcGeo = { W, pad, plotW, plotH, xOf, yOf, seriesList, len, brushRect, cursorLayer };
    updateRangeCursor(state.lcEnd);
  }

  function updateRangeCursor(globalIdx) {
    if (!lcGeo) return;
    const { pad, plotH, xOf, yOf, seriesList, cursorLayer } = lcGeo;
    const c = Math.max(state.lcStart, Math.min(state.lcEnd, globalIdx));
    state.lcRangeCursor = c;
    const rel = c - state.lcStart;
    const cx = xOf(rel);

    cursorLayer.innerHTML = "";
    cursorLayer.appendChild(E.svgEl("line", { x1: cx, y1: pad.top, x2: cx, y2: pad.top + plotH, stroke: "rgba(25,27,27,0.34)", "stroke-dasharray": "3 3" }));

    const chips = seriesList.map((s) => {
      const v = s.vals[rel];
      cursorLayer.appendChild(E.svgEl("circle", { cx, cy: yOf(v), r: s.key === state.lcStrat ? 4.8 : 3.5, fill: "#FCFBF7", stroke: s.meta.color, "stroke-width": 2 }));
      return `<span class="tel-item" style="color:${s.meta.color}"><strong>${s.meta.short}</strong> ${v.toFixed(4)} / ${E.fmtPct(v - 1, 2)}</span>`;
    });
    document.getElementById("lcRangeTelemetry").innerHTML =
      `<span class="tel-day-badge">截至当日累计</span><span class="tel-date">${dates[c]}</span><span class="tel-unit-hint">定基净值 / 区间累计</span>${chips.join("")}`;
  }

  function renderRangeTable(isShort) {
    const hsNav = E.getSeries("hs", "net_10bp");
    const zzNav = E.getSeries("zz", "net_10bp");
    const isRel = state.lcBasis !== "abs";
    const benchKey = state.lcBasis === "rel_zz" ? "zz" : "hs";
    const benchNav = benchKey === "zz" ? zzNav : hsNav;
    const showAnnCol = !isShort || state.lcShowAnn;

    const thead = document.querySelector("#lcRangeTable thead");
    thead.innerHTML = `<tr>
      <th>方案</th>
      <th>区间累计</th>
      ${isRel ? `<th>相对${benchKey === "zz" ? "中证500" : "沪深300"}</th>` : ""}
      <th>定基末值</th>
      ${showAnnCol ? "<th>252日年化</th>" : ""}
      <th>区间回撤</th>
      <th>距历史前高</th>
    </tr>`;

    const tbody = document.querySelector("#lcRangeTable tbody");
    const primStats = E.computeRangeStats(E.getSeries(state.lcStrat, "net_10bp"), state.lcStart, state.lcEnd, benchNav);

    tbody.innerHTML = RANGE_ALL_KEYS.map((k) => {
      const arr = E.getSeries(k, "net_10bp");
      const uw = E.computeUnderwater(arr, `${k}_net10`);
      const st = E.computeRangeStats(arr, state.lcStart, state.lcEnd, benchNav, uw);
      const m = E.SERIES_META[k];
      const isPrim = k === state.lcStrat;
      const annText = st.ann === null ? "—" : `${E.fmtPct(st.ann)}${st.isShortWindow ? "<small>短窗参考</small>" : ""}`;
      const hwCell = st.histDDAtEnd >= -1e-6
        ? `0.00%<small>创前高/持平</small>`
        : `${E.fmtPct(st.histDDAtEnd)}<small>峰 ${st.histPeakDateAtEnd.slice(2)}</small>`;
      const relCell = isRel ? `<td>${k === benchKey ? "基准" : E.fmtPP(st.rel.excess * 100)}</td>` : "";
      const isRowBench = k === "hs" || k === "zz";
      let rowBadges = "";
      if (k === "iv" && isPrim) {
        rowBadges = `<span class="badge-inline is-team">团队 · 当前查看</span>`;
      } else {
        if (k === "iv") rowBadges += `<span class="badge-inline is-team">团队方案</span>`;
        if (isRowBench && isPrim) rowBadges += `<span class="badge-inline is-view">基准 · 当前查看</span>`;
        else if (isRowBench) rowBadges += `<span class="badge-inline is-bench">基准</span>`;
        else if (isPrim) rowBadges += `<span class="badge-inline is-view">当前查看</span>`;
      }
      return `<tr class="${isPrim ? "is-selected" : ""}" data-rc-row="${k}">
        <td><span style="color:${m.color};font-weight:700">●</span> ${m.name}${rowBadges}</td>
        <td class="${st.cum >= 0 ? "is-pos" : "is-neg"}"><strong>${E.fmtPct(st.cum)}</strong></td>
        ${relCell}
        <td>${E.fmtNav(st.rebasedEnd, 4)}</td>
        ${showAnnCol ? `<td>${annText}</td>` : ""}
        <td>${E.fmtPct(st.rangeDD)}</td>
        <td>${hwCell}</td>
      </tr>`;
    }).join("");

    const bName = benchKey === "zz" ? "中证 500 价格指数" : "沪深 300 价格指数";
    const hwText = primStats.histDDAtEnd >= -1e-6
      ? `区间末已创全期新高或持平前高（0.00%）。`
      : `区间末相对全期历史前高（${primStats.histPeakDateAtEnd}）仍处 ${E.fmtPct(primStats.histDDAtEnd)}。`;
    const shortNote = primStats.n < 20
      ? " 样本不足 20 个交易日，年化收益以 — 显示。"
      : isShort
      ? " 短期窗口（<60日）默认突出累计与回撤，可按需展开年化折算。"
      : "";
    document.getElementById("lcRelSummaryNote").textContent =
      `${E.SERIES_META[state.lcStrat].name} 区间累计 ${E.fmtPct(primStats.cum)}（定基末值 ${E.fmtNav(primStats.rebasedEnd, 4)}），相对${bName}差值 ${E.fmtPP(primStats.rel.excess * 100)}；区间内回撤 ${E.fmtPct(primStats.rangeDD)}，${hwText}${shortNote}`;
  }

  // =========================================================================
  // MODULE 3: HOLDINGS X-RAY, 2D/3D FACTOR SPACE & 101-FACTOR LAB
  // =========================================================================
  const STOCKS = DS.holdings.stocks_50;
  const F_NAMES = ["BP (账面市值比)", "EP (盈利收益率)", "LowVol60 (低波)", "LowTurn20 (低换手)"];
  let cam3d = { yaw: 0.45, tilt: 0.42, projected: [] };

  function initHoldingsFilters() {
    const inds = Array.from(new Set(STOCKS.map((s) => s.industry))).sort((a, b) => a.localeCompare(b, "zh-CN"));
    const sel = document.getElementById("lhIndFilter");
    sel.innerHTML = '<option value="all">全部申万一级行业</option>' + inds.map((ind) => `<option value="${E.esc(ind)}">${E.esc(ind)}</option>`).join("");

    const alphaSel = document.getElementById("lfAlphaSelect");
    alphaSel.innerHTML = Array.from({ length: 101 }, (_, i) => `<option value="${i + 1}">Alpha${String(i + 1).padStart(3, "0")}</option>`).join("");
    alphaSel.value = String(state.lfAlpha);
  }

  function getFilteredStocks() {
    const q = state.lhSearch.trim().toLowerCase();
    const list = STOCKS.filter((s) => {
      if (state.lhInd !== "all" && s.industry !== state.lhInd) return false;
      if (state.lhMember === "iv30" && !s.in_iv30) return false;
      if (state.lhMember === "buffer" && s.buf45_role !== "buffer_retained") return false;
      if (state.lhMember === "base_only" && s.in_iv30) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.code.toLowerCase().includes(q) && !s.industry.toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => {
      if (state.lhSort === "full_asc") return (a.full_universe_rank ?? 9999) - (b.full_universe_rank ?? 9999);
      if (state.lhSort === "r50_asc") return a.rank_within_50 - b.rank_within_50;
      if (state.lhSort === "ivw_desc") return (b.iv_target_weight ?? -1) - (a.iv_target_weight ?? -1);
      return b.score - a.score;
    });
    return list;
  }

  function stockColor(s) {
    if (s.buf45_role === "buffer_retained") return "#D98A2B";
    if (s.buf45_role === "newly_added") return "#2E6B4F";
    if (s.in_iv30) return "#A0442C";
    return "#8E9599";
  }

  function renderHoldingsModule() {
    document.querySelectorAll("#lhSubTabPills [data-htab]").forEach((b) => b.classList.toggle("is-active", b.dataset.htab === state.lhSubTab));
    document.getElementById("lhViewSpace").hidden = state.lhSubTab !== "space";
    document.getElementById("lhViewXueqiu").hidden = state.lhSubTab !== "xueqiu";
    document.getElementById("lhViewFactorLab").hidden = state.lhSubTab !== "factorlab";

    if (state.lhSubTab === "space") {
      document.querySelectorAll("#lhDimPills [data-dim]").forEach((b) => b.classList.toggle("is-active", b.dataset.dim === state.lhDim));
      document.getElementById("lh2dWrap").hidden = state.lhDim !== "2d";
      document.getElementById("lh3dWrap").hidden = state.lhDim !== "3d";
      document.getElementById("lhSearchInput").value = state.lhSearch;
      document.getElementById("lhIndFilter").value = state.lhInd;
      document.getElementById("lhMemberFilter").value = state.lhMember;
      document.getElementById("lhSortSelect").value = state.lhSort;

      const filtered = getFilteredStocks();
      renderHoldingsTable(filtered);
      if (state.lhDim === "2d") drawFactor2D(filtered);
      else drawFactor3D();
      renderStockInspector();
    } else if (state.lhSubTab === "xueqiu") {
      document.getElementById("lhOrderFilter").value = state.lhOrderFilter;
      renderXueqiuSubView();
    } else {
      document.getElementById("lfAlphaSelect").value = String(state.lfAlpha);
      renderFactorLabSubView();
    }
  }

  function renderHoldingsTable(filtered) {
    document.getElementById("lhCountText").textContent = `显示 ${filtered.length} / ${STOCKS.length} 只持仓（2026-10-30 截面）`;
    const tbody = document.querySelector("#lhHoldTable tbody");
    tbody.innerHTML = filtered
      .map((s) => {
        const sel = s.code === state.lhSelectedCode ? "is-selected" : "";
        const badge = s.buf45_role === "buffer_retained"
          ? '<span class="badge-inline is-buf">缓冲保留</span>'
          : s.buf45_role === "newly_added"
          ? '<span class="badge-inline is-add">新补入</span>'
          : "";
        return `<tr class="${sel}" data-stock-code="${s.code}">
          <td><strong>${E.esc(s.name)}</strong>${badge}<small>${s.code}</small></td>
          <td>${E.esc(s.industry)}</td>
          <td>${s.full_universe_rank !== null ? `第 ${s.full_universe_rank}` : "—"}</td>
          <td>第 ${s.rank_within_50}</td>
          <td>${s.iv_target_weight !== null ? E.fmtPct(s.iv_target_weight, 2, false) : "—"}</td>
          <td>${s.score.toFixed(3)}</td>
        </tr>`;
      })
      .join("");
  }

  function drawFactor2D(filtered) {
    const svg = document.getElementById("lh2dSvg");
    if (!svg || document.getElementById("lab-holdings").hidden || state.lhDim !== "2d") return;
    const rect = svg.getBoundingClientRect();
    const W = Math.max(290, Math.round(rect.width || 560));
    const H = Math.max(270, Math.round(rect.height || 390));
    const pad = { top: 24, right: 24, bottom: 38, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const pts = STOCKS.map((s) => ({ s, x: s.f[0] + s.f[1], y: s.f[2] + s.f[3] }));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.floor(Math.min(...xs) - 0.5), maxX = Math.ceil(Math.max(...xs) + 0.5);
    const minY = Math.floor(Math.min(...ys) - 0.5), maxY = Math.ceil(Math.max(...ys) + 0.5);
    const xOf = (v) => pad.left + ((v - minX) / (maxX - minX)) * plotW;
    const yOf = (v) => pad.top + ((maxY - v) / (maxY - minY)) * plotH;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    [0.6, 0.9, 1.2, 1.5, 1.8].forEach((z) => {
      const x1 = minX, y1 = 4 * z - x1;
      const x2 = maxX, y2 = 4 * z - x2;
      svg.appendChild(E.svgEl("line", { x1: xOf(x1), y1: yOf(y1), x2: xOf(x2), y2: yOf(y2), stroke: "rgba(160,68,44,0.16)", "stroke-dasharray": "4 4" }));
      const lx = Math.max(minX + 0.2, Math.min(maxX - 0.8, 4 * z - maxY + 0.4));
      const ly = 4 * z - lx;
      if (ly >= minY + 0.2 && ly <= maxY - 0.2) {
        svg.appendChild(E.svgEl("text", { x: xOf(lx), y: yOf(ly) - 3, "font-size": 10, fill: "rgba(160,68,44,0.68)", "font-family": "var(--mono)" }, `Z=${z.toFixed(1)}`));
      }
    });

    if (minX <= 0 && maxX >= 0) svg.appendChild(E.svgEl("line", { x1: xOf(0), y1: pad.top, x2: xOf(0), y2: pad.top + plotH, stroke: "rgba(25,27,27,0.18)" }));
    if (minY <= 0 && maxY >= 0) svg.appendChild(E.svgEl("line", { x1: pad.left, y1: yOf(0), x2: pad.left + plotW, y2: yOf(0), stroke: "rgba(25,27,27,0.18)" }));

    svg.appendChild(E.svgEl("rect", { x: pad.left, y: pad.top, width: plotW, height: plotH, fill: "none", stroke: "rgba(25,27,27,0.22)" }));
    for (let x = Math.ceil(minX); x <= Math.floor(maxX); x += 2) {
      svg.appendChild(E.svgEl("text", { x: xOf(x), y: pad.top + plotH + 16, "text-anchor": "middle", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, String(x)));
    }
    for (let y = Math.ceil(minY); y <= Math.floor(maxY); y += 1) {
      if ((y - Math.ceil(minY)) % 2 === 0 || maxY - minY <= 5) {
        svg.appendChild(E.svgEl("text", { x: pad.left - 7, y: yOf(y) + 4, "text-anchor": "end", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, String(y)));
      }
    }
    svg.appendChild(E.svgEl("text", { x: pad.left + plotW, y: H - 6, "text-anchor": "end", "font-size": 11, fill: "#4B5052" }, "价值合成 X = BP + EP →"));
    svg.appendChild(E.svgEl("text", { x: pad.left, y: 14, "font-size": 11, fill: "#4B5052" }, "↑ 低波低换手 Y = LowVol60 + LowTurn20"));

    const visibleSet = new Set(filtered.map((s) => s.code));
    pts.forEach(({ s, x, y }) => {
      const cx = xOf(x), cy = yOf(y);
      const isSel = s.code === state.lhSelectedCode;
      const isVis = visibleSet.has(s.code);
      const isBuf = s.buf45_role === "buffer_retained";
      const r = isSel ? 8 : isBuf ? 6.2 : s.in_iv30 ? 5.2 : 4.2;
      if (isSel) {
        svg.appendChild(E.svgEl("circle", { cx, cy, r: 13, fill: "rgba(160,68,44,0.18)", stroke: "#A0442C", "stroke-width": 1.4 }));
      }
      const c = E.svgEl("circle", {
        cx, cy, r,
        fill: stockColor(s),
        stroke: isSel || isBuf ? "#191B1B" : "#FCFBF7",
        "stroke-width": isSel ? 2.2 : isBuf ? 1.6 : 1,
        opacity: isVis ? 1 : 0.2,
        "data-pt-code": s.code,
        style: "cursor:pointer",
      });
      c.appendChild(E.svgEl("title", {}, `${s.name} (${s.code}) | 全池第 ${s.full_universe_rank ?? "—"} / 50表第 ${s.rank_within_50} | 分 ${s.score.toFixed(3)}`));
      svg.appendChild(c);

      if (isSel || isBuf || s.buf45_role === "newly_added") {
        const flip = cx > W - 110;
        svg.appendChild(E.svgEl("text", {
          x: flip ? cx - 10 : cx + 10,
          y: cy + 4,
          "text-anchor": flip ? "end" : "start",
          "font-size": isSel ? 12 : 11,
          "font-weight": 700,
          fill: isSel ? "#A0442C" : "#191B1B",
        }, `${s.name}${s.full_universe_rank ? " #" + s.full_universe_rank : ""}`));
      }
    });
  }

  function drawFactor3D() {
    const canvas = document.getElementById("lh3dCanvas");
    if (!canvas || document.getElementById("lh3dWrap").hidden) return;
    const w = canvas.clientWidth || 540;
    const h = canvas.clientHeight || 360;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cloud = STOCKS.map((s) => [s.f[0] + s.f[1], s.f[2] + s.f[3], s.score]);
    const bounds = [0, 1, 2].map((j) => {
      const v = cloud.map((p) => p[j]);
      const unit = j === 2 ? 0.5 : 2;
      return [Math.floor(Math.min(...v) / unit) * unit, Math.ceil(Math.max(...v) / unit) * unit];
    });
    const norm = (v, j) => (2 * (v - bounds[j][0])) / (bounds[j][1] - bounds[j][0]) - 1;

    const c = Math.cos(cam3d.yaw), sn = Math.sin(cam3d.yaw), ct = Math.cos(cam3d.tilt), st = Math.sin(cam3d.tilt);
    const scale = Math.min(w * 0.26, h * 0.31);
    const proj = (x, y, z) => {
      const u = x * c - y * sn;
      const v = x * sn + y * c;
      const depth = v * ct + z * st;
      const k = (scale * 6.2) / (6.2 - depth * 0.72);
      return { x: w * 0.5 + u * k, y: h * 0.5 + (v * st - z * ct) * k, depth };
    };
    const seg = (a, b, color, lw = 1) => {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke();
    };

    for (let i = 0; i <= 8; i++) {
      const v = i / 4 - 1;
      seg(proj(v, -1, -1), proj(v, 1, -1), "#DCD8CB", 0.7);
      seg(proj(-1, v, -1), proj(1, v, -1), "#DCD8CB", 0.7);
    }
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        seg(proj(a, b, -1), proj(a, b, 1), "#ABA494", 0.8);
        seg(proj(a, -1, b), proj(a, 1, b), "#ABA494", 0.8);
        seg(proj(-1, a, b), proj(1, a, b), "#ABA494", 0.8);
      }
    }

    ctx.font = "11px ui-monospace, PingFang SC, monospace";
    ctx.fillStyle = "#5B5850";
    const axX = proj(1.15, -1, -1), axY = proj(-1, 1.15, -1), axZ = proj(-1, -1, 1.15);
    ctx.fillText("X=BP+EP", axX.x - 18, axX.y + 12);
    ctx.fillText("Y=LV60+LT20", axY.x - 24, axY.y + 12);
    ctx.fillText("Z=Score", axZ.x - 20, axZ.y - 4);

    cam3d.projected = STOCKS.map((s, idx) => {
      const p = proj(norm(cloud[idx][0], 0), norm(cloud[idx][1], 1), norm(cloud[idx][2], 2));
      const floor = proj(norm(cloud[idx][0], 0), norm(cloud[idx][1], 1), -1);
      return { s, p, floor };
    }).sort((a, b) => a.p.depth - b.p.depth);

    const labelsToDraw = [];
    cam3d.projected.forEach(({ s, p, floor }) => {
      const isSel = s.code === state.lhSelectedCode;
      seg(floor, p, isSel ? "rgba(160,68,44,0.6)" : "rgba(25,27,27,0.10)", isSel ? 1.5 : 0.7);
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSel ? 7.5 : s.buf45_role === "buffer_retained" ? 5.5 : s.in_iv30 ? 4.8 : 3.8, 0, Math.PI * 2);
      ctx.fillStyle = stockColor(s);
      ctx.fill();
      if (isSel || s.buf45_role === "buffer_retained") {
        ctx.strokeStyle = "#191B1B";
        ctx.lineWidth = isSel ? 2 : 1.3;
        ctx.stroke();
        labelsToDraw.push({
          text: `${s.name} #${s.full_universe_rank ?? "—"}`,
          x: p.x,
          y: p.y,
          color: isSel ? "#A0442C" : "#191B1B",
        });
      }
    });

    if (labelsToDraw.length) {
      const resolved = E.avoidOverlap(labelsToDraw, 20, 18, h - 14);
      ctx.font = "bold 11px PingFang SC, sans-serif";
      resolved.forEach((it) => {
        const tw = ctx.measureText(it.text).width;
        const flip = it.x > w * 0.62;
        const lx = Math.max(6, Math.min(w - tw - 6, flip ? it.x - 12 - tw : it.x + 12));
        const ly = it.labelY;
        seg({ x: it.x, y: it.y }, { x: flip ? lx + tw + 3 : lx - 3, y: ly }, "rgba(25,27,27,0.35)", 0.9);
        ctx.fillStyle = "rgba(248, 246, 240, 0.92)";
        ctx.fillRect(lx - 3, ly - 10, tw + 6, 15);
        ctx.fillStyle = it.color;
        ctx.fillText(it.text, lx, ly + 2);
      });
    }
  }

  function renderStockInspector() {
    const box = document.getElementById("lhInspector");
    const s = STOCKS.find((x) => x.code === state.lhSelectedCode);
    if (!s) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const roleMap = {
      core_kept: "M4-30 IV 核心保留（上期持仓且全池前 30）",
      buffer_retained: "M4-30 IV 前 45 名缓冲保留（上期持仓且全池 31–45）",
      newly_added: "M4-30 IV 当期新补入（填补移出空位）",
      base_only_31_50: "仅 M4-50 研究底座持仓（未入 30 股专户）",
    };
    document.getElementById("lhInspName").textContent = `${s.name}（${s.code}）`;
    document.getElementById("lhInspMeta").textContent = `${s.industry} · ${roleMap[s.buf45_role]}`;

    document.getElementById("lhInspMetrics").innerHTML = `
      <div class="insp-m-box"><span>全池名次（284只）</span><strong>${s.full_universe_rank !== null ? "第 " + s.full_universe_rank + " 名" : "—"}</strong></div>
      <div class="insp-m-box"><span>50 股表内序号</span><strong>第 ${s.rank_within_50}</strong></div>
      <div class="insp-m-box"><span>IV 目标权重 (10-30)</span><strong class="${s.in_iv30 ? "is-iv" : ""}">${s.iv_target_weight !== null ? E.fmtPct(s.iv_target_weight, 2, false) : "—（未入选）"}</strong></div>
      <div class="insp-m-box"><span>M4 综合得分</span><strong>${s.score.toFixed(4)}</strong></div>
    `;

    const maxAbs = Math.max(2.5, ...s.f.map(Math.abs));
    document.getElementById("lhInspFactors").innerHTML = s.f
      .map((val, i) => {
        const w = (Math.abs(val) / maxAbs) * 48;
        const left = val >= 0 ? 50 : 50 - w;
        const bg = val >= 0 ? "#A0442C" : "#22577B";
        return `<div class="fbar-row">
          <span>${F_NAMES[i].split(" ")[0]}</span>
          <div class="fbar-track"><div class="fbar-mid"></div><div class="fbar-fill" style="left:${left.toFixed(1)}%;width:${w.toFixed(1)}%;background:${bg}"></div></div>
          <span style="text-align:right">${val >= 0 ? "+" : "−"}${Math.abs(val).toFixed(2)}</span>
        </div>`;
      })
      .join("");
  }

  function renderXueqiuSubView() {
    const orders = DS.holdings.xueqiu_orders.filter((r) => {
      if (state.lhOrderFilter === "all") return true;
      if (state.lhOrderFilter === "buy") return r.old === 0;
      if (state.lhOrderFilter === "sell") return r.new === 0;
      return r.old > 0 && r.new > 0;
    });
    document.querySelector("#lhOrdersTable tbody").innerHTML = orders
      .map(
        (r) => `<tr>
          <td><strong>${E.esc(r.name)}</strong><small>${r.code}</small></td>
          <td>${E.esc(r.kind)}</td>
          <td>${r.old}% → ${r.new}%</td>
          <td class="${r.change > 0 ? "is-pos" : r.change < 0 ? "is-neg" : ""}">${r.change > 0 ? "+" + r.change : r.change < 0 ? "−" + Math.abs(r.change) : "0"} pp</td>
          <td>第 ${r.rank}</td>
          <td style="text-align:left;white-space:normal">${E.esc(r.reason)}</td>
        </tr>`
      )
      .join("");

    const tr = DS.holdings.tracking;
    document.querySelector("#lhTrackingTable tbody").innerHTML = [
      { name: "M4-50 标准底座", desc: "50 股等权 · 50/75 缓冲", turn: tr[0].turn, te: tr[0].te },
      { name: "M4-30 分层（有缓冲）", desc: "前10×4% + 后20×3% · 30/45 缓冲", turn: tr[1].turn, te: tr[1].te },
      { name: "M4-30 分层（硬截断无缓冲）", desc: "无缓冲，每期按前 30 硬切", turn: tr[2].turn, te: tr[2].te },
    ]
      .map((r) => `<tr><td><strong>${r.name}</strong></td><td style="text-align:left">${r.desc}</td><td>${E.fmtPct(r.turn, 2, false)}</td><td>${E.fmtPct(r.te, 2, false)}</td></tr>`)
      .join("");
  }

  function renderFactorLabSubView() {
    document.querySelectorAll("#lfPoolPills [data-fpool]").forEach((b) => b.classList.toggle("is-active", b.dataset.fpool === state.lfPool));
    document.querySelectorAll("#lfStagePills [data-fstage]").forEach((b) => b.classList.toggle("is-active", b.dataset.fstage === state.lfStage));
    const alphaSel = document.getElementById("lfAlphaSelect");
    if (alphaSel) alphaSel.value = String(state.lfAlpha);

    const poolLbl = state.lfPool === "zz500" ? "中证 500" : "沪深 300";
    const stgLbl = { train: "训练期 19–22", validation: "验证期 23–24", seen: "留后 25–26.10" }[state.lfStage];
    const scopeEl = document.getElementById("lfIcScopeNote");
    if (scopeEl) scopeEl.textContent = `当前显示：${poolLbl} · ${stgLbl}`;

    const fData = DS.factor_lab[state.lfPool];
    const statusMap = {
      selected: ["入选短名单", "#A0442C"],
      holm: ["Holm 淘汰", "#918E85"],
      coverage: ["覆盖不足", "#C28B34"],
      proxy: ["代理因子剔除", "#8B7455"],
      quota: ["通过但名额满", "#3A6B52"],
      correlated: ["高相关剔除", "#7B5B4A"],
    };

    const svg = document.getElementById("lfScatterSvg");
    const W = 540, H = 250, pad = { top: 18, right: 20, bottom: 32, left: 46 };
    const xOf = (v) => pad.left + ((v + 0.022) / 0.058) * (W - pad.left - pad.right);
    const yOf = (v) => pad.top + (1 - v) * (H - pad.top - pad.bottom);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    [0, 0.25, 0.5, 0.6, 0.75, 1.0].forEach((v) => {
      const y = yOf(v);
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: v === 0.6 ? "rgba(160,68,44,0.4)" : "rgba(25,27,27,0.08)", "stroke-dasharray": v === 0.6 ? "4 3" : null }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 6, y: y + 3, "text-anchor": "end", "font-size": 10, fill: "#6C7173", "font-family": "var(--mono)" }, `${Math.round(v * 100)}%`));
    });
    [-0.02, -0.01, 0, 0.01, 0.02, 0.03].forEach((v) => {
      const x = xOf(v);
      svg.appendChild(E.svgEl("line", { x1: x, y1: pad.top, x2: x, y2: H - pad.bottom, stroke: v === 0 ? "rgba(25,27,27,0.28)" : "rgba(25,27,27,0.07)" }));
      svg.appendChild(E.svgEl("text", { x, y: H - 14, "text-anchor": "middle", "font-size": 10, fill: "#6C7173", "font-family": "var(--mono)" }, v.toFixed(2)));
    });
    svg.appendChild(E.svgEl("text", { x: W - pad.right, y: H - 2, "text-anchor": "end", "font-size": 10, fill: "#5B5850" }, `${poolLbl} 训练期 5 日平均 Rank IC`));

    fData.screen.forEach(([mean, ir, t, p, cov, dec], idx) => {
      if (mean === null) return;
      const aId = idx + 1;
      const isPick = aId === state.lfAlpha;
      const col = (statusMap[dec] && statusMap[dec][1]) || "#888";
      if (isPick) svg.appendChild(E.svgEl("circle", { cx: xOf(mean), cy: yOf(cov), r: 9, fill: "none", stroke: "#191B1B", "stroke-width": 1.8 }));
      const c = E.svgEl("circle", { cx: xOf(mean), cy: yOf(cov), r: dec === "selected" || isPick ? 5 : 3.6, fill: col, "data-alpha-idx": aId, style: "cursor:pointer" });
      c.appendChild(E.svgEl("title", {}, `Alpha${String(aId).padStart(3, "0")} · ${(statusMap[dec] || [dec])[0]}`));
      svg.appendChild(c);
    });

    const [mean, ir, t, p, cov, dec, validN] = fData.screen[state.lfAlpha - 1];
    document.getElementById("lfDetailStrip").innerHTML =
      `<strong>${poolLbl} · Alpha${String(state.lfAlpha).padStart(3, "0")}</strong> · ${(statusMap[dec] || [dec])[0]}（训练期 19–22）｜ ` +
      `mean_IC ${mean === null ? "缺失" : mean.toFixed(5)} · ICIR ${ir === null ? "缺失" : ir.toFixed(3)} · HAC_t ${t === null ? "缺失" : t.toFixed(2)} · Holm_p ${p === null ? "缺失" : p < 0.0001 ? p.toExponential(2) : p.toFixed(4)} · 覆盖率 ${(cov * 100).toFixed(1)}%（${validN}日）`;

    // Independent fixed M1 Alpha015 diagnostic (HS300 full period)
    const ex = DS.experiment_m1;
    const sw = document.getElementById("lfM1Switch");
    sw.setAttribute("aria-pressed", String(state.lfM1Clean));
    document.getElementById("lfM1Label").textContent = state.lfM1Clean
      ? "已解除 Alpha015 缺值约束（沪深 300 干净池）"
      : "原共同池（沪深 300 强制要求 Alpha015 非空）";
    document.getElementById("lfM1Grid").innerHTML = `
      <div class="m1-box"><span class="m1-box-k">M1 平均单边换手（沪深 300 全期）</span><span class="m1-box-before">原约束 ${E.fmtPct(ex.turn[0], 2, false)}</span><span class="m1-box-now">${E.fmtPct(state.lfM1Clean ? ex.turn[1] : ex.turn[0], 2, false)}</span></div>
      <div class="m1-box"><span class="m1-box-k">有效股票池中位数（沪深 300 全期）</span><span class="m1-box-before">原约束 ${ex.stocks[0]} 股</span><span class="m1-box-now">${state.lfM1Clean ? ex.stocks[1] : ex.stocks[0]} 股</span></div>
    `;

    const fNames = ["BP", "EP", "LowVol60", "LowTurn20", "Small", "E/B代理", "改造012", "Alpha040"];
    const fShort = ["BP", "EP", "LV60", "LT20", "Small", "E/B", "012", "A040"];
    const icVals = fData.ic[state.lfStage];
    const icMax = Math.max(0.08, ...icVals.map(Math.abs));
    document.getElementById("lfIcBars").innerHTML = icVals
      .map((v, i) => {
        const w = (Math.abs(v) / icMax) * 48;
        const left = v >= 0 ? 50 : 50 - w;
        return `<div class="fbar-row"><span>${fNames[i]}</span><div class="fbar-track"><div class="fbar-mid"></div><div class="fbar-fill" style="left:${left.toFixed(1)}%;width:${w.toFixed(1)}%;background:${v >= 0 ? "#A0442C" : "#22577B"}"></div></div><span style="text-align:right">${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(4)}</span></div>`;
      })
      .join("");

    const mat = fData.corr[state.lfStage];
    let cHtml = `<span></span>` + fShort.map((s) => `<span class="corr-head">${s}</span>`).join("");
    for (let i = 0; i < 8; i++) {
      cHtml += `<span class="corr-head" style="text-align:left">${fShort[i]}</span>`;
      for (let j = 0; j < 8; j++) {
        const a = Math.min(i, j), b = Math.max(i, j);
        const idx = a * 8 - (a * (a - 1)) / 2 + (b - a);
        const val = mat[idx];
        const inten = Math.abs(val);
        const base = val >= 0 ? [160, 68, 44] : [34, 87, 123];
        const bg = `rgb(${base.map((c, k) => Math.round(244 + (c - 244) * inten * 0.78)).join(",")})`;
        const fg = inten > 0.65 ? "#FCFBF7" : "#191B1B";
        cHtml += `<button type="button" class="corr-cell" data-corr-info="${poolLbl} ${stgLbl} · ${fNames[i]} × ${fNames[j]} · mean_rank_corr = ${val.toFixed(3)}" style="background:${bg};color:${fg}">${val.toFixed(2).replace(/^(-?)0\./, "$1.")}</button>`;
      }
    }
    document.getElementById("lfCorrGrid").innerHTML = cHtml;
  }

  // =========================================================================
  // MODULE 4: EXECUTION CAPACITY (With Window Highlight), IMPACT & FEES
  // =========================================================================
  function renderExecutionModule() {
    document.querySelectorAll("#leCapPills [data-ecap]").forEach((b) => b.classList.toggle("is-active", b.dataset.ecap === state.leCap));
    document.querySelectorAll("#leImpactVerPills [data-iver]").forEach((b) => b.classList.toggle("is-active", b.dataset.iver === state.leImpactVer));
    document.querySelectorAll("#leImpactYPills [data-iy]").forEach((b) => b.classList.toggle("is-active", b.dataset.iy === state.leImpactY));
    document.querySelectorAll("#leFeeUnivPills [data-funiv]").forEach((b) => b.classList.toggle("is-active", b.dataset.funiv === state.leFeeUniv));

    const cap = state.leCap;
    const is15 = cap === "15";
    document.getElementById("le15Notice").hidden = !is15;
    const winNames = ["单日调仓", "三日拆单", "五日清仓"];
    document.getElementById("leStressTitle").textContent = `${cap} 亿元 · 三方案 5% 参与率历史超限对照（当前聚焦：${winNames[state.leWin]}）`;

    const st = DS.capacity.stress;
    const windows = [
      { idx: 0, title: "单日调仓（常规窗口）", denom: "分母：184 期" },
      { idx: 1, title: "三日拆单（常规窗口）", denom: "分母：184 期" },
      { idx: 2, title: "五日清仓（独立清仓情景）", denom: "分母：185 期（含建仓）" },
    ];
    const strats = [
      { key: "standard", name: "M4-50 标准底座", cls: "is-base" },
      { key: "iv", name: "M4-30 IV（主推）", cls: "is-iv" },
      { key: "gmvp", name: "M4-30 GMVP", cls: "is-gmvp" },
    ];

    document.getElementById("leStressGrid").innerHTML = windows
      .map((w) => {
        const isFocusWin = w.idx === state.leWin;
        const inner = strats
          .map((s) => {
            const rec = st[s.key] && st[s.key][cap];
            if (!rec) {
              return `<div class="le-strat-row"><div class="le-strat-top"><span>${s.name}</span><span class="le-na">无 15 亿归档记录</span></div><div class="le-bar-bg"></div></div>`;
            }
            const [hit, den] = rec[w.idx];
            const pct = (hit / den) * 100;
            return `<div class="le-strat-row">
              <div class="le-strat-top"><span><strong>${s.name}</strong></span><span><strong>${hit} / ${den}</strong> (${pct.toFixed(1)}%)</span></div>
              <div class="le-bar-bg"><div class="le-bar-fill ${s.cls}" style="width:${pct.toFixed(4)}%"></div></div>
            </div>`;
          })
          .join("");
        return `<div class="le-win-box num ${isFocusWin ? "is-win-highlight" : ""}" data-le-win="${w.idx}" role="button" tabindex="0" aria-pressed="${isFocusWin}">
          <div class="le-win-head"><strong>${w.title}${isFocusWin ? '<span class="badge-inline is-buf">当前窗口</span>' : ""}</strong><span>${w.denom}</span></div>
          ${inner}
        </div>`;
      })
      .join("");

    const p10 = DS.capacity.p10_v4;
    document.getElementById("leP10Bar").innerHTML =
      `<span><strong>5% ADV20 P10 历史容量对照（非承诺）：</strong></span>` +
      `<span>M4-50 底座：单日 ${p10.standard[0].toFixed(2)} 亿 / 三日 ${p10.standard[1].toFixed(2)} 亿 / 五日清仓 ${p10.standard[2].toFixed(2)} 亿</span>` +
      `<span class="is-iv">M4-30 IV：单日 ${p10.iv[0].toFixed(2)} 亿 / 三日 ${p10.iv[1].toFixed(2)} 亿 / 五日清仓 ${p10.iv[2].toFixed(2)} 亿</span>` +
      `<span class="is-gmvp">M4-30 GMVP：单日 ${p10.gmvp[0].toFixed(2)} 亿 / 三日 ${p10.gmvp[1].toFixed(2)} 亿 / 五日清仓 ${p10.gmvp[2].toFixed(2)} 亿</span>`;

    drawImpactChart();
    renderFeeSection();
  }

  function drawImpactChart() {
    const svg = document.getElementById("leImpactSvg");
    if (!svg || document.getElementById("lab-execution").hidden || document.getElementById("labStage").hidden) return;
    const isV4 = state.leImpactVer === "v4";
    const grid = (isV4 ? DS.capacity.impact_v4 : DS.capacity.impact_legacy)[state.leImpactY];
    const xs = grid.x;
    const lines = grid.lines;
    const meta = isV4
      ? [{ name: "M4-30 IV", color: "#A0442C", dash: "" }, { name: "M4-30 GMVP", color: "#22577B", dash: "7 4" }]
      : [{ name: "沪深300 M4-50", color: "#A0442C", dash: "" }, { name: "中证500 M4-50", color: "#3A6B52", dash: "5 3" }, { name: "沪深300 M0b", color: "#6A6F72", dash: "2 3" }];

    const W = 540, H = 250, pad = { top: 20, right: 108, bottom: 32, left: 48 };
    const minX = xs[0], maxX = xs[xs.length - 1];
    const xOf = (aum) => pad.left + (Math.log(aum / minX) / Math.log(maxX / minX)) * (W - pad.left - pad.right);
    const allY = lines.flatMap((ln) => ln.map((pt) => pt[0]));
    const minY = Math.min(0, ...allY) - 0.01;
    const maxY = Math.max(...allY) + 0.015;
    const yOf = (v) => pad.top + ((maxY - v) / (maxY - minY)) * (H - pad.top - pad.bottom);

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";

    for (let t = 0; t <= 4; t++) {
      const v = minY + ((maxY - minY) * t) / 4;
      const y = yOf(v);
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: "rgba(25,27,27,0.09)" }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 6, y: y + 4, "text-anchor": "end", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, `${(v * 100).toFixed(0)}%`));
    }
    const ticks = isV4 ? [0.1, 0.5, 1, 3, 10, 50, 100] : [0.5, 1, 3, 10, 50, 300];
    ticks.forEach((v) => {
      if (v < minX || v > maxX) return;
      const x = xOf(v);
      svg.appendChild(E.svgEl("line", { x1: x, y1: pad.top, x2: x, y2: H - pad.bottom, stroke: "rgba(25,27,27,0.06)" }));
      svg.appendChild(E.svgEl("text", { x, y: H - 12, "text-anchor": "middle", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, `${v}亿`));
    });

    const p10Val = isV4 ? DS.capacity.p10_v4.iv[2] : DS.capacity.p10_base.hs["5"];
    const px = xOf(p10Val);
    svg.appendChild(E.svgEl("line", { x1: px, y1: pad.top, x2: px, y2: H - pad.bottom, stroke: "#9C6B21", "stroke-dasharray": "4 3" }));
    svg.appendChild(E.svgEl("text", { x: px + 4, y: pad.top + 12, "font-size": 10, fill: "#825E1E", "font-family": "var(--mono)" }, `5日P10 ${p10Val.toFixed(2)}亿`));

    const endItems = [];
    lines.forEach((ln, idx) => {
      const m = meta[idx];
      const d = ln.map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(xs[i]).toFixed(1)},${yOf(pt[0]).toFixed(1)}`).join("");
      svg.appendChild(E.svgEl("path", { d, fill: "none", stroke: m.color, "stroke-width": 2.2, "stroke-dasharray": m.dash || null }));
      const lv = ln[ln.length - 1][0];
      endItems.push({ label: `${m.name} ${(lv * 100).toFixed(1)}%`, color: m.color, y: yOf(lv) });
    });
    const res = E.avoidOverlap(endItems, 18, pad.top + 12, H - pad.bottom - 8);
    res.forEach((it) => {
      svg.appendChild(E.svgEl("text", { x: W - pad.right + 6, y: it.labelY + 4, "font-size": 10.5, "font-weight": 700, fill: it.color, "font-family": "var(--mono)" }, it.label));
    });

    document.getElementById("leImpactFoot").textContent = isV4
      ? `基准系数 Y=0.8 下，GMVP 较高换手使其超额半衰规模约 ${DS.capacity.v4.m4_30_gmvp.half_excess_Y08_yi.toFixed(1)} 亿，显著小于 IV；曲线基于历史 ADV20 预计算，仅作模型参考。`
      : "双池与高换手 M0b 对照：M0b 因高换手随资金放大迅速衰减，而低换手 M4-50 衰减平缓。";
  }

  function renderFeeSection() {
    const univ = state.leFeeUniv;
    const feeMap = DS.fees[univ];
    const baseNav = univ === "iv_30" ? E.getSeries("iv", "net_10bp") : E.getSeries("standard", "net_10bp");
    const preAnn = univ === "iv_30" ? DS.perf.IV.net_10bp.all.ann : DS.base_metrics.hs.M4.ann_geom;

    const names = { A: "A 档（标准）", B: "B 档（超额）", C: "C 档（机构主推）", D: "D 档（纯固定费）" };
    document.querySelector("#leFeeTable tbody").innerHTML = ["A", "B", "C", "D"]
      .map((k) => {
        const f = feeMap[k];
        const sel = k === state.leFeeTier ? "is-selected" : "";
        return `<tr class="${sel}" data-fee-tier="${k}">
          <td><strong>${names[k]}</strong></td>
          <td>${E.fmtPct(f.fixed, 2, false)}</td>
          <td style="text-align:left;white-space:normal">${E.esc(f.basis)}</td>
          <td><strong>${E.fmtPct(f.annual)}</strong></td>
          <td>−${(f.drag * 100).toFixed(2)} pp</td>
          <td>${E.fmtNum(f.ir, 2)}</td>
        </tr>`;
      })
      .join("");

    const svg = document.getElementById("leFeeSvg");
    if (!svg || document.getElementById("lab-execution").hidden) return;
    const feeNav = E.getFeeNav(univ, state.leFeeTier);
    const W = 540, H = 190, pad = { top: 18, right: 102, bottom: 24, left: 44 };
    const xOf = (i) => pad.left + (i / (N - 1)) * (W - pad.left - pad.right);
    const maxV = Math.max(...baseNav, ...feeNav) * 1.03;
    const minV = Math.min(0.95, ...baseNav, ...feeNav);
    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * (H - pad.top - pad.bottom);

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";
    [1.0, (1.0 + maxV) / 2, maxV - 0.04].forEach((v) => {
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: yOf(v), x2: W - pad.right, y2: yOf(v), stroke: "rgba(25,27,27,0.09)" }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 6, y: yOf(v) + 4, "text-anchor": "end", "font-size": 10, fill: "#6C7173", "font-family": "var(--mono)" }, v.toFixed(2)));
    });
    const toPath = (arr) => arr.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join("");
    svg.appendChild(E.svgEl("path", { d: toPath(baseNav), fill: "none", stroke: "#7A8286", "stroke-width": 1.6, "stroke-dasharray": "5 3" }));
    svg.appendChild(E.svgEl("path", { d: toPath(feeNav), fill: "none", stroke: "#A0442C", "stroke-width": 2.3 }));

    const labels = E.avoidOverlap(
      [
        { label: `费前 ${baseNav[N - 1].toFixed(3)}`, color: "#5A6165", y: yOf(baseNav[N - 1]) },
        { label: `${state.leFeeTier}档后 ${feeNav[N - 1].toFixed(3)}`, color: "#A0442C", y: yOf(feeNav[N - 1]) },
      ],
      18, pad.top + 10, H - pad.bottom - 8
    );
    labels.forEach((it) => {
      svg.appendChild(E.svgEl("text", { x: W - pad.right + 6, y: it.labelY + 4, "font-size": 11, "font-weight": 700, fill: it.color, "font-family": "var(--mono)" }, it.label));
    });

    const fCur = feeMap[state.leFeeTier];
    document.getElementById("leFeeNote").textContent =
      `已选 ${names[state.leFeeTier]}：策略层未扣产品费几何年化 ${E.fmtPct(preAnn)} → 产品费后几何年化 ${E.fmtPct(fCur.annual)}（年化费拖累 −${(fCur.drag * 100).toFixed(2)} pp，累计 ${E.fmtPct(fCur.cum)}）。基准不含分红（约 10–12 pp 股息差），实际专户应切全收益指数 H00300.CSI。`;
  }

  // =========================================================================
  // MODULE 5: BANK DECOMPOSITION, INDUSTRY EXPOSURE & RETURN ATTRIBUTION
  // =========================================================================
  function renderRiskModule() {
    document.querySelectorAll("#lrBankTabPills [data-rbtab]").forEach((b) => b.classList.toggle("is-active", b.dataset.rbtab === state.lrBankTab));
    document.querySelectorAll("#lrOptSchemes [data-rb-extra]").forEach((b) => b.classList.toggle("is-active", b.dataset.rbExtra === state.lrBankExtra));
    document.getElementById("lrOptSchemes").hidden = state.lrBankTab !== "samepool";
    document.getElementById("lrIndScopeSelect").value = state.lrIndScope;
    document.getElementById("lrWaterPool").value = state.lrWaterPool;
    document.getElementById("lrWaterModel").value = state.lrWaterModel;
    document.getElementById("lrFmModel").value = state.lrFmModel;

    renderLabBankDecomp();
    renderLabIndTop10();
    drawLabWaterfall();
    renderLabFM();
  }

  function renderLabBankDecomp() {
    const v4s = DS.industry.v4_summary;
    const hs50 = DS.industry.pool_summary.hs300_m4_50;
    const zz50 = DS.industry.pool_summary.zz500_m4_50;

    let rows = [];
    if (state.lrBankTab === "samepool") {
      const extraRec = v4s[state.lrBankExtra];
      const extraCls = state.lrBankExtra === "GMVP" ? "is-gmvp" : state.lrBankExtra === "分层" ? "is-tiered" : "is-md";
      rows = [
        { name: "① M4-50 等权（50/75 缓冲）", sub: `沪深 300 底座 · 未分类 ${E.fmtPct(hs50.unclassified_full_mean, 1, false)}`, val: hs50.bank_full_mean, cls: "is-base", delta: "底座起点" },
        { name: "② M4-30 等权（30/45 缓冲）", sub: `持仓数与缓冲同步变更 · 未分类 ${E.fmtPct(v4s["等权"].unclassified_full_mean, 1, false)}`, val: v4s["等权"].bank_full_mean, cls: "is-ew", delta: E.fmtPP((v4s["等权"].bank_full_mean - hs50.bank_full_mean) * 100, 1) },
        { name: "③ M4-30 IV（同名单逆波动率）", sub: `同名单改配权 · 未分类 ${E.fmtPct(v4s.IV.unclassified_full_mean, 1, false)}`, val: v4s.IV.bank_full_mean, cls: "is-iv", delta: E.fmtPP((v4s.IV.bank_full_mean - v4s["等权"].bank_full_mean) * 100, 1) },
        { name: `对照 · M4-30 ${state.lrBankExtra}`, sub: `同名单改配权 · 未分类 ${E.fmtPct(extraRec.unclassified_full_mean, 1, false)}`, val: extraRec.bank_full_mean, cls: extraCls, delta: E.fmtPP((extraRec.bank_full_mean - v4s["等权"].bank_full_mean) * 100, 1) },
      ];
      document.getElementById("lrBankExplain").textContent =
        "分步说明：全部基于 2023-01-09 至 2026-10-30（921 日）每日开盘权重均值计算，分母为全组合含未分类。①→② 同时改变持股数（50→30）与缓冲规则（75→45），不宣称为单一因果效应；②→③ 及下方对照均固定同一 30 股名单，体现不同配权对银行权重的影响。35% 为拟议上限，当前回测尚未实施。";
    } else {
      rows = [
        { name: "沪深 300 · M4-50 等权", sub: `50/75 缓冲 · 未分类 ${E.fmtPct(hs50.unclassified_full_mean, 1, false)} · 另注金融合计 ${E.fmtPct(hs50.finance_full_mean, 1, false)}`, val: hs50.bank_full_mean, cls: "is-base", delta: "" },
        { name: "中证 500 · M4-50 等权", sub: `同四因子与 50/75 规则 · 未分类 ${E.fmtPct(zz50.unclassified_full_mean, 1, false)} · 另注金融合计 ${E.fmtPct(zz50.finance_full_mean, 1, false)}`, val: zz50.bank_full_mean, cls: "is-zz", delta: E.fmtPP((zz50.bank_full_mean - hs50.bank_full_mean) * 100, 1) },
      ];
      document.getElementById("lrBankExplain").textContent =
        "跨池对照：固定 M4-50 等权规则比较两池全期银行平均权重（不与金融合计混用）。两池在指数行业结构、市值分布与可选样本池构成上均不相同，因此不作单一成因归因。申万一级行业快照最多沿用 45 个自然日，超期或缺失计入未分类。";
    }

    document.getElementById("lrBankBars").innerHTML = rows
      .map(
        (r, idx) => `<div class="bank-row">
          <div class="bank-row-id"><strong>${r.name}</strong><span>${r.sub}</span></div>
          <div class="bank-track"><div class="bank-fill ${r.cls}" style="width:${(r.val * 100).toFixed(1)}%"></div><div class="cap35-line"></div>${idx === 0 ? '<span class="cap35-tag">拟议 35% 上限（未施加）</span>' : ""}</div>
          <div class="bank-val-wrap num"><div class="bank-val">${E.fmtPct(r.val, 1, false)}</div>${r.delta ? `<span class="bank-delta">${r.delta}</span>` : ""}</div>
        </div>`
      )
      .join("");
  }

  function renderLabIndTop10() {
    const map = {
      iv_full: { data: DS.industry.v4_detail.iv.full_mean, note: "M4-30 IV 全期 921 日均值（含未分类 12.7%）" },
      iv_latest: { data: DS.industry.v4_detail.iv.latest, note: "M4-30 IV 2026-10-30 期末截面（当日快照有效，未分类 0.0%）" },
      gmvp_full: { data: DS.industry.v4_detail.gmvp.full_mean, note: "M4-30 GMVP 全期 921 日均值（含未分类 13.1%）" },
      gmvp_latest: { data: DS.industry.v4_detail.gmvp.latest, note: "M4-30 GMVP 2026-10-30 期末截面（银行 24.3%，非银金融 15.0%）" },
      hs50_full: { data: DS.industry.base_50.hs, note: "M4-50 沪深 300 底座全期 921 日均值（含未分类 11.8%）" },
      zz50_full: { data: DS.industry.base_50.zz, note: "M4-50 中证 500 底座全期 921 日均值（含未分类 6.3%）" },
    };
    const pick = map[state.lrIndScope] || map.iv_full;
    const entries = Object.entries(pick.data).filter(([, v]) => v > 0.0005).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const maxV = Math.max(0.55, entries[0] ? entries[0][1] : 0.5);
    document.getElementById("lrIndBars").innerHTML = entries
      .map(([name, val]) => {
        const cls = name === "银行" ? "is-bank" : name === "未分类" ? "is-unclass" : "";
        return `<div class="lr-ind-row"><span>${E.esc(name)}</span><div class="lr-ind-track"><div class="lr-ind-fill ${cls}" style="width:${((val / maxV) * 100).toFixed(1)}%"></div></div><span style="text-align:right"><strong>${E.fmtPct(val, 1, false)}</strong></span></div>`;
      })
      .join("");
    document.getElementById("lrIndFoot").textContent = `${pick.note}。申万一级行业快照最多沿用 45 个自然日，超期或缺失计入未分类。`;
  }

  function drawLabWaterfall() {
    const svg = document.getElementById("lrWaterSvg");
    if (!svg || document.getElementById("lab-risk").hidden) return;
    const vals = DS.factor_lab[state.lrWaterPool].water[state.lrWaterModel];
    if (!vals) return;
    const [o, d, c, net, err] = vals;
    const starts = [0, o, o + d, 0];
    const ends = [o, o + d, o + d + c, net];
    const labels = ["隔夜收益", "盘中收益", "交易成本", "累计净收益"];
    const colors = ["#A0442C", "#3A6B52", "#9C6B21", "#191B1B"];

    const W = 480, H = 250, pad = { top: 24, right: 20, bottom: 32, left: 46 };
    const lo = Math.floor(Math.min(0, ...starts, ...ends) * 5) / 5;
    const hi = Math.max(0.2, Math.ceil(Math.max(...starts, ...ends) * 5) / 5);
    const yOf = (v) => pad.top + ((hi - v) / (hi - lo)) * (H - pad.top - pad.bottom);
    const xOf = (i) => pad.left + 26 + i * 100;

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";
    for (let v = lo; v <= hi + 0.001; v += 0.2) {
      const y = yOf(v);
      svg.appendChild(E.svgEl("line", { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: Math.abs(v) < 0.001 ? "rgba(25,27,27,0.34)" : "rgba(25,27,27,0.08)" }));
      svg.appendChild(E.svgEl("text", { x: pad.left - 6, y: y + 4, "text-anchor": "end", "font-size": 10.5, fill: "#6C7173", "font-family": "var(--mono)" }, `${Math.round(v * 100)}`));
    }
    for (let i = 0; i < 3; i++) {
      svg.appendChild(E.svgEl("line", { x1: xOf(i) + 52, y1: yOf(ends[i]), x2: xOf(i + 1), y2: yOf(ends[i]), stroke: "rgba(25,27,27,0.28)", "stroke-dasharray": "3 3" }));
    }
    labels.forEach((lbl, i) => {
      const y1 = yOf(starts[i]), y2 = yOf(ends[i]);
      const top = Math.min(y1, y2);
      const h = Math.max(2, Math.abs(y1 - y2));
      svg.appendChild(E.svgEl("rect", { x: xOf(i), y: top, width: 52, height: h, rx: 2, fill: colors[i] }));
      svg.appendChild(E.svgEl("text", { x: xOf(i) + 26, y: ends[i] >= starts[i] ? top - 6 : top + h + 13, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: "#191B1B", "font-family": "var(--mono)" }, `${vals[i] >= 0 ? "+" : "−"}${Math.abs(vals[i] * 100).toFixed(1)}${i === 3 ? "%" : ""}`));
      svg.appendChild(E.svgEl("text", { x: xOf(i) + 26, y: H - 10, "text-anchor": "middle", "font-size": 11.5, fill: "#4B5052" }, lbl));
    });
    document.getElementById("lrWaterNote").textContent = `全期固定卖出千一 · 复利加权闭合误差 ${Math.abs(err).toExponential(2)} < 10⁻¹⁴`;
  }

  function renderLabFM() {
    const terms = ["市场截距", "BP", "EP", "LowVol60", "LowTurn20", "Small", "E/B 代理", "改造012", "特异残差", "交易成本"];
    const hs = DS.factor_lab.hs300.fm[state.lrFmModel];
    const zz = DS.factor_lab.zz500.fm[state.lrFmModel];
    const scale = Math.max(0.05, ...hs.map(Math.abs), ...zz.map(Math.abs));
    const barHtml = (v, isZz) => {
      const w = (Math.abs(v) / scale) * 48;
      const left = v >= 0 ? 50 : 50 - w;
      return `<div class="fm-cell"><span>${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(2)}</span><div class="fm-bar ${isZz ? "is-zz" : ""}"><i style="left:${left.toFixed(1)}%;width:${w.toFixed(1)}%"></i></div></div>`;
    };
    document.getElementById("lrFmGrid").innerHTML =
      `<div class="fm-row is-head"><span>因子归因项 (pp)</span><span>沪深 300</span><span>中证 500</span></div>` +
      terms.map((t, i) => `<div class="fm-row ${i === 6 ? "is-eb" : ""}"><strong>${t}</strong>${barHtml(hs[i], false)}${barHtml(zz[i], true)}</div>`).join("");

    const ebHs = hs[6] * 100, ebZz = zz[6] * 100;
    document.getElementById("lrFmNote").textContent =
      `${state.lrFmModel} 的 E/B 代理因子贡献：沪深 300 ${E.fmtPP(ebHs)}，中证 500 ${E.fmtPP(ebZz)}。` +
      (state.lrFmModel === "M5" ? " M5 加入 E/B 代理后在沪深 300 年化微升（13.05%→13.88%），但在中证 500 翻负并拖累年化（13.28%→12.77%），这是保留四因子 M4 的直接跨池依据。" : " 可点击右上角检视 M5 中 E/B 代理的跨池分化。");
  }

  // =========================================================================
  // MODULE 6: FAULT-TOLERANT OFFLINE SEARCH ENGINE, NW TESTS & EVIDENCE INDEX
  // =========================================================================
  function toHalfWidth(str) {
    return String(str || "").replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, " ");
  }

  function normalizeSearchText(raw) {
    let s = toHalfWidth(raw).toLowerCase().trim();
    // Normalize common Chinese month/number/unit forms consistently across both query & index!
    s = s
      .replace(/2026[-/.年]?0?6月?/g, " 2026-06 6月 ")
      .replace(/2026[-/.年]?0?7月?/g, " 2026-07 7月 ")
      .replace(/六月/g, " 6月 ")
      .replace(/七月/g, " 7月 ")
      .replace(/06月/g, " 6月 ")
      .replace(/07月/g, " 7月 ")
      .replace(/三亿元|3亿元|三亿/g, " 3亿 ")
      .replace(/三日|三天|3天/g, " 3日 ")
      .replace(/五日|五天|5天/g, " 5日 ")
      .replace(/单日|一日|1天/g, " 1日 ")
      .replace(/百分之35|百分之三十五|三十五/g, " 35% ")
      .replace(/第\s*(\d+)\s*名/g, " $1名 $1 ")
      .replace(/(\d+)\s*名/g, " $1名 $1 ")
      .replace(/(\d+)\s*亿/g, " $1亿 ")
      .replace(/(\d+)\s*月/g, " $1月 ")
      .replace(/(\d+)\s*日/g, " $1日 ")
      .replace(/[？?，,、。；;：:（）()【】\[\]「」《》·\-—\/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return s;
  }

  function tokenizeQuery(raw) {
    const norm = normalizeSearchText(raw);
    if (!norm) return [];
    // Insert boundaries between number+unit chunks and adjacent CJK phrases so "6月分层" / "3亿三日" / "7月回前高" split cleanly!
    const expanded = norm
      .replace(/(2026-06|2026-07|\d+%|3亿|\d+亿|\d+月|\d+日|\d+名|\d+|[a-z0-9]+)/g, " $1 ")
      .replace(/\s+/g, " ")
      .trim();

    const stopWords = new Set(["的", "吗", "呢", "么", "了", "啊", "吧", "和", "与", "是", "在", "怎么", "为何", "为什么", "算不算", "有没有", "已经", "执行", "实施", "卖不卖", "卖吗", "会", "还", "能", "到"]);
    const rawParts = expanded.split(" ").filter(Boolean);
    const tokens = [];

    for (let part of rawParts) {
      // Strip trailing question filler characters like "卖吗" -> "卖"
      if (/^[\u4e00-\u9fa5]{2,}$/.test(part)) {
        part = part.replace(/(吗|呢|么|了)$/g, "");
      }
      if (!part || stopWords.has(part)) continue;
      // Split known compound CJK phrases (e.g. "回前高" -> "回", "前高"; "银行权重" -> "银行", "权重")
      const subParts = part.split(/(?=前高|分层|拆单|上限|修复|缓冲|回撤|净值|年化|雪球|分红|留后|银行|换手|费率|容量)/g).filter(Boolean);
      subParts.forEach((sp) => {
        if (sp && !stopWords.has(sp)) tokens.push(sp);
      });
    }
    return Array.from(new Set(tokens));
  }

  const QA_ITEMS = [
    {
      id: "qa-gmvp",
      kind: "讲师追问",
      q: "GMVP 全期净几何年化更高、回撤更浅，为什么最终选 IV？",
      lead: "全期净几何年化 GMVP 高约 0.65 个百分点（19.283627% − 18.636171% ≈ +0.647456 pp）、最大回撤浅约 1.59 个百分点；但 3 亿元单日超限 GMVP 为 80/184 期（IV 仅 21/184），有效持股数仅 18.1 只（IV 28.5 只）。",
      detail: "另行说明：5 阶 Newey–West 检验对象为年化净对数收益差，GMVP 对 IV 约 +0.54 个百分点，95% 区间 [−2.46, +3.55] 个百分点，p = 0.722（区间包含 0，现有证据不足以确认差异，亦不可据此断言二者等效）。团队更看重低换手（3.85% 对 10.05%）与更宽调仓余量。",
      aliases: "为什么不选 GMVP 为什么选 IV 样本内 换手 有效持股数 NW 检验 最小方差 逆波动率 未舍入 0.64 0.65 1.59 1.60",
      actionLabel: "定位配权与回测",
      action: () => openWithContext({ tab: "weighting", layer: "v4_30", fee: "net_10bp", stage: "all", cmode: "nav", vis: ["iv", "gmvp"], solo: null, focusTarget: "lwChartCard" }),
    },
    {
      id: "qa-3d",
      kind: "讲师追问",
      q: "3 亿元改用三日拆单后，超限压测表现如何？",
      lead: "3 亿元三日拆单下，超限降至 IV 4/184 期（2.2%）、GMVP 11/184 期（6.0%）；但五日清仓 GMVP 仍达 32/185（IV 仅 6/185）。",
      detail: "同时单日 5% P10 容量 IV 为 2.57 亿、GMVP 仅 1.18 亿；若放至 5 亿元三日拆单，GMVP 超限再度升至 32/184（IV 9/184）。",
      aliases: "3亿三日 3 亿元 拆单 三日拆单 三日调仓 调仓窗口 五日清仓 3亿 容量 超限 压测",
      actionLabel: "定位 3 亿三日调仓",
      action: () => openWithContext({ tab: "execution", cap: "3", win: 1, focusTarget: "leStressCard" }),
    },
    {
      id: "qa-june-tiered",
      kind: "讲师追问",
      q: "2026 年 6 月 M4-30 分层配权具体表现如何？",
      lead: "2026 年 6 月共 21 个交易日，M4-30 分层单月 −7.27%（定基末值 0.9273），同期 IV −7.06%（0.9294），分层低 0.21 个百分点。",
      detail: "同期 GMVP −6.31%（0.9369）、沪深 300 价格指数 +1.78%（1.0178）。点击直接定位 2026-06 绝对收益口径与分层主曲线。",
      aliases: "6月分层 六月分层 分层 6月 2026-06 分层 2026年6月 分层配权 0.9273 -7.27%",
      actionLabel: "定位 6 月分层曲线",
      action: () => openWithContext({
        tab: "calendar", strat: "tiered", basis: "abs",
        start: "2026-06-01", end: "2026-06-30", ym: "2026-06",
        series: ["tiered", "iv", "gmvp", "hs"], focusTarget: "lcRangeSection",
      }),
    },
    {
      id: "qa-july",
      kind: "讲师追问",
      q: "2026 年 7 月单月大涨 +13.31%，算回到前高了吗？",
      lead: "没有回到前高：IV 7 月单月 +13.31%（定基末值 1.1331），但按 2025-08-25 前高（1.8861）计，7 月末净值 1.8117 仍处 −3.94% 水下。",
      detail: "从 2026-06-30 谷底（1.5989，−15.23%）回到前高需上涨 +17.96%；截至 2026-10-30 样本末收于 1.8674，距前高仍差 −0.99%。",
      aliases: "七月修复 7月回前高 7月反弹 7月 +13.31% 回到前高 回撤修复 1.8861 1.8117 -3.94%",
      actionLabel: "定位 7 月复盘证据",
      action: () => openWithContext({
        tab: "calendar", strat: "iv", basis: "abs",
        start: "2026-07-01", end: "2026-07-31", ym: "2026-07",
        series: ["iv", "gmvp", "tiered", "hs"], focusTarget: "lcRangeSection",
      }),
    },
    {
      id: "qa-rank51",
      kind: "讲师追问",
      q: "老持仓跌到全池第 51 名，该卖还是该留？",
      lead: "双轨规则不同：M4-30（30/45 缓冲）跌破第 45 名即移出目标组合；M4-50 标准底座（50/75 缓冲）落入 51–75 缓冲带继续保留。",
      detail: "30/45 与 50/75 缓冲带仅保护上期老持仓；若跌至第 76 名，两套规则均移出目标组合。",
      aliases: "第51名 第 51 名 51名 51名卖吗 卖不卖 45 46 75 76 缓冲带 调仓规则 老持仓",
      actionLabel: "切至第三幕第 51 名",
      action: () => callbacks.onJumpPresentation({ act: 3, rank: 51, role: "incumbent" }),
    },
    {
      id: "qa-35pct",
      kind: "讲师追问",
      q: "35% 单一行业上限已经实施了吗？",
      lead: "尚未实施。35% 仅为下一阶段拟议风控上限，当前全部历史回测均为未设行业上限的组合（IV 全期 921/921 天银行超 35%，均重 53.3%）。",
      detail: "同池分步拆解：沪深 300 下 M4-50 等权银行 37.2% → M4-30 等权 50.6% → M4-30 IV 53.3%（GMVP 46.2%）。",
      aliases: "35% 行业上限 银行上限 银行集中度 银行暴露 拟议 执行了吗 实施了吗",
      actionLabel: "定位银行集中度拆解",
      action: () => openWithContext({ tab: "risk", rbtab: "samepool", focusTarget: "lrBankCard" }),
    },
    {
      id: "qa-bank-source",
      kind: "讲师追问",
      q: "银行权重 53.3% 是股票池、缩 30 股还是逆波动率配权导致的？",
      lead: "沪深 300 同池分步对照：M4-50 等权 37.2% → M4-30 等权 50.6%（持股数与缓冲同步变化）→ M4-30 IV 53.3%（同名单改配权 +2.7 pp）。",
      detail: "固定 M4-50 等权跨池对照：沪深 300 为 37.2%，中证 500 为 16.5%（两池行业结构与样本均不同，不作单一归因）。申万一级行业快照最多沿用 45 个自然日，超期或缺失计入未分类。",
      aliases: "银行权重 来源 同池拆解 跨池 45天 快照 53.3% 37.2% 50.6% 16.5%",
      actionLabel: "定位同池分步拆解",
      action: () => openWithContext({ tab: "risk", rbtab: "samepool", focusTarget: "lrBankCard" }),
    },
    {
      id: "qa-xueqiu",
      kind: "讲师追问",
      q: "雪球模拟组合 ZH3689205 为何与历史回测净值不一致？",
      lead: "三点结构差异：① 雪球限 30 股且须整数百分比（4%/3% 分层），非 IV 连续权重；② 11-18 按 M0a 建仓、11-25 才切至 M4，12-16 归档 0.9866（−1.34%）含切换前阶段；③ 含手动执行时点差。",
      detail: "因此模拟归档不可表述为 M4-30 IV 实盘业绩，须与历史回测分列展示。",
      aliases: "雪球 模拟盘 差异 ZH3689205 0.9866 实盘 11-25 调仓",
      actionLabel: "定位雪球 11-25 调仓单",
      action: () => openWithContext({ tab: "holdings", htab: "xueqiu" }),
    },
    {
      id: "qa-seen",
      kind: "讲师追问",
      q: "2025–2026.10 历史留后区间算不算独立样本外验证？",
      lead: "不算。该 441 天区间已参与模型消融讨论与五种配权对比，且未做多重比较校正，只能标注为「历史留后区间（事后比较）」。",
      detail: "真正独立样本外检验须依赖未来事前并行跟踪。",
      aliases: "留后区间 历史留后 样本外 独立验证 盲测 过拟合 多重比较 2025",
      actionLabel: "定位留后区间回测",
      action: () => openWithContext({ tab: "weighting", layer: "v4_30", fee: "net_10bp", stage: "seen", vis: ["iv", "gmvp"], solo: null, focusTarget: "lwChartCard" }),
    },
    {
      id: "qa-dividend",
      kind: "讲师追问",
      q: "策略含分红而基准为价格指数，股息差怎么处理？",
      lead: "策略按后复权含分红计价，000300.SH 为不含分红价格指数，样本期情景估算股息差约 10–12 个百分点；累计差不能直接称为纯 Alpha。",
      detail: "真实私募专户计提超额业绩报酬必须切换全收益指数（H00300.CSI）。",
      aliases: "分红 股息差 价格指数 全收益 H00300 Alpha 业绩报酬 费率 C档 15.13%",
      actionLabel: "定位费率与股息差",
      action: () => openWithContext({ tab: "execution", cap: "3", win: 0, funiv: "iv_30", ftier: "C" }),
    },
    {
      id: "qa-m1",
      kind: "讲师追问",
      q: "M1 解除 Alpha015 缺值约束后换手骤降，能算 M4 配权贡献吗？",
      lead: "不能。该实验为沪深 300 全期 M1 基准入池工程诊断（3,789 次退出中 3,605 次即 95.1% 仅因缺值被动卖出；解除后换手 41.91%→2.35%、中位股池 152→284 股）。",
      detail: "它与 M4 配权升级相互独立，仅归属入池数据治理排查。",
      aliases: "Alpha015 M1 换手 41.91% 2.35% 152 284 缺值 排查",
      actionLabel: "定位 M1 排查实验",
      action: () => openWithContext({ tab: "holdings", htab: "factorlab", fpool: "hs300" }),
    },
  ];

  // Problem-Grouped Reader Evidence Index (Replaces internal 13-section migration table!)
  const EVIDENCE_INDEX = [
    {
      topic: "一 · 选股规则、缓冲机制与因子筛查",
      desc: "四因子打分、30/45 与 50/75 双轨去留、101 候选因子训练期筛选与 M1 Alpha015 排查",
      links: [
        { label: "第三幕 · 双轨排名标尺（第 51 名）", go: () => callbacks.onJumpPresentation({ act: 3, rank: 51, role: "incumbent" }) },
        { label: "101 因子筛查、IC 矩阵与 M1 诊断", go: () => openWithContext({ tab: "holdings", htab: "factorlab" }) },
      ],
    },
    {
      topic: "二 · 配权比较与双池模型消融",
      desc: "M4-30 五配权扩展对照与 50 股双池（沪深 300 / 中证 500）多成本回测",
      links: [
        { label: "M4-30 五配权多成本对照", go: () => openWithContext({ tab: "weighting", layer: "v4_30" }) },
        { label: "50 股双池模型消融", go: () => openWithContext({ tab: "weighting", layer: "ablation_50" }) },
      ],
    },
    {
      topic: "三 · 年度月报热力表与任意区间复盘",
      desc: "按月/按年查验绝对与相对收益，支持 M4-30 分层、框选与区间/历史前高双回撤口径",
      links: [
        { label: "2026-06 M4-30 分层探底复盘", go: () => openWithContext({ tab: "calendar", strat: "tiered", basis: "abs", start: "2026-06-01", end: "2026-06-30", ym: "2026-06", series: ["tiered", "iv", "gmvp", "hs"], focusTarget: "lcRangeSection" }) },
        { label: "2026-06 至 07 回撤反弹对照", go: () => openWithContext({ tab: "calendar", strat: "iv", basis: "abs", start: "2026-06-01", end: "2026-07-31", series: ["iv", "gmvp", "tiered", "hs"], focusTarget: "lcRangeSection" }) },
      ],
    },
    {
      topic: "四 · 50 股持仓穿透、2D/3D 因子空间与雪球清单",
      desc: "信号日 2026-10-29 / 执行日 10-30 持仓全池名次、IV 目标权重及 11-25 雪球整数调仓单",
      links: [
        { label: "50 股 2D/3D 因子空间与持仓表", go: () => openWithContext({ tab: "holdings", htab: "space" }) },
        { label: "雪球 11-25 整数调仓单（34 笔）", go: () => openWithContext({ tab: "holdings", htab: "xueqiu" }) },
      ],
    },
    {
      topic: "五 · 资金容量压力测试、市场冲击与四档 HWM 费率",
      desc: "离散资金档位（1–15 亿）超限对比、平方根冲击衰减与产品费后到手收益",
      links: [
        { label: "3 亿元三日拆单与五日清仓压测", go: () => openWithContext({ tab: "execution", cap: "3", win: 1, focusTarget: "leStressCard" }) },
        { label: "四档 HWM 费率与机构 C 档测算", go: () => openWithContext({ tab: "execution", cap: "3", funiv: "iv_30", ftier: "C" }) },
      ],
    },
    {
      topic: "六 · 银行集中度来源拆解与收益归因",
      desc: "同池分步与跨池银行权重、申万一级 Top 10、隔夜/盘中闭合瀑布与 Fama–MacBeth 七因子",
      links: [
        { label: "银行权重同池分步与跨池对照", go: () => openWithContext({ tab: "risk", rbtab: "samepool", focusTarget: "lrBankCard" }) },
        { label: "隔夜/盘中瀑布与 M5 E/B 归因", go: () => openWithContext({ tab: "risk", fm: "M5" }) },
      ],
    },
  ];

  /**
   * Unified Fault-Tolerant Offline Search (Zero Hardcoded Query Branches!)
   * Priority: Exact stock name/code > Q&A title/alias token coverage > Q&A body > Evidence index.
   */
  function searchAllItems(query) {
    const rawTrim = toHalfWidth(query || "").trim();
    if (!rawTrim) {
      return QA_ITEMS.map((it) => ({ ...it, score: 100 }));
    }

    const normQ = normalizeSearchText(rawTrim);
    const compactQ = rawTrim.toLowerCase().replace(/\s+/g, "");
    const tokens = tokenizeQuery(rawTrim);
    if (!tokens.length && !compactQ) return [];

    const scored = [];

    // 1. Score 50 Holdings (Exact stock name or code gets top priority!)
    STOCKS.forEach((s) => {
      const codeLower = s.code.toLowerCase();
      const codeNum = codeLower.split(".")[0];
      const nameLower = s.name.toLowerCase();
      const indLower = s.industry.toLowerCase();
      let score = 0;

      if (compactQ === codeLower || compactQ === codeNum || compactQ === nameLower) {
        score = 300;
      } else if (nameLower.includes(compactQ) && compactQ.length >= 2) {
        score = 240;
      } else if (codeLower.includes(compactQ) && /^\d{4,6}(\.(sh|sz))?$/.test(compactQ)) {
        score = 240;
      } else if (tokens.length >= 1) {
        const hay = `${nameLower} ${codeLower} ${codeNum} ${indLower}`;
        const hits = tokens.filter((t) => hay.includes(t)).length;
        if (hits === tokens.length && tokens.every((t) => t.length >= 2 || /^\d+$/.test(t))) {
          // Only match stocks on industry/name tokens if not a generic single digit like "3" or "51"
          const isSpecific = tokens.some((t) => nameLower.includes(t) || codeNum === t || codeLower === t);
          if (isSpecific) score = 190 + hits * 10;
        }
      }

      if (score > 0) {
        scored.push({
          id: `stk-${s.code}`,
          kind: "持仓个股",
          score,
          q: `${s.name}（${s.code} · ${s.industry}）`,
          lead: `全池第 ${s.full_universe_rank ?? "—"} 名 / 50 股表内第 ${s.rank_within_50} · IV 目标权重 ${s.iv_target_weight !== null ? E.fmtPct(s.iv_target_weight, 2, false) : "未入选 30 股"}。`,
          detail: `2026-10-29 信号 / 10-30 执行截面，M4 综合分 ${s.score.toFixed(4)}（BP ${s.f[0].toFixed(2)}, EP ${s.f[1].toFixed(2)}, LowVol60 ${s.f[2].toFixed(2)}, LowTurn20 ${s.f[3].toFixed(2)}）。`,
          actionLabel: "定位该股与因子点",
          action: () => openWithContext({ tab: "holdings", htab: "space", stock: s.code, focusTarget: "lhInspector" }),
        });
      }
    });

    // 2. Score Q&A Items using normalized Title + Aliases vs Body
    QA_ITEMS.forEach((item) => {
      const titleNorm = normalizeSearchText(`${item.q} ${item.aliases}`);
      const bodyNorm = normalizeSearchText(`${item.lead} ${item.detail}`);
      const fullNorm = `${titleNorm} ${bodyNorm}`;

      const titleHits = tokens.filter((t) => titleNorm.includes(t)).length;
      const fullHits = tokens.filter((t) => fullNorm.includes(t)).length;

      let score = 0;
      if (tokens.length > 0 && titleHits === tokens.length) {
        score = 200 + titleHits * 18;
      } else if (tokens.length > 0 && fullHits === tokens.length) {
        score = 135 + titleHits * 15 + fullHits * 6;
      } else if (normQ.length >= 2 && titleNorm.includes(normQ)) {
        score = 180;
      } else if (tokens.length >= 2 && titleHits >= 2 && titleHits / tokens.length >= 0.6) {
        score = 95 + titleHits * 14;
      } else if (tokens.length >= 2 && fullHits >= 2 && fullHits / tokens.length >= 0.75) {
        score = 70 + titleHits * 10;
      }

      if (score > 0) {
        scored.push({ ...item, score });
      }
    });

    // 3. Score Evidence Index Topics (lower priority than exact stocks & Q&A)
    EVIDENCE_INDEX.forEach((sec, idx) => {
      const hay = normalizeSearchText(`${sec.topic} ${sec.desc} ${sec.links.map((l) => l.label).join(" ")}`);
      const hits = tokens.filter((t) => hay.includes(t)).length;
      if (tokens.length > 0 && hits === tokens.length) {
        scored.push({
          id: `ev-${idx}`,
          kind: "证据模块",
          score: 80 + hits * 8,
          q: sec.topic,
          lead: sec.desc,
          detail: "",
          actionLabel: sec.links[0].label,
          action: sec.links[0].go,
        });
      }
    });

    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  const EMPTY_SUGGESTIONS = ["第51名", "3亿三日", "6月分层", "七月修复", "35%", "南京银行", "渝农商行", "雪球", "留后", "分红"];

  function renderEmptySuggestionsHtml(attrName) {
    return `<div class="qa-empty-box">
      <p>未找到与当前关键词匹配的追问或股票。可点击下方高频词直接检索：</p>
      <div class="qa-quick-tags">${EMPTY_SUGGESTIONS.map((s) => `<button type="button" class="preset-pill" ${attrName}="${s}">${s}</button>`).join("")}</div>
    </div>`;
  }

  function renderQaModule() {
    document.getElementById("lqSearchInput").value = state.lqQuery;
    const matches = searchAllItems(state.lqQuery);
    const grid = document.getElementById("lqResultsGrid");
    if (!matches.length) {
      grid.innerHTML = renderEmptySuggestionsHtml("data-empty-q");
      grid.querySelectorAll("[data-empty-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.lqQuery = btn.dataset.emptyQ;
          renderQaModule();
        });
      });
    } else {
      grid.innerHTML = matches
        .map(
          (it, idx) => `<article class="qa-item">
            <div>
              <div class="qa-item-top"><h3 class="qa-q">${E.esc(it.q)}</h3><span class="qa-kind">${it.kind}</span></div>
              <p class="qa-lead">${E.esc(it.lead)}</p>
              ${it.detail ? `<p class="qa-a">${E.esc(it.detail)}</p>` : ""}
            </div>
            <div class="qa-item-foot"><button type="button" class="link-btn is-accent" data-qa-run="${idx}">${it.actionLabel} →</button></div>
          </article>`
        )
        .join("");
      grid.querySelectorAll("[data-qa-run]").forEach((btn) => {
        btn.addEventListener("click", () => matches[Number(btn.dataset.qaRun)].action());
      });
    }

    // Complete 7-pair Newey-West table
    document.querySelector("#lqNwTable tbody").innerHTML = DS.tests
      .map(
        (t) => `<tr>
          <td>${t.group}</td>
          <td><strong>${t.exp}</strong> vs ${t.ctrl}</td>
          <td>${E.fmtPP(t.ann_log_diff * 100)}</td>
          <td>[${E.fmtNum(t.ci95_low * 100, 2).replace("-", "−")}, ${t.ci95_high >= 0 ? "+" : "−"}${Math.abs(t.ci95_high * 100).toFixed(2)}] pp</td>
          <td><strong>${t.p_value.toFixed(3)}</strong></td>
        </tr>`
      )
      .join("");

    const lin = DS.lineage;
    document.getElementById("lqLineageGrid").innerHTML = `
      <div class="lin-box"><span>对账账户账本数</span><strong>${lin.ledgers} 组</strong></div>
      <div class="lin-box"><span>现金+市值核算残差</span><strong>${lin.residual.toFixed(1)}</strong></div>
      <div class="lin-box"><span>独立复算最大误差</span><strong>${DS.meta.replay_max_err.toExponential(2)}</strong></div>
      <div class="lin-box"><span>沪深 300 覆盖股票 / 日</span><strong>${lin.pools.hs300.stocks} 只 / ${lin.days} 日</strong></div>
      <div class="lin-box"><span>中证 500 覆盖股票 / 日</span><strong>${lin.pools.zz500.stocks} 只 / ${lin.days} 日</strong></div>
      <div class="lin-box"><span>雪球 ZH3689205 (12-16)</span><strong>${DS.snow.nav.toFixed(4)} (${E.fmtPct(DS.snow.cum)})</strong></div>
    `;

    // Reader-facing Problem-Grouped Evidence Index
    const dirEl = document.getElementById("lqEvidenceIndex");
    dirEl.innerHTML = EVIDENCE_INDEX.map(
      (g, gi) => `<div class="ev-dir-card">
        <h3>${E.esc(g.topic)}</h3>
        <p>${E.esc(g.desc)}</p>
        <div class="ev-dir-links">${g.links.map((lk, li) => `<button type="button" class="link-btn is-accent" data-ev-g="${gi}" data-ev-l="${li}">${E.esc(lk.label)} →</button>`).join("")}</div>
      </div>`
    ).join("");
    dirEl.querySelectorAll("[data-ev-g]").forEach((btn) => {
      btn.addEventListener("click", () => {
        EVIDENCE_INDEX[Number(btn.dataset.evG)].links[Number(btn.dataset.evL)].go();
      });
    });
  }

  // =========================================================================
  // TAB ORCHESTRATION & EVENT WIRING
  // =========================================================================
  function renderActiveTab(pushHash = false) {
    document.querySelectorAll("[data-lab-panel]").forEach((sec) => {
      sec.hidden = sec.dataset.labPanel !== state.tab;
    });
    document.querySelectorAll("#labNav .lab-tab").forEach((t) => {
      const act = t.dataset.lab === state.tab;
      t.classList.toggle("is-active", act);
      t.setAttribute("aria-selected", String(act));
    });

    if (document.getElementById("labStage").hidden) return;
    if (state.tab === "weighting") renderWeightingModule();
    else if (state.tab === "calendar") renderCalendarModule();
    else if (state.tab === "holdings") renderHoldingsModule();
    else if (state.tab === "execution") renderExecutionModule();
    else if (state.tab === "risk") renderRiskModule();
    else if (state.tab === "qa") renderQaModule();

    callbacks.onStateChange(pushHash);
  }

  function init(cbs) {
    callbacks = { ...callbacks, ...cbs };
    initHoldingsFilters();

    document.querySelectorAll("#labNav .lab-tab").forEach((t) => {
      t.addEventListener("click", () => {
        state.tab = t.dataset.lab;
        window.scrollTo({ top: 0, behavior: "auto" });
        renderActiveTab(true);
      });
    });

    // ---- MODULE 1 EVENTS ----
    document.querySelectorAll("#lwLayerPills [data-layer]").forEach((b) => {
      b.addEventListener("click", () => { state.lwLayer = b.dataset.layer; state.lwSolo = null; renderWeightingModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#lwPoolPills [data-pool]").forEach((b) => {
      b.addEventListener("click", () => { state.lwPool = b.dataset.pool; state.lwSolo = null; renderWeightingModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#lwFeePills [data-fee]").forEach((b) => {
      b.addEventListener("click", () => { state.lwFee = b.dataset.fee; renderWeightingModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#lwStagePills [data-stage]").forEach((b) => {
      b.addEventListener("click", () => { state.lwStage = b.dataset.stage; state.lwLocked = false; renderWeightingModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#lwChartModePills [data-cmode]").forEach((b) => {
      b.addEventListener("click", () => { state.lwCmode = b.dataset.cmode; renderWeightingModule(); callbacks.onStateChange(false); });
    });
    document.getElementById("lwLegendStrip").addEventListener("click", (e) => {
      const soloBtn = e.target.closest("[data-leg-solo]");
      if (soloBtn) {
        e.stopPropagation();
        const k = soloBtn.dataset.legSolo;
        state.lwSolo = state.lwSolo === k ? null : k;
        renderWeightingModule();
        callbacks.onStateChange(false);
        return;
      }
      const chip = e.target.closest("[data-leg-toggle]");
      if (!chip) return;
      state.lwSolo = null;
      const k = chip.dataset.legToggle;
      const list = state.lwLayer === "v4_30" ? state.lwVisibleV4 : state.lwVisibleAbl;
      const idx = list.indexOf(k);
      if (idx >= 0) {
        if (list.length > 1) list.splice(idx, 1);
      } else {
        list.push(k);
      }
      renderWeightingModule();
      callbacks.onStateChange(false);
    });
    document.getElementById("lwJumpCalendarBtn").addEventListener("click", () => {
      openWithContext({ tab: "calendar", strat: "iv", start: "2026-06-01", end: "2026-07-31", focusTarget: "lcRangeSection" });
    });

    const lwSvg = document.getElementById("lwChartSvg");
    const lwIdxFromX = (clientX) => {
      if (!lwGeo) return state.lwCursor;
      const r = lwSvg.getBoundingClientRect();
      const rx = ((clientX - r.left) / r.width) * lwGeo.W;
      const rel = Math.round(Math.max(0, Math.min(1, (rx - lwGeo.pad.left) / lwGeo.plotW)) * lwGeo.len);
      return lwGeo.stg.start + rel;
    };
    lwSvg.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || state.lwLocked) return;
      updateWeightingCursor(lwIdxFromX(e.clientX));
    });
    lwSvg.addEventListener("pointerdown", (e) => {
      const idx = lwIdxFromX(e.clientX);
      state.lwLocked = !state.lwLocked || Math.abs(idx - state.lwCursor) > 2;
      updateWeightingCursor(idx);
      callbacks.onStateChange(false);
    });
    lwSvg.addEventListener("keydown", (e) => {
      if (!lwGeo) return;
      const step = e.shiftKey ? 1 : 10;
      if (e.key === "ArrowLeft") { e.preventDefault(); state.lwLocked = true; updateWeightingCursor(state.lwCursor - step); callbacks.onStateChange(false); }
      else if (e.key === "ArrowRight") { e.preventDefault(); state.lwLocked = true; updateWeightingCursor(state.lwCursor + step); callbacks.onStateChange(false); }
      else if (e.key === "Home") { e.preventDefault(); state.lwLocked = true; updateWeightingCursor(lwGeo.stg.start); callbacks.onStateChange(false); }
      else if (e.key === "End") { e.preventDefault(); state.lwLocked = false; updateWeightingCursor(lwGeo.stg.end); callbacks.onStateChange(false); }
    });

    // ---- MODULE 2 EVENTS (CALENDAR + RANGE) ----
    document.querySelectorAll("#lcStratPills [data-strat]").forEach((b) => {
      b.addEventListener("click", () => {
        state.lcStrat = b.dataset.strat;
        if (!state.lcRangeSeries.includes(state.lcStrat)) state.lcRangeSeries.unshift(state.lcStrat);
        renderCalendarModule();
        callbacks.onStateChange(false);
      });
    });
    document.querySelectorAll("#lcBasisPills [data-basis]").forEach((b) => {
      b.addEventListener("click", () => {
        state.lcBasis = b.dataset.basis;
        renderCalendarModule();
        callbacks.onStateChange(true); // Push basis switches so browser Back restores prior relative/absolute choice!
      });
    });
    document.getElementById("lcToggleAnnBtn").addEventListener("click", () => {
      state.lcShowAnn = !state.lcShowAnn;
      renderRangeAnalyzer();
      callbacks.onStateChange(false);
    });

    const handleCalClick = (e) => {
      const yrBtn = e.target.closest("[data-yr]");
      if (yrBtn) {
        const yg = E.YEAR_GROUPS.get(yrBtn.dataset.yr);
        if (yg) {
          state.lcStart = yg.start;
          state.lcEnd = yg.end;
          state.lcActiveMonth = null;
          state.lcOriginMonth = null;
          state.lcMobYear = yrBtn.dataset.yr;
          state.lcShowAnn = false;
          renderCalendarModule();
          callbacks.onStateChange(false);
          focusLandingElement("lcRangeSection");
        }
        return;
      }
      const mBtn = e.target.closest("[data-ym]");
      if (mBtn && !mBtn.disabled) {
        const ym = mBtn.dataset.ym;
        const mg = E.MONTH_GROUPS.get(ym);
        if (mg) {
          state.lcStart = mg.start;
          state.lcEnd = mg.end;
          state.lcActiveMonth = ym;
          state.lcOriginMonth = ym;
          state.lcMobYear = ym.slice(0, 4);
          state.lcShowAnn = false;
          if (!state.lcRangeSeries.includes(state.lcStrat)) state.lcRangeSeries.unshift(state.lcStrat);
          renderCalendarModule();
          callbacks.onStateChange(false);
          focusLandingElement("lcRangeSection");
        }
      }
    };
    document.getElementById("lcHeatmapDesktop").addEventListener("click", handleCalClick);
    document.getElementById("lcHeatmapMobile").addEventListener("click", handleCalClick);
    document.getElementById("lcMobileYearPills").addEventListener("click", (e) => {
      const b = e.target.closest("[data-mob-yr]");
      if (!b) return;
      state.lcMobYear = b.dataset.mobYr;
      renderCalendarModule();
      callbacks.onStateChange(false);
    });

    document.getElementById("lcEditToggleBtn").addEventListener("click", () => {
      state.lcEditOpen = !state.lcEditOpen;
      renderRangeAnalyzer();
    });
    document.getElementById("lcBackCellBtn").addEventListener("click", () => {
      if (!state.lcOriginMonth) return;
      state.lcMobYear = state.lcOriginMonth.slice(0, 4);
      renderCalendarModule();
      callbacks.onStateChange(false);
      const target = document.querySelector(`[data-ym="${state.lcOriginMonth}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "auto", block: "center" });
        target.focus({ preventScroll: true });
      }
    });
    document.getElementById("lcResetRangeBtn").addEventListener("click", () => {
      state.lcStart = 0;
      state.lcEnd = N - 1;
      state.lcActiveMonth = null;
      state.lcOriginMonth = null;
      state.lcShowAnn = false;
      renderCalendarModule();
      callbacks.onStateChange(false);
    });
    document.getElementById("lcApplyDatesBtn").addEventListener("click", () => {
      const norm = E.normalizeDateRange(document.getElementById("lcStartInput").value, document.getElementById("lcEndInput").value);
      state.lcStart = norm.start;
      state.lcEnd = norm.end;
      state.lcActiveMonth = null;
      state.lcOriginMonth = null;
      state.lcShowAnn = false;
      renderCalendarModule();
      renderRangeAnalyzer(norm.notes);
      callbacks.onStateChange(false);
    });
    document.querySelectorAll("#lcPresetWindows [data-win-preset]").forEach((b) => {
      b.addEventListener("click", () => {
        const [a, z] = b.dataset.winPreset.split(",");
        const norm = E.normalizeDateRange(a, z);
        state.lcStart = norm.start;
        state.lcEnd = norm.end;
        state.lcActiveMonth = a.slice(0, 7) === z.slice(0, 7) ? a.slice(0, 7) : null;
        state.lcOriginMonth = state.lcActiveMonth;
        if (state.lcActiveMonth) state.lcMobYear = state.lcActiveMonth.slice(0, 4);
        state.lcShowAnn = false;
        renderCalendarModule();
        renderRangeAnalyzer(norm.notes);
        callbacks.onStateChange(false);
      });
    });
    document.getElementById("lcRangeLegend").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rc-toggle]");
      if (!btn) return;
      const k = btn.dataset.rcToggle;
      const idx = state.lcRangeSeries.indexOf(k);
      if (idx >= 0) {
        if (state.lcRangeSeries.length > 1 && k !== state.lcStrat) state.lcRangeSeries.splice(idx, 1);
      } else {
        state.lcRangeSeries.push(k);
      }
      renderRangeAnalyzer();
      callbacks.onStateChange(false);
    });
    document.querySelector("#lcRangeTable tbody").addEventListener("click", (e) => {
      const tr = e.target.closest("[data-rc-row]");
      if (!tr) return;
      state.lcStrat = tr.dataset.rcRow;
      if (!state.lcRangeSeries.includes(state.lcStrat)) state.lcRangeSeries.unshift(state.lcStrat);
      renderCalendarModule();
      callbacks.onStateChange(false);
    });

    const lcSvg = document.getElementById("lcRangeSvg");
    let brushStart = null;
    const lcIdxFromX = (clientX) => {
      if (!lcGeo) return state.lcEnd;
      const r = lcSvg.getBoundingClientRect();
      const rx = ((clientX - r.left) / r.width) * lcGeo.W;
      const rel = Math.round(Math.max(0, Math.min(1, (rx - lcGeo.pad.left) / lcGeo.plotW)) * lcGeo.len);
      return state.lcStart + rel;
    };
    lcSvg.addEventListener("pointerdown", (e) => {
      if (!lcGeo || lcGeo.len < 2) return;
      brushStart = lcIdxFromX(e.clientX);
      lcSvg.setPointerCapture(e.pointerId);
    });
    lcSvg.addEventListener("pointermove", (e) => {
      if (!lcGeo) return;
      const cur = lcIdxFromX(e.clientX);
      updateRangeCursor(cur);
      if (brushStart !== null) {
        const x1 = lcGeo.xOf(Math.min(brushStart, cur) - state.lcStart);
        const x2 = lcGeo.xOf(Math.max(brushStart, cur) - state.lcStart);
        lcGeo.brushRect.setAttribute("x", x1.toFixed(1));
        lcGeo.brushRect.setAttribute("width", Math.max(2, x2 - x1).toFixed(1));
        lcGeo.brushRect.setAttribute("display", "");
      }
    });
    lcSvg.addEventListener("keydown", (e) => {
      if (!lcGeo) return;
      const step = e.shiftKey ? 5 : 1;
      const cur = state.lcRangeCursor !== null ? state.lcRangeCursor : state.lcEnd;
      if (e.key === "ArrowLeft") { e.preventDefault(); updateRangeCursor(cur - step); }
      else if (e.key === "ArrowRight") { e.preventDefault(); updateRangeCursor(cur + step); }
      else if (e.key === "Home") { e.preventDefault(); updateRangeCursor(state.lcStart); }
      else if (e.key === "End") { e.preventDefault(); updateRangeCursor(state.lcEnd); }
    });
    lcSvg.addEventListener("pointerup", (e) => {
      if (brushStart === null) return;
      const end = lcIdxFromX(e.clientX);
      if (lcGeo) lcGeo.brushRect.setAttribute("display", "none");
      const a = Math.min(brushStart, end), b = Math.max(brushStart, end);
      brushStart = null;
      if (b - a >= 2) {
        state.lcStart = a;
        state.lcEnd = b;
        state.lcActiveMonth = null;
        renderCalendarModule();
        callbacks.onStateChange(false);
      }
    });

    // ---- MODULE 3 EVENTS (HOLDINGS, 2D/3D SPACE & FACTOR LAB — FULL URL SYNC!) ----
    document.querySelectorAll("#lhSubTabPills [data-htab]").forEach((b) => {
      b.addEventListener("click", () => { state.lhSubTab = b.dataset.htab; renderHoldingsModule(); callbacks.onStateChange(true); });
    });
    document.querySelectorAll("#lhDimPills [data-dim]").forEach((b) => {
      b.addEventListener("click", () => { state.lhDim = b.dataset.dim; renderHoldingsModule(); callbacks.onStateChange(false); });
    });
    let hqTimer = null;
    document.getElementById("lhSearchInput").addEventListener("input", (e) => {
      state.lhSearch = e.target.value;
      renderHoldingsModule();
      clearTimeout(hqTimer);
      hqTimer = setTimeout(() => callbacks.onStateChange(false), 260);
    });
    document.getElementById("lhIndFilter").addEventListener("change", (e) => { state.lhInd = e.target.value; renderHoldingsModule(); callbacks.onStateChange(false); });
    document.getElementById("lhMemberFilter").addEventListener("change", (e) => { state.lhMember = e.target.value; renderHoldingsModule(); callbacks.onStateChange(false); });
    document.getElementById("lhSortSelect").addEventListener("change", (e) => { state.lhSort = e.target.value; renderHoldingsModule(); callbacks.onStateChange(false); });

    const selectStock = (code, triggerEl = null) => {
      state.lhLastFocusEl = triggerEl || document.activeElement;
      state.lhSelectedCode = code;
      renderHoldingsModule();
      callbacks.onStateChange(false);
      const row = document.querySelector(`#lhHoldTable tr[data-stock-code="${code}"]`);
      if (row) row.scrollIntoView({ block: "nearest", behavior: "auto" });
    };
    document.querySelector("#lhHoldTable tbody").addEventListener("click", (e) => {
      const tr = e.target.closest("[data-stock-code]");
      if (tr) selectStock(tr.dataset.stockCode, tr);
    });
    document.getElementById("lh2dSvg").addEventListener("click", (e) => {
      const c = e.target.closest("[data-pt-code]");
      if (c) selectStock(c.dataset.ptCode, c);
    });
    document.querySelectorAll("[data-pick-stock]").forEach((b) => {
      b.addEventListener("click", (e) => {
        state.lhSearch = ""; state.lhInd = "all"; state.lhMember = "all";
        selectStock(b.dataset.pickStock, e.currentTarget);
      });
    });
    document.getElementById("lhInspCloseBtn").addEventListener("click", () => {
      state.lhSelectedCode = null;
      renderHoldingsModule();
      callbacks.onStateChange(false);
      if (state.lhLastFocusEl && typeof state.lhLastFocusEl.focus === "function") state.lhLastFocusEl.focus();
    });

    const c3d = document.getElementById("lh3dCanvas");
    let drag3 = null;
    c3d.addEventListener("pointerdown", (e) => {
      drag3 = { x: e.clientX, y: e.clientY, yaw: cam3d.yaw, tilt: cam3d.tilt, moved: false };
      c3d.setPointerCapture(e.pointerId);
    });
    c3d.addEventListener("pointermove", (e) => {
      if (!drag3) return;
      const dx = e.clientX - drag3.x, dy = e.clientY - drag3.y;
      if (Math.hypot(dx, dy) > 4) drag3.moved = true;
      cam3d.yaw = drag3.yaw + dx * 0.01;
      cam3d.tilt = Math.max(-1.25, Math.min(1.35, drag3.tilt + dy * 0.01));
      drawFactor3D();
    });
    c3d.addEventListener("pointerup", (e) => {
      if (!drag3) return;
      const wasClick = !drag3.moved;
      drag3 = null;
      if (wasClick) {
        const r = c3d.getBoundingClientRect();
        const mx = e.clientX - r.left, my = e.clientY - r.top;
        let best = null, bestD = 16;
        cam3d.projected.forEach(({ s, p }) => {
          const d = Math.hypot(p.x - mx, p.y - my);
          if (d < bestD) { bestD = d; best = s; }
        });
        if (best) selectStock(best.code, c3d);
      }
    });
    document.querySelectorAll("[data-cam]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.cam === "default") { cam3d.yaw = 0.45; cam3d.tilt = 0.42; }
        else if (b.dataset.cam === "top") { cam3d.yaw = 0.01; cam3d.tilt = 1.48; }
        else { cam3d.yaw = 0.785; cam3d.tilt = 0.06; }
        drawFactor3D();
      });
    });

    document.getElementById("lhOrderFilter").addEventListener("change", (e) => {
      state.lhOrderFilter = e.target.value;
      renderXueqiuSubView();
      callbacks.onStateChange(false);
    });

    // Factor Lab events — ALL now persist cleanly to URL via replaceState!
    document.querySelectorAll("#lfPoolPills [data-fpool]").forEach((b) => {
      b.addEventListener("click", () => { state.lfPool = b.dataset.fpool; renderFactorLabSubView(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#lfStagePills [data-fstage]").forEach((b) => {
      b.addEventListener("click", () => { state.lfStage = b.dataset.fstage; renderFactorLabSubView(); callbacks.onStateChange(false); });
    });
    document.getElementById("lfAlphaSelect").addEventListener("change", (e) => {
      state.lfAlpha = Number(e.target.value);
      renderFactorLabSubView();
      callbacks.onStateChange(false);
    });
    document.getElementById("lfScatterSvg").addEventListener("click", (e) => {
      const c = e.target.closest("[data-alpha-idx]");
      if (c) {
        state.lfAlpha = Number(c.dataset.alphaIdx);
        document.getElementById("lfAlphaSelect").value = String(state.lfAlpha);
        renderFactorLabSubView();
        callbacks.onStateChange(false);
      }
    });
    document.getElementById("lfM1Switch").addEventListener("click", () => {
      state.lfM1Clean = !state.lfM1Clean;
      renderFactorLabSubView();
      callbacks.onStateChange(false);
    });
    document.getElementById("lfCorrGrid").addEventListener("click", (e) => {
      const b = e.target.closest("[data-corr-info]");
      if (b) document.getElementById("lfCorrReadout").textContent = b.dataset.corrInfo;
    });

    // ---- MODULE 4 EVENTS (EXECUTION & FEES — FULL URL SYNC!) ----
    document.querySelectorAll("#leCapPills [data-ecap]").forEach((b) => {
      b.addEventListener("click", () => { state.leCap = b.dataset.ecap; renderExecutionModule(); callbacks.onStateChange(false); });
    });
    const selectWinBox = (box) => {
      state.leWin = Number(box.dataset.leWin);
      renderExecutionModule();
      callbacks.onStateChange(false);
    };
    document.getElementById("leStressGrid").addEventListener("click", (e) => {
      const box = e.target.closest("[data-le-win]");
      if (box) selectWinBox(box);
    });
    document.getElementById("leStressGrid").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const box = e.target.closest("[data-le-win]");
      if (box) {
        e.preventDefault();
        selectWinBox(box);
      }
    });
    document.querySelectorAll("#leImpactVerPills [data-iver]").forEach((b) => {
      b.addEventListener("click", () => { state.leImpactVer = b.dataset.iver; renderExecutionModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#leImpactYPills [data-iy]").forEach((b) => {
      b.addEventListener("click", () => { state.leImpactY = b.dataset.iy; renderExecutionModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#leFeeUnivPills [data-funiv]").forEach((b) => {
      b.addEventListener("click", () => { state.leFeeUniv = b.dataset.funiv; renderExecutionModule(); callbacks.onStateChange(false); });
    });
    document.querySelector("#leFeeTable tbody").addEventListener("click", (e) => {
      const tr = e.target.closest("[data-fee-tier]");
      if (tr) { state.leFeeTier = tr.dataset.feeTier; renderFeeSection(); callbacks.onStateChange(false); }
    });

    // ---- MODULE 5 EVENTS (RISK & ATTRIBUTION — FULL URL SYNC!) ----
    document.querySelectorAll("#lrBankTabPills [data-rbtab]").forEach((b) => {
      b.addEventListener("click", () => { state.lrBankTab = b.dataset.rbtab; renderRiskModule(); callbacks.onStateChange(false); });
    });
    document.querySelectorAll("#lrOptSchemes [data-rb-extra]").forEach((b) => {
      b.addEventListener("click", () => { state.lrBankExtra = b.dataset.rbExtra; renderLabBankDecomp(); callbacks.onStateChange(false); });
    });
    document.getElementById("lrIndScopeSelect").addEventListener("change", (e) => { state.lrIndScope = e.target.value; renderLabIndTop10(); callbacks.onStateChange(false); });
    document.getElementById("lrWaterPool").addEventListener("change", (e) => { state.lrWaterPool = e.target.value; drawLabWaterfall(); callbacks.onStateChange(false); });
    document.getElementById("lrWaterModel").addEventListener("change", (e) => { state.lrWaterModel = e.target.value; drawLabWaterfall(); callbacks.onStateChange(false); });
    document.getElementById("lrFmModel").addEventListener("change", (e) => { state.lrFmModel = e.target.value; renderLabFM(); callbacks.onStateChange(false); });
    document.getElementById("lrFmHighlightM5").addEventListener("click", () => {
      state.lrFmModel = "M5";
      document.getElementById("lrFmModel").value = "M5";
      renderLabFM();
      callbacks.onStateChange(false);
    });

    // ---- MODULE 6 EVENTS (Q&A WITH IME GUARD!) ----
    let lqComposing = false;
    const lqInput = document.getElementById("lqSearchInput");
    lqInput.addEventListener("compositionstart", () => { lqComposing = true; });
    lqInput.addEventListener("compositionend", () => { lqComposing = false; state.lqQuery = lqInput.value; renderQaModule(); });
    lqInput.addEventListener("input", () => { if (!lqComposing) { state.lqQuery = lqInput.value; renderQaModule(); } });
    document.querySelectorAll("#lqQuickTags [data-q]").forEach((b) => {
      b.addEventListener("click", () => { state.lqQuery = b.dataset.q; renderQaModule(); });
    });
    document.getElementById("lqOpenSnowImgBtn").addEventListener("click", () => callbacks.onOpenLightbox());
  }

  function onResize() {
    if (document.getElementById("labStage").hidden) return;
    if (state.tab === "weighting") renderWeightingModule();
    else if (state.tab === "calendar") drawRangeChart();
    else if (state.tab === "holdings" && state.lhSubTab === "space") {
      if (state.lhDim === "2d") drawFactor2D(getFilteredStocks());
      else drawFactor3D();
    } else if (state.tab === "execution") {
      drawImpactChart();
      renderFeeSection();
    }
  }

  global.M4ResearchLab = {
    init,
    writeParams,
    loadParams,
    openWithContext,
    renderActiveTab,
    searchAllItems,
    renderEmptySuggestionsHtml,
    onResize,
    getState: () => state,
  };
})(window);
