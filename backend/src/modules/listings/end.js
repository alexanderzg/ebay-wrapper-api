import { tradingCall } from '../../ebayClient.js';
import { database } from '../../manager/db.js';
export async function endListing(id, { confirm, reason = 'NotAvailable' } = {}) {
    if (!/^\d+$/.test(id))
        throw Object.assign(new Error('Invalid item ID'), {
            status: 400
        });
    if (confirm !== 'END LIVE LISTING')
        throw Object.assign(new Error('Explicit confirmation required'), {
            status: 400
        });
    if (!['NotAvailable', 'Incorrect', 'LostOrBroken', 'OtherListingError', 'SellToHighBidder'].includes(reason))
        throw Object.assign(new Error('Invalid end reason'), {
            status: 400
        });
    const result = await tradingCall('EndFixedPriceItem', {
        ItemID: id, EndingReason: reason
    });
    await (await database()).collection('ebayListingSnapshots').updateOne({
        ebayItemId: id
    }, {
        $set: {
            listingStatus: 'Ended', sourceSection: 'UnsoldList', endedAt: new Date()
        }
    });
    return {
        ok: true, ack: result.Ack, itemId: id
    };
}
