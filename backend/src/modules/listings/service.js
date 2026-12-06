import { database } from '../../manager/db.js';
import { tradingCall } from '../../ebayClient.js';
const many = value => value == null ? [] : Array.isArray(value) ? value : [value];
const text = value => String(value?.['#text'] ?? value ?? '');
const amount = value => {
    const n = Number(text(value));
    return Number.isFinite(n) ? n : null;
};
const num = value => {
    const n = Number(text(value));
    return Number.isFinite(n) ? n : 0;
};
// GetMyeBaySelling returns the seller's available active, sold and unsold history.
// eBay limits historical coverage; this is not a lifetime archive.
async function fetchSection(section) {
    const found = [];
    for (let page = 1; page <= 50; page++) {
        const response = await tradingCall('GetMyeBaySelling', {
            [section]: {
                Include: true, Pagination: {
                    EntriesPerPage: 100, PageNumber: page
                }
            },
            DetailLevel: 'ReturnAll'
        });
        const group = response[section];
        const items = many(group?.ItemArray?.Item);
        found.push(...items);
        const pages = num(group?.PaginationResult?.TotalNumberOfPages);
        if (!items.length || (pages && page >= pages) || (!pages && items.length < 100))
            break;
        if (page === 50)
            throw new Error(`${section}: reached 50-page safety limit; increase pagination before treating import as complete`);
    }
    return found;
}
function snapshot(item, section, at) {
    const ebayItemId = text(item.ItemID);
    if (!/^\d+$/.test(ebayItemId))
        return null;
    const variations = many(item.Variations?.Variation).map(v => ({
        sku: text(v.SKU),
        price: amount(v.StartPrice),
        listedQuantity: num(v.Quantity),
        soldQuantity: num(v.SellingStatus?.QuantitySold),
        // Quantity is not necessarily remaining inventory. Do not use it to restock.
        availableQuantity: Math.max(0, num(v.Quantity) - num(v.SellingStatus?.QuantitySold)),
        specifics: many(v.VariationSpecifics?.NameValueList).map(s => ({
            name: text(s.Name), values: many(s.Value).map(text)
        }))
    }));
    const imageUrls = [...new Set([
        ...many(item.PictureDetails?.PictureURL).map(text),
        text(item.PictureDetails?.GalleryURL)
    ].filter(Boolean))];
    const variationPictures = many(item.Variations?.Pictures?.VariationSpecificPictureSet).map(p => ({
        value: text(p.VariationSpecificValue), url: text(many(p.PictureURL)[0])
    }));
    for (const v of variations) {
        const value = v.specifics.find(s => s.name === 'Number')?.values?.[0];
        v.imageUrl = variationPictures.find(p => p.value === value)?.url || '';
    }
    return {
        imageUrl: imageUrls[0] || variationPictures[0]?.url || '',
        imageUrls,
        ebayItemId,
        title: text(item.Title),
        sku: text(item.SKU),
        listingStatus: text(item.SellingStatus?.ListingStatus) || section,
        sourceSection: section,
        price: amount(item.SellingStatus?.CurrentPrice ?? item.StartPrice),
        availableQuantity: num(item.QuantityAvailable),
        quantitySold: num(item.SellingStatus?.QuantitySold),
        currency: text(item.Currency),
        startTime: text(item.ListingDetails?.StartTime),
        endTime: text(item.ListingDetails?.EndTime),
        viewUrl: text(item.ListingDetails?.ViewItemURL),
        variations,
        fetchedAt: at
    };
}
let running = false;
export async function refreshListings() {
    if (running)
        return {
            skipped: true, reason: 'A listing refresh is already running'
        };
    running = true;
    const startedAt = new Date();
    try {
        const db = await database();
        const byId = new Map();
        const sections = {};
        for (const section of ['ActiveList']) {
            const items = await fetchSection(section);
            sections[section] = items.length;
            for (const item of items) {
                const record = snapshot(item, section, startedAt);
                if (!record)
                    continue;
                const existing = byId.get(record.ebayItemId);
                if (!existing || section === 'ActiveList')
                    byId.set(record.ebayItemId, record);
            }
        }
        for (const record of byId.values()) {
            const existing = await db
                .collection('ebayListingSnapshots')
                .findOne({ ebayItemId: record.ebayItemId });

            if (!existing) continue;

            if (!record.imageUrl) {
                record.imageUrl = existing.imageUrl || '';
            }

            if (!record.imageUrls.length) {
                record.imageUrls = existing.imageUrls || [];
            }

            for (const variation of record.variations) {
                if (!variation.imageUrl) {
                    const previous = existing.variations?.find(v =>
                        JSON.stringify(v.specifics) ===
                        JSON.stringify(variation.specifics)
                    );

                    variation.imageUrl = previous?.imageUrl || '';
                }
            }
        }
        if (byId.size) {
            await db.collection('ebayListingSnapshots').bulkWrite([...byId.values()].map(record => ({
                updateOne: {
                    filter: {
                        ebayItemId: record.ebayItemId
                    },
                    update: {
                        $set: record, $setOnInsert: {
                            createdAt: startedAt
                        }
                    },
                    upsert: true
                }
            })), {
                ordered: false
            });
        }
        await db.collection('ebayListingSnapshots').updateMany({
            sourceSection: 'ActiveList', fetchedAt: {
                $lt: startedAt
            }
        }, {
            $set: {
                sourceSection: 'Inactive', listingStatus: 'Ended'
            }
        });
        await db.collection('sync_state').updateOne({
            _id: 'ebay-listings'
        }, {
            $set: {
                lastSuccessAt: new Date(), counts: sections, imported: byId.size, lastError: null
            }
        }, {
            upsert: true
        });
        return {
            imported: byId.size, sections, refreshedAt: startedAt.toISOString()
        };
    }
    catch (error) {
        await (await database()).collection('sync_state').updateOne({
            _id: 'ebay-listings'
        }, {
            $set: {
                lastError: error.message, lastErrorAt: new Date()
            }
        }, {
            upsert: true
        });
        throw error;
    }
    finally {
        running = false;
    }
}
export async function getListings({ search = '', status = '', page = 1, limit = 50 } = {}) {
    const db = await database();
    const filter = {
        sourceSection: 'ActiveList'
    };
    if (status)
        filter.listingStatus = status;
    if (search)
        filter.$or = [
            {
                title: {
                    $regex: escapeRegex(search), $options: 'i'
                }
            },
            {
                ebayItemId: {
                    $regex: escapeRegex(search), $options: 'i'
                }
            },
            {
                sku: {
                    $regex: escapeRegex(search), $options: 'i'
                }
            }
        ];
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const safePage = Math.max(1, Number(page) || 1);
    const [items, total, state] = await Promise.all([
        db.collection('ebayListingSnapshots').find(filter).sort({
            fetchedAt: -1, ebayItemId: 1
        }).skip((safePage - 1) * safeLimit).limit(safeLimit).toArray(),
        db.collection('ebayListingSnapshots').countDocuments(filter),
        db.collection('sync_state').findOne({
            _id: 'ebay-listings'
        })
    ]);
    return {
        items, total, page: safePage, limit: safeLimit, lastSync: state?.lastSuccessAt ?? null, lastError: state?.lastError ?? null
    };
}
function escapeRegex(s) {
    return String(s).slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
export function startListingPolling() {
    const minutes = Number(process.env.EBAY_POLL_MINUTES || 15);
    if (!Number.isFinite(minutes) || minutes < 1)
        throw new Error('EBAY_POLL_MINUTES must be >= 1');
    // Single-process worker. Run only one backend instance with polling enabled.
    const tick = () => refreshListings().catch(e => console.error('[eBay listings poll]', e.message));
    tick();
    const timer = setInterval(tick, minutes * 60000);
    timer.unref?.();
    return () => clearInterval(timer);
}
