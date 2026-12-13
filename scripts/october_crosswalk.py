"""Extract airport mappings from BTS October 2015 On-Time Reporting Carrier ZIP."""
import argparse
from zipfile import ZipFile

import pandas as pd


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("output")
    args = parser.parse_args()
    pairs = []
    with ZipFile(args.archive) as archive:
        name, = [n for n in archive.namelist() if n.lower().endswith(".csv")]
        with archive.open(name) as stream:
            data = pd.read_csv(stream, usecols=["OriginAirportID", "Origin", "DestAirportID", "Dest", "Month", "Year"])
        if not (data.Year.eq(2015) & data.Month.eq(10)).all():
            raise ValueError("Expected October 2015 only")
        for side in ("Origin", "Dest"):
            pair = data[[side + "AirportID", side]].copy()
            pair.columns = ["numeric_id", "iata"]
            pairs.append(pair)
    result = pd.concat(pairs).drop_duplicates().sort_values("numeric_id")
    if not result.numeric_id.is_unique or not result.iata.str.fullmatch("[A-Z]{3}", na=False).all():
        raise ValueError("Invalid or ambiguous airport mapping")
    result.to_csv(args.output, index=False, lineterminator="\n")
    print(len(data), "BTS rows,", len(result), "airports")


if __name__ == "__main__":
    main()
