"""Chronological pool solvency backtest for Policy V1 under varying safety loadings."""
from __future__ import annotations

from decimal import Decimal, ROUND_CEILING
from typing import Dict, Iterable, List

import numpy as np
import pandas as pd


def simulate_pool_solvency(
    probs: np.ndarray,
    outcomes: np.ndarray,
    initial_capital_eth: float = 5.0,
    payout_eth: float = 0.01,
    safety_loadings: Iterable[float] = (0.0, 0.10, 0.20, 0.30, 0.50),
    max_policies: int | None = None,
    batch_size: int = 200,
) -> pd.DataFrame:
    """Replay chronological test policies through Policy V1 reserve accounting.

    Models batches of concurrent flights (batch_size policies active simultaneously before settlement)
    so concentrated claim shocks accurately stress-test pool solvency and reserve rejections.
    """
    p_arr = np.clip(np.asarray(probs, dtype=float), 0.0, 1.0)
    y_arr = np.asarray(outcomes, dtype=int)
    if max_policies is not None and len(p_arr) > max_policies:
        p_arr = p_arr[:max_policies]
        y_arr = y_arr[:max_policies]

    payout_wei = int(round(payout_eth * 10**18))
    init_wei = int(round(initial_capital_eth * 10**18))
    rows: List[Dict[str, float | int | bool]] = []

    for lam in safety_loadings:
        balance = init_wei
        min_balance = init_wei
        total_premiums = 0
        total_payouts = 0
        accepted = 0
        rejected = 0
        ruin_events = 0

        for start in range(0, len(p_arr), batch_size):
            end = min(start + batch_size, len(p_arr))
            reserved = 0
            batch_outcomes = []
            for i in range(start, end):
                prem_float = Decimal(str(p_arr[i])) * Decimal(str(1.0 + lam)) * Decimal(payout_wei)
                prem = max(1, int(prem_float.to_integral_value(rounding=ROUND_CEILING)))
                # Enforce Policy V1 reserve invariant: balance + prem >= reserved + payout_wei
                if balance + prem >= reserved + payout_wei:
                    balance += prem
                    reserved += payout_wei
                    total_premiums += prem
                    accepted += 1
                    batch_outcomes.append(int(y_arr[i]))
                else:
                    rejected += 1
                    ruin_events += 1

            claims_due = sum(batch_outcomes) * payout_wei
            balance -= claims_due
            total_payouts += claims_due
            if balance < min_balance:
                min_balance = balance

        loss_ratio = (total_payouts / total_premiums) if total_premiums > 0 else np.nan
        rows.append(
            {
                "safety_loading": float(lam),
                "initial_capital_eth": float(initial_capital_eth),
                "n_offered": int(len(p_arr)),
                "n_accepted": int(accepted),
                "n_rejected_low_reserve": int(rejected),
                "total_premiums_eth": float(total_premiums / 10**18),
                "total_payouts_eth": float(total_payouts / 10**18),
                "ending_balance_eth": float(balance / 10**18),
                "min_balance_eth": float(min_balance / 10**18),
                "loss_ratio": float(loss_ratio),
                "reserve_exhaustion_rate": float(rejected / max(1, len(p_arr))),
                "pool_depleted": bool(min_balance <= payout_wei),
            }
        )

    return pd.DataFrame(rows)
