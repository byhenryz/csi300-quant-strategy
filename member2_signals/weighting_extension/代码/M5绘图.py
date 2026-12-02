# -*- coding: utf-8 -*-
"""IV vs EW 对照图：net_10bp 净值曲线（含基准）与回撤对比。"""
import sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False

OUT = Path(__file__).resolve().parent.parent
RES = OUT / "复算结果/M5"
nav = pd.read_csv(RES / "daily_nav_iv_compare.csv", index_col=0, parse_dates=True)

fig, axes = plt.subplots(1, 2, figsize=(12, 4.6))

ax = axes[0]
ax.plot(nav.index, nav["IV_net_10bp"], label="IV 逆波动率", color="#d62728", lw=1.6)
ax.plot(nav.index, nav["EW_net_10bp"], label="EW 等权", color="#1f77b4", lw=1.6)
ax.plot(nav.index, nav["benchmark"], label="沪深300基准", color="#7f7f7f", lw=1.2, ls="--")
ax.set_title("IV vs EW 计费净值（net_10bp）")
ax.legend(fontsize=9); ax.grid(alpha=0.3)
ax.set_ylabel("净值（初始=1）")

ax = axes[1]
for col, color, name in [("IV_net_10bp", "#d62728", "IV 逆波动率"),
                         ("EW_net_10bp", "#1f77b4", "EW 等权")]:
    dd = nav[col] / nav[col].cummax() - 1
    ax.fill_between(dd.index, dd, alpha=0.25, color=color)
    ax.plot(dd.index, dd, label=name, color=color, lw=1.2)
ax.set_title("回撤对比（net_10bp）")
ax.legend(fontsize=9); ax.grid(alpha=0.3)

fig.tight_layout()
out_png = RES / "iv_compare_nav.png"
fig.savefig(out_png, dpi=150)
print("已保存:", out_png)
