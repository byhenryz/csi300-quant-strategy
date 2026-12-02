"""复现归档雪球持仓，用组员三的 60 日逆波动率规则重放同一批股票。"""
from pathlib import Path
import sys

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
import m4_engine as engine
from m4_engine import build_independent_buf45_weights
out = ROOT / "复算结果/M4基础"
out.mkdir(parents=True,exist_ok=True)
data = ROOT / "数据/行情/hs300/processed"
signals = ROOT / "数据/信号/hs300/clean_015"
market = engine.load_market_engine_inputs(data)
score = pd.read_parquet(signals / "score_M4.parquet")
targets = pd.read_csv(signals / "target_weights.csv", parse_dates=["signal_date", "execution_date"])
schedule = targets.loc[targets.model.eq("M4"), ["signal_date", "execution_date"]].drop_duplicates().sort_values("execution_date")
tiered, _ = build_independent_buf45_weights(score, schedule, market["codes"])
equal = tiered.gt(0).astype(float) / 30
returns = pd.read_parquet(data / "matrix_returns.parquet").sort_index()
sigma = returns.rolling(60, min_periods=20).std().shift(1).reindex_like(tiered).where(tiered.gt(0))
sigma = sigma.where(sigma.gt(0))
missing = int((tiered.gt(0) & sigma.isna()).sum().sum())
inverse = 1 / sigma.T.fillna(sigma.median(axis=1)).T.where(tiered.gt(0))
iv = inverse.div(inverse.sum(axis=1), axis=0).fillna(0)
assert iv.gt(0).equals(tiered.gt(0)) and np.allclose(iv.sum(axis=1), 1)
archived = pd.read_csv(ROOT / "归档结果/M4基础/组员四原始指标.csv")
nav = {}
rows = []
for fee in ["net_10bp", "gross", "net_histtax"]:
    frames = {rule:engine.replay_account(weights, market, fee)
              for rule,weights in [("分层",tiered),("等权",equal),("IV",iv)]}
    for rule,frame in frames.items():
        nav[rule + "_" + fee] = frame.nav
        for stage,start,end in [("all","2023-01-09","2026-10-30"),("validation","2023-01-09","2024-12-31"),("seen","2025-01-01","2026-10-30")]:
            values = engine.summarize_stage(frame, frames["分层"], market["hs300_ret"], start, end)
            cols = ["ann_geom","ann_vol","sharpe_arith_rf0","max_drawdown","mean_half_turn"]
            if rule in ("分层","等权"):
                scheme = "xq30_buf45_" + ("tiered" if rule == "分层" else "ew")
                ref = archived.query("base_model=='hs300_M4_clean' and mapping_scheme==@scheme and fee_scenario==@fee and stage==@stage").iloc[0]
                np.testing.assert_allclose([values[c] for c in cols], ref[cols].astype(float),rtol=0,atol=1e-10)
            rows.append(dict(配权=rule,费率=fee,阶段=stage,**{c:values[c] for c in cols}))
result = pd.DataFrame(rows)
result.to_csv(out / "M4配权分期指标.csv",index=False,encoding="utf-8-sig")
pd.DataFrame(nav).to_csv(out / "M4配权逐日净值.csv",encoding="utf-8-sig",index_label="date")
print("调仓期数",len(schedule),"波动率填补次数",missing,"最大目标权重",iv.max().max())
print(result.loc[result.费率.eq("net_10bp")].to_string(index=False))
