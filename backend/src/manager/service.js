import { ObjectId } from 'mongodb';
import { parse } from 'csv-parse/sync';
import { database, objectId } from './db.js';
import { buildListingItem } from '../listingBuilder.js';
import { verifyFixedPriceItem, addFixedPriceItem, getItem } from '../ebayClient.js';
import { readFile } from 'node:fs/promises';


const oid = (id) => new ObjectId(objectId(id));

const fail = (message, status = 400) => {
    const e = new Error(message);
    e.status = status;
    throw e;
};

const clean = (doc) => JSON.parse(JSON.stringify(doc));


export async function collections() {
    return clean(
        await (await database())
            .collection('collections')
            .find()
            .sort({ createdAt: -1 })
            .toArray()
    );
}


export async function importCsv({
    slug,
    title,
    description,
    categoryId = '261328',
    csv
}) {
    if (!/^[a-z0-9-]{2,60}$/.test(slug || ''))
        fail('slug must be lowercase letters, numbers or hyphens');

    if (!title?.trim() || !description?.trim())
        fail('title and description required');

    if (typeof csv !== 'string' || Buffer.byteLength(csv) > 3_000_000)
        fail('CSV text missing or too large');

    const rows = parse(csv, {
        columns: true,
        skip_empty_lines: true,
        bom: true,
        trim: true
    });

    if (!rows.length || rows.length > 10000)
        fail('CSV must have 1 to 10000 rows');

    const seen = new Set(), seenSku = new Set();

    const stickers = rows.map((r, i) => {
        const number = String(r.number ?? '').trim();
        const sku = String(r.sku ?? '').trim();

        const price = Number(r.price);
        const physicalQuantity = Number(r.quantity);

        if (!number || !sku || seen.has(number) || seenSku.has(sku))
            fail(`Invalid or duplicate number/SKU on row ${i + 2}`);

        if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(physicalQuantity) || physicalQuantity < 0)
            fail(`Invalid price or quantity on row ${i + 2}`);

        seen.add(number);
        seenSku.add(sku);

        return {
            number,
            label: r.label || '',
            sku,
            price: price.toFixed(2),
            physicalQuantity,
            ebayTargetQuantity: Math.min(physicalQuantity, 1),
            imageUrl: r.imageUrl || '',
            s3Key: '',
            updatedAt: new Date()
        };
    });

    const db = await database();

    // Collection insert is atomic; duplicate slug is rejected. Partial imports are marked as failed.

    const collection = {
        slug,
        title,
        description,
        categoryId: String(categoryId),
        status: 'importing',
        createdAt: new Date()
    };

    let id;

    try {
        const result = await db.collection('collections').insertOne(collection);
        id = result.insertedId;
    } catch (e) {
        if (e.code === 11000)
            fail('Collection already exists', 409);

        throw e;
    }

    try {
        await db.collection('stickers').insertMany(
            stickers.map(s => ({
                ...s,
                collectionId: id
            })),
            {
                ordered: true
            }
        );

        await db.collection('collections').updateOne(
            { _id: id },
            {
                $set: {
                    status: 'ready',
                    count: stickers.length
                }
            }
        );

    } catch (e) {
        await db.collection('stickers').deleteMany({
            collectionId: id
        });

        await db.collection('collections').deleteOne({
            _id: id
        });

        throw e;
    }

    return {
        collectionId: String(id),
        count: stickers.length
    };
}


export async function stickersFor(collectionId) {
    const db = await database();

    return clean(
        await db.collection('stickers')
            .find({ collectionId: oid(collectionId) })
            .sort({ number: 1 })
            .toArray()
    );
}


export async function patchSticker(id, body) {
    const $set = {
        updatedAt: new Date()
    };

    if (body.physicalQuantity !== undefined) {
        if (!Number.isInteger(body.physicalQuantity) || body.physicalQuantity < 0)
            fail('Invalid physicalQuantity');

        $set.physicalQuantity = body.physicalQuantity;
    }

    if (body.ebayTargetQuantity !== undefined) {
        if (!Number.isInteger(body.ebayTargetQuantity) || body.ebayTargetQuantity < 0)
            fail('Invalid ebayTargetQuantity');

        $set.ebayTargetQuantity = body.ebayTargetQuantity;
    }

    if (body.price !== undefined) {
        if (!Number.isFinite(Number(body.price)) || Number(body.price) <= 0)
            fail('Invalid price');

        $set.price = Number(body.price).toFixed(2);
    }

    if (body.imageUrl !== undefined) {
        if (body.imageUrl && !/^https:\/\//.test(body.imageUrl))
            fail('Invalid imageUrl');

        $set.imageUrl = body.imageUrl;
    }

    const db = await database();

    const result = await db.collection('stickers').findOneAndUpdate(
        { _id: oid(id) },
        { $set },
        { returnDocument: 'after' }
    );

    if (!result)
        fail('Sticker not found', 404);

    return clean(result);
}


const numeric = (n) => /^\d+$/.test(n) ? Number(n) : Number.MAX_SAFE_INTEGER;


export async function buildParts(collectionId) {
    const db = await database();

    const collection = await db.collection('collections').findOne({
        _id: oid(collectionId)
    });

    if (!collection)
        fail('Collection not found', 404);

    const stickers = (
        await db.collection('stickers')
            .find({ collectionId: collection._id })
            .toArray()
    ).sort((a, b) => numeric(a.number) - numeric(b.number));

    const parts = [];

    for (let i = 0; i < stickers.length; i += 250) {
        const part = 1 + Math.floor(i / 250),
            batch = stickers.slice(i, i + 250);

        const payload = {
            title: `${collection.title} Part ${part}`,
            description: collection.description,
            categoryId: collection.categoryId,
            variations: batch.map(s => ({
                number: s.number,
                ...(s.label ? { label: s.label } : {}),
                sku: s.sku,
                price: s.price,
                quantity: s.ebayTargetQuantity,
                ...(s.imageUrl ? { imageUrl: s.imageUrl } : {})
            }))
        };

        if (payload.title.length > 80)
            fail('Generated listing title exceeds 80 characters');

        await db.collection('listings').updateOne(
            {
                collectionId: collection._id,
                part
            },
            {
                $setOnInsert: {
                    collectionId: collection._id,
                    part,
                    createdAt: new Date(),
                    status: 'draft'
                },
                $set: {
                    payload,
                    updatedAt: new Date()
                }
            },
            {
                upsert: true
            }
        );

        parts.push({
            part,
            count: batch.length
        });
    }

    return parts;
}


export async function listParts(collectionId) {
    return clean(
        await (await database())
            .collection('listings')
            .find({ collectionId: oid(collectionId) })
            .sort({ part: 1 })
            .toArray()
    );
}


const defaults = () =>
    readFile(
        new URL('../../../listing-defaults.json', import.meta.url),
        'utf8'
    ).then(JSON.parse);


export async function verifyPart(id) {
    const listing = await (await database())
        .collection('listings')
        .findOne({ _id: oid(id) });

    if (!listing)
        fail('Listing not found', 404);

    return verifyFixedPriceItem(
        buildListingItem(listing.payload, await defaults())
    );
}


export async function publishPart(id, confirm) {
    if (confirm !== 'PUBLISH TEST LISTING')
        fail('Explicit confirmation required');

    const db = await database(),
        listing = await db.collection('listings').findOne({
            _id: oid(id)
        });

    if (!listing)
        fail('Listing not found', 404);

    if (listing.ebayItemId || listing.status === 'publishing')
        fail('Listing already published or publication in progress', 409);

    const lock = await db.collection('listings').updateOne(
        {
            _id: listing._id,
            status: 'draft'
        },
        {
            $set: {
                status: 'publishing',
                updatedAt: new Date()
            }
        }
    );

    if (!lock.modifiedCount)
        fail('Listing is not in draft state', 409);

    try {
        const item = buildListingItem(listing.payload, await defaults());

        const verification = await verifyFixedPriceItem(item);
        const result = await addFixedPriceItem(item);

        if (!result.ItemID)
            throw new Error('eBay returned no ItemID; inspect account before retry');

        await db.collection('listings').updateOne(
            { _id: listing._id },
            {
                $set: {
                    status: 'published',
                    ebayItemId: String(result.ItemID),
                    updatedAt: new Date()
                }
            }
        );

        return {
            itemId: String(result.ItemID),
            verification,
            result
        };

    } catch (error) {
        // Deliberately leave as publishing: ambiguous network errors may mean the item exists.

        await db.collection('listings').updateOne(
            { _id: listing._id },
            {
                $set: {
                    lastError: error.message
                }
            }
        );

        throw error;
    }
}


export async function linkExisting(id, itemId) {
    if (!/^\d+$/.test(String(itemId)))
        fail('Invalid itemId');

    await getItem(itemId); // Confirm it exists; seller ownership must be checked separately.

    const db = await database();

    const listing = await db.collection('listings').findOne({
        _id: oid(id)
    });

    if (!listing)
        fail('Listing not found', 404);

    if (listing.ebayItemId)
        fail('Listing already linked', 409);

    await db.collection('listings').updateOne(
        { _id: listing._id },
        {
            $set: {
                ebayItemId: String(itemId),
                status: 'published',
                updatedAt: new Date()
            }
        }
    );

    return {
        linked: true,
        itemId: String(itemId)
    };
}