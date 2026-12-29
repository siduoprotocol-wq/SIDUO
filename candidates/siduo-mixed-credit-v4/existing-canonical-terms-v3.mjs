import {keccak256,toHex,encodeAbiParameters,hashTypedData} from 'viem';
const __name=(fn)=>fn;
// ../../guided-checkout/canonical-terms.mjs
var A = /^0x[0-9a-f]{40}$/;
var H = /^0x[0-9a-f]{64}$/;
var U = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
var N = /^(0|[1-9][0-9]{0,77})$/;
var roles = ["buyer", "seller", "treasury", "operator", "reviewer", "attester", "quoteSigner"];
var revs = ["routeRevision", "listingRevision", "currencyRevision", "listingPolicyRevision", "globalTermsRevision", "stockRevision", "eligibilityRevision"];
var keys = ["chain", "asset", "token", "registry", "routeRevision", "decimals", ...roles, "orderId", "requestId", "listingId", ...revs.slice(1), "eligibilityEvidence", "unitRaw", "units", "feeBps", "payUntil", "deliverUntil", "fulfillment"];
var nz = /* @__PURE__ */ __name((x) => A.test(x ?? "") && x !== "0x" + "0".repeat(40), "nz");
var hash = /* @__PURE__ */ __name((x) => H.test(x ?? "") && x !== "0x" + "0".repeat(64), "hash");
var uint = /* @__PURE__ */ __name((x) => typeof x === "string" && N.test(x) ? BigInt(x) : null, "uint");
var must = /* @__PURE__ */ __name((p, m) => {
  if (!p) throw Error(m);
}, "must");
var tuple = { type: "tuple", components: [{ name: "orderKey", type: "bytes32" }, { name: "buyer", type: "address" }, { name: "seller", type: "address" }, { name: "gross", type: "uint128" }, { name: "feeBps", type: "uint16" }, { name: "payUntil", type: "uint64" }, { name: "deliverUntil", type: "uint64" }, { name: "snapshotHash", type: "bytes32" }] };
function canonicalTerms(s, { route, hold, now }) {
  must(s && route && hold && Number.isSafeInteger(now) && Object.keys(s).sort().join(",") === [...keys].sort().join(","), "exact snapshot fields");
  must(s.chain === 56 && s.decimals === 18 && ["SO", "USDT", "USDC"].includes(s.asset) && nz(s.registry) && nz(s.token) && [...roles].every((r) => nz(s[r])) && (/* @__PURE__ */ new Set([s.token, s.registry, ...roles.map((r) => s[r])])).size === roles.length + 2, "identity");
  must([s.orderId, s.requestId, s.listingId].every((x) => U.test(x)) && hash(s.eligibilityEvidence) && revs.every((r) => uint(s[r]) !== null) && uint(s.routeRevision) > 0n && uint(s.globalTermsRevision) > 0n, "canonical IDs or revisions");
  must(route.verified === true && route.asset === s.asset && route.chain === 56 && route.token === s.token && route.registry === s.registry && route.routeRevision === s.routeRevision && roles.slice(2).every((r) => route[r] === s[r]) && [route.tokenCodeHash, route.registryCodeHash].every(hash), "trusted pinned route mismatch");
  const unit = uint(s.unitRaw), units = uint(s.units), fee = uint(s.feeBps), pay = uint(s.payUntil), deliver = uint(s.deliverUntil), cap = uint(route.maxOrderRaw);
  must(unit !== null && unit > 0n && units !== null && units >= 1n && units <= 100n && fee !== null && fee < 10000n && pay !== null && deliver !== null && pay > BigInt(now) && pay <= BigInt(now) + 86400n && deliver > pay && deliver <= pay + 7776000n && deliver < 2n ** 64n && cap !== null && cap > 0n && ["digital", "physical"].includes(s.fulfillment), "quantity, fee or deadlines");
  const gross = unit * units, feeRaw = gross * fee / 10000n;
  must(gross < 2n ** 128n && gross <= cap, "gross cap");
  must(hold.id === s.orderId && hold.buyer === s.buyer && hold.request_id === s.requestId && hold.listing_id === s.listingId && hold.asset === s.asset && hold.registry === s.registry && hold.token === s.token && hold.units === Number(units) && hold.total === gross.toString() && hold.fee === feeRaw.toString() && Object.keys(hold.snapshot ?? {}).length === keys.length && keys.every((k) => hold.snapshot[k] === s[k]), "immutable stock hold mismatch");
  const snapshotHash = keccak256(toHex(JSON.stringify(["SIDUO:MALL:CANONICAL:3", ...keys.map((k) => s[k])])));
  const orderKey = keccak256(toHex("SIDUO:MALL:ORDER:3:" + s.orderId));
  const terms = { orderKey, buyer: s.buyer, seller: s.seller, gross, feeBps: Number(fee), payUntil: pay, deliverUntil: deliver, snapshotHash };
  const commitment = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "address" }, { type: "address" }, tuple], [56n, s.registry, s.token, s.treasury, terms]));
  const typedData = { domain: { name: "SIDUO SO Mall Invoice", version: "1", chainId: 56, verifyingContract: s.registry }, types: { MallOrderPermit: [{ name: "commitment", type: "bytes32" }] }, primaryType: "MallOrderPermit", message: { commitment } };
  return { terms, typedData, digest: hashTypedData(typedData), feeRaw: feeRaw.toString(), asset: s.asset, token: s.token, registry: s.registry };
}
__name(canonicalTerms, "canonicalTerms");


export {canonicalTerms};

