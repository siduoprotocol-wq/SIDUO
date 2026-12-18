// Server-only candidate: accept a trusted checkout snapshot and server-resolved, versioned administrator policy (fee precomputed in token base units). Never pass request fields as policy. Does not charge, collect, or settle.
export function stablecoinFeeSnapshot(order, adminConfig) {
  const raw = s => typeof s === "string" && /^(0|[1-9]\d{0,29})$/.test(s);
  const wallet = s => typeof s === "string" && /^0x[0-9a-f]{40}$/i.test(s) && !/^0x0{40}$/i.test(s);
  if (!["USDT","USDC"].includes(order?.currency) || !raw(order.totalMinor) || order.totalMinor==="0") throw Error("INVALID_CHECKOUT");
  const coin = Object.hasOwn(adminConfig?.assets ?? {},order.currency) ? adminConfig.assets[order.currency] : null;
  if (coin?.enabled!==true || !wallet(coin.contract) || !Number.isSafeInteger(coin.chainId) || coin.chainId<1) throw Error("ASSET_NOT_CONFIGURED");
  const fee = coin.fee;
  if (!raw(fee?.amountMinor) || !["buyer","seller"].includes(fee.bearer) || !/^[a-z0-9_-]{1,64}$/i.test(fee.version ?? "")) throw Error("FEE_NOT_CONFIGURED");
  const subtotal = BigInt(order.totalMinor), platform = BigInt(fee.amountMinor);
  const buyerTotal = subtotal+(fee.bearer==="buyer"?platform:0n);
  const sellerNet = subtotal-(fee.bearer==="seller"?platform:0n);
  if (platform>subtotal || sellerNet<=0n || !raw(buyerTotal.toString())) throw Error("INVALID_FEE");
  return Object.freeze({currency:order.currency,chainId:coin.chainId,contract:coin.contract.toLowerCase(),subtotalMinor:subtotal.toString(),feeMinor:platform.toString(),feeBearer:fee.bearer,feeVersion:fee.version,buyerTotalMinor:buyerTotal.toString(),sellerNetMinor:sellerNet.toString()});
}
