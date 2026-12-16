// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ANTsFlightInsurance} from "../ANTsFlightInsurance.sol";

/// @notice Experimental B2 control with the same fixed benefit and thresholds as B3.
contract ANTsFlightInsuranceB2Multi is ANTsFlightInsurance {
    bytes32 private constant TERMS_HASH = keccak256("B3-multi-threshold");
    bool private immutable _derivePayout;

    constructor(address signer, address oracle, bool derivePayout)
        ANTsFlightInsurance(signer, oracle)
    {
        _derivePayout = derivePayout;
    }

    function _validPolicyTerms(Quote calldata quote) internal pure override returns (bool) {
        uint16 threshold = quote.delayThresholdMinutes;
        return keccak256(bytes(quote.policyVersion)) == TERMS_HASH &&
            (threshold == 60 || threshold == DELAY_THRESHOLD_MINUTES || threshold == 180);
    }

    function _storedThreshold(uint16 threshold) internal pure override returns (uint16) {
        return threshold;
    }

    function _storesPayout() internal view override returns (bool) {
        return !_derivePayout;
    }

    function settlePolicy(uint256 policyId) external override {
        Policy storage policy = _activePolicy(policyId);
        int32 qualifyingDelay = _qualifyingDelay(_flights[policy.flightId]);
        _settlePolicy(policyId, policy, qualifyingDelay >= int32(uint32(policy.storedThreshold)));
    }

    function settlePolicies(bytes32 flightId, uint256[] calldata policyIds) external override {
        uint256 count = policyIds.length;
        if (count == 0 || count > 10) revert InvalidSettlementBatchSize();
        int32 qualifyingDelay = _qualifyingDelay(_flights[flightId]);
        for (uint256 i = 0; i < count; ++i) {
            uint256 policyId = policyIds[i];
            Policy storage policy = _activePolicy(policyId);
            if (policy.flightId != flightId) revert SettlementFlightMismatch();
            _settlePolicy(policyId, policy, qualifyingDelay >= int32(uint32(policy.storedThreshold)));
        }
    }

    function _qualifyingDelay(Flight storage flight) private view returns (int32) {
        if (flight.resultKind == FlightResultKind.None) revert NoResult();
        if (flight.resultKind == FlightResultKind.Cancelled) return type(int32).max;
        if (flight.resultKind == FlightResultKind.Arrived) return flight.arrivalDelayMinutes;
        return type(int32).min;
    }
}
