# Read-only member SO balance

Deploy wallet-admin, then the administrator dashboard. The existing authenticated administrator session is required. The endpoint rechecks active administrator permissions and the requested wallet's approved membership through the existing directory RPC before reading the one canonical SO contract on BNB Smart Chain. Exact amounts use integer arithmetic; errors never display as zero. No bulk lookup, other asset holdings, payment endpoint or database migration.
