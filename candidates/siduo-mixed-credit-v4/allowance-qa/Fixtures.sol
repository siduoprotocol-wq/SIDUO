// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
// Mock contracts ONLY; no production code or funds.
contract MockSO{
 mapping(address=>uint256)public balanceOf;mapping(address=>mapping(address=>uint256))public allowance;
 event Transfer(address indexed from,address indexed to,uint256 amount);
 function mint(address to,uint256 a) external{balanceOf[to]+=a;}
 function approve(address to,uint256 a)external returns(bool){allowance[msg.sender][to]=a;return true;}
 function transferFrom(address from,address to,uint256 a)external returns(bool){require(allowance[from][msg.sender]>=a&&balanceOf[from]>=a,"funding");allowance[from][msg.sender]-=a;balanceOf[from]-=a;balanceOf[to]+=a;emit Transfer(from,to,a);return true;}
}
contract MockInvoice{
 address public immutable token; address public immutable registry; bytes32 immutable key;address immutable buyer;address immutable seller;bytes32 immutable snapshot;
 uint8 public status;bytes32 public paymentProof;bytes32 public buyerDelivery;bytes32 public reviewProof;bool public refundRequested;bytes32 public refundProof;bool public refundArmed;
 constructor(address t,address r,bytes32 k,address b,address s,bytes32 sh){token=t;registry=r;key=k;buyer=b;seller=s;snapshot=sh;}
 function terms()external view returns(bytes32,address,address,uint128,uint16,uint64,uint64,bytes32){return(key,buyer,seller,878,0,1,2,snapshot);}
 function setState(uint8 state,bytes32 p,bytes32 d,bytes32 rev,bool refund)external {require(msg.sender==registry);status=state;paymentProof=p;buyerDelivery=d;reviewProof=rev;refundRequested=refund;}
}
contract MockRegistry{
 address public immutable token;address public immutable reviewer;mapping(bytes32=>address) public invoices;
 constructor(address t,address r){token=t;reviewer=r;}
 function make(bytes32 key,address b,address s,bytes32 sh)external{require(msg.sender==reviewer&&invoices[key]==address(0));invoices[key]=address(new MockInvoice(token,address(this),key,b,s,sh));}
 function fixtureState(bytes32 k,uint8 state,bytes32 p,bytes32 d,bytes32 rev,bool refund)external{require(msg.sender==reviewer);MockInvoice(invoices[k]).setState(state,p,d,rev,refund);}
}
