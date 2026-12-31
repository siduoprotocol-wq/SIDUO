// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./TimedServiceReceipt.sol";
interface IERC20Exact {
    function balanceOf(address who) external view returns(uint256);
    function transfer(address to,uint256 amount) external returns(bool);
    function transferFrom(address from,address to,uint256 amount) external returns(bool);
}
/// @notice UNDEPLOYED isolated prototype for new phone orders ONLY.
/// No existing contract compatibility claimed, no production token addresses, no generic owner withdrawal.
/// Future audited registry must bind listing, buyer, seller, quote, order key and authenticated proof.
/// No plaintext recipient, phone number, or carrier reference on chain: salted commitments only.
contract PhoneServiceEscrowPrototype {
    enum State { None, Authorized, Paid, ServiceDeclared, NoticePosted, Held, Received, RefundAuthorized, Refunded, Settled, UnpaidClosed }
    struct Order {
        address buyer; address seller; address token;
        uint128 gross; uint128 fee;
        uint64 payUntil; uint64 window;
        State state;
        bytes32 termsCommitment; bytes32 paymentProof; bytes32 deliveryDigest; bytes32 noticeDigest;
    }
    address public immutable operator;
    address public immutable reviewer;
    address public immutable treasury;
    uint128 public immutable capRaw;
    address public immutable so;
    address public immutable usdt;
    address public immutable usdc;
    TimedServiceReceipt public receiptGate;
    mapping(bytes32=>Order) public orders;
    mapping(address=>uint256) public liabilities;
    bool private entered;
    error Unauthorized(); error BadState(); error Invalid(); error TransferMismatch();
    event Authorized(bytes32 indexed orderKey,address indexed buyer,address indexed seller,address token,uint256 gross,uint256 fee,uint64 window,bytes32 termsCommitment);
    event Paid(bytes32 indexed orderKey,bytes32 paymentProof,uint256 gross);
    event MerchantDeclared(bytes32 indexed orderKey,bytes32 deliveryDigest);
    event NoticePosted(bytes32 indexed orderKey,bytes32 noticeDigest);
    event BuyerReceived(bytes32 indexed orderKey,bytes32 deliveryDigest);
    event OrderHeld(bytes32 indexed orderKey,address indexed actor);
    event RefundAuthorized(bytes32 indexed orderKey);
    event Refunded(bytes32 indexed orderKey,address indexed buyer,uint256 amount);
    event Settled(bytes32 indexed orderKey,address indexed seller,uint256 sellerNet,uint256 platformFee,bool byTimeout,bytes32 proof);
    event UnpaidClosed(bytes32 indexed orderKey);

    constructor(address op,address rev,address feeSink,address tokenSO,address tokenUSDT,address tokenUSDC,uint128 cap_) {
        if(op==address(0)||rev==address(0)||feeSink==address(0)||op==rev||op==feeSink||rev==feeSink||cap_==0) revert Invalid();
        if(tokenSO==tokenUSDT||tokenSO==tokenUSDC||tokenUSDT==tokenUSDC||tokenSO.code.length==0||tokenUSDT.code.length==0||tokenUSDC.code.length==0) revert Invalid();
        operator=op;reviewer=rev;treasury=feeSink;so=tokenSO;usdt=tokenUSDT;usdc=tokenUSDC;capRaw=cap_;
    }
    modifier nonReentrant() {if(entered) revert BadState();entered=true;_;entered=false;}
    modifier onlyOperator(){if(msg.sender!=operator) revert Unauthorized();_;}
    modifier onlyReviewer(){if(msg.sender!=reviewer) revert Unauthorized();_;}
    function installReceiptGate() external onlyOperator {
        if(address(receiptGate)!=address(0)) revert BadState();
        receiptGate=new TimedServiceReceipt(address(this));
    }
    function feeBps(address token) public view returns(uint16){
        if(token==so) return 0;
        if(token==usdt||token==usdc) return 500;
        revert Invalid();
    }
    function authorize(bytes32 key,address buyer,address seller,address token,uint128 gross,uint64 payUntil,uint64 window,bytes32 termsCommitment) external onlyOperator {
        if(address(receiptGate)==address(0)||orders[key].state!=State.None||key==0||termsCommitment==0||gross==0||gross>capRaw||payUntil<=block.timestamp||payUntil>block.timestamp+20 minutes) revert Invalid();
        if(buyer==address(0)||seller==address(0)||buyer==seller||buyer==treasury||seller==treasury||buyer==operator||seller==operator||buyer==reviewer||seller==reviewer||window<1 days||window>7 days) revert Invalid();
        uint128 fee=uint128(uint256(gross)*feeBps(token)/10_000);
        orders[key]=Order(buyer,seller,token,gross,fee,payUntil,window,State.Authorized,termsCommitment,0,0,0);
        emit Authorized(key,buyer,seller,token,gross,fee,window,termsCommitment);
    }
    /// @notice Explicit buyer-authenticated transfer and consent to exact frozen timeout terms.
    function pay(bytes32 key,bytes32 acceptedTerms) external nonReentrant {
        Order storage o=orders[key];
        if(msg.sender!=o.buyer) revert Unauthorized();
        if(o.state!=State.Authorized||block.timestamp>=o.payUntil||acceptedTerms!=o.termsCommitment) revert BadState();
        IERC20Exact t=IERC20Exact(o.token);
        uint256 beforeVault=t.balanceOf(address(this));
        uint256 beforeBuyer=t.balanceOf(o.buyer);
        o.state=State.Paid;
        if(!t.transferFrom(o.buyer,address(this),o.gross)) revert TransferMismatch();
        if(t.balanceOf(address(this))!=beforeVault+o.gross||beforeBuyer<t.balanceOf(o.buyer)||beforeBuyer-t.balanceOf(o.buyer)!=o.gross) revert TransferMismatch();
        liabilities[o.token]+=o.gross;
        o.paymentProof=keccak256(abi.encode("SIDUO:PHONE:PAYMENT:PROTOTYPE:1",block.chainid,address(this),key,o.buyer,o.seller,o.token,o.gross,o.fee,o.termsCommitment));
        receiptGate.register(key,o.buyer,o.seller,o.window,o.termsCommitment,o.paymentProof);
        _solvent(o.token);
        emit Paid(key,o.paymentProof,o.gross);
    }
    /// @notice Seller has completed recharge externally; only a salted proof commitment is posted.
    /// In production, approved relaying of seller-authenticated submission may preserve no wallet popup.
    function declareService(bytes32 key,bytes32 deliveryDigest) external {
        Order storage o=orders[key];
        if(msg.sender!=o.seller) revert Unauthorized();
        if(o.state!=State.Paid||deliveryDigest==0) revert BadState();
        o.deliveryDigest=deliveryDigest;o.state=State.ServiceDeclared;
        emit MerchantDeclared(key,deliveryDigest);
    }
    /// @dev Independently authorized reviewer attests exact declared proof and buyer-visible notice;
    /// timer is pegged to this actual on-chain event, not seller-supplied or backdated timestamps.
    function attestNotice(bytes32 key,bytes32 deliveryDigest,bytes32 noticeDigest) external onlyReviewer {
        Order storage o=orders[key];
        if(o.state!=State.ServiceDeclared||deliveryDigest!=o.deliveryDigest||noticeDigest==0) revert BadState();
        o.noticeDigest=noticeDigest;o.state=State.NoticePosted;
        receiptGate.postService(key,deliveryDigest,noticeDigest);
        emit NoticePosted(key,noticeDigest);
    }
    /// Direct buyer confirmation is explicit, never fabricated from timeout. No payment until settlement.
    function confirmReceipt(bytes32 key,bytes32 deliveryDigest) external {
        Order storage o=orders[key];if(msg.sender!=o.buyer) revert Unauthorized();
        if(o.state!=State.NoticePosted||deliveryDigest!=o.deliveryDigest) revert BadState();
        o.state=State.Received;receiptGate.recordManualReceipt(key,deliveryDigest);emit BuyerReceived(key,deliveryDigest);
    }
    /// Direct buyer hold, or reviewer/authorized operator relays an independently verified support case.
    /// No automatic unhold. In production, dispute entry/relay must be available and fail closed.
    function hold(bytes32 key) external {
        Order storage o=orders[key];
        if(msg.sender!=o.buyer&&msg.sender!=reviewer&&msg.sender!=operator) revert Unauthorized();
        if(o.state!=State.Paid&&o.state!=State.ServiceDeclared&&o.state!=State.NoticePosted) revert BadState();
        o.state=State.Held;receiptGate.hold(key);emit OrderHeld(key,msg.sender);
    }
    function authorizeRefund(bytes32 key) external onlyReviewer {
        Order storage o=orders[key];if(o.state!=State.Held) revert BadState();
        o.state=State.RefundAuthorized;emit RefundAuthorized(key);
    }
    function refund(bytes32 key) external onlyOperator nonReentrant {
        Order storage o=orders[key];if(o.state!=State.RefundAuthorized) revert BadState();
        o.state=State.Refunded;receiptGate.close(key);liabilities[o.token]-=o.gross;
        _transferExact(o.token,o.buyer,o.gross);_solvent(o.token);emit Refunded(key,o.buyer,o.gross);
    }
    function settle(bytes32 key) external onlyOperator nonReentrant {
        Order storage o=orders[key];bytes32 proof;bool byTimeout;
        if(o.state==State.Received){
            receiptGate.close(key);
            proof=keccak256(abi.encode("SIDUO:PHONE:MANUAL:PROTOTYPE:1",block.chainid,address(this),key,o.paymentProof,o.deliveryDigest,o.noticeDigest));
        }else if(o.state==State.NoticePosted){
            byTimeout=true;proof=receiptGate.consumeTimeout(key);
        }else revert BadState();
        // Timeout event, state, both actual token movements and balances commit together or revert.
        o.state=State.Settled;liabilities[o.token]-=o.gross;
        uint256 sellerNet=uint256(o.gross)-o.fee;
        _transferExact(o.token,o.seller,sellerNet);
        if(o.fee>0) _transferExact(o.token,treasury,o.fee);
        _solvent(o.token);
        emit Settled(key,o.seller,sellerNet,o.fee,byTimeout,proof);
    }
    function closeUnpaid(bytes32 key) external {
        Order storage o=orders[key];
        if(msg.sender!=o.buyer&&msg.sender!=operator) revert Unauthorized();
        if(o.state!=State.Authorized) revert BadState();
        o.state=State.UnpaidClosed;emit UnpaidClosed(key);
    }
    function _transferExact(address token,address to,uint256 amount) internal {
        IERC20Exact t=IERC20Exact(token);uint256 a=t.balanceOf(address(this));uint256 b=t.balanceOf(to);
        if(a<amount||!t.transfer(to,amount)||t.balanceOf(address(this))!=a-amount||t.balanceOf(to)!=b+amount) revert TransferMismatch();
    }
    function _solvent(address token) internal view {if(IERC20Exact(token).balanceOf(address(this))<liabilities[token]) revert TransferMismatch();}
}
