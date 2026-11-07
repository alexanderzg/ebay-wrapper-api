import React, {useEffect,useState} from 'react';

export default function ListingDashboard({api}) {
  const [data,setData]=useState({items:[],total:0});
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState(null);
  const [editor,setEditor]=useState(null);
  const [review,setReview]=useState(null);
  const [checked,setChecked]=useState({});
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const run=async fn=>{setBusy(true);setError('');try {await fn();}catch(e){setError(e.message);}finally{setBusy(false);}};
  const load=async()=>setData(await api(`/api/ebay/listings?${new URLSearchParams({search,page:String(page)})}`));
  useEffect(()=>{load().catch(e=>setError(e.message));const t=setInterval(()=>load().catch(()=>{}),30000);return()=>clearInterval(t);},[api,search,page]);
  const open=async item=>run(async()=>{setSelected(item.ebayItemId);setEditor(await api(`/api/ebay/listings/${item.ebayItemId}/draft`));setReview(null);setChecked({});});
  const changes=editor?.draft?.changes||[];
  const update=(sku,field,value)=>setEditor(prev=>{
    const others=prev.draft.changes.filter(c=>c.sku!==sku);
    const current=prev.draft.changes.find(c=>c.sku===sku)||{sku};
    const next={...current,[field]:value};
    return {...prev,draft:{...prev.draft,changes:[...others,next]}};
  });
  const save=async()=>run(async()=>{const clean=changes.map(c=>({sku:c.sku,...(c.price!==undefined&&c.price!==''?{price:Number(c.price)}:{}),...(c.quantity!==undefined&&c.quantity!==''?{quantity:Number(c.quantity)}:{})})).filter(c=>c.price!==undefined||c.quantity!==undefined);setEditor(await api(`/api/ebay/listings/${selected}/draft`,'PUT',{changes:clean}));setMessage('Draft saved to MongoDB. Nothing published.');setReview(null);});
  const preview=async()=>run(async()=>{setReview(await api(`/api/ebay/listings/${selected}/review`));setChecked({});setMessage('Compared with current live eBay values.');});
  const toggle=(sku,field,yes)=>setChecked(p=>({...p,[`${sku}:${field}`]:yes}));
  const publish=async()=>run(async()=>{
    const selectedChanges=(review?.changes||[]).map(c=>({sku:c.sku,fields:['price','quantity'].filter(f=>checked[`${c.sku}:${f}`])})).filter(c=>c.fields.length);
    if(!selectedChanges.length) throw Error('Select at least one change');
    if(!window.confirm(`Publish ${selectedChanges.length} variation updates to LIVE eBay?`)) return;
    const result=await api(`/api/ebay/listings/${selected}/publish`,'POST',{confirm:'PUBLISH SELECTED CHANGES',selected:selectedChanges});
    setMessage(`${result.published} variations updated on eBay. ${result.remaining} draft changes remain.`);
    setEditor(await api(`/api/ebay/listings/${selected}/draft`));setReview(null);setChecked({});
    await api('/api/ebay/listings/refresh','POST',{});await load();
  });
  return <section>
    <h2>eBay Listings & Draft Editor ({data.total})</h2>
    <p>eBay is the live source of truth. Edits remain local until you explicitly publish selected changes.</p>
    <p>Last sync: {data.lastSync?new Date(data.lastSync).toLocaleString():'Not synced'}</p>
    <input placeholder="Search listings" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} />
    <button disabled={busy} onClick={()=>run(async()=>{await api('/api/ebay/listings/refresh','POST',{});await load();})}>Refresh from eBay</button>
    {error&&<p role="alert" style={{color:'crimson'}}>{error}</p>}{message&&<p>{message}</p>}
    <div style={{maxHeight:380,overflow:'auto'}}><table style={{width:'100%'}}><thead><tr><th>eBay ID</th><th>Title</th><th>Status</th><th>Variations</th><th></th></tr></thead><tbody>
      {data.items.map(x=><tr key={x.ebayItemId}><td>{x.ebayItemId}</td><td>{x.title}</td><td>{x.listingStatus}</td><td>{x.variations?.length||0}</td><td><button disabled={busy} onClick={()=>open(x)}>Edit draft</button></td></tr>)}
    </tbody></table></div>
    <button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button> Page {page} <button disabled={page*50>=data.total} onClick={()=>setPage(p=>p+1)}>Next</button>
    {editor&&<section style={{border:'1px solid #aaa',padding:16,marginTop:18}}>
      <h3>Draft: {editor.snapshot.title} ({selected})</h3>
      <p>Enter only values you want to change. Quantity means available stock, not lifetime quantity.</p>
      <div style={{maxHeight:440,overflow:'auto'}}><table style={{width:'100%'}}><thead><tr><th>SKU</th><th>Live price</th><th>Draft price</th><th>Live available</th><th>Draft available</th></tr></thead><tbody>
        {(editor.snapshot.variations||[]).map(v=>{const c=changes.find(c=>c.sku===v.sku)||{};return <tr key={v.sku}><td>{v.sku}</td><td>${v.price}</td><td><input style={{width:95}} type="number" min="0.01" step="0.01" placeholder="Unchanged" value={c.price??''} onChange={e=>update(v.sku,'price',e.target.value)}/></td><td>{v.availableQuantity}</td><td><input style={{width:95}} type="number" min="0" step="1" placeholder="Unchanged" value={c.quantity??''} onChange={e=>update(v.sku,'quantity',e.target.value)}/></td></tr>})}
      </tbody></table></div>
      <button disabled={busy} onClick={save}>Save draft</button> <button disabled={busy} onClick={preview}>Review against LIVE eBay</button> <button onClick={()=>{setEditor(null);setReview(null);}}>Close</button>
      {review&&<section style={{marginTop:14}}><h3>Review & Publish</h3><p>Check each field to publish. Unchecked fields stay as drafts. Save your draft before reviewing.</p>
        <button onClick={()=>setChecked(Object.fromEntries(review.changes.flatMap(c=>['price','quantity'].filter(f=>c[f]!==undefined&&c.valid).map(f=>[`${c.sku}:${f}`,true]))))}>Select all</button> <button onClick={()=>setChecked({})}>Clear selection</button>
        <div style={{maxHeight:340,overflow:'auto'}}><table style={{width:'100%'}}><thead><tr><th>SKU</th><th>Field</th><th>Live eBay</th><th>Draft</th><th>Publish?</th></tr></thead><tbody>
          {review.changes.flatMap(c=>['price','quantity'].filter(f=>c[f]!==undefined).map(f=><tr key={`${c.sku}:${f}`}><td>{c.sku}</td><td>{f}</td><td>{c.current?.[f]??'Unavailable'}</td><td>{c[f]}</td><td><input type="checkbox" disabled={!c.valid} checked={!!checked[`${c.sku}:${f}`]} onChange={e=>toggle(c.sku,f,e.target.checked)}/></td></tr>))}
        </tbody></table></div>
        <button disabled={busy} onClick={publish}>Publish Selected Changes to LIVE eBay</button>
      </section>}
    </section>}
  </section>;
}
