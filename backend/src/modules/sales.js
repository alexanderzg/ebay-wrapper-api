import { database } from '../manager/db.js';
import { tradingCall } from '../ebayClient.js';
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
const val = x => String(x?.['#text'] ?? x ?? '');
const num = x => Number(val(x)) || 0;
async function importSales() {
    const db = await database();
    let count = 0;
    const until = new Date(), from = new Date(Date.now() - 29 * 86400000);
    for (let page = 1; page <= 30; page++) {
        const r = await tradingCall('GetOrders', {
            OrderRole: 'Seller', OrderStatus: 'All', CreateTimeFrom: from.toISOString(), CreateTimeTo: until.toISOString(), Pagination: {
                EntriesPerPage: 100, PageNumber: page
            }, DetailLevel: 'ReturnAll'
        });
        const orders = arr(r.OrderArray?.Order);
        if (orders.length) {
            await db.collection('salesOrders').bulkWrite(orders.filter(o => val(o.OrderID)).map(o => {
                const lines = arr(o.TransactionArray?.Transaction).map(t => ({
                    sku: val(t.Variation?.SKU || t.Item?.SKU), title: val(t.Item?.Title), itemId: val(t.Item?.ItemID), quantity: num(t.QuantityPurchased), price: num(t.TransactionPrice), lineId: val(t.OrderLineItemID)
                }));
                return {
                    updateOne: {
                        filter: {
                            ebayOrderId: val(o.OrderID)
                        }, update: {
                            $set: {
                                ebayOrderId: val(o.OrderID), createdAt: val(o.CreatedTime), status: val(o.OrderStatus), total: num(o.Total), currency: val(o.Total?.['@_currencyID'] || 'USD'), shipping: num(o.ShippingServiceSelected?.ShippingServiceCost), buyer: val(o.BuyerUserID), lines, updatedAt: new Date()
                            }
                        }, upsert: true
                    }
                };
            }), {
                ordered: false
            });
            count += orders.length;
        }
        const pages = num(r.PaginationResult?.TotalNumberOfPages);
        if (!orders.length || pages && page >= pages || orders.length < 100)
            break;
    }
    await db.collection('sync_state').updateOne({
        _id: 'sales'
    }, {
        $set: {
            lastSuccessAt: new Date(), count
        }
    }, {
        upsert: true
    });
    return {
        count, window: 'Last 29 days'
    };
}
export async function getSales({ search = '', page = 1 } = {}) {
    const db = await database();
    const filter = search ? {
        $or: [{
                ebayOrderId: {
                    $regex: String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i'
                }
            }, {
                'lines.title': {
                    $regex: String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i'
                }
            }]
    } : {};
    const p = Math.max(1, Number(page) || 1);
    const [items, total, stats, sync] = await Promise.all([db.collection('salesOrders').find(filter).sort({
            createdAt: -1
        }).skip((p - 1) * 50).limit(50).toArray(), db.collection('salesOrders').countDocuments(filter), db.collection('salesOrders').aggregate([{
                $group: {
                    _id: null, revenue: {
                        $sum: '$total'
                    }, orders: {
                        $sum: 1
                    }, shipping: {
                        $sum: '$shipping'
                    }
                }
            }]).toArray(), db.collection('sync_state').findOne({
            _id: 'sales'
        })]);
    return {
        items, total, page: p, stats: stats[0] || {
            revenue: 0, orders: 0, shipping: 0
        }, lastSync: sync?.lastSuccessAt || null
    };
}
let pendingSales;
export function refreshSales() {
    if (!pendingSales)
        pendingSales = importSales().finally(() => {
            pendingSales = null;
        });
    return pendingSales;
}
