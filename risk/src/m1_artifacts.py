"""Keep the fitted M1 model and route distances tied to one recorded training run."""
from __future__ import annotations

from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

import joblib
import pandas as pd
import sklearn
from sklearn.pipeline import Pipeline

from .audit_and_split import sha256_file

MANIFEST = "m1_manifest.json"
MODEL = "m1.joblib"
DISTANCES = "route_distances.csv"


def save_m1_artifacts(directory: Path, model: Pipeline, train: pd.DataFrame, provenance: dict) -> None:
    model_buffer = BytesIO()
    joblib.dump(model, model_buffer)
    distances = train.groupby(["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"])["DISTANCE"].median()
    artifacts = {MODEL: model_buffer.getvalue(), DISTANCES: distances.to_csv().encode("utf-8")}
    manifest = {
        **provenance,
        "scikit_learn_version": sklearn.__version__,
        "sha256": {name: sha256(content).hexdigest() for name, content in artifacts.items()},
    }
    for name, content in artifacts.items():
        (directory / name).write_bytes(content)
    (directory / MANIFEST).write_text(json.dumps(manifest, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def load_m1_artifacts(directory: Path, *, verify_splits: bool = False) -> tuple[Pipeline, pd.DataFrame, str]:
    try:
        manifest_bytes = (directory / MANIFEST).read_bytes()
        manifest = json.loads(manifest_bytes)
        model = (directory / MODEL).read_bytes()
        distances = (directory / DISTANCES).read_bytes()
    except FileNotFoundError as exc:
        raise ValueError("Missing M1 artifacts. Run the ML pipeline with --m1-only or copy the three files from one trusted run.") from exc
    if (manifest.get("sha256") != {MODEL: sha256(model).hexdigest(), DISTANCES: sha256(distances).hexdigest()}
            or manifest.get("scikit_learn_version") != sklearn.__version__):
        raise ValueError("M1 files do not match the manifest or scikit-learn version. Use artifacts from one trusted run.")
    if verify_splits:
        for name in ("train.csv", "val.csv", "test.csv"):
            if sha256_file(directory / name) != manifest.get("split_sha256", {}).get(name):
                raise ValueError(f"{name} does not match the M1 training manifest.")

    version = f"m1-logreg-2015-{sha256(manifest_bytes).hexdigest()[:16]}"
    return joblib.load(BytesIO(model)), pd.read_csv(BytesIO(distances), index_col=[0, 1]), version
