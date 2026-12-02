"""从压缩包内输入重算配权、回放账户，并逐表比较原始归档。"""
from pathlib import Path
import math
import os
import subprocess
import sys

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
RESULT = ROOT / "复算结果"
ARCHIVE = ROOT / "归档结果"


def compare(path):
    expected = ARCHIVE / path.relative_to(RESULT)
    def read(p):
        if p.suffix == ".parquet":
            frame = pd.read_parquet(p)
            if isinstance(frame.index, pd.DatetimeIndex):
                frame.index = frame.index.as_unit("ns")
            return frame
        return pd.read_csv(p, dtype={"股票代码":str}, encoding="utf-8-sig")
    pd.testing.assert_frame_equal(read(path),read(expected),check_dtype=False,rtol=1e-8,atol=1e-9)


def paired_tests():
    nav = pd.read_csv(RESULT / "M4扩展/逐日净值.csv")
    rows = []
    for a,b in [("IV","等权"),("IV","分层"),("GMVP","IV"),("GMVP","分层"),("GMVP","等权")]:
        relative = np.log(nav[a+"_net_10bp"]/nav[b+"_net_10bp"])
        daily = relative.diff()
        daily.iloc[0] = relative.iloc[0]
        mean = daily.mean()
        residual = (daily - mean).to_numpy()
        variance = residual @ residual
        for lag in range(1,6):
            variance += 2*(1-lag/6)*(residual[lag:] @ residual[:-lag])
        se = math.sqrt(variance)/len(daily)
        rows.append([a,b,len(daily),252*mean,252*(mean-1.96*se),252*(mean+1.96*se),
                     math.erfc(abs(mean)/(math.sqrt(2)*se))])
    pd.DataFrame(rows,columns=["实验","对照","交易日","年化平均对数收益差","95%下限","95%上限","双侧p值"]).to_csv(
        RESULT/"M4配对检验.csv",index=False,encoding="utf-8-sig")


def main():
    env = {**os.environ,"PYTHONUTF8":"1","OPENBLAS_NUM_THREADS":"1"}
    for name in ["M4基础.py","M4扩展.py","M5对照.py","M5绘图.py"]:
        subprocess.run([sys.executable,str(ROOT/"代码"/name)], cwd=ROOT,env=env,check=True)
    for group,count in [("M4基础",2),("M4扩展",4),("M5",5)]:
        inputs = sorted(p for p in (ARCHIVE/group).iterdir() if p.suffix in (".csv",".parquet") and p.name!="组员四原始指标.csv")
        assert len(inputs)==count
        for p in inputs:
            compare(RESULT/group/p.name)
    paired_tests()
    print("核验通过。M4 和 M5 的 11 张归档数据表均已核对，结果保存在", RESULT)


if __name__=="__main__":
    main()
