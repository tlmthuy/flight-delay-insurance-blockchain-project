// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title ANTsFlightInsurance
 * @notice Parametric flight delay and cancellation insurance implementing Policy V1
 *         and the shared/integration-v1.md interface for IS355 Group Q4H648 (ANTs).
 * @dev Inspired architecturally by FlySure (MIT) for Solidity/Hardhat EVM policy pools,
 *      implemented with OpenZeppelin v5 EIP-712 quote verification, strict reserve
 *      solvency accounting, role-separated mock/authorized oracle reporting, and pull-payment claims.
 */
contract ANTsFlightInsurance is Ownable, ReentrancyGuard, EIP712 {
    enum PolicyStatus {
        None,
        Active,
        Claimable,
        Paid,
        Closed
    }

    enum FlightResultKind {
        None,
        Arrived,
        Cancelled,
        Diverted
    }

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

    struct Flight {
        bool registered;
        uint64 scheduledDepartureUtc;
        uint64 scheduledArrivalUtc;
        FlightResultKind resultKind;
        int32 arrivalDelayMinutes;
        uint64 resultRecordedAt;
    }

    struct Policy {
        address buyer;
        bytes32 flightId;
        uint256 premiumWei;
        uint256 payoutWei;
        uint64 purchasedAt;
        PolicyStatus status;
    }

    uint256 public constant PAYOUT_WEI = 1e16; // 0.01 test ETH
    uint16 public constant DELAY_THRESHOLD_MINUTES = 120;
    uint64 public constant PURCHASE_CUTOFF_SECONDS = 86_400; // 24 hours
    uint64 public constant MAX_QUOTE_TTL_SECONDS = 900; // 15 minutes
    string public constant POLICY_VERSION = "V1";

    bytes32 private constant POLICY_VERSION_HASH = keccak256(bytes("V1"));
    bytes32 public constant QUOTE_TYPEHASH = keccak256(
        "Quote(address buyer,bytes32 flightId,uint64 scheduledDepartureUtc,uint256 premiumWei,uint256 payoutWei,uint16 delayThresholdMinutes,uint64 purchaseDeadlineUtc,uint64 issuedAtUtc,uint64 expiresAtUtc,bytes32 nonce,string policyVersion,string modelVersion)"
    );

    address public quoteSigner;
    bool public paused;
    uint256 public nextPolicyId = 1;
    uint256 public totalReserved;
    uint256 public totalOwed;

    mapping(address => bool) public oracles;
    mapping(bytes32 => Flight) private _flights;
    mapping(uint256 => Policy) private _policies;
    mapping(address => mapping(bytes32 => uint256)) public policyIdOf;
    mapping(bytes32 => bool) public usedNonces;

    event FlightRegistered(bytes32 indexed flightId, uint64 scheduledDepartureUtc, uint64 scheduledArrivalUtc);
    event PolicyPurchased(
        uint256 indexed policyId,
        address indexed buyer,
        bytes32 indexed flightId,
        uint256 premiumWei,
        uint256 payoutWei,
        bytes32 nonce
    );
    event FlightResultRecorded(
        bytes32 indexed flightId,
        FlightResultKind kind,
        int32 arrivalDelayMinutes,
        address oracle
    );
    event PolicySettled(uint256 indexed policyId, PolicyStatus status, uint256 amountOwedWei);
    event PayoutWithdrawn(uint256 indexed policyId, address indexed to, uint256 amountWei);
    event PoolFunded(address indexed from, uint256 amountWei);
    event SurplusWithdrawn(address indexed to, uint256 amountWei);
    event RoleUpdated(address indexed account, string role, bool enabled);
    event PausedStateChanged(bool paused);

    error InvalidSignature();
    error WrongBuyer();
    error QuoteExpired();
    error PurchaseClosed();
    error FlightFinalized();
    error FlightNotRegistered();
    error DepartureMismatch();
    error NonceUsed();
    error WrongPremium();
    error InvalidTerms();
    error AlreadyInsured();
    error InsufficientReserve();
    error NoResult();
    error PolicyNotActive();
    error NotPolicyOwner();
    error NotClaimable();
    error TransferFailed();
    error NotOracle();
    error ResultAlreadyRecorded();
    error ResultConflict();
    error ResultTooEarly();
    error ExceedsSurplus();
    error ContractPaused();
    error ZeroAmount();
    error ZeroAddress();
    error FlightAlreadyRegistered();
    error InvalidFlightSchedule();
    error InvalidResultKind();
    error PolicyNotFound();

    constructor(
        address initialQuoteSigner,
        address initialOracle
    ) Ownable(msg.sender) EIP712("ANTsFlightInsurance", "1") {
        if (initialQuoteSigner == address(0) || initialOracle == address(0)) {
            revert ZeroAddress();
        }
        quoteSigner = initialQuoteSigner;
        oracles[initialOracle] = true;
        emit RoleUpdated(initialQuoteSigner, "QUOTE_SIGNER", true);
        emit RoleUpdated(initialOracle, "ORACLE", true);
    }

    receive() external payable {
        if (msg.value == 0) revert ZeroAmount();
        emit PoolFunded(msg.sender, msg.value);
    }

    function fund() external payable {
        if (msg.value == 0) revert ZeroAmount();
        emit PoolFunded(msg.sender, msg.value);
    }

    function setQuoteSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert ZeroAddress();
        quoteSigner = newSigner;
        emit RoleUpdated(newSigner, "QUOTE_SIGNER", true);
    }

    function setOracle(address account, bool enabled) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        oracles[account] = enabled;
        emit RoleUpdated(account, "ORACLE", enabled);
    }

    function setPaused(bool isPaused) external onlyOwner {
        paused = isPaused;
        emit PausedStateChanged(isPaused);
    }

    function registerFlight(
        bytes32 flightId,
        uint64 scheduledDepartureUtc,
        uint64 scheduledArrivalUtc
    ) external onlyOwner {
        if (flightId == bytes32(0)) revert InvalidFlightSchedule();
        if (_flights[flightId].registered) revert FlightAlreadyRegistered();
        if (scheduledDepartureUtc <= PURCHASE_CUTOFF_SECONDS || scheduledArrivalUtc < scheduledDepartureUtc) {
            revert InvalidFlightSchedule();
        }

        _flights[flightId] = Flight({
            registered: true,
            scheduledDepartureUtc: scheduledDepartureUtc,
            scheduledArrivalUtc: scheduledArrivalUtc,
            resultKind: FlightResultKind.None,
            arrivalDelayMinutes: 0,
            resultRecordedAt: 0
        });

        emit FlightRegistered(flightId, scheduledDepartureUtc, scheduledArrivalUtc);
    }

    function buyPolicy(Quote calldata q, bytes calldata signature) external payable returns (uint256 policyId) {
        if (paused) revert ContractPaused();
        if (msg.sender != q.buyer) revert WrongBuyer();
        if (
            q.premiumWei == 0 ||
            q.payoutWei != PAYOUT_WEI ||
            q.delayThresholdMinutes != DELAY_THRESHOLD_MINUTES ||
            keccak256(bytes(q.policyVersion)) != POLICY_VERSION_HASH
        ) {
            revert InvalidTerms();
        }

        Flight storage f = _flights[q.flightId];
        if (!f.registered) revert FlightNotRegistered();
        if (q.scheduledDepartureUtc != f.scheduledDepartureUtc) revert DepartureMismatch();
        if (f.resultKind != FlightResultKind.None) revert FlightFinalized();

        uint64 expectedDeadline = f.scheduledDepartureUtc - PURCHASE_CUTOFF_SECONDS;
        if (
            q.purchaseDeadlineUtc != expectedDeadline ||
            q.expiresAtUtc > q.purchaseDeadlineUtc ||
            q.expiresAtUtc <= q.issuedAtUtc ||
            q.expiresAtUtc - q.issuedAtUtc > MAX_QUOTE_TTL_SECONDS
        ) {
            revert InvalidTerms();
        }

        if (block.timestamp >= q.purchaseDeadlineUtc) revert PurchaseClosed();
        if (block.timestamp >= q.expiresAtUtc) revert QuoteExpired();
        if (usedNonces[q.nonce]) revert NonceUsed();
        if (policyIdOf[q.buyer][q.flightId] != 0) revert AlreadyInsured();
        if (msg.value != q.premiumWei) revert WrongPremium();

        bytes32 digest = _hashQuote(q);
        address recovered = ECDSA.recover(digest, signature);
        if (recovered != quoteSigner) revert InvalidSignature();

        if (address(this).balance < totalReserved + totalOwed + q.payoutWei) {
            revert InsufficientReserve();
        }

        usedNonces[q.nonce] = true;
        policyId = nextPolicyId++;
        policyIdOf[q.buyer][q.flightId] = policyId;
        totalReserved += q.payoutWei;

        _policies[policyId] = Policy({
            buyer: q.buyer,
            flightId: q.flightId,
            premiumWei: q.premiumWei,
            payoutWei: q.payoutWei,
            purchasedAt: uint64(block.timestamp),
            status: PolicyStatus.Active
        });

        emit PolicyPurchased(policyId, q.buyer, q.flightId, q.premiumWei, q.payoutWei, q.nonce);
    }

    function recordResult(bytes32 flightId, FlightResultKind kind, int32 arrivalDelayMinutes) external {
        if (!oracles[msg.sender]) revert NotOracle();
        Flight storage f = _flights[flightId];
        if (!f.registered) revert FlightNotRegistered();
        if (kind == FlightResultKind.None) revert InvalidResultKind();

        int32 normalizedDelay = kind == FlightResultKind.Arrived ? arrivalDelayMinutes : int32(0);

        if (f.resultKind != FlightResultKind.None) {
            if (f.resultKind != kind || f.arrivalDelayMinutes != normalizedDelay) {
                revert ResultConflict();
            }
            revert ResultAlreadyRecorded();
        }

        if (
            (kind == FlightResultKind.Arrived || kind == FlightResultKind.Diverted) &&
            block.timestamp < f.scheduledDepartureUtc
        ) {
            revert ResultTooEarly();
        }

        f.resultKind = kind;
        f.arrivalDelayMinutes = normalizedDelay;
        f.resultRecordedAt = uint64(block.timestamp);

        emit FlightResultRecorded(flightId, kind, normalizedDelay, msg.sender);
    }

    function settlePolicy(uint256 policyId) external {
        Policy storage p = _policies[policyId];
        if (p.buyer == address(0)) revert PolicyNotFound();
        if (p.status != PolicyStatus.Active) revert PolicyNotActive();

        Flight storage f = _flights[p.flightId];
        if (f.resultKind == FlightResultKind.None) revert NoResult();

        bool eligible = (f.resultKind == FlightResultKind.Cancelled) ||
            (f.resultKind == FlightResultKind.Arrived &&
                f.arrivalDelayMinutes >= int32(uint32(DELAY_THRESHOLD_MINUTES)));

        totalReserved -= p.payoutWei;

        if (eligible) {
            p.status = PolicyStatus.Claimable;
            totalOwed += p.payoutWei;
            emit PolicySettled(policyId, PolicyStatus.Claimable, p.payoutWei);
        } else {
            p.status = PolicyStatus.Closed;
            emit PolicySettled(policyId, PolicyStatus.Closed, 0);
        }
    }

    function withdrawPayout(uint256 policyId) external nonReentrant {
        Policy storage p = _policies[policyId];
        if (p.buyer == address(0)) revert PolicyNotFound();
        if (msg.sender != p.buyer) revert NotPolicyOwner();
        if (p.status != PolicyStatus.Claimable) revert NotClaimable();

        p.status = PolicyStatus.Paid;
        totalOwed -= p.payoutWei;

        emit PayoutWithdrawn(policyId, p.buyer, p.payoutWei);

        (bool ok, ) = payable(p.buyer).call{value: p.payoutWei}("");
        if (!ok) revert TransferFailed();
    }

    function withdrawSurplus(uint256 amount, address payable to) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (amount > availableSurplus()) revert ExceedsSurplus();

        emit SurplusWithdrawn(to, amount);

        (bool ok, ) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function availableSurplus() public view returns (uint256) {
        uint256 liabilities = totalReserved + totalOwed;
        if (address(this).balance <= liabilities) return 0;
        return address(this).balance - liabilities;
    }

    function getPolicy(
        uint256 policyId
    )
        external
        view
        returns (
            address buyer,
            bytes32 flightId,
            uint256 premiumWei,
            uint256 payoutWei,
            uint64 purchasedAt,
            PolicyStatus status
        )
    {
        Policy storage p = _policies[policyId];
        return (p.buyer, p.flightId, p.premiumWei, p.payoutWei, p.purchasedAt, p.status);
    }

    function getFlight(
        bytes32 flightId
    )
        external
        view
        returns (
            bool registered,
            uint64 scheduledDepartureUtc,
            uint64 scheduledArrivalUtc,
            FlightResultKind resultKind,
            int32 arrivalDelayMinutes,
            uint64 resultRecordedAt
        )
    {
        Flight storage f = _flights[flightId];
        return (
            f.registered,
            f.scheduledDepartureUtc,
            f.scheduledArrivalUtc,
            f.resultKind,
            f.arrivalDelayMinutes,
            f.resultRecordedAt
        );
    }

    function hashQuote(Quote calldata q) external view returns (bytes32) {
        return _hashQuote(q);
    }

    function _hashQuote(Quote calldata q) internal view returns (bytes32) {
        // Split static 32-byte ABI words into two blocks so B0 (optimizer off) stays within EVM stack limits.
        bytes memory part1 = abi.encode(
            QUOTE_TYPEHASH,
            q.buyer,
            q.flightId,
            q.scheduledDepartureUtc,
            q.premiumWei,
            q.payoutWei,
            q.delayThresholdMinutes
        );
        bytes memory part2 = abi.encode(
            q.purchaseDeadlineUtc,
            q.issuedAtUtc,
            q.expiresAtUtc,
            q.nonce,
            keccak256(bytes(q.policyVersion)),
            keccak256(bytes(q.modelVersion))
        );
        return _hashTypedDataV4(keccak256(bytes.concat(part1, part2)));
    }
}
