# Sticker Studio — CPSC 449

**Developer:** Alex Zarate  
**Course:** CPSC 449 — Web Back-End Engineering  
**Live Application:** https://sticker-studio-9ni6.onrender.com

## Project Overview

Sticker Studio is a single-seller eBay inventory and sales management application designed to simplify the management of collectible stickers. It provides a centralized dashboard for managing listings, inventory, pricing, sales, and user access through integration with eBay's production APIs.

## Major Features

- Inventory and sales management dashboard.
- Create, verify, publish, revise, and end eBay listings.
- Manage variation prices and quantities.
- Create, read, update, and delete local listing drafts.
- Import listing variations through CSV files.
- Upload images directly to eBay.
- Search and filter listings and sales.
- Automatic inventory and sales synchronization.
- International currency conversion.
- User authentication and role-based access control.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Node.js 22, Express.js |
| Database | MongoDB Atlas |
| Authentication | JWT, scrypt |
| External APIs | eBay Trading API, eBay Media API, Frankfurter |
| Deployment | Render |
| Version Control | Git, GitHub |

## API Integrations

### Public API — Frankfurter

Provides currency exchange rates for converting USD sales totals into EUR and PEN. Exchange rates are cached for one hour to reduce unnecessary requests.

### Private API — Sticker Studio REST API

A custom Express REST API that provides authenticated access to inventory, sales, listing drafts, and user management. Protected endpoints enforce JWT authentication and role-based permissions.

### Private API — eBay Trading API

Provides authenticated access to eBay listings, inventory, variations, and sales orders. Administrative operations support creating, verifying, revising, and ending listings.

### Private API — eBay Media API

Supports uploading listing images directly to eBay-hosted storage.

eBay integrations use OAuth 2.0 authentication. API credentials and tokens are stored in environment variables and are never exposed to the frontend.

## Backend Architecture

The React frontend communicates with the Express backend through REST endpoints. The backend separates authentication, database access, API integration, listing management, sales management, and user management into dedicated modules.

MongoDB Atlas provides persistent storage for application data and cached eBay records. The backend communicates directly with external APIs, keeping credentials and business logic on the server.

In production, Express serves the compiled React frontend, allowing the frontend and backend to operate under the same origin.

## Database Design

The application uses MongoDB Atlas with the following collections:

| Collection | Purpose |
|---|---|
| `appUsers` | User accounts, password hashes, and roles |
| `ebayListingSnapshots` | Cached eBay listings and variations |
| `salesOrders` | Imported sales orders and transaction details |
| `newListingDrafts` | Locally managed listing drafts |
| `listingDrafts` | Pending variation changes |
| `sync_state` | Synchronization status and timestamps |
| `publish_history` | Listing publication history |
| `listingPublishLocks` | Concurrent publication protection |

Complete database-backed CRUD operations are implemented through the listing draft workflow. Administrators can create, retrieve, modify, and delete drafts before publishing them to eBay.

## Authentication and Authorization

The application uses JWT authentication with an eight-hour token expiration. User passwords are protected using salted scrypt hashes.

Two roles are supported:

| Permission | Admin | User |
|---|---|---|
| View dashboard | Yes | Yes |
| View listings | Yes | Yes |
| View sales | Yes | Yes |
| Manage listing drafts | Yes | No |
| Publish and revise listings | Yes | No |
| End listings | Yes | No |
| Manually synchronize data | Yes | No |
| Manage user accounts | Yes | No |

Protected endpoints enforce authorization on the backend. Unauthenticated requests return HTTP 401, while unauthorized operations return HTTP 403.

An administrator API key supports initial administrative access and account creation.

## Automatic Synchronization

The backend automatically synchronizes eBay listings and sales every 15 minutes when polling is enabled.

The frontend retrieves updated cached data every 30 seconds, allowing relevant changes to appear without requiring a full page refresh.

Administrators can also manually initiate synchronization.

MongoDB caching reduces unnecessary external API requests and improves application responsiveness.

## Environment Variables

Configure the following variables in `backend/.env` for local development or in the Render environment settings for production.

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `MONGODB_DB` | Database name (`ebay_sticker_manager`) |
| `EBAY_CLIENT_ID` | eBay production application ID |
| `EBAY_CLIENT_SECRET` | eBay production application secret |
| `EBAY_RUNAME` | eBay application redirect name |
| `EBAY_REFRESH_TOKEN` | eBay OAuth refresh token |
| `JWT_SECRET` | JWT signing secret, minimum 32 characters |
| `ADMIN_API_KEY` | Bootstrap administrator key, minimum 24 characters |
| `EBAY_POLL_ENABLED` | Enables automatic synchronization (`true` or `false`) |
| `EBAY_POLL_MINUTES` | Synchronization interval (`15`) |
| `PORT` | Backend port, defaults to `3000` locally |
| `FRONTEND_ORIGIN` | Development frontend origin, defaults to `http://localhost:5173` |

Generate separate random values for the JWT secret and administrator key:

```sh
openssl rand -hex 32
```

Never commit environment files, credentials, or authentication tokens to GitHub.

## Local Setup

### Prerequisites

- Node.js 22
- npm
- MongoDB Atlas account and database access
- eBay Developer account with production API credentials

Create `backend/.env` and configure the required environment variables.

Ensure MongoDB Atlas allows connections from your development environment.

### Start the Backend

```sh
cd backend
npm ci
npm start
```

### Start the Frontend

In a separate terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173.

Use the administrator API key for initial access, then create administrator and read-only user accounts.

### Run a Production Build Locally

From the repository root:

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
cd backend
npm start
```

Open http://localhost:3000.

## API Endpoints

All `/api` endpoints require authentication. Administrative operations additionally require the admin role.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Application health check |
| POST | `/auth/login` | User authentication |
| GET | `/api/me` | Current user identity |
| GET | `/api/ebay/listings` | Retrieve cached listings |
| POST | `/api/ebay/listings/refresh` | Synchronize listings |
| POST | `/api/ebay/listings/:id/media` | Retrieve listing images |
| GET | `/api/ebay/listings/:id/draft` | Retrieve variation draft |
| PUT | `/api/ebay/listings/:id/draft` | Save variation changes |
| GET | `/api/ebay/listings/:id/review` | Review pending changes |
| POST | `/api/ebay/listings/:id/publish` | Publish variation changes |
| PATCH | `/api/ebay/listings/:id` | Revise listing details |
| POST | `/api/ebay/listings/:id/end` | End listing |
| GET | `/api/new-drafts` | Retrieve listing drafts |
| POST | `/api/new-drafts` | Create listing draft |
| GET | `/api/new-drafts/:id` | Retrieve listing draft |
| PUT | `/api/new-drafts/:id` | Update listing draft |
| DELETE | `/api/new-drafts/:id` | Delete listing draft |
| POST | `/api/new-drafts/:id/image` | Upload image to eBay |
| POST | `/api/new-drafts/:id/verify` | Verify listing |
| POST | `/api/new-drafts/:id/publish` | Publish new listing |
| GET | `/api/sales` | Retrieve cached sales |
| POST | `/api/sales/refresh` | Synchronize sales |
| GET | `/api/rates` | Retrieve exchange rates |
| GET | `/api/users` | Retrieve user accounts |
| POST | `/api/users` | Create user account |
| DELETE | `/api/users/:id` | Delete user account |

## Render Deployment

The application is deployed as a single Node.js web service using Render and the `render.yaml` Blueprint configuration.

**Production URL:** https://sticker-studio-9ni6.onrender.com

**Health Check:** https://sticker-studio-9ni6.onrender.com/health

### Build Command

```sh
npm ci --prefix backend && npm ci --prefix frontend && npm run build --prefix frontend
```

### Start Command

```sh
cd backend && npm start
```

Production credentials are configured through Render environment variables. MongoDB Atlas network access must allow connections from the Render service.

A single backend instance is used to prevent duplicate scheduled synchronization.

## Security

- JWT-based authentication.
- Salted password hashing using scrypt.
- Backend-enforced role-based access control.
- Protected administrative endpoints.
- Environment-based credential management.
- OAuth 2.0 authentication for eBay integration.
- HTTPS communication in production.
- Publication locks to prevent concurrent listing updates.

Live eBay write operations should only be demonstrated using designated test listings because production operations affect actual seller inventory.

## Known Limitations

- Render's free hosting tier may suspend the application during inactivity, temporarily interrupting scheduled synchronization.
- Sales synchronization imports orders from the previous 90 days and retains previously imported records.
- Sales totals represent gross sales rather than net profit.
- Currency conversion assumes USD as the source currency.
- Variation updates rely on SKU-based identification.
- Arbitrary restructuring of existing listing variations is not supported.
- Listing images may require additional eBay API requests.
- The application is designed for a single eBay seller account.
- External API availability, rate limits, and eBay policies may affect functionality.

## Version Control

Git and GitHub are used throughout development to maintain source code, track implementation changes, manage branches, and support deployment through Render.

## Academic Project

Developed for CPSC 449 — Web Back-End Engineering at California State University, Fullerton.

The project demonstrates REST API development, external API integration, database management, authentication, authorization, automatic data synchronization, cloud deployment, and version control through a practical e-commerce management application.