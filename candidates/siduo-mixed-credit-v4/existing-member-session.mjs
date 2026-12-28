// Exact current V3 session protocol, reused without exporting any secret.
var encoder2 = new TextEncoder();
var idle2 = 30 * 60 * 1e3;
var ceiling2 = 24 * 60 * 60 * 1e3;
var wallet2 = /^0x[a-f0-9]{40}$/;
var encode2 = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
export async function createAdminSessions2(secret, origin3, endpoint, now = Date.now, scope = "admin") {
  if (!["admin", "member"].includes(scope)) return null;
  if (typeof secret !== "string" || encoder2.encode(secret).length < 32) return null;
  const master = await crypto.subtle.importKey("raw", encoder2.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const scoped = await crypto.subtle.sign("HMAC", master, encoder2.encode(JSON.stringify(["siduo-shop-" + scope + "-v2", origin3, endpoint])));
  const key = await crypto.subtle.importKey("raw", scoped, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return {
    async issue(actor, startedAt = now()) {
      if (!wallet2.test(actor)) throw Error("INVALID_ACTOR");
      const ts = now(), expiresAt = Math.min(ts + idle2, startedAt + ceiling2), id = crypto.randomUUID().replaceAll("-", "");
      if (!Number.isSafeInteger(startedAt) || startedAt > ts || expiresAt <= ts) return null;
      const payload = [actor, startedAt, expiresAt, id].join(".");
      const mac = await crypto.subtle.sign("HMAC", key, encoder2.encode(payload));
      return { token: payload + "." + encode2(mac), expiresAt };
    },
    async verify(token) {
      if (typeof token !== "string" || token.length > 180) return null;
      const match3 = token.match(/^(0x[a-f0-9]{40})\.([0-9]{13})\.([0-9]{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
      if (!match3) return null;
      const [, actor, start, until, id, sum] = match3, startedAt = Number(start), expiresAt = Number(until);
      const t = now();
      if (startedAt > t || expiresAt <= t || expiresAt > t + idle2 || expiresAt > startedAt + ceiling2) return null;
      const mac = Uint8Array.from(sum.match(/../g), (x) => parseInt(x, 16));
      if (!await crypto.subtle.verify("HMAC", key, mac, encoder2.encode([actor, start, until, id].join(".")))) return null;
      return expiresAt > now() ? { actor, startedAt, expiresAt } : null;
    }
  };
}



