"""Sign a sample or fitted M1 Policy V1 quote for the active local ANTs deployment."""
from __future__ import annotations

import argparse
import getpass
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen

from eth_abi import decode
from eth_account import Account
from eth_utils import is_address, keccak, to_checksum_address

from risk.src.policy_v1 import PURCHASE_CUTOFF_SECONDS, flight_id_from_key
from risk.src.quote_signer import build_signed_quote

ROOT = Path(__file__).resolve().parents[1]
RPC = "http://127.0.0.1:8545"


def rpc(method: str, *params):
    payload = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    request = Request(RPC, data=payload, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=5) as response:
        reply = json.load(response)
    if "error" in reply:
        raise ValueError(reply["error"]["message"])
    return reply["result"]


def read_contract(address: str, function: str, output: list[str], argument: str = ""):
    selector = keccak(text=function)[:4].hex()
    result = rpc("eth_call", {"to": address, "data": "0x" + selector + argument}, "latest")
    return decode(output, bytes.fromhex(result[2:]))


def predict_m1(flight):
    """Use scheduled local time and the route distance seen in the training set."""
    from datetime import datetime
    from zoneinfo import ZoneInfo

    import joblib
    import pandas as pd

    processed = ROOT / "risk/data/processed"
    distances = pd.read_csv(processed / "route_distances.csv", index_col=[0, 1])
    route = (flight["origin"], flight["destination"])
    if route not in distances.index:
        raise ValueError("Route absent from training data")
    departure = datetime.fromtimestamp(flight["scheduledDepartureUtc"], ZoneInfo(flight["originTimeZone"]))
    row = dict(MONTH=departure.month, DAY=departure.day, DAY_OF_WEEK=departure.isoweekday(),
               AIRLINE=flight["carrier"], ORIGIN_AIRPORT=route[0], DESTINATION_AIRPORT=route[1],
               SCHED_DEP_HOUR=departure.hour, DISTANCE=distances.loc[route, "DISTANCE"],
               SCHEDULED_TIME=(flight["scheduledArrivalUtc"] - flight["scheduledDepartureUtc"]) / 60)
    model = joblib.load(processed / "m1.joblib")
    return format(model.predict_proba(pd.DataFrame([row]))[0, 1], ".16f")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--buyer", required=True)
    parser.add_argument("--flight-key", required=True)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--m1", action="store_true", help="Use the locally trained M1 instead of sample data")
    parser.add_argument("--loading", default="0", choices=["0", "0.1", "0.2", "0.3", "0.5"])
    args = parser.parse_args()

    try:
        meta = json.loads((ROOT / "shared/deployments/local.json").read_text(encoding="utf-8"))
        catalog = json.loads((ROOT / "frontend/public/demo-flights.json").read_text(encoding="utf-8"))
        if meta["network"] != "localhost" or meta["chainId"] != 31337 or int(rpc("eth_chainId"), 16) != 31337:
            raise ValueError("Deploy Policy V1 to local Hardhat (31337) first.")
        address = to_checksum_address(meta["contractAddress"])
        if catalog["chainId"] != 31337 or catalog["contractAddress"].lower() != address.lower():
            raise ValueError("The flight catalog does not match the active deployment.")
        if rpc("eth_getCode", address, "latest") == "0x" or not is_address(args.buyer):
            raise ValueError("The local contract or buyer address is missing or invalid.")

        flight = next((f for f in catalog["flights"] if f["flightKey"] == args.flight_key), None)
        if flight is None or flight_id_from_key(args.flight_key) != flight["flightId"]:
            raise ValueError("Choose a valid flight key from the active catalog.")
        registered, departure, _, result = read_contract(
            address, "getFlight(bytes32)", ["bool", "uint64", "uint64", "uint8", "int32", "uint64"], flight["flightId"][2:]
        )[:4]
        now = int(rpc("eth_getBlockByNumber", "latest", False)["timestamp"], 16)
        if not registered or departure != flight["scheduledDepartureUtc"] or result or now >= departure - PURCHASE_CUTOFF_SECONDS:
            raise ValueError("The flight is unregistered, has a final result, or is past the purchase cutoff.")

        key = os.environ.get("ANTS_DEMO_QUOTE_KEY") or getpass.getpass("Local Hardhat quote signer key: ")
        try:
            supplied_signer = Account.from_key(key).address
        except (TypeError, ValueError):
            raise ValueError("The local quote signer key is invalid.") from None
        (configured_signer,) = read_contract(address, "quoteSigner()", ["address"])
        if supplied_signer.lower() != configured_signer.lower() or configured_signer.lower() != meta["quoteSigner"].lower():
            raise ValueError("The key does not belong to the configured local quote signer.")
        probability = predict_m1(flight) if args.m1 else flight["probability"]
        version = "m1-logreg-2015" if args.m1 else "sample-fixture"
        quote = build_signed_quote(key, to_checksum_address(args.buyer), args.flight_key, departure,
                                   probability, 31337, address, now, version, safety_loading=args.loading)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(quote, indent=2) + "\n", encoding="utf-8")
        print(f"Signed sample quote for {args.flight_key}: {args.output}")
    except (KeyError, TypeError, ValueError, OSError) as exc:
        parser.exit(1, f"Could not sign quote: {exc}\n")


if __name__ == "__main__":
    main()
