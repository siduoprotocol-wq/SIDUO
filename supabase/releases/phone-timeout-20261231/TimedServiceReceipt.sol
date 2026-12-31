// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// @notice Closed prototype for a future escrow route. Does not custody or transfer any token.
/// The immutable escrow must validate real payment, buyer-agreed terms, seller proof, buyer-visible
/// notice and disputes before invoking this module. It must call consumeTimeout atomically with
/// real settlement; reverting settlement reverts the consumption. Never retrofit into old orders.
contract TimedServiceReceipt {
    enum State { None, AwaitingService, Waiting, Held, ManualReceived, Closed, TimeoutConsumed }
    uint64 public constant MIN_WINDOW = 24 hours;
    uint64 public constant MAX_WINDOW = 7 days;
    address public immutable escrow;
    struct Receipt {
        address buyer;
        address seller;
        uint64 window;
        uint64 due;
        State state;
        bytes32 termsCommitment;
        bytes32 paymentProof;
        bytes32 deliveryDigest;
        bytes32 noticeDigest;
    }
    mapping(bytes32 => Receipt) public orders;
    error Unauthorized();
    error Invalid();
    error WrongState();
    error NotDue();
    event Registered(bytes32 indexed key, address indexed buyer, address indexed seller, uint64 window, bytes32 termsCommitment);
    event ServicePosted(bytes32 indexed key, bytes32 deliveryDigest, bytes32 noticeDigest, uint64 due);
    event DisputeHold(bytes32 indexed key, address indexed actor);
    event BuyerConfirmed(bytes32 indexed key, bytes32 deliveryDigest);
    event Closed(bytes32 indexed key);
    event TimeoutAccepted(bytes32 indexed key, bytes32 deliveryDigest, bytes32 timeoutProof, uint64 due);

    constructor(address escrow_) {
        if (escrow_ == address(0) || escrow_.code.length == 0) revert Invalid();
        escrow = escrow_;
    }
    modifier onlyEscrow() { if (msg.sender != escrow) revert Unauthorized(); _; }

    /// @dev Only after actual payment and explicit acceptance of the timeout terms for this order.
    function register(bytes32 key, address buyer, address seller, uint64 window, bytes32 termsCommitment, bytes32 paymentProof) external onlyEscrow {
        if (key == 0 || buyer == address(0) || seller == address(0) || buyer == seller || termsCommitment == 0 || paymentProof == 0 || window < MIN_WINDOW || window > MAX_WINDOW) revert Invalid();
        if (orders[key].state != State.None) revert WrongState();
        orders[key] = Receipt(buyer, seller, window, 0, State.AwaitingService, termsCommitment, paymentProof, 0, 0);
        emit Registered(key,buyer,seller,window,termsCommitment);
    }
    /// @dev Escrow verifies merchant success declaration and notice. The deadline uses chain time,
    /// not seller-provided timestamps. Commitments must not contain phone/account data.
    function postService(bytes32 key, bytes32 deliveryDigest, bytes32 noticeDigest) external onlyEscrow {
        Receipt storage r = orders[key];
        if (r.state != State.AwaitingService) revert WrongState();
        if (deliveryDigest == 0 || noticeDigest == 0) revert Invalid();
        r.deliveryDigest = deliveryDigest;
        r.noticeDigest = noticeDigest;
        r.due = uint64(block.timestamp) + r.window;
        r.state = State.Waiting;
        emit ServicePosted(key,deliveryDigest,noticeDigest,r.due);
    }
    /// @dev Buyer can directly protect funds, or platform escrow can relay a verified support hold.
    /// A hold never automatically clears; resolution follows a separately authorized dispute path.
    function hold(bytes32 key) external {
        Receipt storage r = orders[key];
        if (msg.sender != r.buyer && msg.sender != escrow) revert Unauthorized();
        if (r.state != State.AwaitingService && r.state != State.Waiting) revert WrongState();
        r.state = State.Held;
        emit DisputeHold(key,msg.sender);
    }
    /// @dev The escrow calls this only from its real buyer confirmation entrypoint.
    /// This is NOT the timeout path, and cannot be called for an order with an active hold.
    function recordManualReceipt(bytes32 key, bytes32 deliveryDigest) external onlyEscrow {
        Receipt storage r = orders[key];
        if (r.state != State.Waiting) revert WrongState();
        if (deliveryDigest != r.deliveryDigest) revert Invalid();
        r.state = State.ManualReceived;
        emit BuyerConfirmed(key,deliveryDigest);
    }
    /// @dev Escrow calls this after original cancellation/refund/manual final settlement.
    function close(bytes32 key) external onlyEscrow {
        Receipt storage r = orders[key];
        if (r.state == State.None || r.state == State.Closed || r.state == State.TimeoutConsumed) revert WrongState();
        r.state = State.Closed;
        emit Closed(key);
    }
    /// @dev Future escrow settlement external entrypoint must verify current proof/payment and
    /// perform transfer in the same transaction. Revert if any transfer/fee invariant fails.
    /// NEVER emit a fake buyer DeliveryAccepted event and NEVER set buyer signature fields.
    function consumeTimeout(bytes32 key) external onlyEscrow returns(bytes32 timeoutProof) {
        Receipt storage r = orders[key];
        if (r.state != State.Waiting) revert WrongState();
        if (block.timestamp < r.due) revert NotDue();
        r.state = State.TimeoutConsumed;
        timeoutProof = keccak256(abi.encode("SIDUO:PHONE:TIMEOUT:1",block.chainid,address(this),key,r.termsCommitment,r.paymentProof,r.deliveryDigest,r.noticeDigest,r.due));
        emit TimeoutAccepted(key,r.deliveryDigest,timeoutProof,r.due);
    }
}
