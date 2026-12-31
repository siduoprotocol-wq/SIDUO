// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./TimedServiceReceipt.sol";
/// @dev Test-only mock. No funds, no token transfer. Demonstrates atomic transaction behavior.
contract ReceiptEscrowMock {
    TimedServiceReceipt public gate;
    uint256 public settled;
    constructor() {}
    function install() external {require(address(gate)==address(0));gate=new TimedServiceReceipt(address(this));}
    function register(bytes32 k,address b,address s,uint64 w,bytes32 t,bytes32 p) external {gate.register(k,b,s,w,t,p);}
    function post(bytes32 k,bytes32 d,bytes32 n) external {gate.postService(k,d,n);}
    function hold(bytes32 k) external {gate.hold(k);}
    function manual(bytes32 k,bytes32 d) external {gate.recordManualReceipt(k,d);}
    function close(bytes32 k) external {gate.close(k);}
    function settle(bytes32 k,bool fail) external { gate.consumeTimeout(k); if(fail) revert(); settled++; }
}