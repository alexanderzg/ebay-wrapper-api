import { database } from '../../manager/db.js';
import { getItem, tradingCall } from '../../ebayClient.js';
const bad = (message, status = 400) => {
    const e = new Error(message);
    e.status = status;
    throw e;
};
const many = x => x == null ? [] : Array.isArray(x) ? x : [x];
const val = x => String(x?.['#text'] ?? x ?? '');
const price = x => Number(val(x));
const round = x => Math.round(Number(x) * 100) / 100;
export async function getDraft(itemId) {
    if (!/^\d+$/.test(itemId))
        bad('Invalid item ID');
    const db = await database();
    const [snapshot, draft] = await Promise.all([
        db.collection('ebayListingSnapshots').findOne({
            ebayItemId: itemId
        }),
        db.collection('listingDrafts').findOne({
            ebayItemId: itemId
        })
    ]);
    if (!snapshot)
        bad('Refresh listings first; listing not found', 404);
    return {
        snapshot, draft: draft || {
            ebayItemId: itemId, changes: []
        }
    };
}
export async function saveDraft(itemId, input) {
    const { snapshot } = await getDraft(itemId);
    if (snapshot.sourceSection !== 'ActiveList')
        bad('Only active listings can be edited');
    const changes = input?.changes;
    if (!Array.isArray(changes) || changes.length > 250)
        bad('Invalid changes');
    const known = new Map(snapshot.variations.map(v => [v.sku, v]));
    if (!known.size)
        bad('This editor requires SKU-based variations');
    const seen = new Set();
    const clean = changes.map(c => {
        if (!c || typeof c.sku !== 'string' || !known.has(c.sku) || seen.has(c.sku))
            bad('Unknown or duplicate variation SKU');
        seen.add(c.sku);
        const out = {
            sku: c.sku
        };
        if (c.price !== undefined && c.price !== null && c.price !== '') {
            if (!Number.isFinite(Number(c.price)) || Number(c.price) <= 0)
                bad('Invalid price for ' + c.sku);
            out.price = round(c.price);
        }
        if (c.quantity !== undefined && c.quantity !== null && c.quantity !== '') {
            if (!Number.isInteger(Number(c.quantity)) || Number(c.quantity) < 0)
                bad('Invalid quantity for ' + c.sku);
            out.quantity = Number(c.quantity);
        }
        if (out.price === undefined && out.quantity === undefined)
            bad('No changes for ' + c.sku);
        return out;
    });
    const db = await database();
    await db.collection('listingDrafts').updateOne({
        ebayItemId: itemId
    }, {
        $set: {
            changes: clean, updatedAt: new Date()
        }, $setOnInsert: {
            createdAt: new Date()
        }
    }, {
        upsert: true
    });
    return getDraft(itemId);
}
export async function reviewDraft(itemId) {
    const { draft } = await getDraft(itemId);
    const response = await getItem(itemId);
    const item = response.Item;
    if (!item)
        bad('eBay did not return the listing');
    const live = new Map(many(item.Variations?.Variation).map(v => [val(v.SKU), v]));
    const changes = (draft.changes || []).map(c => {
        const v = live.get(c.sku);
        const sold = Number(val(v?.SellingStatus?.QuantitySold) || 0);
        const current = v ? {
            price: price(v.StartPrice), quantity: Math.max(0, Number(val(v.Quantity) || 0) - sold)
        } : null;
        return {
            ...c, current, valid: !!v
        };
    });
    return {
        ebayItemId: itemId, title: val(item.Title), changes
    };
}
export async function publishDraft(itemId, input) {
    if (input?.confirm !== 'PUBLISH SELECTED CHANGES')
        bad('Explicit publication confirmation required');
    const selected = input?.selected;
    if (!Array.isArray(selected) || !selected.length || selected.length > 250)
        bad('Select at least one change');
    const db = await database();
    const lock = await db.collection('listingPublishLocks').findOneAndUpdate({
        _id: itemId, locked: {
            $ne: true
        }
    }, {
        $set: {
            locked: true, at: new Date()
        }
    }, {
        upsert: true, returnDocument: 'after'
    }).catch(e => {
        if (e.code === 11000)
            bad('Publication already in progress', 409);
        throw e;
    });
    if (!lock)
        bad('Publication already in progress', 409);
    const completed = [];
    try {
        const review = await reviewDraft(itemId);
        const draftMap = new Map(review.changes.map(c => [c.sku, c]));
        const updates = [];
        for (const choice of selected) {
            const c = draftMap.get(choice?.sku);
            if (!c || !c.valid)
                bad('Selected SKU is not in current eBay listing: ' + choice?.sku);
            const fields = Array.isArray(choice.fields) ? choice.fields : [];
            if (!fields.length || fields.some(f => !['price', 'quantity'].includes(f)))
                bad('Invalid selected fields');
            const change = {
                SKU: c.sku, ItemID: itemId
            };
            if (fields.includes('price')) {
                if (c.price === undefined)
                    bad('No draft price for ' + c.sku);
                change.StartPrice = c.price;
            }
            if (fields.includes('quantity')) {
                if (c.quantity === undefined)
                    bad('No draft quantity for ' + c.sku);
                change.Quantity = c.quantity;
            }
            updates.push({
                change, fields
            });
        }
        // ReviseInventoryStatus supports up to four InventoryStatus elements per call.
        // A failed/ambiguous call leaves remaining draft changes untouched for manual inspection.
        for (let i = 0; i < updates.length; i += 4) {
            const batch = updates.slice(i, i + 4);
            await tradingCall('ReviseInventoryStatus', {
                InventoryStatus: batch.map(x => x.change)
            });
            completed.push(...batch);
        }
        const existing = await db.collection('listingDrafts').findOne({
            ebayItemId: itemId
        });
        const remaining = (existing?.changes || []).flatMap(c => {
            const done = completed.find(x => x.change.SKU === c.sku);
            if (!done)
                return [c];
            const next = {
                ...c
            };
            for (const f of done.fields)
                delete next[f];
            return next.price === undefined && next.quantity === undefined ? [] : [next];
        });
        await db.collection('listingDrafts').updateOne({
            ebayItemId: itemId
        }, {
            $set: {
                changes: remaining, updatedAt: new Date()
            }
        });
        await db.collection('publish_history').insertOne({
            ebayItemId: itemId, changes: completed.map(x => x.change), at: new Date(), status: 'success'
        });
        for (const { change } of completed) {
            const fields = {};
            if (change.StartPrice !== undefined)
                fields['variations.$.price'] = change.StartPrice;
            if (change.Quantity !== undefined)
                fields['variations.$.availableQuantity'] = change.Quantity;
            await db.collection('ebayListingSnapshots').updateOne({
                ebayItemId: itemId, 'variations.sku': change.SKU
            }, {
                $set: fields
            });
        }
        return {
            published: completed.length, remaining: remaining.length
        };
    }
    catch (e) {
        await db.collection('publish_history').insertOne({
            ebayItemId: itemId, changes: completed.map(x => x.change), at: new Date(), status: 'partial-or-failed', error: e.message
        });
        if (completed.length)
            e.message += ` (${completed.length} variation updates confirmed; refresh eBay before retrying)`;
        throw e;
    }
    finally {
        await db.collection('listingPublishLocks').updateOne({
            _id: itemId
        }, {
            $set: {
                locked: false
            }
        });
    }
}
