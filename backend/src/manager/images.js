import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { database } from './db.js';
import { ObjectId } from 'mongodb';
import { uploadSiteHostedPicture } from '../ebayClient.js';


const s3 = new S3Client({
    region: process.env.AWS_REGION || 'us-west-2'
});

const bucket = () => {
    if (!process.env.S3_BUCKET)
        throw Error('S3_BUCKET required');

    return process.env.S3_BUCKET;
};


export async function presignImage({
    filename,
    contentType = 'image/jpeg'
}) {
    if (!/^[\w .-]+\.jpe?g$/i.test(filename || '') || contentType !== 'image/jpeg')
        throw Object.assign(
            new Error('Only JPEG images supported'),
            { status: 400 }
        );

    const key = `stickers/${randomUUID()}-${filename.replace(/ /g, '_')}`;

    const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
            Bucket: bucket(),
            Key: key,
            ContentType: contentType
        }),
        {
            expiresIn: 600
        }
    );

    return {
        key,
        uploadUrl,
        expiresIn: 600
    };
}


export async function attachImage(stickerId, key) {
    if (!/^stickers\/[\w.-]+\.jpe?g$/i.test(key || ''))
        throw Object.assign(
            new Error('Invalid S3 key'),
            { status: 400 }
        );

    const db = await database();
    const id = new ObjectId(stickerId);

    const result = await db.collection('stickers').updateOne(
        {
            _id: id
        },
        {
            $set: {
                s3Key: key,
                updatedAt: new Date()
            }
        }
    );

    if (!result.matchedCount)
        throw Object.assign(
            new Error('Sticker not found'),
            { status: 404 }
        );

    return {
        stickerId,
        key
    };
}


export async function sendImageToEbay(stickerId) {
    const db = await database(),
        id = new ObjectId(stickerId),
        sticker = await db.collection('stickers').findOne({
            _id: id
        });

    if (!sticker?.s3Key)
        throw Object.assign(
            new Error('Sticker has no S3 image'),
            { status: 400 }
        );

    const response = await s3.send(
        new GetObjectCommand({
            Bucket: bucket(),
            Key: sticker.s3Key
        })
    );

    const bytes = Buffer.from(
        await response.Body.transformToByteArray()
    );

    if (bytes.length > 12 * 1024 * 1024)
        throw Object.assign(
            new Error('Image exceeds 12MB safety limit'),
            { status: 400 }
        );

    const name = `${sticker.sku.replace(/[^\w-]/g, '_')}.jpg`;

    const ebay = await uploadSiteHostedPicture(name, bytes);

    const imageUrl = ebay.SiteHostedPictureDetails?.FullURL;

    if (!imageUrl)
        throw Error('eBay returned no hosted image URL');

    await db.collection('stickers').updateOne(
        {
            _id: id
        },
        {
            $set: {
                imageUrl,
                updatedAt: new Date()
            }
        }
    );

    return {
        stickerId,
        imageUrl
    };
}