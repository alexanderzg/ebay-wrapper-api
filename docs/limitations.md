# Integration boundaries / not production-ready

This is an integrated development baseline, NOT a production-ready seller system.

- **Automatic sales deductions are not yet enabled.** `POST /api/orders/poll` stages recent completed eBay orders as `pending-reconciliation` to avoid double-deducting stock before transactional mapping and payment/refund semantics are validated. A cloud scheduler can call this endpoint, but it does not yet deduct quantities.
- **Manual outbound inventory sync to existing listings is not implemented.** DB edits are not sent to eBay. Listing bucket generation uses the current DB snapshot. Do not republish existing items.
- **Main listing cover photos and revision calls are not yet implemented.** Sticker image upload to eBay is supported.
- **CSV import is not a migration for existing eBay items.** Import Russia 2018 CSV, generate buckets, then link each bucket to its real Item ID. Linking checks item existence, but does not prove seller ownership or reconcile remote variations.
- **Authentication:** single shared admin API key is a development-only mechanism. Before public AWS deployment, replace with Cognito/OIDC, role-aware authorization, rate limiting and audit logging. Never put a production admin API key in a public React build; UI currently stores it in sessionStorage.
- **Image upload:** JPEG only. Browser -> presigned private S3 PUT -> backend downloads -> eBay. S3 retains originals. Per-sticker upload is supported; bulk retry/progress orchestration is not complete.
- **Publishing:** explicit confirmation and a DB lock; ambiguous eBay failures intentionally remain in `publishing` state for manual investigation.
- **Existing legacy scripts** remain included under `backend/scripts` for compatibility; new APIs are additive.
- **Listing grouping:** bucket creation sorts by numeric sticker number, 250 per bucket. For 00-681 the buckets are 00-249, 250-499, 500-681. Rebuilding bucket payloads after publishing does not revise live eBay items.
- **Cloud:** AWS infrastructure is not provisioned by this ZIP. Set up private S3, AWS runtime role, HTTPS, CORS, MongoDB Atlas network access, and secret management.
