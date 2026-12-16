// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ANTsFlightInsurance} from "../ANTsFlightInsurance.sol";
import {ANTsFlightInsuranceB3} from "./ANTsFlightInsuranceB3.sol";

/// @notice Control for optimizing storage of the fixed payout independently of B3.
contract ANTsFlightInsuranceB2FixedPayout is ANTsFlightInsurance {
    constructor(address signer, address oracle) ANTsFlightInsurance(signer, oracle) {}

    function _storesPayout() internal pure override returns (bool) {
        return false;
    }
}

/// @notice Local experiment for packing policy counts into the existing flight slot.
contract ANTsFlightInsuranceB3Packed is ANTsFlightInsuranceB3 {
    bool private immutable _derivePayout;
    mapping(bytes32 => mapping(uint16 => uint256)) internal _overflowReserve;

    constructor(address signer, address oracle, bool enableMultipleThresholds, bool derivePayout)
        ANTsFlightInsuranceB3(signer, oracle, enableMultipleThresholds)
    {
        _derivePayout = derivePayout;
    }

    function _storesPayout() internal view override returns (bool) {
        return !_derivePayout;
    }

    function _afterPurchase(Quote calldata quote, Flight storage flight) internal virtual override {
        uint16 threshold = quote.delayThresholdMinutes;
        (uint16 shift, uint16 limit) = _counterLayout(threshold);
        uint16 count = (flight.packedPolicyCount >> shift) & limit;
        if (count == limit) {
            _overflowReserve[quote.flightId][threshold] += quote.payoutWei;
        } else {
            flight.packedPolicyCount += uint16(1) << shift;
        }
    }

    function _reserveAt(bytes32 flightId, Flight storage flight, uint16 threshold)
        internal view override returns (uint256)
    {
        (uint16 shift, uint16 limit) = _counterLayout(threshold);
        uint16 count = (flight.packedPolicyCount >> shift) & limit;
        uint256 reserve = uint256(count) * PAYOUT_WEI;
        if (count == limit) reserve += _overflowReserve[flightId][threshold];
        return reserve;
    }

    function _counterLayout(uint16 threshold) private view returns (uint16 shift, uint16 limit) {
        if (!multipleThresholds) return (0, type(uint16).max);
        // Three five-bit lanes for the experimental thresholds 60, 120 and 180.
        return (5 * (threshold / 60 - 1), 31);
    }
}

/// @notice B3 with fixed masks for the three experimental threshold counters.
contract ANTsFlightInsuranceB3A is ANTsFlightInsuranceB3Packed {
    constructor(address signer, address oracle) ANTsFlightInsuranceB3Packed(signer, oracle, true, true) {}

    function _afterPurchase(Quote calldata quote, Flight storage flight) internal override {
        uint16 threshold = quote.delayThresholdMinutes;
        // The inherited term validation accepts only 60, 120 and 180.
        uint16 increment = threshold == 60 ? 1 : threshold == 120 ? 32 : 1024;
        uint16 mask = 31 * increment;
        uint16 counters = flight.packedPolicyCount;
        if ((counters & mask) == mask) {
            _overflowReserve[quote.flightId][threshold] += PAYOUT_WEI;
        } else {
            // A non-full five-bit counter cannot carry into the adjacent group.
            unchecked { flight.packedPolicyCount = counters + increment; }
        }
    }
}
