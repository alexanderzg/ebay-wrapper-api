import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

function App() {
    const [base, setBase] = useState(localStorage.apiBase || 'http://localhost:3000');
    const [key, setKey] = useState(sessionStorage.apiKey || '');

    const [collections, setCollections] = useState([]),
        [selected, setSelected] = useState(''),
        [stickers, setStickers] = useState([]),
        [parts, setParts] = useState([]),
        [log, setLog] = useState('');

    const [syncPreview, setSyncPreview] = useState(null);

    const [slug, setSlug] = useState(''),
        [title, setTitle] = useState(''),
        [description, setDescription] = useState(''),
        [csv, setCsv] = useState('');

    async function api(path, method = 'GET', body) {
        const r = await fetch(`${base}${path}`, {
            method,
            headers: {
                'x-api-key': key,
                'Content-Type': 'application/json'
            },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {})
        });

        const x = await r.json();

        if (!r.ok) throw Error(x.error || r.statusText);

        return x;
    }

    async function run(fn) {
        try {
            setLog(JSON.stringify(await fn(), null, 2));
        } catch (e) {
            setLog(`ERROR: ${e.message}`);
        }
    }

    const load = async () => {
        const c = await api('/api/collections');
        setCollections(c);
        return c;
    };

    const choose = async (id) => {
        setSyncPreview(null);
        setSelected(id);

        const [s, p] = await Promise.all([
            api(`/api/collections/${id}/stickers`),
            api(`/api/collections/${id}/parts`)
        ]);

        setStickers(s);
        setParts(p);
    };

    async function uploadPhoto(sticker, file) {
        const { key: objKey, uploadUrl } = await api('/api/images/presign', 'POST', {
            filename: file.name,
            contentType: 'image/jpeg'
        });

        const put = await fetch(uploadUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': 'image/jpeg'
            },
            body: file
        });

        if (!put.ok) throw Error('S3 upload failed');

        await api(`/api/stickers/${sticker._id}/image`, 'POST', {
            key: objKey
        });

        return await api(`/api/stickers/${sticker._id}/upload-to-ebay`, 'POST', {});
    }

    return (
        <main>
            <h1>World Cup Sticker Manager</h1>

            <section>
                <h2>Connection</h2>

                <input
                    placeholder="API URL"
                    value={base}
                    onChange={e => {
                        setBase(e.target.value);
                        localStorage.apiBase = e.target.value
                    }}
                />

                <input
                    type="password"
                    placeholder="API key"
                    value={key}
                    onChange={e => {
                        setKey(e.target.value);
                        sessionStorage.apiKey = e.target.value
                    }}
                />

                <button onClick={() => run(load)}>
                    Load collections
                </button>
            </section>

            <section>
                <h2>Import new collection (CSV)</h2>

                <input
                    placeholder="slug (e.g. russia2018)"
                    value={slug}
                    onChange={e => setSlug(e.target.value)}
                />

                <input
                    placeholder="Listing title"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                />

                <input
                    placeholder="Listing description"
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                />

                <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={async e => setCsv(await e.target.files[0]?.text() || '')}
                />

                <button onClick={() => run(async () => {
                    const result = await api('/api/collections/import', 'POST', {
                        slug,
                        title,
                        description,
                        csv
                    });

                    await load();
                    return result
                })}>
                    Import CSV
                </button>
            </section>

            <section>
                <h2>Collections</h2>

                {collections.map(c =>
                    <button
                        key={c._id}
                        onClick={() => run(() => choose(c._id))}
                    >
                        {c.title} ({c.count || 0})
                    </button>
                )}
            </section>

            {selected && (
                <>
                    <section>
                        <h2>Listing buckets</h2>

                        <button onClick={() => run(async () => {
                            const result = await api(`/api/collections/${selected}/parts`, 'POST', {});
                            await choose(selected);
                            return result
                        })}>
                            Generate 250-sticker buckets
                        </button>

                        {parts.map(p =>
                            <div className="row" key={p._id}>
                                <b>Part {p.part}</b> · {p.payload?.variations?.length} variations · {p.status} {p.ebayItemId || ''}

                                <button onClick={() => run(() => api(`/api/parts/${p._id}/verify`, 'POST', {}))}>
                                    Verify
                                </button>

                                <button onClick={() => {
                                    const id = prompt('Existing eBay Item ID to link');

                                    if (id) run(async () => {
                                        const r = await api(`/api/parts/${p._id}/link`, 'POST', {
                                            ebayItemId: id
                                        });

                                        await choose(selected);
                                        return r
                                    })
                                }}>
                                    Link existing
                                </button>

                                <button
                                    disabled={p.status !== 'draft'}
                                    onClick={() => {
                                        if (confirm('Publish LIVE on eBay?')) run(async () => {
                                            const r = await api(`/api/parts/${p._id}/publish`, 'POST', {
                                                confirm: 'PUBLISH TEST LISTING'
                                            });

                                            await choose(selected);
                                            return r
                                        })
                                    }}
                                >
                                    Publish live
                                </button>
                            </div>
                        )}
                    </section>

                    <section>
                        <h2>Manual eBay synchronization</h2>

                        <p>
                            Preview compares desired quantity and price against live eBay.
                            Nothing changes until you approve.
                        </p>

                        <button onClick={() => run(async () => {
                            const p = await api(`/api/collections/${selected}/sync-preview`);
                            setSyncPreview(p);

                            return {
                                changeCount: p.changeCount,
                                issues: p.issues
                            };
                        })}>
                            Preview eBay changes
                        </button>

                        {syncPreview && (
                            <>
                                <p>
                                    {syncPreview.changeCount} changes · {syncPreview.issues.length} issues
                                </p>

                                {syncPreview.issues.map((issue, i) =>
                                    <div key={i}>
                                        {issue}
                                    </div>
                                )}

                                <div className="sync-preview">
                                    {syncPreview.changes.slice(0, 100).map((c, i) =>
                                        <div key={i}>
                                            Part {c.part} · #{c.number} · {c.sku}: qty {c.fromQuantity} → {c.toQuantity}, price ${c.fromPrice} → ${c.toPrice}
                                        </div>
                                    )}

                                    {syncPreview.changes.length > 100 && (
                                        <p>
                                            Showing first 100 changes of {syncPreview.changeCount}.
                                        </p>
                                    )}
                                </div>

                                <button
                                    disabled={!syncPreview.canApply || !syncPreview.changeCount}
                                    onClick={() => {
                                        if (confirm(`Apply ${syncPreview.changeCount} changes to LIVE eBay listings?`)) run(async () => {
                                            const r = await api(`/api/collections/${selected}/sync-apply`, 'POST', {
                                                confirm: 'SYNC LIVE EBAY'
                                            });

                                            setSyncPreview(null);
                                            return r;
                                        })
                                    }}
                                >
                                    Apply changes to LIVE eBay
                                </button>
                            </>
                        )}
                    </section>

                    <section>
                        <h2>Stickers ({stickers.length})</h2>

                        <p>
                            Changes save to the database. No automatic outbound eBay sync.
                        </p>

                        <div className="grid">
                            {stickers.map(s =>
                                <div className="sticker" key={s._id}>
                                    <b>#{s.number}</b> {s.label}

                                    <div>
                                        SKU {s.sku}
                                    </div>

                                    <label>
                                        Physical
                                        <input
                                            type="number"
                                            min="0"
                                            defaultValue={s.physicalQuantity}
                                            onBlur={e => {
                                                const v = Number(e.target.value);

                                                if (v !== s.physicalQuantity) run(() => api(`/api/stickers/${s._id}`, 'PATCH', {
                                                    physicalQuantity: v
                                                }))
                                            }}
                                        />
                                    </label>

                                    <label>
                                        eBay target
                                        <input
                                            type="number"
                                            min="0"
                                            defaultValue={s.ebayTargetQuantity}
                                            onBlur={e => {
                                                const v = Number(e.target.value);

                                                if (v !== s.ebayTargetQuantity) run(() => api(`/api/stickers/${s._id}`, 'PATCH', {
                                                    ebayTargetQuantity: v
                                                }))
                                            }}
                                        />
                                    </label>

                                    <label>
                                        Price
                                        <input
                                            type="number"
                                            min="0.01"
                                            step="0.01"
                                            defaultValue={s.price}
                                            onBlur={e => run(() => api(`/api/stickers/${s._id}`, 'PATCH', {
                                                price: e.target.value
                                            }))}
                                        />
                                    </label>

                                    <div>
                                        {s.imageUrl
                                            ? <a href={s.imageUrl} target="_blank">eBay photo</a>
                                            : 'No eBay photo'
                                        }
                                    </div>

                                    <input
                                        type="file"
                                        accept="image/jpeg"
                                        onChange={e => {
                                            const f = e.target.files?.[0];

                                            if (f) run(() => uploadPhoto(s, f))
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    </section>
                </>
            )}

            <section>
                <h2>Activity</h2>
                <pre>{log}</pre>
            </section>
        </main>
    )
}

createRoot(document.getElementById('root')).render(<App />);