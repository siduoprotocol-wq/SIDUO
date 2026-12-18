// Read-only candidate. Inputs memberWallet and recipient must be resolved from
// the authenticated member session and trusted server configuration, respectively.
const chain = 56n;
const token = "0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
const transfer = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const hex = (x, n) => typeof x === "string" && x.length === 2 + n * 2 && /^0x[0-9a-f]+$/i.test(x);
const qty = x => typeof x === "string" && /^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/i.test(x);
const lower = x => typeof x === "string" ? x.toLowerCase() : "";
const topicAddress = x => "0x" + "0".repeat(24) + lower(x).slice(2);
export async function inspectIncomingSO({memberWallet, recipient, txHash}, readRpc) {
  if (!hex(recipient,20) || /^0x0{40}$/i.test(recipient)) return {state:"disabled"};
  if (!hex(memberWallet,20) || !hex(txHash,32) || lower(memberWallet)===lower(recipient)) return {state:"invalid"};
  txHash=lower(txHash);
  try {
    const [chainId, rc, tip] = await Promise.all([
      readRpc("eth_chainId", []),
      readRpc("eth_getTransactionReceipt",[txHash]),
      readRpc("eth_getBlockByNumber",["finalized",false])
    ]);
    if (!(qty(chainId) && BigInt(chainId)===chain)) return {state:"unavailable"};
    if (!rc) return {state:"pending"};
    if (lower(rc.transactionHash)!==txHash || !hex(rc.blockHash,32) || !qty(rc.blockNumber)) return {state:"unavailable"};
    if (rc.status==="0x0") return {state:"reverted"};
    if (rc.status!=="0x1" || !Array.isArray(rc.logs)) return {state:"unavailable"};
    if (!qty(tip?.number) || !hex(tip?.hash,32) || BigInt(rc.blockNumber)>BigInt(tip.number)) return {state:"pending"};
    const b = await readRpc("eth_getBlockByNumber",[rc.blockNumber,false]);
    if (!qty(b?.number) || BigInt(b.number)!==BigInt(rc.blockNumber) || lower(b.hash)!==lower(rc.blockHash)
      || (BigInt(b.number)===BigInt(tip.number) && lower(b.hash)!==lower(tip.hash)) || !qty(b.timestamp)) return {state:"unavailable"};
    const matches = rc.logs.filter(log => log && log.removed!==true && lower(log.address)===token &&
      Array.isArray(log.topics) && log.topics.length===3 && lower(log.topics[0])===transfer &&
      lower(log.topics[1])===topicAddress(memberWallet) && lower(log.topics[2])===topicAddress(recipient));
    if (matches.length!==1) return {state:matches.length ? "ambiguous" : "not_matched"};
    const log=matches[0];
    if (!hex(log.data,32) || BigInt(log.data)===0n || !qty(log.logIndex)
      || lower(log.transactionHash)!==txHash || lower(log.blockHash)!==lower(rc.blockHash)) return {state:"not_matched"};
    const logIndex=BigInt(log.logIndex).toString();
    return {state:"verified", chainId:56, token, txHash, logIndex,
      from:lower(memberWallet), to:lower(recipient), amountRaw:BigInt(log.data).toString(),
      blockNumber:BigInt(rc.blockNumber).toString(), blockHash:lower(rc.blockHash), blockTimestamp:BigInt(b.timestamp).toString()};
  } catch { return {state:"unavailable"}; }
}
