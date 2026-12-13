"""Supplementary plots for the ANTs data handoff."""
from pathlib import Path

import networkx as nx
import pandas as pd

from paper_style import COLORS, MARKERS, save, setup

RAW = Path(__file__).resolve().parents[1] / "results/raw"


def main():
    stress = pd.read_csv(RAW / "Q4_daily_stress.csv")
    fig, axes = setup("double", height_ratio=0.44, ncols=2)
    for ax, capital in zip(axes, [5, 50]):
        for i, (name, group) in enumerate(stress[stress.capital_eth == capital].groupby("model")):
            ax.plot(group.loading * 100, group.deficit_frequency * 100,
                    color=COLORS[i], marker=MARKERS[i], label=name.replace("_", " + "))
        ax.set(title=f"Initial capital of {capital} ETH", xlabel="Safety loading (%)", ylim=(-4, 104))
        ax.legend(loc="center right")
    axes[0].set_ylabel("Paths with a negative daily close (%)")
    save(fig, "Fig_Q4_daily_stress")

    edges = pd.read_csv(RAW / "Q4_train_routes.csv")
    graph = nx.from_pandas_edgelist(edges, "ORIGIN_AIRPORT", "DESTINATION_AIRPORT",
                                    edge_attr="flights", create_using=nx.DiGraph)
    pr = pd.Series(nx.pagerank(graph, weight="flights")).nlargest(10)
    matrix = edges.pivot(index="ORIGIN_AIRPORT", columns="DESTINATION_AIRPORT", values="flights")
    matrix = matrix.reindex(index=pr.index, columns=pr.index).fillna(0)
    fig, ax = setup("lncs", height_ratio=0.81)
    ax.grid(False)
    im = ax.imshow(matrix / 1000, cmap="Blues")
    ax.set_xticks(range(len(pr)), pr.index, rotation=45)
    ax.set_yticks(range(len(pr)), pr.index)
    ax.set(xlabel="Destination", ylabel="Origin", title="Top 10 airports by training PageRank, Jan–Aug 2015")
    fig.colorbar(im, ax=ax, label="Scheduled flights (thousands)")
    save(fig, "Fig_Q4_train_routes")
    print(graph.number_of_nodes(), graph.number_of_edges(), pr.to_dict())


if __name__ == "__main__":
    main()
