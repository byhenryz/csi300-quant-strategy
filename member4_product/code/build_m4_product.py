"""Rebuild the inline dataset and validate the offline M4 workbench.
Run with python3 or the member4 research venv (Pillow, pandas, pyarrow, scipy).
The HTML owns the interface. Refresh a public copy with --page PATH --public
to omit the private file-level source inventory.
"""
import argparse
import base64
import csv
import hashlib
import io
import json
import math
import os
import re
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# Prefer the existing research environment when the invoking Python lacks parquet support.
import importlib.util
if __name__ == "__main__" and any(importlib.util.find_spec(p) is None for p in ("numpy", "pandas", "pyarrow", "PIL", "scipy")):
    python = HERE.parent / "member4/.venv/bin/python"
    if python.is_file() and Path(sys.executable) != python:
        os.execv(str(python), [str(python), "-B", __file__])
from PIL import Image

sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent / "member4" / "code"))
import paths

PAGE = HERE / "M4价值低波精选_策略产品页.html"
SOURCES = set()


def rows(file):
    SOURCES.add(str(file.relative_to(paths.WORKSPACE_ROOT)))
    with file.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def load_json(file):
    SOURCES.add(str(file.relative_to(paths.WORKSPACE_ROOT)))
    return json.loads(file.read_text(encoding="utf-8"))


def series(table, column):
    values = [float(row[column]) for row in table]
    assert all(math.isfinite(x) and x > 0 for x in values)
    return [round(x, 8) for x in values]


def build_lineage(dates, turns, capacities, snow):
    """Check the locked panels and the actual signal/execution pairs in each ledger."""
    import pyarrow.parquet as pq

    audit = load_json(paths.resolve_member3_dir("v3") / "results/audit_summary_v3.json")
    assert set(audit) == {"hs300_clean", "hs300_full", "zz500"}
    assert all(a["n_days"] == len(dates) == 921 and a["max_ledger_residual"] == 0 for a in audit.values())
    books = {(r["experiment"], r["model"], r["fee_scenario"]) for r in turns}
    assert len(books) == 63
    for experiment, ledger in audit.items():
        assert {m for exp, m, _fee in books if exp == experiment} == set(ledger["models"])
    pools = {}
    for pool in ("hs300", "zz500"):
        processed = paths.resolve_tushare_pool_processed(pool)
        signals = paths.resolve_member2_tushare_pool(pool)
        config = load_json(signals / "results/model_config_v3.json")
        meta = load_json(paths.resolve_member1_metadata(pool))
        assert meta == config["data"] and meta["universe_index"] == pool
        assert config["model_formulas"]["M4"] == "mean(bp,ep,lowvol,lowturn)"
        assert (config["frequency"], config["top"], config["keep"]) == (5, 50, 75)
        manifest = config["sha256"]
        for name, expected in manifest.items():
            digest = hashlib.sha256()
            with (processed / name).open("rb") as stream:
                for block in iter(lambda: stream.read(1 << 20), b""):
                    digest.update(block)
            assert digest.hexdigest() == expected, f"{pool}/{name}: SHA-256 mismatch"
        assert "historical_constituents.parquet" in manifest
        calendar = [day.date().isoformat() for day in pq.read_table(
            processed / "benchmark_daily.parquet", columns=["trade_date"],
            filters=[("benchmark_code", "=", "000300.SH" if pool == "hs300" else "000905.SH")])["trade_date"].to_pylist()]
        assert calendar == sorted(set(calendar)) and len(calendar) == meta["dates"]
        next_open = dict(zip(calendar, calendar[1:]))
        assert [d for d in calendar if dates[0] <= d <= dates[-1]] == dates
        selections = rows(signals / "results/selection.csv")
        selected = [int(r["id"]) for r in selections if r["decision"] == "selected"]
        assert {int(r["id"]) for r in selections} == set(range(1, 102))
        assert set(selected) == {int(k) for k in config["selected_directions"]}
        sources = [(pool if pool == "zz500" else "hs300_full", signals / "signals/target_weights_v3.csv")]
        if pool == "hs300":
            sources.append(("hs300_clean", signals / "clean_015/target_weights.csv"))
        schedules = []
        for exp, file in sources:
            targets = rows(file)
            for model in audit[exp]["models"]:
                pairs = {(r["signal_date"], r["execution_date"]) for r in targets if r["model"] == model}
                execution = {r["execution_date"] for r in turns if r["experiment"] == exp and r["model"] == model}
                assert len(pairs) == len(execution) == 185
                assert all(next_open[signal] == trade for signal, trade in pairs)
                assert {trade for _, trade in pairs} == execution
                schedules.append(sorted(pairs))
        assert all(s == schedules[0] for s in schedules)
        pools[pool] = dict(locks=len(manifest), stocks=meta["stocks"], days=meta["dates"],
                           hash=manifest["historical_constituents.parquet"], selected=sorted(selected),
                           candidates=len(selections), first=schedules[0][0], executions=len(schedules[0]))
    live = load_json(paths.MEMBER4_DIR / "xueqiu/live_m4_20261125_audit.json")["hs300"]
    ops = [live[f"zh3689205_{k}_count"] for k in ("sell", "buy", "kept")]
    assert sum(ops) == 34 and snow["switch"] == live["signal_date"]
    assert capacities[5][0][1] == 184
    return dict(pools=pools, days=len(dates), ledgers=len(books), residual=max(
        a["max_ledger_residual"] for a in audit.values()), operations=ops, switch=snow["switch"],
        regular=capacities[5][0][1], first=dates[0], last=dates[-1])




def build_factor_attr():
    import pandas as pd

    pools = ("hs300", "zz500")
    stages = ("train", "validation", "seen")
    factors = ("bp", "ep", "lowvol_60", "lowturn_20", "small", "eb_proxy", "new012_amt_ema10", "alpha040")
    components = ("market_intercept", "factor_bp", "factor_ep", "factor_lowvol_60", "factor_lowturn_20",
                  "factor_small", "factor_eb_proxy", "factor_new012_amt_ema10", "specific_residual_and_timing", "transaction_cost")
    # Use the original cross-sectional rank correlation with pairwise masking and a 30-stock minimum.
    sys.path.insert(0, str(paths.resolve_member2_tushare_pool("hs300").parent / "code"))
    try:
        from run_pool import rank_ic, STAGES
    finally:
        sys.path.pop(0)
    result = {}
    m3 = paths.resolve_member3_dir("v3") / "results"
    attribution = rows(m3 / "decomp_v3.csv")
    overnight = rows(m3 / "overnight_intraday_v3.csv")
    for pool in pools:
        root = paths.resolve_member2_tushare_pool(pool)
        folder = root / "results"
        info = result[pool] = {}
        selected = sorted(rows(folder / "selection.csv"), key=lambda r: int(r["id"]))
        training = {int(r["id"]): r for r in rows(folder / "alpha101_ic.csv") if r["stage"] == "train" and r["horizon"] == "5"}
        assert [int(r["id"]) for r in selected] == list(range(1, 102)) == sorted(training)
        screen = info["screen"] = []
        for row in selected:
            num = int(row["id"])
            assert row["stage"] == "train" and row["horizon"] == "5"
            assert all(row[k] == v for k, v in training[num].items())
            assert row["decision"] in {"selected", "quota", "holm", "coverage", "proxy", "correlated"}
            assert 0 <= float(row["coverage"]) <= 1 and 0 <= float(row["holm_p"]) <= 1
            vals = [float(row[k]) if row[k] else None for k in ("mean_ic", "icir", "hac_t", "holm_p", "coverage")]
            screen.append([*vals, row["decision"], int(row["n"])])
        source_ic = rows(folder / "factor_ic_v3.csv")
        ic = {(r["stage"], r["factor"]): float(r["mean_ic"]) for r in source_ic if r["horizon"] == "5"}
        info["ic"] = {s: [ic[s, f] for f in factors] for s in stages}
        source_corr = {(r["stage"], tuple(sorted((r["factor_a"], r["factor_b"])))): r
                       for r in rows(folder / "factor_corr_v3.csv")}
        exposures = {}
        for factor in factors:
            file = root / "signals" / f"factor_{factor}.parquet"
            SOURCES.add(str(file.relative_to(paths.WORKSPACE_ROOT)))
            exposures[factor] = pd.read_parquet(file)
        corr = info["corr"] = {s: [] for s in stages}
        for i, first in enumerate(factors):
            for second in factors[i:]:
                daily = rank_ic(exposures[first], exposures[second])
                for stage, sub in (("all", daily), ("train", daily.loc[:"2022"])):
                    ref = source_corr[stage, tuple(sorted((first, second)))]
                    assert sub.count() == int(ref["n_days"])
                    assert math.isclose(sub.mean(), float(ref["mean_rank_corr"]), abs_tol=1e-10)
                for stage in stages:
                    start, end = STAGES[stage]
                    value = float(daily.loc[start:end].mean())
                    assert -1.0000001 <= value <= 1.0000001
                    corr[stage].append(value)
        wf, fm = {}, {}
        for model in ("M4", "M5", "M1", "M0b"):
            exp = "zz500" if pool == "zz500" else ("hs300_full" if model == "M0b" else "hs300_clean")
            hits = [r for r in overnight if (r["experiment"], r["model"]) == (exp, model)]
            assert len(hits) == 1
            o, d, c, n, err = [float(hits[0][k]) for k in ("cum_overnight", "cum_intraday", "cum_cost", "cum_total", "closure_error")]
            assert abs(o + d - c - n) < 1e-14 and abs(err) < 1e-14
            wf[model] = [o, d, -c, n, err]
            if model != "M0b":
                terms = {r["component"]: float(r["ann_arith_pct"]) for r in attribution if (r["experiment"], r["model"]) == (exp, model)}
                fm[model] = [terms[c] for c in components]
                assert math.isclose(sum(fm[model]), terms["net_total_actual"], abs_tol=1e-10)
        info.update(water=wf, fm=fm)
    return result




def build_ledger_cap():
    """Rebuild the 21 additional constant-5bp tax ledgers with the owning v3 engine."""
    import importlib.util
    import pandas as pd

    engine_path = paths.resolve_member3_dir("v3") / "code/run_backtest_v3.py"
    spec = importlib.util.spec_from_file_location("product_ledger_engine", engine_path)
    engine = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(engine)
    assert (engine.COMMISSION, engine.SLIPPAGE, engine.STAMP_FULL, engine.STAMP_HALF) == (.0003, .001, .001, .0005)
    SOURCES.add(str(engine_path.relative_to(paths.WORKSPACE_ROOT)))
    m3 = paths.resolve_member3_dir("v3") / "results"
    metrics = rows(m3 / "metrics_v3.csv")
    turnover = rows(m3 / "turnover_v3.csv")
    fields = ("cum_return", "ann_geom", "sharpe_arith_rf0", "max_drawdown",
              "dd_recovery_days", "ir_vs_benchmark", "ann_half_turn")
    def metric_values(row):
        return [round(float(row[k]), 8) if pd.notna(row[k]) and row[k] != "" else None for k in fields]

    saved = {(r["experiment"], r["model"], r["fee_scenario"], r["stage"]): metric_values(r)
             for r in metrics}
    assert len(saved) == len(metrics) == 189
    out = {"experiments": {}, "impact": {}, "fields": list(fields)}
    timeline = None
    turn_dates = sorted({r["execution_date"] for r in turnover})
    assert len(turn_dates) == 185
    turns = {}
    for r in turnover:
        turns.setdefault((r["experiment"], r["model"], r["fee_scenario"]), {})[r["execution_date"]] = float(r["half_turn"])
    assert len(turnover) == 63 * 185 and len(turns) == 63
    for pool_key, code, experiments in (("hs300", "000300.SH", ("hs300_clean", "hs300_full")),
                                        ("zz500", "000905.SH", ("zz500",))):
        ctx = engine.load_pool_context(paths.resolve_tushare_pool_processed(pool_key), code)
        for exp in experiments:
            rel = "clean_015/target_weights.csv" if exp == "hs300_clean" else "signals/target_weights_v3.csv"
            target = paths.resolve_member2_tushare_pool(pool_key) / rel
            SOURCES.add(str(target.relative_to(paths.WORKSPACE_ROOT)))
            weights = pd.read_csv(target, dtype={"stock_code": str}, parse_dates=["execution_date"])
            daily = rows(m3 / f"daily_nav_{exp}.csv")
            dates = [r["date"] for r in daily]
            assert dates == ctx["calendar"].strftime("%Y-%m-%d").tolist()
            if timeline is None:
                timeline = dates
                out["exec"] = [dates.index(d) for d in turn_dates]
            assert dates == timeline and len(dates) == 921
            experiment = out["experiments"][exp] = {}
            for model, frame in weights.groupby("model"):
                target_weights = frame.pivot(index="execution_date", columns="stock_code", values="target_weight").reindex(columns=ctx["codes"]).fillna(0.0)
                # Compare the source engine and its frozen inputs before using the additional scenario.
                if model == "M4":
                    check = engine.replay_account_exact(target_weights, "net_10bp", ctx)["nav"]
                    assert max(abs(a - float(b["M4_net_10bp"])) for a, b in zip(check, daily)) < 1e-9
                # In this engine, non-gross scenarios other than net_10bp use STAMP_HALF after TAX_CUT.
                old_cut = engine.TAX_CUT
                try:
                    engine.TAX_CUT = ctx["calendar"][0]
                    fixed = engine.replay_account_exact(target_weights, "net_5bp", ctx)
                finally:
                    engine.TAX_CUT = old_cut
                assert fixed["ledger"]["residual"].abs().max() < 1e-12
                ft = fixed["turnover"].set_index("execution_date")["half_turn"]
                assert ft.index.strftime("%Y-%m-%d").tolist() == turn_dates
                for metric in engine.compute_stage_metrics(fixed["nav"], ctx["bench_ret"], ft):
                    saved[(exp, model, "net_5bp", metric["stage"])] = metric_values(metric)
                curves = experiment[model] = {}
                gross = [float(r[f"{model}_gross"]) for r in daily]
                for fee in ("gross", "net_5bp", "net_10bp", "net_histtax"):
                    navs = list(fixed["nav"]) if fee == "net_5bp" else [float(r[f"{model}_{fee}"]) for r in daily]
                    risk = {st: saved[(exp, model, fee, st)] for st in ("all", "validation", "seen")}
                    assert all(math.isfinite(v) and v > 0 for v in navs)
                    assert abs(navs[-1] - 1 - risk["all"][0]) < 1e-7
                    assert abs((1+risk["validation"][0])*(1+risk["seen"][0])-navs[-1]) < 4e-8
                    # Store NAV in millionths. Fee-series ratios to gross change mainly on execution dates.
                    values = [round(v * 1e6) for v in navs] if fee == "gross" else [round(v/g * 1e6) for v, g in zip(navs, gross)]
                    series_pack = [values[0], *[b-a for a,b in zip(values, values[1:])]]
                    curves[fee] = {"n": series_pack, "m": risk}
                    if model in ("M1","M4","M0b"):
                        tr = list(ft) if fee == "net_5bp" else [turns[(exp,model,fee)][d] for d in turn_dates]
                        assert all(0 <= v <= 1.000001 for v in tr)
                        assert abs(sum(tr)*252/len(navs)-risk["all"][-1]) < 1e-7
                        curves[fee]["t"] = [round(v * 1e6) for v in tr]
        del ctx
    assert len(saved) == 252 and sum(map(len, out["experiments"].values())) == 21
    source = rows(paths.MEMBER4_DIR / "results/capacity_curve_v3.csv")
    for coef in ("0.5", "0.8", "1.0"):
        grid = sorted((r for r in source if r["Y"] == coef), key=lambda r: float(r["aum_yi"]))
        xs = [float(r["aum_yi"]) for r in grid]
        assert xs == sorted(set(xs)) and xs[0] <= .5 and xs[-1] >= 300
        curves = []
        for tag, exp, model in (("hs300_M4_main","hs300_clean","M4"),("zz500_M4_peer","zz500","M4"),("hs300_M0b_highturn","hs300_full","M0b")):
            annual = saved[(exp,model,"net_10bp","all")][1]
            values = [[float(r[tag+"_net_ann"]),float(r[tag+"_drag_ann"])] for r in grid]
            assert all(abs(n+d-annual) < 1e-7 for n,d in values)
            assert all(b[1] >= a[1] for a,b in zip(values, values[1:]))
            curves.append([[round(v,8) for v in pair] for pair in values])
        out["impact"][coef] = {"x": xs, "lines": curves}
    return out


def build_hold_hero():
    snow = paths.MEMBER4_DIR / "xueqiu"
    factors = ["BP", "EP", "LowVol60", "LowTurn20"]
    holdings = []
    for r in rows(snow / "M4_最新持仓_2026-10-30_完整50只.csv"):
        exposures = [float(r[key + "暴露"]) for key in factors]
        score = float(r["M4综合得分"])
        assert math.isclose(sum(exposures) / 4, score, abs_tol=2e-7)
        assert (r["信号日"], r["执行日"]) == ("2026-10-29", "2026-10-30")
        assert math.isclose(float(r["目标权重"]), .02) and r["申万一级行业"]
        holdings.append(dict(rank=int(r["排名"]), code=r["股票代码"], name=r["股票名称"],
                             industry=r["申万一级行业"], score=score, f=[round(v, 7) for v in exposures]))
    assert [r["rank"] for r in holdings] == list(range(1, 51))
    assert len({r["code"] for r in holdings}) == 50
    assert all(a["score"] >= b["score"] for a, b in zip(holdings, holdings[1:]))

    orders = []
    for r in rows(snow / "HS300_M4_2026-11-25_ZH3689205调仓操作清单.csv"):
        kind = r["操作类型"].split("_")[1]
        old, new, change = [int(r[k]) for k in ["原权重(%)", "目标权重(%)", "权重变动(%)"]]
        assert new - old == change and r["备注"] and r["M4全池排名"]
        orders.append(dict(kind=kind, code=r["股票代码"], name=r["股票名称"], rank=int(r["M4全池排名"]),
                           old=old, new=new, change=change, reason=r["备注"]))
    assert len(orders) == len({r["code"] for r in orders}) == 34
    for key in ["old", "new"]:
        assert sum(r[key] for r in orders) == 100 and sum(r[key] > 0 for r in orders) == 30
    assert {r["kind"] for r in orders} == {"清仓卖出", "新买入", "减仓调权重", "加仓调权重", "持有不变"}

    nav_rows = rows(snow / "xueqiu_30_tracking_nav.csv")
    dates = [r["date"] for r in nav_rows]
    assert len(dates) == 921 and dates == sorted(set(dates))
    summary = rows(snow / "xueqiu_30_tracking_backtest.csv")
    schemes = ["top50_ew", "xq30_buf45_tiered", "xq30_trunc_tiered"]
    tracking, daily = [], []
    for scheme in schemes:
        hits = [r for r in summary if (r["base_model"], r["fee_scenario"], r["stage"], r["mapping_scheme"])
                == ("hs300_M4_clean", "net_10bp", "all", scheme)]
        assert len(hits) == 1 and int(hits[0]["n_days"]) == len(dates)
        nav = [float(r["hs300_M4_clean_" + scheme + "_net_10bp"]) for r in nav_rows]
        assert all(math.isfinite(v) and v > 0 for v in nav)
        assert math.isclose(nav[-1] - 1, float(hits[0]["cum_return"]), abs_tol=1e-9)
        daily.append([b / a - 1 for a, b in zip([1.] + nav, nav)])
        te = float(hits[0]["tracking_error_vs_top50"])
        assert math.isclose(te, math.sqrt(252) * statistics.stdev(a-b for a,b in zip(daily[-1], daily[0])), abs_tol=1e-9)
        turn = float(hits[0]["mean_half_turn"])
        assert math.isfinite(turn) and 0 < turn < 1
        tracking.append(dict(nav=[round(v, 6) for v in nav], turn=turn, te=te))
    return dict(stocks=holdings, orders=orders, dates=dates, tracking=tracking)


def fixed_nav(values):
    """Daily changes in NAV millionths, preceded by the first observation."""
    levels = [round(v * 1_000_000) for v in values]
    assert all(level > 0 for level in levels)
    return [levels[0], *(b - a for a, b in zip(levels, levels[1:]))]


def build_v4(dates, base):
    import pandas as pd

    from product_analysis_v3 import load_pool_liq_inputs, reconstruct_trades_from_ow
    from product_analysis_v4_iv import nav_drawdown_profile, nw_paired_test

    def match(actual, expected, label):
        if isinstance(expected, (int, float)):
            assert math.isclose(float(actual), expected, rel_tol=1e-10, abs_tol=1e-12), (
                label, actual, expected)
        else:
            assert actual == expected, (label, actual, expected)

    def match_row(actual, expected, label):
        for key, value in expected.items():
            match(actual[key], value, f"{label}/{key}")

    def read_series(table, column):
        values = [float(row[column]) for row in table]
        assert all(math.isfinite(v) and v > 0 for v in values), column
        return pd.Series(values, index=pd.to_datetime(dates))

    pkg = paths.resolve_weighting_pkg_dir() / "归档结果"
    m4, m5 = pkg / "M4扩展", pkg / "M5"
    results = paths.MEMBER4_DIR / "results/v4_iv"
    summary = load_json(results / "m4_iv_summary.json")
    replay = max(summary["replay_verification_max_abs_err"].values())
    assert summary["version"] == "v4.0_M4_30_IV_upgrade" and 0 <= replay <= 8.89e-16
    m4_daily, m5_daily = rows(m4 / "逐日净值.csv"), rows(m5 / "daily_nav_iv_compare.csv")
    assert [r["日期"] for r in m4_daily] == [r[""] for r in m5_daily] == dates
    schemes = ("IV", "等权", "分层", "GMVP", "最大分散化")
    fees = ("gross", "net_10bp", "net_histtax")
    full_nav = {scheme: {fee: read_series(m4_daily, f"{scheme}_{fee}") for fee in fees}
                for scheme in schemes}
    full_nav.update({f"M5_{rule}": {fee: read_series(m5_daily, f"{rule}_{fee}") for fee in fees}
                     for rule in ("EW", "IV")})
    perf = {scheme: {fee: {} for fee in fees} for scheme in full_nav}
    stage_names = {"全期": "all", "前段": "validation", "后段": "seen"}
    for r in rows(m4 / "分期绩效.csv"):
        scheme = r["配权"]
        if scheme in schemes:
            perf[scheme][r["费用"]][stage_names[r["期间"]]] = {
                key: float(r[col]) for key, col in zip(
                    ("ann", "cum", "sharpe", "dd", "turn", "vol"),
                    ("年化收益", "累计收益", "夏普", "最大回撤", "平均单边换手", "年化波动"))}
    m5_rows = rows(m5 / "metrics_iv_compare.csv")
    for r in m5_rows:
        perf["M5_"+r["weight_rule"]][r["fee_scenario"]][r["stage"]] = {
            key: float(r[col]) for key, col in zip(("ann", "cum", "sharpe", "dd", "turn", "vol"),
            ("ann_geom", "cum_return", "sharpe_arith_rf0", "max_drawdown", "mean_half_turn", "ann_vol"))}
    for r in summary["m5_iv_compare"]:
        raw = next(x for x in m5_rows if all(x[k] == r[k] for k in ("weight_rule", "fee_scenario", "stage")))
        for key, value in r.items():
            if value is not None:
                match(raw[key], value, "M5-50")
    for scheme, scenarios in full_nav.items():
        for fee, nav in scenarios.items():
            daily = nav / nav.shift(1, fill_value=1) - 1
            pieces = dict(all=daily, validation=daily.loc[:"2024"], seen=daily.loc["2025":])
            for stage, ret in pieces.items():
                values = perf[scheme][fee][stage]
                wealth = (1 + ret).cumprod()
                annual = wealth.iloc[-1] ** (252 / len(ret)) - 1
                match(values["ann"], annual, (scheme, fee, stage, "annual"))
                match(values["cum"], wealth.iloc[-1] - 1, (scheme, fee, stage, "cumulative"))
                match(values["sharpe"], ret.mean() / ret.std(ddof=1) * math.sqrt(252), (scheme, fee, stage, "Sharpe"))
                match(values["dd"], (wealth / wealth.cummax().clip(lower=1) - 1).min(),
                      (scheme, fee, stage, "drawdown"))
                assert 0 <= values["turn"] <= 1
    benchmark = read_series(m5_daily, "benchmark")
    assert all(abs(x-y) <= 5.1e-9 for x, y in zip(benchmark, base["nav"]["hs"]["index"]))
    for scheme, profile in summary["drawdown_profiles"].items():
        curve = benchmark if scheme == "hs300_intraday" else full_nav[scheme]["net_10bp"]
        match_row(nav_drawdown_profile(curve), profile, f"Drawdown/{scheme}")

    tests = summary["paired_tests"]
    raw_tests = rows(results / "m4_iv_paired_tests.csv")
    assert len(raw_tests) == len(tests) == 7
    for raw, reference in zip(raw_tests, tests):
        match_row(raw, reference, "Newey–West/CSV")
        computed = nw_paired_test(full_nav[reference["exp"]]["net_10bp"],
                                  full_nav[reference["ctrl"]]["net_10bp"])
        for key, value in computed.items():
            match(value, reference[key], "Newey–West/returns")

    raw_targets = rows(m4 / "逐期目标权重.csv")
    diag_rows = rows(m4 / "逐期诊断.csv")
    by_date = {}
    for row in raw_targets:
        by_date.setdefault(row["执行日"], []).append(row)
    assert list(sorted(by_date)) == [r["执行日"] for r in diag_rows] == [
        dates[i] for i in base["extra"]["ledger"]["exec"]]
    diag = summary["weight_diagnostics"]
    for day in diag_rows:
        target_rows = by_date[day["执行日"]]
        assert len(target_rows) == len({r["股票代码"] for r in target_rows}) == 30
        for scheme in schemes:
            weights = [float(r[scheme]) for r in target_rows]
            assert all(.01 - 1e-10 <= w <= .07 + 1e-10 for w in weights)
            match(sum(weights), 1.0, (day["执行日"], scheme, "weight sum"))
            match(day[f"{scheme}_最大单股"], max(weights), "largest position")
            match(day[f"{scheme}_有效股票数"], 1 / sum(w*w for w in weights), "effective count")
            match(day[f"{scheme}_触及上限数"], sum(w >= .07 - 1e-8 for w in weights), "stocks at cap")
    for scheme in schemes:
        for label, source, reducer in (
            ("max_single_weight_mean", "最大单股", statistics.mean),
            ("max_single_weight_max", "最大单股", max),
            ("eff_n_mean", "有效股票数", statistics.mean),
            ("eff_n_min", "有效股票数", min),
            ("hit_cap7_mean", "触及上限数", statistics.mean),
            ("hit_cap7_max", "触及上限数", max),
        ):
            match(reducer(float(r[f"{scheme}_{source}"]) for r in diag_rows), diag[scheme][label], label)
    latest = max(by_date)
    assert latest == dates[-1]
    panel = paths.resolve_tushare_pool_processed("hs300") / "clean_daily_panel.parquet"
    SOURCES.add(str(panel.relative_to(paths.WORKSPACE_ROOT)))
    security = pd.read_parquet(panel, columns=["stock_code", "stock_name", "sw_l1_name"],
                               filters=[("trade_date", "=", pd.Timestamp(latest))]).set_index("stock_code")
    assert security.index.is_unique
    targets = []
    for row in by_date[latest]:
        code = row["股票代码"]
        meta = security.loc[code].fillna("")
        targets.append(dict(code=code, name=meta.stock_name or code, industry=meta.sw_l1_name or "未分类",
                            weight=float(row["IV"])))
    targets.sort(key=lambda r: (-r["weight"], r["code"]))

    industry = {key: {scope: {} for scope in ("full_mean", "latest")} for key in ("iv", "gmvp")}
    for r in rows(results / "m4_iv_industry_exposure.csv"):
        if r["scheme"] in ("IV", "GMVP"):
            scope = "latest" if r["scope"] == "latest_20261030" else r["scope"]
            industry[r["scheme"].lower()][scope][r["sw_l1_name"]] = float(r["weight"])
    for key, scopes in industry.items():
        ref = summary["industry_summary"]["GMVP" if key == "gmvp" else "IV"]
        for scope, weights in scopes.items():
            match(weights["银行"], ref[f"bank_{scope}"], "industry/bank")
            match(weights["非银金融"], ref[f"nonbank_{scope}"], "industry/non-bank")
            match(weights["银行"] + weights["非银金融"], ref[f"finance_{scope}"], "industry/finance")
        match(scopes["full_mean"]["未分类"], ref["unclassified_full_mean"], "industry/unclassified")

    capacity = summary["capacity_highlights"]
    p10 = {"standard": [base["p10"]["hs"][str(d)] for d in (1, 3, 5)]}
    stress = {key: {} for key in ("iv", "gmvp", "standard")}
    constraints = rows(results / "m4_iv_capacity_constraints.csv")
    stress_rows = rows(results / "m4_iv_capacity_stress.csv")
    assert len(stress_rows) == len(summary["capacity_stress_test"]) == 20
    for raw, reference in zip(stress_rows, summary["capacity_stress_test"]):
        match_row(raw, reference, "Capacity stress")
    stress_fields = (("breach_1d_5pct_cnt", "n_reg_rebal"),
                     ("breach_3d_5pct_cnt", "n_reg_rebal"), ("breach_5d_liq_cnt", "n_all_periods"))
    for key in ("iv", "gmvp"):
        model = "m4_30_" + key
        p10[key] = []
        for window, field in ((1, "1d_5pct"), (3, "3d_5pct"), (5, "5d_liq")):
            hits = [row for row in constraints if row["model"] == model and
                    int(row["window_days"]) == window and float(row["participation_rate"]) == .05]
            assert len(hits) == 1
            value = float(hits[0]["p10_yi"])
            match(value, capacity[model][f"p10_{field}_yi"], "Capacity P10")
            p10[key].append(value)
        stress[key] = {int(float(r["aum_yi"])): [[int(r[c]), int(r[n])] for c, n in stress_fields]
                       for r in stress_rows if r["model"] == model}
        assert set(stress[key]) == {1, 2, 3, 5, 10}

    # Extend the standard-version stress grid using its own published method.
    pool_liq = load_pool_liq_inputs("hs300")
    filename = paths.resolve_member3_dir("v3") / "results/open_weights_hs300_clean_M4.parquet"
    SOURCES.add(str(filename.relative_to(paths.WORKSPACE_ROOT)))
    executed = [pd.Timestamp(day) for day in sorted(by_date)]
    trades, after = reconstruct_trades_from_ow(pd.read_parquet(filename), executed, pool_liq["open_hfq"])
    adv = pool_liq["adv20_prior"].reindex_like(trades)
    rebalance = trades.iloc[1:].div(adv.iloc[1:]).where(lambda v: v.abs() < float("inf")).max(axis=1)
    liquidation = after.div(5 * adv).where(lambda v: v.abs() < float("inf")).max(axis=1)
    for scale in (1, 2, 3, 5, 10, 15):
        day = rebalance * scale * 1e8
        stress["standard"][scale] = [[int(s.sum()), len(s)] for s in (
            day > .05, day / 3 > .05, liquidation * scale * 1e8 > .05)]
        if scale in base["capacity"]:
            assert stress["standard"][scale] == base["capacity"][scale]

    impact = {}
    impact_rows = rows(results / "m4_iv_capacity_curve.csv")
    for y in ("0.5", "0.8", "1.0"):
        grid = sorted((r for r in impact_rows if r["Y"] == y), key=lambda r: float(r["aum_yi"]))
        x = [float(r["aum_yi"]) for r in grid]
        assert x == sorted(set(x)) and x[0] <= .5 and x[-1] >= 300
        lines = []
        for key in ("iv", "gmvp"):
            tag = f"m4_30_{key}"
            points = [[float(r[tag+"_net_ann"]), float(r[tag+"_drag_ann"])] for r in grid]
            baseline = perf[key.upper()]["net_10bp"]["all"]["ann"]
            for net, drag in points:
                match(net + drag, baseline, "Impact/annual")
            assert all(a[1] < b[1] for a, b in zip(points, points[1:]))
            lines.append(points)
        impact[y] = dict(x=x, lines=lines)

    investor = rows(results / "m4_iv_investor_nav.csv")
    investor_nav = read_series(investor, "M4_30_IV_net10bp")
    assert [r["trade_date"] for r in investor] == dates
    assert (investor_nav - full_nav["IV"]["net_10bp"]).abs().max() <= 8.89e-16
    fee = {}
    fees_csv = rows(results / "m4_iv_fee_analysis.csv")
    for label, scheme in (("m4_30_iv", "IV"), ("m4_30_gmvp", "GMVP")):
        for f in summary[f"fee_{label}_net10bp"]:
            hits = [r for r in fees_csv if r["series"] == f["series"] and r["plan_id"] == f["plan_id"]]
            assert len(hits) == 1
            match_row(hits[0], f, "Fee")
            if f["plan_id"] == "Gross":
                metric = perf[scheme]["net_10bp"]["all"]
                for key, field in (("ann", "ann_geom"), ("cum", "cum_return"),
                                   ("sharpe", "sharpe_arith_rf0"), ("dd", "max_drawdown")):
                    match(metric[key], f[field], "Fee baseline")
            elif scheme == "IV":
                plan = f["plan_id"]
                nav = read_series(investor, "plan_"+plan)
                match(nav.iloc[-1], f["terminal_nav"], "Fee NAV")
                fee[plan] = dict(nav=fixed_nav(nav), annual=f["ann_geom"], drag=f["ann_fee_drag"],
                                 fixed=f["mgmt_fee"]+f["custody_fee"], basis=f["perf_basis"],
                                 cum=f["cum_return"], sharpe=f["sharpe_arith_rf0"], ir=f["info_ratio"])
    assert set(fee) == set("ABCD")
    return dict(nav={m: {f: fixed_nav(v) for f, v in ms.items()} for m, ms in full_nav.items()},
                perf=perf, diag=diag, tests=tests, dd=summary["drawdown_profiles"], targets=targets,
                capacity=capacity, p10=p10, stress=stress, impact=impact, fee=fee, industry=industry,
                industrySummary=summary["industry_summary"], latest=latest, replay=replay,
                ivMin=min(float(r["IV"]) for r in raw_targets),
                excess=perf["IV"]["net_10bp"]["all"]["cum"] - (benchmark.iloc[-1] - 1))


def build():
    m3 = paths.resolve_member3_dir("v3") / "results"
    m2 = paths.resolve_member2_tushare_pool("hs300")
    m4 = paths.MEMBER4_DIR / "results"
    exps = ["hs300_clean", "hs300_full", "zz500"]
    tables = {exp: rows(m3 / f"daily_nav_{exp}.csv") for exp in exps}
    dates = [r["date"] for r in tables[exps[0]]]
    assert dates == sorted(set(dates))
    metrics = rows(m3 / "metrics_v3.csv")
    turns = rows(m3 / "turnover_v3.csv")

    def metric(exp, model, stage="all"):
        hits = [r for r in metrics if (r["experiment"], r["model"], r["stage"], r["fee_scenario"]) ==
                (exp, model, stage, "net_10bp")]
        assert len(hits) == 1
        return {k: float(hits[0][k]) for k in ("cum_return", "ann_geom", "max_drawdown", "mean_half_turn")}

    def turnover(exp, model, regular=False):
        selected = sorted((r for r in turns if (r["experiment"], r["model"], r["fee_scenario"]) ==
                           (exp, model, "net_10bp")), key=lambda r: r["execution_date"])
        assert selected[0]["execution_date"] == dates[0]
        avg = statistics.mean(float(r["half_turn"]) for r in selected)
        assert math.isclose(avg, metric(exp, model)["mean_half_turn"], abs_tol=1e-9)
        return statistics.mean(float(r["half_turn"]) for r in selected[1:]) if regular else avg

    data = {"dates": dates, "nav": {}, "metrics": {}, "period": {}}
    for pool, main in [("hs", exps[0]), ("zz", exps[2])]:
        nav = data["nav"][pool] = {}
        met = data["metrics"][pool] = {}
        for model in ["M4", "M5", "M1", "M0a", "M0b", "index"]:
            exp = "hs300_full" if pool == "hs" and model in ("M0a", "M0b") else main
            tab = tables[exp]
            assert [r["date"] for r in tab] == dates
            nav[model] = series(tab, "benchmark_intraday" if model == "index" else f"{model}_net_10bp")
            if model != "index":
                met[model] = metric(exp, model)
                assert math.isclose(nav[model][-1]-1, met[model]["cum_return"], abs_tol=1e-7)
        data["period"][pool] = {m: metric(main, m, "seen")["cum_return"] for m in ["M1", "M4"]}

    checks = [r for r in rows(m2 / "clean_015/target_checks.csv") if r["model"] == "M1"]
    coverage = {r["trade_date"]: int(float(r["common"])) for r in rows(m2 / "results/coverage.csv")}
    exits = rows(m2 / "clean_015/original_m1_exits.csv")
    data["experiment"] = {
        "turn": [turnover("hs300_full", "M1"), turnover("hs300_clean", "M1")],
        "stocks": [statistics.median(coverage[r["signal_date"]] for r in checks),
                   statistics.median(int(r["common_n"]) for r in checks)],
        "exits": sum(int(r["exits"]) for r in exits),
        "missing": sum(int(r["ineligible_only_015"]) for r in exits),
    }
    data["turn"] = [turnover("hs300_clean", "M4"), turnover("hs300_full", "M0b")]
    data["regularTurn"] = [turnover("hs300_clean", "M4", True), turnover("hs300_full", "M0b", True)]
    data["industry"] = {}
    industries = rows(m3 / "industry_exposure_v3.csv")
    for key, exp, model in [("hs", "hs300_clean", "M4"), ("zz", "zz500", "M4"), ("value", "hs300_clean", "M2")]:
        weights = {r["sw_l1_name"]: float(r["weight"]) for r in industries
                   if (r["experiment"], r["model"], r["scope"]) == (exp, model, "full_mean")}
        assert abs(sum(weights.values())-1) < .01
        data["industry"][key] = weights

    data["capacity"] = {}
    for r in rows(m4 / "capacity_stress_v3.csv"):
        aum = float(r["aum_yi"])
        if r["model"] == "hs300_M4_main" and aum in (3, 5, 10, 15):
            data["capacity"][int(aum)] = [[int(r[count]), int(r[total])] for count, total in [
                ("breach_1d_5pct_cnt", "n_reg_rebal"), ("breach_3d_5pct_cnt", "n_reg_rebal"),
                ("breach_5d_liq_cnt", "n_all_periods")]]
    data["p10"] = {key: {} for key in ["hs", "zz"]}
    for r in rows(m4 / "capacity_constraints_v3.csv"):
        if r["base_model"] == "M4" and float(r["participation_rate"]) == .05:
            data["p10"][{"hs300": "hs", "zz500": "zz"}[r["pool"]]][r["window_days"]] = float(r["p10_yi"])

    def available(preferred, actual):
        return m4 / (preferred if (m4 / preferred).is_file() else actual)

    investor = rows(available("investor_net_nav_v3.csv", "investor_nav_v3.csv"))
    assert [r["date"] for r in investor] == dates
    fees = rows(available("fee_summary_v3.csv", "fee_analysis_v3.csv"))
    data["fees"] = {}
    for f in fees:
        key = f["plan_id"]
        if f["series"] == "hs300_M4_net10bp" and key in list("ABCD"):
            values = series(investor, "plan_" + key)
            assert math.isclose(values[-1], float(f["terminal_nav"]), abs_tol=1e-7)
            data["fees"][key] = dict(nav=values, annual=float(f["ann_geom"]), drag=float(f["ann_fee_drag"]),
                                     fixed=float(f["mgmt_fee"])+float(f["custody_fee"]), basis=f["perf_basis"],
                                     cum=float(f["cum_return"]), sharpe=float(f["sharpe_arith_rf0"]),
                                     ir=float(f["info_ratio"]))
    assert len(data["fees"]) == 4
    snow = paths.MEMBER4_DIR / "xueqiu"
    rec = load_json(snow / "xueqiu_screenshot_verified.json")
    snap = rec["latest_archived_snapshot"]
    img = snow / snap["overview_screenshot_relpath"]
    SOURCES.add(str(img.relative_to(paths.WORKSPACE_ROOT)))
    with Image.open(img) as original:
        image = original.convert("RGB")
        image.thumbnail((1900, 1900), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        image.save(buf, "WEBP", quality=90, method=6)
    data["snow"] = dict(code=rec["portfolio_code"], build=rec["initial_build_record"]["rebalance_timestamp"][:10],
                        holdings=rec["initial_build_record"]["n_holdings"], switch=rec["m4_switch_record"]["rebalance_timestamp"][:10],
                        date=snap["snapshot_date"], nav=snap["unit_nav"], cum=snap["cum_return"],
                        image="data:image/webp;base64,"+base64.b64encode(buf.getvalue()).decode())
    data["extra"] = dict(lineage=build_lineage(dates, turns, data["capacity"], data["snow"]),
                         hold=build_hold_hero(), factor=build_factor_attr(), ledger=build_ledger_cap())
    assert data["extra"]["hold"]["dates"] == dates
    # The ledger holds every model curve. Keep only the series needed elsewhere on the page.
    data["nav"] = {"hs": {k: data["nav"]["hs"][k] for k in ("index", "M4")},
                   "zz": {"index": data["nav"]["zz"]["index"]}}
    data["v4"] = build_v4(dates, data)
    data["sources"] = sorted(SOURCES)
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--page", type=Path, default=PAGE, help="HTML file to refresh")
    parser.add_argument("--public", action="store_true", help="omit internal source paths")
    args = parser.parse_args()

    data = build()
    if args.public:
        del data["sources"]
    payload = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", r"\u003c")
    html = args.page.read_text(encoding="utf-8")
    updated, n = re.subn(r'(<script id="dataset" type="application/json">).*?(</script>)',
                         lambda m: m[1] + payload + m[2], html, flags=re.S)
    assert n == 1
    size = len(updated.encode("utf-8"))
    assert size < 1_200_000, f"HTML exceeds the offline bundle budget ({size:,} bytes)"
    if updated != html:
        args.page.write_text(updated, encoding="utf-8")
    print(f"Validated 2 pools, 921 days, 63 archived ledgers + 21 fixed-5bp replays, and v4 IV archives; {size:,} bytes.")
