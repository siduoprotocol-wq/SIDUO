# Read-only admin permission panel

This draft attaches a viewing panel to the latest administrator dashboard. The existing wallet-login session supports opening it without an additional signature. Ordinary administrators receive only their own role; verified super-admins can read the roster and minimal permission change history. The handler deliberately does not route role changes, payout requests, or other privileged mutations.

For an approved deployment, use role-control.sql and the existing live wallet-admin bundle with this handler replacing wallet-admin/handler.ts, then publish the two admin assets. Use the same existing dependencies and configuration. Do not deploy this without validating the current live bundle and verifying both role paths. Staging currently has only an ordinary admin; do not promote a real wallet for testing without separate approval. This draft does not deploy or alter any permission.
