"""Unit tests for Policy V1 labeling, leakage prevention, wei rounding, graph features, and EIP-712 signing."""
from pathlib import Path
import sys

from eth_account import Account
from eth_account.messages import encode_typed_data
import numpy as np
import pandas as pd
import pytest

RISK_DIR = Path(__file__).resolve().parents[1]
if str(RISK_DIR) not in sys.path:
    sys.path.insert(0, str(RISK_DIR))

from src.models import (  # noqa: E402
    SmoothedCarrierBaseline,
    build_train_route_graph_features,
    compute_ece_and_bins,
    make_logistic_pipeline,
)
from src.m1_artifacts import load_m1_artifacts, save_m1_artifacts  # noqa: E402
from src.policy_v1 import (  # noqa: E402
    PAYOUT_WEI,
    assert_no_leakage_columns,
    build_flight_key,
    compute_policy_v1_label,
    flight_id_from_key,
    is_numeric_airport_id,
    premium_from_probability,
)
from src.pool_backtest import simulate_pool_solvency  # noqa: E402
from src.quote_signer import QUOTE_EIP712_TYPES, build_signed_quote  # noqa: E402


def test_policy_v1_label_boundaries():
    df = pd.DataFrame(
        {
            "CANCELLED": [0, 0, 0, 1, 1, 0, 0],
            "DIVERTED": [0, 0, 0, 0, 1, 1, 0],
            "ARRIVAL_DELAY": [119, 120, 121, np.nan, np.nan, np.nan, np.nan],
        }
    )
    y = compute_policy_v1_label(df["CANCELLED"], df["DIVERTED"], df["ARRIVAL_DELAY"])
    assert y.iloc[0] == 0.0  # 119 min -> non-eligible
    assert y.iloc[1] == 1.0  # 120 min -> eligible
    assert y.iloc[2] == 1.0  # 121 min -> eligible
    assert y.iloc[3] == 1.0  # Cancelled -> eligible
    assert y.iloc[4] == 1.0  # Cancelled + Diverted -> Cancelled takes precedence
    assert y.iloc[5] == 0.0  # Non-cancelled Diverted -> non-eligible under Policy V1
    assert np.isnan(y.iloc[6])  # Missing arrival delay -> excluded

    unknown = compute_policy_v1_label(pd.Series([0, None, 0, None]),
                                     pd.Series([0, 0, None, 1]),
                                     pd.Series([np.inf, 130, 130, 0]))
    assert unknown.isna().all()


def test_leakage_guard_rejects_forbidden_columns():
    assert_no_leakage_columns(["AIRLINE", "ORIGIN_AIRPORT", "SCHEDULED_TIME", "DISTANCE"])
    with pytest.raises(ValueError, match="DEPARTURE_DELAY"):
        assert_no_leakage_columns(["AIRLINE", "DEPARTURE_DELAY"])
    with pytest.raises(ValueError, match="ARRIVAL_DELAY"):
        assert_no_leakage_columns(["MONTH", "ARRIVAL_DELAY"])


def test_premium_decimal_rounding_matches_frontend():
    assert premium_from_probability("0.05") == 5 * 10**14
    assert premium_from_probability("0") == 1
    assert premium_from_probability("1") == PAYOUT_WEI
    assert premium_from_probability("0.333333333333333333") == 3333333333333334
    with pytest.raises(ValueError):
        premium_from_probability("1.01")


def test_flight_key_and_keccak_match_shared_example():
    fk = build_flight_key("AA", "100", "JFK", "LAX", "2026-12-20")
    assert fk == "AA-0100-JFK-LAX-2026-12-20"
    assert flight_id_from_key(fk) == "0x45ee70b5fad6ce3dd61a80a12f7051a7596d56d701b2a0f26220158b885ada7a"
    assert is_numeric_airport_id("10140") is True
    assert is_numeric_airport_id("JFK") is False


def test_eip712_quote_roundtrip_signature():
    signer = Account.create("ants-test-quote-signer")
    buyer = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
    contract = "0x5FbDB2315678afecb367f032d93F642f64180aa3"
    params = dict(private_key=signer.key.hex(), buyer=buyer, flight_key="AA-0100-JFK-LAX-2026-12-20",
                  scheduled_departure_utc=1797771600, probability="0.05", chain_id=31337,
                  verifying_contract=contract, issued_at_utc=1796094000)
    with pytest.raises(ValueError, match="zero safety loading"):
        build_signed_quote(**params, safety_loading="0.2")
    quote = build_signed_quote(**params)
    assert quote["message"]["premiumWei"] == "500000000000000"
    msg = dict(quote["message"])
    msg["flightId"] = bytes.fromhex(msg["flightId"][2:])
    msg["nonce"] = bytes.fromhex(msg["nonce"][2:])
    msg["premiumWei"] = int(msg["premiumWei"])
    msg["payoutWei"] = int(msg["payoutWei"])
    signable = encode_typed_data(domain_data=quote["domain"], message_types=QUOTE_EIP712_TYPES, message_data=msg)
    recovered = Account.recover_message(signable, signature=quote["signature"])
    assert recovered.lower() == signer.address.lower()


def test_m1_artifacts_match_one_training_run(tmp_path):
    train = pd.DataFrame({"ORIGIN_AIRPORT": ["JFK", "JFK", "JFK", "JFK"],
                          "DESTINATION_AIRPORT": ["LAX", "LAX", "LAX", "LAX"],
                          "DISTANCE": [2475, 2475, 2477, 2477]})
    model = make_logistic_pipeline(["ORIGIN_AIRPORT"], ["DISTANCE"], c_value=0.1, seed=17)
    model.fit(train, [0, 1, 0, 1])
    save_m1_artifacts(tmp_path, model, train, {"training_seed": 17})
    restored, distances, version = load_m1_artifacts(tmp_path)
    assert version.startswith("m1-logreg-2015-")
    assert distances.loc[("JFK", "LAX"), "DISTANCE"] == 2476
    np.testing.assert_allclose(restored.predict_proba(train), model.predict_proba(train))
    (tmp_path / "route_distances.csv").write_text("stale", encoding="utf-8")
    with pytest.raises(ValueError, match="do not match"):
        load_m1_artifacts(tmp_path)


def test_models_graph_and_solvency_smoke_in_memory():
    rng = np.random.default_rng(17)
    n = 120
    train_df = pd.DataFrame(
        {
            "MONTH": rng.integers(1, 9, size=n),
            "DAY": rng.integers(1, 29, size=n),
            "DAY_OF_WEEK": rng.integers(1, 8, size=n),
            "AIRLINE": rng.choice(["AA", "DL", "UA"], size=n),
            "ORIGIN_AIRPORT": rng.choice(["JFK", "ATL", "ORD"], size=n),
            "DESTINATION_AIRPORT": rng.choice(["LAX", "SFO", "MCO"], size=n),
            "SCHED_DEP_HOUR": rng.integers(6, 22, size=n),
            "SCHEDULED_TIME": rng.normal(180, 40, size=n).clip(45, 400),
            "DISTANCE": rng.normal(1000, 300, size=n).clip(150, 2600),
            "y": rng.binomial(1, 0.08, size=n),
        }
    )
    test_df = train_df.iloc[:40].copy()
    m0 = SmoothedCarrierBaseline(alpha=10.0).fit(train_df, train_df["y"].to_numpy())
    p0 = m0.predict_proba(test_df)
    assert np.all((p0 >= 0.0) & (p0 <= 1.0))

    tr_g, te_g = build_train_route_graph_features(train_df, [train_df, test_df])
    pipe = make_logistic_pipeline(
        ["AIRLINE", "ORIGIN_AIRPORT", "DESTINATION_AIRPORT", "MONTH", "DAY_OF_WEEK", "SCHED_DEP_HOUR"],
        ["DAY", "SCHEDULED_TIME", "DISTANCE", "ORIGIN_PAGERANK", "DEST_PAGERANK"],
        c_value=1.0,
        seed=17,
    )
    pipe.fit(tr_g.drop(columns=["y"]), tr_g["y"].to_numpy())
    p1 = pipe.predict_proba(te_g.drop(columns=["y"]))[:, 1]
    ece, bins = compute_ece_and_bins(te_g["y"].to_numpy(), p1)
    assert 0.0 <= ece <= 1.0 and len(bins) == 10

    pool_res = simulate_pool_solvency(p1, te_g["y"].to_numpy(), initial_capital_eth=1.0, safety_loadings=(0.0, 0.2))
    assert len(pool_res) == 2
    assert (pool_res["n_accepted"] + pool_res["n_rejected_low_reserve"] == len(te_g)).all()


def test_october_map_rejects_descriptions_and_ambiguous_ids(tmp_path):
    from src.audit_and_split import load_crosswalk

    csv = tmp_path / "map.csv"
    csv.write_text("numeric_id,iata\n10397,ATL\n")
    assert load_crosswalk(csv) == {"10397": "ATL"}
    for bad in ("10397,Atlanta", "10397,ATL\n10397,JFK"):
        csv.write_text("numeric_id,iata\n" + bad)
        with pytest.raises(ValueError):
            load_crosswalk(csv)


def test_loaded_premium_rounding_and_backtest():
    assert premium_from_probability("0.05", safety_loading="0.20") == 600000000000000
    assert premium_from_probability("0.01", 101, "0.5") == 2
    with pytest.raises(ValueError):
        premium_from_probability("0.2", safety_loading="-0.1")
    table = simulate_pool_solvency(np.array([0.05]), np.array([1]))
    assert table.safety_loading.tolist() == [0, 0.1, 0.2, 0.3, 0.5]
    assert table.total_premiums_eth.iloc[-1] == pytest.approx(0.00075)
