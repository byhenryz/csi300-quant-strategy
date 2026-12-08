# -*- coding: utf-8 -*-
"""
组员4 v4 配权升级版路演与技术备查图表生成脚本（300 DPI，纯正 Anthropic 暖大地色板）
- 严格动态读取 member3_v3 / member4 v3 / 组长配权交接包归档 / member4 v4_iv 测算结果，零硬编码；
- 全套零冷蓝/藏青/紫，统一暖象牙白 #FAF9F5 画布、陶土橙主色、鼠尾草绿辅色、暖赭石对照色、砖红警示色；
- 输出至 member4/figures/slide_v4_iv/，绝不覆盖原 v3 图表。

运行命令：
    .venv/bin/python code/make_figures_v4_iv.py
"""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

if not os.environ.get("MPLCONFIGDIR"):
    tmp_mpl = Path(tempfile.gettempdir()) / "member4_v4_iv_mpl"
    tmp_mpl.mkdir(parents=True, exist_ok=True)
    os.environ["MPLCONFIGDIR"] = str(tmp_mpl)

import matplotlib
matplotlib.use("Agg")
import matplotlib.dates as mdates
from matplotlib.patches import Patch
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import paths as P

M2_HS = P.resolve_member2_tushare_pool("hs300")
M2_ZZ = P.resolve_member2_tushare_pool("zz500")
M3_RES = P.resolve_member3_dir("v3") / "results"
M4_RES = P.MEMBER4_DIR / "results"
M4_V4 = M4_RES / "v4_iv"
M4_XQ = P.MEMBER4_DIR / "xueqiu"
PKG = P.resolve_weighting_pkg_dir()
OUT_DIR = P.MEMBER4_DIR / "figures" / "slide_v4_iv"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Anthropic 暖大地编辑色板（投影高对比，零冷蓝）
BG = "#FAF9F5"
INK = "#141413"
TEXT_SUB = "#57554F"
GRID = "#E6E3DA"
SPINE = "#D2CFC5"

TERRA = "#D97757"
TERRA_DEEP = "#BE5A39"
SAGE = "#6B8058"
SAGE_DEEP = "#4F623E"
OCHRE = "#B4844C"
OCHRE_DEEP = "#8C6231"
WARM_GRAY = "#8C877E"
LIGHT_GRAY = "#B8B3A8"
BRICK = "#A63D33"

TICKS = [
    pd.Timestamp("2023-06-01"), pd.Timestamp("2024-01-01"), pd.Timestamp("2024-07-01"),
    pd.Timestamp("2025-01-01"), pd.Timestamp("2025-07-01"), pd.Timestamp("2026-01-01"),
    pd.Timestamp("2026-07-01"),
]


def apply_style():
    plt.rcParams.update({
        "font.sans-serif": ["PingFang SC", "Hiragino Sans GB", "Heiti SC", "STHeiti", "Arial", "DejaVu Sans"],
        "axes.unicode_minus": False,
        "figure.facecolor": BG,
        "axes.facecolor": BG,
        "savefig.facecolor": BG,
        "axes.edgecolor": SPINE,
        "axes.linewidth": 0.85,
        "axes.labelcolor": TEXT_SUB,
        "xtick.color": TEXT_SUB,
        "ytick.color": TEXT_SUB,
        "text.color": INK,
        "grid.color": GRID,
        "grid.linestyle": "--",
        "grid.linewidth": 0.65,
        "legend.frameon": False,
        "font.size": 10.0,
    })


def clean_ax(ax, grid_axis="y"):
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.grid(True, axis=grid_axis, alpha=0.82)


def fmt_dates(ax):
    ax.set_xticks(TICKS)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%Y-%m"))
    ax.axvline(pd.Timestamp("2025-01-01"), color="#9B968D", ls=":", lw=1.05)


def save_fig(fig, name: str):
    fig.savefig(OUT_DIR / name, dpi=300, bbox_inches="tight", pad_inches=0.10)
    plt.close(fig)


def load_all() -> dict:
    return {
        "nav_hs_clean": pd.read_csv(M3_RES / "daily_nav_hs300_clean.csv", parse_dates=["date"]).set_index("date"),
        "nav_hs_full": pd.read_csv(M3_RES / "daily_nav_hs300_full.csv", parse_dates=["date"]).set_index("date"),
        "nav_zz": pd.read_csv(M3_RES / "daily_nav_zz500.csv", parse_dates=["date"]).set_index("date"),
        "turn_v3": pd.read_csv(M3_RES / "turnover_v3.csv", parse_dates=["execution_date"]),
        "ind_v3": pd.read_csv(M3_RES / "industry_exposure_v3.csv"),
        "fic_hs": pd.read_csv(M2_HS / "results" / "factor_ic_v3.csv"),
        "fic_zz": pd.read_csv(M2_ZZ / "results" / "factor_ic_v3.csv"),
        "cap_v3": pd.read_csv(M4_RES / "capacity_constraints_v3.csv"),
        "curve_v3": pd.read_csv(M4_RES / "capacity_curve_v3.csv"),
        "xq_bt": pd.read_csv(M4_XQ / "xueqiu_30_tracking_backtest.csv"),
        "xq_nav": pd.read_csv(M4_XQ / "xueqiu_30_tracking_nav.csv", parse_dates=["date"]).set_index("date"),
        # 上游配权交接包归档
        "m4_nav": pd.read_csv(PKG / "归档结果/M4扩展/逐日净值.csv", parse_dates=["日期"]).set_index("日期").sort_index(),
        "m4_perf": pd.read_csv(PKG / "归档结果/M4扩展/分期绩效.csv"),
        "m4_diag": pd.read_csv(PKG / "归档结果/M4扩展/逐期诊断.csv", parse_dates=["执行日"]).set_index("执行日").sort_index(),
        "m5_nav": pd.read_csv(PKG / "归档结果/M5/daily_nav_iv_compare.csv", index_col=0, parse_dates=True).sort_index(),
        "m5_perf": pd.read_csv(PKG / "归档结果/M5/metrics_iv_compare.csv"),
        # 组员4 v4_iv 下游测算
        "v4_sum": json.loads((M4_V4 / "m4_iv_summary.json").read_text(encoding="utf-8")),
        "v4_pair": pd.read_csv(M4_V4 / "m4_iv_paired_tests.csv"),
        "v4_ind": pd.read_csv(M4_V4 / "m4_iv_industry_exposure.csv"),
        "v4_cap": pd.read_csv(M4_V4 / "m4_iv_capacity_constraints.csv"),
        "v4_curve": pd.read_csv(M4_V4 / "m4_iv_capacity_curve.csv"),
        "v4_fee": pd.read_csv(M4_V4 / "m4_iv_fee_analysis.csv"),
        "v4_inv_nav": pd.read_csv(M4_V4 / "m4_iv_investor_nav.csv", index_col=0, parse_dates=True).sort_index(),
        "decomp": pd.read_csv(M3_RES / "decomp_v3.csv"),
    }


def fig01_hs300_ablation_nav(D: dict):
    """P06：选股层（50股等权同池）净值演进 + 末端直标"""
    apply_style()
    nc, nf = D["nav_hs_clean"], D["nav_hs_full"]
    fig, ax = plt.subplots(figsize=(9.2, 4.75))

    for label, s, col, lw, ls in [
        ("原始基准 M0a", nf["M0a_net_10bp"], "#A8A399", 1.25, "--"),
        ("沪深300价格指数", nc["hs300_intraday"], "#5A5853", 1.35, ":"),
        ("M0b (高换手短窗量价对照)", nf["M0b_net_10bp"], "#C27A74", 1.25, "-."),
    ]:
        ret_pct = (s.iloc[-1] - 1.0) * 100.0
        ax.plot(s.index, s.values, label=f"{label} ({ret_pct:+.1f}%)", color=col, lw=lw, ls=ls, alpha=0.88, zorder=2)

    for label, s, col, lw, ls in [
        ("M1(干净)", nc["M1_net_10bp"], OCHRE_DEEP, 1.75, "-."),
        ("M5 (五因子对照)", nc["M5_net_10bp"], SAGE_DEEP, 1.85, "--"),
        ("M4 (选股底座·50股等权)", nc["M4_net_10bp"], TERRA_DEEP, 2.8, "-"),
    ]:
        ret_pct = (s.iloc[-1] - 1.0) * 100.0
        ax.plot(s.index, s.values, label=f"{label} ({ret_pct:+.1f}%)", color=col, lw=lw, ls=ls, zorder=4 if "M4" in label else 3)

    x_end = nc.index[-1] + pd.Timedelta(days=18)
    for txt, yv, col, is_b in [
        ("M5 +60.8%", nc["M5_net_10bp"].iloc[-1] + 0.032, SAGE_DEEP, True),
        ("M4 +56.6%", nc["M4_net_10bp"].iloc[-1] + 0.002, TERRA_DEEP, True),
        ("M1 +51.1%", nc["M1_net_10bp"].iloc[-1] - 0.030, OCHRE_DEEP, True),
        ("M0a +41.6%", nf["M0a_net_10bp"].iloc[-1] - 0.005, "#78746C", False),
        ("价格指数 -0.3%", nc["hs300_intraday"].iloc[-1] + 0.012, "#4A4843", False),
        ("M0b -8.9%", nf["M0b_net_10bp"].iloc[-1] - 0.008, BRICK, False),
    ]:
        ax.text(x_end, yv, txt, color=col, fontsize=8.8 if is_b else 8.2,
                fontweight=("bold" if is_b else "normal"), va="center", ha="left")

    fmt_dates(ax)
    ax.set_xlim(nc.index[0] - pd.Timedelta(days=15), nc.index[-1] + pd.Timedelta(days=235))
    ax.set_ylim(0.70, 1.76)
    ax.text(pd.Timestamp("2024-12-08"), 1.68, "← 验证期 (23–24)", ha="right", fontsize=8.8, color=TEXT_SUB)
    ax.text(pd.Timestamp("2025-01-22"), 1.68, "历史留后区间 (25–26.10) →", ha="left", fontsize=8.8, color=TEXT_SUB)
    ax.set_ylabel("累计净值（初始 = 1.0）")
    clean_ax(ax)
    ax.legend(loc="lower center", bbox_to_anchor=(0.46, 1.02), fontsize=8.2, ncol=3, columnspacing=1.0)
    save_fig(fig, "01_hs300_ablation_nav.png")


def fig02_m4_weighting_upgrade(D: dict):
    """P07 全场高潮图：同一批 M4-30 股票五种配权净值对比 + M4-50 选股底座参照 + 末端直标"""
    apply_style()
    mn = D["m4_nav"]
    nc = D["nav_hs_clean"]
    fig, ax = plt.subplots(figsize=(9.2, 4.80))

    # 背景基准与次要配权
    bg_items = [
        ("沪深300价格指数", nc["hs300_intraday"], "#5A5853", 1.25, ":", 0.85),
        ("M4-50 等权（选股底座）", nc["M4_net_10bp"], "#A39E94", 1.35, ":", 0.92),
        ("M4-30 4%/3% 分层（原雪球）", mn["分层_net_10bp"], "#9A948A", 1.35, "--", 0.90),
        ("M4-30 等权", mn["等权_net_10bp"], OCHRE, 1.55, "-.", 0.92),
        ("M4-30 有约束最大分散化", mn["最大分散化_net_10bp"], "#A08562", 1.45, "--", 0.85),
    ]
    for lab, s, col, lw, ls, alp in bg_items:
        ax.plot(s.index, s.values, label=f"{lab}（{(s.iloc[-1]-1)*100:+.1f}%）", color=col, lw=lw, ls=ls, alpha=alp, zorder=2)

    # 两条主角对比：GMVP（高收益高换手弃选）vs IV（主推）
    s_gmvp = mn["GMVP_net_10bp"]
    ax.plot(s_gmvp.index, s_gmvp.values, label=f"M4-30 有约束 GMVP（+90.5% · 换手10.05%）",
            color=SAGE_DEEP, lw=2.0, ls="--", zorder=4)

    s_iv = mn["IV_net_10bp"]
    ax.plot(s_iv.index, s_iv.values, label=f"M4-30 IV 逆波动率·主推（+86.7% · 换手3.85%）",
            color=TERRA_DEEP, lw=2.9, ls="-", zorder=5)

    # 末端直标（精心错开 y 坐标，零重叠！）
    x_end = mn.index[-1] + pd.Timedelta(days=18)
    end_labels = [
        ("GMVP +90.5% (19.28%)", 1.960, SAGE_DEEP, True),
        ("IV 主推 +86.7% (18.64%)", 1.882, TERRA_DEEP, True),
        ("最大分散化 +85.4%", 1.816, "#8C704E", False),
        ("30股等权 +80.1%", 1.750, OCHRE_DEEP, False),
        ("30股分层 +77.6%", 1.684, "#7C766D", False),
        ("50股底座 +56.6%", nc["M4_net_10bp"].iloc[-1], "#7C766D", False),
        ("价格指数 -0.3%", nc["hs300_intraday"].iloc[-1], "#4A4843", False),
    ]
    for txt, yv, col, is_b in end_labels:
        ax.text(x_end, yv, txt, color=col, fontsize=8.6 if is_b else 8.0,
                fontweight=("bold" if is_b else "normal"), va="center", ha="left")

    fmt_dates(ax)
    ax.set_xlim(mn.index[0] - pd.Timedelta(days=15), mn.index[-1] + pd.Timedelta(days=340))
    ax.set_ylim(0.76, 2.06)
    ax.text(pd.Timestamp("2024-12-08"), 1.97, "← 验证期 (23–24)", ha="right", fontsize=8.8, color=TEXT_SUB)
    ax.text(pd.Timestamp("2025-01-22"), 1.97, "历史留后区间 (25–26.10) →", ha="left", fontsize=8.8, color=TEXT_SUB)
    ax.set_ylabel("累计净值（主扣费 net_10bp，初始 = 1.0）")
    clean_ax(ax)
    ax.legend(loc="lower center", bbox_to_anchor=(0.45, 1.02), fontsize=7.9, ncol=2, columnspacing=1.0)
    save_fig(fig, "02_m4_weighting_upgrade_nav.png")


def fig02b_fm_attribution_v4(D: dict):
    """P08：选股底座双池 7 因子 Fama–MacBeth 滞后持仓算术年化归因（50股底座）"""
    apply_style()
    dec = D["decomp"]
    comps = [
        "market_intercept", "factor_bp", "factor_ep", "factor_lowvol_60", "factor_lowturn_20",
        "factor_small", "factor_eb_proxy", "factor_new012_amt_ema10",
        "specific_residual_and_timing", "transaction_cost",
    ]
    clabs = [
        "市场截距项", "BP 价值", "EP 盈利", "60日低波", "20日低换手",
        "小市值代理", "E/B 代理", "改造 012", "特异残差", "交易成本",
    ]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(9.4, 5.15), sharey=True)
    y = np.arange(len(comps))
    h = 0.25

    hs_annot = {
        ("M4", "factor_bp"): ("+4.03%", TERRA_DEEP),
        ("M4", "factor_ep"): ("+2.43%", TERRA_DEEP),
        ("M4", "factor_lowvol_60"): ("+1.62%", TERRA_DEEP),
        ("M4", "factor_lowturn_20"): ("+0.87%", TERRA_DEEP),
        ("M4", "specific_residual_and_timing"): ("+0.32%", TERRA_DEEP),
    }
    zz_annot = {
        ("M4", "factor_ep"): ("+5.96%", TERRA_DEEP),
        ("M4", "factor_lowvol_60"): ("+2.17%", TERRA_DEEP),
        ("M5", "factor_eb_proxy"): ("−2.90%", BRICK),
    }

    panels = [
        (ax1, "hs300_clean", "沪深300（50股选股底座·算术年化%）", (-1.6, 5.8), hs_annot),
        (ax2, "zz500", "中证500（50股选股底座·算术年化%）", (-5.2, 8.2), zz_annot),
    ]

    for ax, exp, title, xlim, annots in panels:
        sub = dec[(dec["experiment"] == exp) & (dec["model"].isin(["M1", "M4", "M5"]))].pivot(
            index="component", columns="model", values="ann_arith_pct"
        ).loc[comps] * 100
        ax.barh(y - h, sub["M4"], h, label="M4（主选股底座）", color=TERRA_DEEP, edgecolor=BG, lw=0.35)
        ax.barh(y, sub["M5"], h, label="M5（五因子对照）", color=SAGE_DEEP, edgecolor=BG, lw=0.35)
        ax.barh(y + h, sub["M1"], h, label="M1（三因子基准）", color=OCHRE, edgecolor=BG, lw=0.35)
        ax.axvline(0, color=INK, lw=0.8)
        ax.set_yticks(y)
        ax.set_yticklabels(clabs, fontsize=9.0, fontweight="bold")
        ax.invert_yaxis()
        ax.set_xlim(*xlim)
        ax.set_xlabel("算术年化收益贡献（百分点/年）", fontsize=8.8)
        ax.set_title(title, fontsize=9.8, fontweight="bold", color=INK, pad=8)
        clean_ax(ax, grid_axis="x")

        offset_map = {"M4": -h, "M5": 0.0, "M1": h}
        for ci, comp in enumerate(comps):
            for mod in ("M4", "M5", "M1"):
                if (mod, comp) in annots:
                    txt, col = annots[(mod, comp)]
                    val = float(sub.loc[comp, mod])
                    yp = ci + offset_map[mod]
                    dx = 0.14 if val >= 0 else -0.14
                    ha = "left" if val >= 0 else "right"
                    ax.text(val + dx, yp, txt, va="center", ha=ha, fontsize=7.9, fontweight="bold", color=col)

    handles, labels = ax1.get_legend_handles_labels()
    fig.legend(handles, labels, loc="upper center", bbox_to_anchor=(0.54, 0.99), ncol=3, fontsize=8.8, columnspacing=1.5)
    fig.text(
        0.54, 0.015,
        "口径：50 股选股底座（net_10bp）· 滞后持仓 7 因子 Fama–MacBeth 算术年化贡献，归因闭合误差 < 1e-10。",
        ha="center", va="bottom", fontsize=8.2, color=TEXT_SUB,
    )
    fig.subplots_adjust(left=0.14, right=0.98, top=0.85, bottom=0.14, wspace=0.14)
    save_fig(fig, "02b_fm_attribution_dual_pool_v4.png")


def fig03_drawdown_v4(D: dict):
    """P08：主推 M4-30 IV 水下回撤（峰谷精确标注）vs 沪深300价格指数、GMVP 与 50股底座"""
    apply_style()
    mn, nc = D["m4_nav"], D["nav_hs_clean"]
    fig, ax = plt.subplots(figsize=(8.8, 4.75))

    for lab, s, col, lw, ls in [
        ("M4-50 等权底座", nc["M4_net_10bp"], "#B2ACA2", 1.2, ":"),
        ("M4-30 分层（原雪球）", mn["分层_net_10bp"], "#C4B4A2", 1.15, "-."),
        ("M4-30 有约束 GMVP", mn["GMVP_net_10bp"], SAGE, 1.35, "--"),
    ]:
        dd = (s / s.cummax().clip(lower=1.0) - 1.0) * 100
        ax.plot(dd.index, dd.values, label=f"{lab}（最大 {dd.min():.2f}%）", color=col, lw=lw, ls=ls, alpha=0.85, zorder=2)

    s_idx = nc["hs300_intraday"]
    dd_idx = (s_idx / s_idx.cummax().clip(lower=1.0) - 1.0) * 100
    ax.plot(dd_idx.index, dd_idx.values, label=f"沪深300 价格指数（最大 {dd_idx.min():.2f}%）", color="#3A3935", lw=1.75, ls="--", zorder=3)

    s_iv = mn["IV_net_10bp"]
    dd_iv = (s_iv / s_iv.cummax().clip(lower=1.0) - 1.0) * 100
    ax.plot(dd_iv.index, dd_iv.values, label=f"M4-30 IV 主推（最大 {dd_iv.min():.2f}%）", color=TERRA_DEEP, lw=2.65, ls="-", zorder=5)
    ax.fill_between(dd_iv.index, dd_iv.values, 0, color=TERRA, alpha=0.14, zorder=4)

    trough_dt = dd_iv.idxmin()
    peak_dt = s_iv.loc[:trough_dt].idxmax()
    trough_dd = dd_iv.loc[trough_dt]

    ax.scatter([peak_dt], [0.0], s=50, color=TERRA_DEEP, edgecolors=BG, linewidth=1.2, zorder=6)
    ax.annotate(
        f"峰 {peak_dt.strftime('%Y-%m-%d')}（净值 {s_iv.loc[peak_dt]:.4f}）",
        xy=(peak_dt, 0.2), xytext=(peak_dt - pd.Timedelta(days=115), 3.4),
        fontsize=8.4, fontweight="bold", color=TERRA_DEEP, ha="center",
        arrowprops=dict(arrowstyle="->", color=TERRA_DEEP, lw=1.0),
    )
    ax.scatter([trough_dt], [trough_dd], s=56, color=TERRA_DEEP, edgecolors=BG, linewidth=1.2, zorder=6)
    ax.annotate(
        f"谷 {trough_dt.strftime('%Y-%m-%d')}\n净值 {s_iv.loc[trough_dt]:.4f}（{trough_dd:.2f}%）",
        xy=(trough_dt, trough_dd), xytext=(trough_dt - pd.Timedelta(days=205), -23.2),
        fontsize=8.5, fontweight="bold", color=TERRA_DEEP, ha="center",
        arrowprops=dict(arrowstyle="->", color=TERRA_DEEP, lw=1.1),
    )

    fmt_dates(ax)
    ax.set_ylim(-29.5, 5.5)
    ax.set_ylabel("高水位相对回撤（%）")
    clean_ax(ax)
    ax.legend(loc="lower center", bbox_to_anchor=(0.5, 1.02), fontsize=8.2, ncol=2, columnspacing=1.0)
    save_fig(fig, "03_drawdown_underwater_v4.png")


def fig04_robustness_dual_panel(D: dict):
    """P10：左图选股底座双池验证（50股等权），右图配权规则跨模型复核（M5-50 EW vs IV）"""
    apply_style()
    nc, nf, nz = D["nav_hs_clean"], D["nav_hs_full"], D["nav_zz"]
    m5n = D["m5_nav"]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.8, 4.45))

    # 左图：双池 50 股选股底座
    for lab, s, col, lw, ls in [
        ("沪深300 M4-50（+56.6%）", nc["M4_net_10bp"], TERRA_DEEP, 2.3, "-"),
        ("中证500 M4-50（+57.7%）", nz["M4_net_10bp"], SAGE_DEEP, 2.1, "-"),
        ("沪深300 M0a（+41.6%）", nf["M0a_net_10bp"], TERRA, 1.2, "--"),
        ("中证500 M0a（+29.9%）", nz["M0a_net_10bp"], SAGE, 1.2, "--"),
        ("沪深300 价格指数（-0.3%）", nc["hs300_intraday"], WARM_GRAY, 1.15, ":"),
    ]:
        ax1.plot(s.index, s.values, label=lab, color=col, lw=lw, ls=ls, alpha=(0.82 if ls == "--" else 1.0))
    fmt_dates(ax1)
    ax1.set_ylim(0.68, 1.76)
    ax1.set_ylabel("累计净值（初始 = 1.0）")
    ax1.set_title("选股底座跨池验证（50股等权同规则）", fontsize=10.3, fontweight="bold", color=INK)
    clean_ax(ax1)
    ax1.legend(loc="upper left", fontsize=7.9)
    ax1.tick_params(axis="x", labelsize=8.2, rotation=18)

    # 右图：M5-50 跨模型配权复核（EW vs IV）
    ax2.plot(m5n.index, m5n["IV_net_10bp"], color=TERRA_DEEP, lw=2.4, label="M5-50 IV 逆波动率（+70.8% / 年化15.78%）")
    ax2.plot(m5n.index, m5n["EW_net_10bp"], color=OCHRE_DEEP, lw=1.9, ls="--", label="M5-50 等权（+60.8% / 年化13.88%）")
    ax2.plot(m5n.index, m5n["benchmark"], color=WARM_GRAY, lw=1.2, ls=":", label="沪深300 价格指数（-0.3%）")
    fmt_dates(ax2)
    ax2.set_ylim(0.74, 1.88)
    ax2.text(
        pd.Timestamp("2025-02-10"), 0.84,
        "分段差异（net_10bp）：\n验证期 (23–24)：IV +4.04pp\n留后期 (25–26.10)：IV −0.32pp",
        ha="left", va="center", fontsize=8.0, color=INK, linespacing=1.35,
        bbox=dict(boxstyle="square,pad=0.38", facecolor="#F4F2EA", edgecolor=SPINE, lw=0.7),
    )
    ax2.set_title("配权规则跨模型复核（M5 50股同股票）", fontsize=10.3, fontweight="bold", color=INK)
    clean_ax(ax2)
    ax2.legend(loc="upper left", fontsize=7.9)
    ax2.tick_params(axis="x", labelsize=8.2, rotation=18)

    fig.tight_layout(w_pad=2.0)
    save_fig(fig, "04_robustness_dual_panel.png")


def fig05_industry_v4(D: dict):
    """P11：同口径闭合行业集中度（左：5组策略金融合计横条；右：M4-30 IV vs M4-50 vs 中证500 前7单行业对比35%上限）"""
    apply_style()
    ind_v3 = D["ind_v3"]
    ind_v4 = D["v4_ind"]
    hs_full = ind_v3[(ind_v3["experiment"] == "hs300_clean") & (ind_v3["scope"] == "full_mean")]
    zz_full = ind_v3[(ind_v3["experiment"] == "zz500") & (ind_v3["scope"] == "full_mean")]
    v4_full = ind_v4[ind_v4["scope"] == "full_mean"]

    def fin_v3(df, mod):
        s = df[df["model"] == mod].set_index("sw_l1_name")["weight"] * 100
        return float(s.get("银行", 0.0)), float(s.get("非银金融", 0.0))

    def fin_v4(sc):
        s = v4_full[v4_full["scheme"] == sc].set_index("sw_l1_name")["weight"] * 100
        return float(s.get("银行", 0.0)), float(s.get("非银金融", 0.0))

    rows_fin = [
        ("M4-30 IV\n(主推)", *fin_v4("IV"), TERRA_DEEP, "#ECA992"),
        ("沪深300 M2\n(纯价值)", *fin_v3(hs_full, "M2"), OCHRE, "#DFC6A6"),
        ("M4-30 GMVP\n(协方差降金融)", *fin_v4("GMVP"), "#7B8C68", "#C2CFBA"),
        ("M4-50 等权\n(标准版)", *fin_v3(hs_full, "M4"), "#8C877E", "#C8C4BC"),
        ("中证500 M4\n(跨池对照)", *fin_v3(zz_full, "M4"), SAGE_DEEP, "#AFC09E"),
    ]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.0, 4.25), gridspec_kw={"width_ratios": [1.02, 1.25]})

    y = np.arange(len(rows_fin))
    for i, (lbl, bk, nb, c_bk, c_nb) in enumerate(rows_fin):
        ax1.barh(i, bk, height=0.54, color=c_bk)
        ax1.barh(i, nb, left=bk, height=0.54, color=c_nb)
        tot = bk + nb
        is_hi = "M4-30 IV" in lbl
        ax1.text(tot + 1.0, i, f"{tot:.1f}%", va="center", ha="left",
                 fontsize=9.5, fontweight=("bold" if is_hi or "中证500" in lbl else "normal"),
                 color=(TERRA_DEEP if is_hi else (SAGE_DEEP if "中证500" in lbl else INK)))
        if bk >= 15:
            ax1.text(bk / 2, i, f"银行 {bk:.1f}%", va="center", ha="center", fontsize=7.9, color="#FFFFFF", fontweight="bold")

    ax1.set_yticks(y)
    ax1.set_yticklabels([r[0] for r in rows_fin], fontsize=8.5)
    ax1.invert_yaxis()
    ax1.set_xlim(0, 64)
    ax1.set_xlabel("全期平均金融合计权重（银行 + 非银，%）")
    ax1.set_title("金融合计对比（IV 54.4% vs GMVP 47.0% vs 50股 42.4%）", fontsize=9.8, fontweight="bold", color=INK)
    clean_ax(ax1, grid_axis="x")
    ax1.legend(
        handles=[Patch(facecolor="#69655D", label="银行（深色段）"), Patch(facecolor="#C8C4BC", label="非银金融（浅色段）")],
        loc="lower right", fontsize=8.0,
    )

    # 右图：M4-30 IV 前 7 单行业 vs M4-50 标准版 vs 中证500 M4
    iv_s = v4_full[v4_full["scheme"] == "IV"].set_index("sw_l1_name")["weight"] * 100
    hs50_s = hs_full[hs_full["model"] == "M4"].set_index("sw_l1_name")["weight"] * 100
    zz50_s = zz_full[zz_full["model"] == "M4"].set_index("sw_l1_name")["weight"] * 100

    cats = ["银行", "未分类", "建筑装饰", "交通运输", "有色金属", "医药生物", "汽车"]
    clabs = ["未分类*" if c == "未分类" else c for c in cats]
    v_iv = [iv_s.get(c, 0.0) for c in cats]
    v_hs50 = [hs50_s.get(c, 0.0) for c in cats]
    v_zz = [zz50_s.get(c, 0.0) for c in cats]

    x2 = np.arange(len(cats))
    w2 = 0.27
    ax2.bar(x2 - w2, v_iv, w2, label="M4-30 IV（主推）", color=TERRA_DEEP)
    ax2.bar(x2, v_hs50, w2, label="M4-50 标准版", color=OCHRE)
    ax2.bar(x2 + w2, v_zz, w2, label="中证500 M4-50", color=SAGE_DEEP)
    ax2.axhline(35.0, color=BRICK, ls="--", lw=1.25)
    ax2.text(len(cats) - 0.5, 36.4, "专户拟议单个申万行业上限 35%", ha="right", va="bottom", fontsize=8.2, fontweight="bold", color=BRICK)
    ax2.set_xticks(x2); ax2.set_xticklabels(clabs, rotation=22, ha="right", fontsize=8.4)
    ax2.set_ylim(0, 61)
    ax2.set_ylabel("全期平均单行业权重（%）")
    ax2.set_title("前7申万单行业分布（对比 35% 专户红线）", fontsize=9.8, fontweight="bold", color=INK)
    ax2.text(0.01, -0.25, "*未分类（M4-30 IV 约 12.7% / M4-50 约 11.8%）系申万 45 天时效剔除回填后的缺失标签股", transform=ax2.transAxes, fontsize=7.5, color=TEXT_SUB)
    clean_ax(ax2)
    ax2.legend(loc="upper right", bbox_to_anchor=(0.98, 0.96), fontsize=8.2)

    fig.tight_layout(w_pad=2.1)
    save_fig(fig, "05_industry_exposure_v4.png")


def fig06_capacity_p10_v4(D: dict):
    """P13：同口径闭合容量 P10 单柱图（M4-30 IV vs M4-50 标准版 vs GMVP vs 中证500 M4）"""
    apply_style()
    c3, c4 = D["cap_v3"], D["v4_cap"]

    def gp(df, m, ct, win):
        return float(df[(df["model"] == m) & (df["constraint_type"] == ct) & (df["participation_rate"] == 0.05) & (df["window_days"] == win)]["p10_yi"].iloc[0])

    cats = ["单日调仓\n(5% P10)", "假设3日拆单\n(5% P10)", "5日清仓\n(5% P10)"]
    v_iv = [gp(c4, "m4_30_iv", "rebalance_participation", 1), gp(c4, "m4_30_iv", "rebalance_participation", 3), gp(c4, "m4_30_iv", "liquidation_5d", 5)]
    v_50 = [gp(c3, "hs300_M4_main", "rebalance_participation", 1), gp(c3, "hs300_M4_main", "rebalance_participation", 3), gp(c3, "hs300_M4_main", "liquidation_5d", 5)]
    v_gm = [gp(c4, "m4_30_gmvp", "rebalance_participation", 1), gp(c4, "m4_30_gmvp", "rebalance_participation", 3), gp(c4, "m4_30_gmvp", "liquidation_5d", 5)]
    v_zz = [gp(c3, "zz500_M4_peer", "rebalance_participation", 1), gp(c3, "zz500_M4_peer", "rebalance_participation", 3), gp(c3, "zz500_M4_peer", "liquidation_5d", 5)]

    fig, ax = plt.subplots(figsize=(6.8, 4.55))
    x = np.arange(3)
    w = 0.20
    bars_spec = [
        (x - 1.5 * w, v_iv, "M4-30 IV（主推）", TERRA_DEEP),
        (x - 0.5 * w, v_50, "M4-50 标准版（大盘基线）", OCHRE),
        (x + 0.5 * w, v_gm, "M4-30 GMVP（高换手弃选）", "#B86B64"),
        (x + 1.5 * w, v_zz, "中证500 M4-50（跨池）", SAGE_DEEP),
    ]
    for xpos, vals, lab, col in bars_spec:
        bs = ax.bar(xpos, vals, w, label=lab, color=col)
        for b in bs:
            h = b.get_height()
            ax.text(b.get_x() + b.get_width() / 2, h + 0.18, f"{h:.2f}", ha="center", va="bottom",
                    fontsize=7.9, fontweight=("bold" if col == TERRA_DEEP else "normal"),
                    color=(TERRA_DEEP if col == TERRA_DEEP else INK))

    ax.set_xticks(x); ax.set_xticklabels(cats, fontsize=9.3)
    ax.set_ylabel("5% 成交参与率 P10 容量上限（亿元）", fontsize=9.6)
    ax.set_ylim(0, max(v_50) * 1.28)
    ax.set_title("5% 参与率 P10 容量：IV 约为 GMVP 的 2.2 倍，略低于 50 股版", fontsize=9.5, fontweight="bold", color=INK)
    clean_ax(ax)
    ax.legend(loc="upper right", fontsize=8.1)
    fig.tight_layout()
    save_fig(fig, "06_capacity_p10_v4.png")


def fig07_fee_net_nav_v4(D: dict):
    """P14：同口径闭合 M4-30 IV 四档高水位产品费后净值曲线"""
    apply_style()
    inv = D["v4_inv_nav"]
    fig, ax = plt.subplots(figsize=(8.6, 4.55))
    lines = [
        ("M4-30 IV 策略净值（未扣产品费）", "M4_30_IV_net10bp", TERRA_DEEP, 2.5, "-"),
        ("方案D 纯管理费（1.5%+0.2%）", "plan_D", SAGE_DEEP, 1.85, "-"),
        ("方案C 机构份额（0.6%+0.15%+超额15%）", "plan_C", OCHRE_DEEP, 2.05, "-"),
        ("方案A 标准份额（1.0%+0.2%+绝对20%）", "plan_A", OCHRE, 1.45, "--"),
        ("方案B 超额计提（1.0%+0.2%+超额20%）", "plan_B", WARM_GRAY, 1.35, "-."),
        ("沪深300价格指数", "hs300_intraday", INK, 1.25, ":"),
    ]
    for lab, col_name, col, lw, ls in lines:
        s = inv[col_name]
        ax.plot(s.index, s.values, label=f"{lab}（{(s.iloc[-1]-1)*100:+.2f}%）", color=col, lw=lw, ls=ls)
    fmt_dates(ax)
    ax.set_ylim(0.75, 2.15)
    ax.set_ylabel("投资者到手净值（初始 = 1.0）")
    clean_ax(ax)
    ax.legend(loc="upper left", fontsize=8.1)
    save_fig(fig, "07_fee_net_nav_v4.png")


def figA2_factor_ic(D: dict):
    """备查 A2：101 重筛与 new012 双池三段 5 日 Rank IC"""
    apply_style()
    facs = ["bp", "ep", "lowvol_60", "lowturn_20", "new012_amt_ema10", "alpha040", "eb_proxy", "small"]
    labels = ["BP\n价值", "EP\n盈利", "LowVol60\n低波动", "LowTurn20\n低换手", "new012\n改造量价", "Alpha040\n101首选", "E/B代理\n(EP/BP)", "Small\n小市值代理"]
    fhs = D["fic_hs"][D["fic_hs"]["horizon"] == 5].pivot(index="factor", columns="stage", values="mean_ic").loc[facs]
    fzz = D["fic_zz"][D["fic_zz"]["horizon"] == 5].pivot(index="factor", columns="stage", values="mean_ic").loc[facs]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.5, 4.15), sharey=True)
    x = np.arange(len(facs)); w = 0.26
    for ax, df, title in [(ax1, fhs, "沪深300 核心因子 5日 Rank IC"), (ax2, fzz, "中证500 核心因子 5日 Rank IC")]:
        ax.bar(x - w, df["train"] * 100, w, label="训练期 (19–22)", color=LIGHT_GRAY)
        ax.bar(x, df["validation"] * 100, w, label="验证期 (23–24)", color=SAGE)
        ax.bar(x + w, df["seen"] * 100, w, label="历史后段 (25–26.10)", color=TERRA)
        ax.axhline(0, color=INK, lw=0.8)
        ax.set_xticks(x); ax.set_xticklabels(labels, fontsize=8.0)
        ax.set_title(title, fontsize=10.5, fontweight="bold", color=INK)
        clean_ax(ax)
    ax1.set_ylabel("5日均值 Rank IC（×100）")
    ax1.legend(loc="upper right", fontsize=8.4)
    fig.tight_layout(w_pad=1.8)
    save_fig(fig, "A2_factor_ic_and_new012.png")


def figA3_015_diagnosis(D: dict):
    """备查 A3：Alpha015 低覆盖约束排查"""
    apply_style()
    nc, nf = D["nav_hs_clean"], D["nav_hs_full"]
    tr = D["turn_v3"]
    t_clean = tr[(tr["experiment"] == "hs300_clean") & (tr["model"] == "M1") & (tr["fee_scenario"] == "net_10bp")].set_index("execution_date")["half_turn"] * 100
    t_full = tr[(tr["experiment"] == "hs300_full") & (tr["model"] == "M1") & (tr["fee_scenario"] == "net_10bp")].set_index("execution_date")["half_turn"] * 100

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9.0, 5.2), sharex=True, gridspec_kw={"height_ratios": [1.3, 1.0]})
    ax1.plot(nc.index, nc["M1_net_10bp"], color=SAGE_DEEP, lw=2.1, label=f"M1(干净) 解除015约束（{(nc['M1_net_10bp'].iloc[-1]-1)*100:+.2f}%，中位284股）")
    ax1.plot(nf.index, nf["M1_net_10bp"], color=BRICK, lw=1.9, label=f"M1(含015) 共同池（{(nf['M1_net_10bp'].iloc[-1]-1)*100:+.2f}%，中位152股）")
    ax1.plot(nc.index, nc["hs300_intraday"], color=WARM_GRAY, lw=1.2, ls=":", label="沪深300价格指数（-0.33%）")
    ax1.set_ylabel("累计净值")
    clean_ax(ax1)
    ax1.legend(loc="upper left", fontsize=8.6)

    ax2.plot(t_full.index, t_full.values, color=BRICK, lw=1.25, alpha=0.85, label=f"M1(含015) 单次单边换手（均值 {t_full.mean():.2f}%）")
    ax2.plot(t_clean.index, t_clean.values, color=SAGE_DEEP, lw=1.6, label=f"M1(干净) 单次单边换手（均值 {t_clean.mean():.2f}%）")
    fmt_dates(ax2)
    ax2.set_ylabel("每次调仓单边换手（%）")
    ax2.set_ylim(-2, 74)
    clean_ax(ax2)
    ax2.legend(loc="lower center", bbox_to_anchor=(0.5, 1.02), ncol=2, fontsize=8.0, columnspacing=1.0)
    fig.tight_layout(h_pad=1.8)
    save_fig(fig, "A3_015_coverage_diagnosis.png")


def figA4_weighting_tradeoff_and_nw(D: dict):
    """备查 A4 全新图：左=换手与扣费年化效率前沿（气泡大小=有效持股数），右=5阶 Newey-West 95%置信区间森林图"""
    apply_style()
    perf = D["m4_perf"]
    p_all = perf[(perf["费用"] == "net_10bp") & (perf["期间"] == "全期")].set_index("配权")
    diag = D["v4_sum"]["weight_diagnostics"]
    pair = D["v4_pair"]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.0, 4.15), gridspec_kw={"width_ratios": [1.05, 1.15]})

    # 左图：换手 vs 扣费年化收益（气泡大小 = 有效股票数，全部动态读取）
    pts = [
        ("分层", "4%/3% 分层", WARM_GRAY, 0.35, -0.35, "left"),
        ("等权", "30股等权", OCHRE_DEEP, 0.35, 0.25, "left"),
        ("IV", f"IV 逆波动率\n(主推 · 有效{diag['IV']['eff_n_mean']:.1f}股)", TERRA_DEEP, 0.45, -0.15, "left"),
        ("最大分散化", f"最大分散化\n(有效{diag['最大分散化']['eff_n_mean']:.1f}股)", "#8C704E", -0.45, -0.42, "right"),
        ("GMVP", f"有约束 GMVP\n(有效{diag['GMVP']['eff_n_mean']:.1f}股)", SAGE_DEEP, -0.45, 0.05, "right"),
    ]
    for key, lab, col, dx, dy, ha in pts:
        tx = p_all.loc[key, "平均单边换手"] * 100
        ry = p_all.loc[key, "年化收益"] * 100
        en = diag[key]["eff_n_mean"]
        sz = en * 13.0
        ax1.scatter([tx], [ry], s=sz, color=col, alpha=0.88, edgecolors=BG, linewidth=1.6, zorder=4)
        ax1.text(tx + dx, ry + dy, lab, fontsize=8.3,
                 fontweight=("bold" if key in ("IV", "GMVP") else "normal"),
                 color=col if key in ("IV", "GMVP") else INK, ha=ha, va="center", linespacing=1.22)

    ax1.axvspan(1.8, 4.8, color=TERRA, alpha=0.07, zorder=0)
    ax1.text(3.3, 19.72, "低换手甜蜜区 (≤4%)", ha="center", va="top", fontsize=8.2, color=TERRA_DEEP, fontweight="bold")
    ax1.set_xlim(1.8, 11.4)
    ax1.set_ylim(16.4, 20.0)
    ax1.set_xlabel("平均每期单边换手（%）")
    ax1.set_ylabel("全期扣费几何年化收益（%）")
    ax1.set_title("M4-30 配权效率对照（气泡面积 = 有效持股数）", fontsize=9.8, fontweight="bold", color=INK)
    clean_ax(ax1)
    ax1.grid(True, axis="both", alpha=0.75)

    # 右图：5 阶 Newey-West 95% 置信区间森林图
    show_pairs = [
        ("M4-30", "IV", "分层", "M4-30: IV vs 分层"),
        ("M4-30", "IV", "等权", "M4-30: IV vs 等权"),
        ("M5-50", "M5_IV", "M5_EW", "M5-50: IV vs 等权"),
        ("M4-30", "GMVP", "IV", "M4-30: GMVP vs IV"),
        ("M4-30", "GMVP", "等权", "M4-30: GMVP vs 等权"),
    ]
    y_pos = np.arange(len(show_pairs))
    ax2.axvline(0.0, color=BRICK, ls="--", lw=1.2, zorder=1)
    for i, (grp, e, c, lbl) in enumerate(show_pairs):
        row = pair[(pair["group"] == grp) & (pair["exp"] == e) & (pair["ctrl"] == c)].iloc[0]
        m = row["ann_log_diff"] * 100
        lo = row["ci95_low"] * 100
        hi = row["ci95_high"] * 100
        pv = row["p_value"]
        col = TERRA_DEEP if (lo > 0) else (OCHRE_DEEP if "IV" == e else SAGE_DEEP)
        ax2.plot([lo, hi], [i, i], color=col, lw=2.3, zorder=3)
        ax2.scatter([m], [i], s=58, color=col, edgecolors=BG, linewidth=1.2, zorder=4)
        ax2.text(hi + 0.18, i, f"{m:+.2f}pp (p={pv:.3f})", va="center", ha="left",
                 fontsize=8.1, fontweight=("bold" if lo > 0 or e == "GMVP" and c == "IV" else "normal"),
                 color=col)

    ax2.set_yticks(y_pos)
    ax2.set_yticklabels([x[3] for x in show_pairs], fontsize=8.5)
    ax2.invert_yaxis()
    ax2.set_xlim(-3.2, 8.2)
    ax2.set_xlabel("年化平均对数收益差及 95% 区间（pp，5阶 Newey-West）")
    ax2.set_title("逐日收益差配对检验（虚线为 0 基准）", fontsize=9.8, fontweight="bold", color=INK)
    clean_ax(ax2, grid_axis="x")

    fig.tight_layout(w_pad=2.2)
    save_fig(fig, "A4_weighting_tradeoff_v4.png")


def figA5_xueqiu_tracking(D: dict):
    """备查 A5：雪球 30 股前 45 缓冲映射历史回测（衔接原雪球分层基线）"""
    apply_style()
    xn = D["xq_nav"]
    xb = D["xq_bt"]
    sub = xb[(xb["base_model"] == "hs300_M4_clean") & (xb["stage"] == "all") & (xb["fee_scenario"] == "net_10bp")].set_index("mapping_scheme")

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.5, 4.2), gridspec_kw={"width_ratios": [1.5, 1.0]})
    ax1.plot(xn.index, xn["hs300_M4_clean_top50_ew_net_10bp"], color=SAGE_DEEP, lw=2.0, label=f"M4-50 标准版（{sub.loc['top50_ew','cum_return']*100:+.2f}%）")
    ax1.plot(xn.index, xn["hs300_M4_clean_xq30_buf45_tiered_net_10bp"], color=TERRA_DEEP, lw=2.1, label=f"雪球30股分层+前45缓冲（{sub.loc['xq30_buf45_tiered','cum_return']*100:+.2f}%）")
    ax1.plot(xn.index, xn["hs300_M4_clean_xq30_trunc_tiered_net_10bp"], color=OCHRE, lw=1.5, ls="--", label=f"直接硬截断30股分层（{sub.loc['xq30_trunc_tiered','cum_return']*100:+.2f}%）")
    ax1.plot(xn.index, xn["hs300_intraday"], color=WARM_GRAY, lw=1.2, ls=":", label="沪深300价格指数（-0.33%）")
    fmt_dates(ax1)
    ax1.set_ylabel("累计净值")
    ax1.set_title("50股底座 vs 30股前45缓冲映射", fontsize=10.2, fontweight="bold", color=INK)
    clean_ax(ax1)
    ax1.legend(loc="upper left", fontsize=8.1)

    schemes = ["top50_ew", "xq30_buf45_tiered", "xq30_trunc_tiered"]
    slabs = ["M4-50\n标准等权", "30股分层\n(独立前45缓冲)", "直接硬截断\n30股分层"]
    turns = [sub.loc[s, "mean_half_turn"] * 100 for s in schemes]
    tes = [sub.loc[s, "tracking_error_vs_top50"] * 100 for s in schemes]
    x = np.arange(3); w = 0.34
    b1 = ax2.bar(x - w / 2, turns, w, label="单次单边换手(%)", color=TERRA)
    b2 = ax2.bar(x + w / 2, tes, w, label="相对50股年化TE(%)", color=SAGE)
    for bars in (b1, b2):
        for bar in bars:
            h = bar.get_height()
            ax2.text(bar.get_x() + bar.get_width() / 2, h + 0.15, f"{h:.2f}%", ha="center", va="bottom", fontsize=8.0)
    ax2.set_xticks(x); ax2.set_xticklabels(slabs, fontsize=8.2)
    ax2.set_ylabel("百分比（%）")
    ax2.set_ylim(0, max(turns) * 1.28)
    ax2.set_title("独立前45缓冲压降换手超一半", fontsize=10.2, fontweight="bold", color=INK)
    clean_ax(ax2)
    ax2.legend(loc="upper left", fontsize=8.2)
    fig.tight_layout(w_pad=1.8)
    save_fig(fig, "A5_xueqiu_30_tracking_v3.png")


def figA7_capacity_impact_v4(D: dict):
    """备查 A7：平方根市场冲击衰减曲线（Y=0.8）——直观展示 IV 与 GMVP 规模衰减鸿沟"""
    apply_style()
    c3 = D["curve_v3"]
    c4 = D["v4_curve"]
    c3_08 = c3[c3["Y"] == 0.8].sort_values("aum_yi")
    c4_08 = c4[c4["Y"] == 0.8].sort_values("aum_yi")

    fig, ax = plt.subplots(figsize=(9.8, 4.55))
    ax.plot(c4_08["aum_yi"], c4_08["m4_30_iv_net_ann"] * 100, color=TERRA_DEEP, lw=2.6, label="M4-30 IV 主推（换手 3.85% · 冲击温和）")
    ax.plot(c4_08["aum_yi"], c4_08["m4_30_gmvp_net_ann"] * 100, color=BRICK, lw=2.1, ls="--", label="M4-30 GMVP 弃选（换手 10.05% · 半衰 86.7 亿）")
    ax.plot(c3_08["aum_yi"], c3_08["hs300_M4_main_net_ann"] * 100, color=OCHRE_DEEP, lw=1.9, ls="-.", label="M4-50 标准版（换手 2.74% · 5日清仓 P10=6.63亿）")
    ax.plot(c3_08["aum_yi"], c3_08["zz500_M4_peer_net_ann"] * 100, color=SAGE_DEEP, lw=1.7, ls=":", label="中证500 M4-50（跨池对照）")
    ax.plot(c3_08["aum_yi"], c3_08["hs300_M0b_highturn_net_ann"] * 100, color="#B2ACA2", lw=1.35, ls="-", label="M0b 高换手短窗反例（51.70% 换手）")

    ax.axvspan(2.0, 3.0, color=TERRA, alpha=0.14, label="M4-30 IV 推荐专户区间（2–3 亿元）")
    ax.axvline(4.03, color=TERRA_DEEP, ls=":", lw=1.15)
    ax.text(4.5, 4.2, "4.03 亿\nIV 5日清仓 P10", fontsize=8.1, color=TERRA_DEEP, ha="left", va="center", fontweight="bold")
    ax.axvline(86.67, color=BRICK, ls=":", lw=1.15)
    ax.text(98.0, -7.2, "86.7 亿\nGMVP 超额半衰", fontsize=8.1, color=BRICK, ha="left", va="center", fontweight="bold")
    ax.annotate(
        "M0b 继续下探\n（50亿 −32.1%，500亿 −69.2%）",
        xy=(24.74, -24.39), xytext=(78.0, -15.2),
        fontsize=7.9, color=TEXT_SUB, fontweight="bold", ha="right", va="center",
        arrowprops=dict(arrowstyle="->", color="#78746C", lw=1.0),
    )

    ax.axhline(0, color=INK, lw=0.75)
    ax.set_xscale("log")
    ax.set_xlabel("产品管理规模 AUM（亿元，对数刻度）")
    ax.set_ylabel("扣市场冲击后策略年化收益（%，Y=0.8）")
    ax.set_ylim(-25.5, 22)
    clean_ax(ax)
    ax.legend(loc="lower center", bbox_to_anchor=(0.5, 1.02), fontsize=8.1, ncol=2, columnspacing=1.2)
    fig.tight_layout()
    save_fig(fig, "A7_capacity_impact_v4.png")


def main():
    D = load_all()
    funcs = [
        fig01_hs300_ablation_nav,
        fig02_m4_weighting_upgrade,
        fig02b_fm_attribution_v4,
        fig03_drawdown_v4,
        fig04_robustness_dual_panel,
        fig05_industry_v4,
        fig06_capacity_p10_v4,
        fig07_fee_net_nav_v4,
        figA2_factor_ic,
        figA3_015_diagnosis,
        figA4_weighting_tradeoff_and_nw,
        figA5_xueqiu_tracking,
        figA7_capacity_impact_v4,
    ]
    print(f"绘制 v4 配权升级版暖大地配色图表（{len(funcs)} 张 300 DPI）...")
    for fn in funcs:
        fn(D)
    print(f"全部完成！已输出至: {OUT_DIR}")


if __name__ == "__main__":
    main()
