# SIDUO member shop: phase-two foundation
Development only. No real catalog, customer addresses, payment flow, SO rewards,
conversion, or production rollout. Orders are requests to reserve stock; they
are not payment confirmations. An adult operator must choose catalog and
fulfilment rules before a store is advertised.

The private schema lets approved members browse active products, place a
one-SKU order, and view their own order requests. An active administrator can
list orders, create/update catalog metadata, adjust stock, and move orders
through placed, preparing, fulfilled or cancelled. Repeat requests are
idempotent. Stock is reserved atomically on order submission and returned once
on cancellation, never after fulfillment. No service can call these functions
as a guest. The future Edge endpoint must derive the actor wallet from verified
session and, for writes, a dedicated replay-protected signature. Never trust an
address supplied by a browser.

Next: build member catalogue/order screens and the admin stock/order screen
against an isolated staging database. Use synthetic products only; validate
two members cannot read each other's orders, one item cannot be oversold, and
a cancellation restores stock once. Publish only after separate approval.
Payments and SO redemption are distinct, later releases.
