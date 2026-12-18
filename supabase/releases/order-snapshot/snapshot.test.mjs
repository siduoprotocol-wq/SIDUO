import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildCheckoutSnapshot} from './snapshot.mjs';
for(const [name,args,expected] of [
  [
    "trusted price and total",
    {
      "verifiedBuyer": "0x1111111111111111111111111111111111111111",
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "approved",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "125"
      },
      "quantity": 2,
      "enabledCurrencies": [
        "SIM"
      ],
      "totalMinor": "1",
      "sellerWallet": "0x1111111111111111111111111111111111111111"
    },
    "250"
  ],
  [
    "no self purchase",
    {
      "verifiedBuyer": "0x2222222222222222222222222222222222222222",
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "approved",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "125"
      },
      "quantity": 2,
      "enabledCurrencies": [
        "SIM"
      ]
    },
    "SELF_PURCHASE"
  ],
  [
    "reject pending listing",
    {
      "verifiedBuyer": "0x1111111111111111111111111111111111111111",
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "pending",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "125"
      },
      "quantity": 2,
      "enabledCurrencies": [
        "SIM"
      ]
    },
    "LISTING_UNAVAILABLE"
  ],
  [
    "reject excess quantity",
    {
      "verifiedBuyer": "0x1111111111111111111111111111111111111111",
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "approved",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "125"
      },
      "quantity": 4,
      "enabledCurrencies": [
        "SIM"
      ]
    },
    "INSUFFICIENT_STOCK"
  ],
  [
    "reject unconfigured currency",
    {
      "verifiedBuyer": "0x1111111111111111111111111111111111111111",
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "approved",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "125"
      },
      "quantity": 2,
      "enabledCurrencies": []
    },
    "CURRENCY_NOT_ENABLED"
  ],
  [
    "reject fractional minor units",
    {
      "verifiedBuyer": "0x1111111111111111111111111111111111111111",
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "approved",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "1.5"
      },
      "quantity": 2,
      "enabledCurrencies": [
        "SIM"
      ]
    },
    "PRICE_UNAVAILABLE"
  ],
  [
    "require verified member",
    {
      "verifiedBuyer": null,
      "approvedListing": {
        "id": "6d23a3d4-e683-4d83-a323-9e889d1cce31",
        "sellerWallet": "0x2222222222222222222222222222222222222222",
        "status": "approved",
        "availableUnits": 3,
        "currency": "SIM",
        "unitMinor": "125"
      },
      "quantity": 2,
      "enabledCurrencies": [
        "SIM"
      ]
    },
    "MEMBER_REQUIRED"
  ]
]) test(name,()=>{if(/^\d+$/.test(expected)) assert.equal(buildCheckoutSnapshot(args).totalMinor,expected);else assert.throws(()=>buildCheckoutSnapshot(args),{message:expected});});
