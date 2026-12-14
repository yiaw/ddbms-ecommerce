export const uiHtml = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DDBMS E-Commerce</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;background:#0f172a;color:#e2e8f0}
main{max-width:960px;margin:0 auto;padding:24px}
h1{font-size:24px;margin:0 0 4px}p{color:#94a3b8;margin:0 0 20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px}
.card{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:16px}
.card b{font-size:28px;display:block}.card span{color:#94a3b8;font-size:13px}
button{background:#2563eb;color:#fff;border:0;border-radius:8px;padding:10px 14px;margin:0 8px 8px 0;cursor:pointer;font-size:14px}
button:hover{background:#1d4ed8}button.alt{background:#334155}
pre{background:#020617;border:1px solid #334155;border-radius:12px;padding:16px;overflow:auto;max-height:420px;font-size:13px}
</style></head><body><main>
<h1>DDBMS E-Commerce</h1>
<p>Database terdistribusi: 3 PostgreSQL shard, replikasi katalog, scatter-gather, agregasi lintas shard, Saga checkout.</p>
<div class="grid" id="cards"></div>
<div>
<button onclick="run('/health')">Health</button>
<button onclick="run('/shards/stats')">Statistik shard</button>
<button onclick="run('/customers/7')">Customer 7 (satu shard)</button>
<button onclick="run('/customers?limit=5')">Customers (scatter-gather)</button>
<button onclick="run('/products?limit=5')">Products (replika)</button>
<button onclick="run('/stats/revenue')">Revenue (agregasi)</button>
<button class="alt" onclick="checkout(false)">Checkout sukses</button>
<button class="alt" onclick="checkout(true)">Checkout payment gagal</button>
</div>
<pre id="out">memuat statistik shard...</pre>
</main><script>
const out=document.getElementById('out');
async function show(res){const t=await res.text();try{out.textContent=res.status+' '+JSON.stringify(JSON.parse(t),null,2)}catch{out.textContent=res.status+' '+t}}
async function run(path){out.textContent='memuat '+path+' ...';show(await fetch(path))}
async function checkout(fail){
  out.textContent='checkout...';
  show(await fetch('/checkout',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({customer_id:7,product_id:11,quantity:1,payment_method:fail?'fail':'card',idempotency_key:'ui-'+Date.now()})}));
  loadCards();
}
async function loadCards(){
  const d=await (await fetch('/shards/stats')).json();
  document.getElementById('cards').innerHTML=d.shards.map(s=>
    '<div class="card"><span>shard '+s.shard+'</span><b>'+s.customers+'</b><span>customers · '+s.products+' products · '+s.orders+' orders</span></div>').join('');
}
loadCards().then(()=>run('/health')).catch(e=>out.textContent='gagal memuat: '+e.message);
</script></body></html>`;
