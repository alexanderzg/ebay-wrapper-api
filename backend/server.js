import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { database } from './src/manager/db.js';
import { refreshListings, getListings, startListingPolling } from './src/modules/listings/service.js';
import { getDraft, saveDraft, reviewDraft, publishDraft } from './src/modules/listings/drafts.js';
import { login, parseToken, listUsers, addUser, removeUser } from './src/modules/users.js';
import { listNewDrafts, createNewDraft, getNewDraft, updateNewDraft, deleteNewDraft, uploadDraftImage, publishNewDraft } from './src/modules/listings/newDrafts.js';
import { refreshSales, getSales } from './src/modules/sales.js';
import { endListing } from './src/modules/listings/end.js';
import { loadListingMedia } from './src/modules/listings/media.js';
import { presignImage } from './src/manager/images.js';
import { reviseDetails } from './src/modules/listings/details.js';
import { rates } from './src/modules/rates.js';
import { fileURLToPath } from 'node:url';
const app = express();
app.disable('x-powered-by');
app.use(express.json({
    limit: '4mb'
}));
app.use(cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
}));
const route = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res))
    .then(result => {
    if (!res.headersSent)
        res.json(result);
})
    .catch(next);
app.get('/health', (_req, res) => res.json({
    ok: true
}));
app.post('/auth/login', route(req => login(req.body)));
app.use('/api', (req, res, next) => {
    const bearer = req.get('authorization')?.replace(/^Bearer\s+/i, '');
    const identity = bearer ? parseToken(bearer) : null;
    if (identity) {
        req.user = identity;
        return next();
    }
    const key = req.get('x-api-key');
    if (process.env.ADMIN_API_KEY?.length >= 24 && key === process.env.ADMIN_API_KEY) {
        req.user = {
            id: 'bootstrap-admin', role: 'admin', email: 'Administrator'
        };
        return next();
    }
    return res.status(401).json({
        error: 'Sign in required'
    });
});
const adminOnly = (req, res, next) => req.user?.role === 'admin' ? next() : res.status(403).json({
    error: 'Admin only'
});
app.get('/api/me', route(req => req.user));
app.get('/api/users', adminOnly, route(() => listUsers()));
app.post('/api/users', adminOnly, route(req => addUser(req.body)));
app.delete('/api/users/:id', adminOnly, route(req => removeUser(req.params.id)));
app.get('/api/new-drafts', route(req => listNewDrafts(req.user)));
app.post('/api/new-drafts', adminOnly, route(req => createNewDraft(req.body, req.user)));
app.get('/api/new-drafts/:id', route(req => getNewDraft(req.params.id, req.user)));
app.put('/api/new-drafts/:id', adminOnly, route(req => updateNewDraft(req.params.id, req.body, req.user)));
app.delete('/api/new-drafts/:id', adminOnly, route(req => deleteNewDraft(req.params.id, req.user)));
app.post('/api/new-drafts/:id/image', adminOnly, route(req => uploadDraftImage(req.params.id, req.body, req.user)));
app.post('/api/new-drafts/:id/verify', adminOnly, route(req => publishNewDraft(req.params.id, req.body, req.user, true)));
app.post('/api/new-drafts/:id/publish', adminOnly, route(req => publishNewDraft(req.params.id, req.body, req.user)));
app.get('/api/sales', route(req => getSales(req.query)));
app.post('/api/sales/refresh', adminOnly, route(() => refreshSales()));
// Read-only eBay listing dashboard; existing routes remain intact.
app.get('/api/ebay/listings', route(req => getListings(req.query)));
app.post('/api/ebay/listings/refresh', adminOnly, route(() => refreshListings()));
// Editable local drafts for existing eBay variations; explicit review and publish.
app.post('/api/ebay/listings/:id/media', adminOnly, route(req => loadListingMedia(req.params.id)));
app.get('/api/ebay/listings/:id/draft', route(req => getDraft(req.params.id)));
app.put('/api/ebay/listings/:id/draft', adminOnly, route(req => saveDraft(req.params.id, req.body)));
app.get('/api/ebay/listings/:id/review', adminOnly, route(req => reviewDraft(req.params.id)));
app.patch('/api/ebay/listings/:id', adminOnly, route(req => reviseDetails(req.params.id, req.body)));
app.post('/api/ebay/listings/:id/end', adminOnly, route(req => endListing(req.params.id, req.body)));
app.post('/api/ebay/listings/:id/publish', adminOnly, route(req => publishDraft(req.params.id, req.body)));
app.post('/api/images/presign', adminOnly, route(req => presignImage(req.body)));
app.get('/api/rates', route(() => rates()));
app.use('/api', (_req, res) => res.status(404).json({
    error: 'Unknown endpoint'
}));
app.use(express.static(fileURLToPath(new URL('../frontend/dist/', import.meta.url))));
// Error Handling
app.use((error, req, res, next) => {
    console.error(error);
    res.status(error.status >= 400 && error.status <= 599 ? error.status : (error.code === 11000 ? 409 : 500))
        .json({
        error: error.message || 'Server error'
    });
});
// Server Startup
const port = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || !process.env.ADMIN_API_KEY || process.env.ADMIN_API_KEY.length < 24) {
    throw new Error('Configure JWT_SECRET (32+ characters) and ADMIN_API_KEY (24+ characters)');
}
await database();
app.listen(port, () => {
    console.log(`API listening on ${port}`);
    if (process.env.EBAY_POLL_ENABLED === 'true') {
        startListingPolling();
        const syncSales = () => refreshSales().catch(error => console.error('Sales sync:', error.message));
        syncSales();
        setInterval(syncSales, Number(process.env.EBAY_POLL_MINUTES || 15) * 60000).unref();
    }
});
