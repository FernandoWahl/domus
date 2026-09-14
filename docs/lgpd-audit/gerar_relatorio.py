# -*- coding: utf-8 -*-
"""
Gera docs/lgpd-audit/relatorio-conformidade-lgpd.pdf a partir dos dados em
dados_auditoria.py.

Uso:
    cd docs/lgpd-audit && .venv/bin/python gerar_relatorio.py

Regenerar depois de corrigir achados: edite dados_auditoria.py (remova ou
marque o achado corrigido) e rode este script de novo — o PDF é sobrescrito.
"""
import os
import tempfile

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.lib.colors import HexColor, white, black
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_JUSTIFY
from reportlab.platypus import (
    BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle,
    Image, NextPageTemplate, PageBreak, KeepTogether, HRFlowable,
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

import dados_auditoria as D

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_PDF = os.path.join(HERE, "relatorio-conformidade-lgpd.pdf")

MARGIN = 2 * cm
PAGE_W, PAGE_H = A4
REPORT_NAME = f"Relatório de Auditoria de Conformidade LGPD — {D.PROJETO}"

NAVY = HexColor("#0F172A")
SLATE = HexColor("#334155")
LIGHT_BG = HexColor("#F1F5F9")
MUTED = HexColor("#64748B")

styles = getSampleStyleSheet()
styles.add(ParagraphStyle("CoverTitle", fontName="Helvetica-Bold", fontSize=26, leading=32, textColor=NAVY, alignment=TA_CENTER))
styles.add(ParagraphStyle("CoverSub", fontName="Helvetica", fontSize=13, leading=18, textColor=SLATE, alignment=TA_CENTER))
styles.add(ParagraphStyle("CoverMeta", fontName="Helvetica", fontSize=10, leading=14, textColor=MUTED, alignment=TA_CENTER))
styles.add(ParagraphStyle("H1", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=NAVY, spaceAfter=10, spaceBefore=4))
styles.add(ParagraphStyle("H2", fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=NAVY, spaceAfter=6, spaceBefore=14))
styles.add(ParagraphStyle("Body", fontName="Helvetica", fontSize=9.3, leading=13.2, textColor=black, alignment=TA_JUSTIFY, spaceAfter=6))
styles.add(ParagraphStyle("BodySmall", fontName="Helvetica", fontSize=8.3, leading=11.8, textColor=SLATE, alignment=TA_JUSTIFY))
styles.add(ParagraphStyle("Mono", fontName="Courier", fontSize=7.6, leading=10.6, textColor=NAVY))
styles.add(ParagraphStyle("TableCell", fontName="Helvetica", fontSize=8, leading=10.6, textColor=black))
styles.add(ParagraphStyle("TableCellMono", fontName="Courier", fontSize=7.3, leading=9.6, textColor=NAVY))
styles.add(ParagraphStyle("BulletItem", fontName="Helvetica", fontSize=9, leading=13, textColor=black, leftIndent=10, spaceAfter=4))
styles.add(ParagraphStyle("TaskBlock", fontName="Courier", fontSize=7.6, leading=10.8, textColor=black, backColor=LIGHT_BG, borderPadding=6))

RISK_ORDER = ["crítico", "alto", "médio", "baixo"]


def chip_style(risco):
    return ParagraphStyle(
        f"chip_{risco}", fontName="Helvetica-Bold", fontSize=7.3, leading=9,
        textColor=white, alignment=TA_CENTER, backColor=HexColor(D.RISCO_COR[risco]),
        borderPadding=(3, 3, 3, 3),
    )


# ---------------------------------------------------------------------------
# Gráficos (matplotlib -> PNG temporário)
# ---------------------------------------------------------------------------

def make_donut_chart(path):
    from collections import Counter
    counts = Counter(a["risco"] for a in D.ACHADOS)
    labels = [r.upper() for r in RISK_ORDER if counts.get(r, 0) > 0]
    sizes = [counts[r] for r in RISK_ORDER if counts.get(r, 0) > 0]
    colors = [D.RISCO_COR[r] for r in RISK_ORDER if counts.get(r, 0) > 0]

    fig, ax = plt.subplots(figsize=(4.4, 4.4), dpi=200)
    wedges, _ = ax.pie(sizes, colors=colors, startangle=90, wedgeprops=dict(width=0.42, edgecolor="white", linewidth=2))
    ax.text(0, 0.08, str(sum(sizes)), ha="center", va="center", fontsize=30, fontweight="bold", color="#0F172A")
    ax.text(0, -0.18, "não conformidades", ha="center", va="center", fontsize=9, color="#64748B")
    legend_labels = [f"{l} ({s})" for l, s in zip(labels, sizes)]
    ax.legend(wedges, legend_labels, loc="lower center", bbox_to_anchor=(0.5, -0.22), ncol=2, frameon=False, fontsize=8.5)
    ax.set_aspect("equal")
    fig.tight_layout()
    fig.savefig(path, transparent=True)
    plt.close(fig)


def make_bar_chart(path):
    from collections import Counter
    counts = Counter(a["categoria"] for a in D.ACHADOS)
    labels = [f"Cat. {i+1}" for i in range(len(D.CATEGORIAS))]
    values = [counts.get(i, 0) for i in range(len(D.CATEGORIAS))]
    bar_colors = ["#0F172A", "#1E3A8A", "#334155", "#0F172A", "#1E3A8A"]

    fig, ax = plt.subplots(figsize=(6.0, 4.0), dpi=200)
    bars = ax.bar(labels, values, color=bar_colors, width=0.55)
    for b, v in zip(bars, values):
        ax.text(b.get_x() + b.get_width() / 2, v + 0.12, str(v), ha="center", va="bottom", fontsize=10, fontweight="bold", color="#0F172A")
    ax.set_ylim(0, max(values) + 2)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.get_yaxis().set_visible(False)
    ax.tick_params(axis="x", labelsize=8.5, colors="#334155")
    fig.tight_layout()
    fig.savefig(path, transparent=True)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Header / footer
# ---------------------------------------------------------------------------

def draw_header_footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(MARGIN, PAGE_H - 1.3 * cm, REPORT_NAME)
    canvas.drawRightString(PAGE_W - MARGIN, PAGE_H - 1.3 * cm, D.DATA_AUDITORIA)
    canvas.setStrokeColor(HexColor("#E2E8F0"))
    canvas.line(MARGIN, PAGE_H - 1.5 * cm, PAGE_W - MARGIN, PAGE_H - 1.5 * cm)

    canvas.line(MARGIN, 1.5 * cm, PAGE_W - MARGIN, 1.5 * cm)
    canvas.drawString(MARGIN, 1.05 * cm, REPORT_NAME)
    canvas.drawRightString(PAGE_W - MARGIN, 1.05 * cm, f"Página {doc.page}")
    canvas.restoreState()


def draw_cover(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawRightString(PAGE_W - MARGIN, 1.05 * cm, f"Página {doc.page}")
    canvas.restoreState()


# ---------------------------------------------------------------------------
# Construção do documento
# ---------------------------------------------------------------------------

def risk_chip_table(risco):
    t = Table([[Paragraph(risco.upper(), chip_style(risco))]], colWidths=[2.05 * cm])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    return t


def build_story(tmpdir):
    story = []

    # -- CAPA --
    story.append(Spacer(1, 1.2 * cm))
    story.append(Paragraph(f"Relatório de Auditoria de<br/>Conformidade LGPD — {D.PROJETO}", styles["CoverTitle"]))
    story.append(Spacer(1, 0.4 * cm))
    story.append(Paragraph("Lei nº 13.709/2018 — Lei Geral de Proteção de Dados Pessoais", styles["CoverSub"]))
    story.append(Spacer(1, 0.7 * cm))
    story.append(Paragraph(f"Data da auditoria: {D.DATA_AUDITORIA}", styles["CoverMeta"]))
    story.append(Spacer(1, 0.6 * cm))

    escopo_tbl = Table([[Paragraph("<b>Escopo auditado</b>", styles["Body"])], [Paragraph(D.ESCOPO, styles["BodySmall"])]], colWidths=[15.5 * cm])
    escopo_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_BG),
        ("BOX", (0, 0), (-1, -1), 0.5, HexColor("#E2E8F0")),
        ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
    ]))
    story.append(escopo_tbl)
    story.append(Spacer(1, 0.35 * cm))

    nota_tbl = Table([[Paragraph("<b>Nota metodológica</b>", styles["Body"])], [Paragraph(D.NOTA_METODOLOGICA, styles["BodySmall"])]], colWidths=[15.5 * cm])
    nota_tbl.setStyle(escopo_tbl.getStyle if False else TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_BG),
        ("BOX", (0, 0), (-1, -1), 0.5, HexColor("#E2E8F0")),
        ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
    ]))
    story.append(nota_tbl)
    story.append(Spacer(1, 0.35 * cm))

    stack_rows = [[Paragraph("<b>Componente</b>", styles["TableCell"]), Paragraph("<b>Stack detectada</b>", styles["TableCell"])]]
    for k, v in D.STACK:
        stack_rows.append([Paragraph(k, styles["TableCell"]), Paragraph(v, styles["TableCell"])])
    stack_tbl = Table(stack_rows, colWidths=[3.5 * cm, 12 * cm])
    stack_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), white),
        ("GRID", (0, 0), (-1, -1), 0.4, HexColor("#E2E8F0")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [white, LIGHT_BG]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(stack_tbl)
    story.append(NextPageTemplate("normal"))
    story.append(PageBreak())

    # -- RESUMO EXECUTIVO --
    story.append(Paragraph("Resumo Executivo", styles["H1"]))
    from collections import Counter
    risk_counts = Counter(a["risco"] for a in D.ACHADOS)
    cards = []
    for r in RISK_ORDER:
        n = risk_counts.get(r, 0)
        cell = Table([[Paragraph(str(n), ParagraphStyle("n", fontName="Helvetica-Bold", fontSize=22, textColor=HexColor(D.RISCO_COR[r]), alignment=TA_CENTER))],
                       [Paragraph(r.upper(), ParagraphStyle("l", fontName="Helvetica", fontSize=8, textColor=SLATE, alignment=TA_CENTER))]],
                      colWidths=[3.5 * cm])
        cell.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 1, HexColor(D.RISCO_COR[r])), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
        cards.append(cell)
    cards_row = Table([cards], colWidths=[3.9 * cm] * 4)
    cards_row.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    story.append(cards_row)
    story.append(Spacer(1, 0.3 * cm))
    story.append(Paragraph(
        f"{len(D.ACHADOS)} não conformidades confirmadas no código real, em 5/5 categorias auditadas, mais "
        f"{len(D.PONTOS_FORTES)} pontos fortes verificados e {len(D.NAO_APLICAVEL)} observações de categoria "
        "não aplicável/não encontrada — ver seções a seguir.", styles["Body"]))

    donut_path = os.path.join(tmpdir, "donut.png")
    bar_path = os.path.join(tmpdir, "bar.png")
    make_donut_chart(donut_path)
    make_bar_chart(bar_path)

    charts_tbl = Table([[Image(donut_path, width=7.6 * cm, height=7.6 * cm), Image(bar_path, width=8.3 * cm, height=5.5 * cm)]], colWidths=[7.8 * cm, 8.5 * cm])
    charts_tbl.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    story.append(Spacer(1, 0.2 * cm))
    story.append(charts_tbl)

    legenda_cats = " · ".join(f"Cat. {i+1} = {c}" for i, c in enumerate(D.CATEGORIAS))
    story.append(Paragraph(f"<font size=7.3 color='#64748B'>{legenda_cats}</font>", styles["BodySmall"]))
    story.append(PageBreak())

    # -- PONTOS FORTES / FRACOS --
    story.append(Paragraph("Pontos Fortes", styles["H1"]))
    story.append(Paragraph(
        "Boas práticas de privacidade e proteção de dado já implementadas, verificadas diretamente no código — "
        "evidência de que a auditoria cobriu o projeto de ponta a ponta, não só os problemas.", styles["Body"]))
    for pf in D.PONTOS_FORTES:
        cat = D.CATEGORIAS[pf["categoria"]]
        story.append(Paragraph(f"<font color='#059669'><b>&#10003;</b></font> <b>[{cat}]</b> {pf['descricao']} <font face='Courier' size=7.6 color='#64748B'>({pf['arquivo']})</font>", styles["BulletItem"]))

    story.append(Spacer(1, 0.4 * cm))
    story.append(Paragraph("Pontos Fracos — Riscos Centrais de Governança e Sanção", styles["H1"]))
    story.append(Paragraph(
        "Um padrão único explica a maioria dos achados críticos/altos: o produto nunca implementou um ciclo de "
        "vida do dado pessoal (retenção com prazo, expurgo automático, exclusão sob demanda) — os dados entram, "
        "mas não existe caminho estruturado pra eles saírem. Isso concentra o risco nas categorias Retenção "
        "(Art. 16º) e Direitos do Titular (Art. 18º), que juntas somam 9 das 19 não conformidades. O segundo "
        "padrão é a falta de mapeamento formal do compartilhamento com IA externa (OpenRouter) e Telegram — o "
        "dado é tecnicamente necessário à funcionalidade, mas a governança documental sobre essa transferência "
        "não existe.", styles["Body"]))
    story.append(Paragraph(
        "Do ponto de vista de exposição a sanção da ANPD, os achados 2.2 (nenhuma tabela pessoal tem campo de "
        "expurgo), 2.4/4.1 (impossível excluir a própria conta) e 3.4 (credencial bancária em texto puro) são os "
        "de maior risco combinado (probabilidade de fiscalização/reclamação × severidade), por afetarem direitos "
        "fundamentais do titular (eliminação) e a segurança de dado financeiro sensível ao mesmo tempo.", styles["Body"]))
    story.append(PageBreak())

    # -- ACHADOS DETALHADOS POR CATEGORIA --
    story.append(Paragraph("Achados Detalhados", styles["H1"]))
    for cat_idx, cat_name in enumerate(D.CATEGORIAS):
        cat_achados = [a for a in D.ACHADOS if a["categoria"] == cat_idx]
        story.append(Paragraph(f"{cat_idx + 1}. {cat_name}", styles["H2"]))
        if not cat_achados:
            story.append(Paragraph("Nenhuma não conformidade confirmada nesta categoria.", styles["Body"]))
        else:
            rows = [[Paragraph("<b>Risco</b>", styles["TableCell"]), Paragraph("<b>Arquivo:linha</b>", styles["TableCell"]), Paragraph("<b>Descrição do Impacto Legal</b>", styles["TableCell"])]]
            for a in sorted(cat_achados, key=lambda x: RISK_ORDER.index(x["risco"])):
                rows.append([
                    risk_chip_table(a["risco"]),
                    Paragraph(f"<b>{a['id']}</b><br/><font face='Courier' size=6.8>{a['arquivo']}</font>", styles["TableCellMono"]),
                    Paragraph(f"{a['descricao']}<br/><br/><i>{a['impacto']}</i>", styles["TableCell"]),
                ])
            tbl = Table(rows, colWidths=[2.35 * cm, 4.75 * cm, 9.4 * cm], repeatRows=1)
            tbl.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), white),
                ("GRID", (0, 0), (-1, -1), 0.4, HexColor("#E2E8F0")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [white, LIGHT_BG]),
                ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]))
            story.append(tbl)
        na = [n for n in D.NAO_APLICAVEL if n["categoria"] == cat_idx]
        for n in na:
            story.append(Spacer(1, 0.15 * cm))
            story.append(Paragraph(f"<font color='#64748B'><b>Não aplicável / não encontrado:</b> {n['texto']}</font>", styles["BodySmall"]))
        story.append(Spacer(1, 0.4 * cm))

    # -- PLANO DE AÇÃO --
    story.append(Paragraph("Plano de Ação e Adequação Priorizado", styles["H1"]))
    rows = [[Paragraph("<b>Prior.</b>", styles["TableCell"]), Paragraph("<b>Ação</b>", styles["TableCell"]), Paragraph("<b>Achados</b>", styles["TableCell"]), Paragraph("<b>Por quê</b>", styles["TableCell"])]]
    for item in D.PLANO_ACAO:
        rows.append([
            Paragraph(f"<b>{item['prioridade']}</b>", styles["TableCell"]),
            Paragraph(item["acao"], styles["TableCell"]),
            Paragraph(", ".join(item["achados"]), styles["TableCellMono"]),
            Paragraph(item["motivo"], styles["TableCell"]),
        ])
    tbl = Table(rows, colWidths=[1.4 * cm, 6.0 * cm, 2.1 * cm, 7.0 * cm], repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), white),
        ("GRID", (0, 0), (-1, -1), 0.4, HexColor("#E2E8F0")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [white, LIGHT_BG]),
        ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(tbl)
    story.append(PageBreak())

    # -- TASKS PARA O BACKLOG --
    story.append(Paragraph("Tasks para o Backlog (Jira/GitHub)", styles["H1"]))
    story.append(Paragraph(
        "Texto completo em Markdown, pronto para copiar e colar na criação da issue/task — uma por não "
        "conformidade acionável (achados de mapeamento/observação sem correção técnica direta não geram task).", styles["Body"]))

    achado_by_id = {a["id"]: a for a in D.ACHADOS}
    for i, item in enumerate(D.PLANO_ACAO, start=1):
        riscos = [achado_by_id[aid]["risco"] for aid in item["achados"] if aid in achado_by_id]
        risco_max = next((r for r in RISK_ORDER if r in riscos), "médio")
        titulo = f"[LGPD] {item['acao']}"

        lines = []
        lines.append(f"### {titulo}")
        lines.append("")
        lines.append(f"**Labels:** lgpd-compliance, {risco_max}")
        lines.append("")
        lines.append("**Descrição do impacto jurídico e risco de sanção pela ANPD:**")
        lines.append(item["motivo"])
        for aid in item["achados"]:
            a = achado_by_id.get(aid)
            if a:
                lines.append(f"- ({aid}) {a['impacto']}")
        lines.append("")
        lines.append("**Evidência:**")
        for aid in item["achados"]:
            a = achado_by_id.get(aid)
            if a:
                lines.append(f"`{a['arquivo']}`")
                lines.append("```")
                lines.append(a["trecho"])
                lines.append("```")
        lines.append("")
        lines.append("**Sugestão de correção técnica:**")
        lines.append(item["correcao"])
        lines.append("")
        lines.append("**Critérios de aceite:**")
        for c in item["criterios"]:
            lines.append(f"- [ ] {c}")

        block_text = "\n".join(lines)
        escaped = block_text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        html = escaped.replace("\n", "<br/>")

        story.append(Paragraph(f"--- TASK {i} ---", styles["BodySmall"]))
        story.append(Paragraph(html, styles["TaskBlock"]))
        story.append(Paragraph(f"--- FIM TASK {i} ---", styles["BodySmall"]))
        story.append(Spacer(1, 0.35 * cm))

    return story


def main():
    with tempfile.TemporaryDirectory() as tmpdir:
        doc = BaseDocTemplate(
            OUT_PDF, pagesize=A4,
            leftMargin=MARGIN, rightMargin=MARGIN, topMargin=1.8 * cm, bottomMargin=1.8 * cm,
            title=REPORT_NAME, author=D.PROJETO,
        )
        cover_frame = Frame(MARGIN, MARGIN, PAGE_W - 2 * MARGIN, PAGE_H - 2 * MARGIN, id="cover")
        normal_frame = Frame(MARGIN, MARGIN, PAGE_W - 2 * MARGIN, PAGE_H - 2 * MARGIN, id="normal")
        doc.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame], onPage=draw_cover),
            PageTemplate(id="normal", frames=[normal_frame], onPage=draw_header_footer),
        ])
        story = build_story(tmpdir)
        doc.build(story)
    print(f"PDF gerado em: {OUT_PDF}")


if __name__ == "__main__":
    main()
