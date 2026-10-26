import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { readFile } from 'node:fs/promises';
import { database } from './src/manager/db.js';

import {
    collections,
    importCsv,
    stickersFor,
    patchSticker,
    buildParts,
    listParts,
    verifyPart,
    publishPart,
    linkExisting
} from './src/manager/service.js';

import {
    presignImage,
    attachImage,
    sendImageToEbay
} from './src/manager/images.js';

import { syncOrders } from './src/manager/orders.js';
import { previewSync, applySync } from './src/manager/sync.js';


const app = express();

app.disable('x-powered-by');

app.use(express.json({
    limit: '4mb'
}));

app.use(cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
}));


const route = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res))
        .then(result => {
            if (!res.headersSent) res.json(result)
        })
        .catch(next);


app.get('/health', (_req, res) =>
    res.json({ ok: true })
);


app.use('/api', (req, res, next) => {
    if (!process.env.ADMIN_API_KEY || process.env.ADMIN_API_KEY.length < 24)
        return res.status(503).json({
            error: 'Set a strong ADMIN_API_KEY (24+ characters)'
        });

    if (req.get('x-api-key') !== process.env.ADMIN_API_KEY)
        return res.status(401).json({
            error: 'Unauthorized'
        });

    next();
});


// Collections

app.get(
    '/api/collections',
    route(() => collections())
);

app.post(
    '/api/collections/import',
    route(req => importCsv(req.body))
);

app.get(
    '/api/collections/:id/stickers',
    route(req => stickersFor(req.params.id))
);

app.patch(
    '/api/stickers/:id',
    route(req => patchSticker(req.params.id, req.body))
);


// Listing Parts

app.post(
    '/api/collections/:id/parts',
    route(req => buildParts(req.params.id))
);

app.get(
    '/api/collections/:id/parts',
    route(req => listParts(req.params.id))
);

app.post(
    '/api/parts/:id/verify',
    route(req => verifyPart(req.params.id))
);

app.post(
    '/api/parts/:id/publish',
    route(req => publishPart(req.params.id, req.body.confirm))
);

app.post(
    '/api/parts/:id/link',
    route(req => linkExisting(req.params.id, req.body.ebayItemId))
);


// Images

app.post(
    '/api/images/presign',
    route(req => presignImage(req.body))
);

app.post(
    '/api/stickers/:id/image',
    route(req => attachImage(req.params.id, req.body.key))
);

app.post(
    '/api/stickers/:id/upload-to-ebay',
    route(req => sendImageToEbay(req.params.id))
);


// eBay Synchronization

app.get(
    '/api/collections/:id/sync-preview',
    route(req => previewSync(req.params.id))
);

app.post(
    '/api/collections/:id/sync-apply',
    route(req => applySync(req.params.id, req.body?.confirm))
);


// Orders

app.post(
    '/api/orders/poll',
    route(() => syncOrders())
);


// Error Handling

app.use((error, req, res, next) => {
    console.error(error);

    res.status(error.status || (error.code === 11000 ? 409 : 500))
        .json({
            error: error.message || 'Server error'
        });
});


// Server Startup

const port = Number(process.env.PORT || 3000);

await database();

app.listen(port, () =>
    console.log(`API listening on ${port}`)
);