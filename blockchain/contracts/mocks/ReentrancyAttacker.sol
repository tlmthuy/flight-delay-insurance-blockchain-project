// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IANTsFlightInsurance {
    struct Quote {
        address buyer;
        bytes32 flightId;
        uint64 scheduledDepartureUtc;
        uint256 premiumWei;
        uint256 payoutWei;
        uint16 delayThresholdMinutes;
        uint64 purchaseDeadlineUtc;
        uint64 issuedAtUtc;
        uint64 expiresAtUtc;
        bytes32 nonce;
        string policyVersion;
        string modelVersion;
    }

    function buyPolicy(Quote calldata q, bytes calldata signature) external payable returns (uint256);
    function withdrawPayout(uint256 policyId) external;
}

/**
 * @title ReentrancyAttacker
 * @notice Test-only adversarial buyer contract used to verify reentrancy protection in T4-05.
 */
contract ReentrancyAttacker {
    IANTsFlightInsurance public immutable target;
    uint256 public targetPolicyId;
    uint256 public reentryAttempts;
    bool public lastReentrySucceeded;

    constructor(address targetAddress) {
        target = IANTsFlightInsurance(targetAddress);
    }

    function buy(IANTsFlightInsurance.Quote calldata q, bytes calldata signature) external payable returns (uint256) {
        targetPolicyId = target.buyPolicy{value: msg.value}(q, signature);
        return targetPolicyId;
    }

    function attackWithdraw() external {
        target.withdrawPayout(targetPolicyId);
    }

    receive() external payable {
        if (reentryAttempts == 0) {
            reentryAttempts += 1;
            try target.withdrawPayout(targetPolicyId) {
                lastReentrySucceeded = true;
            } catch {
                lastReentrySucceeded = false;
            }
        }
    }
}
