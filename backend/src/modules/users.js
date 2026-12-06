import { scryptSync, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { database } from '../manager/db.js';
const fail = (msg, status = 400) => {
    throw Object.assign(new Error(msg), {
        status
    });
};
const secret = () => process.env.JWT_SECRET || process.env.ADMIN_API_KEY;
const hash = p => {
    const salt = randomBytes(16).toString('hex');
    return `${salt}:${scryptSync(p, salt, 64).toString('hex')}`;
};
const verify = (p, stored) => {
    try {
        const [salt, h] = stored.split(':');
        const expected = Buffer.from(h, 'hex');
        return timingSafeEqual(scryptSync(p, salt, expected.length), expected);
    }
    catch {
        return false;
    }
};
const sign = data => {
    const h = {
        alg: 'HS256', typ: 'JWT'
    }, body = {
        ...data, exp: Math.floor(Date.now() / 1000) + 8 * 3600
    };
    const a = Buffer.from(JSON.stringify(h)).toString('base64url'), b = Buffer.from(JSON.stringify(body)).toString('base64url');
    return `${a}.${b}.${createHmac('sha256', secret()).update(`${a}.${b}`).digest('base64url')}`;
};
export const parseToken = token => {
    try {
        const [a, b, s] = token.split('.');
        const expected = createHmac('sha256', secret()).update(`${a}.${b}`).digest('base64url');
        if (!timingSafeEqual(Buffer.from(s), Buffer.from(expected)))
            return null;
        const data = JSON.parse(Buffer.from(b, 'base64url').toString());
        return data.exp > Date.now() / 1000 ? data : null;
    }
    catch {
        return null;
    }
};
export async function login({ email, password, adminKey } = {}) {
    const db = await database();
    if (adminKey && adminKey === process.env.ADMIN_API_KEY && adminKey.length >= 24) {
        return {
            token: sign({
                id: 'bootstrap-admin', email: 'Administrator', role: 'admin'
            }), user: {
                id: 'bootstrap-admin', email: 'Administrator', role: 'admin'
            }
        };
    }
    const user = await db.collection('appUsers').findOne({
        email: String(email || '').toLowerCase().trim()
    });
    if (!user || !verify(String(password || ''), user.passwordHash) || user.disabled)
        fail('Invalid credentials', 401);
    const identity = {
        id: String(user._id), email: user.email, role: user.role
    };
    return {
        token: sign(identity), user: identity
    };
}
export async function listUsers() {
    const db = await database();
    return db.collection('appUsers').find({}, {
        projection: {
            passwordHash: 0
        }
    }).sort({
        createdAt: -1
    }).toArray();
}
export async function addUser({ email, password, role } = {}) {
    const e = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
        fail('Valid email required');
    if (String(password || '').length < 10)
        fail('Password must be at least 10 characters');
    if (!['admin', 'user'].includes(role))
        fail('Invalid role');
    const db = await database();
    try {
        const r = await db.collection('appUsers').insertOne({
            email: e, passwordHash: hash(password), role, createdAt: new Date(), disabled: false
        });
        return {
            _id: r.insertedId, email: e, role
        };
    }
    catch (err) {
        if (err.code === 11000)
            fail('Email already registered', 409);
        throw err;
    }
}
export async function removeUser(id) {
    const { ObjectId } = await import('mongodb');
    if (!ObjectId.isValid(id))
        fail('Invalid user ID');
    await (await database()).collection('appUsers').deleteOne({
        _id: new ObjectId(id)
    });
    return {
        ok: true
    };
}
