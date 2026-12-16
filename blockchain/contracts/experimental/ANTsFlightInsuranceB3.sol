// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ANTsFlightInsurance} from "../ANTsFlightInsurance.sol";

/// @notice Local experiment. The additional thresholds are experimental terms.
contract ANTsFlightInsuranceB3 is ANTsFlightInsurance {
    uint16 private constant LOWER_THRESHOLD = 60;
    uint16 private constant UPPER_THRESHOLD = 180;
    string public constant EXPERIMENTAL_POLICY_VERSION = "B3-multi-threshold";

    bool public immutable multipleThresholds;
    mapping(bytes32 => mapping(uint16 => uint256)) private _reservedByThreshold;

    event FlightReserveResolved(bytes32 indexed flightId, uint256 owedWei, uint256 releasedWei);
    error SettlementOccursAtFlightResolution();

    constructor(address signer, address oracle, bool enableMultipleThresholds)
        ANTsFlightInsurance(signer, oracle)
    {
        multipleThresholds = enableMultipleThresholds;
    }

    function settlePolicy(uint256) external pure override {
        revert SettlementOccursAtFlightResolution();
    }

    function settlePolicies(bytes32, uint256[] calldata) external pure override {
        revert SettlementOccursAtFlightResolution();
    }

    function _validPolicyTerms(Quote calldata quote) internal view override returns (bool) {
        if (!multipleThresholds) return super._validPolicyTerms(quote);
        uint16 threshold = quote.delayThresholdMinutes;
        return keccak256(bytes(quote.policyVersion)) == keccak256(bytes(EXPERIMENTAL_POLICY_VERSION)) &&
            (threshold == LOWER_THRESHOLD || threshold == DELAY_THRESHOLD_MINUTES || threshold == UPPER_THRESHOLD);
    }

    function _storedThreshold(uint16 threshold) internal pure override returns (uint16) {
        return threshold;
    }

    function _afterPurchase(Quote calldata quote, Flight storage) internal virtual override {
        _reservedByThreshold[quote.flightId][quote.delayThresholdMinutes] += quote.payoutWei;
    }

    function _reserveAt(bytes32 flightId, Flight storage, uint16 threshold)
        internal view virtual returns (uint256)
    {
        return _reservedByThreshold[flightId][threshold];
    }

    function _afterResult(bytes32 flightId, Flight storage flight) internal override {
        uint256 reserved = _reserveAt(flightId, flight, DELAY_THRESHOLD_MINUTES);
        uint256 owed = _eligible(flight, DELAY_THRESHOLD_MINUTES) ? reserved : 0;
        if (multipleThresholds) {
            uint256 lower = _reserveAt(flightId, flight, LOWER_THRESHOLD);
            uint256 upper = _reserveAt(flightId, flight, UPPER_THRESHOLD);
            reserved += lower + upper;
            if (_eligible(flight, LOWER_THRESHOLD)) owed += lower;
            if (_eligible(flight, UPPER_THRESHOLD)) owed += upper;
        }

        // The finalized result prevents further purchases or a second resolution.
        // Keep the bucket totals as a snapshot of the exposure at resolution.
        totalReserved -= reserved;
        if (owed != 0) totalOwed += owed;
        emit FlightReserveResolved(flightId, owed, reserved - owed);
    }

    function _policyStatus(Policy storage policy) internal view override returns (PolicyStatus) {
        if (policy.status != PolicyStatus.Active) return policy.status;
        Flight storage flight = _flights[policy.flightId];
        if (flight.resultKind == FlightResultKind.None) return PolicyStatus.Active;
        return _eligible(flight, policy.storedThreshold) ? PolicyStatus.Claimable : PolicyStatus.Closed;
    }

    function _eligible(Flight storage flight, uint16 threshold) private view returns (bool) {
        return flight.resultKind == FlightResultKind.Cancelled ||
            (flight.resultKind == FlightResultKind.Arrived && flight.arrivalDelayMinutes >= int32(uint32(threshold)));
    }
}
