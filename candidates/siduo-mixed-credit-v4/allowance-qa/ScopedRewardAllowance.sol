// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
// Candidate only: no deployment or funding. Existing reward wallet retains funds and sole control
// of allowance and emergency pause. A reviewer-approved original settled SO invoice is mandatory.
interface ISOToken {
    function balanceOf(address account) external view returns (uint256);
    function transferFrom(address from,address to,uint256 value) external returns (bool);
}
interface IMallRegistry {
    function invoices(bytes32 orderKey) external view returns (address);
    function token() external view returns (address);
    function reviewer() external view returns (address);
}
interface IInvoice {
    function token() external view returns (address);
    function registry() external view returns (address);
    function terms() external view returns(bytes32,address,address,uint128,uint16,uint64,uint64,bytes32);
    function status() external view returns(uint8);
    function paymentProof() external view returns(bytes32);
    function buyerDelivery() external view returns(bytes32);
    function reviewProof() external view returns(bytes32);
    function refundRequested() external view returns(bool);
    function refundProof() external view returns(bytes32);
    function refundArmed() external view returns(bool);
}
contract ScopedRewardAllowance {
    bytes32 public constant DOMAIN=keccak256("SIDUO:MALL:SO:REWARD:ALLOWANCE:1");
    address public immutable source;
    address public immutable token;
    address public immutable registry;
    address public immutable reviewer;
    bytes32 public immutable tokenCodeHash;
    bytes32 public immutable registryCodeHash;
    uint256 public immutable maxOrderCap;
    uint256 public perOrderCap;
    uint256 public immutable maxDayCap;
    uint256 public perDayCap;
    uint256 public immutable maxBudgetCap;
    uint256 public remainingBudget;
    bool public paused=true;
    uint256 public cumulativePaid;
    uint256 private entered;
    mapping(uint256=>uint256) public dayPaid;
    mapping(bytes32=>bool) public paid;
    event PauseChanged(bool paused);
    event BudgetChanged(uint256 remainingBudget);
    event LimitsChanged(uint256 perOrder,uint256 perDay,uint256 remainingBudget,bool paused);
    event SubsidyPaid(bytes32 indexed orderKey,bytes32 indexed snapshotHash,address indexed seller,uint256 amount,bytes32 reviewDigest);
    error Invalid();
    constructor(address source_,address token_,address registry_,address reviewer_,bytes32 tokenHash_,bytes32 registryHash_,uint256 orderCap_,uint256 dayCap_,uint256 totalCap_) {
        if(block.chainid!=56||source_==address(0)||token_==address(0)||registry_==address(0)||reviewer_==address(0)||source_==token_||source_==registry_||source_==reviewer_||token_==registry_||reviewer_==registry_||reviewer_==token_||token_.code.length==0||registry_.code.length==0||token_.codehash!=tokenHash_||registry_.codehash!=registryHash_||IMallRegistry(registry_).token()!=token_||IMallRegistry(registry_).reviewer()!=reviewer_||orderCap_==0||dayCap_<orderCap_||totalCap_<dayCap_) revert Invalid();
        source=source_;token=token_;registry=registry_;reviewer=reviewer_;tokenCodeHash=tokenHash_;registryCodeHash=registryHash_;maxOrderCap=orderCap_;maxDayCap=dayCap_;maxBudgetCap=totalCap_;
        // Deployment alone reserves and spends nothing; owner configures exact working caps later.
        perOrderCap=0;perDayCap=0;remainingBudget=0;
    }
    function setPaused(bool value) external {
        if(msg.sender!=source||(!value&&(perOrderCap==0||perDayCap==0||remainingBudget==0)))revert Invalid();
        paused=value;emit PauseChanged(value);
    }
    function configureLimits(uint256 orderCap,uint256 dayCap,uint256 budget,bool pause_) external {
        if(msg.sender!=source||orderCap==0||dayCap<orderCap||orderCap>maxOrderCap||dayCap>maxDayCap||budget>maxBudgetCap||(!pause_&&budget==0))revert Invalid();
        perOrderCap=orderCap;perDayCap=dayCap;remainingBudget=budget;paused=pause_;emit LimitsChanged(orderCap,dayCap,budget,pause_);
    }
    // Long term: refill the bounded budget without a contract redeployment.
    function setBudget(uint256 value) external {
        if(msg.sender!=source||value>maxBudgetCap)revert Invalid();
        remainingBudget=value;emit BudgetChanged(value);
    }
    function digest(bytes32 orderKey,bytes32 snapshotHash,address seller,uint256 amount) public view returns(bytes32){
        return keccak256(abi.encode(DOMAIN,block.chainid,address(this),source,token,registry,reviewer,orderKey,snapshotHash,seller,amount));
    }
    // Permissionless submission is safe: verified original review fixes recipient and amount;
    // caller cannot change it or withdraw arbitrary funds. Source never deposits into this contract.
    function payApproved(bytes32 orderKey,uint256 amount) external {
        if(paused||entered!=0||paid[orderKey]||orderKey==bytes32(0)||amount==0||amount>perOrderCap||token.codehash!=tokenCodeHash||registry.codehash!=registryCodeHash||IMallRegistry(registry).token()!=token||IMallRegistry(registry).reviewer()!=reviewer)revert Invalid();
        entered=1;
        uint256 day=(block.timestamp+8 hours)/1 days;
        if(dayPaid[day]+amount>perDayCap||amount>remainingBudget)revert Invalid();
        address v=IMallRegistry(registry).invoices(orderKey);
        if(v==address(0)||v.code.length==0)revert Invalid();
        IInvoice invoice=IInvoice(v);
        (bytes32 key,address buyer,address seller,uint128 walletGross,,,,bytes32 snapshotHash)=invoice.terms();
        if(key!=orderKey||buyer==address(0)||seller==address(0)||buyer==seller||seller==source||seller==token||seller==registry||seller==reviewer||seller==address(this)||buyer==source||walletGross==0||snapshotHash==bytes32(0)||invoice.registry()!=registry||invoice.token()!=token||invoice.status()!=3||invoice.paymentProof()==bytes32(0)||invoice.buyerDelivery()==bytes32(0)||invoice.refundRequested()||invoice.refundArmed()||invoice.refundProof()!=bytes32(0))revert Invalid();
        bytes32 d=digest(orderKey,snapshotHash,seller,amount);
        if(invoice.reviewProof()!=d)revert Invalid();
        // Persist replay/cap state before the token call; a failed transfer reverts all state.
        paid[orderKey]=true;dayPaid[day]+=amount;cumulativePaid+=amount;remainingBudget-=amount;
        uint256 sourceBefore=ISOToken(token).balanceOf(source);
        uint256 sellerBefore=ISOToken(token).balanceOf(seller);
        if(sourceBefore<amount||!ISOToken(token).transferFrom(source,seller,amount)||ISOToken(token).balanceOf(source)!=sourceBefore-amount||ISOToken(token).balanceOf(seller)!=sellerBefore+amount)revert Invalid();
        emit SubsidyPaid(orderKey,snapshotHash,seller,amount,d);
        entered=0;
    }
}
