# 沪深 300 价值低波多因子策略研究与私募产品化方案（M4 · IV 配权升级版）

> **团队**：**EnTech · Enlightenment Quant** ｜ 《量化交易技术理论与实践》期末大作业 ｜ **指导教师**：肖亮海  
> **角色定位**：私募证券投资基金量化投研团队 ｜ **回测基准窗**：`2023-01-09` 至 `2026-10-30`（921 交易日，前附 2019–2022 训练期）

### 核心在线入口与交付件索引

- **交互式投研终端（GitHub Pages）**：https://byhenryz.github.io/csi300-quant-strategy/ （支持离线单文件 [`docs/index.html`](docs/index.html) 直接打开）
- **雪球公开模拟组合**：https://www.xueqiu.com/P/ZH3689205 （代号 `ZH3689205`，截至 `2026-12-16` 净值 `0.9866` / `-1.34%`）
- **30 页书面技术报告（XeLaTeX 终版）**：[`member4_product/report/REPORT_V3_FINAL.pdf`](member4_product/report/REPORT_V3_FINAL.pdf)
- **17 页主路演 PPT + 7 页独立技术备查**：[`路演_v4_IV升级版.pdf`](member4_product/deck/路演_v4_IV升级版.pdf) ｜ [`技术备查_v4_IV升级版.pdf`](member4_product/deck/技术备查_v4_IV升级版.pdf) ｜ [`10 分钟逐页讲稿与 Q&A`](member4_product/deck/逐页讲稿与图表数字详解_v4_IV升级版.md)
- **终版定稿说明**：[`docs/终版定稿说明_v4_EnTech.md`](docs/终版定稿说明_v4_EnTech.md)（历史 `v3.2` 留档见 [`docs/终版定稿说明_v3.2.md`](docs/终版定稿说明_v3.2.md)）

---

## 一、团队成员与工业级流水线分工

| 组员 | 姓名 | 学号 | 核心模块与职责 | 仓库目录 |
|---|---|---|---|---|
| 组员 1 | 李钰鹏 ([@archettolee-404](https://github.com/archettolee-404)) | 2024104286 | 双股票池动态成分治理（520 / 1,107 股、94 期月度快照、Tushare 日线/估值/复权/逐日 ST、SHA-256 锁定） | [`member1_data/`](member1_data/) |
| 组员 2 | 刘宇睿 | 2024101054 | Alpha101 全量重筛与 Holm 校正、`new012_amt_ema10` 改造、M0a–M5 消融、Alpha015 退出审计及 M4-30 五配权扩展 | [`member2_signals/`](member2_signals/) |
| 组员 3 | 张沐 | 2024101056 | 次日开盘无前视账户撮合（63 组账本残差 0.0）、双印花税、行业暴露、7 因子 FM 归因及 M5-50 IV 复核 | [`member3_backtest/`](member3_backtest/) |
| 组员 4 | 张恒瑞 | 2024101062 | 同口径产品化复算（误差 ≤ `8.88e-16`）、多档容量与四档 HWM 费率、雪球跟踪、30 页报告、17+7 路演与交互终端整合 | [`member4_product/`](member4_product/) |

---

## 二、核心结论与双版本产品定位（固定千 1 印花税 `net_10bp`）

研究采用**“选股与持仓配权两层解耦”**框架：在严格冻结四因子等权选股评分（`BP / EP / LowVol60 / LowTurn20` 各占 25%）的前提下，面向不同资金规模形成两档产品定位：

| 产品定位与模型口径 | 持仓与配权规则 | 全期净收益 | 几何年化 | 算术夏普 | 最大回撤 | 单次换手 | 5日清仓 P10 容量 | 机构 C 档费后年化 (IR) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **课程标准底座 / 大资金底盘**<br>沪深 300 `M4-50` 等权 | 前 50 等权（前 75 缓冲） | `+56.58%` | `+13.05%` | `0.91` (`0.905`) | `-15.88%` | `2.74%` | `6.63` 亿元 | `+10.39%` (`0.73`) |
| **跨池选股稳健验证**<br>中证 500 `M4-50` 等权 | 同上四因子一字不改 | **`+57.73%`** | **`+13.28%`** | **`0.82`** (`0.816`) | **`-16.46%`** | `4.37%` | `2.64` 亿元 | — |
| **雪球整数映射基线**<br>`M4-30` 4%/3% 分层 | 前 10×4% + 后 20×3%（前 45 缓冲） | `+77.63%` | `+17.02%` | `1.14` | `-15.98%` | `3.15%` | — | — |
| **路演主推 / 精选专户升级版**<br>沪深 300 **`M4-30 IV` 逆波动率** | 前 30（前 45 缓冲）+ 60 日 `1/σ` | **`+86.74%`** | **`+18.64%`** | **`1.25`** | **`-15.23%`** | **`3.85%`** | **`4.03` 亿元** | **`+15.13%` (`0.93`)** |
| **主动弃选高收益对照**<br>沪深 300 `M4-30` 有约束 GMVP | 60 日收缩协方差最小方差（1%–7%） | `+90.50%` | `+19.28%` | `1.36` | `-13.63%` | `10.05%` | `2.36` 亿元 | `+15.67%` (`1.02`) |
| 沪深 300 价格指数（`000300.SH`） | 首日开盘对齐，不含现金分红 | `-0.33%` | `-0.09%` | `0.08` | `-24.80%` | — | — | — |

### 关键实证与工程发现

1. **克制弃选最高收益 GMVP（防过拟合核心证据）**：`M4-30` 有约束 GMVP 虽在历史上取得 `+19.28%` 年化，但其单次单边换手跳升至 **`10.05%`**（毛收益相对 IV 的 `+2.02pp` 领先扣主费率后缩至 `0.65pp`）、平均 `8.6` 只顶满 `7%` 上限导致有效持股降至 **`18.1` 只**（IV 为 **`28.5` 只**）、单日 5% P10 容量腰斩（`1.18` 亿 vs `2.57` 亿），且 5 阶 Newey–West 逐日净对数收益差检验 **`p = 0.722`**（95% 置信区间 `[-2.46, +3.55]` 显著跨零）。相比之下，**`M4-30 IV`** 相对原雪球分层达 `p = 0.013`（`+1.37pp`），且套入 `M5-50` 亦录得 `+1.66pp` 提升（`p = 0.038`，增量集中在 23–24 年、留后期微落 `0.32pp`）。
2. **Alpha015 低覆盖约束穿透诊断**：早期将训练期入选但验证期覆盖率仅 `52.4%` 的 `Alpha015` 纳入总交集池后，不含该因子的基准 `M1` 在 184 次调仓退出的 `3,789` 个持仓席位中有 **`3,605` 次（`95.1%`）** 仅因 `Alpha015` 缺失被迫卖出；解除无关过滤后，同一 `M1` 公式单次换手由 `41.91%` 骤降至 **`2.35%`**，净收益由 `-3.44%` 跃升至 **`+51.11%`**。
3. **7 因子 Fama–MacBeth 归因闭合（误差 `< 1e-10`）**：沪深 300 `M4-50` 算术年化 `+13.36%` 中，`BP` 贡献 `+4.03%`、`EP` 贡献 `+2.43%`、经行业市值中性化的 `LowVol60` 与 `LowTurn20` 纯风格合计贡献 **`+2.49%/年`**（`+1.62%` + `+0.87%`），特异残差仅 **`+0.32%`**；同框架下 `M5` 新增的 `E/B` 代理在中证 500 拖累 **`-2.90%/年`**，验证弃选 `M5`、冻结 `M4` 底座的合理性。
4. **行业集中度与容量分层边界**：浓缩至 30 股并叠加低波配权后，`M4-30 IV` 金融均值升至 **`54.4%`**（银行 **`53.3%`**，期末 `56.2%`），因此专户合同拟强制设**单个申万一级行业 `≤35%` 硬上限**；5% 日均成交参与率下，`M4-30 IV` 5 日清仓超限在 `2 亿 / 3 亿 / 5 亿` 分别为 **`0/185`、`6/185`（3 日拆单 `4/184`）与 `36/185` 期**，故 **`2–3 亿元`精选专户主推 `M4-30 IV`，`3–5 亿元`以上大资金平滑切至 `M4-50` 标准版**。
5. **雪球公开模拟盘归档跟踪（`ZH3689205`）**：`2026-11-18` 按 `M0a` 30 股 4%/3% 分层建仓，`2026-11-25` 切换至 `M4` 30 股前 45 缓冲（保留 26 只、调换 4 只，单边换手约 `16%`）。截至 **`2026-12-16`** 归档截图，平台顶栏单位净值 **`0.9866`**、累计 **`-1.34%`**（当日 `-0.22%`，含切换前 M0a 阶段，跑赢 `39.9%` 组合；走势图曲线已延至 `12-15`，图例标注点 `12-04` 为 `-2.65%` vs 沪深 300 `+0.56%`）。

---

## 三、仓库目录结构（`v4 · EnTech` 终版交付与 `v3` 历史演进归档）

```text
csi300-quant-strategy/
├── README.md                                  # 项目总览与复现说明（EnTech · v4 终版）
├── requirements.txt                           # Python 3.12 统一依赖
├── docs/
│   ├── index.html                             # GitHub Pages 在线/离线单文件交互式投研终端（已同步 12-16 雪球快照）
│   ├── 终版定稿说明_v4_EnTech.md               # v4 EnTech 全链路收官终版说明
│   ├── 终版定稿说明_v3.2.md                    # v3.2/v3.5 报告与历史演进存档说明
│   ├── 联审修订回执_v3.1.md                    # 历史阶段联审回执存档
│   └── PRD_模型3.0规格书与跨组接口契约.md      # 全组接口契约与红线规范
├── member1_data/                              # 阶段 1：数据拉取与清洗脚本 + 2.25 MB 历史 seed + 元数据
├── member2_signals/                           # 阶段 2：101 重筛、改造 012、M0a–M5 信号 + weighting_extension/ 配权对照
├── member3_backtest/                          # 阶段 3：3.0 无前视账户撮合（run_backtest_v3.py）、行业与 7 因子 FM 归因
└── member4_product/                           # 阶段 4：产品化复算、图表、30 页报告、17+7 路演与雪球档案
    ├── code/
    │   ├── product_analysis_v3.py             # 50 股双池容量、四档 HWM 费率与压测
    │   ├── product_analysis_v4_iv.py          # M4-30 IV / GMVP / 50股同口径产品化复算与 NW 检验
    │   ├── xueqiu_export_v3.py                # 30 股前 45 缓冲历史映射与调仓清单导出
    │   ├── make_figures_report_tex.py         # 12 张 30 页研报矢量 PDF 图表生成
    │   ├── build_report_tex_v3.py             # 30 页 XeLaTeX 报告动态生成与自动验收脚本
    │   ├── make_figures_v4_iv.py              # [v4 终版] 13 张 300 DPI 路演与备查图表生成
    │   ├── build_deck_v4_iv.py                # [v4 终版] 17 页主路演 + 7 页备查 + Speaker Notes 生成脚本
    │   ├── build_m4_product.py                # [网页构建] 交互式投研页 inline 数据校验构建脚本
    │   └── make_figures_v3_brand.py / build_deck_v3.py  # [v3 历史归档]
    ├── results/                               # v3 与 v4_iv/ 全量 CSV/JSON 测算结果
    ├── xueqiu/                                # 持仓清单、近 8 期调仓、11-18/11-23/11-27/12-07/12-09/12-16 脱敏截图与核验 JSON
    ├── figures/
    │   ├── report_tex/                        # 12 张矢量 PDF 研报图
    │   ├── slide_v4_iv/                       # [v4 终版] 13 张 300 DPI 路演与备查图表（含 FM 归因图）
    │   └── slide_v3* / report_v3/             # [v3 历史归档]
    ├── report/
    │   └── REPORT_V3_FINAL.{tex,pdf}          # 30 页 XeLaTeX 终版书面技术报告（13/13 文献引用，EnTech 抬头）
    └── deck/
        ├── 路演_v4_IV升级版.{pptx,pdf}          # [v4 终版] 17 页主路演 PPT（含 P08 归因与全页备注）
        ├── 技术备查_v4_IV升级版.{pptx,pdf}      # [v4 终版] 7 页独立技术备查（含全页备注）
        ├── 逐页讲稿与图表数字详解_v4_IV升级版.{md,docx}  # [v4 终版] 10 分钟单人讲稿（2,326 汉字）与 11 题 Q&A
        └── 路演_v3.* / 技术备查_v3.* / 逐页讲稿_v3.md     # [v3 历史归档]
```

> **仓库轻量化说明**：已通过 `.gitignore` 排除体积达数百 MB 的日线/因子/权重 `.parquet` 缓存及 PPT 逐页预览图，完整保留 `2.25 MB` 的 `member1_data/seed/` 种子输入及全部阶段 2–4 的轻量化 CSV/JSON/图表/报告/PPT 与离线网页，干净克隆后可直接核验与重构图表、报告与路演材料。

---

## 四、环境配置与复现指南

### 0. 环境准备（Python 3.12）

```bash
git clone https://github.com/byhenryz/csi300-quant-strategy.git
cd csi300-quant-strategy
python3 -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 方式 A：免 Token 快速复现图表、30 页技术报告与 17+7 终版路演 PPT

```bash
# 1. 重建 12 张矢量研报图并编译 30 页 XeLaTeX 技术报告（需本机安装 TeX Live xelatex）
python member4_product/code/make_figures_report_tex.py
python member4_product/code/build_report_tex_v3.py

# 2. 重建 13 张 300 DPI 路演图与 17+7 页 v4 终版 PPT（导出 PDF 需安装 LibreOffice soffice）
python member4_product/code/make_figures_v4_iv.py
python member4_product/code/build_deck_v4_iv.py
```

### 方式 B：从零端到端复现（阶段 1 → 阶段 4，需自备 Tushare Token）

```bash
# 阶段 1：拉取 Tushare 双池日行情、估值、复权与逐日 ST（复用仓库自带 seed/）
python member1_data/fetch_tushare.py \
  --existing-cache member1_data/seed \
  --tushare-cache member1_data/tushare_cache \
  --output-dir member1_data/tushare_data

# 阶段 2：双池 101 因子重筛、改造 012、M0a–M5 消融与 Alpha015 退出诊断
python member2_signals/code/run_pool.py --data member1_data/tushare_data/hs300/processed --out member2_signals/hs300
python member2_signals/code/run_pool.py --data member1_data/tushare_data/zz500/processed --out member2_signals/zz500
python member2_signals/code/check_015.py

# 阶段 3：3.0 次日开盘无前视回测（63 组账户、行业暴露与 7 因子 FM 归因）
python member3_backtest/code/run_backtest_v3.py \
  --data member1_data/tushare_data \
  --m2 member2_signals \
  --out member3_backtest/results

# 阶段 4：双池容量/费率、配权扩展产品化复算、雪球映射、报告与路演生成
python member4_product/code/product_analysis_v3.py
python member4_product/code/product_analysis_v4_iv.py
python member4_product/code/xueqiu_export_v3.py
python member4_product/code/make_figures_report_tex.py
python member4_product/code/build_report_tex_v3.py
python member4_product/code/make_figures_v4_iv.py
python member4_product/code/build_deck_v4_iv.py
```

---

## 五、研究边界与学术诚信声明

1. **唯一净值源与交叉复算**：全部报告与路演数据均源自 `member3_backtest/code/run_backtest_v3.py` 及只读归档配权复算脚本 `product_analysis_v4_iv.py`（逐日净值重建最大绝对误差 `≤ 8.88e-16`）；与组员 3 随包参考脚本 `member3_official_ref/engine_v3.py` 交叉核对，14 项核心账户最大偏差 `0.0000` 个百分点（仅中证 500 `M0b` 因逐日 vs 全期 ST 判定相差 `0.12pp`）。
2. **历史留后与探索边界**：`2025-01-02` 至 `2026-10-30` 已参与方案讨论与消融比较，统一界定为“历史留后区间”；配权对比未做多重比较校正，仍需依托 `2026-11` 冻结后事前并行实盘检验。
3. **价格指数股息口径差**：组合按后复权含分红计算，对比基准 `000300.SH` 为不含分红价格指数（样本期按 `2.5%–3.0%` 年股息率估算约 `10–12pp` 情景股息差）；真实私募专户契约须切换沪深 300 全收益指数（`H00300.CSI`）作超额计提基准。
4. **模拟盘运行边界**：雪球平台限制单组合上限 30 只且仅支持整数权重，现行 `ZH3689205` 以 `4%/3%` 整数分层作对照基线，截至 `2026-12-16` 累计 `-1.34%` 包含 `11-25` 切换前的 `M0a` 阶段。历史回测与模拟运行表现仅作课程学术评审使用，不构成任何投资建议。
