import { getItem } from '../../ebayClient.js';
import { database } from '../../manager/db.js';

const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
const val = x => String(x?.['#text'] ?? x ?? '');
const normalize = value => String(value ?? '').normalize('NFC').trim();

export async function loadListingMedia(id) {
    if (!/^\d+$/.test(id)) {
        throw Object.assign(new Error('Invalid item ID'), {
            status: 400
        });
    }

    const response = await getItem(id);
    const item = response.Item;

    if (!item) {
        throw new Error('eBay item not found');
    }

    const images = arr(item.PictureDetails?.PictureURL)
        .map(val)
        .filter(Boolean);

    // Map pictures by their actual variation attribute and value.
    const pictureSets = arr(item.Variations?.Pictures)
        .flatMap(group =>
            arr(group.VariationSpecificPictureSet).map(p => ({
                name: val(group.VariationSpecificName),
                value: val(p.VariationSpecificValue),
                imageUrl: val(arr(p.PictureURL)[0])
            }))
        );

    const db = await database();
    const collection = db.collection('ebayListingSnapshots');

    const snapshot = await collection.findOne({
        ebayItemId: id
    });

    if (!snapshot) {
        throw new Error('Listing snapshot not found');
    }

    const variations = (snapshot.variations || []).map(v => {
        const picture = pictureSets.find(p =>
            v.specifics?.some(s =>
                normalize(s.name) === normalize(p.name) &&
                s.values.some(v => normalize(v) === normalize(p.value))
            )
        );

        return {
            ...v,
            imageUrl: picture?.imageUrl || ''
        };
    });

    const imageUrl =
        images[0] ||
        val(item.PictureDetails?.GalleryURL) ||
        pictureSets[0]?.imageUrl ||
        '';

    await collection.updateOne(
        { ebayItemId: id },
        {
            $set: {
                imageUrl,
                imageUrls: images,
                variations,
                mediaFetchedAt: new Date()
            }
        }
    );

    return { imageUrl, variations };
}