# eBay two-variation proof of concept

Node 20+. Production eBay account. **No live listing is published without an explicit confirmation request.**

## Setup
1. `npm install`; copy `.env.example` to `.env` and fill Client ID, Secret, exact RuName.
2. Configure the OAuth redirect in the eBay developer portal to point to `/callback` on an HTTPS-accessible server. eBay redirect URLs use a registered RuName; plain localhost HTTP may not be accepted. If you already have a refresh token with the necessary scopes, skip OAuth authorization and set it in `.env`.
3. `npm start`, open `/auth/start`, authorize, save the refresh token printed to the server console into `.env`, and restart.
4. Retrieve your existing payment, return, fulfillment policy IDs and inventory location key (the `/api/check` route lists fulfillment policies and locations; use eBay Account API for the other two policy types). Fill `.env`. A location must already exist and be enabled.
5. `GET /api/category` to inspect whether category 261328 enables `Number` for variations. This call requires the taxonomy scope; if denied, add `https://api.ebay.com/oauth/api_scope` to OAuth scopes and reauthorize.
6. Provide two variation images with acceptable HTTPS URLs in `listing.json`. The `coverImageUrl` is reserved for a later cover-photo experiment and is not currently sent to eBay: with `aspectsImageVariesBy`, eBay can reject a group whose image count exceeds its variation aspect values. Local image upload is deliberately not included in this minimal POC.
7. Adjust category, condition and descriptions to your account's requirements. Confirm category variation support before preparing.
8. `POST /api/prepare` with JSON `{}` to create 2 inventory items, group and 2 unpublished offers. Inspect errors and offers in eBay; this endpoint is NOT idempotent for offer creation, so do not blindly retry.
9. Only when you explicitly want a real, public listing, `POST /api/publish` with JSON `{"confirm":"PUBLISH POC-BRA14-TEST-01"}`.

## Important limitations
- This is a technical spike, not a production service: tokens are kept in memory, refresh token is manually stored in `.env`, OAuth state supports one in-flight authorization, no authentication protects the local endpoints, and offers are not reconciled on retry.
- `POST /api/prepare` creates real inventory records and unpublished offers in production. `POST /api/publish` creates a live listing with potential fees.
- Seller account, category, item condition, shipping policies, images and listing metadata may trigger eBay validation errors.
- This POC tests per-variation pictures only. The custom cover-photo requirement is not implemented yet; it needs a separate controlled experiment after the variation mapping works.
- This deliberately does not implement CSV, local image uploads, MongoDB, or two-way synchronization. Those come after API compatibility is proven.
- Never expose this Express server publicly as written.
