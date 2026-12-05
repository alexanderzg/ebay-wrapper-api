import { getItem } from '../../ebayClient.js';
import { database } from '../../manager/db.js';
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
const val = x => String(x?.['#text'] ?? x ?? '');
export async function loadListingMedia(id) {
    if (!/^\d+$/.test(id))
        throw Object.assign(new Error('Invalid item ID'), {
            status: 400
        });
    const response = await getItem(id), item = response.Item;
    if (!item)
        throw new Error('eBay item not found');
    const images = arr(item.PictureDetails?.PictureURL).map(val).filter(Boolean);
    const pictureSets = arr(item.Variations?.Pictures?.VariationSpecificPictureSet).map(p => ({
        value: val(p.VariationSpecificValue), imageUrl: val(arr(p.PictureURL)[0])
    }));
    const variations = arr(item.Variations?.Variation).map(v => {
        const number = arr(v.VariationSpecifics?.NameValueList).find(s => val(s.Name) === 'Number');
        const value = val(arr(number?.Value)[0]);
        return {
            sku: val(v.SKU), imageUrl: pictureSets.find(p => p.value === value)?.imageUrl || images[0] || ''
        };
    });
    const db = await database();
    const snapshot = await db.collection('ebayListingSnapshots').findOne({
        ebayItemId: id
    });
    if (snapshot) {
        const map = new Map(variations.map(v => [v.sku, v.imageUrl]));
        const updated = (snapshot.variations || []).map(v => ({
            ...v, imageUrl: map.get(v.sku) || v.imageUrl || images[0] || ''
        }));
        await db.collection('ebayListingSnapshots').updateOne({
            ebayItemId: id
        }, {
            $set: {
                imageUrl: images[0] || pictureSets[0]?.imageUrl || '', imageUrls: images, variations: updated
            }
        });
    }
    return {
        imageUrl: images[0] || pictureSets[0]?.imageUrl || '', variations
    };
}
