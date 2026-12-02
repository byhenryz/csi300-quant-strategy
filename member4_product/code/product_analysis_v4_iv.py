# -*- coding: utf-8 -*-
"""
组员4 v4 配权升级版产品化评估脚本（基于上游审计归档的 M4-30 IV / GMVP / 分层 / 等权 & M5-50 IV）
- 严禁修改 01_组员上游交付/ 内任何文件，仅只读加载归档目标权重与逐日净值；
- 使用 m4_engine 相同撮合逻辑重建逐日实际开盘持仓权重 open_weights，并与归档净值作 atol=1e-10 机精级对账；
- 沿用组员 3 行业暴露口径（申万一级 + 45 天时效缺失记为“未分类”）计算 M4-30 各配权方案行业与金融占比；
- 沿用组员 4 product_analysis_v3.py 完全一致的 ADV20 参与率 P10 容量、多档规模超限、平方根冲击（Y=0.8）与四档高水位费率公式；
- 计算 5 阶 Newey-West 逐日净对数收益差配对检验；
- 所有输出写入 member4/results/v4_iv/，不覆盖原 v3 结果文件。

运行命令：
    .venv/bin/python code/product_analysis_v4_iv.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path
import numpy as np
import pandas as pd

import paths as P
from product_analysis import (
    build_impact_drag_coef,
    compute_liquidity_and_constraints,
    eval_net_ann_at_aum,
    simulate_fee_plan,
    solve_half_excess_capacity,
)
from product_analysis_v3 import calc_dual_sharpe, load_pool_liq_inputs, reconstruct_trades_from_ow

OUT_DIR = P.MEMBER4_DIR / "results" / "v4_iv"
OUT_DIR.mkdir(parents=True, exist_ok=True)

FINANCE_INDS = ["银行", "非银金融"]
STAMP_HALVING_DATE = pd.Timestamp("2023-08-28")


def load_hs300_replay_ctx(proc_dir: Path) -> dict:
    """加载沪深300行情、交易状态、申万行业映射与基准（与 m4_engine / run_backtest_v3 完全一致）。"""
    opens = pd.read_parquet(proc_dir / "matrix_open_hfq.parquet").sort_index()
    close = pd.read_parquet(proc_dir / "matrix_close_hfq.parquet").sort_index().ffill()
    opens.index = pd.to_datetime(opens.index)
    close.index = pd.to_datetime(close.index)
    codes = opens.columns

    panel = pd.read_parquet(
        proc_dir / "clean_daily_panel.parquet",
        columns=[
            "stock_code", "trade_date", "tradestatus", "is_st",
            "open", "preclose", "in_index_universe", "is_new_stock", "sw_l1_name",
        ],
    )
    panel["trade_date"] = pd.to_datetime(panel["trade_date"])

    def wide(key: str) -> pd.DataFrame:
        return panel.pivot(index="trade_date", columns="stock_code", values=key).reindex(
            index=opens.index, columns=codes
        )

    open_obs = pd.read_parquet(proc_dir / "matrix_open_quote_observed.parquet").sort_index()
    open_obs.index = pd.to_datetime(open_obs.index)
    open_obs = open_obs.reindex(index=opens.index, columns=codes).fillna(False).astype(bool)

    state = wide("tradestatus").astype(str).isin(["1", "1.0", "True"])
    st = wide("is_st").fillna(False).astype(bool)
    raw_open = wide("open")
    raw_preclose = wide("preclose")
    ind_map = wide("sw_l1_name").fillna("未分类")
    ok = state & open_obs & raw_open.gt(0)

    is_chinext_star = np.asarray(codes.str.startswith(("688", "300", "301", "302")), dtype=bool)
    threshold = np.where(is_chinext_star[None, :], 0.195, np.where(st.to_numpy(), 0.045, 0.095))
    move = (raw_open / raw_preclose - 1.0).to_numpy(dtype=float)

    in_univ = wide("in_index_universe").fillna(False).astype(bool).to_numpy()
    is_new = wide("is_new_stock").fillna(False).astype(bool).to_numpy()
    ok_arr = ok.to_numpy()

    buy_ok = pd.DataFrame(
        ok_arr & in_univ & (~st.to_numpy()) & (~is_new) & ~(move >= threshold),
        index=opens.index, columns=codes,
    )
    sell_ok = pd.DataFrame(
        ok_arr & ~(move <= -threshold),
        index=opens.index, columns=codes,
    )

    bench = pd.read_parquet(proc_dir / "benchmark_daily.parquet")
    b300 = bench[bench["benchmark_code"].astype(str) == "000300.SH"].copy()
    b300["trade_date"] = pd.to_datetime(b300["trade_date"])
    b300 = b300.sort_values("trade_date").set_index("trade_date")
    cal_df = b300.loc["2023-01-09":"2026-10-30"].copy()
    cal = cal_df.index
    assert len(cal) == 921, f"Expected 921 days, got {len(cal)}"

    hs_ret = cal_df["benchmark_close"].pct_change()
    hs_ret.iloc[0] = cal_df["benchmark_close"].iloc[0] / cal_df["benchmark_open"].iloc[0] - 1.0
    hs_nav = (1.0 + hs_ret).cumprod()

    return {
        "opens": opens,
        "close": close,
        "codes": codes,
        "buy_ok": buy_ok,
        "sell_ok": sell_ok,
        "ind_map": ind_map,
        "calendar": cal,
        "hs300_ret": hs_ret,
        "hs300_nav": hs_nav,
    }


def replay_with_open_weights(w_rebal: pd.DataFrame, mkt: dict, fee_scenario: str = "net_10bp") -> tuple[pd.DataFrame, pd.DataFrame]:
    """与 m4_engine.replay_account 完全一致的撮合循环，同时记录每日开盘成交后的实际持仓权重 ow_df。"""
    cal = mkt["calendar"]
    codes = mkt["codes"]
    opens = mkt["opens"]
    close = mkt["close"]
    buying = mkt["buy_ok"].reindex(index=cal).to_numpy()
    selling = mkt["sell_ok"].reindex(index=cal).to_numpy()
    weights_by_day = w_rebal.reindex(index=cal)

    cash = 1.0
    shares = np.zeros(len(codes), dtype=float)
    history = []
    ow_mat = np.zeros((len(cal), len(codes)), dtype=float)

    for pos, day in enumerate(cal):
        opening = opens.loc[day].to_numpy(dtype=float)
        mark = close.loc[day].to_numpy(dtype=float)
        held = shares > 0
        assert np.isfinite(opening[held]).all() and np.isfinite(mark[held]).all(), f"NaN held price on {day}"
        px = np.where(np.isfinite(opening) & (opening > 0), opening, 1.0)
        asset = cash + float(shares @ px)
        w = weights_by_day.iloc[pos]
        turn = np.nan

        if w.notna().any():
            value = shares * px
            desired = w.to_numpy(dtype=float) * asset
            sell = np.maximum(0.0, value - desired) * selling[pos]

            if fee_scenario == "gross":
                stamp = comm = slip = sell_cost = 0.0
            else:
                comm = 0.0003
                slip = 0.001
                stamp = 0.0005 if (fee_scenario == "net_histtax" and day >= STAMP_HALVING_DATE) else 0.001
                sell_cost = stamp + (1.0 - stamp) * (comm + slip)

            cash += float(sell.sum()) * (1.0 - sell_cost)
            shares = np.maximum(shares - sell / px, 0.0)

            need = np.maximum(0.0, desired - value) * buying[pos]
            total = float(need.sum()) * (1.0 + comm)
            paid = need * min(1.0, max(0.0, cash) / total) if total > 0 else need
            cash -= float(paid.sum()) * (1.0 + comm)
            assert cash >= -1e-10
            cash = max(0.0, cash)
            shares += paid / (px * (1.0 + slip))
            turn = (float(paid.sum()) + float(sell.sum())) / asset / 2.0

        post_open_asset = cash + float(shares @ px)
        if post_open_asset > 0:
            ow_mat[pos] = (shares * px) / post_open_asset
        nav = cash + float(shares @ np.nan_to_num(mark))
        history.append((day, nav, turn))

    hist_df = pd.DataFrame(history, columns=["date", "nav", "half_turn"]).set_index("date")
    ow_df = pd.DataFrame(ow_mat, index=cal, columns=codes)
    return hist_df, ow_df


def nw_paired_test(nav_a: pd.Series, nav_b: pd.Series, lags: int = 5) -> dict:
    """5 阶 Newey-West 逐日净对数收益差配对检验（与交接包 复现.py 公式一致）。"""
    rel = np.log(nav_a.to_numpy(dtype=float) / nav_b.to_numpy(dtype=float))
    daily = np.diff(rel, prepend=0.0)
    mean = float(daily.mean())
    res = daily - mean
    var = float(res @ res)
    for lag in range(1, lags + 1):
        var += 2.0 * (1.0 - lag / (lags + 1.0)) * float(res[lag:] @ res[:-lag])
    se = math.sqrt(max(var, 0.0)) / len(daily)
    p_val = math.erfc(abs(mean) / (math.sqrt(2.0) * se)) if se > 0 else 1.0
    return {
        "n_days": int(len(daily)),
        "ann_log_diff": 252.0 * mean,
        "ci95_low": 252.0 * (mean - 1.96 * se),
        "ci95_high": 252.0 * (mean + 1.96 * se),
        "p_value": p_val,
    }


def nav_drawdown_profile(s: pd.Series) -> dict:
    dd = s / s.cummax().clip(lower=1.0) - 1.0
    trough_dt = dd.idxmin()
    peak_dt = s.loc[:trough_dt].idxmax()
    min_dt = s.idxmin()
    return {
        "max_drawdown": float(dd.loc[trough_dt]),
        "peak_date": str(peak_dt.date()),
        "peak_nav": float(s.loc[peak_dt]),
        "trough_date": str(trough_dt.date()),
        "trough_nav": float(s.loc[trough_dt]),
        "min_nav": float(s.loc[min_dt]),
        "min_nav_date": str(min_dt.date()),
        "terminal_nav": float(s.iloc[-1]),
    }


def main():
    pkg = P.resolve_weighting_pkg_dir()
    print(f"1. 加载上游配权交接包（只读）: {pkg}")
    m4_arch_nav = pd.read_csv(pkg / "归档结果/M4扩展/逐日净值.csv", parse_dates=["日期"]).set_index("日期").sort_index()
    m4_arch_perf = pd.read_csv(pkg / "归档结果/M4扩展/分期绩效.csv")
    m4_arch_diag = pd.read_csv(pkg / "归档结果/M4扩展/逐期诊断.csv", parse_dates=["执行日"]).set_index("执行日").sort_index()
    m4_arch_tw = pd.read_csv(pkg / "归档结果/M4扩展/逐期目标权重.csv", dtype={"股票代码": str}, parse_dates=["执行日"])
    m5_arch_nav = pd.read_csv(pkg / "归档结果/M5/daily_nav_iv_compare.csv", index_col=0, parse_dates=True).sort_index()
    m5_arch_perf = pd.read_csv(pkg / "归档结果/M5/metrics_iv_compare.csv")

    # 读取组员1完整数据（含 matrix_amount 与 sw_l1_name）
    hs_proc = P.resolve_tushare_pool_processed("hs300")
    mkt = load_hs300_replay_ctx(hs_proc)
    pi_hs = load_pool_liq_inputs("hs300")
    exec_dates = sorted(m4_arch_tw["执行日"].unique())
    assert len(exec_dates) == 185, f"Expected 185 rebalance dates, got {len(exec_dates)}"

    # 2. 逐方案重建 open_weights 并与归档净值作机精级对账
    print("2. 重建 M4-30 五种配权的逐日实际开盘持仓，并与归档净值机精级对账 ...")
    schemes = ["分层", "等权", "IV", "GMVP", "最大分散化"]
    ow_map: dict[str, pd.DataFrame] = {}
    max_replay_err = {}
    for sc in schemes:
        w_rebal = m4_arch_tw.pivot(index="执行日", columns="股票代码", values=sc).reindex(columns=mkt["codes"]).fillna(0.0).sort_index()
        hist_df, ow_df = replay_with_open_weights(w_rebal, mkt, fee_scenario="net_10bp")
        err = float((hist_df["nav"] - m4_arch_nav[f"{sc}_net_10bp"]).abs().max())
        assert err < 1e-10, f"{sc} replay mismatch: {err}"
        max_replay_err[sc] = err
        ow_map[sc] = ow_df
        print(f"   {sc:<6s}: 净值最大偏差 = {err:.2e} (PASS)")

    # 3. 5 阶 Newey-West 配对检验
    print("3. 计算 5 阶 Newey-West 逐日净对数收益差配对检验 ...")
    pair_rows = []
    for grp, a_name, b_name, sa, sb in [
        ("M4-30", "IV", "等权", m4_arch_nav["IV_net_10bp"], m4_arch_nav["等权_net_10bp"]),
        ("M4-30", "IV", "分层", m4_arch_nav["IV_net_10bp"], m4_arch_nav["分层_net_10bp"]),
        ("M4-30", "GMVP", "IV", m4_arch_nav["GMVP_net_10bp"], m4_arch_nav["IV_net_10bp"]),
        ("M4-30", "GMVP", "等权", m4_arch_nav["GMVP_net_10bp"], m4_arch_nav["等权_net_10bp"]),
        ("M4-30", "GMVP", "分层", m4_arch_nav["GMVP_net_10bp"], m4_arch_nav["分层_net_10bp"]),
        ("M4-30", "最大分散化", "IV", m4_arch_nav["最大分散化_net_10bp"], m4_arch_nav["IV_net_10bp"]),
        ("M5-50", "M5_IV", "M5_EW", m5_arch_nav["IV_net_10bp"], m5_arch_nav["EW_net_10bp"]),
    ]:
        res = nw_paired_test(sa, sb, lags=5)
        pair_rows.append({"group": grp, "exp": a_name, "ctrl": b_name, **res})
    pair_df = pd.DataFrame(pair_rows)
    pair_df.to_csv(OUT_DIR / "m4_iv_paired_tests.csv", index=False, encoding="utf-8-sig")

    # 4. 申万一级行业暴露（全期均值 + 最新 2026-10-30 + 金融合计 + 银行单行业 >35% 天数占比）
    print("4. 计算 M4-30 各配权方案申万一级行业暴露与金融集中度 ...")
    ind_rows = []
    ind_summary = {}
    ind_map_aligned = mkt["ind_map"].reindex(index=mkt["calendar"], columns=mkt["codes"])
    for sc in ["分层", "等权", "IV", "GMVP", "最大分散化"]:
        ow = ow_map[sc]
        daily_ind = {}
        for d in ow.index:
            w_d = ow.loc[d]
            nz = w_d[w_d > 0]
            daily_ind[d] = nz.groupby(ind_map_aligned.loc[d, nz.index]).sum()
        idf = pd.DataFrame(daily_ind).T.sort_index().fillna(0.0)
        for scope, ser in [("full_mean", idf.mean()), ("latest_20261030", idf.iloc[-1])]:
            for ind_name, val in ser.items():
                ind_rows.append({"scheme": sc, "scope": scope, "sw_l1_name": ind_name, "weight": float(val)})
        fin_series = idf[[c for c in FINANCE_INDS if c in idf.columns]].sum(axis=1)
        bank_series = idf["银行"] if "银行" in idf.columns else pd.Series(0.0, index=idf.index)
        nonbank_series = idf["非银金融"] if "非银金融" in idf.columns else pd.Series(0.0, index=idf.index)
        ind_summary[sc] = {
            "bank_full_mean": float(bank_series.mean()),
            "nonbank_full_mean": float(nonbank_series.mean()),
            "finance_full_mean": float(fin_series.mean()),
            "bank_latest": float(bank_series.iloc[-1]),
            "nonbank_latest": float(nonbank_series.iloc[-1]),
            "finance_latest": float(fin_series.iloc[-1]),
            "bank_max": float(bank_series.max()),
            "bank_over_35pct_days": int((bank_series > 0.35).sum()),
            "bank_over_35pct_ratio": float((bank_series > 0.35).mean()),
            "unclassified_full_mean": float(idf["未分类"].mean()) if "未分类" in idf.columns else 0.0,
        }
    ind_df = pd.DataFrame(ind_rows)
    ind_df.to_csv(OUT_DIR / "m4_iv_industry_exposure.csv", index=False, encoding="utf-8-sig")

    # 5. ADV20 流动性容量 P10、多档规模 5% 参与率超限与平方根冲击曲线（Y=0.8）
    print("5. 计算 M4-30（IV / GMVP / 等权 / 分层）容量硬约束、多档超限与平方根冲击衰减 ...")
    cap_dfs = []
    liq_rows = []
    stress_rows = []
    drag_coefs = {}
    ret_map = {}
    strat_ann_map = {}
    bench_nav = mkt["hs300_nav"]
    bench_ann = float(bench_nav.iloc[-1] ** (252.0 / len(bench_nav)) - 1.0)

    aum_stress_grid = [1.0, 2.0, 3.0, 5.0, 10.0]
    for sc, tag in [("IV", "m4_30_iv"), ("GMVP", "m4_30_gmvp"), ("等权", "m4_30_ew"), ("分层", "m4_30_tiered")]:
        ow = ow_map[sc]
        dw_df, wafter_df = reconstruct_trades_from_ow(ow, exec_dates, pi_hs["open_hfq"])
        liq_st, cap_df = compute_liquidity_and_constraints(tag, dw_df, wafter_df, pi_hs["adv20_prior"])
        liq_st["scheme"] = sc
        liq_rows.append(liq_st)
        cap_df["scheme"] = sc
        cap_dfs.append(cap_df)

        adv_aligned = pi_hs["adv20_prior"].reindex(index=dw_df.index, columns=dw_df.columns)
        dw_reg = dw_df.iloc[1:]
        adv_reg = adv_aligned.iloc[1:]
        for aum_yi in aum_stress_grid:
            aum = aum_yi * 1e8
            part_1d = (dw_reg * aum / adv_reg).replace([np.inf, -np.inf], np.nan).max(axis=1)
            liq_5d = (wafter_df * aum / (5.0 * adv_aligned)).replace([np.inf, -np.inf], np.nan).max(axis=1)
            days_rebal = part_1d / 0.05
            days_liq = (wafter_df * aum / (0.05 * adv_aligned)).replace([np.inf, -np.inf], np.nan).max(axis=1)
            stress_rows.append({
                "model": tag, "scheme": sc, "aum_yi": aum_yi,
                "n_reg_rebal": int(len(dw_reg)),
                "breach_1d_5pct_cnt": int((part_1d > 0.05).sum()),
                "breach_1d_5pct_ratio": float((part_1d > 0.05).mean()),
                "breach_3d_5pct_cnt": int((part_1d / 3.0 > 0.05).sum()),
                "breach_3d_5pct_ratio": float((part_1d / 3.0 > 0.05).mean()),
                "max_part_1d_p90": float(part_1d.quantile(0.90)),
                "max_part_1d_max": float(part_1d.max()),
                "req_days_5pct_p90": float(days_rebal.quantile(0.90)),
                "req_days_5pct_max": float(days_rebal.max()),
                "n_all_periods": int(len(wafter_df)),
                "breach_5d_liq_cnt": int((liq_5d > 0.05).sum()),
                "breach_5d_liq_ratio": float((liq_5d > 0.05).mean()),
                "max_liq_days_5pct": float(days_liq.max()),
            })

        drag_coefs[tag] = build_impact_drag_coef(dw_df, pi_hs["adv20_prior"], pi_hs["sigma20_prior"], mkt["calendar"])
        s_nav = m4_arch_nav[f"{sc}_net_10bp"]
        sr = s_nav.pct_change(); sr.iloc[0] = s_nav.iloc[0] - 1.0
        ret_map[tag] = sr
        strat_ann_map[tag] = float(s_nav.iloc[-1] ** (252.0 / len(s_nav)) - 1.0)

    cap_all_df = pd.concat(cap_dfs, ignore_index=True)
    cap_all_df.to_csv(OUT_DIR / "m4_iv_capacity_constraints.csv", index=False, encoding="utf-8-sig")
    stress_df = pd.DataFrame(stress_rows)
    stress_df.to_csv(OUT_DIR / "m4_iv_capacity_stress.csv", index=False, encoding="utf-8-sig")
    pd.DataFrame(liq_rows).to_csv(OUT_DIR / "m4_iv_liquidity_profile.csv", index=False, encoding="utf-8-sig")

    log_grid = np.geomspace(1e7, 5e10, 35)
    milestones = np.array([1e7, 5e7, 1e8, 2e8, 3e8, 5e8, 1e9, 2e9, 5e9, 1e10, 2e10, 5e10])
    aum_grid = np.unique(np.sort(np.concatenate([log_grid, milestones])))
    curve_rows = []
    curve_tags = ["m4_30_iv", "m4_30_gmvp", "m4_30_ew"]
    for y_coef in [0.5, 0.8, 1.0]:
        for aum in aum_grid:
            row = {"Y": y_coef, "aum_yuan": float(aum), "aum_yi": float(aum / 1e8)}
            for tag in curve_tags:
                net_a = eval_net_ann_at_aum(ret_map[tag], drag_coefs[tag], aum, y_coef)
                row[f"{tag}_net_ann"] = net_a
                row[f"{tag}_drag_ann"] = strat_ann_map[tag] - net_a
                row[f"{tag}_excess_ann"] = net_a - bench_ann
            curve_rows.append(row)
    curve_df = pd.DataFrame(curve_rows)
    curve_df.to_csv(OUT_DIR / "m4_iv_capacity_curve.csv", index=False, encoding="utf-8-sig")

    half_caps = {}
    for tag in curve_tags:
        half_caps[tag] = {}
        for y_coef in [0.5, 0.8, 1.0]:
            cap_yuan = solve_half_excess_capacity(ret_map[tag], drag_coefs[tag], strat_ann_map[tag], bench_ann, y_coef)
            half_caps[tag][f"Y_{y_coef}"] = float(cap_yuan / 1e8) if cap_yuan is not None else None

    # 6. 四档高水位产品费率模拟（M4-30 IV net_10bp / net_histtax & M4-30 GMVP net_10bp）
    print("6. 计算 M4-30 IV（及 GMVP 对照）四档高水位法产品费率净值 ...")
    fee_specs = [
        ("A", "方案A 标准份额", 0.010, 0.002, 0.20, "abs_hwm", "绝对收益高水位×20%(年度计提)"),
        ("B", "方案B 超额计提", 0.010, 0.002, 0.20, "excess_hwm", "相对基准超额高水位×20%(年度计提)"),
        ("C", "方案C 机构份额", 0.006, 0.0015, 0.15, "excess_hwm", "相对基准超额高水位×15%(年度计提)"),
        ("D", "方案D 纯管理费", 0.015, 0.002, 0.0, "none", "无业绩报酬"),
    ]
    fee_rows = []
    inv_nav = pd.DataFrame({"hs300_intraday": bench_nav}, index=mkt["calendar"])
    br = bench_nav.pct_change(); br.iloc[0] = bench_nav.iloc[0] - 1.0

    for skey, s_nav in [
        ("m4_30_iv_net10bp", m4_arch_nav["IV_net_10bp"]),
        ("m4_30_iv_histtax", m4_arch_nav["IV_net_histtax"]),
        ("m4_30_gmvp_net10bp", m4_arch_nav["GMVP_net_10bp"]),
    ]:
        sr = s_nav.pct_change(); sr.iloc[0] = s_nav.iloc[0] - 1.0
        g_st = calc_dual_sharpe(sr)
        ex_r = sr - br
        te_g = float(ex_r.std(ddof=1) * np.sqrt(252.0))
        ir_g = float((ex_r.mean() / ex_r.std(ddof=1)) * np.sqrt(252.0))
        fee_rows.append({
            "series": skey, "plan_id": "Gross", "plan_name": "策略净值(未扣产品费)",
            "mgmt_fee": 0.0, "custody_fee": 0.0, "perf_fee_rate": 0.0, "perf_basis": "无(已含交易成本)",
            **g_st, "tracking_error": te_g, "info_ratio": ir_g,
            "fixed_fee_cum_drag": 0.0, "perf_fee_cum_paid": 0.0, "total_fee_cum_drag": 0.0, "ann_fee_drag": 0.0,
        })
        if skey == "m4_30_iv_net10bp":
            inv_nav["M4_30_IV_net10bp"] = s_nav
        for pid, pname, mf, cf, pr, pmode, pbasis in fee_specs:
            mtm_s, cryst_s, st = simulate_fee_plan(s_nav, bench_nav, mf + cf, pr, pmode)
            mr = mtm_s.pct_change(); mr.iloc[0] = mtm_s.iloc[0] - 1.0
            ds = calc_dual_sharpe(mr)
            ex_m = mr - br
            te_m = float(ex_m.std(ddof=1) * np.sqrt(252.0))
            ir_m = float((ex_m.mean() / ex_m.std(ddof=1)) * np.sqrt(252.0))
            fee_rows.append({
                "series": skey, "plan_id": pid, "plan_name": pname,
                "mgmt_fee": mf, "custody_fee": cf, "perf_fee_rate": pr, "perf_basis": pbasis,
                **ds, "tracking_error": te_m, "info_ratio": ir_m,
                "fixed_fee_cum_drag": st["fixed_fee_cum_drag"],
                "perf_fee_cum_paid": st["perf_fee_cum_paid"],
                "total_fee_cum_drag": st["total_fee_cum_drag"],
                "ann_fee_drag": float(g_st["ann_geom"] - ds["ann_geom"]),
            })
            if skey == "m4_30_iv_net10bp":
                inv_nav[f"plan_{pid}"] = mtm_s
                inv_nav[f"plan_{pid}_cryst"] = cryst_s

    fee_df = pd.DataFrame(fee_rows)
    fee_df.to_csv(OUT_DIR / "m4_iv_fee_analysis.csv", index=False, encoding="utf-8-sig")
    inv_nav.to_csv(OUT_DIR / "m4_iv_investor_nav.csv", encoding="utf-8-sig")

    # 7. 汇总诊断与峰值回撤档案
    diag_summary = {}
    for sc in schemes:
        diag_summary[sc] = {
            "max_single_weight_mean": float(m4_arch_diag[f"{sc}_最大单股"].mean()),
            "max_single_weight_max": float(m4_arch_diag[f"{sc}_最大单股"].max()),
            "eff_n_mean": float(m4_arch_diag[f"{sc}_有效股票数"].mean()),
            "eff_n_min": float(m4_arch_diag[f"{sc}_有效股票数"].min()),
            "hit_cap7_mean": float(m4_arch_diag[f"{sc}_触及上限数"].mean()),
            "hit_cap7_max": int(m4_arch_diag[f"{sc}_触及上限数"].max()),
        }

    dd_profiles = {sc: nav_drawdown_profile(m4_arch_nav[f"{sc}_net_10bp"]) for sc in schemes}
    dd_profiles["hs300_intraday"] = nav_drawdown_profile(bench_nav)

    def get_cap(tag, ctype, win):
        sub = cap_all_df[(cap_all_df["model"] == tag) & (cap_all_df["constraint_type"] == ctype) & (cap_all_df["participation_rate"] == 0.05) & (cap_all_df["window_days"] == win)]
        return float(sub["p10_yi"].iloc[0]), float(sub["median_yi"].iloc[0])

    cap_highlights = {}
    for tag in ["m4_30_iv", "m4_30_gmvp", "m4_30_ew", "m4_30_tiered"]:
        p1, m1 = get_cap(tag, "rebalance_participation", 1)
        p3, m3 = get_cap(tag, "rebalance_participation", 3)
        p5, m5 = get_cap(tag, "liquidation_5d", 5)
        cap_highlights[tag] = {
            "p10_1d_5pct_yi": p1, "med_1d_5pct_yi": m1,
            "p10_3d_5pct_yi": p3, "med_3d_5pct_yi": m3,
            "p10_5d_liq_yi": p5, "med_5d_liq_yi": m5,
            "half_excess_Y08_yi": half_caps.get(tag, {}).get("Y_0.8"),
        }

    summary = {
        "version": "v4.0_M4_30_IV_upgrade",
        "replay_verification_max_abs_err": max_replay_err,
        "drawdown_profiles": dd_profiles,
        "weight_diagnostics": diag_summary,
        "paired_tests": pair_rows,
        "industry_summary": ind_summary,
        "capacity_highlights": cap_highlights,
        "capacity_stress_test": stress_rows,
        "fee_m4_30_iv_net10bp": fee_df[fee_df["series"] == "m4_30_iv_net10bp"].to_dict(orient="records"),
        "fee_m4_30_gmvp_net10bp": fee_df[fee_df["series"] == "m4_30_gmvp_net10bp"].to_dict(orient="records"),
        "m5_iv_compare": m5_arch_perf[m5_arch_perf["fee_scenario"] == "net_10bp"].to_dict(orient="records"),
    }
    (OUT_DIR / "m4_iv_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n===== 1. M4-30 配权回撤峰谷档案 =====")
    for sc in ["分层", "等权", "IV", "GMVP", "最大分散化"]:
        p = dd_profiles[sc]
        print(f"  {sc:<6s}: MaxDD={p['max_drawdown']*100:.2f}% (峰 {p['peak_date']} {p['peak_nav']:.4f} -> 谷 {p['trough_date']} {p['trough_nav']:.4f}) | 最低净值 {p['min_nav']:.4f} ({p['min_nav_date']})")

    print("\n===== 2. 5 阶 Newey-West 配对检验 =====")
    print(pair_df.to_string(index=False))

    print("\n===== 3. 行业与金融合计集中度 =====")
    for sc, v in ind_summary.items():
        print(f"  {sc:<6s}: 金融均值={v['finance_full_mean']*100:.1f}% (银行 {v['bank_full_mean']*100:.1f}% + 非银 {v['nonbank_full_mean']*100:.1f}%) | 期末金融={v['finance_latest']*100:.1f}% | 银行>35%天数={v['bank_over_35pct_days']}/921 ({v['bank_over_35pct_ratio']*100:.1f}%) | 未分类={v['unclassified_full_mean']*100:.1f}%")

    print("\n===== 4. 容量 P10 与多档规模超限（5%参与率） =====")
    for tag, h in cap_highlights.items():
        print(f"  {tag:<14s}: 1日P10={h['p10_1d_5pct_yi']:.2f}亿 | 3日P10={h['p10_3d_5pct_yi']:.2f}亿 | 5日清仓P10={h['p10_5d_liq_yi']:.2f}亿 | 半衰Y=0.8={h['half_excess_Y08_yi']}")
    print(stress_df[stress_df["model"].isin(["m4_30_iv", "m4_30_gmvp"])][
        ["model", "aum_yi", "breach_1d_5pct_cnt", "breach_3d_5pct_cnt", "breach_5d_liq_cnt", "max_liq_days_5pct"]
    ].to_string(index=False))

    print("\n===== 5. M4-30 IV 四档高水位费后净值（net_10bp） =====")
    fv = fee_df[fee_df["series"] == "m4_30_iv_net10bp"][["plan_id", "plan_name", "cum_return", "ann_geom", "sharpe_arith_rf0", "max_drawdown", "info_ratio", "ann_fee_drag"]].copy()
    for c in ["cum_return", "ann_geom", "max_drawdown", "ann_fee_drag"]:
        fv[c] = (fv[c] * 100).map(lambda x: f"{x:+.2f}%" if c in ("cum_return", "ann_geom") else f"{x:.2f}%")
    fv["sharpe_arith_rf0"] = fv["sharpe_arith_rf0"].map(lambda x: f"{x:.3f}")
    fv["info_ratio"] = fv["info_ratio"].map(lambda x: f"{x:.3f}")
    print(fv.to_string(index=False))
    print(f"\n全部 v4 产品化测算已输出至: {OUT_DIR}")


if __name__ == "__main__":
    main()
