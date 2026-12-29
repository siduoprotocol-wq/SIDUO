const __name=(fn)=>fn;
// ../signer-edge/closed-signer.mjs
var encoder3 = new TextEncoder();
var U4 = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
var A2 = /^0x[0-9a-f]{40}$/;
var H3 = /^0x[0-9a-f]{64}$/;
var SIG = /^0x[0-9a-f]{130}$/;
var hex2 = /* @__PURE__ */ __name((b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""), "hex");
var exact = /* @__PURE__ */ __name((x, k) => x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === [...k].sort().join(","), "exact");
function validSignEnvelope(v) {
  return exact(v, ["orderId", "permitId", "registry", "commitment", "digest", "timestamp"]) && [v.orderId, v.permitId].every((x) => U4.test(x)) && A2.test(v.registry) && [v.commitment, v.digest].every((x) => H3.test(x) && x !== "0x" + "0".repeat(64)) && Number.isSafeInteger(v.timestamp);
}
__name(validSignEnvelope, "validSignEnvelope");
var canonical2 = /* @__PURE__ */ __name((v) => JSON.stringify(["SIDUO:MALL:ISOLATED:QUOTE:SIGNER:3", v.orderId, v.permitId, v.registry, v.commitment, v.digest, v.timestamp]), "canonical");
async function signerAuth(secret) {
  if (typeof secret !== "string" || encoder3.encode(secret).length < 32) return null;
  const key = await crypto.subtle.importKey("raw", encoder3.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return {
    sign: /* @__PURE__ */ __name(async (v) => {
      if (!validSignEnvelope(v)) throw Error("closed");
      return hex2(await crypto.subtle.sign("HMAC", key, encoder3.encode(canonical2(v))));
    }, "sign"),
    verify: /* @__PURE__ */ __name(async (v, signature, now) => validSignEnvelope(v) && typeof signature === "string" && /^[a-f0-9]{64}$/.test(signature) && Math.abs(now - v.timestamp) <= 30 && crypto.subtle.verify("HMAC", key, Uint8Array.from(signature.match(/../g), (x) => parseInt(x, 16)), encoder3.encode(canonical2(v))), "verify")
  };
}
__name(signerAuth, "signerAuth");
function buildSignerClient({ endpoint, auth, fetcher = fetch, clock = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "clock") }) {
  const u = new URL(endpoint);
  if (u.protocol !== "https:" || u.pathname !== "/sign" || u.username || u.password || u.search || u.hash) throw Error("closed");
  return async ({ orderId, permitId, typedData, digest }) => {
    const v = { orderId, permitId, registry: typedData.domain.verifyingContract, commitment: typedData.message.commitment, digest, timestamp: clock() };
    const r = await fetcher(u.href, { method: "POST", redirect: "error", signal: AbortSignal.timeout(1e4), headers: { "content-type": "application/json", "x-siduo-mall-signer-auth": await auth.sign(v) }, body: JSON.stringify(v) });
    if (!r.ok) throw Error("reconcile original permit");
    const j = await r.json();
    if (j.status !== "signed" || j.orderId !== orderId || j.permitId !== permitId || j.digest !== digest || !SIG.test(j.signature ?? "") || j.paymentAllowed !== false || j.executionAllowed !== false) throw Error("reconcile original permit");
    return j.signature;
  };
}
__name(buildSignerClient, "buildSignerClient");


export {signerAuth,buildSignerClient};

