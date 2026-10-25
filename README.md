# eBay Sticker Manager — integrated development baseline

Preserves the user's original eBay Trading API client, listing builder, data and scripts under `backend/`, and adds a MongoDB-backed REST API, private S3 intermediary and React UI.

## Quick start

1. Install Node.js 20+.
2. `cd backend && npm install && cp .env.example .env` and fill environment values. Set MongoDB Atlas URI, strong `ADMIN_API_KEY`, S3 bucket and AWS credentials (prefer IAM role), eBay OAuth variables.
3. `npm run dev` starts REST API at port 3000 and creates MongoDB unique indexes.
4. In another terminal: `cd frontend && npm install && npm run dev`.
5. In the UI set the API URL and the development API key, then upload `backend/data/russia2018_listing-data.csv` with a new slug/title/description.
6. Generate parts, then **link existing live Item IDs**. Never publish duplicates of already-live listings.
7. For photos, select a JPEG on a sticker. UI uploads to S3 and then asks backend to upload it to eBay.

## API (x-api-key required except /health)

- `GET /api/collections`
- `POST /api/collections/import` body `{slug,title,description,categoryId?,csv}` (CSV text)
- `GET /api/collections/:id/stickers`
- `PATCH /api/stickers/:id` body `{physicalQuantity?,ebayTargetQuantity?,price?,imageUrl?}`
- `POST /api/collections/:id/parts` (generate/update 250-sized buckets)
- `GET /api/collections/:id/parts`
- `POST /api/parts/:id/verify`
- `POST /api/parts/:id/publish` body `{confirm:"PUBLISH TEST LISTING"}` **creates LIVE listing**
- `POST /api/parts/:id/link` body `{ebayItemId:"..."}`
- `POST /api/images/presign` body `{filename:"RUS18-001.jpg",contentType:"image/jpeg"}`
- `POST /api/stickers/:id/image` body `{key:"stickers/...jpg"}`
- `POST /api/stickers/:id/upload-to-ebay`
- `POST /api/orders/poll` **stages orders only; no inventory deductions yet**

See `docs/limitations.md` before deployment. This release is an extensible foundation, not a fully tested production system.
