// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
/// Synthetic local-test ERC20, never deploy or use for real funds.
contract MockExactToken {
    string public name;
    string public symbol;
    uint8 public constant decimals=18;
    address immutable owner;
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;
    mapping(address=>bool) public blocked;
    bool public burnOne;
    event Transfer(address indexed from,address indexed to,uint256 amount);
    event Approval(address indexed from,address indexed spender,uint256 amount);
    constructor(string memory s){name=s;symbol=s;owner=msg.sender;}
    function mint(address to,uint256 a) external {require(msg.sender==owner);balanceOf[to]+=a;emit Transfer(address(0),to,a);}
    function blockReceiver(address a,bool v) external {require(msg.sender==owner);blocked[a]=v;}
    function setBurnOne(bool v) external {require(msg.sender==owner);burnOne=v;}
    function approve(address s,uint256 a) external returns(bool){allowance[msg.sender][s]=a;emit Approval(msg.sender,s,a);return true;}
    function transfer(address to,uint256 a) external returns(bool){return _move(msg.sender,to,a);}
    function transferFrom(address from,address to,uint256 a) external returns(bool){
      uint256 available=allowance[from][msg.sender];require(available>=a);
      allowance[from][msg.sender]=available-a;return _move(from,to,a);
    }
    function _move(address from,address to,uint256 a) internal returns(bool){
      if(blocked[to])return false;require(balanceOf[from]>=a);balanceOf[from]-=a;
      uint256 got=burnOne&&a>0?a-1:a;balanceOf[to]+=got;emit Transfer(from,to,got);return true;
    }
}
