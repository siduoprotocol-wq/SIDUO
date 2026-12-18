// Candidate only: call with server-resolved member/listing/currency policy, inside the inventory transaction.
// Never wire request bodies directly into this function. This is not a reservation or payment confirmation.
export function buildCheckoutSnapshot(input) {
  const {verifiedBuyer, approvedListing, quantity, enabledCurrencies} = input ?? {};
  const address = x => typeof x === "string" && /^0x[a-f0-9]{40}$/i.test(x) && !/^0x0{40}$/i.test(x);
  const id = x => typeof x === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
  if (!address(verifiedBuyer)) throw new Error("MEMBER_REQUIRED");
  const listing = approvedListing;
  if (listing?.status !== "approved" || !id(listing.id) || !address(listing.sellerWallet)) throw new Error("LISTING_UNAVAILABLE");
  if (verifiedBuyer.toLowerCase() === listing.sellerWallet.toLowerCase()) throw new Error("SELF_PURCHASE");
  if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(listing.availableUnits) || quantity > listing.availableUnits) throw new Error("INSUFFICIENT_STOCK");
  const currency = listing.currency;
  if (typeof currency !== "string" || !/^[A-Z]{3,8}$/.test(currency) || !Array.isArray(enabledCurrencies) || !enabledCurrencies.includes(currency)) throw new Error("CURRENCY_NOT_ENABLED");
  if (typeof listing.unitMinor !== "string" || !/^[1-9][0-9]{0,14}$/.test(listing.unitMinor)) throw new Error("PRICE_UNAVAILABLE");
  const total = BigInt(listing.unitMinor) * BigInt(quantity);
  if (total > 999999999999999n) throw new Error("TOTAL_OUT_OF_RANGE");
  return Object.freeze({listingId:listing.id,buyerWallet:verifiedBuyer.toLowerCase(),sellerWallet:listing.sellerWallet.toLowerCase(),quantity,currency,unitMinor:listing.unitMinor,totalMinor:total.toString()});
}
