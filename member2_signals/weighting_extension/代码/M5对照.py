# -*- coding: utf-8 -*-
"""
组员3：IV（逆波动率）权重对照实验
范围：沪深300 干净池（hs300_clean）M5 选出的同一批 50 只股票。
对照：EW 等权（M5 原始 0.02）vs IV 逆波动率，三情景 gross/net_10bp/net_histtax。
无前视：执行日 d 开盘成交，波动率只用 d 之前 60 个交易日的后复权日收益。
IV 权重：w_i = (1/sigma_i) / sum_j(1/sigma_j)，权重和恒为 1。
回测引擎、成交限制、费率、基准全部复用 engine_v3，不改变任何既有规则。
"""
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

CODE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(CODE_DIR))
# 以默认参数导入 engine_v3，避免其顶层 argparse 解析本脚本参数
sys.argv = [str(CODE_DIR / "engine_v3.py")]
import numpy as np
import pandas as pd
import engine_v3 as eng

DATA, OUT = eng.DATA, eng.OUT
POOL, BCODE = "hs300", "000300.SH"
REL_TARGETS = "hs300/clean_015/target_weights.csv"
WINDOW = 60
MIN_OBS = 20
RES_DIR = OUT
RES_DIR.mkdir(parents=True, exist_ok=True)


def build_iv_targets(ew_target_map):
    """在 EW(M5) 目标权重基础上，仅把权重替换为 IV，股票名单与执行日完全一致。"""
    proc = DATA / POOL / "processed"
    rets = pd.read_parquet(proc / "matrix_returns.parquet").sort_index()
    date_index = rets.index
    iv_map, stats_rows = {}, []
    n_filled = 0
    for d, ew_pos in ew_target_map.items():
        stocks = list(ew_pos.keys())
        prior = date_index[date_index < d][-WINDOW:]
        sub = rets.loc[prior, stocks]
        sigma = sub.std(ddof=1)
        # 兜底：观测不足或非正波动率，用该期中位数填充
        valid = sigma[(sigma.notna()) & (sigma > 0)]
        med_sigma = valid.median()
        bad = sigma.isna() | (sigma <= 0) | (sub.count() < MIN_OBS)
        if bad.any():
            n_filled += int(bad.sum())
            sigma = sigma.where(~bad, med_sigma)
        inv = 1.0 / sigma
        w = inv / inv.sum()
        iv_map[d] = dict(zip(stocks, w.astype(float)))
        stats_rows.append(dict(
            execution_date=d, n_stocks=len(stocks),
            iv_max=w.max(), iv_min=w.min(), iv_std=w.std(ddof=1),
            max_abs_dev_002=(w - 0.02).abs().max(),
            sum_weight=w.sum(), n_filled=int(bad.sum())))
    stats = pd.DataFrame(stats_rows).set_index("execution_date")
    return iv_map, stats, n_filled


def main():
    print("加载数据与引擎上下文 ...")
    ctx = eng.load_pool(POOL, BCODE)
    ew_map = eng.read_targets(REL_TARGETS, ["M5"])["M5"]
    iv_map, w_stats, n_filled = build_iv_targets(ew_map)
    print(f"IV 目标权重构造完成：{len(iv_map)} 期，兜底填充 {n_filled} 只次")

    bench_start = sorted(ew_map.keys())[0]
    bench_s = eng.benchmark_nav(ctx, bench_start)

    nav_all, metrics_all, turn_all = {"benchmark": bench_s}, [], []
    open_weights_iv = None
    for rule, tmap in [("EW", ew_map), ("IV", iv_map)]:
        for scenario in eng.SCENARIOS:
            nav_s, ow_df, ledger_df, turn_df = eng.run_account(tmap, scenario, ctx)
            nav_all[f"{rule}_{scenario}"] = nav_s
            turn_df.insert(0, "weight_rule", rule)
            turn_all.append(turn_df)
            if rule == "IV" and scenario == "net_10bp":
                open_weights_iv = ow_df
            sc = turn_df.set_index("execution_date").half_turn
            for m in eng.segment_metrics(nav_s, bench_s, sc):
                m.update(dict(weight_rule=rule, fee_scenario=scenario))
                metrics_all.append(m)
        print(f"  {rule} 三情景回放完成")

    nav_df = pd.DataFrame(nav_all).sort_index()
    metrics_df = pd.DataFrame(metrics_all)
    turn_df_all = pd.concat(turn_all)

    col_order = ["weight_rule", "fee_scenario", "stage", "n_days", "cum_return", "ann_geom",
                 "ann_vol", "sharpe_arith_rf0", "geom_over_vol", "max_drawdown",
                 "dd_recovery_days", "mean_half_turn", "ann_half_turn",
                 "excess_vs_benchmark", "te_vs_benchmark", "ir_vs_benchmark"]
    metrics_df = metrics_df[col_order]

    nav_df.to_csv(RES_DIR / "daily_nav_iv_compare.csv", encoding="utf-8-sig")
    metrics_df.to_csv(RES_DIR / "metrics_iv_compare.csv", index=False, encoding="utf-8-sig")
    turn_df_all.to_csv(RES_DIR / "turnover_iv_compare.csv", index=False, encoding="utf-8-sig")
    open_weights_iv.to_parquet(RES_DIR / "open_weights_IV.parquet")
    w_stats.to_csv(RES_DIR / "iv_target_weight_stats.csv", encoding="utf-8-sig")

    # 控制台关键对照（net_10bp 全样本）
    key = metrics_df[(metrics_df.fee_scenario == "net_10bp") & (metrics_df.stage == "all")]
    show = key.set_index("weight_rule")[
        ["cum_return", "ann_geom", "ann_vol", "sharpe_arith_rf0",
         "max_drawdown", "mean_half_turn"]]
    pd.set_option("display.float_format", lambda x: f"{x:.4f}")
    print("\n==== net_10bp 全样本 EW vs IV ====")
    print(show.to_string())
    print("\nIV 目标权重分布（185期平均）：最大 %.4f 最小 %.4f 标准差 %.4f"
          % (w_stats.iv_max.mean(), w_stats.iv_min.mean(), w_stats.iv_std.mean()))
    print("权重和最大偏离1的误差:", abs(w_stats.sum_weight - 1).max())
    print("基准末日:", round(bench_s.iloc[-1], 4))


if __name__ == "__main__":
    main()
