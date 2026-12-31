# Phone recharge candidate (2026-12-31)

Candidate only; do not merge or activate until the test-site browser flow, current DB contract and privacy review pass. Main stays unchanged. The already installed formal DB has both recipient gates disabled. This change is limited to phone airtime SKUs, not SO member recharge or prepaid account types.

## Verified
- 40 synthetic API/security/crypto assertions: origin/session, strict request shapes, wrong wallet, no plaintext storage, idempotent request, paid/claim access, duplicate fulfilment handling, refund/terminal denial, proof disclosure and key/AAD isolation.
- 18 synthetic UI/request assertions: fixed one-unit denomination, same request binding before original ordinary/mixed checkout, original mix retry, wallet change, optional credit and privacy.
- Actual staging schema read-only: four bound phone records (ordinary SO/USDT/USDC and mixed SO); two completed records. Not evidence of actual telecom service or payment. Formal data and flags not changed.

## Run locally
`node tests/phone-recipient-edge-20261231.mjs`
`node tests/phone-recipient-ui-20261231.mjs`

## Still required
1. Create a private isolated staging adapter and synthetic sessions/fixtures; no real wallet or live payment. Use staging-only project key/switch and synthetic phone number, validate three currency quotes + mixed checkout and full seller/buyer/admin UI. Exercise expired draft, retry, cancellation, refund, unknown fulfillment, wallet switch, authorization, non-recharge regression; retain actual browser evidence.
2. Recheck formal Supabase procedures, current main commit, and deployment manifest. Independent 32-byte encryption key (hex, secret manager only) under SIDUO_ORDER_RECIPIENT_KEY_V1. Never write production key to Git, logs or chat. Keep old versions available; key cannot be silently rotated after records exist.
3. With separate approval, install only closed Edge/UI, leaving independent Edge and both DB gates disabled. Verify original payment/refund/lifecycle and no unauthorized data. Never replace current source with older candidate.
4. With separate bounded approval, a single legitimate merchant top-up (actual recipient/region/operator/denomination and actual cost confirmed privately) through existing order/payment/settlement; no fabricated provider receipt and no manual duplicate payment. Only after successful confirmation, consider opening phone recharge SKU and recipient gates. Do not enable shipping/account recharge implicitly. No changes to wallet reserves or fee rules.

## 2026-12-31续验（actual Chromium; synthetic only）
- Real local Chromium mobile viewport 390px, zero external requests: buyer/seller/admin UI 37 assertions, including 30 USDT, 40 USDC, 50 SO mixed, 30 SO no credit, exact order request binding before reserve, single claim, masked data before payment/claim, completed proof, terminal privacy, refund block, no duplicate, no horizontal overflow; merchant form 13 assertions for 30/40/50 independent prices and stock, existing standard type unaffected, actual DOM duplicate denomination/submission rejection. Results 37+13 passed. These are synthetic UI harnesses, not live telecom or integrated production payments.
- Existing actual isolated staging DB result table independently reread: 23/23 prior checks all true, all fixture gates closed; four bound phone records and two completed. No repeat mutation.
- Account-type recharge creation now explicitly rejected in merchant UI and v1 merchant SKU Edge candidate; 6 scope assertions pass. Current formal product group count is zero; standard mode true, both recharge gates false. Preserve historical read compatibility. Candidate original v1 merchant SKU Edge source at `merchant-sku-edge/` needs separate closed deployment to the original slug wallet-merchant-sku, not a new route.
- Recipient summary runs concurrently with original order reads and has 4s optional timeout. Final module rechecked by local browser, original payment logic unchanged except pre-reservation binding and exact mixed retry state.
- Reproduce the local actual browser checks using `CHROMIUM_EXECUTABLE` with a trusted installed Chromium and Python Playwright: `python tests/phone-recipient-browser-test.py` and `python tests/merchant-phone-browser-test.py`; fixtures are synthetic, self-served loopback in the same test process. For no installed Chromium, pinned @sparticuz/chromium@158.0.1 package in temporary test environment was used (no production dependency). `node tests/phone-sku-scope-20261231.mjs` verifies scope. All browser external routes blocked.
- Remaining: integrated staging service adapter, actual merchant top-up and on-chain end-to-end acceptance, privacy key provisioning. Only closed install after independent approval; never claim real top-up is complete. Keep SKU and recipient recharge false; shipping unchanged.
