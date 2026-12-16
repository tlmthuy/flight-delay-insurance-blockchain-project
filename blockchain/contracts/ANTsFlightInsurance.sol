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
        uint16 packedPolicyCount;
    }

    struct Policy {
        address buyer;
        bytes32 flightId;
        uint256 premiumWei;
        uint256 payoutWei;
        uint64 purchasedAt;
        PolicyStatus status;
        uint16 storedThreshold;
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
    mapping(bytes32 => Flight) internal _flights;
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
    error InvalidSettlementBatchSize();
    error SettlementFlightMismatch();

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
            resultRecordedAt: 0,
            packedPolicyCount: 0
        });

        emit FlightRegistered(flightId, scheduledDepartureUtc, scheduledArrivalUtc);
    }

    function buyPolicy(Quote calldata q, bytes calldata signature) external payable returns (uint256 policyId) {
        if (paused) revert ContractPaused();
        if (msg.sender != q.buyer) revert WrongBuyer();
        if (
            q.premiumWei == 0 ||
            q.payoutWei != PAYOUT_WEI ||
            !_validPolicyTerms(q)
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
        if (block.timestamp < q.issuedAtUtc) revert InvalidTerms();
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

        Policy storage policy = _policies[policyId];
        policy.buyer = q.buyer;
        policy.flightId = q.flightId;
        policy.premiumWei = q.premiumWei;
        if (_storesPayout()) policy.payoutWei = q.payoutWei;
        policy.purchasedAt = uint64(block.timestamp);
        policy.status = PolicyStatus.Active;
        policy.storedThreshold = _storedThreshold(q.delayThresholdMinutes);

        _afterPurchase(q, f);
        emit PolicyPurchased(policyId, q.buyer, q.flightId, q.premiumWei, q.payoutWei, q.nonce);
    }

    function _validPolicyTerms(Quote calldata quote) internal view virtual returns (bool) {
        return quote.delayThresholdMinutes == DELAY_THRESHOLD_MINUTES &&
            keccak256(bytes(quote.policyVersion)) == POLICY_VERSION_HASH;
    }

    function _storedThreshold(uint16) internal pure virtual returns (uint16) {
        return 0;
    }

    function _storesPayout() internal view virtual returns (bool) {
        return true;
    }

    function _policyPayout(Policy storage policy) private view returns (uint256) {
        return _storesPayout() ? policy.payoutWei : PAYOUT_WEI;
    }

    function _afterPurchase(Quote calldata, Flight storage) internal virtual {}

    function _afterResult(bytes32, Flight storage) internal virtual {}

    function _policyStatus(Policy storage policy) internal view virtual returns (PolicyStatus) {
        return policy.status;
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

        _afterResult(flightId, f);
        emit FlightResultRecorded(flightId, kind, normalizedDelay, msg.sender);
    }

    function settlePolicy(uint256 policyId) external virtual {
        Policy storage p = _activePolicy(policyId);
        _settlePolicy(policyId, p, _paysOut(_flights[p.flightId]));
    }

    function settlePolicies(bytes32 flightId, uint256[] calldata policyIds) external virtual {
        uint256 count = policyIds.length;
        if (count == 0 || count > 10) revert InvalidSettlementBatchSize();
        bool eligible = _paysOut(_flights[flightId]);
        for (uint256 i = 0; i < count; ++i) {
            uint256 policyId = policyIds[i];
            Policy storage p = _activePolicy(policyId);
            if (p.flightId != flightId) revert SettlementFlightMismatch();
            _settlePolicy(policyId, p, eligible);
        }
    }

    function _activePolicy(uint256 policyId) internal view returns (Policy storage p) {
        p = _policies[policyId];
        if (p.buyer == address(0)) revert PolicyNotFound();
        if (p.status != PolicyStatus.Active) revert PolicyNotActive();
    }

    function _paysOut(Flight storage f) private view returns (bool) {
        if (f.resultKind == FlightResultKind.None) revert NoResult();
        return (f.resultKind == FlightResultKind.Cancelled) ||
            (f.resultKind == FlightResultKind.Arrived &&
                f.arrivalDelayMinutes >= int32(uint32(DELAY_THRESHOLD_MINUTES)));
    }

    function _settlePolicy(uint256 policyId, Policy storage p, bool eligible) internal {
        uint256 payout = _policyPayout(p);
        totalReserved -= payout;

        if (eligible) {
            p.status = PolicyStatus.Claimable;
            totalOwed += payout;
            emit PolicySettled(policyId, PolicyStatus.Claimable, payout);
        } else {
            p.status = PolicyStatus.Closed;
            emit PolicySettled(policyId, PolicyStatus.Closed, 0);
        }
    }

    function withdrawPayout(uint256 policyId) external nonReentrant {
        Policy storage p = _policies[policyId];
        if (p.buyer == address(0)) revert PolicyNotFound();
        if (msg.sender != p.buyer) revert NotPolicyOwner();
        if (_policyStatus(p) != PolicyStatus.Claimable) revert NotClaimable();

        p.status = PolicyStatus.Paid;
        uint256 payout = _policyPayout(p);
        totalOwed -= payout;

        emit PayoutWithdrawn(policyId, p.buyer, payout);

        (bool ok, ) = payable(p.buyer).call{value: payout}("");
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
        uint256 payout = p.buyer == address(0) ? 0 : _policyPayout(p);
        return (p.buyer, p.flightId, p.premiumWei, payout, p.purchasedAt, _policyStatus(p));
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
