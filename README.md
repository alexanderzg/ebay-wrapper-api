# Sticker Studio — CPSC 449

Single-seller eBay inventory and sales dashboard. React, Express, MongoDB Atlas, JWT, eBay Trading API and Frankfurter currency API. Optional existing S3 image upload integration.

## Local setup

Use Node.js 22. Copy `backend/.env.example` to `backend/.env` and fill in credentials. Generate separate random secrets (`openssl rand -hex 32`). Use an existing seller-owned fixed-price variation listing as `EBAY_REFERENCE_ITEM_ID` for publishing defaults. Never commit credentials.

```sh
cd backend
npm ci
npm start
```

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Bootstrap with the admin API key, then create admin and read-only user accounts.

## Architecture and data

React reads the private Express API with JWT. Express stores eBay snapshots in Atlas and polls eBay every 15 minutes when enabled. Frontend reads cached data every 30 seconds. Admin manual refresh and explicit live write operations contact eBay. Frankfurter rates are cached for an hour and used for USD sales conversions. S3 is optional for uploading JPEGs to eBay; existing HTTPS image URLs can also be imported in draft CSVs. S3 upload requires bucket credentials and CORS allowing PUT from the frontend origin.

Collections: `appUsers` (salted scrypt hashes, role), `ebayListingSnapshots` (item IDs and embedded variations), `salesOrders` (orders and lines), `newListingDrafts` (local CRUD), `listingDrafts` (pending variation edits), `sync_state` (sync metadata), `publish_history` and `listingPublishLocks` (write tracking).

## API endpoints

All `/api` routes require JWT or the bootstrap admin key. All writes require admin. Users can read listings and sales. JWT expires in eight hours.

| Method | Route | Purpose |
|---|---|---|
| POST | /auth/login | Login |
| GET | /api/me | Identity |
| GET | /api/ebay/listings | Cached active items |
| POST | /api/ebay/listings/refresh | Sync |
| GET/PUT | /api/ebay/listings/:id/draft | Read/save variation edits |
| GET | /api/ebay/listings/:id/review | Admin live comparison |
| POST | /api/ebay/listings/:id/publish | Publish selected edits |
| PATCH | /api/ebay/listings/:id | Revise title/description |
| POST | /api/ebay/listings/:id/end | End live listing |
| GET/POST | /api/new-drafts | List/create drafts |
| GET/PUT/DELETE | /api/new-drafts/:id | Read/update/delete draft |
| POST | /api/new-drafts/:id/verify | Verify without publishing |
| POST | /api/new-drafts/:id/publish | Publish draft |
| POST | /api/images/presign | Optional S3 upload |
| POST | /api/new-drafts/:id/image | Attach uploaded image |
| GET | /api/sales | Cached orders |
| POST | /api/sales/refresh | Import orders |
| GET | /api/rates | Currency rates |
| GET/POST | /api/users | List/create users |
| DELETE | /api/users/:id | Remove user |

## Render deployment

Create a Node web service from the GitHub repository root or use `render.yaml`. Build: `npm ci --prefix backend && npm ci --prefix frontend && npm run build --prefix frontend`. Start: `cd backend && npm start`. Set environment variables in Render, allow the service to reach Atlas, and use one instance to avoid duplicate polling. The backend serves the built React frontend on the same origin. Add the actual public URL and repository URL here after deployment. Free hosting may sleep and interrupt scheduled synchronization.

## Demo and limitations

Test login, 401 without credentials, 403 for a regular user attempting writes, local draft create/read/update/delete, cached listing and sales refresh, currency conversion, and two browser sessions updating automatically. Verify a new listing before publishing; only use a disposable listing for live edit/end tests. eBay production writes are real and may incur fees. Sales imports cover a rolling 29-day window and retain previously imported orders; gross totals are not profit and assume USD. Listing edits support SKU-based variations, not arbitrary variation restructuring. Existing images may be missing from eBay summary responses; optional admin media endpoint can retrieve them. Legacy features are not exposed. Live API credentials, deployment and full integration testing remain the student's responsibility. Add student/team names, actual deployment URL and presentation slides before submission.
