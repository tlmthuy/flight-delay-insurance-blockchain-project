"""Paper-ready figure style for IS355 Group Q4H648 (ANTs).

Applies Okabe-Ito color-blind-safe palette, consistent typography (>= 8 pt),
vector PDF output for Springer LNCS, and 300 dpi PNG output for slides.
"""
import os
from pathlib import Path

_MPL_CACHE = Path(__file__).resolve().parents[1] / "results" / ".mplcache"
_MPL_CACHE.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("MPLCONFIGDIR", str(_MPL_CACHE))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

COLORS = ["#0072B2", "#D55E00", "#009E73", "#E69F00", "#CC79A7", "#56B4E9"]
MARKERS = ["o", "s", "^", "D", "v", "P"]
LINES = ["-", "--", "-.", ":", (0, (5, 1)), (0, (3, 1, 1, 1))]
GREY = "#6B7280"

# LNCS text width is 12.2 cm (~4.80 in); we provide single (3.5 in), lncs (4.8 in), and double (7.16 in).
WIDTHS_IN = {"single": 3.5, "lncs": 4.8, "double": 7.16, "slide": 6.5}

FIG_DIR = Path(__file__).resolve().parents[1] / "results" / "figures"


def setup(width="lncs", height_ratio=0.62, nrows=1, ncols=1, **kw):
    """Create a publication-formatted matplotlib figure."""
    plt.rcParams.update(
        {
            "font.family": "serif",
            "font.serif": ["Times New Roman", "Times", "DejaVu Serif"],
            "font.size": 8,
            "axes.labelsize": 8,
            "axes.titlesize": 8,
            "legend.fontsize": 7,
            "xtick.labelsize": 7,
            "ytick.labelsize": 7,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.grid": True,
            "grid.color": "#E5E7EB",
            "grid.linewidth": 0.5,
            "axes.axisbelow": True,
            "lines.linewidth": 1.2,
            "lines.markersize": 4,
            "legend.frameon": False,
            "pdf.fonttype": 42,
            "ps.fonttype": 42,
            "savefig.bbox": "tight",
            "savefig.pad_inches": 0.03,
        }
    )
    w = WIDTHS_IN[width] if isinstance(width, str) else float(width)
    return plt.subplots(nrows, ncols, figsize=(w, w * height_ratio), **kw)


def save(fig, name, out_dir=FIG_DIR):
    """Save <name>.pdf (vector) and <name>.png (300 dpi)."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    pdf, png = out_dir / f"{name}.pdf", out_dir / f"{name}.png"
    fig.savefig(pdf)
    fig.savefig(png, dpi=300)
    plt.close(fig)
    print(f"saved {pdf.relative_to(out_dir.parents[1])} and .png")
    return pdf
