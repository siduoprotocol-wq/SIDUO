# SO platform reference quote candidate
No route, database migration, activation, payment, exchange, order-price change, or wallet action is included.

- Quote convention: `1 SO = <price> USDT`, exact positive decimal text with up to 12 places. Do not parse a float. The public view includes revision, UTC last-updated timestamp, `platform_admin` source, and an explicit blank state before any quote is set.
- Label as **平台参考价（非市场成交价）**. Only expose read in the approved member workspace. Poll on a bounded interval and after restoring visibility with the last observed revision; render `unchanged` without replacing displayed data. A transport error is not a zero quote; retain last known timestamp and mark it stale.
- Writes default to active super-admin only. The endpoint must resolve identity from the existing server-verified session. The repository must revalidate the same actor and role, compare the revision, and record old/new values plus actor and timestamp atomically. Do not take actor, source, timestamp or role from a request body.
- Before staging, wire actual session verification, a durable private store and audit entry, and check the member display and role rejection with test wallets. The test repository here is in-memory, not a deployed permission check.
- Run `node --test reference-price.test.mjs`.
