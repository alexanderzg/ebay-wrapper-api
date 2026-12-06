import { database } from '../../manager/db.js';
import { tradingCall } from '../../ebayClient.js';

export async function reviseDetails(id, { title, description, confirm } = {}) {
    if (!/^\d+$/.test(id) || confirm !== 'REVISE LIVE LISTING') {
        throw Object.assign(new Error('Invalid item ID or missing confirmation'), { status: 400 });
    }
    const db = await database();
    const filter = { ebayItemId: id, sourceSection: 'ActiveList' };
    if (!await db.collection('ebayListingSnapshots').findOne(filter)) {
        throw Object.assign(new Error('Active listing not found'), { status: 404 });
    }
    const item = { ItemID: id };
    const changes = {};
    if (typeof title === 'string' && title.trim() && title.length <= 80) {
        item.Title = title.trim();
        changes.title = item.Title;
    }
    if (typeof description === 'string' && description.trim()) {
        item.Description = description;
        changes.description = description;
    }
    if (!Object.keys(changes).length) {
        throw Object.assign(new Error('Provide a valid title or description'), { status: 400 });
    }
    await tradingCall('ReviseFixedPriceItem', { Item: item });
    await db.collection('ebayListingSnapshots').updateOne(filter, { $set: changes });
    return { ok: true };
}
