/* ==========================================================================
   EnTech · M4 Quantitative Computation Engine (Release v3)
   Shared pure-data kernel powering both the Five-Act Presentation and the
   Research Lab quantitative terminal.
   - Strict decoding separation: diff-int/1e6 (v4.nav & v4.fee),
     gross * ratio diff-int (ledger_experiments), direct floats (indices & base fees)
   - Range rebasing (base = start > 0 ? arr[start-1] : 1), range DD vs full-history HWM DD
   - Monthly & annual calendar grouping (with explicit missing months)
   - Collision-avoidance & SVG utilities
   ========================================================================== */
(function (global) {
  "use strict";

  const DS = global.M4_RELEASE_DATA;
  if (!DS) {
    console.error("M4_RELEASE_DATA missing. Load data/release-data.js first.");
    return;
  }

  const dates = DS.dates;
  const N = dates.length;
  const ROOT252 = Math.sqrt(252);
  const seriesCache = new Map();
  const uwCache = new Map();

  // Unified visual & semantic identity across Presentation + Research Lab
  const SERIES_META = {
    iv: {
      key: "iv",
      v4Key: "IV",
      name: "M4-30 IV",
      short: "IV",
      fullName: "M4-30 IV（60日逆波动率）",
      color: "#A0442C",
      darkColor: "#E87455",
      dash: "",
      width: 2.5,
      supportsFee: true,
    },
    gmvp: {
      key: "gmvp",
      v4Key: "GMVP",
      name: "M4-30 GMVP",
      short: "GMVP",
      fullName: "M4-30 GMVP（1%–7%最小方差）",
      color: "#22577B",
      darkColor: "#62B0E0",
      dash: "7 4",
      width: 2.3,
      supportsFee: true,
    },
    tiered: {
      key: "tiered",
      v4Key: "分层",
      name: "M4-30 分层",
      short: "分层",
      fullName: "M4-30 分层（前10×4% + 后20×3%）",
      color: "#9C6B21",
      darkColor: "#E6B86A",
      dash: "8 3 2 3",
      width: 2.1,
      supportsFee: true,
    },
    ew: {
      key: "ew",
      v4Key: "等权",
      name: "M4-30 等权",
      short: "30等权",
      fullName: "M4-30 等权（30/45 缓冲）",
      color: "#3A6B52",
      darkColor: "#7AC29C",
      dash: "4 3",
      width: 2.0,
      supportsFee: true,
    },
    md: {
      key: "md",
      v4Key: "最大分散化",
      name: "M4-30 最大分散化",
      short: "最大分散化",
      fullName: "M4-30 最大分散化（1%–7%）",
      color: "#6A4E85",
      darkColor: "#B89AD6",
      dash: "2 3",
      width: 1.9,
      supportsFee: true,
    },
    m5_iv: {
      key: "m5_iv",
      v4Key: "M5_IV",
      name: "M5-50 IV",
      short: "M5-IV",
      fullName: "M5-50 逆波动率（跨模型对照）",
      color: "#B65F38",
      darkColor: "#F09B70",
      dash: "6 2",
      width: 1.9,
      supportsFee: true,
    },
    m5_ew: {
      key: "m5_ew",
      v4Key: "M5_EW",
      name: "M5-50 等权",
      short: "M5-等权",
      fullName: "M5-50 等权（跨模型对照）",
      color: "#6C7D5A",
      darkColor: "#A6BD8E",
      dash: "3 3",
      width: 1.8,
      supportsFee: true,
    },
    standard: {
      key: "standard",
      name: "M4-50 等权",
      short: "50等权",
      fullName: "M4-50 等权研究底座（50/75 缓冲）",
      color: "#4F5759",
      darkColor: "#B3BCC2",
      dash: "",
      width: 1.8,
      supportsFee: true,
    },
    hs: {
      key: "hs",
      name: "沪深 300 价格指数",
      short: "沪深300",
      fullName: "沪深 300 价格指数（000300.SH · 不含分红）",
      color: "#80878B",
      darkColor: "#9BA3AA",
      dash: "3 4",
      width: 1.6,
      supportsFee: false,
    },
    zz: {
      key: "zz",
      name: "中证 500 价格指数",
      short: "中证500",
      fullName: "中证 500 价格指数（000905.SH · 不含分红）",
      color: "#9B907F",
      darkColor: "#BFB5A4",
      dash: "2 4",
      width: 1.5,
      supportsFee: false,
    },
  };

  const FEE_LABELS = {
    net_10bp: "固定卖出千一（默认 · 未扣产品费）",
    net_histtax: "历史税率（2023-08-28 减半）",
    gross: "毛收益（零交易摩擦）",
    net_5bp: "固定卖出万五（5bp 灵敏度）",
  };

  const FEE_SHORT = {
    net_10bp: "固定卖出千一",
    net_histtax: "历史税率",
    gross: "毛收益",
    net_5bp: "卖出万五",
  };

  const STAGE_RANGES = {
    all: { key: "all", label: "全期 2023–2026.10", start: 0, end: N - 1 },
    validation: { key: "validation", label: "验证期 2023–2024", start: 0, end: dates.indexOf(DS.meta.validation_end) },
    seen: { key: "seen", label: "历史留后 2025–2026.10", start: dates.indexOf(DS.meta.seen_start), end: N - 1 },
  };

  function unpackDiff1e6(arr) {
    let acc = 0;
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      acc += arr[i];
      out[i] = acc / 1_000_000;
    }
    return out;
  }

  /**
   * Decodes 50-stock ledger series:
   * gross.n = diff-int of gross NAV / 1e6
   * net_*.n = diff-int of (net / gross) ratio / 1e6 -> net = gross * ratio
   */
  function getLedgerNav(pool, model, fee = "net_10bp") {
    const ck = `ledger::${pool}::${model}::${fee}`;
    if (seriesCache.has(ck)) return seriesCache.get(ck);
    const exp = DS.ledger_experiments[pool];
    if (!exp || !exp[model] || !exp[model][fee]) {
      return null;
    }
    const mObj = exp[model];
    const gArr = mObj.gross.n;
    let out;
    if (fee === "gross") {
      out = unpackDiff1e6(gArr);
    } else {
      const rArr = mObj[fee].n;
      let gAcc = 0;
      let rAcc = 0;
      out = new Array(gArr.length);
      for (let i = 0; i < gArr.length; i++) {
        gAcc += gArr[i];
        rAcc += rArr[i];
        out[i] = (gAcc / 1_000_000) * (rAcc / 1_000_000);
      }
    }
    seriesCache.set(ck, out);
    return out;
  }

  /**
   * Unified NAV resolver for all primary & comparison series.
   */
  function getSeries(key, fee = "net_10bp") {
    const ck = `series::${key}::${fee}`;
    if (seriesCache.has(ck)) return seriesCache.get(ck);
    let arr = null;
    if (key === "hs" || key === "hs300") {
      arr = DS.nav_direct.hs300.slice();
    } else if (key === "zz" || key === "zz500") {
      arr = DS.nav_direct.zz500.slice();
    } else if (key === "standard" || key === "m4_50") {
      arr = fee === "net_10bp" ? DS.nav_direct.m4_50.slice() : getLedgerNav("hs300_clean", "M4", fee);
    } else {
      const meta = SERIES_META[key];
      const v4Key = meta && meta.v4Key ? meta.v4Key : key;
      if (DS.v4_nav_diff_1e6[v4Key] && DS.v4_nav_diff_1e6[v4Key][fee]) {
        arr = unpackDiff1e6(DS.v4_nav_diff_1e6[v4Key][fee]);
      }
    }
    if (!arr) return null;
    seriesCache.set(ck, arr);
    return arr;
  }

  /**
   * Decodes product fee-net NAV series:
   * - iv_30 (v4.fee): diff-int / 1e6
   * - base_50 (fees): direct floats
   */
  function getFeeNav(universe, tier) {
    const ck = `fee::${universe}::${tier}`;
    if (seriesCache.has(ck)) return seriesCache.get(ck);
    const rec = DS.fees[universe] && DS.fees[universe][tier];
    if (!rec || !rec.nav) return null;
    const out = universe === "iv_30" ? unpackDiff1e6(rec.nav) : rec.nav.slice();
    seriesCache.set(ck, out);
    return out;
  }

  function computeUnderwater(nav, cacheKey = null) {
    if (cacheKey && uwCache.has(cacheKey)) return uwCache.get(cacheKey);
    let peak = 1.0;
    let peakIdx = -1;
    let maxDD = 0;
    let mddPeakIdx = -1;
    let mddTroughIdx = -1;
    let minNav = nav[0];
    let minNavIdx = 0;

    const dd = new Array(nav.length);
    const runPeakVal = new Array(nav.length);
    const runPeakIdx = new Array(nav.length);
    const runPeakDate = new Array(nav.length);

    for (let i = 0; i < nav.length; i++) {
      const v = nav[i];
      if (v < minNav) {
        minNav = v;
        minNavIdx = i;
      }
      if (v > peak) {
        peak = v;
        peakIdx = i;
      }
      const curDD = v / peak - 1;
      dd[i] = curDD;
      runPeakVal[i] = peak;
      runPeakIdx[i] = peakIdx;
      runPeakDate[i] = peakIdx >= 0 ? dates[peakIdx] : `${dates[0]} 起算`;

      if (curDD < maxDD) {
        maxDD = curDD;
        mddPeakIdx = peakIdx;
        mddTroughIdx = i;
      }
    }

    const peakNav = mddPeakIdx >= 0 ? nav[mddPeakIdx] : 1.0;
    const res = {
      dd,
      runPeakVal,
      runPeakIdx,
      runPeakDate,
      maxDD,
      peakIdx: mddPeakIdx,
      troughIdx: mddTroughIdx,
      peakDate: mddPeakIdx >= 0 ? dates[mddPeakIdx] : dates[0],
      peakNav,
      troughDate: dates[mddTroughIdx],
      troughNav: nav[mddTroughIdx],
      minNav,
      minNavDate: dates[minNavIdx],
      terminalNav: nav[nav.length - 1],
      terminalDD: nav[nav.length - 1] / peakNav - 1,
    };
    if (cacheKey) uwCache.set(cacheKey, res);
    return res;
  }

  function rebaseSlice(nav, start, end) {
    const divisor = start > 0 ? nav[start - 1] : 1.0;
    const out = new Array(end - start + 1);
    for (let i = start; i <= end; i++) {
      out[i - start] = nav[i] / divisor;
    }
    return out;
  }

  /**
   * Computes exact arbitrary-range quantitative metrics:
   * - base = start > 0 ? nav[start - 1] : 1.0 (includes first day's return)
   * - Range drawdown separated from full-history peak drawdown at end date
   * - Short-window guard: n < 2 -> null vol/sharpe; n < 20 -> null annualization
   */
  function computeRangeStats(nav, start, end, benchNav = null, uwPrecomputed = null) {
    const s = Math.max(0, Math.min(N - 1, start));
    const e = Math.max(s, Math.min(N - 1, end));
    const n = e - s + 1;
    const divisor = s > 0 ? nav[s - 1] : 1.0;
    const rebasedEnd = nav[e] / divisor;
    const cum = rebasedEnd - 1.0;

    let high = divisor;
    let rangePeakIdx = s - 1;
    let rangeTroughIdx = s;
    let runningPeakIdx = s - 1;
    let rangeDD = 0;
    let wins = 0;
    let mean = 0;
    let m2 = 0;

    let bMean = 0;
    let bM2 = 0;

    for (let i = s; i <= e; i++) {
      const prev = i > 0 ? nav[i - 1] : 1.0;
      const r = nav[i] / prev - 1.0;
      const count = i - s + 1;
      const delta = r - mean;
      mean += delta / count;
      m2 += delta * (r - mean);
      if (r > 0) wins++;

      if (nav[i] > high) {
        high = nav[i];
        runningPeakIdx = i;
      }
      const d = nav[i] / high - 1.0;
      if (d < rangeDD) {
        rangeDD = d;
        rangePeakIdx = runningPeakIdx;
        rangeTroughIdx = i;
      }

      if (benchNav) {
        const bPrev = i > 0 ? benchNav[i - 1] : 1.0;
        const br = benchNav[i] / bPrev - 1.0;
        const active = r - br;
        const bd = active - bMean;
        bMean += bd / count;
        bM2 += bd * (active - bMean);
      }
    }

    const sigma = n > 1 ? Math.sqrt(Math.max(0, m2) / (n - 1)) : null;
    const vol = sigma === null ? null : sigma * ROOT252;
    const sharpe = sigma && sigma > 0 ? (mean / sigma) * ROOT252 : null;
    const annRaw = n >= 2 && rebasedEnd > 0 ? Math.expm1((Math.log1p(cum) * 252) / n) : null;
    const ann = n >= 20 ? annRaw : null;

    const uw = uwPrecomputed || computeUnderwater(nav);
    const histDDAtEnd = uw.dd[e];
    const histPeakDateAtEnd = uw.runPeakDate[e];
    const histPeakValAtEnd = uw.runPeakVal[e];

    let rel = null;
    if (benchNav) {
      const bDiv = s > 0 ? benchNav[s - 1] : 1.0;
      const bCum = benchNav[e] / bDiv - 1.0;
      const bSigma = n > 1 ? Math.sqrt(Math.max(0, bM2) / (n - 1)) : null;
      rel = {
        benchCum: bCum,
        excess: cum - bCum,
        te: bSigma === null ? null : bSigma * ROOT252,
        ir: bSigma && bSigma > 0 ? (bMean / bSigma) * ROOT252 : null,
      };
    }

    return {
      start: s,
      end: e,
      startDate: dates[s],
      endDate: dates[e],
      n,
      cum,
      rebasedEnd,
      rawEnd: nav[e],
      ann,
      annRaw,
      isShortWindow: n < 60,
      vol,
      sharpe,
      winRate: wins / n,
      rangeDD,
      rangePeakDate: rangePeakIdx >= 0 ? dates[rangePeakIdx] : `${dates[0]} 起算`,
      rangeTroughDate: dates[rangeTroughIdx],
      histDDAtEnd,
      histPeakDateAtEnd,
      histPeakValAtEnd,
      rel,
    };
  }

  function computeMonth(nav, ym) {
    let s = -1;
    let e = -1;
    for (let i = 0; i < N; i++) {
      if (dates[i].startsWith(ym)) {
        if (s === -1) s = i;
        e = i;
      }
    }
    if (s === -1) return { ym, missing: true };
    const divisor = s > 0 ? nav[s - 1] : 1.0;
    const rebased = nav[e] / divisor;
    return {
      ym,
      missing: false,
      startIdx: s,
      endIdx: e,
      startDate: dates[s],
      endDate: dates[e],
      nDays: e - s + 1,
      ret: rebased - 1,
      rebasedEnd: rebased,
      rawEnd: nav[e],
    };
  }

  const MONTH_GROUPS = (() => {
    const map = new Map();
    for (let i = 0; i < N; i++) {
      const ym = dates[i].slice(0, 7);
      if (!map.has(ym)) map.set(ym, { ym, start: i, end: i });
      else map.get(ym).end = i;
    }
    return map;
  })();

  const YEAR_GROUPS = (() => {
    const map = new Map();
    for (let i = 0; i < N; i++) {
      const y = dates[i].slice(0, 4);
      if (!map.has(y)) map.set(y, { year: y, start: i, end: i });
      else map.get(y).end = i;
    }
    return map;
  })();

  function firstAtOrAfter(dateStr) {
    let lo = 0;
    let hi = N;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (dates[mid] < dateStr) lo = mid + 1;
      else hi = mid;
    }
    return Math.min(lo, N - 1);
  }

  function lastAtOrBefore(dateStr) {
    const i = firstAtOrAfter(dateStr);
    return dates[i] > dateStr ? Math.max(0, i - 1) : i;
  }

  function findDateIndex(dateStr) {
    return dates.indexOf(dateStr);
  }

  /**
   * Resolves arbitrary user start/end date strings (handling non-trading days,
   * out-of-bounds, reversed order, and single-day ranges) with explicit notices.
   */
  function normalizeDateRange(rawStart, rawEnd) {
    const notes = [];
    let sStr = rawStart || dates[0];
    let eStr = rawEnd || dates[N - 1];
    if (sStr > eStr) {
      [sStr, eStr] = [eStr, sStr];
      notes.push("起始日晚于结束日，已自动对调");
    }
    if (sStr < dates[0]) {
      sStr = dates[0];
      notes.push(`早于样本起点，已对齐至 ${dates[0]}`);
    }
    if (eStr > dates[N - 1]) {
      eStr = dates[N - 1];
      notes.push(`晚于样本终点，已对齐至 ${dates[N - 1]}`);
    }
    const sIdx = firstAtOrAfter(sStr);
    let eIdx = lastAtOrBefore(eStr);
    if (eIdx < sIdx) {
      eIdx = sIdx;
      notes.push(`所选区间内无完整交易日跨度，已对齐至最近交易日 ${dates[sIdx]}`);
    } else {
      if (dates[sIdx] !== sStr) notes.push(`起点 ${sStr} 非交易日，顺延至 ${dates[sIdx]}`);
      if (dates[eIdx] !== eStr) notes.push(`终点 ${eStr} 非交易日，回退至 ${dates[eIdx]}`);
    }
    return { start: sIdx, end: eIdx, startDate: dates[sIdx], endDate: dates[eIdx], notes };
  }

  function fmtPct(val, digits = 2, signed = true) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    const pct = val * 100;
    const abs = Math.abs(pct).toFixed(digits);
    if (Math.abs(pct) < 1e-9) return `0.${"0".repeat(digits)}%`;
    if (pct < 0) return `−${abs}%`;
    return signed ? `+${abs}%` : `${abs}%`;
  }

  function fmtPP(valPP, digits = 2, signed = true) {
    if (valPP === null || valPP === undefined || Number.isNaN(valPP)) return "—";
    const abs = Math.abs(valPP).toFixed(digits);
    if (Math.abs(valPP) < 1e-9) return `0.${"0".repeat(digits)} pp`;
    if (valPP < 0) return `−${abs} pp`;
    return signed ? `+${abs} pp` : `${abs} pp`;
  }

  function fmtNav(val, digits = 4) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    return val.toFixed(digits);
  }

  function fmtNum(val, digits = 2) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    return val.toFixed(digits);
  }

  function esc(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function avoidOverlap(items, minGap = 20, minY = 14, maxY = 380) {
    const list = items.map((d) => ({ ...d, labelY: d.y })).sort((a, b) => a.labelY - b.labelY);
    for (let it = 0; it < 16; it++) {
      let moved = false;
      for (let i = 1; i < list.length; i++) {
        const gap = list[i].labelY - list[i - 1].labelY;
        if (gap < minGap) {
          const push = (minGap - gap) / 2 + 0.5;
          list[i - 1].labelY -= push;
          list[i].labelY += push;
          moved = true;
        }
      }
      for (let i = 0; i < list.length; i++) {
        if (list[i].labelY < minY) list[i].labelY = minY;
        if (list[i].labelY > maxY) list[i].labelY = maxY;
      }
      if (!moved) break;
    }
    return list;
  }

  function svgEl(tag, attrs = {}, text = null) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined) el.setAttribute(k, String(v));
    }
    if (text !== null) el.textContent = text;
    return el;
  }

  function brandSVG() {
    return `<svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.5 19.5L10.2 4.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M11.2 19.5L15.9 4.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M16.9 19.5L19.6 10.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/>
    </svg>`;
  }

  global.M4Engine = {
    DS,
    dates,
    N,
    SERIES_META,
    FEE_LABELS,
    FEE_SHORT,
    STAGE_RANGES,
    MONTH_GROUPS,
    YEAR_GROUPS,
    unpackDiff1e6,
    getLedgerNav,
    getSeries,
    getFeeNav,
    computeUnderwater,
    rebaseSlice,
    computeRangeStats,
    computeMonth,
    firstAtOrAfter,
    lastAtOrBefore,
    findDateIndex,
    normalizeDateRange,
    fmtPct,
    fmtPP,
    fmtNav,
    fmtNum,
    esc,
    avoidOverlap,
    svgEl,
    brandSVG,
  };
})(window);
