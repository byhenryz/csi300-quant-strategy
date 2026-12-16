/* ==========================================================================
   EnTech · M4 Round 9 Unified 3-Mode Application Shell (app-v9.js)
   - Default mode: story (Editorial Scrollytelling Research Feature)
   - Backward compatible: #mode=pres & #mode=lab
   - Explicit TOC/chapter clicks update URL hash cleanly (sec + dstop) via
     replaceState; passive scroll NEVER writes browser history!
   - Isolated session snapshots (m4StoryCtx vs m4PresCtx) with clean share URLs
   ========================================================================== */
(function () {
  "use strict";

  const E = window.M4Engine;
  const DS = E.DS;
  const Story = window.M4Story;
  const Pres = window.M4Presentation;
  const Lab = window.M4ResearchLab;

  document.getElementById("brandMark").innerHTML = E.brandSVG();

  const SNAP_VERSION = 1;
  const PRES_STORAGE_PREFIX = "entech_m4_pres_ctx_v1_";
  const STORY_STORAGE_PREFIX = "entech_m4_story_v9_ctx_v1_";

  let currentMode = "story";
  let storyCtx = null;
  let presCtx = null;
  let labOrigin = null;
  let crossActSnap = null;

  let tocOpen = false;
  let drawerOpen = false;
  let qaModalOpen = false;
  let lightboxOpen = false;
  let lastTriggerEl = null;
  let toastTimer = null;

  function showToast(text, duration = 3400) {
    const el = document.getElementById("appToast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, duration);
  }

  function isValidPresSnap(obj) {
    return obj && typeof obj === "object" && typeof obj.act === "number" && obj.act >= 1 && obj.act <= 5;
  }
  function isValidStorySnap(obj) {
    return obj && typeof obj === "object" && typeof obj.section === "string";
  }

  function saveCtx(prefix, ctx) {
    if (!ctx || !ctx.sid) return;
    try { sessionStorage.setItem(prefix + ctx.sid, JSON.stringify(ctx)); } catch (_) {}
  }
  function loadCtx(prefix, sid, validator) {
    if (!sid) return null;
    try {
      const raw = sessionStorage.getItem(prefix + sid);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.v === SNAP_VERSION && validator(parsed.snap)) return parsed;
    } catch (_) {}
    return null;
  }

  function clearPresCtx() {
    if (presCtx && presCtx.sid) {
      try { sessionStorage.removeItem(PRES_STORAGE_PREFIX + presCtx.sid); } catch (_) {}
    }
    presCtx = null;
  }
  function clearStoryCtx() {
    if (storyCtx && storyCtx.sid) {
      try { sessionStorage.removeItem(STORY_STORAGE_PREFIX + storyCtx.sid); } catch (_) {}
    }
    storyCtx = null;
  }

  function capturePresentationSnapshot() {
    const snap = Pres.snapshot();
    const sid = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    presCtx = { v: SNAP_VERSION, sid, snap };
    saveCtx(PRES_STORAGE_PREFIX, presCtx);
  }

  function captureStorySnapshot() {
    const snap = Story.snapshot();
    const sid = `s9_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    storyCtx = { v: SNAP_VERSION, sid, snap };
    saveCtx(STORY_STORAGE_PREFIX, storyCtx);
    // Stamp current Story history entry so native Browser Back restores exact scrollY & state
    try {
      const curState = history.state && typeof history.state === "object" ? history.state : {};
      history.replaceState({ ...curState, m4StoryEntrySnap: snap }, "", window.location.href);
    } catch (_) {}
  }

  function hydrateSnapshotsFromHistoryState() {
    const hs = history.state;
    if (!hs || typeof hs !== "object") {
      storyCtx = null;
      presCtx = null;
      labOrigin = null;
      crossActSnap = null;
      return;
    }
    if (hs.m4StoryCtx && hs.m4StoryCtx.v === SNAP_VERSION && isValidStorySnap(hs.m4StoryCtx.snap)) {
      storyCtx = hs.m4StoryCtx;
    } else if (hs.m4StorySid) {
      storyCtx = loadCtx(STORY_STORAGE_PREFIX, hs.m4StorySid, isValidStorySnap);
    } else {
      storyCtx = null;
    }

    if (hs.m4PresCtx && hs.m4PresCtx.v === SNAP_VERSION && isValidPresSnap(hs.m4PresCtx.snap)) {
      presCtx = hs.m4PresCtx;
    } else if (hs.m4PresSid) {
      presCtx = loadCtx(PRES_STORAGE_PREFIX, hs.m4PresSid, isValidPresSnap);
    } else {
      presCtx = null;
    }

    labOrigin = hs.m4LabOrigin === "story" || hs.m4LabOrigin === "pres" ? hs.m4LabOrigin : null;
    crossActSnap = hs.m4CrossAct && isValidPresSnap(hs.m4CrossAct) ? hs.m4CrossAct : null;
  }

  function buildHistoryState() {
    const st = {};
    if (storyCtx && currentMode !== "story") {
      st.m4StoryCtx = storyCtx;
      st.m4StorySid = storyCtx.sid;
    }
    if (currentMode === "lab") {
      if (labOrigin) st.m4LabOrigin = labOrigin;
      if (presCtx) {
        st.m4PresCtx = presCtx;
        st.m4PresSid = presCtx.sid;
      }
    }
    if (currentMode === "pres" && crossActSnap) {
      st.m4CrossAct = crossActSnap;
    }
    return st;
  }

  function encodeHash() {
    const p = new URLSearchParams();
    if (currentMode === "story") {
      Story.writeParams(p);
      const qs = p.toString();
      return qs ? `#mode=story&${qs}` : "";
    }
    p.set("mode", currentMode);
    if (currentMode === "pres") Pres.writeParams(p);
    else Lab.writeParams(p);
    return `#${p.toString()}`;
  }

  function syncURL(push = false) {
    const hash = encodeHash();
    const hState = buildHistoryState();
    const targetUrl = hash || window.location.pathname + window.location.search;
    try {
      if (push && window.location.hash !== hash) history.pushState(hState, "", targetUrl);
      else history.replaceState(hState, "", targetUrl);
    } catch (_) {
      if (hash && window.location.hash !== hash) window.location.hash = hash;
    }
  }

  function loadFromHash() {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) {
      currentMode = "story";
      Story.loadParams(new URLSearchParams());
      return;
    }
    if (!raw.includes("=")) {
      currentMode = "story";
      const sp = new URLSearchParams();
      const ddIdx = Story.ddStopIds.indexOf(raw);
      if (ddIdx >= 0) {
        sp.set("sec", "drawdown");
        sp.set("dstop", String(ddIdx));
      } else if (Story.CHAPTERS.some((c) => c.id === raw)) {
        sp.set("sec", raw);
      }
      Story.loadParams(sp);
      return;
    }
    const p = new URLSearchParams(raw);
    const m = p.get("mode");
    if (m === "lab") {
      currentMode = "lab";
      Lab.loadParams(p);
    } else if (m === "pres" || (!m && (p.has("act") || p.has("ex")))) {
      currentMode = "pres";
      Pres.loadParams(p);
    } else {
      currentMode = "story";
      Story.loadParams(p);
    }
  }

  function toggleToc(force) {
    tocOpen = typeof force === "boolean" ? force : !tocOpen;
    const pop = document.getElementById("storyTocPopover");
    if (pop) pop.hidden = !tocOpen;
    const bDesk = document.getElementById("storyTocMenuBtn");
    const bMob = document.getElementById("storyMobileTocBtn");
    if (bDesk) bDesk.setAttribute("aria-expanded", String(tocOpen));
    if (bMob) bMob.setAttribute("aria-expanded", String(tocOpen));
  }

  function applyModeUI() {
    const isStory = currentMode === "story";
    const isPres = currentMode === "pres";
    const isLab = currentMode === "lab";

    document.body.classList.toggle("mode-story", isStory);
    if (!isStory) document.body.classList.remove("is-story-dark");
    if (!isPres) {
      document.body.classList.remove("is-dark-act", "has-express");
      document.documentElement.classList.remove("is-dark-act");
    }

    document.getElementById("storyStage").hidden = !isStory;
    document.getElementById("presStage").hidden = !isPres;
    document.getElementById("labStage").hidden = !isLab;

    const progEl = document.getElementById("storyProgress");
    if (progEl) progEl.hidden = !isStory;

    document.getElementById("modeSwitch").hidden = isStory;
    if (!isStory) {
      document.getElementById("modeStoryBtn").classList.toggle("is-active", false);
      document.getElementById("modePresBtn").classList.toggle("is-active", isPres);
      document.getElementById("modePresBtn").setAttribute("aria-selected", String(isPres));
      document.getElementById("modeLabBtn").classList.toggle("is-active", isLab);
      document.getElementById("modeLabBtn").setAttribute("aria-selected", String(isLab));
    }

    document.getElementById("storyNav").hidden = !isStory;
    if (isPres) {
      const ex = Pres.getState().express;
      document.getElementById("presNav").hidden = ex;
      document.getElementById("expressNav").hidden = !ex;
      document.getElementById("labNav").hidden = true;
    } else if (isLab) {
      document.getElementById("presNav").hidden = true;
      document.getElementById("expressNav").hidden = true;
      document.getElementById("labNav").hidden = false;
    } else {
      document.getElementById("presNav").hidden = true;
      document.getElementById("expressNav").hidden = true;
      document.getElementById("labNav").hidden = true;
    }

    document.getElementById("storyActions").hidden = !isStory;
    document.getElementById("presActions").hidden = !isPres;
    document.getElementById("labActions").hidden = !isLab;

    if (!isStory) toggleToc(false);

    const crossBtn = document.getElementById("crossActReturnBtn");
    const presReturnStoryBtn = document.getElementById("presReturnStoryBtn");
    if (isPres) {
      if (crossActSnap) {
        const fullLbl = Pres.getReturnLabel(crossActSnap);
        crossBtn.hidden = false;
        crossBtn.textContent = Pres.getShortReturnLabel(crossActSnap);
        crossBtn.title = fullLbl + "（返回追问前的讲解进度）";
        crossBtn.setAttribute("aria-label", fullLbl);
      } else {
        crossBtn.hidden = true;
      }

      if (presReturnStoryBtn) {
        if (storyCtx && isValidStorySnap(storyCtx.snap) && !crossActSnap) {
          presReturnStoryBtn.hidden = false;
          presReturnStoryBtn.textContent = window.innerWidth <= 1400 ? "← 专题" : "← 返回专题";
          presReturnStoryBtn.title = Story.getReturnLabel(storyCtx.snap, false) + "（恢复阅读位置与选择）";
        } else {
          presReturnStoryBtn.hidden = true;
        }
        const mStoryBtn = document.getElementById("modeStoryBtn");
        if (mStoryBtn) mStoryBtn.hidden = !presReturnStoryBtn.hidden;
      }
    } else if (isLab) {
      const mStoryBtn = document.getElementById("modeStoryBtn");
      if (mStoryBtn) mStoryBtn.hidden = false;
    }

    const retBtn = document.getElementById("returnPresBtn");
    if (isLab) {
      const compact = window.innerWidth <= 680;
      if (labOrigin === "story" && storyCtx && isValidStorySnap(storyCtx.snap)) {
        const fullLbl = Story.getReturnLabel(storyCtx.snap, false);
        retBtn.textContent = Story.getReturnLabel(storyCtx.snap, compact);
        retBtn.title = fullLbl + "（恢复段落、滚动位置与选择）";
        retBtn.setAttribute("aria-label", fullLbl);
      } else if (labOrigin === "pres" && presCtx && isValidPresSnap(presCtx.snap)) {
        const fullLbl = Pres.getReturnLabel(presCtx.snap);
        retBtn.textContent = Pres.getShortReturnLabel(presCtx.snap);
        retBtn.title = fullLbl + "（保留原答辩现场与进度）";
        retBtn.setAttribute("aria-label", fullLbl);
      } else if (presCtx && isValidPresSnap(presCtx.snap)) {
        const fullLbl = Pres.getReturnLabel(presCtx.snap);
        retBtn.textContent = Pres.getShortReturnLabel(presCtx.snap);
        retBtn.title = fullLbl + "（保留原答辩现场与进度）";
        retBtn.setAttribute("aria-label", fullLbl);
      } else {
        retBtn.textContent = compact ? "← 专题" : "← 研究专题";
        retBtn.title = "返回研究专题首页";
        retBtn.setAttribute("aria-label", "返回研究专题首页");
      }
    }

    Story.setActive(isStory);
  }

  function enterStory(restoreSaved = true, scrollTargetId = null) {
    closeEvidence(false);
    closeQaModal(false);
    toggleToc(false);
    crossActSnap = null;
    clearPresCtx();
    labOrigin = null;

    const saved = restoreSaved && storyCtx && isValidStorySnap(storyCtx.snap) ? storyCtx.snap : null;
    if (saved) clearStoryCtx();

    currentMode = "story";
    applyModeUI();

    if (saved) {
      Story.restoreSnapshot(saved);
    } else {
      Story.renderAllStaticAndInteractive();
      if (scrollTargetId) requestAnimationFrame(() => Story.scrollToTarget(scrollTargetId, true));
      else window.scrollTo({ top: 0, behavior: "auto" });
    }
    syncURL(true);
  }

  function enterResearchLab(ctx = {}, fromMode = currentMode) {
    closeEvidence(false);
    closeQaModal(false);
    toggleToc(false);

    if (fromMode === "story") {
      captureStorySnapshot();
      clearPresCtx();
      labOrigin = "story";
    } else if (fromMode === "pres") {
      capturePresentationSnapshot();
      labOrigin = "pres";
    }
    crossActSnap = null;
    currentMode = "lab";
    applyModeUI();
    if (!ctx.focusTarget) window.scrollTo({ top: 0, behavior: "auto" });
    Lab.openWithContext(ctx);
    syncURL(true);
  }

  function enterPresentation(overrideAct = null, saveCrossAct = false, fromStory = false) {
    closeEvidence(false);
    closeQaModal(false);
    toggleToc(false);

    if (fromStory && currentMode === "story") captureStorySnapshot();

    if (currentMode === "pres" && overrideAct && saveCrossAct) {
      const cur = Pres.getState();
      if (cur.act !== overrideAct.act || (overrideAct.act === 4 && cur.a4Sub !== overrideAct.a4Sub)) {
        crossActSnap = Pres.snapshot();
      }
    } else if (currentMode === "lab" && overrideAct && saveCrossAct && presCtx && isValidPresSnap(presCtx.snap)) {
      if (presCtx.snap.act !== overrideAct.act || (overrideAct.act === 4 && presCtx.snap.a4Sub !== overrideAct.a4Sub)) {
        crossActSnap = presCtx.snap;
      }
    } else if (!overrideAct) {
      crossActSnap = null;
    }

    currentMode = "pres";
    applyModeUI();
    if (overrideAct) {
      if (overrideAct.express) {
        const st = Pres.getState();
        const storyPick = Story.getState().pick;
        if (storyPick && !st.pick) st.pick = storyPick;
        Pres.applyExpressStep(overrideAct.expressStep || 0);
      } else {
        Pres.jumpToAct(overrideAct.act || 1, overrideAct);
      }
    } else if (presCtx && isValidPresSnap(presCtx.snap)) {
      const snapToRestore = presCtx.snap;
      clearPresCtx();
      Pres.restoreSnapshot(snapToRestore);
    } else {
      Pres.renderAll(false);
    }
    applyModeUI();
    syncURL(true);
  }

  function handleLabReturnClick() {
    if (labOrigin === "story" && storyCtx && isValidStorySnap(storyCtx.snap)) enterStory(true);
    else if (labOrigin === "pres" && presCtx && isValidPresSnap(presCtx.snap)) enterPresentation(null, false, false);
    else if (presCtx && isValidPresSnap(presCtx.snap)) enterPresentation(null, false, false);
    else enterStory(false);
  }

  // =========================================================================
  // SHARED EVIDENCE SLIDE-OVER DRAWER (Exact Round 7 Unrounded Precision)
  // =========================================================================
  function openEvidence(mode = "context", triggerEl = null) {
    drawerOpen = true;
    lastTriggerEl = triggerEl || document.activeElement;
    const pState = Pres.getState();

    const modeKey =
      mode !== "context"
        ? mode
        : currentMode === "story"
        ? "stats"
        : pState.act === 1 || pState.act === 2
        ? "stats"
        : pState.act === 3
        ? "m1"
        : pState.act === 4
        ? "months"
        : "fees";

    const titleEl = document.getElementById("sheetTitle");
    const subEl = document.getElementById("sheetSub");
    const bodyEl = document.getElementById("sheetBody");

    if (modeKey === "m1") {
      titleEl.textContent = "四因子分工、M1 缺值排查与当期缓冲实证";
      subEl.textContent = "沪深 300 池全期独立诊断 · 属 M1 基准入池工程排查（非 M4 配权贡献）";
      bodyEl.innerHTML = buildM1SheetHTML();
      wireM1Sheet(bodyEl);
    } else if (modeKey === "months") {
      titleEl.textContent = "行业口径、高水位回撤与 6/7 月跨方案对照";
      subEl.textContent = "申万一级快照最多沿用 45 个自然日，超期或缺失计入未分类";
      bodyEl.innerHTML = buildMonthsSheetHTML();
    } else if (modeKey === "fees") {
      titleEl.textContent = "容量假设、四档 HWM 费率与股息差边界";
      subEl.textContent = "全期固定口径（2023-01-09 — 2026-10-30）";
      bodyEl.innerHTML = buildFeesSheetHTML();
    } else {
      titleEl.textContent = "交易摩擦、Newey–West 检验与产品费后口径";
      subEl.textContent = "全期固定口径（固定卖出千一 vs 毛收益）· 未校正多重比较";
      bodyEl.innerHTML = buildStatsSheetHTML();
    }

    bodyEl.querySelectorAll("[data-sheet-lab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.sheetLab;
        const from = currentMode;
        if (target === "calendar-67") {
          enterResearchLab({
            tab: "calendar", strat: "iv", basis: "abs",
            start: "2026-06-01", end: "2026-07-31",
            series: ["iv", "gmvp", "tiered", "hs"], focusTarget: "lcRangeSection",
          }, from);
        } else if (target === "execution") {
          const ps = Pres.getState();
          enterResearchLab({ tab: "execution", cap: ps.cap, win: ps.win, focusTarget: "leStressCard" }, from);
        } else {
          enterResearchLab({ tab: target }, from);
        }
      });
    });

    document.getElementById("evidenceBackdrop").hidden = false;
    document.getElementById("evidenceSheet").focus();
  }

  function closeEvidence(restoreFocus = true) {
    if (!drawerOpen) return;
    drawerOpen = false;
    document.getElementById("evidenceBackdrop").hidden = true;
    if (restoreFocus && lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      const target = lastTriggerEl;
      requestAnimationFrame(() => target.focus());
    }
  }

  function buildStatsSheetHTML() {
    const ivG = DS.perf.IV.gross.all, gmG = DS.perf.GMVP.gross.all;
    const ivN = DS.perf.IV.net_10bp.all, gmN = DS.perf.GMVP.net_10bp.all;
    const annDiffPP = (gmN.ann - ivN.ann) * 100;
    const ddDiffSignedPP = (gmN.dd - ivN.dd) * 100;
    const navIV = 1 + ivN.cum, navGM = 1 + gmN.cum, navDiff = navGM - navIV;
    const nwGM = DS.tests.find((t) => t.group === "M4-30" && t.exp === "GMVP" && t.ctrl === "IV");
    const nwTier = DS.tests.find((t) => t.group === "M4-30" && t.exp === "IV" && t.ctrl === "分层");
    const nwM5 = DS.tests.find((t) => t.group === "M5-50");
    return `
      <div class="sheet-section">
        <h3>一 · 未舍入原值复算明细（回测全期 2023-01-09 — 2026-10-30，921 交易日）</h3>
        <p>页面展示两位小数；所有差值均先按归档原始小数相减、换算单位后再四舍五入（数据来源：<code>dataset.v4.perf</code> · 固定卖出千一 <code>net_10bp.all</code>）：</p>
        <div class="table-scroll">
        <table class="sheet-table is-prec num">
          <thead><tr><th style="width:28%">全期指标</th><th>原始精度复算式（GMVP − IV）</th><th style="width:20%">页面展示</th></tr></thead>
          <tbody>
            <tr><td>全期净几何年化</td><td>${(gmN.ann * 100).toFixed(6)}% − ${(ivN.ann * 100).toFixed(6)}%<br>≈ +${annDiffPP.toFixed(6)} pp</td><td><strong>高约 ${annDiffPP.toFixed(2)} pp</strong></td></tr>
            <tr><td>高水位最大回撤<small>带符号 GMVP − IV，正值表示较浅</small></td><td>(−${(Math.abs(gmN.dd) * 100).toFixed(6)}%) − (−${(Math.abs(ivN.dd) * 100).toFixed(6)}%)<br>≈ +${ddDiffSignedPP.toFixed(6)} pp</td><td><strong>浅约 ${ddDiffSignedPP.toFixed(2)} pp</strong></td></tr>
            <tr><td>期末单位净值<small>2026-10-30</small></td><td>${navGM.toFixed(6)} − ${navIV.toFixed(6)}<br>≈ +${navDiff.toFixed(6)}</td><td><strong>+${navDiff.toFixed(4)}</strong></td></tr>
          </tbody>
        </table>
        </div>
      </div>
      <div class="sheet-section">
        <h3>二 · 交易摩擦对照（毛收益 vs 固定卖出千一）</h3>
        <table class="sheet-table num">
          <thead><tr><th>全期净几何年化</th><th>IV（3.85% 换手）</th><th>GMVP（10.05% 换手）</th><th>GMVP − IV</th></tr></thead>
          <tbody>
            <tr><td>毛收益（零成本）</td><td>${E.fmtPct(ivG.ann)}</td><td>${E.fmtPct(gmG.ann)}</td><td>${E.fmtPP((gmG.ann - ivG.ann) * 100)}</td></tr>
            <tr><td>固定卖出千一净收益</td><td>${E.fmtPct(ivN.ann)}</td><td>${E.fmtPct(gmN.ann)}</td><td>${E.fmtPP(annDiffPP)}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="sheet-section">
        <h3>三 · 5 阶 Newey–West 检验（对象：年化净对数收益差 · 未校正多重比较）</h3>
        <table class="sheet-table num">
          <thead><tr><th>对照组合</th><th>年化净对数差</th><th>95% 区间</th><th>p 值</th></tr></thead>
          <tbody>
            <tr><td>GMVP 对 IV（M4-30）</td><td>${E.fmtPP(nwGM.ann_log_diff * 100)}</td><td>[−2.46, +3.55] pp</td><td>${nwGM.p_value.toFixed(3)}</td></tr>
            <tr><td>IV 对 分层（M4-30）</td><td>${E.fmtPP(nwTier.ann_log_diff * 100)}</td><td>[+0.29, +2.44] pp</td><td>${nwTier.p_value.toFixed(3)}</td></tr>
            <tr><td>M5-50 IV 对 等权</td><td>${E.fmtPP(nwM5.ann_log_diff * 100)}</td><td>[+0.09, +3.22] pp</td><td>${nwM5.p_value.toFixed(3)}</td></tr>
          </tbody>
        </table>
        <p><strong>口径区分：</strong>全期净几何年化差约 +0.65 个百分点；Newey–West 检验对应年化净对数收益差约 +0.54 个百分点（95% 区间包含 0，p = 0.722，现有证据不足以确认差异，亦不可据此断言二者等效）。</p>
      </div>
      <div class="sheet-section">
        <h3>四 · 费后到手与股息差提示</h3>
        <p>机构 C 档（0.75% 固定费 + 15% 超额年度高水位计提）下，M4-30 IV 费后几何年化 <strong class="num">${E.fmtPct(DS.fees.iv_30.C.annual)}</strong>（IR ${DS.fees.iv_30.C.ir.toFixed(2)}）。基准 000300.SH 为不含分红价格指数，情景股息差约 10–12 pp，实际契约须切全收益指数 H00300.CSI。</p>
        <button type="button" class="primary-cta is-compact" data-sheet-lab="weighting">在研究终端打开多成本配权回测 →</button>
      </div>
    `;
  }

  function buildM1SheetHTML() {
    const ex = DS.experiment_m1;
    const m1Clean = Pres.getState().m1Clean;
    const rb = DS.holdings.rebalance_summary;
    const rbRows = rb.buffer_retained
      .map((r) => `<tr><td>${r.name}（${r.code}）</td><td>全池第 ${r.full_universe_rank}</td><td>50表第 ${r.rank_within_50}</td><td>${E.fmtPct(r.iv_target_weight, 2, false)}</td></tr>`)
      .join("");
    return `
      <div class="sheet-section">
        <h3>一 · 四因子等权打分层（25% × 4 仅决定排序）</h3>
        <p>BP 25%（不中性化）、EP 25%（剔除亏损）、LowVol60 25%（行业市值中性）、LowTurn20 25%（行业市值中性）。</p>
        <p><strong>跨池底座全期归档（2023-01-09 — 2026-10-30，921 交易日，固定卖出千一）：</strong>同一四因子 50 股等权底座在中证 500 全期几何年化 <strong class="num">${E.fmtPct(DS.base_metrics.zz.M4.ann_geom)}</strong>（来源：<code>base_metrics.zz.M4</code>），居中证 500 底座 8 个模型第 1。</p>
      </div>
      <div class="sheet-section">
        <h3>二 · M1 解除 Alpha015 缺值约束排查（沪深 300 全期独立归档）</h3>
        <p>早期共同池强制要求候选股具备 Alpha015，导致 ${ex.exits.toLocaleString()} 次退出中有 <strong>${ex.missing.toLocaleString()} 次（95.1%）</strong>仅因缺值被动卖出。属 M1 基准工程排查，非 M4 配权贡献。</p>
        <button type="button" class="m1-switch-bar" id="sheetM1Switch" aria-pressed="${m1Clean}">
          <span class="m1-track"><span class="m1-thumb"></span></span>
          <span id="sheetM1Label">${m1Clean ? "已解除 Alpha015 缺值约束（干净池）" : "原共同池（强制要求 Alpha015 非空）"}</span>
        </button>
        <div class="m1-compare-grid num">
          <div class="m1-box"><span class="m1-box-k">M1 平均单边换手</span><span class="m1-box-before">原约束 ${E.fmtPct(ex.turn[0], 2, false)}</span><span class="m1-box-now" id="sheetM1Turn">${E.fmtPct(m1Clean ? ex.turn[1] : ex.turn[0], 2, false)}</span></div>
          <div class="m1-box"><span class="m1-box-k">有效股票池中位数</span><span class="m1-box-before">原约束 ${ex.stocks[0]} 股</span><span class="m1-box-now" id="sheetM1Stocks">${m1Clean ? ex.stocks[1] : ex.stocks[0]} 股</span></div>
        </div>
      </div>
      <div class="sheet-section">
        <h3>三 · 当期两只缓冲保留实证（信号日 ${rb.signal_date}，执行日 ${rb.execution_date}）</h3>
        <table class="sheet-table num">
          <thead><tr><th>股票</th><th>全池名次</th><th>50表序号</th><th>IV目标权重</th></tr></thead>
          <tbody>${rbRows}</tbody>
        </table>
        <p>全池名次基于当日 284 只有效评分排序，IV 目标权重按日期与代码匹配（保留 29 只 + 新补中国人保全池第 25 名）。</p>
        <button type="button" class="primary-cta is-compact" data-sheet-lab="holdings">在研究终端打开 50 股持仓与因子空间 →</button>
      </div>
    `;
  }

  function wireM1Sheet(container) {
    const btn = container.querySelector("#sheetM1Switch");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const pSt = Pres.getState();
      pSt.m1Clean = !pSt.m1Clean;
      const ex = DS.experiment_m1;
      btn.setAttribute("aria-pressed", String(pSt.m1Clean));
      container.querySelector("#sheetM1Label").textContent = pSt.m1Clean ? "已解除 Alpha015 缺值约束（干净池）" : "原共同池（强制要求 Alpha015 非空）";
      container.querySelector("#sheetM1Turn").textContent = E.fmtPct(pSt.m1Clean ? ex.turn[1] : ex.turn[0], 2, false);
      container.querySelector("#sheetM1Stocks").textContent = `${pSt.m1Clean ? ex.stocks[1] : ex.stocks[0]} 股`;
    });
  }

  function buildMonthsSheetHTML() {
    const list = [
      { name: "M4-30 IV", nav: E.getSeries("iv", "net_10bp") },
      { name: "M4-30 分层", nav: E.getSeries("tiered", "net_10bp") },
      { name: "M4-30 GMVP", nav: E.getSeries("gmvp", "net_10bp") },
      { name: "沪深 300 价格指数", nav: E.getSeries("hs", "net_10bp") },
    ];
    const tbl = (ym, title) => {
      const rows = list.map((s) => {
        const m = E.computeMonth(s.nav, ym);
        return `<tr><td>${s.name}</td><td>${E.fmtPct(m.ret)}</td><td>${E.fmtNav(m.rebasedEnd, 4)}</td></tr>`;
      }).join("");
      return `<h3>${title}</h3><table class="sheet-table num"><thead><tr><th>组合 / 指数</th><th>当月涨跌</th><th>月末定基净值</th></tr></thead><tbody>${rows}</tbody></table>`;
    };
    return `
      <div class="sheet-section"><h3>一 · 行业快照口径与未设上限说明</h3><p>申万一级行业快照最多沿用 45 个自然日，超期或缺失计入未分类；35% 单一行业上限仅为拟议条款，当前历史回测均为未设行业上限的组合。</p></div>
      <div class="sheet-section"><h3>二 · 高水位最大回撤 vs 0.85 预警线</h3><p>高水位最大回撤 −15.23% 发生在净值 1.8861（2025-08-25）回落至 1.5989（2026-06-30）期间；全期最低绝对单位净值为 0.9907（2023-01-10），远离拟议 0.85 预警线。</p></div>
      <div class="sheet-section">${tbl("2026-06", "三 · 2026 年 6 月跨方案对照（21 交易日）")}</div>
      <div class="sheet-section">${tbl("2026-07", "四 · 2026 年 7 月跨方案对照（23 交易日）")}<button type="button" class="primary-cta is-compact" data-sheet-lab="calendar-67">在研究终端打开月度收益与 6–7 月对比 →</button></div>
    `;
  }

  function buildFeesSheetHTML() {
    const tiers = ["A", "B", "C", "D"].map((k) => {
      const f = DS.fees.iv_30[k];
      return `<tr><td>${k} 档${k === "C" ? "（主推）" : ""}</td><td>${E.fmtPct(f.fixed, 2, false)}</td><td>${f.basis}</td><td>${E.fmtPct(f.annual)}</td><td>${f.ir.toFixed(2)}</td></tr>`;
    }).join("");
    return `
      <div class="sheet-section"><h3>一 · 四档年度高水位（HWM）私募费率测算（M4-30 IV）</h3><table class="sheet-table num"><thead><tr><th>档位</th><th>固定费</th><th>业绩报酬口径</th><th>费后年化</th><th>IR</th></tr></thead><tbody>${tiers}</tbody></table></div>
      <div class="sheet-section"><h3>二 · 5% 参与率 P10 容量参考（非规模承诺）</h3><p>M4-50 底座：单日 3.33 亿 / 三日 9.99 亿 / 五日清仓 6.63 亿；M4-30 IV：2.57 / 7.71 / 4.03 亿；M4-30 GMVP：1.18 / 3.54 / 2.36 亿。</p></div>
      <div class="sheet-section"><h3>三 · 跨池底座全期对照（中证 500 · 2023-01-09 — 2026-10-30）</h3><p>同一四因子 50 股等权底座在中证 500 回测全期（921 交易日，固定卖出千一）净几何年化为 <strong class="num">${E.fmtPct(DS.base_metrics.zz.M4.ann_geom)}</strong>，居中证 500 底座 8 模型第 1。</p><button type="button" class="primary-cta is-compact" data-sheet-lab="execution">在研究终端打开完整压测、冲击与费率工具 →</button></div>
    `;
  }

  // =========================================================================
  // IME-SAFE Q&A MODAL & XUEQIU LIGHTBOX
  // =========================================================================
  let qaItemsCurrent = [];
  let qaActiveIdx = 0;
  let qaComposing = false;

  function openQaModal(triggerEl = null) {
    toggleToc(false);
    qaModalOpen = true;
    lastTriggerEl = triggerEl || document.activeElement;
    document.getElementById("qaModalBackdrop").hidden = false;
    const inp = document.getElementById("qaModalInput");
    inp.value = "";
    qaActiveIdx = 0;
    renderQaModalList("");
    requestAnimationFrame(() => {
      if (!qaModalOpen) return;
      if (inp.value === "/") inp.value = "";
      inp.focus();
    });
  }

  function closeQaModal(restoreFocus = true) {
    if (!qaModalOpen) return;
    qaModalOpen = false;
    document.getElementById("qaModalBackdrop").hidden = true;
    if (restoreFocus && lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      const target = lastTriggerEl;
      requestAnimationFrame(() => target.focus());
    }
  }

  function executeQaItem(it) {
    if (!it) return;
    closeQaModal(false);
    if (it.id === "qa-rank51") {
      if (currentMode === "story") Story.navigateToChapter("buffer");
      else enterPresentation({ act: 3, rank: 51, role: "incumbent" }, true, false);
      return;
    }
    if (currentMode === "story") {
      captureStorySnapshot();
      clearPresCtx();
      labOrigin = "story";
      currentMode = "lab";
      applyModeUI();
    } else if (currentMode === "pres") {
      capturePresentationSnapshot();
      labOrigin = "pres";
      currentMode = "lab";
      applyModeUI();
    }
    it.action();
    syncURL(true);
  }

  function updateQaHighlight() {
    const cards = document.getElementById("qaModalList").querySelectorAll(".qa-item[data-qm-card]");
    cards.forEach((c, idx) => {
      const act = idx === qaActiveIdx;
      c.classList.toggle("is-kbd-active", act);
      c.setAttribute("aria-selected", String(act));
      if (act) c.scrollIntoView({ block: "nearest", behavior: "auto" });
    });
  }

  function renderQaModalList(query) {
    qaItemsCurrent = Lab.searchAllItems(query).slice(0, 10);
    qaActiveIdx = 0;
    const listEl = document.getElementById("qaModalList");
    if (!qaItemsCurrent.length) {
      listEl.innerHTML = Lab.renderEmptySuggestionsHtml("data-mempty-q");
      listEl.querySelectorAll("[data-mempty-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const inp = document.getElementById("qaModalInput");
          inp.value = btn.dataset.memptyQ;
          renderQaModalList(inp.value);
          inp.focus();
        });
      });
      return;
    }
    listEl.innerHTML = qaItemsCurrent
      .map(
        (it, idx) => `<div class="qa-item ${idx === 0 ? "is-kbd-active" : ""}" data-qm-card="${idx}" role="option" aria-selected="${idx === 0}">
          <div>
            <div class="qa-item-top"><h3 class="qa-q">${E.esc(it.q)}</h3><span class="qa-kind">${it.kind}</span></div>
            <p class="qa-lead">${E.esc(it.lead)}</p>
            ${it.detail ? `<p class="qa-a">${E.esc(it.detail)}</p>` : ""}
          </div>
          <div class="qa-item-foot"><button type="button" class="link-btn is-accent" data-qm-run="${idx}">${it.actionLabel} →</button></div>
        </div>`
      )
      .join("");
    listEl.querySelectorAll("[data-qm-run]").forEach((btn) => {
      btn.addEventListener("click", (e) => { e.stopPropagation(); executeQaItem(qaItemsCurrent[Number(btn.dataset.qmRun)]); });
    });
    listEl.querySelectorAll("[data-qm-card]").forEach((card) => {
      card.addEventListener("click", () => executeQaItem(qaItemsCurrent[Number(card.dataset.qmCard)]));
    });
  }

  function openSnowLightbox() {
    if (!DS.snow.image_rel) { showToast("未找到本地雪球归档截图资源。"); return; }
    lightboxOpen = true;
    lastTriggerEl = document.activeElement;
    document.getElementById("snowLightboxImg").src = DS.snow.image_rel;
    document.getElementById("snowLightbox").hidden = false;
    document.getElementById("snowLightboxClose").focus();
  }
  function closeSnowLightbox() {
    if (!lightboxOpen) return;
    lightboxOpen = false;
    document.getElementById("snowLightbox").hidden = true;
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") lastTriggerEl.focus();
  }

  // =========================================================================
  // BOOT & EVENT WIRING
  // =========================================================================
  Story.init({
    onStateChange: (push) => { if (currentMode === "story") syncURL(push); },
    onOpenResearch: (ctx) => enterResearchLab(ctx, "story"),
    onOpenPresentation: (cfg) => enterPresentation(cfg, false, true),
    onOpenEvidence: (mode, el) => openEvidence(mode, el),
  });

  Pres.init({
    onStateChange: (push) => { if (currentMode === "pres") { applyModeUI(); syncURL(push); } },
    onOpenResearch: (ctx) => enterResearchLab(ctx, "pres"),
    onOpenEvidence: (mode, el) => openEvidence(mode, el),
  });

  Lab.init({
    onStateChange: (push) => { if (currentMode === "lab") syncURL(push); },
    onJumpPresentation: (actCfg) => enterPresentation(actCfg, true, false),
    onOpenLightbox: openSnowLightbox,
  });

  document.getElementById("brandHome").addEventListener("click", (e) => {
    e.preventDefault();
    if (currentMode === "story") {
      toggleToc(false);
      Story.navigateToChapter("opening");
    } else {
      clearStoryCtx();
      enterStory(false);
    }
  });

  document.getElementById("storyExpressBtn").addEventListener("click", () => {
    enterPresentation({ act: 1, express: true, expressStep: 0 }, false, true);
  });
  document.getElementById("storyLabBtn").addEventListener("click", () => {
    enterResearchLab({ tab: Lab.getState().tab }, "story");
  });
  document.getElementById("storyTocMenuBtn").addEventListener("click", () => toggleToc());
  document.getElementById("storyMobileTocBtn").addEventListener("click", () => toggleToc());

  // Explicit TOC clicks ALWAYS update sec= in URL cleanly via Story.navigateToChapter!
  document.querySelectorAll(".story-toc-link[data-st-sec]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      toggleToc(false);
      Story.navigateToChapter(a.dataset.stSec);
    });
  });
  document.querySelectorAll("#storyTocPopover [data-pop-sec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      toggleToc(false);
      Story.navigateToChapter(btn.dataset.popSec);
    });
  });
  document.getElementById("popFullPresBtn").addEventListener("click", () => {
    enterPresentation({ act: 1, express: false }, false, true);
  });
  document.getElementById("popQaSearchBtn").addEventListener("click", (e) => openQaModal(e.currentTarget));

  document.addEventListener("click", (e) => {
    if (!tocOpen) return;
    if (!e.target.closest("#storyTocPopover, #storyTocMenuBtn, #storyMobileTocBtn")) toggleToc(false);
  });

  document.getElementById("modeStoryBtn").addEventListener("click", () => { if (currentMode !== "story") enterStory(true); });
  document.getElementById("modePresBtn").addEventListener("click", () => { if (currentMode !== "pres") enterPresentation(null, false, false); });
  document.getElementById("modeLabBtn").addEventListener("click", () => { if (currentMode !== "lab") enterResearchLab({ tab: Lab.getState().tab }, currentMode); });

  const presReturnStoryBtn = document.getElementById("presReturnStoryBtn");
  if (presReturnStoryBtn) presReturnStoryBtn.addEventListener("click", () => enterStory(true));
  document.getElementById("returnPresBtn").addEventListener("click", handleLabReturnClick);
  document.getElementById("crossActReturnBtn").addEventListener("click", () => {
    if (!crossActSnap) return;
    const snap = crossActSnap;
    crossActSnap = null;
    Pres.restoreSnapshot(snap);
    applyModeUI();
    syncURL(true);
  });

  document.getElementById("resetBtn").addEventListener("click", () => { clearPresCtx(); crossActSnap = null; applyModeUI(); });
  document.getElementById("exMobileResetBtn").addEventListener("click", () => { clearPresCtx(); crossActSnap = null; applyModeUI(); });
  document.getElementById("evidenceBtn").addEventListener("click", (e) => openEvidence("context", e.currentTarget));
  document.getElementById("closeSheetBtn").addEventListener("click", closeEvidence);
  document.getElementById("evidenceBackdrop").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeEvidence(); });

  document.getElementById("qaOpenBtnPres").addEventListener("click", (e) => openQaModal(e.currentTarget));
  document.getElementById("qaOpenBtnLab").addEventListener("click", (e) => openQaModal(e.currentTarget));
  document.getElementById("qaModalCloseBtn").addEventListener("click", closeQaModal);
  document.getElementById("qaModalBackdrop").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeQaModal(); });

  const qaInp = document.getElementById("qaModalInput");
  qaInp.addEventListener("compositionstart", () => { qaComposing = true; });
  qaInp.addEventListener("compositionend", () => { qaComposing = false; renderQaModalList(qaInp.value); });
  qaInp.addEventListener("input", () => { if (!qaComposing) renderQaModalList(qaInp.value); });
  qaInp.addEventListener("keydown", (e) => {
    if (qaComposing || e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown") { e.preventDefault(); if (qaItemsCurrent.length) { qaActiveIdx = (qaActiveIdx + 1) % qaItemsCurrent.length; updateQaHighlight(); } }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (qaItemsCurrent.length) { qaActiveIdx = (qaActiveIdx - 1 + qaItemsCurrent.length) % qaItemsCurrent.length; updateQaHighlight(); } }
    else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (qaItemsCurrent.length) executeQaItem(qaItemsCurrent[qaActiveIdx] || qaItemsCurrent[0]); }
  });
  document.querySelectorAll("#qaModalQuickTags [data-mq]").forEach((b) => {
    b.addEventListener("click", () => { qaInp.value = b.dataset.mq; renderQaModalList(qaInp.value); qaInp.focus(); });
  });

  document.getElementById("snowLightboxClose").addEventListener("click", closeSnowLightbox);
  document.getElementById("snowLightbox").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeSnowLightbox(); });

  document.getElementById("copyLinkBtn").addEventListener("click", async () => {
    syncURL(false);
    const url = window.location.href;
    const isLocal = window.location.protocol === "file:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    const okMsg = isLocal
      ? "已复制当前本机视图链接（仅限本机浏览器复现；部署至线上后可供他人访问）。"
      : "已复制当前研究视图链接，刷新或在新标签页打开均可复现同一结果。";
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(url); showToast(okMsg); return; }
      throw new Error("no-clipboard");
    } catch (_) {
      let copied = false;
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (_) {}
      if (copied) showToast(okMsg);
      else window.prompt("当前浏览器限制自动复制，请手动复制下方链接：", url);
    }
  });

  document.getElementById("fullscreenBtn").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    try {
      if (!document.fullscreenElement) {
        if (!document.documentElement.requestFullscreen) throw new Error("unsupported");
        await document.documentElement.requestFullscreen();
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");
      } else {
        await document.exitFullscreen();
        btn.classList.remove("is-active");
        btn.setAttribute("aria-pressed", "false");
      }
    } catch (_) {
      showToast("当前浏览器限制全屏切换，仍可按正常视口流畅讲解。");
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    const btn = document.getElementById("fullscreenBtn");
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (lightboxOpen) { e.preventDefault(); closeSnowLightbox(); }
      else if (qaModalOpen) { e.preventDefault(); closeQaModal(); }
      else if (drawerOpen) { e.preventDefault(); closeEvidence(); }
      else if (tocOpen) { e.preventDefault(); toggleToc(false); }
      else if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); }
      return;
    }
    if (drawerOpen || qaModalOpen || lightboxOpen) return;
    const active = document.activeElement;
    const isInput = active && active.matches("input, textarea, select");
    if ((e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) && !isInput) {
      e.preventDefault();
      e.stopPropagation();
      openQaModal(active);
      return;
    }
    if (currentMode !== "pres") return;
    if (active && (active.matches("input, textarea, select, svg[tabindex], button, a, [role='slider'], [role='dialog']") || active.closest("[role='dialog']"))) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); Pres.stepForward(); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); Pres.stepBackward(); }
  });

  function scrollStoryFromState(st) {
    if (st.section === "drawdown") {
      const targetId = Story.ddStopIds[st.ddStop] || "dd-peak";
      requestAnimationFrame(() => Story.scrollToTarget(targetId, true));
    } else if (st.section && st.section !== "opening") {
      requestAnimationFrame(() => Story.scrollToTarget(st.section, true));
    }
  }

  function handleHistoryNavigation() {
    hydrateSnapshotsFromHistoryState();
    loadFromHash();
    const requested = { ...Story.getState() };
    applyModeUI();
    if (currentMode === "story") {
      const hs = history.state;
      if (hs && isValidStorySnap(hs.m4StoryEntrySnap)) {
        Story.restoreSnapshot(hs.m4StoryEntrySnap);
      } else {
        Story.renderAllStaticAndInteractive();
        scrollStoryFromState(requested);
      }
    } else if (currentMode === "pres") {
      Pres.renderAll(false);
    } else {
      Lab.renderActiveTab(false);
    }
  }

  window.addEventListener("popstate", handleHistoryNavigation);
  window.addEventListener("hashchange", handleHistoryNavigation);

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      applyModeUI();
      Story.onResize();
      Pres.onResize();
      Lab.onResize();
    }, 60);
  });

  // Capture requested chapter before first layout infers one from the current scroll.
  hydrateSnapshotsFromHistoryState();
  loadFromHash();
  const startingStory = { ...Story.getState() };
  if (currentMode === "story" && startingStory.section === "drawdown") history.scrollRestoration = "manual";
  applyModeUI();
  if (currentMode === "story") {
    Story.renderAllStaticAndInteractive();
    scrollStoryFromState(startingStory);
  } else if (currentMode === "pres") {
    Pres.renderAll(false);
  } else {
    Lab.renderActiveTab(false);
  }
})();
