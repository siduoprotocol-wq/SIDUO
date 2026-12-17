# Draft: member invitation links

This change is for development and isolated staging. Turn it on only after a
separate real-wallet acceptance and a reviewed rollout. Do not merge a closed
development frontend over the published site. The existing production
administrator issue flow and its frequency policy are unaffected.

An already approved member (including legacy completed memberships) signs a
separate, origin-bound action using the wallet bound to their short-lived
status session. A status session alone cannot generate links. One unconsumed
link may be active per member; each link is valid for three hours. The Edge
function returns the code once, saves only its SHA-256 digest, and does not
write any payout. The browser copies the URL with the code in a fragment;
the registration page removes the fragment from history on load and uses the
existing invite-only registration. The invited applicant still enters the
same pending manual review queue.

Local browser/handler regression with no network or credentials:
`node --test tests/member-referral.test.mjs`. In disposable PostgreSQL, apply the
standard member fixtures and invitation registration migration before the
proposal SQL. Verify ordinary database roles cannot call issuance, pending
members cannot issue, duplicate signatures and live links are refused, and
the invite can be redeemed exactly once to create a pending application.
Next acceptance: one approved staging wallet generates a link and a separate
test wallet opens it and submits. Real wallets must sign for themselves.
