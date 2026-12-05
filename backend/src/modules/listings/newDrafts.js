import { ObjectId } from 'mongodb';
import { randomUUID } from 'node:crypto';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { database } from '../../manager/db.js';
import { presignImage } from '../../manager/images.js';
import { uploadSiteHostedPicture, getItem, verifyFixedPriceItem, addFixedPriceItem } from '../../ebayClient.js';
import { buildListingItem } from '../../listingBuilder.js';
const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), {
        status
    });
};
const validId = id => {
    if (!ObjectId.isValid(id))
        fail('Invalid draft ID');
    return new ObjectId(id);
};
const s3 = new S3Client({
    region: process.env.AWS_REGION || 'us-west-2'
});
const url = s => typeof s === 'string' && /^https:\/\//i.test(s);
const clean = input => {
    if (!input || typeof input !== 'object')
        fail('Invalid draft');
    const title = String(input.title || '').trim(), description = String(input.description || '').trim();
    if (!title || title.length > 80)
        fail('Title required (maximum 80 characters)');
    if (!description)
        fail('Description required');
    const categoryId = String(input.categoryId || '261328');
    if (!/^\d+$/.test(categoryId))
        fail('Invalid category');
    if (!Array.isArray(input.variations) || !input.variations.length || input.variations.length > 250)
        fail('1–250 variations required');
    const seen = new Set(), skus = new Set();
    const variations = input.variations.map((v, i) => {
        const number = String(v.number ?? '').trim(), sku = String(v.sku ?? '').trim();
        const price = Number(v.price), quantity = Number(v.quantity);
        if (!number || !sku || seen.has(number) || skus.has(sku))
            fail(`Missing/duplicate number or SKU on row ${i + 1}`);
        if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(quantity) || quantity < 0)
            fail(`Invalid price or quantity on row ${i + 1}`);
        seen.add(number);
        skus.add(sku);
        if (v.imageUrl && !url(v.imageUrl))
            fail(`Invalid image URL on row ${i + 1}`);
        return {
            number, sku, label: String(v.label || ''), price: Math.round(price * 100) / 100, quantity, imageUrl: String(v.imageUrl || ''), s3Key: String(v.s3Key || '')
        };
    });
    return {
        title, description, categoryId, variations, coverImageUrl: url(input.coverImageUrl) ? input.coverImageUrl : '', status: 'draft'
    };
};
export async function listNewDrafts(user) {
    const db = await database();
    return db.collection('newListingDrafts').find(user.role === 'admin' ? {} : {
        ownerId: user.id
    }).sort({
        updatedAt: -1
    }).limit(300).toArray();
}
export async function createNewDraft(input, user) {
    const db = await database();
    const draft = clean(input);
    const now = new Date();
    const r = await db.collection('newListingDrafts').insertOne({
        ...draft, ownerId: user.id, createdAt: now, updatedAt: now
    });
    return {
        ...draft, _id: r.insertedId
    };
}
export async function getNewDraft(id, user) {
    const db = await database();
    const d = await db.collection('newListingDrafts').findOne({
        _id: validId(id)
    });
    if (!d)
        fail('Draft not found', 404);
    if (user.role !== 'admin' && d.ownerId !== user.id)
        fail('Forbidden', 403);
    return d;
}
export async function updateNewDraft(id, input, user) {
    const old = await getNewDraft(id, user);
    if (old.status !== 'draft')
        fail('Published drafts cannot be edited');
    const draft = clean(input);
    await (await database()).collection('newListingDrafts').updateOne({
        _id: old._id
    }, {
        $set: {
            ...draft, updatedAt: new Date()
        }
    });
    return getNewDraft(id, user);
}
export async function deleteNewDraft(id, user) {
    const old = await getNewDraft(id, user);
    if (old.status !== 'draft')
        fail('Cannot delete published listing draft');
    await (await database()).collection('newListingDrafts').deleteOne({
        _id: old._id
    });
    return {
        ok: true
    };
}
export async function uploadDraftImage(id, { key, sku, cover = false }, user) {
    const draft = await getNewDraft(id, user);
    if (draft.status !== 'draft')
        fail('Draft is published');
    if (!/^stickers\/[\w.-]+\.jpe?g$/i.test(key || ''))
        fail('Invalid image key');
    if (!cover && !draft.variations.some(v => v.sku === sku))
        fail('Unknown SKU');
    const file = await s3.send(new GetObjectCommand({
        Bucket: process.env.S3_BUCKET, Key: key
    }));
    const bytes = Buffer.from(await file.Body.transformToByteArray());
    if (bytes.length > 12 * 1024 * 1024)
        fail('Image exceeds 12MB');
    const result = await uploadSiteHostedPicture(`${randomUUID()}.jpg`, bytes);
    const imageUrl = result.SiteHostedPictureDetails?.FullURL;
    if (!imageUrl)
        fail('eBay returned no image URL');
    const db = await database();
    if (cover) {
        await db.collection('newListingDrafts').updateOne({
            _id: draft._id
        }, {
            $set: {
                coverImageUrl: imageUrl, coverS3Key: key, updatedAt: new Date()
            }
        });
    }
    else {
        await db.collection('newListingDrafts').updateOne({
            _id: draft._id, 'variations.sku': sku
        }, {
            $set: {
                'variations.$.imageUrl': imageUrl, 'variations.$.s3Key': key, updatedAt: new Date()
            }
        });
    }
    return {
        imageUrl, key
    };
}
export async function publishNewDraft(id, { confirm, referenceItemId } = {}, user, verifyOnly = false) {
    if (user.role !== 'admin')
        fail('Admin only', 403);
    if (confirm !== 'PUBLISH NEW LISTING' && !verifyOnly)
        fail('Explicit confirmation required');
    const draft = await getNewDraft(id, user);
    if (draft.status !== 'draft')
        fail('Already published');
    const refId = String(referenceItemId || process.env.EBAY_REFERENCE_ITEM_ID || '');
    if (!/^\d+$/.test(refId))
        fail('Set a reference eBay item ID');
    const ref = (await getItem(refId)).Item;
    if (!ref)
        fail('Reference listing unavailable');
    const item = buildListingItem(draft, ref);
    if (draft.coverImageUrl)
        item.PictureDetails = {
            PictureURL: draft.coverImageUrl
        };
    if (verifyOnly) {
        const result = await verifyFixedPriceItem(item);
        return {
            ok: true, ack: result.Ack, fees: result.Fees || null
        };
    }
    const result = await addFixedPriceItem(item);
    const ebayItemId = String(result.ItemID || '');
    if (!ebayItemId)
        fail('eBay did not return item ID');
    await (await database()).collection('newListingDrafts').updateOne({
        _id: draft._id
    }, {
        $set: {
            status: 'published', ebayItemId, publishedAt: new Date()
        }
    });
    return {
        ebayItemId, ack: result.Ack
    };
}
export { presignImage };
