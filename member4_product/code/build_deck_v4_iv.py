# -*- coding: utf-8 -*-
"""
组员4 v4 配权升级版路演 PPT 与独立技术备查构建脚本（17 页主路演 + 7 页独立备查）
- 主推策略升级为：沪深 300 M4-30 · 60 日逆波动率（IV）配权（全期净年化 +18.64%、夏普 1.25、换手 3.85%）
- 四因子选股权重（BP / EP / LowVol60 / LowTurn20 各 25%）冻结不变，彻底厘清“选股等权 + 持仓 IV 配权”两层结构
- 补全 P08 选股底座 7 因子 Fama–MacBeth 归因页，统一全期 5 日清仓超限口径（P14）、消除 Georgia 小写数字 0/o 混淆
- 同页克制对比有约束 GMVP（+19.28%、换手 10.05%、NW 检验 p=0.722 不显著），主动防过拟合质疑
- 后半段行业集中度（P12）、多档容量（P14）、四档高水位费后（P15）全部基于上游归档数据同口径闭合
- 写入全部 17 页主路演 + 7 页备查 PPTX 演讲者备注（Speaker Notes），同步导出 .pptx / .pdf / 预览图
- 输出独立 v4 文件（不覆盖现有 路演_v3.pptx 与 技术备查_v3.pptx）

运行命令：
    .venv/bin/python code/build_deck_v4_iv.py
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import pandas as pd
from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE_DASH_STYLE
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

import paths as P

M3_RES = P.resolve_member3_dir("v3") / "results"
M4_RES = P.MEMBER4_DIR / "results"
M4_V4 = M4_RES / "v4_iv"
M4_XQ = P.MEMBER4_DIR / "xueqiu"
PKG = P.resolve_weighting_pkg_dir()
FIG_DIR = P.MEMBER4_DIR / "figures" / "slide_v4_iv"
DECK_DIR = P.MEMBER4_DIR / "deck"
PREVIEW_DIR = DECK_DIR / "preview_v4_iv"
PREVIEW_APP_DIR = DECK_DIR / "preview_appendix_v4_iv"
DECK_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_APP_DIR.mkdir(parents=True, exist_ok=True)

OUT_PPTX = DECK_DIR / "路演_v4_IV升级版.pptx"
OUT_PDF = DECK_DIR / "路演_v4_IV升级版.pdf"
APP_PPTX = DECK_DIR / "技术备查_v4_IV升级版.pptx"
APP_PDF = DECK_DIR / "技术备查_v4_IV升级版.pdf"

MAIN_TOTAL = 17
APP_TOTAL = 7
TEAM_NAME = "EnTech · Enlightenment Quant"

# ---------------------------------------------------------------------------
# Anthropic Editorial Palette (Projection-Optimized Contrast, Zero Cold Blue)
# ---------------------------------------------------------------------------
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)

BG_IVORY = RGBColor(0xFA, 0xF9, 0xF5)     # #FAF9F5 主画布暖象牙白
BG_OAT = RGBColor(0xF0, 0xEE, 0xE6)       # #F0EEE6 章节/收尾暖燕麦
BG_BAND = RGBColor(0xF4, 0xF2, 0xEA)      # #F4F2EA 极轻底纹带
BG_HEADER = RGBColor(0xEB, 0xE8, 0xDF)    # #EBE8DF 表头底
BG_PAPER = RGBColor(0xFF, 0xFF, 0xFF)     # #FFFFFF 截图衬底

INK = RGBColor(0x14, 0x14, 0x13)          # #141413 主炭墨
STONE = RGBColor(0x3F, 0x3D, 0x38)        # #3F3D38 加深次正文
MUTED = RGBColor(0x69, 0x65, 0x5D)        # #69655D 加深注释灰
GHOST = RGBColor(0xD2, 0xCE, 0xC2)        # #D2CEC2 章节水印数字
HAIRLINE = RGBColor(0xD4, 0xD0, 0xC4)     # #D4D0C4 极细分割线

TERRA = RGBColor(0xD9, 0x77, 0x57)        # #D97757 陶土橙
TERRA_DEEP = RGBColor(0xB8, 0x55, 0x35)   # #B85535 深陶土
TERRA_SOFT = RGBColor(0xF5, 0xE7, 0xDF)   # #F5E7DF 极淡陶土底纹

SAGE = RGBColor(0x6B, 0x80, 0x58)         # #6B8058 鼠尾草绿
SAGE_DEEP = RGBColor(0x4A, 0x5E, 0x3A)    # #4A5E3A 深橄榄
SAGE_SOFT = RGBColor(0xEC, 0xF0, 0xE5)    # #ECF0E5 极淡橄榄底纹

OCHRE = RGBColor(0xB4, 0x84, 0x4C)        # #B4844C 暖赭石
OCHRE_DEEP = RGBColor(0x84, 0x5A, 0x2B)   # #845A2B 深古铜
OCHRE_SOFT = RGBColor(0xF4, 0xEC, 0xE1)   # #F4ECE1 极淡暖赭底纹

BRICK = RGBColor(0xA6, 0x3D, 0x33)        # #A63D33 砖红反例警示

FONT_HEAD_EN = "Arial"
FONT_HEAD_CN = "黑体-简"
FONT_BODY_EN = "Arial"
FONT_BODY_CN = "宋体-简"

P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"


# ---------------------------------------------------------------------------
# 原生 OOXML 转场与无回退死循环 Float-In 动画（完整沿用已验证规范）
# ---------------------------------------------------------------------------
def add_slide_transition(slide, kind: str = "fade", spd: str = "med"):
    sld = slide._element
    for old in sld.findall(f"{{{P_NS}}}transition"):
        sld.remove(old)
    trans = etree.Element(f"{{{P_NS}}}transition", spd=spd, advClick="1")
    if kind == "push":
        etree.SubElement(trans, f"{{{P_NS}}}push", dir="r")
    else:
        etree.SubElement(trans, f"{{{P_NS}}}fade", thruBlk="0")
    clr_map = sld.find(f"{{{P_NS}}}clrMapOvr")
    c_sld = sld.find(f"{{{P_NS}}}cSld")
    anchor = clr_map if clr_map is not None else c_sld
    if anchor is not None:
        anchor.addnext(trans)
    else:
        sld.append(trans)


def add_smooth_builds(
    slide,
    steps: list[list[tuple[list[int], int]]],
    dur_ms: int = 460,
    auto_first: bool = True,
    float_delta: float = 0.022,
):
    valid_steps: list[list[tuple[list[int], int]]] = []
    for step in steps:
        sub = [(ids, d) for ids, d in step if ids]
        if sub:
            valid_steps.append(sub)
    if not valid_steps:
        return

    table_spids = {sh.shape_id for sh in slide.shapes if sh.has_table}
    sld = slide._element
    for old in sld.findall(f"{{{P_NS}}}timing"):
        sld.remove(old)

    next_id = [1]

    def alloc_id() -> str:
        val = str(next_id[0])
        next_id[0] += 1
        return val

    timing = etree.Element(f"{{{P_NS}}}timing")
    tn_lst = etree.SubElement(timing, f"{{{P_NS}}}tnLst")
    root_par = etree.SubElement(tn_lst, f"{{{P_NS}}}par")
    root_ctn = etree.SubElement(
        root_par, f"{{{P_NS}}}cTn",
        id=alloc_id(), dur="indefinite", restart="never", nodeType="tmRoot",
    )
    root_children = etree.SubElement(root_ctn, f"{{{P_NS}}}childTnLst")

    seq = etree.SubElement(
        root_children, f"{{{P_NS}}}seq",
        concurrent="1", prevAc="skipTimed", nextAc="seek",
    )
    main_seq_id = alloc_id()
    seq_ctn = etree.SubElement(
        seq, f"{{{P_NS}}}cTn",
        id=main_seq_id, dur="indefinite", nodeType="mainSeq",
    )
    seq_children = etree.SubElement(seq_ctn, f"{{{P_NS}}}childTnLst")

    animated_spids: list[int] = []
    seen_spids: set[int] = set()

    for s_idx, step in enumerate(valid_steps):
        is_auto_step = auto_first and (s_idx == 0)

        c_par = etree.SubElement(seq_children, f"{{{P_NS}}}par")
        c_ctn = etree.SubElement(c_par, f"{{{P_NS}}}cTn", id=alloc_id(), fill="hold")
        c_st = etree.SubElement(c_ctn, f"{{{P_NS}}}stCondLst")
        etree.SubElement(c_st, f"{{{P_NS}}}cond", delay="indefinite")
        if is_auto_step:
            on_begin = etree.SubElement(c_st, f"{{{P_NS}}}cond", evt="onBegin", delay="0")
            etree.SubElement(on_begin, f"{{{P_NS}}}tn", val=main_seq_id)
        c_children = etree.SubElement(c_ctn, f"{{{P_NS}}}childTnLst")

        w_par = etree.SubElement(c_children, f"{{{P_NS}}}par")
        w_ctn = etree.SubElement(w_par, f"{{{P_NS}}}cTn", id=alloc_id(), fill="hold")
        w_st = etree.SubElement(w_ctn, f"{{{P_NS}}}stCondLst")
        etree.SubElement(w_st, f"{{{P_NS}}}cond", delay="0")
        w_children = etree.SubElement(w_ctn, f"{{{P_NS}}}childTnLst")

        is_first_in_step = True
        for spids, delay_ms in step:
            for spid in spids:
                if spid in seen_spids:
                    continue
                seen_spids.add(spid)
                animated_spids.append(spid)

                if is_first_in_step:
                    node_type = "withEffect" if is_auto_step else "clickEffect"
                    is_first_in_step = False
                else:
                    node_type = "withEffect"

                eff_delay = (60 + delay_ms) if is_auto_step else delay_ms
                use_float = (spid not in table_spids) and (float_delta > 0)
                e_par = etree.SubElement(w_children, f"{{{P_NS}}}par")
                e_ctn = etree.SubElement(
                    e_par, f"{{{P_NS}}}cTn",
                    id=alloc_id(),
                    presetID=("42" if use_float else "10"),
                    presetClass="entr",
                    presetSubtype="0",
                    fill="hold",
                    nodeType=node_type,
                )
                e_st = etree.SubElement(e_ctn, f"{{{P_NS}}}stCondLst")
                etree.SubElement(e_st, f"{{{P_NS}}}cond", delay=str(eff_delay))
                e_children = etree.SubElement(e_ctn, f"{{{P_NS}}}childTnLst")

                set_el = etree.SubElement(e_children, f"{{{P_NS}}}set")
                set_bhvr = etree.SubElement(set_el, f"{{{P_NS}}}cBhvr")
                set_ctn = etree.SubElement(set_bhvr, f"{{{P_NS}}}cTn", id=alloc_id(), dur="1", fill="hold")
                set_st = etree.SubElement(set_ctn, f"{{{P_NS}}}stCondLst")
                etree.SubElement(set_st, f"{{{P_NS}}}cond", delay="0")
                etree.SubElement(etree.SubElement(set_bhvr, f"{{{P_NS}}}tgtEl"), f"{{{P_NS}}}spTgt", spid=str(spid))
                attr = etree.SubElement(etree.SubElement(set_bhvr, f"{{{P_NS}}}attrNameLst"), f"{{{P_NS}}}attrName")
                attr.text = "style.visibility"
                etree.SubElement(etree.SubElement(set_el, f"{{{P_NS}}}to"), f"{{{P_NS}}}strVal", val="visible")

                anim_fx = etree.SubElement(e_children, f"{{{P_NS}}}animEffect", transition="in", filter="fade")
                fx_bhvr = etree.SubElement(anim_fx, f"{{{P_NS}}}cBhvr")
                etree.SubElement(fx_bhvr, f"{{{P_NS}}}cTn", id=alloc_id(), dur=str(dur_ms))
                etree.SubElement(etree.SubElement(fx_bhvr, f"{{{P_NS}}}tgtEl"), f"{{{P_NS}}}spTgt", spid=str(spid))

                if use_float:
                    anim_y = etree.SubElement(e_children, f"{{{P_NS}}}anim", calcmode="lin", valueType="num")
                    y_bhvr = etree.SubElement(anim_y, f"{{{P_NS}}}cBhvr", additive="base")
                    etree.SubElement(y_bhvr, f"{{{P_NS}}}cTn", id=alloc_id(), dur=str(dur_ms), decel="100000", fill="hold")
                    etree.SubElement(etree.SubElement(y_bhvr, f"{{{P_NS}}}tgtEl"), f"{{{P_NS}}}spTgt", spid=str(spid))
                    y_attr = etree.SubElement(etree.SubElement(y_bhvr, f"{{{P_NS}}}attrNameLst"), f"{{{P_NS}}}attrName")
                    y_attr.text = "ppt_y"
                    tav_lst = etree.SubElement(anim_y, f"{{{P_NS}}}tavLst")
                    t0 = etree.SubElement(tav_lst, f"{{{P_NS}}}tav", tm="0")
                    etree.SubElement(etree.SubElement(t0, f"{{{P_NS}}}val"), f"{{{P_NS}}}strVal", val=f"#ppt_y+{float_delta:.3f}")
                    t1 = etree.SubElement(tav_lst, f"{{{P_NS}}}tav", tm="100000")
                    etree.SubElement(etree.SubElement(t1, f"{{{P_NS}}}val"), f"{{{P_NS}}}strVal", val="#ppt_y")

    prev_cond = etree.SubElement(seq, f"{{{P_NS}}}prevCondLst")
    p_cond = etree.SubElement(prev_cond, f"{{{P_NS}}}cond", evt="onPrev", delay="0")
    etree.SubElement(etree.SubElement(p_cond, f"{{{P_NS}}}tgtEl"), f"{{{P_NS}}}sldTgt")

    next_cond = etree.SubElement(seq, f"{{{P_NS}}}nextCondLst")
    n_cond = etree.SubElement(next_cond, f"{{{P_NS}}}cond", evt="onNext", delay="0")
    etree.SubElement(etree.SubElement(n_cond, f"{{{P_NS}}}tgtEl"), f"{{{P_NS}}}sldTgt")

    bld_lst = etree.SubElement(timing, f"{{{P_NS}}}bldLst")
    for spid in animated_spids:
        etree.SubElement(bld_lst, f"{{{P_NS}}}bldP", spid=str(spid), grpId="0", animBg="1")

    trans = sld.find(f"{{{P_NS}}}transition")
    clr_map = sld.find(f"{{{P_NS}}}clrMapOvr")
    c_sld = sld.find(f"{{{P_NS}}}cSld")
    anchor = trans if trans is not None else (clr_map if clr_map is not None else c_sld)
    if anchor is not None:
        anchor.addnext(timing)
    else:
        sld.append(timing)


def track_ids(slide, start_len: int) -> list[int]:
    return [sh.shape_id for sh in list(slide.shapes)[start_len:]]


# ---------------------------------------------------------------------------
# 杂志编辑风排版基元（零圆角、零阴影、纯线条与字号层级）
# ---------------------------------------------------------------------------
def disable_shadow(sh):
    sh.shadow.inherit = False
    spPr = sh._element.spPr
    for el in list(spPr):
        if el.tag.endswith("effectLst"):
            spPr.remove(el)
    spPr.append(OxmlElement("a:effectLst"))
    style = sh._element.find(qn("p:style"))
    if style is not None:
        eff_ref = style.find(qn("a:effectRef"))
        if eff_ref is not None:
            eff_ref.set("idx", "0")


def set_bg(slide, color=BG_IVORY):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def set_font(run, size_pt: float, bold: bool = False, color=INK, is_heading: bool = False, force_serif: bool = False):
    if force_serif:
        en_font, cn_font = FONT_BODY_EN, FONT_BODY_CN
    else:
        en_font = FONT_HEAD_EN if is_heading else FONT_BODY_EN
        cn_font = FONT_HEAD_CN if is_heading else FONT_BODY_CN
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.color.rgb = color
    run.font.name = en_font
    rPr = run._r.get_or_add_rPr()
    for tag in ("a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = OxmlElement(tag)
            rPr.append(el)
        el.set("typeface", cn_font)


def add_tb(slide, left, top, width, height, text="", size=13.0, bold=False, color=INK,
           align=PP_ALIGN.LEFT, line_spacing=1.28, is_heading: bool | None = None, force_serif: bool = False):
    if is_heading is None:
        is_heading = bold
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.02)
    tf.margin_top = tf.margin_bottom = Inches(0.01)
    lines = text.split("\n") if text else [""]
    for idx, line in enumerate(lines):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        if line:
            r = p.add_run()
            r.text = line
            set_font(r, size, bold=bold, color=color, is_heading=is_heading, force_serif=force_serif)
    return tb


def add_rule(slide, left, top, width, thickness_in=0.012, color=HAIRLINE):
    sh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(thickness_in))
    sh.fill.solid()
    sh.fill.fore_color.rgb = color
    sh.line.fill.background()
    disable_shadow(sh)
    return sh


def add_vrule(slide, left, top, height, thickness_in=0.012, color=HAIRLINE):
    sh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(thickness_in), Inches(height))
    sh.fill.solid()
    sh.fill.fore_color.rgb = color
    sh.line.fill.background()
    disable_shadow(sh)
    return sh


def add_soft_rect(slide, left, top, width, height, fill_color=BG_BAND, border_color=None, dashed=False):
    sh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    sh.fill.solid()
    sh.fill.fore_color.rgb = fill_color
    if border_color is not None:
        sh.line.color.rgb = border_color
        sh.line.width = Pt(1.0 if dashed else 0.75)
        if dashed:
            sh.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    else:
        sh.line.fill.background()
    disable_shadow(sh)
    return sh


def add_stat_item(slide, left, top, width, label: str, value: str, sub: str = "", accent=TERRA_DEEP,
                  val_size=30.0, top_rule=True):
    if top_rule:
        add_rule(slide, left, top, width, 0.012, HAIRLINE)
        add_rule(slide, left, top, 0.42, 0.028, accent)
    add_tb(slide, left, top + 0.12, width, 0.28, label, size=10.6, bold=True, color=MUTED, is_heading=True)
    add_tb(slide, left, top + 0.42, width, 0.66, value, size=val_size, bold=True, color=accent, force_serif=True)
    if sub:
        sub_dy = 1.14 if val_size >= 30 else 1.04
        add_tb(slide, left, top + sub_dy, width, 0.48, sub, size=10.4, bold=False, color=STONE, line_spacing=1.25)


def add_editorial_note(slide, left, top, width, heading: str, body: str, accent=TERRA_DEEP,
                       head_size=12.4, body_size=11.1, with_top_rule=True, body_h=1.55):
    if with_top_rule:
        add_rule(slide, left, top, width, 0.012, HAIRLINE)
        add_rule(slide, left, top, 0.36, 0.026, accent)
    y0 = top + (0.13 if with_top_rule else 0.0)
    add_tb(slide, left, y0, width, 0.30, heading, size=head_size, bold=True, color=INK, is_heading=True)
    add_tb(slide, left, y0 + 0.33, width, body_h, body, size=body_size, bold=False, color=STONE, line_spacing=1.30)


def add_speaker_notes(slide, notes_text: str):
    """写入 PPTX 演讲者视图备注（Speaker Notes）"""
    notes_slide = slide.notes_slide
    tf = notes_slide.notes_text_frame
    tf.text = notes_text.strip()


def add_header(slide, kicker: str, title: str, page_no: int, total: int = MAIN_TOTAL, footer_text: str | None = None):
    set_bg(slide, BG_IVORY)
    add_slide_transition(slide, kind="fade", spd="fast")
    add_tb(slide, 0.72, 0.34, 8.8, 0.28, kicker, size=10.8, bold=True, color=TERRA_DEEP, is_heading=True)
    add_tb(slide, 11.4, 0.34, 1.21, 0.28, f"{page_no:02d} / {total:02d}", size=10.4, bold=False, color=MUTED, align=PP_ALIGN.RIGHT, force_serif=True)
    add_tb(slide, 0.72, 0.66, 11.89, 0.56, title, size=21.2, bold=True, color=INK, is_heading=True)
    add_rule(slide, 0.72, 1.30, 11.89, 0.012, HAIRLINE)
    ft = footer_text if footer_text is not None else f"{TEAM_NAME}  ·  沪深300 价值低波精选策略（M4 · IV 配权升级版）  ·  雪球模拟组合 ZH3689205"
    add_tb(slide, 0.72, 7.12, 11.89, 0.24, ft, size=9.4, color=MUTED)


def add_section_slide(slide, num_str: str, title: str, subtitle: str, toc_items: list[str],
                      page_no: int, total: int = MAIN_TOTAL, accent=TERRA_DEEP):
    set_bg(slide, BG_OAT)
    add_slide_transition(slide, kind="push", spd="med")
    add_tb(slide, 0.72, 0.42, 8.8, 0.28, f"{TEAM_NAME}  ·  沪深300 价值低波精选策略（M4 · IV 配权升级版）", size=10.4, color=MUTED, is_heading=True)
    add_tb(slide, 11.4, 0.42, 1.21, 0.28, f"{page_no:02d} / {total:02d}", size=10.4, color=MUTED, align=PP_ALIGN.RIGHT, force_serif=True)

    add_tb(slide, 0.68, 1.55, 3.6, 2.4, num_str, size=120, bold=False, color=GHOST, force_serif=True)

    n1 = len(slide.shapes)
    add_rule(slide, 4.35, 2.30, 0.65, 0.038, accent)
    add_tb(slide, 4.35, 2.55, 8.2, 0.85, title, size=38, bold=True, color=INK, is_heading=True)
    add_tb(slide, 4.35, 3.52, 7.9, 0.60, subtitle, size=14.8, color=STONE, line_spacing=1.35)
    title_ids = track_ids(slide, n1)

    toc_groups = []
    add_rule(slide, 4.35, 4.55, 8.1, 0.012, HAIRLINE)
    col_w = 8.1 / len(toc_items)
    toc_sz = 11.4 if len(toc_items) >= 6 else 12.0
    for i, item in enumerate(toc_items):
        n_c = len(slide.shapes)
        x = 4.35 + i * col_w
        add_tb(slide, x, 4.78, col_w - 0.10, 0.26, f"0{i+1}", size=10.0, bold=True, color=accent, force_serif=True)
        add_tb(slide, x, 5.04, col_w - 0.08, 0.48, item, size=toc_sz, bold=False, color=INK, is_heading=True)
        toc_groups.append((track_ids(slide, n_c), 180 + i * 75))

    add_smooth_builds(slide, [[(title_ids, 0)] + toc_groups], auto_first=True)


def add_pic_fit(slide, img_path: Path, left, top, max_w, max_h):
    with Image.open(img_path) as im:
        iw, ih = im.size
    aspect = iw / ih
    w, h = max_w, max_w / aspect
    if h > max_h:
        h = max_h
        w = max_h * aspect
    x = left + (max_w - w) / 2.0
    y = top + (max_h - h) / 2.0
    slide.shapes.add_picture(str(img_path), Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def set_cell_borders(cell, top_hex=None, bottom_hex=None, sz_pt=0.6):
    tcPr = cell._tc.get_or_add_tcPr()
    for tag in ("a:lnL", "a:lnR", "a:lnT", "a:lnB"):
        old = tcPr.find(qn(tag))
        if old is not None:
            tcPr.remove(old)
    w_emu = str(int(sz_pt * 12700))
    for tag, col in (("a:lnL", None), ("a:lnR", None), ("a:lnT", top_hex), ("a:lnB", bottom_hex)):
        ln = OxmlElement(tag)
        ln.set("w", w_emu)
        if col:
            sf = OxmlElement("a:solidFill")
            srgb = OxmlElement("a:srgbClr")
            srgb.set("val", col)
            sf.append(srgb)
            ln.append(sf)
        else:
            ln.append(OxmlElement("a:noFill"))
        tcPr.append(ln)


def add_editorial_table(slide, left, top, width, height, headers: list[str], rows: list[list[str]],
                        font_size=10.0, highlight_rows: set[int] | None = None,
                        col_widths: list[float] | None = None, left_align_cols: set[int] | None = None,
                        highlight_col: int | None = None):
    tbl_shape = slide.shapes.add_table(len(rows) + 1, len(headers), Inches(left), Inches(top), Inches(width), Inches(height))
    tbl = tbl_shape.table
    tblPr = tbl._tbl.tblPr
    for attr in ("bandRow", "firstRow"):
        if attr in tblPr.attrib:
            del tblPr.attrib[attr]
    if col_widths:
        for i, cw in enumerate(col_widths):
            tbl.columns[i].width = Inches(cw)
    hi_set = highlight_rows or set()
    la_set = left_align_cols if left_align_cols is not None else {0}

    for c_i, h in enumerate(headers):
        cell = tbl.cell(0, c_i)
        cell.fill.solid()
        is_hc = (highlight_col is not None and c_i == highlight_col)
        cell.fill.fore_color.rgb = TERRA_SOFT if is_hc else BG_HEADER
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        set_cell_borders(cell, top_hex="141413", bottom_hex="69655D", sz_pt=0.9)
        lines = h.split("\n")
        for li, line in enumerate(lines):
            p = cell.text_frame.paragraphs[0] if li == 0 else cell.text_frame.add_paragraph()
            p.alignment = PP_ALIGN.LEFT if c_i in la_set else PP_ALIGN.CENTER
            r = p.add_run()
            r.text = line
            set_font(r, font_size, bold=True, color=(TERRA_DEEP if is_hc else INK), is_heading=True)

    n_rows = len(rows)
    for r_i, rdata in enumerate(rows, start=1):
        is_hi = (r_i - 1) in hi_set
        is_last = (r_i == n_rows)
        for c_i, val in enumerate(rdata):
            cell = tbl.cell(r_i, c_i)
            is_hc = (highlight_col is not None and c_i == highlight_col)
            cell.fill.solid()
            if is_hi or is_hc:
                cell.fill.fore_color.rgb = TERRA_SOFT
            else:
                cell.fill.fore_color.rgb = BG_IVORY if r_i % 2 == 1 else BG_BAND
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            set_cell_borders(cell, bottom_hex=("141413" if is_last else "D4D0C4"), sz_pt=(0.9 if is_last else 0.5))
            lines = val.split("\n")
            for li, line in enumerate(lines):
                p = cell.text_frame.paragraphs[0] if li == 0 else cell.text_frame.add_paragraph()
                p.alignment = PP_ALIGN.LEFT if c_i in la_set else PP_ALIGN.CENTER
                p.line_spacing = 1.20
                r = p.add_run()
                r.text = line
                set_font(r, font_size, bold=(is_hi or is_hc or c_i == 0),
                         color=(TERRA_DEEP if (is_hi or is_hc) else INK),
                         is_heading=(c_i == 0 or is_hc))
    return tbl_shape


def load_all() -> dict:
    return {
        "m3": pd.read_csv(M3_RES / "metrics_v3.csv"),
        "oi": pd.read_csv(M3_RES / "overnight_intraday_v3.csv"),
        "decomp": pd.read_csv(M3_RES / "decomp_v3.csv"),
        "cap_s_v3": pd.read_csv(M4_RES / "capacity_stress_v3.csv"),
        "fee_v3": pd.read_csv(M4_RES / "fee_analysis_v3.csv"),
        "xq_bt": pd.read_csv(M4_XQ / "xueqiu_30_tracking_backtest.csv"),
        "xq_ver": json.loads((M4_XQ / "xueqiu_screenshot_verified.json").read_text(encoding="utf-8")),
        "m4_perf": pd.read_csv(PKG / "归档结果/M4扩展/分期绩效.csv"),
        "m5_perf": pd.read_csv(PKG / "归档结果/M5/metrics_iv_compare.csv"),
        "v4_sum": json.loads((M4_V4 / "m4_iv_summary.json").read_text(encoding="utf-8")),
        "v4_pair": pd.read_csv(M4_V4 / "m4_iv_paired_tests.csv"),
        "v4_stress": pd.read_csv(M4_V4 / "m4_iv_capacity_stress.csv"),
        "v4_fee": pd.read_csv(M4_V4 / "m4_iv_fee_analysis.csv"),
    }


def pct(x, signed=True, d=2):
    return f"{x*100:{'+' if signed else ''}.{d}f}%"


def export_pdf_and_pngs(pptx_path: Path, pdf_path: Path, out_dir: Path, preview_dir: Path):
    lo_env = {**os.environ, "HOME": "/tmp"}
    subprocess.run([
        "soffice", "-env:UserInstallation=file:///tmp/lo_deck", "--headless",
        "--convert-to", "pdf", "--outdir", str(out_dir), str(pptx_path),
    ], env=lo_env, check=True)
    for old in preview_dir.glob("*.png"):
        old.unlink()
    subprocess.run(["pdftoppm", "-png", "-r", "120", str(pdf_path), str(preview_dir / "slide")], check=True)
    return sorted(preview_dir.glob("*.png"))


# =============================================================================
# 构建主路演 16 页（路演_v4_IV升级版.pptx）
# =============================================================================
def build_main_deck(D: dict):
    m3, oi = D["m3"], D["oi"]
    m4p, m5p = D["m4_perf"], D["m5_perf"]
    v4s = D["v4_sum"]
    v4_fee = D["v4_fee"][D["v4_fee"]["series"] == "m4_30_iv_net10bp"].set_index("plan_id")
    v4_st = D["v4_stress"]
    fee_v3 = D["fee_v3"][D["fee_v3"]["series"] == "hs300_M4_net10bp"].set_index("plan_id")

    def gm(exp, mod, st="all", fee="net_10bp"):
        return m3[(m3["experiment"] == exp) & (m3["model"] == mod) & (m3["stage"] == st) & (m3["fee_scenario"] == fee)].iloc[0]

    def gp4(scheme, stage="全期", fee="net_10bp"):
        return m4p[(m4p["配权"] == scheme) & (m4p["期间"] == stage) & (m4p["费用"] == fee)].iloc[0]

    def gp5(rule, stage="all", fee="net_10bp"):
        return m5p[(m5p["weight_rule"] == rule) & (m5p["stage"] == stage) & (m5p["fee_scenario"] == fee)].iloc[0]

    hs_m4 = gm("hs300_clean", "M4")
    zz_m4 = gm("zz500", "M4")
    hs_m0b_gr = gm("hs300_full", "M0b", "all", "gross")
    hs_m0b_net = gm("hs300_full", "M0b", "all", "net_10bp")
    m0b_cost_pp = (hs_m0b_gr["cum_return"] - hs_m0b_net["cum_return"]) * 100

    iv_all = gp4("IV", "全期")
    iv_val = gp4("IV", "前段")
    iv_seen = gp4("IV", "后段")
    gmvp_all = gp4("GMVP", "全期")
    gmvp_gr = gp4("GMVP", "全期", "gross")
    iv_gr = gp4("IV", "全期", "gross")
    ew30_all = gp4("等权", "全期")
    tier30_all = gp4("分层", "全期")

    m5_ew = gp5("EW", "all")
    m5_iv = gp5("IV", "all")
    dd_iv = v4s["drawdown_profiles"]["IV"]
    ind_iv = v4s["industry_summary"]["IV"]
    ind_gm = v4s["industry_summary"]["GMVP"]

    dec = D["decomp"]
    hs_m4_d = dec[(dec["experiment"] == "hs300_clean") & (dec["model"] == "M4")].set_index("component")["ann_arith_pct"]
    hs_m5_d = dec[(dec["experiment"] == "hs300_clean") & (dec["model"] == "M5")].set_index("component")["ann_arith_pct"]
    zz_m4_d = dec[(dec["experiment"] == "zz500") & (dec["model"] == "M4")].set_index("component")["ann_arith_pct"]
    zz_m5_d = dec[(dec["experiment"] == "zz500") & (dec["model"] == "M5")].set_index("component")["ann_arith_pct"]

    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]

    # -------------------------------------------------------------------------
    # P01｜封面
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    set_bg(s, BG_IVORY)
    add_slide_transition(s, kind="fade", spd="fast")
    add_rule(s, 0.72, 0.68, 0.65, 0.036, TERRA)
    add_tb(s, 0.72, 0.92, 10.5, 0.34, f"《量化交易技术理论与实践》期末路演  ·  {TEAM_NAME}", size=12.2, bold=True, color=TERRA_DEEP, is_heading=True)
    add_tb(s, 0.72, 1.44, 11.9, 1.48, "沪深300 价值低波精选策略（M4 · IV 升级版）\n四因子等权选股 + 逆波动率配权私募方案", size=34.5, bold=True, color=INK, line_spacing=1.18, is_heading=True)
    add_tb(s, 0.72, 3.06, 11.8, 0.42, "四因子各占 25% 锁定选股底座  ·  30 股前 45 缓冲  ·  60 日逆波动率（IV）配权  ·  每 5 交易日调仓", size=13.2, color=STONE)

    add_rule(s, 0.72, 3.78, 11.89, 0.012, HAIRLINE)
    stats = [
        ("主推 M4-30 IV 几何年化", pct(iv_all["年化收益"]), f"累计 {pct(iv_all['累计收益'])}\n已扣交易成本，未扣产品费", TERRA_DEEP),
        ("算术夏普 / 最大回撤", f"{iv_all['夏普']:.2f} / -15.23%", f"单次平均单边换手 {pct(iv_all['平均单边换手'], False)}\n较价格指数回撤浅 9.57pp", OCHRE_DEEP),
        ("中证500 跨池底座年化", pct(zz_m4["ann_geom"]), f"沪深300 底座 {pct(hs_m4['ann_geom'])}\n跨池四因子等权 8 模型居首", SAGE_DEEP),
        ("机构 C 档历史模拟费后", pct(v4_fee.loc["C", "ann_geom"]), f"相对价格指数超额提成 15%\n年化费拖累 −{v4_fee.loc['C','ann_fee_drag']*100:.2f}pp · IR {v4_fee.loc['C','info_ratio']:.2f}", INK),
    ]
    stat_groups = []
    col_w = 11.89 / 4.0
    for i, (lbl, val, sub, col) in enumerate(stats):
        n_c = len(s.shapes)
        x = 0.72 + i * col_w
        if i > 0:
            add_vrule(s, x - 0.14, 3.98, 1.50, 0.010, HAIRLINE)
        add_tb(s, x, 3.96, col_w - 0.18, 0.28, lbl, size=10.5, bold=True, color=MUTED, is_heading=True)
        add_tb(s, x, 4.30, col_w - 0.18, 0.56, val, size=24.5 if len(val) > 12 else 26.5, bold=True, color=col, force_serif=True)
        add_tb(s, x, 4.96, col_w - 0.18, 0.54, sub, size=10.1, color=STONE, line_spacing=1.28)
        stat_groups.append((track_ids(s, n_c), i * 100))
    add_rule(s, 0.72, 5.68, 11.89, 0.012, HAIRLINE)

    add_tb(s, 0.72, 5.94, 11.89, 0.34, "李钰鹏 (2024104286)  ·  刘宇睿 (2024101054)  ·  张沐 (2024101056)  ·  张恒瑞 (2024101062)", size=12.0, bold=True, color=INK, is_heading=True)
    add_tb(s, 0.72, 6.34, 11.89, 0.32, "指导教师：肖亮海    |    雪球模拟组合：ZH3689205 (xueqiu.com/P/ZH3689205)    |    GitHub：github.com/byhenryz/csi300-quant-strategy", size=10.8, color=STONE)
    add_smooth_builds(s, [stat_groups], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:40｜开场自动浮入 4 个大数字，无需点击。\n"
        "【3 句核心提词】\n"
        "1. 各位老师好，今天汇报 EnTech · Enlightenment Quant 的期末方案《沪深 300 价值低波精选策略——M4 · IV 配权升级版》。\n"
        "2. 策略做成两层：选股层坚持四因子各 25% 等权锁定；持仓层在精选 30 只股上引入 60 日逆波动率（IV）配权，每 5 交易日调仓。\n"
        "3. 扣完千一印花税后，M4-30 IV 几何年化 +18.64%、夏普 1.25、回撤 -15.23%、单次换手 3.85%；中证 500 同底座 +13.28% 居首，机构 C 档费后年化 +15.13%。\n"
        "【必报数字】+18.64% / 1.25 / -15.23% / 3.85% / +13.28% / +15.13%"
    ))

    # -------------------------------------------------------------------------
    # P02｜团队与分工
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "团队与分工", "四位成员按数据、选股、回测配权与产品化顺序协作", 2)
    members = [
        ("01", "李钰鹏", "数据整理与校验", "双池动态成分数据底座",
         "搭建沪深300（520股）与中证500（1,107股）94 期月度动态成分库，整合行情、估值、复权与逐日 ST 状态，用 SHA-256 指纹锁定全部 21 份输入文件。", OCHRE_DEEP),
        ("02", "刘宇睿", "因子筛选与组合配权", "101 因子重筛与 M4-30 五配权扩展",
         "完成双池 101 因子多重检验与 8 组消融定案 M4，排查 Alpha015 缺值陷阱；在冻结选股上扩展 IV、有约束 GMVP 与最大分散化配权及 5 阶 Newey-West 统计检验。", TERRA_DEEP),
        ("03", "张沐", "回测引擎与 IV 复核", "无前视撮合、风险核查与 M5 配权对照",
         "搭建开盘撮合账户引擎，完成 63 组账户零残差回测与双实现独立复算；在 M5 50 股开展 60 日逆波动率对照实验，核查行业暴露与风控条款。", SAGE_DEEP),
        ("04", "张恒瑞", "产品化与总整合", "同口径容量、费率、雪球与路演交付",
         "基于归档持仓机精级复算 M4-30 IV 与 GMVP 行业集中度、多档容量超限与四档高水位费后净值，落地雪球 30 股前 45 缓冲跟踪并统筹路演与复现包。", TERRA_DEEP),
    ]
    row_groups = []
    for i, (num, name, role, headline, desc, col) in enumerate(members):
        n0 = len(s.shapes)
        y = 1.60 + i * 1.32
        if i > 0:
            add_rule(s, 0.72, y - 0.14, 11.89, 0.010, HAIRLINE)
        add_tb(s, 0.72, y + 0.04, 0.90, 0.65, num, size=30, bold=False, color=col, force_serif=True)
        add_tb(s, 1.72, y + 0.06, 2.38, 0.36, name, size=16.5, bold=True, color=INK, is_heading=True)
        add_tb(s, 1.72, y + 0.48, 2.38, 0.30, role, size=11.4, bold=False, color=MUTED, is_heading=True)
        add_vrule(s, 4.25, y + 0.10, 0.88, 0.010, HAIRLINE)
        add_tb(s, 4.55, y + 0.04, 8.05, 0.34, headline, size=13.5, bold=True, color=INK, is_heading=True)
        add_tb(s, 4.55, y + 0.42, 8.05, 0.68, desc, size=11.6, color=STONE, line_spacing=1.32)
        row_groups.append((track_ids(s, n0), i * 110))
    add_rule(s, 0.72, 6.84, 11.89, 0.010, HAIRLINE)
    add_smooth_builds(s, [row_groups], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:25｜自动浮入 4 行分工，无需点击。\n"
        "【3 句核心提词】\n"
        "1. 我们四人按流水线分工：李钰鹏搭建双池动态成分底座并用 SHA-256 锁死 21 份输入。\n"
        "2. 刘宇睿完成 101 因子重筛、定案 M4，并在冻结选股上做 M4-30 五配权扩展与 Newey-West 检验。\n"
        "3. 张沐负责开盘无前视撮合与 M5 复核；我负责产品化复算、容量费率、雪球跟踪与网页/报告集成。\n"
        "【必报数字】520 股 / 1,107 股 / 21 份输入 / 63 组账户零残差"
    ))

    # -------------------------------------------------------------------------
    # P03｜章节过渡页 · 01 策略架构与配权升级
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_section_slide(
        s, "01", "策略架构与配权升级",
        "先用四因子等权稳住选股与换手，再用 60 日逆波动率配权升级收益",
        ["痛点与目标", "两层规则", "选股演进", "配权升级", "因子归因", "回撤与风控"],
        page_no=3, accent=TERRA_DEEP,
    )
    add_speaker_notes(s, (
        "【时长与动画】0:08｜过渡页，顺手切换。\n"
        "【3 句核心提词】\n"
        "1. 进入第一部分，沿着六步交代策略怎么造、为什么敢配权、收益从哪来。\n"
        "2. 核心逻辑是先稳住低换手选股底座，再在不改选股的前提下做逆波动率配仓。\n"
        "3. 重点看第 6 页排坑、第 7 页配权决断、以及第 8 页 Fama-MacBeth 因子归因。"
    ))

    # -------------------------------------------------------------------------
    # P04｜痛点与目标
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "01 策略架构与配权升级", "为什么放弃高换手短窗量价对照，坚持低换手防御？", 4)

    n1 = len(s.shapes)
    add_tb(s, 0.72, 1.60, 5.55, 0.30, "现实一 · 被动持有宽基的回撤代价", size=12.2, bold=True, color=OCHRE_DEEP, is_heading=True)
    add_tb(s, 0.72, 2.00, 2.85, 0.90, "-24.8%", size=44, bold=True, color=STONE, force_serif=True)
    add_tb(s, 3.65, 2.22, 0.60, 0.45, "vs", size=16, bold=False, color=MUTED, align=PP_ALIGN.CENTER, force_serif=True)
    add_tb(s, 4.30, 2.00, 2.15, 0.90, "-15.2%", size=44, bold=True, color=TERRA_DEEP, force_serif=True)
    add_tb(s, 0.72, 2.98, 5.60, 0.96,
           "2023–2026 年沪深300 价格指数几乎原地踏步（-0.33%），期间最大回撤深达 -24.80%。同样扎根大盘成分池，M4-30 IV 将最大回撤收窄 9.57 个百分点。",
           size=11.8, color=STONE, line_spacing=1.38)
    left_top_ids = track_ids(s, n1)

    add_vrule(s, 6.62, 1.66, 2.25, 0.012, HAIRLINE)

    n1b = len(s.shapes)
    add_tb(s, 6.95, 1.60, 5.65, 0.30, "现实二 · 高换手短窗量价对照（M0b，同样 5 日调仓）", size=12.2, bold=True, color=BRICK, is_heading=True)
    add_tb(s, 6.95, 2.00, 2.95, 0.90, "-37.4pp", size=44, bold=True, color=BRICK, force_serif=True)
    add_tb(s, 9.95, 2.12, 2.65, 0.78, "毛收益 +28.54%\n扣费后 -8.88%", size=14.5, bold=True, color=INK, line_spacing=1.35, force_serif=True)
    add_tb(s, 6.95, 2.98, 5.65, 0.96,
           f"早期对照 M0b 给短窗量价信号 50% 权重，虽与 M4 同样每 5 交易日调仓，但单次单边换手达 51.70%，双边成本直接吞噬 {m0b_cost_pp:.1f} 个百分点。",
           size=11.8, color=STONE, line_spacing=1.38)
    right_top_ids = track_ids(s, n1b)

    n2_h = len(s.shapes)
    add_tb(s, 0.72, 4.30, 11.89, 0.34, "因此我们把策略设计收敛为三件事", size=13.5, bold=True, color=INK, is_heading=True)
    goal_head_ids = track_ids(s, n2_h)
    tri_cols = [
        ("缓和下跌", "选股筛入低波与低换手标的，配权再按 60 日逆波动率倾斜，样本内最大回撤控制在 -15.23%，明显浅于宽基（-24.80%）。", TERRA_DEEP),
        ("严控换手", "周频检查配合排名缓冲带，把单次平均单边换手压在 4% 以内（IV 仅 3.85%），避免交易摩擦吃掉选股与配权增量。", SAGE_DEEP),
        ("防过拟合", "选股因子保持各占 25% 跨池不变，配权规则计算前一次性设定（无网格调参），并披露配对统计检验与容量边界。", OCHRE_DEEP),
    ]
    g_groups = [(goal_head_ids, 0)]
    for i, (h, b, col) in enumerate(tri_cols):
        n_c = len(s.shapes)
        x = 0.72 + i * 4.10
        add_editorial_note(s, x, 4.78, 3.68, h, b, accent=col, head_size=14.2, body_size=11.6)
        g_groups.append((track_ids(s, n_c), 80 + i * 110))
    add_smooth_builds(s, [[(left_top_ids, 0), (right_top_ids, 140)], g_groups], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:40｜自动出上方两实测痛点 → [点击1] 出下方三条设计目标。\n"
        "【3 句核心提词】\n"
        "1. 第一个现实：2023–2026 年沪深 300 价格指数原地踏步（-0.33%），中途回撤深达 -24.8%；我们的 M4-30 IV 把回撤收窄到 -15.2%，浅 9.57pp。\n"
        "2. 第二个现实：高换手短窗量价对照 M0b 虽同样每 5 天调仓，单次换手却高达 51.7%，摩擦吃掉 37.4 个百分点，毛赚 28.54% 变成净亏 -8.88%。\n"
        "3. [点击] 因此我们把策略收敛为三件事：缓和下跌、严控换手在 4% 以内、选股固定等权防过拟合。\n"
        "【必报数字】-24.8% vs -15.2% / M0b 51.7% 换手 / -37.4pp 摩擦"
    ))

    # -------------------------------------------------------------------------
    # P05｜两层规则架构（核心改写：选股等权不变 + 持仓 60 日 IV 配权）
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "01 策略架构与配权升级", "两层解耦设计：选股层四因子等权不变 + 持仓层 60 日逆波动率配权", 5)

    n1 = len(s.shapes)
    add_tb(s, 0.72, 1.52, 6.20, 0.34, "第一层 · 选股打分（四项各占 25%，跨池冻结不变）", size=14.2, bold=True, color=INK, is_heading=True)
    add_soft_rect(s, 0.72, 1.98, 6.18, 2.16, fill_color=TERRA_SOFT)
    add_tb(s, 1.00, 2.14, 5.65, 0.32, "50%  价值双指标（不做行业中性化，保留低估值风格）", size=12.4, bold=True, color=TERRA_DEEP, is_heading=True)
    add_tb(s, 1.00, 2.56, 5.65, 0.64, "BP（账面市值比 1/PB，25%）  按净资产与市值比值排序，纳入相对低估值标的。", size=11.6, color=INK, line_spacing=1.30)
    add_tb(s, 1.00, 3.28, 5.65, 0.64, "EP（盈利收益率 1/PE，25%）  只保留盈利为正标的，剔除当期亏损股票。", size=11.6, color=INK, line_spacing=1.30)

    add_soft_rect(s, 0.72, 4.34, 6.18, 2.38, fill_color=SAGE_SOFT)
    add_tb(s, 1.00, 4.50, 5.65, 0.32, "50%  低风险双指标（先扣掉申万行业与市值影响）", size=12.4, bold=True, color=SAGE_DEEP, is_heading=True)
    add_tb(s, 1.00, 4.92, 5.65, 0.64, "LowVol60（60日低波动，25%）  优先选入过去 60 交易日收益波动较小的标的。", size=11.6, color=INK, line_spacing=1.30)
    add_tb(s, 1.00, 5.64, 5.65, 0.88, "LowTurn20（20日低换手，25%）  选入过去 20 日成交温和股票；计算滚动前屏蔽停牌日。本次升级不改动任何因子权重。", size=11.6, color=INK, line_spacing=1.30)
    left_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_tb(s, 7.35, 1.52, 5.26, 0.34, "第二层 · 持仓浓缩、缓冲与 60 日 IV 配权", size=14.2, bold=True, color=INK, is_heading=True)
    rules = [
        ("30 股前 45 缓冲", "每 5 交易日检查；老持仓跌出前 30 但仍在前 45 时保留，避免临界反复换股。"),
        ("60 日逆波动率 IV", "执行日前 60 日后复权收益算 σ，按 (1/σ) 归一化配仓；严格无前视、0 缺失填补。"),
        ("自然限仓 1%–7%", "历史最高单股权重恰好 7.00%（与 1%–7% 限仓版完全重合），平均有效持股 28.5 只。"),
        ("次日开盘撮合", "收盘算分与权重，次日开盘按真实停牌与涨跌停状态成交，无事后网格搜索。"),
    ]
    for i, (rh, rb) in enumerate(rules):
        y = 1.98 + i * 0.80
        add_rule(s, 7.35, y, 5.26, 0.010, HAIRLINE)
        add_tb(s, 7.35, y + 0.09, 1.95, 0.34, rh, size=11.8, bold=True, color=INK, is_heading=True)
        add_tb(s, 9.35, y + 0.09, 3.26, 0.64, rb, size=10.8, color=STONE, line_spacing=1.24)

    add_stat_item(s, 7.35, 5.26, 5.26, "升级后交易摩擦 · 每次调仓平均单边换手", "3.85%",
                  "较 30 股等权（2.67%）高 1.18pp；GMVP 为 10.05%，M0b 为 51.70%", accent=TERRA_DEEP, val_size=33.0)
    right_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(left_ids, 0)], [(right_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:50｜自动出左栏选股层 → [点击1] 出右栏浓缩与 IV 配权层。\n"
        "【3 句核心提词】\n"
        "1. 左栏选股打分：BP、EP（不做行业中性化、剔除亏损）+ LowVol60、LowTurn20（先扣行业市值、屏蔽停牌日），四项各占 25% 跨池冻结，本次一字未改。\n"
        "2. [点击] 右栏持仓层：浓缩至 30 股，老持仓留在前 45 名内即保留，把调仓换手稳在 3.85%。\n"
        "3. 配仓按执行日前 60 日逆波动率（1/σ）归一化，无网格搜索，最高单股恰好 7.00%，有效持股 28.5 只，次日开盘按真实停牌涨跌停撮合。\n"
        "【必报数字】四因子各 25% / 30 股前 45 缓冲 / 60 日 1/σ / 3.85% 换手"
    ))

    # -------------------------------------------------------------------------
    # P06｜第一步：选股底座净值演进与 Alpha015 排查
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "01 策略架构与配权升级", "第一步（买什么）：先排 Alpha015 入池陷阱，锁定 M4 选股底座", 6)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "01_hs300_ablation_nav.png", 0.52, 1.44, 8.26, 5.48)
    fig_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_soft_rect(s, 8.98, 1.48, 3.64, 1.66, fill_color=TERRA_SOFT)
    add_rule(s, 8.98, 1.48, 3.64, 0.028, TERRA_DEEP)
    add_tb(s, 9.16, 1.60, 3.30, 0.28, "关键排查 · 同分 M1 解除无关因子缺值约束", size=10.5, bold=True, color=TERRA_DEEP, is_heading=True)
    add_tb(s, 9.16, 1.92, 3.30, 0.44, "换手 41.91% → 2.35%", size=20.0, bold=True, color=INK, force_serif=True)
    add_tb(s, 9.16, 2.42, 3.30, 0.64, "3,789 次持仓退出中有 3,605 次（95.1%）仅因无关因子 Alpha015 缺失；对齐干净池后再比各选股模型。", size=9.9, color=STONE, line_spacing=1.25)
    diag_ids = track_ids(s, n2)

    n3 = len(s.shapes)
    add_stat_item(s, 8.98, 3.34, 3.64, "选股底座 · 沪深300 M4-50 等权", f"{pct(hs_m4['ann_geom'])}",
                  f"累计 {pct(hs_m4['cum_return'])} · 夏普 {hs_m4['sharpe_arith_rf0']:.2f} · 换手 {pct(hs_m4['mean_half_turn'], False)}", accent=TERRA_DEEP, val_size=28.0)
    add_editorial_note(
        s, 8.98, 5.04, 3.64, "为何定案 M4 作选股底座？",
        "沪深300 上 M5（+60.8%）略高于 M4（+56.6%），但中证500 上 M5 反跌回 M4 下方，M4（+57.7%）在跨池 8 模型中居首。选股规则先冻结在 M4，下一步再优化持仓配权。",
        accent=SAGE_DEEP, head_size=11.8, body_size=10.4, body_h=1.50,
    )
    res_ids = track_ids(s, n3)
    add_smooth_builds(s, [[(fig_ids, 0)], [(diag_ids, 0)], [(res_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:52｜自动出左图 → [点击1] 出右上 Alpha015 排查 → [点击2] 出右下定案 M4。\n"
        "【3 句核心提词】\n"
        "1. 先讲关键排坑：[点击1] 基准 M1 公式根本不用 Alpha015，但共同池缺值约束导致 3,789 次退出中有 3,605 次（95.1%）因 015 缺失被迫换出。\n"
        "2. 解除无关缺值约束后，同一评分 M1 单次换手从 41.91% 骤降到 2.35%，累计收益从 -3.44% 跃升至 +51.11%。\n"
        "3. [点击2] 对齐干净池后再比：沪深 300 M4 底座年化 13.05%（+56.58%），虽略低于 M5，但在中证 500 池 M4 达 +57.7%（+13.28%）排 8 模型第一，故冻结 M4。\n"
        "【必报数字】95.1%（3,605/3,789）/ 换手 41.91%→2.35% / 底座 13.05% & 13.28%"
    ))

    # -------------------------------------------------------------------------
    # P07｜第二步：组合配权升级高潮页（主推 IV 18.64% vs 克制弃选 GMVP 19.28%）
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "01 策略架构与配权升级", "第二步（怎么配仓）：定案 IV（+18.64%），克制弃选最高收益 GMVP", 7)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "02_m4_weighting_upgrade_nav.png", 0.50, 1.44, 8.22, 5.48)
    fig_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_soft_rect(s, 8.92, 1.48, 3.70, 2.48, fill_color=TERRA_SOFT)
    add_rule(s, 8.92, 1.48, 3.70, 0.030, TERRA_DEEP)
    add_tb(s, 9.10, 1.60, 3.36, 0.26, "主推定案 · M4-30 IV 逆波动率", size=10.8, bold=True, color=TERRA_DEEP, is_heading=True)
    add_tb(s, 9.10, 1.88, 3.36, 0.50, f"{pct(iv_all['年化收益'])}  |  夏普 {iv_all['夏普']:.2f}", size=19.5, bold=True, color=INK, force_serif=True)
    add_tb(s, 9.10, 2.44, 3.36, 1.42,
           f"• 阶梯演进：50 股底座 13.05% → 30 股等权 {pct(ew30_all['年化收益'], False)} → IV {pct(iv_all['年化收益'], False)}。\n"
           f"• 两段稳赢：前段 {pct(iv_val['年化收益'], False)}、后段 {pct(iv_seen['年化收益'], False)} 均高于等权与分层（对分层 NW 检验 p=0.013）。\n"
           f"• 换手仅 {pct(iv_all['平均单边换手'], False)}，有效持股 28.5 只。",
           size=10.1, color=STONE, line_spacing=1.28)
    iv_ids = track_ids(s, n2)

    n3 = len(s.shapes)
    add_editorial_note(
        s, 8.92, 4.18, 3.70, "为何弃选更高收益的 GMVP（+19.28%）？",
        f"• 换手飙升：单次换手由 3.85% 升至 10.05%，扣费领先从毛收益 {(gmvp_gr['年化收益']-iv_gr['年化收益'])*100:.2f}pp 缩至 {(gmvp_all['年化收益']-iv_all['年化收益'])*100:.2f}pp。\n"
        "• 统计不显著：5 阶 NW 检验年化对数差 +0.54pp，95% 区间 [-2.46, +3.55]（p=0.722）。\n"
        "• 重仓与容量：平均 8.6 只顶满 7% 上限，有效持股降至 18.1 只，流动性容量不到 IV 一半。",
        accent=SAGE_DEEP, head_size=11.8, body_size=10.2, body_h=2.35,
    )
    gmvp_ids = track_ids(s, n3)
    add_smooth_builds(s, [[(fig_ids, 0)], [(iv_ids, 0)], [(gmvp_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】1:05｜核心高潮页！自动出左图 → [点击1] 出右上主推 IV → [点击2] 出右下弃选 GMVP。\n"
        "【3 句核心提词】\n"
        "1. [点击1] 同样 30 只股票实现三阶跃升：50 股底座 13.05% → 30 股等权 17.46% → 叠加 60 日 IV 推升至 +18.64%（夏普 1.25），且前段 27.68%、后段 9.52% 两段均稳赢分层（p=0.013）。\n"
        "2. [点击2] 绿线 GMVP 年化 +19.28% 虽更高，但我们克制弃选：换手从 3.85% 飙到 10.05%，扣费后领先缩至 +0.64pp。\n"
        "3. 更硬的两关：5 阶 Newey-West 检验 GMVP 对 IV 差 +0.54pp、95% 区间 [-2.46,+3.55] 跨零（p=0.722）；且平均 8.6 只顶满 7% 上限，有效持股仅 18.1 只、容量不到 IV 一半。\n"
        "【必报数字】IV 18.64% / 夏普 1.25 / 换手 3.85% vs GMVP 19.28% / 10.05% / p=0.722"
    ))

    # -------------------------------------------------------------------------
    # P08｜【新增必考页】收益来源归因：7 因子 Fama-MacBeth 滞后持仓分解
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "01 策略架构与配权升级", "收益从哪里来？选股底座 7 因子 Fama–MacBeth 归因精确闭合", 8)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "02b_fm_attribution_dual_pool_v4.png", 0.50, 1.42, 8.26, 5.52)
    fig_ids = track_ids(s, n1)

    hs_bp_p = hs_m4_d["factor_bp"] * 100
    hs_ep_p = hs_m4_d["factor_ep"] * 100
    hs_lvt_p = (hs_m4_d["factor_lowvol_60"] + hs_m4_d["factor_lowturn_20"]) * 100
    hs_res_p = hs_m4_d["specific_residual_and_timing"] * 100
    hs_m5_eb = hs_m5_d["factor_eb_proxy"] * 100
    zz_m5_eb = zz_m5_d["factor_eb_proxy"] * 100
    zz_ep_p = zz_m4_d["factor_ep"] * 100
    zz_lv_p = zz_m4_d["factor_lowvol_60"] * 100

    n2 = len(s.shapes)
    add_editorial_note(
        s, 8.96, 1.48, 3.66, "1. 透明驱动：价值双锚 + 中性化低风险",
        f"沪深 300 M4 由 BP（+{hs_bp_p:.2f}%）与 EP（+{hs_ep_p:.2f}%）价值双锚，叠加行业市值中性化后的低波低换手（合计 +{hs_lvt_p:.2f}%/年）贡献；特异残差仅 +{hs_res_p:.2f}%，闭合误差 < 1e-10。",
        accent=TERRA_DEEP, head_size=12.0, body_size=10.6, body_h=1.42,
    )
    add_editorial_note(
        s, 8.96, 3.30, 3.66, "2. 为何选 M4 弃 M5？（归因解释）",
        f"M5 新增的 E/B 代理在沪深 300 仅贡献 +{hs_m5_eb:.2f}%/年，但在中证 500 上显著拖累 {zz_m5_eb:.2f}%/年，证明四因子 M4 底座跨池更扎实。",
        accent=SAGE_DEEP, head_size=12.0, body_size=10.6, body_h=1.22,
    )
    add_editorial_note(
        s, 8.96, 4.98, 3.66, "3. 坦诚边界：BP 含金融配置但非纯赌银行",
        f"回归未控行业哑变量，沪深 300 的 BP 含部分低估值金融效应；但低波低换手纯风格仍贡献 +{hs_lvt_p:.2f}%，且金融仅 22.3% 的中证 500 仍靠 EP（+{zz_ep_p:.2f}%）+ 低波（+{zz_lv_p:.2f}%）居首。",
        accent=OCHRE_DEEP, head_size=12.0, body_size=10.5, body_h=1.70,
    )
    insight_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(fig_ids, 0)], [(insight_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:45｜课程考核必考页！自动出左图 → [点击1] 出右侧 3 条洞察。\n"
        "【3 句核心提词】\n"
        "1. 这页回应“收益从哪来”：50 股选股底座的 7 因子 Fama-MacBeth 滞后持仓归因，截距、因子、残差与成本完全闭合（误差 < 1e-10）。\n"
        "2. [点击] 看三条结论：沪深 300 M4 靠 BP +4.03%、EP +2.43% 和中性化低波低换手 +2.49%/年驱动，特异残差仅 +0.32%，零黑箱；右图更直接解释了弃 M5 原因——新增 E/B 在中证 500 拖累 -2.90%/年。\n"
        "3. 坦诚边界：回归未控行业哑变量，BP 含部分低估金融配置，但中性化低波低换手仍稳稳正贡献，且金融仅 22.3% 的中证 500 靠 EP +5.96% + 低波 +2.17% 照样第一。\n"
        "【必报数字】BP +4.03% / EP +2.43% / 低波低换手 +2.49% / 残差 +0.32% / M5 E/B -2.90%"
    ))

    # -------------------------------------------------------------------------
    # P09（原 P08）｜回撤与风控
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "01 策略架构与配权升级", "怎么读历史回撤？区分两项回撤口径，再看拟议专户风控", 9)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "03_drawdown_underwater_v4.png", 0.52, 1.46, 8.20, 5.44)
    fig_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_editorial_note(
        s, 8.98, 1.58, 3.63, "历史回撤（M4-30 IV，两项口径不同）",
        f"高水位最大回撤 {dd_iv['max_drawdown']*100:.2f}%，对应 {dd_iv['peak_date']} 峰值 {dd_iv['peak_nav']:.4f} 回落至 {dd_iv['trough_date']} 谷底 {dd_iv['trough_nav']:.4f}，较沪深300 价格指数（−24.80%）浅 9.57 个百分点。\n\n"
        f"全期最低单位净值为 {dd_iv['min_nav']:.4f}（{dd_iv['min_nav_date']}）。前者衡量从高点最大跌幅，后者反映组合全期最低单位价值。",
        accent=TERRA_DEEP, head_size=12.6, body_size=10.9, body_h=2.30,
    )
    h1_ids = track_ids(s, n2)

    n3 = len(s.shapes)
    add_editorial_note(
        s, 8.98, 4.30, 3.63, "拟议风控（专户条款，未纳入回测）",
        "• 事前：动态成分池剔除 ST/亏损/停牌股；针对银行偏高敞口，专户拟设单个申万一级行业 ≤35% 硬上限。\n"
        "• 事中：开盘触限跳过不追高；尾部低成交期采用多日拆单控制 5% 参与率。\n"
        "• 事后：拟设绝对单位净值 0.85 预警线（降仓至 50%）与 0.80 止损线；月度开放、6 个月锁定。",
        accent=SAGE_DEEP, head_size=12.6, body_size=10.8, body_h=2.30,
    )
    h2_ids = track_ids(s, n3)
    add_smooth_builds(s, [[(fig_ids, 0)], [(h1_ids, 0)], [(h2_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:35｜自动出左图 → [点击1] 出右上两项口径 → [点击2] 出右下拟议条款。\n"
        "【3 句核心提词】\n"
        "1. [点击1] 历史回撤必须区分两个口径：高水位最大回撤 -15.23%（25-08-25 1.8861 跌至 26-06-30 1.5989），比沪深 300 浅 9.57pp。\n"
        "2. 全期最低单位净值为 0.9907（2023-01-10），始终远离预警线。\n"
        "3. [点击2] 右下为拟议专户合同风控（未纳入回测）：单行业 ≤35% 硬上限、拆单控 5% 参与率、净值 0.85 预警降半仓与 0.80 止损。\n"
        "【必报数字】-15.23% / 浅 9.57pp / 最低净值 0.9907 / 0.85 预警 & 0.80 止损"
    ))

    # -------------------------------------------------------------------------
    # P10（原 P09）｜章节过渡页 · 02 产品方案与实证边界
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_section_slide(
        s, "02", "产品方案与实证边界",
        "回答四个落地问题：跨池稳不稳、行业集不集中、资金放多大、扣费剩多少",
        ["稳健复核", "行业集中", "机制比较", "容量费率", "雪球边界"],
        page_no=10, accent=SAGE_DEEP,
    )
    add_speaker_notes(s, (
        "【时长与动画】0:07｜过渡页，顺手切换。\n"
        "【3 句核心提词】\n"
        "1. 第二部分直奔产品落地的四个硬问题。\n"
        "2. 依次交代跨池跨模型稳健性、银行行业集中风险、2–3 亿容量边界、四档费后净值与雪球实盘。\n"
        "3. 核心基调是既展示优势，更把每一项边界摆在桌面上。"
    ))

    # -------------------------------------------------------------------------
    # P11（原 P10）｜稳健性双复核与两档产品分层
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "02 产品方案与实证边界", "稳健性双复核：选股底座跨池成立，IV 规则在 M5 亦有效但具风格特征", 11)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "04_robustness_dual_panel.png", 0.54, 1.42, 12.22, 4.02)
    fig_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_editorial_note(
        s, 0.72, 5.52, 5.72, "选股底座与配权规则分别验证",
        f"选股层：四因子各 25% 套入中证500 居 8 模型之首（{pct(zz_m4['ann_geom'])}）。配权层：同一 60 日 IV 套入 M5-50 年化由 {pct(m5_ew['ann_geom'], False)} 升至 {pct(m5_iv['ann_geom'], False)}（p=0.038），增量集中在 23–24 年、留后期微落 0.32pp，具温和低波倾斜。",
        accent=TERRA_DEEP, head_size=11.8, body_size=10.5, body_h=1.20,
    )
    add_editorial_note(
        s, 6.88, 5.52, 5.72, "透明分层的两档产品定位",
        "上游交接包聚焦沪深300 池检验配权，未对中证500 另做配权搜寻。产品落地分为两档：30 股 IV 升级版（+18.64%）作为高锐度精选专户主推；50 股等权标准版（+13.05%）作为大资金高容量底盘，按资金规模与风险偏好匹配。",
        accent=SAGE_DEEP, head_size=11.8, body_size=10.5, body_h=1.20,
    )
    note_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(fig_ids, 0)], [(note_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:40｜自动出双图 → [点击1] 出下方双验证与产品分层结论。\n"
        "【3 句核心提词】\n"
        "1. 选股与配权分开复核：左图四因子等权套进中证 500 居 8 模型第一（+13.28%）；右图 60 日 IV 套进 M5-50 年化由 13.88% 升至 15.78%（p=0.038）。\n"
        "2. 诚实披露：M5 的 IV 增量主要集中在 23–24 年，留后期微落 0.32pp，体现温和低波倾斜。\n"
        "3. [点击] 未对中证 500 另搜配权；产品分两档：2–3 亿专户主推 30 股 IV（+18.64%），3–5 亿+ 大资金用 50 股标准版（+13.05%）。\n"
        "【必报数字】中证500 +13.28% / M5 13.88%→15.78% (p=0.038) / 两档分层"
    ))

    # -------------------------------------------------------------------------
    # P12（原 P11）｜行业集中度（同口径闭合！）
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "02 产品方案与实证边界", f"精选加低波配权推升银行权重：M4-30 IV 金融均值 {ind_iv['finance_full_mean']*100:.1f}%", 12)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "05_industry_exposure_v4.png", 0.54, 1.42, 12.22, 4.02)
    fig_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_editorial_note(
        s, 0.72, 5.52, 5.72, "如实提示集中风险：为何 IV 金融占比高于 50 股版？",
        f"浓缩到前 30 股并按逆波动率加权后，银行股低波动特征使其权重从 50 股等权的 37.2% 升至 {ind_iv['bank_full_mean']*100:.1f}%（金融合计 {ind_iv['finance_full_mean']*100:.1f}%，期末 {ind_iv['finance_latest']*100:.1f}%，全期 921 天银行均超 35%）。若银行板块同跌，裸跑组合将面临显著行业集中回撤。",
        accent=TERRA_DEEP, head_size=11.8, body_size=10.5, body_h=1.20,
    )
    add_editorial_note(
        s, 6.88, 5.52, 5.72, "专户 35% 单行业硬约束与协方差启示",
        f"专户实盘拟强制设单个申万一级行业 ≤35% 上限（对应右图红虚线，且中证500 同规则金融仅 22.3%）。左图可见，考虑股票相关性的 GMVP 自动将金融均值降至 {ind_gm['finance_full_mean']*100:.1f}%（期末 {ind_gm['finance_latest']*100:.1f}%），为下一代低换手行业约束优化器提供直接证据。",
        accent=SAGE_DEEP, head_size=11.8, body_size=10.5, body_h=1.20,
    )
    note_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(fig_ids, 0)], [(note_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:40｜自动出双图 → [点击1] 出下方集中度解释与硬上限方案。\n"
        "【3 句核心提词】\n"
        "1. 主动亮出最大风险：浓缩到前 30 股加低波配权后，M4-30 IV 银行均值升到 53.3%（金融 54.4%、期末 56.2%），全期 921 天都超 35%。\n"
        "2. [点击] 若银行回调，裸跑版本会承受集中回撤，因此专户实盘必须强制设单一申万一级行业 ≤35% 硬上限。\n"
        "3. 同一规则在中证 500 金融仅 22.3%（说明源于大盘池结构），而 GMVP 靠相关性把金融压到 47.0%，指明了下一步优化方向。\n"
        "【必报数字】金融 54.4% (银行 53.3%) / 专户 ≤35% 硬上限 / 中证500 金融 22.3%"
    ))

    # -------------------------------------------------------------------------
    # P13（原 P12）｜机制比较表
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "02 产品方案与实证边界", "和其他大盘权益产品相比，持仓与配权机制有何区别？", 13)
    n1 = len(s.shapes)
    add_editorial_table(
        s, 0.72, 1.56, 11.89, 4.34,
        ["比较维度", "被动沪深300 指数 ETF", "高换手短窗量化策略", "主动价值红利公募", "本策略 · M4-30 IV 升级版"],
        [
            ["谁决定持仓\n（选股与配权）", "完全复制市值加权\n宽基指数成分与权重", "多周期短窗量价信号\n与复杂统计/机器学习", "基金经理结合基本面\n主观调研与深度选股", "四因子各 25% 选股底座\n+ 60 日逆波动率（IV）配权"],
            ["何时换仓\n（调仓与换手）", "仅随指数定期样本调整\n换手率极低", "短周期频繁调仓\n换手高、交易摩擦大", "偏中长期主观持有\n换手率通常偏低", "每 5 交易日 + 30 股前 45 缓冲\n单次平均单边换手 3.85%"],
            ["怎样收费\n（费率机制）", "低廉固定管理与托管费\n不收业绩提成", "固定管理费叠加\n较高比例业绩提成", "固定管理与托管费\n通常不收业绩提成", "机构 C 档 0.75% 固定费\n+ 15% 相对超额高水位提成"],
            ["主要适用边界", "承担完整宽基波动\n不含主动风控缓冲", "依赖算力与盘口深度\n规模扩大后冲击显著", "风格一致性易受\n投研人员变更影响", "银行集中需设 35% 行业上限\n30 股精选版适 2–3 亿元规模"],
        ],
        font_size=10.8,
        col_widths=[1.82, 2.38, 2.45, 2.45, 2.79],
        left_align_cols={0, 1, 2, 3, 4},
        highlight_col=4,
    )
    tbl_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_rule(s, 0.72, 6.14, 11.89, 0.012, HAIRLINE)
    add_rule(s, 0.72, 6.14, 0.48, 0.028, SAGE_DEEP)
    add_tb(s, 0.72, 6.30, 11.89, 0.56,
           "说明：本表按“选股配权、调仓换手、费率机制与边界”比较四类做法的机制差异，不作具体实盘基金的业绩排名比较。",
           size=11.6, bold=True, color=INK, is_heading=True)
    note_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(tbl_ids, 0)], [(note_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:25｜自动出对比表 → [点击1] 出底部口径说明。\n"
        "【3 句核心提词】\n"
        "1. 这页只对比运行机制，不拿历史回测和实盘基金拼业绩排行。\n"
        "2. 最右列定位清晰：四因子选股 + 60 日 IV 配权、5 日+前 45 缓冲实现 3.85% 换手、机构 C 档 0.75%+15% 超额提成。\n"
        "3. [点击] 边界同样直白：设 35% 行业上限，且 30 股精选版聚焦 2–3 亿元规模（承接下一页）。\n"
        "【必报数字】3.85% 换手 / C 档 0.75%+15% / 35% 上限 / 2–3 亿元"
    ))

    # -------------------------------------------------------------------------
    # P14（原 P13）｜容量与规模执行情景（三档大字统一口径：5 日清仓超限！）
    # -------------------------------------------------------------------------
    iv_2 = v4_st[(v4_st["model"] == "m4_30_iv") & (v4_st["aum_yi"] == 2.0)].iloc[0]
    iv_3 = v4_st[(v4_st["model"] == "m4_30_iv") & (v4_st["aum_yi"] == 3.0)].iloc[0]
    iv_5 = v4_st[(v4_st["model"] == "m4_30_iv") & (v4_st["aum_yi"] == 5.0)].iloc[0]
    gm_5 = v4_st[(v4_st["model"] == "m4_30_gmvp") & (v4_st["aum_yi"] == 5.0)].iloc[0]
    c50_5 = D["cap_s_v3"][(D["cap_s_v3"]["pool"] == "hs300") & (D["cap_s_v3"]["aum_yi"] == 5.0)].iloc[0]

    s = prs.slides.add_slide(blank)
    add_header(s, "02 产品方案与实证边界", "资金能放多大？30 股 IV（推荐 2–3 亿）vs 50 股版与 GMVP 容量对照", 14)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "06_capacity_p10_v4.png", 0.52, 1.46, 6.84, 4.48)
    fig_ids = track_ids(s, n1)

    n2_h = len(s.shapes)
    add_tb(s, 7.64, 1.48, 4.98, 0.34, "M4-30 IV 5 日清仓逐期超限（单股 ≤ 20 日均成交额 5%）", size=11.6, bold=True, color=INK, is_heading=True)
    head5_ids = track_ids(s, n2_h)

    stress_rows = [
        (f"{int(iv_2['breach_5d_liq_cnt'])} / 185 期", "2 亿元 · 5 日清仓 0 超限",
         f"单日超限 {int(iv_2['breach_1d_5pct_cnt'])}/184 期，3 日拆单仅 {int(iv_2['breach_3d_5pct_cnt'])}/184 期，最长清仓 {iv_2['max_liq_days_5pct']:.2f} 天（精选推荐区）", SAGE_DEEP, 1.96),
        (f"{int(iv_3['breach_5d_liq_cnt'])} / 185 期", "3 亿元 · 5 日清仓 6 期超限",
         f"3 日拆单仅 {int(iv_3['breach_3d_5pct_cnt'])}/184 期超限、最长清仓 {iv_3['max_liq_days_5pct']:.2f} 天，配合尾部拆单可控（单日 {int(iv_3['breach_1d_5pct_cnt'])}/184 期）", TERRA_DEEP, 3.26),
        (f"{int(iv_5['breach_5d_liq_cnt'])} / 185 期", "5 亿元 · 建议切 50 股标准版",
         f"IV 5 日清仓超限升至 {int(iv_5['breach_5d_liq_cnt'])} 期（GMVP 达 {int(gm_5['breach_5d_liq_cnt'])} 期）；M4-50 标准版 5 亿仅 {int(c50_5['breach_5d_liq_cnt'])} 期超限", BRICK, 4.56),
    ]
    st_groups = [(head5_ids, 0)]
    for i, (big_v, title_v, sub_v, col, y) in enumerate(stress_rows):
        n_r = len(s.shapes)
        add_rule(s, 7.64, y, 4.98, 0.012, HAIRLINE)
        add_rule(s, 7.64, y, 0.38, 0.028, col)
        add_tb(s, 7.64, y + 0.14, 2.08, 0.56, big_v, size=25.0, bold=True, color=col, force_serif=True)
        add_tb(s, 9.76, y + 0.13, 2.86, 0.32, title_v, size=11.3, bold=True, color=INK, is_heading=True)
        add_tb(s, 9.76, y + 0.45, 2.86, 0.66, sub_v, size=9.9, color=STONE, line_spacing=1.22)
        st_groups.append((track_ids(s, n_r), 80 + i * 120))

    n3 = len(s.shapes)
    add_rule(s, 0.72, 6.08, 11.89, 0.012, HAIRLINE)
    add_tb(s, 0.72, 6.18, 11.89, 0.74,
           "核心权衡：同样 5% 红线下，IV 的 1日/3日/5日 P10 容量（2.57 / 7.71 / 4.03 亿）约为 GMVP（1.18 / 3.54 / 2.36 亿）的 2.2 倍，但低于 50 股标准版（3.33 / 9.99 / 6.63 亿）。因此 2–3 亿专户用 30 股 IV，3–5 亿以上大资金切 50 股标准版（对数冲击曲线见备查 A7）。",
           size=10.5, color=STONE, line_spacing=1.30)
    bot_ids = track_ids(s, n3)
    add_smooth_builds(s, [[(fig_ids, 0)], st_groups, [(bot_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:48｜自动出左图 → [点击1] 级联出右栏 5 日清仓超限三档 → [点击2] 出底部总结。\n"
        "【3 句核心提词】\n"
        "1. 严守单股成交 ≤20 日均成交额 5% 红线：M4-30 IV 的 1/3/5 日 P10 容量是 2.57/7.71/4.03 亿，约为 GMVP 的 2.2 倍，略低于 50 股版（6.63 亿）。\n"
        "2. [点击1] 右栏统一看同一指标“5 日清仓超限”：2 亿 0/185 期、3 亿 6/185 期（3 日拆单仅 4/184 期，尾部拆单可控）、5 亿跃升至 36/185 期。\n"
        "3. [点击2] 分层落地非常明确：2–3 亿元专户跑 M4-30 IV，3–5 亿元以上大资金平滑切回 M4-50 标准版（5 亿仅 1 期超限）。\n"
        "【必报数字】IV P10 2.57/7.71/4.03 亿 / 5日超限 0→6→36 期 / 推荐 2–3 亿"
    ))

    # -------------------------------------------------------------------------
    # P15（原 P14）｜费率结构与客户到手净值（同口径闭合！）
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    add_header(s, "02 产品方案与实证边界", "客户费后能得到多少？M4-30 IV 两层费口径与四档高水位模拟", 15)
    n1 = len(s.shapes)
    add_pic_fit(s, FIG_DIR / "07_fee_net_nav_v4.png", 0.54, 1.46, 7.52, 5.42)
    fig_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_rule(s, 8.28, 1.48, 4.33, 0.012, HAIRLINE)
    add_rule(s, 8.28, 1.48, 0.44, 0.028, TERRA_DEEP)
    add_tb(s, 8.28, 1.60, 4.33, 0.26, "M4-30 IV 同段两层费口径（机构 C 档）", size=10.6, bold=True, color=MUTED, is_heading=True)
    add_tb(s, 8.28, 1.90, 4.33, 0.54, f"{pct(v4_fee.loc['Gross','ann_geom'])}  →  {pct(v4_fee.loc['C','ann_geom'])}", size=23.2, bold=True, color=TERRA_DEEP, force_serif=True)
    add_tb(s, 8.28, 2.48, 4.33, 0.30, f"产品层年化费拖累 −{v4_fee.loc['C','ann_fee_drag']*100:.2f}pp（累计 {pct(v4_fee.loc['C','cum_return'])} · IR {v4_fee.loc['C','info_ratio']:.2f}）", size=10.4, bold=True, color=INK, is_heading=True)
    hero_ids = track_ids(s, n2)

    n3 = len(s.shapes)
    add_editorial_table(
        s, 8.28, 2.92, 4.33, 2.50,
        ["方案", "固定+提成", "费后年化", "夏普"],
        [
            ["策略净值", "未扣产品费", pct(v4_fee.loc["Gross", "ann_geom"]), f"{v4_fee.loc['Gross','sharpe_arith_rf0']:.2f}"],
            ["A 标准", "1.2%+绝对20%", pct(v4_fee.loc["A", "ann_geom"]), f"{v4_fee.loc['A','sharpe_arith_rf0']:.2f}"],
            ["B 超额", "1.2%+超额20%", pct(v4_fee.loc["B", "ann_geom"]), f"{v4_fee.loc['B','sharpe_arith_rf0']:.2f}"],
            ["C 机构", "0.75%+超额15%", pct(v4_fee.loc["C", "ann_geom"]), f"{v4_fee.loc['C','sharpe_arith_rf0']:.2f}"],
            ["D 纯管", "1.7%+0%提成", pct(v4_fee.loc["D", "ann_geom"]), f"{v4_fee.loc['D','sharpe_arith_rf0']:.2f}"],
        ],
        font_size=9.6, highlight_rows={3}, col_widths=[0.95, 1.50, 1.08, 0.80],
    )
    add_tb(s, 8.28, 5.54, 4.33, 1.38,
           f"说明：仅收固定费的 D 档（{pct(v4_fee.loc['D','ann_geom'])}）在本段高超额样本内费后最高；B 档略低于 A 档系 2023 年末指数下跌触发超额提前结晶扣减基数所致。参照：50 股标准版同口径为 {pct(fee_v3.loc['Gross','ann_geom'])} → 机构 C 档 {pct(fee_v3.loc['C','ann_geom'])}。",
           size=10.0, color=STONE, line_spacing=1.27)
    tbl_ids = track_ids(s, n3)
    add_smooth_builds(s, [[(fig_ids, 0)], [(hero_ids, 0)], [(tbl_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:45｜自动出左图 → [点击1] 出右上 C 档跃迁 → [点击2] 出四档高水位对比表。\n"
        "【3 句核心提词】\n"
        "1. [点击1] 按年度高水位重算产品费：机构 C 档（0.75% 固定+15% 超额）使年化从 +18.64% 落至 +15.13%（费拖累 -3.51pp，IR 0.93）。\n"
        "2. [点击2] 两处专业细节：D 档纯固定费到手最高（+16.64%），但机构重利益绑定仍选 C 档；A 档年化虽低于 C 档，夏普却微高（1.09 vs 1.06），因绝对高水位日计提压平了上行波动。\n"
        "3. B 档（+13.82%）微低于 A 档（+13.93%），系 2023 年末大盘大跌触发超额提前结晶、削薄次年复利基数所致。\n"
        "【必报数字】18.64% → C 档 15.13% (IR 0.93) / D 档 16.64% / B 13.82% vs A 13.93%"
    ))

    # -------------------------------------------------------------------------
    # P16（原 P15）｜雪球模拟凭证与研究边界（放大净值与调仓清晰展示 + 精简放大右栏文字）
    # -------------------------------------------------------------------------
    xv = D["xq_ver"]
    snap_rec = xv["latest_archived_snapshot"]
    s = prs.slides.add_slide(blank)
    add_header(s, "02 产品方案与实证边界", "雪球模拟跟踪凭证，以及三项研究边界与并行升级计划", 16)

    n1 = len(s.shapes)
    add_tb(s, 0.60, 1.40, 4.35, 0.30, f"雪球组合 {xv['portfolio_code']} · 曲线与调仓（截至 {snap_rec['snapshot_date']}）", size=11.6, bold=True, color=INK, is_heading=True)
    add_soft_rect(s, 5.00, 1.41, 1.78, 0.27, fill_color=SAGE_SOFT, border_color=SAGE_DEEP)
    add_tb(s, 5.02, 1.42, 1.74, 0.25, "已更新 · 12 月最新截图", size=9.4, bold=True, color=SAGE_DEEP, align=PP_ALIGN.CENTER, is_heading=True)
    # 替换脱敏截图时仅需更新 verified json，live_img 自动读取最新截面：
    live_img = M4_XQ / snap_rec["composite_screenshot_relpath"]
    add_soft_rect(s, 0.60, 1.76, 6.18, 3.94, fill_color=BG_PAPER, border_color=HAIRLINE, dashed=False)
    add_pic_fit(s, live_img, 0.63, 1.79, 6.12, 3.88)
    img_ids = track_ids(s, n1)

    n1b = len(s.shapes)
    add_soft_rect(s, 0.60, 5.80, 6.18, 1.10, fill_color=TERRA_SOFT)
    add_rule(s, 0.60, 5.80, 6.18, 0.026, TERRA_DEEP)
    add_tb(s, 0.76, 5.89, 2.86, 0.32, "11 月 25 日切换 M4", size=13.2, bold=True, color=TERRA_DEEP, is_heading=True)
    add_tb(s, 0.76, 6.24, 2.86, 0.56, "由 M0a 切至 M4 30 股 4%/3% 分层\n估算单边换手约 16%（基线 +77.63%）", size=9.9, color=INK, line_spacing=1.22)
    add_vrule(s, 3.72, 5.90, 0.90, 0.010, HAIRLINE)
    nav_str = f"净值 {snap_rec['unit_nav']:.4f}（{snap_rec['cum_return']*100:+.2f}%）".replace("-", "−")
    chart_ret = f"{snap_rec['chart_cum_return']*100:+.2f}%".replace("-", "−")
    bench_ret = f"{snap_rec['benchmark_return']*100:+.2f}%".replace("-", "−")
    snap_mm_dd = snap_rec["snapshot_date"][5:]
    chart_mm_dd = snap_rec["chart_latest_date"][5:]
    chart_end_mm_dd = snap_rec.get("chart_curve_end_date", snap_rec["chart_latest_date"])[5:]
    add_tb(s, 3.86, 5.89, 2.78, 0.32, nav_str, size=13.2, bold=True, color=INK, force_serif=True)
    add_tb(
        s, 3.86, 6.24, 2.90, 0.56,
        f"截至 {snap_mm_dd}（含 M0a · 跑赢 {snap_rec['rank_beat_pct']:g}%）\n曲线至 {chart_end_mm_dd}｜图例 {chart_mm_dd} {chart_ret} vs {bench_ret}",
        size=9.1, color=INK, line_spacing=1.22,
    )
    callout_ids = track_ids(s, n1b)

    n2 = len(s.shapes)
    add_tb(s, 7.08, 1.40, 5.54, 0.30, "三项诚实研究边界与并行升级计划", size=13.2, bold=True, color=INK, is_heading=True)
    notes = [
        ("1. 事后探索与统计边界",
         "2025–2026.10 为历史留后区间且已参与配权对比，统计检验未校正多重比较。IV 对分层 p=0.013、对等权 p=0.092；GMVP 对 IV p=0.722 不显著，仍需事前实盘验证。",
         TERRA_DEEP, 1.86),
        ("2. 含分红与价格指数股息差",
         "组合按后复权含分红、沪深 300 价格指数不含分红，全期 +87.07pp 差值中约 10–12pp 为股息差参考；真实私募专户须切换全收益指数（H00300.CSI）作基准。",
         OCHRE_DEEP, 3.60),
        ("3. 平台取整与专户 ≤35% 硬上限",
         "雪球仅限整数百分比，现行组合保留 4%/3% 基线与连续 IV（+86.74%）严格分列；下一次调仓起事前并行记录 IV / GMVP 取整损耗，专户落地单行业 ≤35% 硬上限。",
         SAGE_DEEP, 5.34),
    ]
    for h, b, col, y in notes:
        add_editorial_note(s, 7.08, y, 5.54, h, b, accent=col, head_size=12.8, body_size=11.7, body_h=1.35)
    right_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(img_ids, 0), (callout_ids, 160)], [(right_ids, 0)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:35｜自动出左图与切换说明 → [点击1] 出右侧 3 条研究边界。\n"
        "【3 句核心提词】\n"
        f"1. 左图雪球组合 {xv['portfolio_code']}：11-18 按 M0a 建仓，11-25 切换 M4 30 股 4%/3% 分层（换手约 16%）；{snap_mm_dd} 净值 {snap_rec['unit_nav']:.4f}（累计 {snap_rec['cum_return']*100:+.2f}%，当日 {snap_rec['daily_return']*100:+.2f}%，含切换前 M0a；曲线延至 {chart_end_mm_dd}，图例 {chart_mm_dd} 点 {chart_ret} vs 沪深300 {bench_ret}）。\n"
        "2. [点击] 三条诚实边界：其一，25–26 为历史留后区间且未校多重比较，需事前实盘检验。\n"
        "3. 其二，全期 +87.07pp 含约 10–12pp 股息差，专户须切全收益指数 H00300；其三，雪球限整数，下一步并行记录小数 IV 权重并落地 ≤35% 行业上限。\n"
        f"【必报数字】{xv['portfolio_code']} / {snap_mm_dd} 净值 {snap_rec['unit_nav']:.4f} ({snap_rec['cum_return']*100:+.2f}%) / 股息差 10–12pp / 单行业 ≤35%"
    ))

    # -------------------------------------------------------------------------
    # P17（原 P16）｜收尾与致谢
    # -------------------------------------------------------------------------
    s = prs.slides.add_slide(blank)
    set_bg(s, BG_OAT)
    add_slide_transition(s, kind="push", spd="med")
    add_tb(s, 0.72, 0.42, 8.8, 0.28, f"{TEAM_NAME}  ·  沪深300 价值低波精选策略（M4 · IV 配权升级版）", size=10.4, color=MUTED, is_heading=True)
    add_tb(s, 11.4, 0.42, 1.21, 0.28, f"{MAIN_TOTAL:02d} / {MAIN_TOTAL:02d}", size=10.4, color=MUTED, align=PP_ALIGN.RIGHT, force_serif=True)

    n0 = len(s.shapes)
    add_rule(s, 1.80, 1.38, 9.73, 0.012, HAIRLINE)
    add_tb(s, 0.90, 1.56, 11.53, 0.56, "四因子等权定选股，60 日逆波动率定仓位：3.85% 换手，18.64% 年化", size=19.2, bold=True, color=TERRA_DEEP, align=PP_ALIGN.CENTER, is_heading=True)
    add_rule(s, 1.80, 2.22, 9.73, 0.012, HAIRLINE)
    quote_ids = track_ids(s, n0)

    n1 = len(s.shapes)
    add_tb(s, 0.72, 2.72, 11.89, 0.84, "感谢各位老师与同学聆听", size=38, bold=True, color=INK, align=PP_ALIGN.CENTER, is_heading=True)
    add_rule(s, 6.26, 3.68, 0.80, 0.036, TERRA)
    add_tb(s, 0.72, 3.88, 11.89, 0.42, "欢迎批评指正与现场交互验证提问", size=15.2, color=STONE, align=PP_ALIGN.CENTER)
    thanks_ids = track_ids(s, n1)

    n2 = len(s.shapes)
    add_rule(s, 1.80, 4.62, 9.73, 0.012, HAIRLINE)
    add_tb(s, 1.20, 4.80, 10.93, 0.34, f"{TEAM_NAME}  |  李钰鹏 (2024104286) · 刘宇睿 (2024101054) · 张沐 (2024101056) · 张恒瑞 (2024101062)", size=11.6, bold=True, color=INK, align=PP_ALIGN.CENTER, is_heading=True)
    add_tb(s, 1.20, 5.20, 10.93, 0.32, "指导教师：肖亮海    |    雪球模拟组合：https://www.xueqiu.com/P/ZH3689205", size=11.0, color=STONE, align=PP_ALIGN.CENTER)
    add_tb(s, 1.20, 5.56, 10.93, 0.32, "交互式投研终端（在线/离线）：https://byhenryz.github.io/csi300-quant-strategy/", size=11.2, bold=True, color=TERRA_DEEP, align=PP_ALIGN.CENTER, is_heading=True)
    add_tb(s, 1.20, 5.92, 10.93, 0.32, "GitHub 复现仓库：https://github.com/byhenryz/csi300-quant-strategy", size=10.8, bold=True, color=SAGE_DEEP, align=PP_ALIGN.CENTER, is_heading=True)
    add_rule(s, 1.80, 6.42, 9.73, 0.012, HAIRLINE)
    info_ids = track_ids(s, n2)
    add_smooth_builds(s, [[(quote_ids, 0), (thanks_ids, 180), (info_ids, 320)]], auto_first=True)
    add_speaker_notes(s, (
        "【时长与动画】0:20｜自动级联进场，流畅收尾。\n"
        "【3 句核心提词】\n"
        "1. 总结一句话：四因子等权定选股，60 日逆波动率定仓位——3.85% 单次换手，18.64% 历史扣费年化。\n"
        "2. 我们也搭建了离线交互式投研终端，支持任意区间重算净值、月度对比与实时调节资金规模和费率。\n"
        "3. 问答环节欢迎各位老师随时点单演示，感谢聆听！"
    ))

    prs.save(str(OUT_PPTX))
    pngs = export_pdf_and_pngs(OUT_PPTX, OUT_PDF, DECK_DIR, PREVIEW_DIR)
    print(f"主路演 {MAIN_TOTAL} 页已生成: {OUT_PPTX} | PDF: {OUT_PDF} | 预览图: {len(pngs)} 张")


# =============================================================================
# 构建独立 7 页技术备查（技术备查_v4_IV升级版.pptx / .pdf）
# =============================================================================
def build_appendix_deck(D: dict):
    m3, xq_bt = D["m3"], D["xq_bt"]
    m4p, m5p = D["m4_perf"], D["m5_perf"]
    v4s = D["v4_sum"]

    def gm(exp, mod, st="all", fee="net_10bp"):
        return m3[(m3["experiment"] == exp) & (m3["model"] == mod) & (m3["stage"] == st) & (m3["fee_scenario"] == fee)].iloc[0]

    def gp4(scheme, stage="全期", fee="net_10bp"):
        return m4p[(m4p["配权"] == scheme) & (m4p["期间"] == stage) & (m4p["费用"] == fee)].iloc[0]

    def gp5(rule, stage="all", fee="net_10bp"):
        return m5p[(m5p["weight_rule"] == rule) & (m5p["stage"] == stage) & (m5p["fee_scenario"] == fee)].iloc[0]

    hs_m1 = gm("hs300_clean", "M1")
    hs_m1_015 = gm("hs300_full", "M1")

    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]
    ft = f"{TEAM_NAME}  ·  技术备查材料（独立附呈）  ·  沪深300 价值低波精选策略（M4 · IV 配权升级版）"

    # A1: 数据工程与防前视处理
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A1", "双股票池动态成分与开盘撮合：阻断四类隐蔽前视偏差", 1, APP_TOTAL, footer_text=ft)
    pillars = [
        ("01 分项署源与动态成分池", "Tushare 提供个股行情、估值、换手、复权与逐日 ST 状态；94 期月度动态成分（沪深300 共 520 股、中证500 共 1,107 股）、申万行业历史与双指数沿用核验输入，消除幸存者偏差。", OCHRE_DEEP),
        ("02 时效约束与停牌不前填", "剔除证监会行业事后回填，限定申万一级行业 45 天时效、估值 90 天龄期上限；所有因子在滚动计算前先屏蔽停牌日，禁止前向填充停牌价伪造低波信号。", TERRA_DEEP),
        ("03 开盘瞬间无前视撮合", "摒弃依赖收盘价的涨跌停判定；仅凭开盘交易状态、开盘报价与逐日 ST 标记（修复历史全局 ST 标记漏洞），按 19.5% / 4.5% / 9.5% 阈值实时判触限。", SAGE_DEEP),
    ]
    for i, (h, b, col) in enumerate(pillars):
        add_editorial_note(s, 0.72 + i * 4.10, 1.65, 3.68, h, b, accent=col, head_size=13.5, body_size=11.5)
    add_editorial_note(
        s, 0.72, 4.92, 5.72, "首日开盘进场口径对齐",
        "2023-01-09 基准同步改为开盘至收盘收益（+0.36%），沪深300 价格指数全期精确为 -0.33%，中证500 为 +3.94%。",
        accent=OCHRE_DEEP, head_size=12.4, body_size=11.1,
    )
    add_editorial_note(
        s, 6.88, 4.92, 5.72, "账本闭合与配权复算精度",
        "63 组原始账户残差 0.0；本次 M4-30 五配权与 M5-50 配权独立重建开盘持仓，与上游归档逐日净值最大绝对偏差 ≤ 8.88e-16。",
        accent=SAGE_DEEP, head_size=12.4, body_size=11.1,
    )
    add_speaker_notes(s, (
        "【备查 A1｜防前视工程 25 秒应答】\n"
        "1. 用 94 期动态成分（520 / 1,107 股）杜绝幸存者偏差。\n"
        "2. 行业限 45 天、估值限 90 天，算波动率前屏蔽停牌日禁止前向填充。\n"
        "3. 次日开盘瞬间凭报价和逐日 is_st 判涨跌停；账本残差 0.0，配权复算误差 ≤ 8.88e-16。"
    ))

    # A2: 101 候选因子重筛与改造 new012
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A2", "101 候选因子重筛与改造 new012：双池三段单因子 5 日 Rank IC", 2, APP_TOTAL, footer_text=ft)
    add_pic_fit(s, FIG_DIR / "A2_factor_ic_and_new012.png", 0.58, 1.44, 12.15, 3.92)
    add_editorial_note(
        s, 0.72, 5.48, 5.72, "101 候选因子全量重筛",
        "两池各运行 101 个本地实现编号（只用训练期选因子并做 Holm 多重检验校正）；沪深300 入选 040/006/015（015 验证覆盖仅 52.4%），中证500 入选 040/013/044。",
        accent=OCHRE_DEEP, head_size=12.0, body_size=10.8,
    )
    add_editorial_note(
        s, 6.88, 5.48, 5.72, "改造 new012_amt_ema10 检验",
        "同步改进价差尺度、量能代理与 10 日平滑后，双池三段单因子 IC 均为正；但扣费组合层面仅沪深300 M3b 较 M2 增厚 +8.58pp，中证500 同配方为 -6.93pp。",
        accent=TERRA_DEEP, head_size=12.0, body_size=10.8,
    )
    add_speaker_notes(s, (
        "【备查 A2｜101 因子筛查 25 秒应答】\n"
        "1. 101 个候选因子仅在 2019–2022 训练期做 Holm 校正筛选。\n"
        "2. M4 四因子（BP/EP/LowVol60/LowTurn20）在双池验证期与留后期 5 日 Rank IC 全为正。\n"
        "3. 改造 new012 在沪深 300 增厚 +8.58pp 但在中证 500 拖累 -6.93pp，跨池不稳故不入主选。"
    ))

    # A3: Alpha015 低覆盖约束排查
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A3", "Alpha015 低覆盖约束排查：区分同池打分与入池过滤影响", 3, APP_TOTAL, footer_text=ft)
    add_pic_fit(s, FIG_DIR / "A3_015_coverage_diagnosis.png", 0.58, 1.46, 8.20, 5.42)
    add_stat_item(s, 9.05, 1.58, 3.55, "95.1% 退出席位归因", "3,605 / 3,789", "M1(含015) 后续调仓退出，仅因 015 缺失", accent=BRICK, val_size=28.0)
    add_stat_item(s, 9.05, 3.20, 3.55, "解除 015 约束后跃升", f"{pct(hs_m1_015['cum_return'])} → {pct(hs_m1['cum_return'])}", "单次单边换手 41.91% → 2.35%", accent=SAGE_DEEP, val_size=22.0)
    add_editorial_note(
        s, 9.05, 4.90, 3.55, "解耦说明",
        "解除约束后毛收益由 +27.58% 升至 +53.41%，说明持股被迫变动与摩擦同时造成损耗。M3a(-1.83%) 对比 M1(含015)(-3.44%) 测打分增量（+1.62pp）；两套 M1 对比测覆盖约束影响。",
        accent=OCHRE_DEEP, head_size=12.2, body_size=10.7,
    )
    add_speaker_notes(s, (
        "【备查 A3｜Alpha015 排查 25 秒应答】\n"
        "1. 上图净值、下图单边换手；解除无关 015 缺失过滤后，M1 由 -3.44% 恢复至 +51.11%。\n"
        "2. 3,789 次退出中 3,605 次（95.1%）只因 Alpha015 覆盖低导致被动换股，非 M1 选股问题。\n"
        "3. M3a vs M1(含015) 单独剥离打分增量（+1.62pp），排除工程干扰。"
    ))

    # A4: 组合股票配权效率前沿、诊断指标与 5 阶 Newey-West 统计检验
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A4", "组合配权效率前沿、集中度诊断与 5 阶 Newey–West 配对检验全表", 4, APP_TOTAL, footer_text=ft)
    add_pic_fit(s, FIG_DIR / "A4_weighting_tradeoff_v4.png", 0.56, 1.40, 12.20, 3.30)

    diag = v4s["weight_diagnostics"]
    rows_w = []
    for key, lbl in [
        ("分层", "M4-30 · 4%/3% 分层"),
        ("等权", "M4-30 · 等权"),
        ("IV", "M4-30 · IV 逆波动率（主推）"),
        ("GMVP", "M4-30 · 有约束 GMVP（弃选）"),
        ("最大分散化", "M4-30 · 有约束最大分散化"),
    ]:
        a = gp4(key, "全期", "net_10bp")
        v = gp4(key, "前段", "net_10bp")
        sn = gp4(key, "后段", "net_10bp")
        ht = gp4(key, "全期", "net_histtax")
        rows_w.append([
            lbl, pct(v["年化收益"], False), pct(sn["年化收益"], False), pct(a["年化收益"], False),
            pct(ht["年化收益"], False), f"{a['夏普']:.2f}", pct(a["最大回撤"], False),
            pct(a["平均单边换手"], False), f"{diag[key]['eff_n_mean']:.1f} / {diag[key]['hit_cap7_mean']:.1f}",
        ])
    for rule, lbl in [("EW", "M5-50 · 等权"), ("IV", "M5-50 · IV 逆波动率")]:
        a = gp5(rule, "all", "net_10bp")
        v = gp5(rule, "validation", "net_10bp")
        sn = gp5(rule, "seen", "net_10bp")
        ht = gp5(rule, "all", "net_histtax")
        rows_w.append([
            lbl, pct(v["ann_geom"], False), pct(sn["ann_geom"], False), pct(a["ann_geom"], False),
            pct(ht["ann_geom"], False), f"{a['sharpe_arith_rf0']:.2f}", pct(a["max_drawdown"], False),
            pct(a["mean_half_turn"], False), "—",
        ])

    add_editorial_table(
        s, 0.72, 4.78, 11.89, 2.24,
        ["组合与配权", "23–24年化", "25–26年化", "全期(10bp)", "全期(历史税)", "夏普", "最大回撤", "单次换手", "有效股/顶7%"],
        rows_w, font_size=8.8, highlight_rows={2},
        col_widths=[2.45, 1.10, 1.10, 1.15, 1.18, 0.78, 1.12, 1.05, 1.96],
    )
    add_speaker_notes(s, (
        "【备查 A4｜配权效率前沿与统计全表 25 秒应答】\n"
        "1. 左上气泡图：IV 稳居低换手甜蜜区（换手 3.85%、有效持股 28.5、0 次顶 7% 上限）。\n"
        "2. 右上森林图：5 阶 NW 检验 IV vs 分层 p=0.013、M5 IV vs EW p=0.038；而 GMVP vs IV 跨零 p=0.722。\n"
        "3. 下方全表列齐各配权分期几何年化与历史减半税率口径（IV 为 18.64% → 18.72%）。"
    ))

    # A5: 雪球 30 只历史映射跟踪回测
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A5", "雪球 30 股前 45 缓冲映射：压降换手超一半并承接现行整数基线", 5, APP_TOTAL, footer_text=ft)
    add_pic_fit(s, FIG_DIR / "A5_xueqiu_30_tracking_v3.png", 0.58, 1.44, 12.15, 3.92)
    xq_m4 = xq_bt[(xq_bt["base_model"] == "hs300_M4_clean") & (xq_bt["stage"] == "all") & (xq_bt["fee_scenario"] == "net_10bp")].set_index("mapping_scheme")
    add_editorial_note(
        s, 0.72, 5.48, 5.72, "独立前 45 缓冲为何是配权升级前提？",
        f"从 50 股直接硬截断至 30 股会使单次单边换手反弹至 {pct(xq_m4.loc['xq30_trunc_tiered','mean_half_turn'], False)}；引入独立前 45 缓冲后压回 {pct(xq_m4.loc['xq30_buf45_tiered','mean_half_turn'], False)}（日相关 {xq_m4.loc['xq30_buf45_tiered','daily_corr_vs_top50']:.4f}），正是在这批低换手 30 股名单上叠加 IV 才实现 18.64% 与 3.85% 换手兼得。",
        accent=TERRA_DEEP, head_size=12.0, body_size=10.6,
    )
    add_editorial_note(
        s, 6.88, 5.48, 5.72, "整数分层基线与连续小数 IV 分列",
        "雪球模拟平台仅支持整数权重，现行 ZH3689205 沿用前 10×4% + 后 20×3% 分层作为基线；连续小数权重 IV / GMVP 将在后续事前并行日志中单独追踪取整损耗与净值表现。",
        accent=SAGE_DEEP, head_size=12.0, body_size=10.6,
    )
    add_speaker_notes(s, (
        "【备查 A5｜30 股前 45 缓冲映射 25 秒应答】\n"
        "1. 30 股源于雪球单组合上限 30 只的平台硬约束，并非事后寻优。\n"
        "2. 直接硬截断换手反弹至 7.51%，加上独立前 45 缓冲后压回 3.15%（压降超一半，日相关 0.96+）。\n"
        "3. 正是踩在这批低换手 30 股名单上叠加 IV，才兼得 18.64% 年化与 3.85% 换手。"
    ))

    # A6: 15 行双池完整消融与双印花税精确对账表（明确标注全期累计%）
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A6", "选股底座双池 15 组完整消融与双印花税（10bp vs 5bp）累计收益对账表", 6, APP_TOTAL, footer_text=ft)
    rows_b = []
    specs = [
        ("hs300_clean", "M1", "沪深300(干净) M1"),
        ("hs300_clean", "M2", "沪深300(干净) M2"),
        ("hs300_clean", "M3b", "沪深300(干净) M3b"),
        ("hs300_clean", "M4", "沪深300(底座) M4"),
        ("hs300_clean", "M5", "沪深300(干净) M5"),
        ("hs300_full", "M0a", "沪深300(锚) M0a"),
        ("hs300_full", "M0b", "沪深300(反例) M0b"),
        ("zz500", "M0a", "中证500 M0a"),
        ("zz500", "M0b", "中证500 M0b"),
        ("zz500", "M1", "中证500 M1"),
        ("zz500", "M2", "中证500 M2"),
        ("zz500", "M3a", "中证500 M3a"),
        ("zz500", "M3b", "中证500 M3b"),
        ("zz500", "M4", "中证500(最优) M4"),
        ("zz500", "M5", "中证500 M5"),
    ]
    for exp, mod, lbl in specs:
        a = gm(exp, mod, "all", "net_10bp")
        ht = gm(exp, mod, "all", "net_histtax")
        gr = gm(exp, mod, "all", "gross")
        v = gm(exp, mod, "validation", "net_10bp")
        sn = gm(exp, mod, "seen", "net_10bp")
        rows_b.append([
            lbl, pct(gr["cum_return"]), pct(a["cum_return"]), pct(ht["cum_return"]),
            pct(v["cum_return"]), pct(sn["cum_return"]),
            f"{a['sharpe_arith_rf0']:.3f} / {a['geom_over_vol']:.3f}",
            pct(a["max_drawdown"], False), pct(a["mean_half_turn"], False),
        ])
    add_editorial_table(
        s, 0.72, 1.46, 11.89, 5.10,
        ["池与模型（50股等权）", "全期毛累计", "全期净累计\n(10bp)", "历史税累计\n(5bp)", "验证累计\n(23–24)", "后段累计\n(25–26)", "夏普/几何波比", "最大回撤", "单次换手"],
        rows_b, font_size=8.8, highlight_rows={3, 13},
        col_widths=[2.12, 1.10, 1.14, 1.22, 1.18, 1.18, 1.65, 1.15, 1.15],
    )
    add_tb(
        s, 0.72, 6.68, 11.89, 0.30,
        "注：本表第 2–6 列全部为相应区间内的“累计净收益率（%）”，与备查 A4 表中的“几何年化收益率（%）”明确区分。",
        size=10.0, bold=True, color=STONE, is_heading=True,
    )
    add_speaker_notes(s, (
        "【备查 A6｜15 组底座累计收益对账 20 秒应答】\n"
        "1. 本表全部收益列为区间累计收益率（%），与 A4 几何年化明确区分。\n"
        "2. 2023-08 印花税减半后（5bp vs 10bp），全部模型排序一致，主文采用更严苛的固定 10bp。\n"
        "3. 两行高亮即选股底座 M4：沪深 300 累计 +56.58%、中证 500 累计 +57.73%（全池最优）。"
    ))

    # A7: 平方根市场冲击衰减曲线（Y=0.8）
    s = prs.slides.add_slide(blank)
    add_header(s, "技术备查 A7", "平方根市场冲击衰减曲线（Y=0.8）：IV 与 GMVP 规模承受力对比", 7, APP_TOTAL, footer_text=ft)
    add_pic_fit(s, FIG_DIR / "A7_capacity_impact_v4.png", 0.56, 1.42, 12.20, 4.18)
    add_editorial_note(
        s, 0.72, 5.66, 11.89, "对数冲击衰减与硬约束口径对照",
        "在经典平方根冲击模型（Y=0.8）下，高换手且集中顶仓的 GMVP 在约 86.7 亿元即跌至超额半衰，而低换手 IV 抗冲击曲线明显平缓。实盘容量评估以主 PPT 第 14 页的逐期 5% 成交参与率超限为准：M4-30 IV 推荐 2–3 亿元（5 日清仓 P10=4.03 亿），3–5 亿元以上机构资金建议切换至 M4-50 标准版（5 日清仓 P10=6.63 亿）。",
        accent=OCHRE_DEEP, head_size=11.8, body_size=10.6, body_h=1.20,
    )
    add_speaker_notes(s, (
        "【备查 A7｜市场冲击衰减曲线 20 秒应答】\n"
        "1. 经典平方根冲击 Y=0.8 下，高换手重仓 GMVP 在约 86.7 亿元超额半衰，底部 M0b 50 亿即跌至 -32.1%。\n"
        "2. 低换手 IV 衰减显著平缓，但理论冲击仍易高估真实盘口流动性。\n"
        "3. 故实盘定规模坚持主 PPT 第 14 页 5% 成交参与率红线：2–3 亿用 IV，>3–5 亿切 M4-50。"
    ))

    prs.save(str(APP_PPTX))
    pngs = export_pdf_and_pngs(APP_PPTX, APP_PDF, DECK_DIR, PREVIEW_APP_DIR)
    print(f"独立备查 {APP_TOTAL} 页已生成: {APP_PPTX} | PDF: {APP_PDF} | 预览图: {len(pngs)} 张")


def main():
    D = load_all()
    build_main_deck(D)
    build_appendix_deck(D)


if __name__ == "__main__":
    main()
