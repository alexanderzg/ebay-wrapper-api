import { database, objectId } from './db.js';
import { getItem, tradingCall } from '../ebayClient.js';
import { ObjectId } from 'mongodb';

const arr = v => v == null ? [] : Array.isArray(v) ? v : [v];

const err = (message, status = 400) => {
    const e = new Error(message);
    e.status = status;
    throw e;
};

const qty = v => Number(v);
const money = v => Number(v?.['#text'] ?? v);
const skuOf = v => String(v?.SKU ?? '');


// Read live variation quantities and prices. Never assume the cached listing payload is live state.

export async function previewSync(collectionId) {
    const db = await database();
    const cid = new ObjectId(objectId(collectionId));

    const listings = await db.collection('listings')
        .find({
            collectionId: cid,
            ebayItemId: { $exists: true }
        })
        .sort({ part: 1 })
        .toArray();

    if (!listings.length) err('No linked eBay listings', 404);

    const stickers = await db.collection('stickers')
        .find({ collectionId: cid })
        .toArray();

    const bySku = new Map(stickers.map(s => [s.sku, s]));

    const changes = [], issues = [], snapshots = [];

    for (const listing of listings) {
        const response = await getItem(listing.ebayItemId);
        const item = response.Item;

        if (String(item?.ItemID) !== String(listing.ebayItemId))
            err('eBay returned a mismatched ItemID', 502);

        if (item?.SellingStatus?.ListingStatus !== 'Active') {
            issues.push(`Part ${listing.part}: eBay listing is not active`);
            continue;
        }

        const live = arr(item?.Variations?.Variation);
        const expected = listing.payload?.variations || [];

        if (live.length !== expected.length) {
            issues.push(`Part ${listing.part}: variation count differs (live ${live.length}, expected ${expected.length})`);
            continue;
        }

        const liveBySku = new Map(live.map(v => [skuOf(v), v]));

        if (liveBySku.size !== live.length || liveBySku.has('')) {
            issues.push(`Part ${listing.part}: missing or duplicate live SKUs`);
            continue;
        }

        if (expected.some(v => !liveBySku.has(v.sku))) {
            issues.push(`Part ${listing.part}: live SKUs differ from the saved bucket`);
            continue;
        }

        snapshots.push({
            part: listing.part,
            itemId: String(listing.ebayItemId),
            variationCount: live.length
        });

        for (const v of expected) {
            const sticker = bySku.get(v.sku), remote = liveBySku.get(v.sku);

            if (!sticker) {
                issues.push(`Missing local SKU ${v.sku}`);
                continue;
            }

            const target = qty(sticker.ebayTargetQuantity),
                physical = qty(sticker.physicalQuantity);

            if (!Number.isInteger(target) || target < 0 || target > physical) {
                issues.push(`SKU ${v.sku}: target must be between 0 and physical quantity`);
                continue;
            }

            const currentQty = qty(remote.Quantity),
                currentPrice = money(remote.StartPrice),
                desiredPrice = Number(sticker.price);

            if (!Number.isInteger(currentQty) || currentQty < 0 || !Number.isFinite(currentPrice)) {
                issues.push(`SKU ${v.sku}: unreadable live quantity/price`);
                continue;
            }

            if (currentQty !== target || currentPrice !== desiredPrice) {
                changes.push({
                    itemId: String(listing.ebayItemId),
                    part: listing.part,
                    sku: v.sku,
                    number: sticker.number,
                    fromQuantity: currentQty,
                    toQuantity: target,
                    fromPrice: currentPrice,
                    toPrice: desiredPrice
                });
            }
        }
    }

    return {
        collectionId,
        checkedAt: new Date().toISOString(),
        snapshots,
        issues,
        changes,
        changeCount: changes.length,
        canApply: issues.length === 0
    };
}


// A separate, explicit confirmation is required. Refresh live state immediately before writing.

export async function applySync(collectionId, confirm) {
    if (confirm !== 'SYNC LIVE EBAY')
        err('Explicit confirmation required');

    const preview = await previewSync(collectionId);

    if (!preview.canApply)
        err(`Sync blocked: ${preview.issues.join('; ')}`, 409);

    const db = await database();
    const runId = new ObjectId();

    const lock = await db.collection('syncLocks')
        .updateOne(
            {
                _id: `collection:${collectionId}`,
                running: { $ne: true }
            },
            {
                $set: {
                    running: true,
                    runId,
                    startedAt: new Date()
                }
            },
            {
                upsert: true
            }
        )
        .catch(e => {
            if (e.code === 11000)
                err('Another sync is running', 409);

            throw e;
        });

    if (!lock.matchedCount && !lock.upsertedCount)
        err('Another sync is running', 409);

    const results = [];

    try {
        // ReviseInventoryStatus supports up to four InventoryStatus entries per request.

        for (let i = 0; i < preview.changes.length; i += 4) {
            const group = preview.changes.slice(i, i + 4);

            try {
                const response = await tradingCall('ReviseInventoryStatus', {
                    InventoryStatus: group.map(c => ({
                        ItemID: c.itemId,
                        SKU: c.sku,
                        Quantity: c.toQuantity,
                        StartPrice: c.toPrice.toFixed(2)
                    }))
                });

                results.push(...group.map(c => ({
                    sku: c.sku,
                    itemId: c.itemId,
                    ok: true,
                    ack: response.Ack
                })));

            } catch (e) {
                results.push(...group.map(c => ({
                    sku: c.sku,
                    itemId: c.itemId,
                    ok: false,
                    error: e.message,
                    details: e.details
                })));

                break; // Partial updates are possible; stop and re-preview before retrying.
            }
        }

        await db.collection('syncRuns').insertOne({
            collectionId: new ObjectId(objectId(collectionId)),
            createdAt: new Date(),
            preview,
            results
        });

        return {
            requested: preview.changeCount,
            updated: results.filter(r => r.ok).length,
            failed: results.filter(r => !r.ok).length,
            results,
            note: 'If a batch failed, re-preview live eBay state before retrying.'
        };

    } finally {
        await db.collection('syncLocks').updateOne(
            {
                _id: `collection:${collectionId}`,
                runId
            },
            {
                $set: {
                    running: false,
                    finishedAt: new Date()
                }
            }
        );
    }
}