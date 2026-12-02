from pathlib import Path
import numpy as np
import pandas as pd

STAMP_HALVING_DATE = pd.Timestamp('2023-08-28')

def load_market_engine_inputs(proc_dir: Path) -> dict:
    opens = pd.read_parquet(proc_dir / "matrix_open_hfq.parquet").sort_index()
    close = pd.read_parquet(proc_dir / "matrix_close_hfq.parquet").sort_index().ffill()
    opens.index = pd.to_datetime(opens.index)
    close.index = pd.to_datetime(close.index)
    codes = opens.columns

    panel = pd.read_parquet(
        proc_dir / "clean_daily_panel.parquet",
        columns=[
            "stock_code", "trade_date", "tradestatus", "is_st",
            "open", "preclose", "in_index_universe", "is_new_stock",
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
    assert len(cal) == 921, f"Expected 921 calendar days, got {len(cal)}"

    hs_ret = cal_df["benchmark_close"].pct_change()
    hs_ret.iloc[0] = cal_df["benchmark_close"].iloc[0] / cal_df["benchmark_open"].iloc[0] - 1.0
    hs_nav = (1.0 + hs_ret).cumprod()

    return {
        "opens": opens,
        "close": close,
        "codes": codes,
        "buy_ok": buy_ok,
        "sell_ok": sell_ok,
        "calendar": cal,
        "hs300_ret": hs_ret,
        "hs300_nav": hs_nav,
    }


def replay_account(
    w_rebal: pd.DataFrame,
    mkt: dict,
    fee_scenario: str,
) -> pd.DataFrame:
    """严格遵循 PRD §4 与 portfolio.py 的 3.0 账户撮合引擎。"""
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

    for pos, day in enumerate(cal):
        opening = opens.loc[day].to_numpy(dtype=float)
        mark = close.loc[day].to_numpy(dtype=float)
        held = shares > 0
        assert np.isfinite(opening[held]).all() and np.isfinite(mark[held]).all(), f"NaN held price on {day}"
        px = np.where(np.isfinite(opening) & (opening > 0), opening, 1.0)
        asset = cash + float(shares @ px)
        w = weights_by_day.iloc[pos]
        turn = np.nan
        cost_ratio = 0.0

        if w.notna().any():
            value = shares * px
            desired = w.to_numpy(dtype=float) * asset
            sell = np.maximum(0.0, value - desired) * selling[pos]

            if fee_scenario == "gross":
                stamp = 0.0
                comm = 0.0
                slip = 0.0
                sell_cost = 0.0
            else:
                comm = 0.0003
                slip = 0.001
                stamp = 0.0005 if (fee_scenario == "net_histtax" and day >= STAMP_HALVING_DATE) else 0.001
                # 与 portfolio.py 一致：卖出滑点+佣金+印花税
                sell_cost = stamp + (1.0 - stamp) * (comm + slip)

            cash += float(sell.sum()) * (1.0 - sell_cost)
            shares = np.maximum(shares - sell / px, 0.0)

            need = np.maximum(0.0, desired - value) * buying[pos]
            total = float(need.sum()) * (1.0 + comm)
            paid = need * min(1.0, max(0.0, cash) / total) if total > 0 else need
            cash -= float(paid.sum()) * (1.0 + comm)
            assert cash >= -1e-10, f"Negative cash {cash} on {day}"
            cash = max(0.0, cash)
            shares += paid / (px * (1.0 + slip))
            turn = (float(paid.sum()) + float(sell.sum())) / asset / 2.0
            cost_ratio = (float(sell.sum()) * sell_cost + float(paid.sum()) * (comm + slip / (1.0 + slip))) / asset

        nav = cash + float(shares @ np.nan_to_num(mark))
        history.append((day, nav, turn, cost_ratio))

    return pd.DataFrame(history, columns=["date", "nav", "half_turn", "cost_ratio"]).set_index("date")


def summarize_stage(
    frame: pd.DataFrame,
    ref_frame: pd.DataFrame,
    hs_ret: pd.Series,
    start: str,
    stop: str,
) -> dict:
    ret = frame["nav"].pct_change()
    ret.iloc[0] = frame["nav"].iloc[0] - 1.0
    ref_ret = ref_frame["nav"].pct_change()
    ref_ret.iloc[0] = ref_frame["nav"].iloc[0] - 1.0

    r = ret.loc[start:stop]
    rr = ref_ret.loc[start:stop]
    hr = hs_ret.loc[start:stop]
    n = len(r)

    wealth = (1.0 + r).cumprod()
    ref_wealth = (1.0 + rr).cumprod()
    hs_wealth = (1.0 + hr).cumprod()

    cum_ret = float(wealth.iloc[-1] - 1.0)
    ref_cum = float(ref_wealth.iloc[-1] - 1.0)
    hs_cum = float(hs_wealth.iloc[-1] - 1.0)

    ann_geom = float(wealth.iloc[-1] ** (252.0 / n) - 1.0)
    ref_ann = float(ref_wealth.iloc[-1] ** (252.0 / n) - 1.0)
    hs_ann = float(hs_wealth.iloc[-1] ** (252.0 / n) - 1.0)

    ann_vol = float(r.std(ddof=1) * np.sqrt(252.0))
    sharpe_arith = float((r.mean() / r.std(ddof=1)) * np.sqrt(252.0)) if r.std(ddof=1) > 0 else 0.0
    geom_over_vol = float(ann_geom / ann_vol) if ann_vol > 0 else 0.0
    max_dd = float((wealth / wealth.cummax().clip(lower=1.0) - 1.0).min())

    diff_daily = r - rr
    te_vs_50 = float(diff_daily.std(ddof=1) * np.sqrt(252.0))
    corr_vs_50 = float(r.corr(rr))
    max_abs_daily_diff = float(diff_daily.abs().max())
    ex_hs = r - hr
    te_hs = float(ex_hs.std(ddof=1) * np.sqrt(252.0))
    ir_hs = float((ex_hs.mean() / ex_hs.std(ddof=1)) * np.sqrt(252.0)) if ex_hs.std(ddof=1) > 0 else 0.0

    turns = frame["half_turn"].loc[start:stop].dropna()
    mean_half_turn = float(turns.mean()) if len(turns) > 0 else 0.0
    ann_half_turn = float(turns.sum() * (252.0 / n))

    return {
        "n_days": int(n),
        "cum_return": cum_ret,
        "ann_geom": ann_geom,
        "ann_vol": ann_vol,
        "sharpe_arith_rf0": sharpe_arith,
        "geom_over_vol": geom_over_vol,
        "max_drawdown": max_dd,
        "mean_half_turn": mean_half_turn,
        "ann_half_turn": ann_half_turn,
        "excess_vs_hs300_cum": cum_ret - hs_cum,
        "te_vs_hs300": te_hs,
        "ir_vs_hs300": ir_hs,
        "cum_diff_vs_top50": cum_ret - ref_cum,
        "ann_diff_vs_top50": ann_geom - ref_ann,
        "tracking_error_vs_top50": te_vs_50,
        "daily_corr_vs_top50": corr_vs_50,
        "max_abs_daily_diff_vs_top50": max_abs_daily_diff,
    }

def build_independent_buf45_weights(
    score_df: pd.DataFrame,
    sched: pd.DataFrame,
    codes: pd.Index,
    tiered: bool = True,
    keep_k: int = 45,
) -> tuple[pd.DataFrame, list[dict]]:
    """
    独立 30 只前 45 名保留缓冲带（上期目标持仓口径，与 PRD §2.4 规则完全一致）：
    每期选出 30 只后按当日得分降序（同分按代码升序），tiered=True 时前 10×4% + 后 20×3%。
    """
    prev: set[str] = set()
    rows = {}
    latest_records = []
    for pos, row in enumerate(sched.itertuples(index=False)):
        sig_dt = pd.Timestamp(row.signal_date)
        exec_dt = pd.Timestamp(row.execution_date)
        s_row = score_df.loc[sig_dt].dropna().sort_index().sort_values(ascending=False, kind="stable")
        kept = [c for c in s_row.index[:keep_k] if c in prev][:30]
        adds = [c for c in s_row.index if c not in kept][: 30 - len(kept)]
        chosen = sorted(kept + adds, key=lambda c: (-float(s_row[c]), c))
        assert len(chosen) == 30
        if tiered:
            w_vals = [0.04] * 10 + [0.03] * 20
        else:
            w_vals = [1.0 / 30.0] * 30
        rows[exec_dt] = pd.Series(w_vals, index=chosen)
        prev = set(chosen)
        if pos == len(sched) - 1:
            for rk, (c, wv) in enumerate(zip(chosen, w_vals), start=1):
                latest_records.append({
                    "排名": rk, "股票代码": c, "信号日": str(sig_dt.date()),
                    "执行日": str(exec_dt.date()), "目标权重": wv,
                    "目标权重(%)": round(wv * 100.0, 2), "综合得分": float(s_row[c]),
                })
    w_df = pd.DataFrame.from_dict(rows, orient="index").reindex(columns=codes).fillna(0.0).sort_index()
    return w_df, latest_records
