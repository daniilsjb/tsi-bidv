"""A common look for every chart, so the charts read as one set."""

import altair as alt
import pandas as pd

FONT = "Helvetica Neue, Arial, sans-serif"

# Neutrals for the background, text, and axes.
SURFACE = "#fcfcfb"
INK = "#0b0b0b"
INK_SOFT = "#52514e"
INK_MUTED = "#898781"
GRID = "#e1e0d9"
AXIS = "#c3c2b7"

# One color per format. Some are below 3:1 contrast, so label values directly.
FORMAT_COLORS = {
    "Print": "#2a78d6",
    "E-book": "#eb6834",
    "E-audiobook": "#1baf7a",
}

# E-books and e-audiobooks combined. Too similar to e-book orange, don't use them together.
DIGITAL = "#e87ba4"

# Charts are drawn in the colors above. In dark mode, the page swaps each one for its counterpart here.
DARK = {
    SURFACE: "#1a1a19",
    INK: "#f0efec",
    INK_SOFT: "#c3c2b7",
    INK_MUTED: "#9a9890",
    GRID: "#2f2f2c",
    AXIS: "#55544e",
    FORMAT_COLORS["Print"]: "#3987e5",
    FORMAT_COLORS["E-book"]: "#d95926",
    FORMAT_COLORS["E-audiobook"]: "#199e70",
    DIGITAL: "#d55181",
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
        "labelFontSize": 12,
        "titleFontSize": 12,
    }
    legend = {
        "title": None,
        "orient": "top",
        "direction": "horizontal",
        "labelColor": INK,
        "labelFontSize": 12,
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
        "legend": legend,
        "title": {
            "color": INK,
            "anchor": "start",
            "fontSize": 13,
            "fontWeight": 600,
            "offset": 12,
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
