# Member administrator session

Deploy wallet-admin first; older signed requests remain supported. The endpoint accepts a purpose-bound, replay-protected wallet signature on the first action, then a short-lived scoped token and unique operation nonce for subsequent requests. The existing RPC authorizes the current administrator on each action. Session only in page memory; expires after 30 minutes idle or 24 hours total, and is cleared locally on account/network changes, exit, and reload. No token transfers or SO payouts.
