#!/usr/bin/env bash
# Isolated checks only. No credentials or deployment steps.
set -euo pipefail
cd "$(dirname "$0")/../../.."
base=supabase/releases
node --check portal/admin/admin.js
node --check portal/member/member.js
node "$base/member-announcements/test.mjs"
node "$base/member-announcements/edge-test.mjs"
node "$base/member-announcements/ui-rehearsal.mjs"
node "$base/member-reward-read/reward-history.test.mjs"
node "$base/member-reward-read/reward-browser.test.mjs"
node "$base/referral-proof-rehearsal/receipt-flow.test.mjs"
node "$base/referral-receipt-entry/signed-entry.test.mjs"
node "$base/referral-receipt-entry/admin-form.test.cjs"
echo "PASS: eight isolated checks; no deploy or transaction"
