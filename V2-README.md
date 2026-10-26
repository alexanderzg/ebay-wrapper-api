# V2 manual eBay synchronization — development build

This update adds **Preview eBay changes** and **Apply changes to LIVE eBay** to the existing React app. The preview reads the live eBay listing via GetItem, validates exact SKU matches and variation counts, and compares current eBay quantity/price with MongoDB `ebayTargetQuantity`/`price`. It blocks applying changes if physical inventory is lower than desired eBay quantity.

## Installation

Back up your current project first. Copy `backend/src/manager/sync.js`, `backend/server.js`, and `frontend/src/main.jsx` from this ZIP into your existing project. Do not overwrite your `.env`. Restart backend and frontend.

## Safe test

1. Open your Russia 2018 collection.
2. Click **Preview eBay changes**. Inspect differences and any blocking issues. Preview makes no changes to eBay.
3. Do **not** click **Apply changes to LIVE eBay** until you verify all quantities and prices are correct. That button updates live listings.
4. After a successful update, re-preview to verify. If a batch fails, re-preview before retrying.

## Limitations / follow-up

- The import currently defaults desired eBay quantity to `min(physicalQuantity, 1)`. **This may not equal the quantity currently on eBay.** Expect a potentially large first preview. Do not apply until you've reviewed all changes.
- `ReviseInventoryStatus` is used in batches of four. The eBay account/category may impose restrictions, especially for zero-quantity variations; an error stops subsequent batches and records the partial outcome.
- The UI shows the first 100 changes; the server preview includes all changes. For a large first sync, review the full API response before applying.
- This is a development implementation, not production hardened: changes made between preview and apply can alter the applied diff, and sales can occur during a sync. The server re-fetches the latest live state before writing.
- **Automatic sales deductions are NOT implemented yet.** The existing `/api/orders/poll` stages orders for reconciliation and does not decrement physical inventory. This avoids incorrect deductions until SKU/order matching and idempotent transactions are implemented and tested.
- This build has not been tested against your live eBay account; use the preview first.
