"""Chunked audit, Policy V1 labeling, numeric-ID handling, and chronological split."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Dict, Optional, Tuple

import numpy as np
import pandas as pd

from .policy_v1 import (
    PREPURCHASE_FEATURES,
    assert_no_leakage_columns,
    compute_policy_v1_label,
    is_numeric_airport_id,
)

REQUIRED_RAW_COLUMNS = {
    "YEAR",
    "MONTH",
    "DAY",
    "DAY_OF_WEEK",
    "AIRLINE",
    "FLIGHT_NUMBER",
    "ORIGIN_AIRPORT",
    "DESTINATION_AIRPORT",
    "SCHEDULED_DEPARTURE",
    "SCHEDULED_TIME",
    "DISTANCE",
    "ARRIVAL_DELAY",
    "DIVERTED",
    "CANCELLED",
}


def sha256_file(path: Path, chunk_bytes: int = 8 * 1024 * 1024) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            buf = f.read(chunk_bytes)
            if not buf:
                break
            h.update(buf)
    return h.hexdigest()


def load_crosswalk(crosswalk_path: Optional[Path]) -> Dict[str, str]:
    if not crosswalk_path:
        return {}
    cw = pd.read_csv(crosswalk_path, dtype=str)
    cols = {c.lower(): c for c in cw.columns}
    src_col = cols.get("numeric_id") or cols.get("code") or cw.columns[0]
    dst_col = cols.get("iata") or cols.get("iata_code") or cw.columns[1]
    if not (cw[src_col].str.fullmatch(r"[0-9]{5}", na=False).all()
            and cw[dst_col].str.fullmatch("[A-Z]{3}", na=False).all()
            and cw[src_col].is_unique):
        raise ValueError("Expected unique numeric_id and three-letter IATA, not BTS descriptions")
    return {str(k).strip(): str(v).strip().upper() for k, v in zip(cw[src_col], cw[dst_col]) if pd.notna(k) and pd.notna(v)}


def _sched_hour_from_hhmm(series: pd.Series) -> pd.Series:
    vals = pd.to_numeric(series, errors="coerce").fillna(0).astype(int)
    hrs = (vals // 100).clip(lower=0, upper=23)
    return hrs


def audit_and_partition(
    flights_csv: Path,
    out_dir: Path,
    crosswalk_csv: Optional[Path] = None,
    chunk_size: int = 100_000,
    compute_hash: bool = True,
) -> Tuple[dict, dict]:
    """Stream flights.csv, compute provenance/audit counts, label under Policy V1, and split chronologically."""
    if not flights_csv.exists():
        raise FileNotFoundError(f"flights.csv not found at {flights_csv}")

    out_dir.mkdir(parents=True, exist_ok=True)
    crosswalk = load_crosswalk(crosswalk_csv)

    header = pd.read_csv(flights_csv, nrows=0).columns.tolist()
    missing_cols = sorted(REQUIRED_RAW_COLUMNS - set(header))
    if missing_cols:
        raise ValueError(f"Missing required columns in {flights_csv}: {missing_cols}")

    use_cols = sorted(REQUIRED_RAW_COLUMNS)
    audit = {
        "source_file": str(flights_csv.name),
        "source_bytes": int(flights_csv.stat().st_size),
        "source_sha256": sha256_file(flights_csv) if compute_hash else "skipped",
        "october_rows": 0,
        "october_resolved_rows": 0,
        "crosswalk_sha256": sha256_file(crosswalk_csv) if crosswalk_csv else None,
        "crosswalk_entries": len(crosswalk),
        "total_rows": 0,
        "numeric_origin_rows": 0,
        "numeric_dest_rows": 0,
        "numeric_any_rows": 0,
        "crosswalk_resolved_rows": 0,
        "cancelled_rows": 0,
        "diverted_non_cancelled_rows": 0,
        "missing_arrival_delay_non_cd_rows": 0,
        "labeled_rows": 0,
        "positive_rows": 0,
        "excluded_unlabeled_rows": 0,
    }

    split_parts: Dict[str, list] = {"train": [], "val": [], "test": []}
    dtypes = {
        "AIRLINE": str,
        "ORIGIN_AIRPORT": str,
        "DESTINATION_AIRPORT": str,
        "FLIGHT_NUMBER": str,
    }

    for chunk in pd.read_csv(flights_csv, usecols=use_cols, dtype=dtypes, chunksize=chunk_size):
        audit["total_rows"] += len(chunk)
        if not (pd.to_numeric(chunk["YEAR"], errors="coerce") == 2015).all():
            raise ValueError("Unexpected non-2015 YEAR value encountered in dataset")

        orig_num = chunk["ORIGIN_AIRPORT"].map(is_numeric_airport_id)
        dest_num = chunk["DESTINATION_AIRPORT"].map(is_numeric_airport_id)
        any_num = orig_num | dest_num
        audit["numeric_origin_rows"] += int(orig_num.sum())
        audit["numeric_dest_rows"] += int(dest_num.sum())
        audit["numeric_any_rows"] += int(any_num.sum())

        chunk["HAS_NUMERIC_AIRPORT_ID"] = any_num.astype(int)
        october = chunk["MONTH"].eq(10)
        audit["october_rows"] += int(october.sum())
        for column, mask in (("ORIGIN_AIRPORT", orig_num), ("DESTINATION_AIRPORT", dest_num)):
            if mask.any():
                chunk.loc[mask, column] = chunk.loc[mask, column].map(crosswalk)
            if not chunk[column].str.fullmatch("[A-Z]{3}", na=False).all():
                raise ValueError(f"Unresolved airport in {column}. Check the BTS October crosswalk.")
        audit["crosswalk_resolved_rows"] += int(any_num.sum())
        audit["october_resolved_rows"] += int((any_num & october).sum())

        c = pd.to_numeric(chunk["CANCELLED"], errors="coerce")
        d = pd.to_numeric(chunk["DIVERTED"], errors="coerce")
        arr = pd.to_numeric(chunk["ARRIVAL_DELAY"], errors="coerce")
        audit["cancelled_rows"] += int((c == 1).sum())
        audit["diverted_non_cancelled_rows"] += int(((c == 0) & (d == 1)).sum())
        audit["missing_arrival_delay_non_cd_rows"] += int(((c == 0) & (d == 0) & ~np.isfinite(arr)).sum())

        y = compute_policy_v1_label(chunk["CANCELLED"], chunk["DIVERTED"], chunk["ARRIVAL_DELAY"])
        valid_mask = y.notna()
        audit["excluded_unlabeled_rows"] += int((~valid_mask).sum())
        audit["labeled_rows"] += int(valid_mask.sum())
        audit["positive_rows"] += int((y[valid_mask] == 1.0).sum())

        clean = pd.DataFrame(
            {
                "MONTH": pd.to_numeric(chunk.loc[valid_mask, "MONTH"], errors="coerce").astype("int16"),
                "DAY": pd.to_numeric(chunk.loc[valid_mask, "DAY"], errors="coerce").astype("int16"),
                "DAY_OF_WEEK": pd.to_numeric(chunk.loc[valid_mask, "DAY_OF_WEEK"], errors="coerce").astype("int16"),
                "AIRLINE": chunk.loc[valid_mask, "AIRLINE"].astype(str).str.strip().str.upper(),
                "ORIGIN_AIRPORT": chunk.loc[valid_mask, "ORIGIN_AIRPORT"].astype(str).str.strip().str.upper(),
                "DESTINATION_AIRPORT": chunk.loc[valid_mask, "DESTINATION_AIRPORT"].astype(str).str.strip().str.upper(),
                "SCHED_DEP_HOUR": _sched_hour_from_hhmm(chunk.loc[valid_mask, "SCHEDULED_DEPARTURE"]).astype("int16"),
                "SCHEDULED_TIME": pd.to_numeric(chunk.loc[valid_mask, "SCHEDULED_TIME"], errors="coerce").astype("float32"),
                "DISTANCE": pd.to_numeric(chunk.loc[valid_mask, "DISTANCE"], errors="coerce").astype("float32"),
                "HAS_NUMERIC_AIRPORT_ID": chunk.loc[valid_mask, "HAS_NUMERIC_AIRPORT_ID"].astype("int8"),
                "y": y.loc[valid_mask].astype("int8"),
            }
        )
        assert_no_leakage_columns(PREPURCHASE_FEATURES)

        m = clean["MONTH"]
        split_parts["train"].append(clean[m.between(1, 8)])
        split_parts["val"].append(clean[m == 9])
        split_parts["test"].append(clean[m.between(10, 12)])

    manifest = {"splits": {}}
    for split_name, frames in split_parts.items():
        part_df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
        out_csv = out_dir / f"{split_name}.csv"
        part_df.to_csv(out_csv, index=False)
        manifest["splits"][split_name] = {
            "file": out_csv.name,
            "rows": int(len(part_df)),
            "positives": int(part_df["y"].sum()) if len(part_df) else 0,
            "prevalence": float(part_df["y"].mean()) if len(part_df) else 0.0,
            "months": sorted(part_df["MONTH"].unique().tolist()) if len(part_df) else [],
        }

    (out_dir / "AuditReport.json").write_text(json.dumps(audit, indent=2), encoding="utf-8")
    (out_dir / "split_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return audit, manifest
