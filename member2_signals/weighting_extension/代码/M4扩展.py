"""使用冻结的 M4 目标成分重放股票配权，在本项目根目录内运行。"""
from pathlib import Path
import sys

import numpy as np
import pandas as pd
from scipy.optimize import brentq, minimize
from sklearn.covariance import LedoitWolf

ROOT = Path(__file__).resolve().parents[1]
import m4_engine as engine
from m4_engine import build_independent_buf45_weights
OUT = ROOT / "复算结果/M4扩展"
OUT.mkdir(parents=True,exist_ok=True)
LOW, HIGH = .01, .07
STAGES = [("全期","2023-01-09","2026-10-30"),("前段","2023-01-09","2024-12-31"),("后段","2025-01-01","2026-10-30")]


def bounded_iv(vol):
    raw = 1.0 / vol
    scale = brentq(lambda k: np.clip(k*raw,LOW,HIGH).sum()-1,0,HIGH/raw.min())
    return np.clip(scale*raw,LOW,HIGH)


def solve(cov, diversify):
    # 目标函数按平均方差缩放，使不同月份的收敛精度可比。
    cov = cov / np.diag(cov).mean()
    vol = np.sqrt(np.diag(cov))
    def objective(w):
        marginal = cov @ w
        variance = w @ marginal
        if diversify:
            return .5*np.log(variance)-np.log(w@vol), marginal/variance-vol/(w@vol)
        return variance, 2*marginal
    x0 = np.full(len(vol),1/len(vol))
    fit = minimize(objective, x0, jac=True, method="SLSQP",
                   bounds=[(LOW,HIGH)]*len(vol),
                   constraints=[dict(type="eq",fun=lambda w:w.sum()-1,jac=lambda w:np.ones_like(w))],
                   options={"ftol":1e-12,"maxiter":500})
    if not fit.success:
        raise RuntimeError(fit.message)
    w = fit.x
    grad = objective(w)[1]
    gap = grad[w>LOW+1e-7].max()-grad[w<HIGH-1e-7].min()
    if gap>2e-5 or abs(w.sum()-1)>1e-8:
        raise ValueError(f"解的精度不足 {gap:.6g}")
    return w


def main():
    data = ROOT / "数据/行情/hs300/processed"
    inputs = ROOT / "数据/信号/hs300/clean_015"
    market = engine.load_market_engine_inputs(data)
    score = pd.read_parquet(inputs / "score_M4.parquet")
    targets = pd.read_csv(inputs / "target_weights.csv",parse_dates=["signal_date","execution_date"])
    sched = targets.loc[targets.model.eq("M4"),["signal_date","execution_date"]].drop_duplicates().sort_values("execution_date")
    tier, _ = build_independent_buf45_weights(score,sched,market["codes"])
    weights = {"分层":tier, "等权":tier.gt(0).astype(float)/30}
    for k in ["IV","限仓IV","GMVP","最大分散化"]:
        weights[k] = tier*0.
    returns = pd.read_parquet(data/"matrix_returns.parquet").sort_index()
    diagnostics = []
    for signal,day in sched.itertuples(index=False,name=None):
        names = tier.columns[tier.loc[day].gt(0)]
        window = returns.loc[:signal,names].tail(60)
        assert len(window)==60 and window.index[-1]==signal<day and len(names)==30
        vol = window.std().to_numpy()
        assert window.count().min()>=20 and np.all(vol>0)
        inv = 1/vol
        weights["IV"].loc[day,names] = inv/inv.sum()
        weights["限仓IV"].loc[day,names] = bounded_iv(vol)
        complete = window.dropna()
        if len(complete)<30:
            raise ValueError(f"{day.date()} 共同有效收益历史不足")
        estimator = LedoitWolf(store_precision=False).fit(complete.to_numpy())
        cov = estimator.covariance_
        weights["GMVP"].loc[day,names] = solve(cov,False)
        weights["最大分散化"].loc[day,names] = solve(cov,True)
        diagnostics.append((day, len(complete),estimator.shrinkage_))
    shapes = pd.DataFrame(diagnostics,columns=["执行日","共同有效天数","收缩系数"]).set_index("执行日")
    for label,w in weights.items():
        assert w.gt(0).equals(tier.gt(0)) and np.allclose(w.sum(axis=1),1)
        shapes[label+"_最大单股"] = w.max(axis=1)
        shapes[label+"_有效股票数"] = 1/w.pow(2).sum(axis=1)
        shapes[label+"_触及上限数"] = np.isclose(w,HIGH,atol=1e-7).sum(axis=1)
    rows, daily = [], {}
    archive = pd.read_csv(ROOT/"归档结果/M4基础/M4配权逐日净值.csv",index_col=0,parse_dates=True)
    for fee in ["net_10bp","net_histtax","gross"]:
        for label,w in weights.items():
            f = engine.replay_account(w,market,fee)
            if label in ["分层","等权","IV"]:
                assert f.index.equals(archive.index)
                np.testing.assert_allclose(f.nav,archive[label+"_"+fee],atol=1e-10,rtol=0)
            daily[label+"_"+fee] = f.nav
            for stage,start,end in STAGES:
                m = engine.summarize_stage(f,f,market["hs300_ret"],start,end)
                rows.append(dict(配权=label,费用=fee,期间=stage,年化收益=m["ann_geom"],
                                 年化波动=m["ann_vol"],夏普=m["sharpe_arith_rf0"],最大回撤=m["max_drawdown"],
                                 平均单边换手=m["mean_half_turn"],累计收益=m["cum_return"]))
    metrics = pd.DataFrame(rows)
    metrics.to_csv(OUT/"分期绩效.csv",index=False,encoding="utf-8-sig")
    pd.DataFrame(daily).to_csv(OUT/"逐日净值.csv",index_label="日期",encoding="utf-8-sig")
    shapes.to_csv(OUT/"逐期诊断.csv",encoding="utf-8-sig")
    pd.concat({k:w.where(w.gt(0)).stack() for k,w in weights.items()},axis=1).to_csv(
        OUT/"逐期目标权重.csv",index_label=["执行日","股票代码"],encoding="utf-8-sig")
    print(metrics[metrics.费用=="net_10bp"].to_string(index=False))
    print(shapes.agg(["min","mean","max"]).round(3).to_string())


if __name__ == "__main__":
    main()
