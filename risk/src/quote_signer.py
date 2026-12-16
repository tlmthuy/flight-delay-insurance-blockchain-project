"""Off-chain EIP-712 quote signer matching ANTsFlightInsurance.sol and shared/integration-v1.md."""
from __future__ import annotations

from decimal import Decimal
import secrets
from typing import Any, Dict

from eth_account import Account
from eth_account.messages import encode_typed_data

from .policy_v1 import (
    DELAY_THRESHOLD_MINUTES,
    PAYOUT_WEI,
    POLICY_VERSION,
    PURCHASE_CUTOFF_SECONDS,
    QUOTE_TTL_SECONDS,
    flight_id_from_key,
    premium_from_probability,
)

QUOTE_EIP712_TYPES = {
    "Quote": [
        {"name": "buyer", "type": "address"},
        {"name": "flightId", "type": "bytes32"},
        {"name": "scheduledDepartureUtc", "type": "uint64"},
        {"name": "premiumWei", "type": "uint256"},
        {"name": "payoutWei", "type": "uint256"},
        {"name": "delayThresholdMinutes", "type": "uint16"},
        {"name": "purchaseDeadlineUtc", "type": "uint64"},
        {"name": "issuedAtUtc", "type": "uint64"},
        {"name": "expiresAtUtc", "type": "uint64"},
        {"name": "nonce", "type": "bytes32"},
        {"name": "policyVersion", "type": "string"},
        {"name": "modelVersion", "type": "string"},
    ]
}


def build_signed_quote(
    private_key: str,
    buyer: str,
    flight_key: str,
    scheduled_departure_utc: int,
    probability: str,
    chain_id: int,
    verifying_contract: str,
    issued_at_utc: int,
    model_version: str = "m1-logreg-2015",
    nonce_hex: str | None = None,
    safety_loading: str = "0",
) -> Dict[str, Any]:
    """Build and EIP-712 sign a Policy V1 Quote JSON object."""
    if Decimal(safety_loading) != 0:
        raise ValueError("Policy V1 purchase quotes require zero safety loading.")
    flight_id = flight_id_from_key(flight_key)
    purchase_deadline = int(scheduled_departure_utc) - PURCHASE_CUTOFF_SECONDS
    expires_at = min(int(issued_at_utc) + QUOTE_TTL_SECONDS, purchase_deadline)
    premium_wei = premium_from_probability(probability, PAYOUT_WEI)
    nonce = nonce_hex or ("0x" + secrets.token_hex(32))

    domain = {
        "name": "ANTsFlightInsurance",
        "version": "1",
        "chainId": int(chain_id),
        "verifyingContract": verifying_contract,
    }
    message_for_signing = {
        "buyer": buyer,
        "flightId": bytes.fromhex(flight_id[2:]),
        "scheduledDepartureUtc": int(scheduled_departure_utc),
        "premiumWei": int(premium_wei),
        "payoutWei": int(PAYOUT_WEI),
        "delayThresholdMinutes": int(DELAY_THRESHOLD_MINUTES),
        "purchaseDeadlineUtc": purchase_deadline,
        "issuedAtUtc": int(issued_at_utc),
        "expiresAtUtc": expires_at,
        "nonce": bytes.fromhex(nonce[2:]),
        "policyVersion": POLICY_VERSION,
        "modelVersion": model_version,
    }
    signable = encode_typed_data(domain_data=domain, message_types=QUOTE_EIP712_TYPES, message_data=message_for_signing)
    signed = Account.sign_message(signable, private_key=private_key)
    sig_hex = "0x" + signed.signature.hex()

    return {
        "domain": domain,
        "message": {
            "buyer": buyer,
            "flightId": flight_id,
            "scheduledDepartureUtc": int(scheduled_departure_utc),
            "premiumWei": str(premium_wei),
            "payoutWei": str(PAYOUT_WEI),
            "delayThresholdMinutes": DELAY_THRESHOLD_MINUTES,
            "purchaseDeadlineUtc": purchase_deadline,
            "issuedAtUtc": int(issued_at_utc),
            "expiresAtUtc": expires_at,
            "nonce": nonce,
            "policyVersion": POLICY_VERSION,
            "modelVersion": model_version,
        },
        "display": {"flightKey": flight_key, "probability": str(probability), "safetyLoading": "0"},
        "signature": sig_hex,
    }
