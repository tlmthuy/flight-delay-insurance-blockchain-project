"""Policy V1 rules, exact Decimal wei pricing, flight identifiers, and leakage guards.

Matches docs/insurance-policy-v1.md, shared/integration-v1.md, and
blockchain/contracts/ANTsFlightInsurance.sol for IS355 Group Q4H648 (ANTs).
"""
from __future__ import annotations

from decimal import Decimal, ROUND_CEILING
import re
from typing import Iterable

from eth_utils import keccak
import numpy as np
import pandas as pd

POLICY_VERSION = "V1"
PAYOUT_WEI = 10**16  # 0.01 test ETH
DELAY_THRESHOLD_MINUTES = 120
PURCHASE_CUTOFF_SECONDS = 24 * 60 * 60
QUOTE_TTL_SECONDS = 15 * 60

PREPURCHASE_FEATURES = [
    "MONTH",
    "DAY",
    "DAY_OF_WEEK",
    "AIRLINE",
    "ORIGIN_AIRPORT",
    "DESTINATION_AIRPORT",
    "SCHED_DEP_HOUR",
    "SCHEDULED_TIME",
    "DISTANCE",
]

LEAKAGE_DENYLIST = {
    "DEPARTURE_TIME",
    "DEPARTURE_DELAY",
    "TAXI_OUT",
    "WHEELS_OFF",
    "ELAPSED_TIME",
    "AIR_TIME",
    "WHEELS_ON",
    "TAXI_IN",
    "ARRIVAL_TIME",
    "ARRIVAL_DELAY",
    "DIVERTED",
    "CANCELLED",
    "CANCELLATION_REASON",
    "AIR_SYSTEM_DELAY",
    "SECURITY_DELAY",
    "AIRLINE_DELAY",
    "LATE_AIRCRAFT_DELAY",
    "WEATHER_DELAY",
}

_NUMERIC_AIRPORT_RE = re.compile(r"^\d{5}$")


def is_numeric_airport_id(code: object) -> bool:
    """Return True if an airport identifier is a 5-digit numeric BTS ID (e.g. Oct 2015)."""
    if code is None or (isinstance(code, float) and np.isnan(code)):
        return False
    return bool(_NUMERIC_AIRPORT_RE.match(str(code).strip()))


def build_flight_key(
    carrier: str,
    flight_number: int | str,
    origin: str,
    destination: str,
    local_dep_date: str,
) -> str:
    """Format canonical flightKey: {CARRIER}-{NNNN}-{ORIGIN}-{DEST}-{YYYY-MM-DD}."""
    num_str = str(int(str(flight_number).strip())).zfill(4)
    return (
        f"{carrier.strip().upper()}-{num_str}-"
        f"{origin.strip().upper()}-{destination.strip().upper()}-{local_dep_date.strip()}"
    )


def flight_id_from_key(flight_key: str) -> str:
    """Return 0x-prefixed bytes32 keccak256(utf8(flightKey)), matching Solidity ethers.id."""
    return "0x" + keccak(text=flight_key).hex()


def premium_from_probability(probability: str | Decimal | float, payout_wei: int = PAYOUT_WEI, safety_loading: str = "0") -> int:
    """Exact Decimal ceiling premiumWei = max(1, ceil((1 + loading) * p * payoutWei))."""
    p = Decimal(str(probability))
    if not p.is_finite() or not Decimal("0") <= p <= Decimal("1"):
        raise ValueError(f"Probability must be within [0, 1], got {probability}")
    loading = Decimal(str(safety_loading))
    if not loading.is_finite() or loading < 0:
        raise ValueError("Loading must be finite and nonnegative")
    raw = ((1 + loading) * p * Decimal(payout_wei)).to_integral_value(rounding=ROUND_CEILING)
    return max(1, int(raw))


def compute_policy_v1_label(
    cancelled: pd.Series,
    diverted: pd.Series,
    arrival_delay: pd.Series,
    threshold_minutes: int = DELAY_THRESHOLD_MINUTES,
) -> pd.Series:
    """Assign Policy V1 binary payout label y in {0.0, 1.0, NaN}.

    Precedence (docs/insurance-policy-v1.md §4 & Week 4 Step 2):
      1. CANCELLED == 1 -> 1.0 (even if DIVERTED == 1)
      2. DIVERTED == 1 (non-cancelled) -> 0.0
      3. ARRIVAL_DELAY valid: 1.0 iff ARRIVAL_DELAY >= threshold_minutes, else 0.0
      4. Missing / non-finite outcome or delay -> NaN (excluded from binary evaluation)
    """
    c = pd.to_numeric(cancelled, errors="coerce")
    d = pd.to_numeric(diverted, errors="coerce")
    arr = pd.to_numeric(arrival_delay, errors="coerce")

    y = pd.Series(np.nan, index=cancelled.index, dtype="float64")
    is_cancelled = c == 1
    is_diverted = (c == 0) & (d == 1)
    has_arr = (c == 0) & (d == 0) & np.isfinite(arr)

    y.loc[is_cancelled] = 1.0
    y.loc[is_diverted] = 0.0
    y.loc[has_arr] = (arr.loc[has_arr] >= float(threshold_minutes)).astype("float64")
    return y


def assert_no_leakage_columns(columns: Iterable[str]) -> None:
    """Fail immediately if any post-outcome leakage column enters model predictors."""
    overlap = sorted(set(columns) & LEAKAGE_DENYLIST)
    if overlap:
        raise ValueError(f"Forbidden post-outcome leakage columns present: {overlap}")
