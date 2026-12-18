# Nine-module administrator workspace (draft)

Working candidate entries: user applications and approval; wallet lookup and read-only SO balance; invitation ledger and recorded inviter; aggregate statistics; view administrator role/roster; recent redacted operation audit (super-admin only). This is not a general wallet custodian or member profile store. Statistics count BNB-chain applications and never imply rewards. Audit intentionally excludes session/signature material and is limited to existing audited actions.

Explicitly not enabled: reward review; reward disbursement records backed by verified on-chain receipts; announcement drafts/publish; permission mutations. Reward review must never disburse; actual transfer and receipt reconciliation are a separate workflow. Keep the public announcement publisher off until it has independent authorization and auditing. No changes to live roles, deployment, or funds.

Deployment (when separately approved): apply role-control.sql and console-read.sql, use the current wallet-admin bundle with the reviewed handler, then publish admin assets. The UI keeps an existing signed login and checks real role on the server. Rolled-back staging tests cover stats and operation-log access boundaries; local UI tests cover nine routes and data rendering. Verify actual ordinary/admin role signed sessions before release.
