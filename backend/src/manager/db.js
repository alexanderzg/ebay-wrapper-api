import { MongoClient } from 'mongodb';

let client, db;


export async function database() {
    if (db) return db;

    if (!process.env.MONGODB_URI)
        throw new Error('MONGODB_URI required');

    client = new MongoClient(process.env.MONGODB_URI);

    await client.connect();

    db = client.db(process.env.MONGODB_DB || 'ebay_manager');

    await Promise.all([
        db.collection('collections').createIndex(
            { slug: 1 },
            { unique: true }
        ),

        db.collection('stickers').createIndex(
            { collectionId: 1, number: 1 },
            { unique: true }
        ),

        db.collection('stickers').createIndex(
            { sku: 1 },
            { unique: true }
        ),

        db.collection('listings').createIndex(
            { collectionId: 1, part: 1 },
            { unique: true }
        ),

        db.collection('listings').createIndex(
            { ebayItemId: 1 },
            { unique: true, sparse: true }
        ),

        db.collection('appUsers').createIndex({email:1},{unique:true}),
        db.collection('newListingDrafts').createIndex({ownerId:1,updatedAt:-1}),
        db.collection('ebayListingSnapshots').createIndex({ebayItemId:1},{unique:true}),
        db.collection('salesOrders').createIndex({ebayOrderId:1},{unique:true}),
        db.collection('orders').createIndex(
            { ebayOrderId: 1 },
            { unique: true }
        )
    ]);

    return db;
}


export const objectId = (id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) {
        const e = new Error('Invalid ID');
        e.status = 400;
        throw e;
    }

    return id;
};