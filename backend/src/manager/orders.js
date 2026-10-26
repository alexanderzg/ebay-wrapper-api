import { database } from './db.js';
import { tradingCall } from '../ebayClient.js';


// Trading GetOrders supports pagination. Only completed paid orders are applied.
// This initial integration is intentionally conservative; see docs/limitations.md.

const arr = (v) => v == null ? [] : Array.isArray(v) ? v : [v];


export async function syncOrders() {
    const db = await database();

    let inspected = 0,
        applied = 0,
        skipped = 0;

    for (let page = 1; page <= 10; page++) {
        const result = await tradingCall('GetOrders', {
            OrderRole: 'Seller',
            OrderStatus: 'Completed',
            CreateTimeFrom: new Date(Date.now() - 29 * 86400000).toISOString(),
            CreateTimeTo: new Date().toISOString(),
            Pagination: {
                EntriesPerPage: 100,
                PageNumber: page
            }
        });

        const orders = arr(result.OrderArray?.Order);

        for (const order of orders) {
            inspected++;

            const orderId = String(order.OrderID || '');

            if (!orderId) continue;

            const transactions = arr(order.TransactionArray?.Transaction);

            const lines = transactions.map(t => ({
                sku: String(t.Variation?.SKU || t.Item?.SKU || ''),
                quantity: Number(t.QuantityPurchased || 0)
            }));

            if (!lines.length || lines.some(l => !l.sku || !Number.isInteger(l.quantity) || l.quantity <= 0)) {
                skipped++;
                continue;
            }

            // Requires a replica-set transaction so duplicate polling cannot double-decrement stock.

            const already = await db.collection('orders').findOne({
                ebayOrderId: orderId
            });

            if (already) {
                skipped++;
                continue;
            }

            // Unprocessed orders are staged for explicit reconciliation, not decremented unsafely.

            await db.collection('orders').updateOne(
                {
                    ebayOrderId: orderId
                },
                {
                    $setOnInsert: {
                        ebayOrderId: orderId,
                        lines,
                        status: 'pending-reconciliation',
                        createdAt: new Date()
                    }
                },
                {
                    upsert: true
                }
            );

            skipped++;
        }

        if (orders.length < 100) break;
    }

    return {
        inspected,
        applied,
        staged: skipped,
        note: 'Orders staged for reconciliation; automatic deductions not enabled until transactional matching is validated.'
    };
}