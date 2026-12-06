import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
const API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3000' : '');
const money = n => '$' + Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
});
const date = x => x ? new Date(x).toLocaleString() : '—';
const empty = () => ({
    title: '', description: '', categoryId: '261328', coverImageUrl: '', variations: [{
            number: '', sku: '', label: '', price: 1.99, quantity: 1, imageUrl: ''
        }]
});
function Icon({ name }) {
    const paths = {
        grid: '▦', list: '▤', draft: '✎', sales: '◈', users: '♙', tools: '⚙', refresh: '↻', plus: '＋', search: '⌕', back: '←', image: '▧', check: '✓', close: '×', logout: '⇥'
    };
    return <span className="ico">
            {paths[name] || name}
        </span>;
}
function App() {
    const [token, setToken] = useState(sessionStorage.getItem('sellerToken') || '');
    const [user, setUser] = useState(JSON.parse(sessionStorage.getItem('sellerUser') || 'null'));
    const [tab, setTab] = useState('overview'), [notice, setNotice] = useState(null), [busy, setBusy] = useState(false);
    const api = useCallback(async (path, method = 'GET', body) => {
        const r = await fetch(API + path, {
            method, headers: {
                'Content-Type': 'application/json', ...(token ? {
                    Authorization: `Bearer ${token}`
                } : {})
            }, ...(body !== undefined ? {
                body: JSON.stringify(body)
            } : {})
        });
        const txt = await r.text();
        let data;
        try {
            data = JSON.parse(txt);
        }
        catch {
            throw Error(`Unexpected server response (${r.status})`);
        }
        if (r.status === 401) {
            sessionStorage.removeItem('sellerToken');
            sessionStorage.removeItem('sellerUser');
            setToken('');
            setUser(null);
        }
        if (!r.ok)
            throw Error(data.error || `HTTP ${r.status}`);
        return data;
    }, [token]);
    const act = async (fn, success) => {
        setBusy(true);
        try {
            const result = await fn();
            if (success)
                setNotice({
                    ok: true, text: success
                });
            return result;
        }
        catch (e) {
            setNotice({
                ok: false, text: e.message
            });
            return null;
        }
        finally {
            setBusy(false);
        }
    };
    const logout = () => {
        sessionStorage.removeItem('sellerToken');
        sessionStorage.removeItem('sellerUser');
        setToken('');
        setUser(null);
    };
    if (!token)
        return <Login onLogin={data => {
            sessionStorage.setItem('sellerToken', data.token);
            sessionStorage.setItem('sellerUser', JSON.stringify(data.user));
            setToken(data.token);
            setUser(data.user);
        }}/>;
    const nav = [['overview', 'Overview', 'grid'], ['listings', 'eBay listings', 'list'], ['sales', 'Sales & orders', 'sales'], ...(user?.role === 'admin' ? [['drafts', 'New listing drafts', 'draft'], ['users', 'Team access', 'users']] : [])];
    return <div className="app">
            <aside className="sidebar">
                <div className="brand">
                    <div className="brandmark">S</div>
                    <div>
                        <strong>STICKER
                            <span>STUDIO</span>
                        </strong>
                        <small>SELLER COMMAND CENTER</small>
                    </div>
                </div>
                <div className="nav-label">WORKSPACE</div>
                <nav>
                    {nav.map(([id, label, icon]) => <button key={id} className={'nav-item ' + (tab === id ? 'active' : '')} onClick={() => {
        setTab(id);
        setNotice(null);
    }}>
                        <Icon name={icon}/>
                        {label}
                        {tab === id && <span className="nav-dot"/>}
                    </button>)}
                </nav>
                <div className="sidebar-bottom">
                    <div className="connected">
                        <span className="status-dot"/> eBay production workspace</div>
                    <div className="profile">
                        <div className="avatar">
                            {(user?.email || 'A')[0].toUpperCase()}
                        </div>
                        <div className="profile-name">
                            <strong>
                                {user?.email || 'Administrator'}
                            </strong>
                            <small>
                                {user?.role === 'admin' ? 'Administrator' : 'Team member'}
                            </small>
                        </div>
                        <button title="Sign out" className="icon-btn" onClick={logout}>
                            <Icon name="logout"/>
                        </button>
                    </div>
                </div>
            </aside>
 
            <div className="main-area">
                <header className="topbar">
                    <div className="breadcrumb">Workspace 
                        <span>/</span> 
                        <b>
                            {nav.find(n => n[0] === tab)?.[1]}
                        </b>
                    </div>
                    <div className="top-right">
                        <span className="live">
                            <span className="status-dot"/> Connected</span>
                        <span className="today">
                            {new Date().toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
    })}
                        </span>
                    </div>
                </header>
                <main className="content">
                    {notice && <div className={'toast ' + (notice.ok ? 'success' : 'error')}>
                        <span>
                            {notice.ok ? '✓' : '!'}
                        </span>
                        {notice.text}
                        <button onClick={() => setNotice(null)}>×</button>
                    </div>}
 
                    {tab === 'overview' && <Overview api={api} act={act} go={setTab} admin={user.role === 'admin'} busy={busy}/>}
 
                    {tab === 'listings' && <Listings api={api} act={act} admin={user.role === 'admin'} busy={busy}/>}
 
                    {tab === 'drafts' && user.role === 'admin' && <Drafts api={api} act={act} admin={user.role === 'admin'} busy={busy}/>}
 
                    {tab === 'sales' && <Sales api={api} act={act} admin={user.role === 'admin'} busy={busy}/>}
 
                    {tab === 'users' && <Users api={api} act={act} busy={busy}/>}
  </main>
            </div>
        </div>;
}
function Login({ onLogin }) {
    const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [adminKey, setAdminKey] = useState(''), [mode, setMode] = useState('key'), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            const r = await fetch(API + '/auth/login', {
                method: 'POST', headers: {
                    'Content-Type': 'application/json'
                }, body: JSON.stringify(mode === 'key' ? {
                    adminKey
                } : {
                    email, password
                })
            });
            const x = await r.json();
            if (!r.ok)
                throw Error(x.error);
            onLogin(x);
        }
        catch (e) {
            setError(e.message);
        }
        finally {
            setBusy(false);
        }
    }
    return <div className="login-page">
            <div className="login-art">
                <div className="brandmark huge">S</div>
                <h1>Your collection.
                    <br />
                    <em>Your business.</em>
                    <br />One workspace.</h1>
                <p>Manage eBay listings, inventory variations, photos, drafts and sales from one beautiful dashboard.</p>
                <div className="login-pattern">◈ &nbsp; ◇ &nbsp; ◈ &nbsp; ◇ &nbsp; ◈</div>
            </div>
            <div className="login-panel">
                <div className="login-card">
                    <div className="eyebrow">STICKER STUDIO</div>
                    <h2>Welcome back</h2>
                    <p>Sign in to your seller workspace.</p>
                    <div className="segmented">
                        <button className={mode === 'key' ? 'chosen' : ''} onClick={() => setMode('key')}>Admin API key</button>
                        <button className={mode === 'user' ? 'chosen' : ''} onClick={() => setMode('user')}>Team account</button>
                    </div>
                    <form onSubmit={submit}>
                        {mode === 'key' ? <label>Admin API key
                            <input type="password" value={adminKey} onChange={e => setAdminKey(e.target.value)} placeholder="Your existing ADMIN_API_KEY" required/>
                        </label> : <>
                            <label>Email
                                <input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@example.com"/>
                            </label>
                            <label>Password
                                <input type="password" value={password} onChange={e => setPassword(e.target.value)} required/>
                            </label>
                        </>}
                        {error && <p className="error-text">
                            {error}
                        </p>}
                        <button className="btn primary wide" disabled={busy}>
                            {busy ? 'Signing in…' : 'Sign in →'}
                        </button>
                    </form>
                    <div className="login-foot">Secure session · eBay changes require confirmation</div>
                </div>
            </div>
        </div>;
}
function PageTitle({ eyebrow, title, desc, actions }) {
    return <div className="page-title">
            <div>
                <div className="eyebrow">
                    {eyebrow}
                </div>
                <h1>
                    {title}
                </h1>
                <p>
                    {desc}
                </p>
            </div>
            <div className="page-actions">
                {actions}
            </div>
        </div>;
}
function Button({ children, onClick, disabled = false, variant = 'secondary' }) {
    return <button className={'btn ' + variant} disabled={disabled} onClick={onClick}>
            {children}
        </button>;
}
function Photo({ src, title = '', className = '' }) {
    return src ? <img className={'photo ' + className} src={src} alt={title || 'Listing photo'} loading="lazy" onError={e => {
        e.currentTarget.style.display = 'none';
        e.currentTarget.nextSibling?.classList?.remove('hidden');
    }}/> : <div className={'photo-placeholder ' + className}>
            <Icon name="image"/>
        </div>;
}
function Overview({ api, act, go, admin, busy }) {
    const [list, setList] = useState({
        items: [], total: 0
    }), [sales, setSales] = useState({
        stats: {}, items: []
    }), [drafts, setDrafts] = useState([]);
    useEffect(() => {
        const tick = () => {
        api('/api/ebay/listings?limit=8').then(setList).catch(() => {
        });
        api('/api/sales').then(setSales).catch(() => {
        });
        api('/api/new-drafts').then(setDrafts).catch(() => {});
        };
        tick();
        const timer = setInterval(tick, 30000);
        return () => clearInterval(timer);
    }, [api]);
    const totalVariations = list.items.reduce((a, x) => a + (x.variations?.length || 0), 0);
    return <>
            <PageTitle eyebrow="YOUR BUSINESS AT A GLANCE" title="Good to see you." desc="Your eBay business, all in one place." actions={admin && <Button variant="primary" onClick={() => go('drafts')}>
                <Icon name="plus"/> New listing</Button>}/>
            <div className="stats">
                <Stat label="eBay listings" value={list.total} icon="▤" sub="Synced from your account"/>
                <Stat label="Sales revenue" value={money(sales.stats?.revenue)} icon="↗" sub="From imported orders"/>
                <Stat label="Orders" value={sales.stats?.orders || 0} icon="◈" sub="In sales database"/>
                <Stat label="Unpublished drafts" value={drafts.filter(x => x.status === 'draft').length} icon="✎" sub="Ready to keep working"/>
            </div>
            <div className="two-cols">
                <section className="panel">
                    <div className="panel-head">
                        <div>
                            <h2>Recent listings</h2>
                            <p>Latest synced items</p>
                        </div>
                        <button className="text-btn" onClick={() => go('listings')}>View all →</button>
                    </div>
                    <div className="mini-list">
                        {list.items.length ? list.items.slice(0, 6).map(x => <div className="mini-item" key={x.ebayItemId}>
                            <Photo src={x.imageUrl || x.variations?.find(v => v.imageUrl)?.imageUrl} title={x.title}/>
                            <div className="mini-copy">
                                <b>
                                    {x.title}
                                </b>
                                <small>
                                    {x.variations?.length || 1} variations · #
                                    {x.ebayItemId}
                                </small>
                            </div>
                            <strong>
                                {money(x.price)}
                            </strong>
                        </div>) : <Empty text="No listings synced yet. Open eBay Listings and refresh."/>}
                    </div>
                </section>
                <section className="panel">
                    <div className="panel-head">
                        <div>
                            <h2>Workspace activity</h2>
                            <p>Where things stand</p>
                        </div>
                    </div>
                    <div className="activity">
                        <div className="activity-row">
                            <span className="activity-icon">↻</span>
                            <div>
                                <b>Listing synchronization</b>
                                <p>
                                    {list.lastSync ? 'Last refreshed ' + date(list.lastSync) : 'No sync recorded yet'}
                                </p>
                            </div>
                        </div>
                        <div className="activity-row">
                            <span className="activity-icon">✎</span>
                            <div>
                                <b>Draft workspace</b>
                                <p>
                                    {drafts.length} new listing drafts</p>
                            </div>
                        </div>
                        <div className="activity-row">
                            <span className="activity-icon">◈</span>
                            <div>
                                <b>Sales import</b>
                                <p>
                                    {sales.lastSync ? 'Last refreshed ' + date(sales.lastSync) : 'Import orders from Sales & orders'}
                                </p>
                            </div>
                        </div>
                    </div>
                    <Button onClick={() => go('sales')}>Open sales dashboard →</Button>
                </section>
            </div>
        </>;
}
function Stat({ label, value, icon, sub }) {
    return <div className="stat">
            <div className="stat-top">
                <span>
                    {label}
                </span>
                <span className="stat-icon">
                    {icon}
                </span>
            </div>
            <strong>
                {value}
            </strong>
            <small>
                {sub}
            </small>
        </div>;
}
function Empty({ text }) {
    return <div className="empty">
            <span>◇</span>
            <p>
                {text}
            </p>
        </div>;
}
function Listings({ api, act, admin, busy }) {
    const [data, setData] = useState({
        items: [], total: 0
    }), [search, setSearch] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(1), [selected, setSelected] = useState(null), [editor, setEditor] = useState(null), [review, setReview] = useState(null), [checked, setChecked] = useState({}), [view, setView] = useState('grid'), [detailSearch, setDetailSearch] = useState('');
    const editDetails = () => act(async () => {
        const title = prompt('Listing title (80 characters maximum)', editor.snapshot.title);
        if (title === null) return;
        const description = prompt('New description (leave blank to keep existing)', '');
        if (description === null || !confirm('Revise this LIVE eBay listing?')) return;
        await api(`/api/ebay/listings/${selected}`, 'PATCH', { title, description, confirm: 'REVISE LIVE LISTING' });
        setEditor(await api(`/api/ebay/listings/${selected}/draft`));
        await load();
    });
    const load = useCallback(() => api('/api/ebay/listings?' + new URLSearchParams({
        search, status, page: String(page), limit: '48'
    })).then(setData), [api, search, status, page]);
    useEffect(() => {
        const tick = () => load().catch(console.error);
        tick();
        const timer = setInterval(tick, 30000);
        return () => clearInterval(timer);
    }, [load]);
    // const open = x => act(async () => {
    //     const r = await api(`/api/ebay/listings/${x.ebayItemId}/draft`);
    //     setEditor(r);
    //     setSelected(x.ebayItemId);
    //     setReview(null);
    //     setChecked({});
    //     setDetailSearch('');
    // });
    const open = x => act(async () => {
        const r = await api(`/api/ebay/listings/${x.ebayItemId}/draft`);

        setEditor(r);
        setSelected(x.ebayItemId);
        setReview(null);
        setChecked({});
        setDetailSearch('');

        const mediaExpired =
            !r.snapshot.mediaFetchedAt ||
            Date.now() - new Date(r.snapshot.mediaFetchedAt).getTime()
                > 7 * 24 * 60 * 60 * 1000;

        if (admin && mediaExpired) {
            try {
                const media = await api(
                    `/api/ebay/listings/${x.ebayItemId}/media`, 'POST', {}
                );

                setEditor(current => {
                    if (current?.snapshot.ebayItemId !== x.ebayItemId) {
                        return current;
                    }

                    return {
                        ...current,
                        snapshot: {
                            ...current.snapshot,
                            imageUrl: media.imageUrl,
                            variations: media.variations
                        }
                    };
                });
            } catch (error) {
                console.error('Media loading failed:', error);
            }
        }
    });
    const changes = editor?.draft?.changes || [];
    const update = (sku, field, value) => setEditor(p => {
        const old = p.draft.changes.find(c => c.sku === sku) || {
            sku
        };
        return {
            ...p, draft: {
                ...p.draft, changes: [...p.draft.changes.filter(c => c.sku !== sku), {
                        ...old, [field]: value
                    }]
            }
        };
    });
    const save = () => act(async () => {
        const clean = changes.map(c => ({
            sku: c.sku, ...(c.price !== undefined && c.price !== '' ? {
                price: Number(c.price)
            } : {}), ...(c.quantity !== undefined && c.quantity !== '' ? {
                quantity: Number(c.quantity)
            } : {})
        })).filter(c => c.price !== undefined || c.quantity !== undefined);
        setEditor(await api(`/api/ebay/listings/${selected}/draft`, 'PUT', {
            changes: clean
        }));
        setReview(null);
    }, 'Draft saved. No eBay changes made.');
    const preview = () => act(async () => {
        const clean = changes.map(c => ({
            sku: c.sku,
            ...(c.price !== undefined && c.price !== ''
                ? { price: Number(c.price) }
                : {}),
            ...(c.quantity !== undefined && c.quantity !== ''
                ? { quantity: Number(c.quantity) }
                : {})
        })).filter(c =>
            c.price !== undefined || c.quantity !== undefined
        );

        // Save draft to MongoDB.
        const saved = await api(
            `/api/ebay/listings/${selected}/draft`,
            'PUT',
            { changes: clean }
        );

        setEditor(saved);

        // Retrieve changes for review.
        setReview(await api(
            `/api/ebay/listings/${selected}/review`
        ));

        setChecked({});
    }, 'Draft saved and ready for review.');
    const publish = () => act(async () => {
        const selectedChanges = (review?.changes || []).map(c => ({
            sku: c.sku, fields: ['price', 'quantity'].filter(f => checked[c.sku + ':' + f])
        })).filter(c => c.fields.length);
        if (!selectedChanges.length)
            throw Error('Select changes to publish');
        if (!confirm(`Publish ${selectedChanges.length} variation updates to LIVE eBay?`))
            return;
        await api(`/api/ebay/listings/${selected}/publish`, 'POST', {
            confirm: 'PUBLISH SELECTED CHANGES', selected: selectedChanges
        });
        setEditor(await api(`/api/ebay/listings/${selected}/draft`));
        setReview(null);
        setChecked({});
        await load();
    }, 'Selected changes sent to eBay.');
    const variations = (editor?.snapshot?.variations || []).filter(v => !detailSearch || [v.sku, ...(v.specifics || []).flatMap(s => s.values)].join(' ').toLowerCase().includes(detailSearch.toLowerCase()));
    return <>
            <PageTitle eyebrow="LIVE CATALOG" title="eBay listings" desc={`${data.total} listings · Synced ${date(data.lastSync)}`} actions={<>
                {admin && <Button disabled={busy} onClick={() => act(async () => {
        await api('/api/ebay/listings/refresh', 'POST', {});
        await load();
    }, 'Listings refreshed from eBay.')}>
                    <Icon name="refresh"/> Sync eBay</Button>}
            </>}/>
            <div className="toolbar">
                <div className="search">
                    <Icon name="search"/>
                    <input placeholder="Search by title, SKU or eBay ID" value={search} onChange={e => {
        setSearch(e.target.value);
        setPage(1);
    }}/>
                </div>
                <select value={status} onChange={e => {
        setStatus(e.target.value);
        setPage(1);
    }}>
                    <option value="">All statuses</option>
                </select>
                <div className="view-toggle">
                    <button className={view === 'grid' ? 'selected' : ''} onClick={() => setView('grid')}>▦</button>
                    <button className={view === 'table' ? 'selected' : ''} onClick={() => setView('table')}>☷</button>
                </div>
            </div>
            {!data.items.length ? <Empty text="No listings found. Sync eBay to populate your catalog."/> : view === 'grid' ? <div className="listing-grid">
                {data.items.map(x => <button className="listing-card" key={x.ebayItemId} onClick={() => open(x)}>
                    <div className="listing-photo">
                        <Photo src={x.imageUrl || x.variations?.find(v => v.imageUrl)?.imageUrl} title={x.title}/>
                        <span className="pill">
                            {x.listingStatus || 'Unknown'}
                        </span>
                    </div>
                    <div className="listing-info">
                        <small>#
                            {x.ebayItemId}
                        </small>
                        <h3>
                            {x.title}
                        </h3>
                        <div className="listing-bottom">
                            <strong>
                                {money(x.price)}
                            </strong>
                            <span>
                                {x.variations?.length || 1} variants</span>
                        </div>
                    </div>
                </button>)}
            </div> : <div className="panel table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Listing</th>
                            <th>eBay ID</th>
                            <th>Status</th>
                            <th>Variations</th>
                            <th>Price</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.items.map(x => <tr key={x.ebayItemId}>
                            <td>
                                <div className="table-product">
                                    <Photo src={x.imageUrl || x.variations?.[0]?.imageUrl}/>
                                    <b>
                                        {x.title}
                                    </b>
                                </div>
                            </td>
                            <td>
                                {x.ebayItemId}
                            </td>
                            <td>
                                <span className="pill inline">
                                    {x.listingStatus}
                                </span>
                            </td>
                            <td>
                                {x.variations?.length || 1}
                            </td>
                            <td>
                                {money(x.price)}
                            </td>
                            <td>
                                <button className="text-btn" onClick={() => open(x)}>Open →</button>
                            </td>
                        </tr>)}
                    </tbody>
                </table>
            </div>}
            <div className="pager">
                <span>Page 
                    {page} · 
                    {data.total} listings</span>
                <Button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
                <Button disabled={page * 48 >= data.total} onClick={() => setPage(p => p + 1)}>Next</Button>
            </div>
 
            {editor && <div className="drawer-backdrop" onMouseDown={e => {
            if (e.target === e.currentTarget)
                setEditor(null);
        }}>
                <div className="drawer">
                    <div className="drawer-head">
                        <div>
                            <div className="eyebrow">LIVE LISTING · #
                                {selected}
                            </div>
                            <h2>
                                {editor.snapshot.title}
                            </h2>
                        </div>
                        <button className="close-btn" onClick={() => setEditor(null)}>×</button>
                    </div>
                    <div className="drawer-body">
                        <div className="detail-hero">
                            <Photo src={editor.snapshot.imageUrl || editor.snapshot.variations?.[0]?.imageUrl} title={editor.snapshot.title}/>
                            <div>
                                <span className="pill inline">
                                    {editor.snapshot.listingStatus}
                                </span>
                                <p>
                                    {editor.snapshot.variations?.length || 0} variations · 
                                    {changes.length} draft entries</p>
                                {editor.snapshot.viewUrl && <a href={editor.snapshot.viewUrl} target="_blank" rel="noreferrer">View on eBay ↗</a>}
                                {admin && editor.snapshot.sourceSection === 'ActiveList' && <button className="text-btn danger" onClick={() => {
            if (confirm('END this live eBay listing? This action cannot be undone.'))
                act(async () => {
                    await api(`/api/ebay/listings/${selected}/end`, 'POST', {
                        confirm: 'END LIVE LISTING', reason: 'NotAvailable'
                    });
                    setEditor(null);
                    await load();
                }, 'Listing ended on eBay.');
        }}>End listing</button>}
                            </div>
                        </div>
                        <div className="panel-head">
                            <div>
                                <h3>Variation editor</h3>
                            {admin && <Button disabled={busy} onClick={editDetails}>Edit listing details</Button>}
                                <p>Enter only values you want to change. Drafts are local until published.</p>
                            </div>
                        </div>
                        <div className="search">
                            <Icon name="search"/>
                            <input value={detailSearch} onChange={e => setDetailSearch(e.target.value)} placeholder="Find variation by SKU or number"/>
                        </div>
                        <div className="variation-list">
                            {variations.map(v => {
            const c = changes.find(x => x.sku === v.sku) || {};
            return <div className="variation-row" key={JSON.stringify(v.specifics)}>
                                <Photo src={v.imageUrl || editor.snapshot.imageUrl} title={v.sku}/>
                                <div className="variation-name">
                                    <b>
                                        {v.specifics?.find(s => ['number', 'numbers'].includes(s.name.toLowerCase()))?.values?.join(', ') || v.sku}
                                    </b>
                                    <small>
                                        {v.sku}
                                    </small>
                                </div>
                                <label>Live 
                                    {money(v.price)}
                                    {admin && <input type="number" min="0.01" step="0.01" placeholder="New price" value={c.price ?? ''} onChange={e => update(v.sku, 'price', e.target.value)}/>}
                                </label>
                                <label>Available 
                                    {v.availableQuantity}
                                    {admin && <input type="number" min="0" step="1" placeholder="New qty" value={c.quantity ?? ''} onChange={e => update(v.sku, 'quantity', e.target.value)}/>}
                                </label>
                            </div>;
        })}
                        </div>
                        {admin && <div className="drawer-actions">
                            <Button disabled={busy} onClick={save}>Save draft</Button>
                            <Button variant="primary" disabled={busy} onClick={preview}>Review & publish →</Button>
                        </div>}
 
                        {review && <div className="review-panel">
                            <h3>Review against live eBay</h3>
                            <p>Choose the exact fields to publish. Unselected fields stay as drafts.</p>
                            <div className="review-tools">
                                <button className="text-btn" onClick={() => setChecked(Object.fromEntries(review.changes.flatMap(c => ['price', 'quantity'].filter(f => c[f] !== undefined && c.valid).map(f => [c.sku + ':' + f, true]))))}>Select all</button>
                                <button className="text-btn" onClick={() => setChecked({})}>Clear</button>
                            </div>
                            {review.changes.flatMap(c => ['price', 'quantity'].filter(f => c[f] !== undefined).map(f => <label className="review-row" key={c.sku + f}>
                                <input type="checkbox" disabled={!c.valid} checked={!!checked[c.sku + ':' + f]} onChange={e => setChecked(p => ({
            ...p, [c.sku + ':' + f]: e.target.checked
        }))}/>
                                <span>
                                    <b>
                                        {c.sku}
                                    </b>
                                    <small>
                                        {f}
                                    </small>
                                </span>
                                <span>
                                    {c.current?.[f] ?? 'Unavailable'} → 
                                    <b>
                                        {c[f]}
                                    </b>
                                </span>
                            </label>))}
                            <Button
                                variant="primary"
                                disabled={busy || !Object.values(checked).some(Boolean)}
                                onClick={publish}
                            >
                                Publish selected changes
                            </Button>
                        </div>}
                    </div>
                </div>
            </div>}
        </>;
}
function Drafts({ api, act, admin, busy }) {
    const [items, setItems] = useState([]), [editing, setEditing] = useState(null), [form, setForm] = useState(empty()), [csv, setCsv] = useState('');
    const load = useCallback(() => api('/api/new-drafts').then(setItems), [api]);
    useEffect(() => {
        const tick = () => load().catch(console.error);
        tick();
        const timer = setInterval(tick, 30000);
        return () => clearInterval(timer);
    }, [load]);
    const start = () => {
        setEditing('new');
        setForm(empty());
    };
    const open = x => {
        setEditing(String(x._id));
        setForm({
            ...x, variations: x.variations || []
        });
    };
    const save = () => act(async () => {
        const payload = {
            ...form, variations: form.variations.map(v => ({
                ...v, price: Number(v.price), quantity: Number(v.quantity)
            }))
        };
        const result = editing === 'new' ? await api('/api/new-drafts', 'POST', payload) : await api(`/api/new-drafts/${editing}`, 'PUT', payload);
        setEditing(String(result._id));
        setForm(result);
        await load();
    }, 'Draft saved in MongoDB.');
    const editVar = (i, k, value) => setForm(p => ({
        ...p, variations: p.variations.map((v, j) => i === j ? {
            ...v, [k]: value
        } : v)
    }));

    const upload = async (file, sku, cover = false) => act(async () => {
        if (editing === 'new')
            throw Error('Save the draft before uploading photos');

        if (!/\.(jpe?g|png|webp)$/i.test(file.name))
            throw Error('Use a JPEG, PNG or WebP image');

        if (file.size > 12 * 1024 * 1024)
            throw Error('Image exceeds 12MB');

        const image = await new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

        const result = await api(
            `/api/new-drafts/${editing}/image`,
            'POST',
            { image, sku, cover }
        );

        setForm(p => cover ? {
            ...p,
            coverImageUrl: result.imageUrl
        } : {
            ...p,
            variations: p.variations.map(v => v.sku === sku ? {
                ...v,
                imageUrl: result.imageUrl
            } : v)
        });

        await load();
    }, 'Image uploaded to eBay.');

    const parseCsv = async (file) => {
        const text = await file.text();
        const lines = text.trim().split(/\r?\n/).map(l => l.split(',').map(x => x.trim().replace(/^"|"$/g, '')));
        const headers = lines.shift().map(x => x.toLowerCase());
        const rows = lines.map(cols => Object.fromEntries(headers.map((h, i) => [h, cols[i] || ''])));
        setForm(p => ({
            ...p, variations: rows.map(r => ({
                number: r.number || '', sku: r.sku || '', label: r.label || '', price: Number(r.price) || 1.99, quantity: Number(r.quantity) || 0, imageUrl: r.imageurl || ''
            }))
        }));
    };
    const publish = (verifyOnly = false) => act(async () => {
        if (editing === 'new')
            throw Error('Save the draft first');
        if (!verifyOnly && !confirm('Publish this NEW listing LIVE on eBay?'))
            return;
        const r = await api(`/api/new-drafts/${editing}/${verifyOnly ? 'verify' : 'publish'}`, 'POST', {
            confirm: verifyOnly ? '' : 'PUBLISH NEW LISTING'
        });
        if (!verifyOnly) {
            setEditing(null);
            await load();
        }
        return r;
    }, verifyOnly ? 'eBay listing verification succeeded.' : 'New listing published on eBay.');
    return <>
            <PageTitle eyebrow="CREATION WORKSPACE" title="New listing drafts" desc="Build listings with photos, variations, and prices before going live." actions={<Button variant="primary" onClick={start}>
                <Icon name="plus"/> Create listing</Button>}/>
            {editing === null ? <div className="draft-grid">
                {items.map(x => <button className="draft-card" key={x._id} onClick={() => open(x)}>
                    <div className="draft-cover">
                        <Photo src={x.coverImageUrl || x.variations?.find(v => v.imageUrl)?.imageUrl} title={x.title}/>
                    </div>
                    <div className="draft-copy">
                        <span className={'pill inline ' + (x.status === 'published' ? 'published' : '')}>
                            {x.status}
                        </span>
                        <h3>
                            {x.title}
                        </h3>
                        <small>
                            {x.variations?.length || 0} variations · Updated 
                            {date(x.updatedAt)}
                        </small>
                    </div>
                </button>)}
                <button className="draft-card add-draft" onClick={start}>
                    <span>＋</span>
                    <b>Create a new listing</b>
                    <small>Start from scratch or import CSV</small>
                </button>
            </div> : <>
                <div className="editor-top">
                    <button className="text-btn" onClick={() => {
        setEditing(null);
        load();
    }}>
                        <Icon name="back"/> All drafts</button>
                    <span className="pill inline">
                        {form.status || 'draft'}
                    </span>
                </div>
                <div className="editor-grid">
                    <section className="panel form-panel">
                        <div className="panel-head">
                            <div>
                                <h2>Listing details</h2>
                                <p>Information buyers will see on eBay</p>
                            </div>
                        </div>
                        <div className="form-grid">
                            <label className="span-2">Listing title 
                                <span>
                                    {form.title?.length || 0}/80</span>
                                <input maxLength="80" value={form.title || ''} onChange={e => setForm(p => ({
        ...p, title: e.target.value
    }))} placeholder="e.g. Panini Russia 2018 World Cup Stickers"/>
                            </label>
                            <label>Category ID
                                <input value={form.categoryId || ''} onChange={e => setForm(p => ({
        ...p, categoryId: e.target.value
    }))}/>
                            </label>
                            <label className="span-2">Description
                                <textarea placeholder="Add a description" rows="5" value={form.description || ''} onChange={e => setForm(p => ({
        ...p, description: e.target.value
    }))}/>
                            </label>
                        </div>
                        <div className="panel-head border-top">
                            <div>
                                <h2>Listing images</h2>
                                <p>Images are uploaded to eBay while the listing is a draft.</p>
                            </div>
                        </div>
                        <div className="cover-upload">
                            <Photo src={form.coverImageUrl} title="Cover photo"/>
                            <div>
                                <b>Cover image</b>
                                <p>JPEG, PNG or WebP · Save draft before uploading</p>
                                <label className="btn secondary upload-btn">Upload cover
                                    <input type="file" accept="image/jpeg,image/png,image/webp" disabled={editing === 'new' || form.status === 'published' || busy} onChange={e => e.target.files?.[0] && upload(e.target.files[0], null, true)}/>
                                </label>
                            </div>
                        </div>
                    </section>
                    <section className="panel form-panel">
                        <div className="panel-head">
                            <div>
                                <h2>Variations 
                                    <span className="muted">(
                                        {form.variations.length}/250)</span>
                                </h2>
                                <p>Each variation has its own price, quantity and image.</p>
                            </div>
                            <div className="panel-actions">
                                <label className="btn secondary upload-btn">Import CSV
                                    <input type="file" accept=".csv" onChange={e => e.target.files?.[0] && parseCsv(e.target.files[0])}/>
                                </label>
                                <Button disabled={form.variations.length >= 250} onClick={() => setForm(p => ({
        ...p, variations: [...p.variations, {
                number: '', sku: '', label: '', price: 1.99, quantity: 1, imageUrl: ''
            }]
    }))}>＋ Add</Button>
                            </div>
                        </div>
                        <div className="new-variations">
                            {form.variations.map((v, i) => <div className="new-var" key={i}>
                                <div className="new-var-photo">
                                    <Photo src={v.imageUrl} title={v.label}/>
                                    <label className="photo-upload" title="Upload to eBay">＋
                                        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={editing === 'new' || form.status === 'published' || busy || !v.sku} onChange={e => e.target.files?.[0] && upload(e.target.files[0], v.sku)}/>
                                    </label>
                                </div>
                                <div className="new-var-fields">
                                    <label>Number
                                        <input value={v.number} placeholder="001" onChange={e => editVar(i, 'number', e.target.value)}/>
                                    </label>
                                    <label>SKU
                                        <input value={v.sku} placeholder="RUS-001" onChange={e => editVar(i, 'sku', e.target.value)}/>
                                    </label>
                                    <label>Player / label
                                        <input value={v.label} placeholder="Player name" onChange={e => editVar(i, 'label', e.target.value)}/>
                                    </label>
                                    <label>Price
                                        <input type="number" min="0.01" step="0.01" value={v.price} onChange={e => editVar(i, 'price', e.target.value)}/>
                                    </label>
                                    <label>Qty
                                        <input type="number" min="0" value={v.quantity} onChange={e => editVar(i, 'quantity', e.target.value)}/>
                                    </label>
                                </div>
                                <button className="remove-var" title="Remove variation" onClick={() => setForm(p => ({
        ...p, variations: p.variations.filter((_, j) => i !== j)
    }))}>×</button>
                            </div>)}
                        </div>
                    </section>
                </div>
                <div className="sticky-actions">
                    <div>
                        <b>
                            {form.variations.length} variations</b>
                        <small>Nothing is published until you confirm.</small>
                    </div>
                    <div className="panel-actions">
                        {form.status !== 'published' && <>
                            <Button disabled={busy} onClick={save}>Save draft</Button>
                            {editing !== 'new' && <Button disabled={busy} onClick={() => {
        if (confirm('Delete local draft?'))
            act(async () => {
                await api(`/api/new-drafts/${editing}`, 'DELETE');
                setEditing(null);
                await load();
            }, 'Draft deleted.');
    }}>Delete draft</Button>}
                            {editing !== 'new' && admin && <>
                                <Button disabled={busy} onClick={() => publish(true)}>Verify with eBay</Button>
                                <Button variant="primary" disabled={busy} onClick={() => publish(false)}>Publish listing →</Button>
                            </>}
                        </>}
                    </div>
                </div>
            </>}
        </>;
}
function Sales({ api, act, admin, busy }) {
    const [rates, setRates] = useState(null);
    useEffect(() => {
        api('/api/rates').then(setRates).catch(console.error);
    }, [api]);
    const [data, setData] = useState({
        items: [], stats: {}, total: 0
    }), [search, setSearch] = useState(''), [page, setPage] = useState(1);
    const load = useCallback(() => api('/api/sales?' + new URLSearchParams({
        search, page: String(page)
    })).then(setData), [api, search, page]);
    useEffect(() => {
        const tick = () => load().catch(console.error);
        tick();
        const timer = setInterval(tick, 30000);
        return () => clearInterval(timer);
    }, [load]);
    return <>
            <PageTitle eyebrow="BUSINESS PERFORMANCE" title="Sales & orders" desc={`Orders available in your database · Last synced ${date(data.lastSync)}`} actions={admin && <Button disabled={busy} onClick={() => act(async () => {
        await api('/api/sales/refresh', 'POST', {});
        await load();
    }, 'Recent eBay orders imported.')}>
                <Icon name="refresh"/> Import orders</Button>}/>
            <div className="stats three">
                <Stat label="Gross sales" value={money(data.stats?.revenue)} icon="↗" sub="Imported order totals"/>
                <Stat label="Orders" value={data.stats?.orders || 0} icon="◈" sub="Synced orders"/>
                <Stat label="Average order" value={money(data.stats?.orders ? data.stats.revenue / data.stats.orders : 0)} icon="◇" sub="Revenue per order"/>
            </div>
            {rates && (
                <div className="stats three">
                    <Stat
                        label="Revenue in Euros"
                        value={`€${(Number(data.stats?.revenue || 0) * rates.rates.EUR).toFixed(2)}`}
                        icon="€"
                        sub={`Exchange rate: ${rates.date}`}
                    />
                    <Stat
                        label="Revenue in Peruvian Soles"
                        value={`S/ ${(Number(data.stats?.revenue || 0) * rates.rates.PEN).toFixed(2)}`}
                        icon="S/"
                        sub={`Exchange rate: ${rates.date}`}
                    />
                </div>
            )}
            <div className="panel">
                <div className="panel-head">
                    <div>
                        <h2>Order history</h2>
                        <p>Latest imported eBay orders</p>
                    </div>
                    <div className="search">
                        <Icon name="search"/>
                        <input placeholder="Search orders" value={search} onChange={e => {
        setSearch(e.target.value);
        setPage(1);
    }}/>
                    </div>
                </div>
                <div className="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Order</th>
                                <th>Items</th>
                                <th>Buyer</th>
                                <th>Date</th>
                                <th>Status</th>
                                <th>Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.items.map(o => <tr key={o.ebayOrderId}>
                                <td>
                                    <b>
                                        {o.ebayOrderId}
                                    </b>
                                </td>
                                <td>
                                    {o.lines?.map(l => l.title || l.sku).filter(Boolean).join(', ').slice(0, 110) || '—'}
                                </td>
                                <td>
                                    {o.buyer || '—'}
                                </td>
                                <td>
                                    {date(o.createdAt)}
                                </td>
                                <td>
                                    <span className="pill inline">
                                        {o.status || '—'}
                                    </span>
                                </td>
                                <td>
                                    <b>
                                        {money(o.total)}
                                    </b>
                                </td>
                            </tr>)}
                        </tbody>
                    </table>
                    {!data.items.length && <Empty text="No orders imported yet. Click Import orders to fetch recent eBay orders."/>}
                </div>
            </div>
            <div className="pager">
                <span>Page 
                    {page} · 
                    {data.total} orders</span>
                <Button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
                <Button disabled={page * 50 >= data.total} onClick={() => setPage(p => p + 1)}>Next</Button>
            </div>
        </>;
}
function Users({ api, act, busy }) {
    const [users, setUsers] = useState([]), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [role, setRole] = useState('user');
    const load = useCallback(() => api('/api/users').then(setUsers), [api]);
    useEffect(() => {
        const tick = () => load().catch(console.error);
        tick();
        const timer = setInterval(tick, 30000);
        return () => clearInterval(timer);
    }, [load]);
    const [confirmPassword, setConfirmPassword] = useState('');
    const create = () => act(async () => {
        if (password !== confirmPassword) throw Error('Passwords do not match');
        await api('/api/users', 'POST', {
            email, password, role
        });
        setEmail('');
        setPassword('');
        setConfirmPassword('');
        await load();
    }, 'User account created.');
    return <>
            <PageTitle eyebrow="ACCESS MANAGEMENT" title="Team access" desc="Manage users and roles. Only admins can publish or edit live listings."/>
            <div className="two-cols">
                <section className="panel form-panel">
                    <h2>Add team member</h2>
                    <p className="muted">Team members can browse listings and view sales.</p>
                    <div className="form-grid single">
                        <label>Email
                            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="teammate@example.com"/>
                        </label>
                        <label>Password (10+ characters)
                            <input type="password" value={password} onChange={e => setPassword(e.target.value)}/>
                        </label>
                        <label>Confirm password
                            <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}/>
                        </label>
                        <label>Role
                            <select value={role} onChange={e => setRole(e.target.value)}>
                                <option value="user">User · Read only</option>
                                <option value="admin">Admin · Full access</option>
                            </select>
                        </label>
                        <Button variant="primary" disabled={busy} onClick={create}>Create user</Button>
                    </div>
                </section>
                <section className="panel form-panel">
                    <h2>Current team</h2>
                    {users.map(u => <div className="team-row" key={u._id}>
                        <div className="avatar">
                            {u.email[0].toUpperCase()}
                        </div>
                        <div>
                            <b>
                                {u.email}
                            </b>
                            <small>
                                {u.role}
                            </small>
                        </div>
                        <button className="text-btn danger" onClick={() => {
        if (confirm('Remove this user?'))
            act(async () => {
                await api(`/api/users/${u._id}`, 'DELETE');
                await load();
            }, 'User removed.');
    }}>Remove</button>
                    </div>)}
                    {!users.length && <Empty text="No team accounts yet. Use the admin API key to sign in."/>}
                </section>
            </div>
        </>;
}
createRoot(document.getElementById('root')).render(<App />);
