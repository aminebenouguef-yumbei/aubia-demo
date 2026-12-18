// Démo hors de Claude : remplace window.claude (base, photos, identité) par un stockage LOCAL au navigateur.
// Rien n'est envoyé sur Internet : photos et remarques restent sur cet appareil (IndexedDB), effacées si on vide les données du site.
(()=>{
if(window.claude)return;
window.AUBIA_LOCAL=true;
const idb=new Promise((res,rej)=>{const r=indexedDB.open('aubia-demo-local',1);r.onupgradeneeded=()=>{r.result.createObjectStore('docs');r.result.createObjectStore('photos')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=(store,mode,fn)=>idb.then(d=>new Promise((res,rej)=>{const t=d.transaction(store,mode),s=t.objectStore(store),out=fn(s);t.oncomplete=()=>res(out&&'result' in out?out.result:undefined);t.onerror=()=>rej(t.error)}));

// ---- Base : seulement ce que l'app utilise (collection().where(champ,'==',v).onSnapshot, doc().set) ----
const DOCS=new Map(),SUBS=new Set(); // clé = collection + '/' + id
const loaded=tx('docs','readonly',s=>{const r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(c){DOCS.set(c.key,c.value);c.continue()}};return null});
const pick=(field,o)=>field.split('.').reduce((a,k)=>a?.[k],o);
const snap=(coll,field,val)=>{const docs=[];for(const [k,v] of DOCS){const i=k.indexOf('/');if(k.slice(0,i)===coll&&pick(field,v)===val)docs.push({id:k.slice(i+1),data:()=>structuredClone(v)})}return {docs,empty:!docs.length,size:docs.length,metadata:{fromCache:false}}};
const notify0=coll=>SUBS.forEach(s=>{if(s.coll===coll)try{s.cb(snap(s.coll,s.field,s.val))}catch(e){console.error(e)}});
// Dans Claude la mise à jour arrive après la fermeture de la fenêtre ; ici elle est immédiate et l'app ne redessine pas
// tant qu'une fenêtre (#sheet) est ouverte : on renvoie la mise à jour à sa fermeture.
const LATER=new Set(),isOpen=()=>document.getElementById('sheet')?.classList.contains('on');
const notify=coll=>{notify0(coll);if(isOpen())LATER.add(coll)};
const watch=()=>{const sh=document.getElementById('sheet');if(!sh)return setTimeout(watch,200);
  new MutationObserver(()=>{if(!isOpen()&&LATER.size){const c=[...LATER];LATER.clear();c.forEach(notify0)}}).observe(sh,{attributes:true,attributeFilter:['class']})};
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',watch):watch();
const db={collection:coll=>({
  where:(field,op,val)=>({onSnapshot(cb){const s={coll,field,val,cb};SUBS.add(s);loaded.then(()=>SUBS.has(s)&&cb(snap(coll,field,val)));return()=>SUBS.delete(s)}}),
  doc:id=>({
    async set(data,opt){await loaded;const k=coll+'/'+id,v=JSON.parse(JSON.stringify(opt?.merge?{...(DOCS.get(k)||{}),...data}:data));await tx('docs','readwrite',s=>s.put(v,k));DOCS.set(k,v);notify(coll)},
    async get(){await loaded;const v=DOCS.get(coll+'/'+id);return {id,exists:!!v,data:()=>v&&structuredClone(v)}},
    async delete(){await tx('docs','readwrite',s=>s.delete(coll+'/'+id));DOCS.delete(coll+'/'+id);notify(coll)}
  })
})};

// ---- Photos : gardées dans IndexedDB ; l'app les affiche par l'adresse /_blob/<id>, remplacée ici par l'image locale ----
const URLS=new Map(),BLANK='data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const assets={async upload(blob){
  const id='ph_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  await tx('photos','readwrite',s=>s.put(blob,id));URLS.set(id,URL.createObjectURL(blob));
  return {id,url:'/_blob/'+id};
}};
function fix(img){
  const s=img.getAttribute('src')||'';if(!s.startsWith('/_blob/'))return;
  const id=decodeURIComponent(s.slice(7));
  if(URLS.has(id)){img.src=URLS.get(id);return}
  img.src=BLANK;
  tx('photos','readonly',s=>s.get(id)).then(b=>{if(!b)return;if(!URLS.has(id))URLS.set(id,URL.createObjectURL(b));if(img.src===BLANK)img.src=URLS.get(id)}).catch(()=>{});
}
new MutationObserver(ms=>{for(const m of ms){
  if(m.type==='attributes'){if(m.target.tagName==='IMG')fix(m.target);continue}
  m.addedNodes.forEach(n=>{if(n.nodeType!==1)return;if(n.tagName==='IMG')fix(n);n.querySelectorAll?.('img[src^="/_blob/"]').forEach(fix)});
}}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
// liens « voir la photo » éventuels
document.addEventListener('click',e=>{const a=e.target.closest?.('a[href^="/_blob/"]');if(!a)return;const id=decodeURIComponent(a.getAttribute('href').slice(7));if(URLS.has(id)){e.preventDefault();window.open(URLS.get(id),'_blank')}},true);

const user={id:async()=>'demo',profiles:async ids=>Object.fromEntries(ids.map(i=>[i,{name:i==='demo'?'Vous (démo)':''}]))};
const S={db,assets,user};
window.claude={use:n=>S[n]?Promise.resolve(S[n]):Promise.reject(new Error('indisponible dans la démo'))};
})();
