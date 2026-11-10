"""A common look for every chart, so the charts read as one set."""

import altair as alt
import pandas as pd

FONT = '"Source Serif 4", "Source Serif Pro", Georgia, serif'

# Ink on paper, for the background, text, and axes.
SURFACE = "#f5efe3"
INK = "#1f1a14"
INK_SOFT = "#4d453a"
INK_MUTED = "#8c806d"
GRID = "#e2d8c6"
AXIS = "#b3a58e"

# One color per format, as printing inks: blue-black, ochre, and oxblood.
FORMAT_COLORS = {
    "Print": "#2f5486",
    "E-book": "#b8771c",
    "E-audiobook": "#8a1c2b",
}

# E-books and e-audiobooks combined. Close to e-audiobook oxblood, don't use them together.
DIGITAL = "#a4471f"

# Charts are drawn in the colors above. In dark mode, the page swaps each one for its counterpart here.
DARK = {
    SURFACE: "#16130f",
    INK: "#ede5d6",
    INK_SOFT: "#c6bba8",
    INK_MUTED: "#9d9180",
    GRID: "#2e2820",
    AXIS: "#5e5447",
    FORMAT_COLORS["Print"]: "#86a6d8",
    FORMAT_COLORS["E-book"]: "#d9a24e",
    FORMAT_COLORS["E-audiobook"]: "#e0838b",
    DIGITAL: "#e39662",
}

# Axis labels in thousands: 250000 -> 250K.
K_LABELS = "datum.value === 0 ? '0' : format(datum.value / 1000, '.0f') + 'K'"


@alt.theme.register("spl", enable=True)
def theme() -> alt.theme.ThemeConfig:
    axis = {
        "gridColor": GRID,
        "domainColor": AXIS,
        "tickColor": AXIS,
        "labelColor": INK_SOFT,
        "titleColor": INK_SOFT,
        "titleFontWeight": "normal",
        "titleFontStyle": "italic",
        "labelFontSize": 12.5,
        "titleFontSize": 13,
        "titlePadding": 10,
        "labelPadding": 5,
        "tickSize": 4,
        "gridWidth": 0.75,
        "domainWidth": 0.75,
        "tickWidth": 0.75,
    }
    legend = {
        "title": None,
        "orient": "top",
        "direction": "horizontal",
        "labelColor": INK,
        "labelFontSize": 13.5,
        "symbolStrokeWidth": 2.5,
        "symbolSize": 200,
        "columnPadding": 14,
    }
    config = {
        "background": SURFACE,
        "font": FONT,
        "padding": {
            "top": 12,
            "left": 12,
            "right": 16,
            "bottom": 12,
        },
        "view": {"stroke": None},
        "axis": axis,
        "axisY": {"domain": False, "ticks": False},
        "legend": legend,
        "text": {"font": FONT},
        "title": {
            "color": INK,
            "anchor": "start",
            "fontSize": 16,
            "fontWeight": "normal",
            "fontStyle": "italic",
            "offset": 14,
        },
    }

    return {"config": config}


def format_scale(formats: list[str] | None = None) -> alt.Scale:
    """The fixed color for each format."""
    formats = formats or list(FORMAT_COLORS)

    return alt.Scale(domain=formats, range=[FORMAT_COLORS[f] for f in formats])


def end_labels(df: pd.DataFrame, x: str, y: str, label: str) -> alt.LayerChart:
    """A dot and a text label at the last point of each line, for lines labeled directly instead of by a legend."""
    temporal = x == "date"
    x_field = f"{x}:T" if temporal else f"{x}:Q"
    color = alt.Color("format:N", scale=format_scale(), legend=None)

    dots = alt.Chart(df).mark_point(filled=True, size=60, opacity=1, stroke=SURFACE, strokeWidth=2)
    text = alt.Chart(df).mark_text(align="left", dx=8, fontSize=11, color=INK_SOFT)

    return dots.encode(x=x_field, y=f"{y}:Q", color=color) + text.encode(x=x_field, y=f"{y}:Q", text=f"{label}:N")


def title(text: str, subtitle: str | list[str] = "") -> alt.Title:
    """A left-aligned title that states the takeaway, with a quieter subtitle."""
    return alt.Title(
        text,
        subtitle=subtitle,
        anchor="start",
        fontSize=16,
        fontWeight=600,
        color=INK,
        subtitleColor=INK_SOFT,
        subtitleFontSize=12,
        offset=12,
    )
