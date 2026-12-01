const transitions = {
  ready: {mission: ["working","mission"], tour: ["working","tour"], off: ["off",null]},
  working: {pause: ["paused"], end: ["ended"]},
  paused: {resume: ["working"], end: ["ended"]},
  ended: {}, off: {}
};
const security = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const response = (body,status=200,headers={}) => new Response(body,{status,headers:{...security,...headers}});
const json = (body,status=200,headers={}) => response(JSON.stringify(body),status,{"Content-Type":"application/json; charset=utf-8",...headers});
const prefix = "/temps-pro";
const cookieName = "__Host-tokrize-demo";
async function hash(value) {
  const b = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
}
async function session(request,env) {
  const token=(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(cookieName+"="))?.slice(cookieName.length+1);
  if(!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return env.DB.prepare("SELECT id,state,kind,version,updated_at,expires_at,history,push_status FROM demo_sessions WHERE id=? AND expires_at>?").bind(await hash(token),Date.now()).first();
}
const readHistory = s => JSON.parse(s.history || "[]");
const view = s => ({history:readHistory(s),pushStatus:s.push_status||"none",mode:"synthetic_demo",state:s.state,kind:s.kind,version:s.version,updatedAt:s.updated_at,officialSync:false});

export function allowedPushEndpoint(value) {
  if(typeof value!=="string"||value.length>1500)return null;
  try {
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash)return null;
    const valid=(u.hostname==="fcm.googleapis.com"&&/^\/(?:fcm\/send|wp)\/[A-Za-z0-9_:.~-]+$/.test(u.pathname))||
      (u.hostname==="updates.push.services.mozilla.com"&&/^\/wpush\/v2\/[A-Za-z0-9_:.~-]+$/.test(u.pathname))||
      (u.hostname==="web.push.apple.com"&&/^\/[A-Za-z0-9_:.~/-]+$/.test(u.pathname)&&u.pathname.length>12);
    return valid?u.href:null;
  }catch{return null;}
}
function b64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
export async function sendDemoPush(endpoint,env,send=fetch) {
  const url=allowedPushEndpoint(endpoint);
  if(!url||!env.VAPID_PRIVATE_JWK||!env.VAPID_PUBLIC_KEY)return false;
  const key=await crypto.subtle.importKey("jwk",JSON.parse(env.VAPID_PRIVATE_JWK),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const enc=new TextEncoder(),now=Math.floor(Date.now()/1000);
  const unsigned=b64url(enc.encode(JSON.stringify({typ:"JWT",alg:"ES256"})))+"."+b64url(enc.encode(JSON.stringify({aud:new URL(url).origin,exp:now+3600,sub:"https://tokrize.com"})));
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,enc.encode(unsigned));
  const result=await send(url,{method:"POST",redirect:"error",headers:{Authorization:"vapid t="+unsigned+"."+b64url(signature)+", k="+env.VAPID_PUBLIC_KEY,TTL:"300",Urgency:"normal"},body:new Uint8Array(0)});
  return result.status===201||result.status===202;
}
const sw = 'self.addEventListener("push",e=>e.waitUntil(self.registration.showNotification("Tokrize — rappel de démonstration",{body:"Ouvrez la simulation Temps Pro. Aucun relevé officiel.",tag:"tokrize-demo",data:{url:self.registration.scope}})));self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(clients.openWindow(self.registration.scope))});';

const page = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tokrize — Pilote Cloudflare</title><link rel="stylesheet" href="/style.css"><script defer src="/app.js"></script></head><body><header class="topbar"><a href="/">TOKRIZE</a><a href="/temps-pro/equipe/">Espace entreprise</a></header><main><p class="eyebrow">TEMPS DE TRAVAIL · SIMULATION</p><h1>Tokrize — Temps Pro</h1><p><a href="/temps-pro/equipe/">Entreprises et salariés — comptes de test</a></p><p>Prototype Cloudflare. Simulation uniquement : aucune donnée de salarié, aucun relevé officiel, aucune transmission à Mobilic.</p><section class="clockpanel"><p>Temps de travail simulé</p><strong id="elapsed">00:00:00</strong><p id="status" role="status">Chargement…</p><div id="actions"></div></section><h2>Historique de simulation</h2><ol id="history"></ol><p><a id="export" hidden href="api/demo/export">Exporter le journal CSV (non officiel)</a></p><p id="reminder" role="status"></p><h2>Notification de test</h2><p id="push-status" role="status"></p><button id="push-enable" type="button" disabled>Programmer une notification de test</button><button id="push-cancel" type="button" disabled>Annuler la notification</button><p>Facultatif : en autorisant le test, une adresse technique de notification est conservée au maximum 24 h et supprimée après la tentative ou l’annulation. Le service de notification de votre navigateur peut recevoir cette adresse. Aucune donnée de travail n’est transmise.</p><button id="test-reminder" type="button">Tester un rappel</button><button id="refresh" type="button">Actualiser la session</button><p>Les sessions de démonstration expirent après 24 h. Les rappels affichés sont uniquement des simulations dans cet onglet ouvert. Aucun compte d’entreprise ni aucune synchronisation officielle.</p></main></body></html>';
const style = ":root{color-scheme:light;--navy:#112a40;--muted:#52677b;--line:#dce5ec}*{box-sizing:border-box}[hidden]{display:none!important}body{font:16px/1.6 system-ui,sans-serif;background:#edf3f7;color:var(--navy);margin:0}.topbar{background:var(--navy);color:white;padding:1rem max(4%,calc((100% - 760px)/2));display:flex;justify-content:space-between;align-items:center;gap:1rem}.topbar a{color:white;font-weight:800;text-decoration:none}main{width:min(760px,92%);margin:2rem auto}.eyebrow{font-size:.77rem;letter-spacing:.1em;color:var(--muted);font-weight:800}h1{font-size:clamp(1.8rem,5vw,2.7rem);line-height:1.15;letter-spacing:-.04em}h2{font-size:1.2rem;margin-top:1.8rem}.clockpanel{background:white;border:1px solid var(--line);border-radius:1.2rem;padding:1.5rem;text-align:center}.clockpanel>p{margin:.5rem 0}#elapsed{display:block;font-size:clamp(2.5rem,9vw,4.2rem);font-weight:800;letter-spacing:-.06em;font-variant-numeric:tabular-nums}#actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.6rem;margin-top:1.2rem}button{font:inherit;font-weight:650;padding:.75rem;margin:.25rem;border:1px solid var(--navy);border-radius:.6rem;background:var(--navy);color:white}#actions button{min-height:75px;margin:0;color:var(--navy);border-color:var(--line);background:white}button:disabled{opacity:.5}#status{font-weight:bold}a{color:#244e70}a:focus-visible,button:focus-visible{outline:3px solid #5496ca;outline-offset:3px}#history{background:white;border-radius:1rem;padding:1rem 2rem}#history:empty{display:none}";
const js = 'const statusEl=document.querySelector("#status"),actions=document.querySelector("#actions"),reminder=document.querySelector("#reminder");const base=location.pathname.startsWith("/temps-pro/")?"/temps-pro":"";let current=null;let remindedVersion=null;function clock(){let start=null,total=0;for(const e of current?.history||[]){if(e.state==="working"&&start===null)start=e.at;else if(e.state!=="working"&&start!==null){total+=Math.max(0,e.at-start);start=null;}}if(start!==null)total+=Math.max(0,Date.now()-start);const sec=Math.floor(total/1000);document.querySelector("#elapsed").textContent=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,"0")).join(":");}setInterval(clock,1000);let registration=null;let pushKey=null;const pushStatus=document.querySelector("#push-status"),pushEnable=document.querySelector("#push-enable"),pushCancel=document.querySelector("#push-cancel");const historyEl=document.querySelector("#history"),exportLink=document.querySelector("#export");const labels={ready:"Prêt à simuler",working:"Mission ou tournée simulée en cours",paused:"Pause simulée",ended:"Simulation terminée",off:"Pas de travail (simulation)"};const available={ready:[["mission","Mission"],["tour","Tournée"],["off","Pas aujourd’hui"]],working:[["pause","Pause"],["end","Fin"]],paused:[["resume","Reprendre"],["end","Fin"]],ended:[],off:[]};let busy=false;async function call(path,body){const r=await fetch(base+path,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(r.status===401)return null;if(!r.ok)throw Error("Service indisponible ou action refusée ("+r.status+"). Rechargez la page.");return r.json()}function button(text,fn){const b=document.createElement("button");b.textContent=text;b.onclick=async()=>{if(busy)return;busy=true;for(const x of actions.children)x.disabled=true;try{await fn()}catch(e){statusEl.textContent=e.message}finally{busy=false;for(const x of actions.children)x.disabled=false}};actions.append(b)}function render(s){current=s;clock();updatePush();reminder.textContent="";actions.replaceChildren();historyEl.replaceChildren();exportLink.hidden=!s;exportLink.href=base+"/api/demo/export";if(s){const names={mission:"Mission",tour:"Tournée",off:"Pas aujourd’hui",pause:"Pause",resume:"Reprise",end:"Fin"};for(const e of s.history||[]){const li=document.createElement("li");li.textContent=new Date(e.at).toLocaleString("fr-FR")+" — "+(names[e.action]||"Action");historyEl.append(li);}}if(!s){statusEl.textContent="Aucune session de test";button("Démarrer une simulation",async()=>render(await call("/api/demo/session",{})));return}statusEl.textContent=labels[s.state];for(const [action,label] of available[s.state]||[])button(label,async()=>render(await call("/api/demo/action",{action,version:s.version})));}function updatePush(){const p=current?.pushStatus||"none";pushEnable.disabled=!(registration&&pushKey&&current&&p==="none");pushCancel.disabled=p!=="scheduled";pushStatus.textContent=({none:"Aucune notification programmée",scheduled:"Test programmé dans les prochaines minutes",attempted:"Tentative en cours ou résultat indéterminé",accepted:"Test accepté par le service de notification (réception non confirmée)",failed:"Échec de la tentative",revoked:"Test annulé"})[p]||"Indisponible";}async function initPush(){if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window))return;try{const config=await call("/api/demo/push-config");if(!config?.publicKey)return;if(base!=="/temps-pro")return;const reg=await navigator.serviceWorker.register(base+"/notification-sw.js",{scope:base+"/"});if(!reg.active){const pending=reg.installing||reg.waiting;if(!pending)return;await new Promise((resolve,reject)=>{if(pending.state==="activated")return resolve();pending.addEventListener("statechange",()=>{if(pending.state==="activated")resolve();else if(pending.state==="redundant")reject(Error("service worker unavailable"));});});}if(!reg.active||reg.scope!==location.origin+base+"/")return;registration=reg;pushKey=config.publicKey;updatePush()}catch{pushStatus.textContent="Notifications indisponibles sur cet appareil";}}pushEnable.onclick=async()=>{if(!current||!registration||!pushKey)return;pushEnable.disabled=true;try{const key=Uint8Array.from(atob(pushKey.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(pushKey.length/4)*4,"=")),c=>c.charCodeAt(0));const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});render(await call("/api/demo/push",{endpoint:subscription.endpoint}));}catch{pushStatus.textContent="Autorisation refusée ou test indisponible";pushEnable.disabled=false;}};pushCancel.onclick=async()=>{try{render(await call("/api/demo/push-cancel",{}));const subscription=await registration?.pushManager.getSubscription();if(subscription)await subscription.unsubscribe();}catch{pushStatus.textContent="Annulation non confirmée, actualisez la page";}};initPush();function checkReminder(force=false){if(!current||document.hidden||!["ready","working","paused"].includes(current.state))return;if(!force&&(Date.now()-current.updatedAt<60000||remindedVersion===current.version))return;remindedVersion=current.version;reminder.textContent="Rappel de démonstration : "+({ready:"Commencer une mission",working:"Penser à la pause",paused:"Reprendre après la pause"}[current.state]);}document.querySelector("#test-reminder").onclick=()=>checkReminder(true);document.querySelector("#refresh").onclick=()=>call("/api/demo/session").then(render).catch(e=>statusEl.textContent=e.message);setInterval(checkReminder,5000);document.addEventListener("visibilitychange",()=>checkReminder());call("/api/demo/session").then(render).catch(e=>statusEl.textContent=e.message);';
export default {
  async scheduled(controller,env) {
    await env.DB.prepare("DELETE FROM demo_sessions WHERE expires_at<=?").bind(controller.scheduledTime).run();
    if(!env.VAPID_PRIVATE_JWK||!env.VAPID_PUBLIC_KEY)return;
    const due=await env.DB.prepare("SELECT id,push_endpoint FROM demo_sessions WHERE push_status=\'scheduled\' AND push_due<=? AND expires_at>? LIMIT 3").bind(controller.scheduledTime,controller.scheduledTime).all();
    for(const s of due.results||[]){
      const claimed=await env.DB.prepare("UPDATE demo_sessions SET push_status=\'attempted\',push_endpoint=NULL,push_due=NULL WHERE id=? AND push_status=\'scheduled\' AND expires_at>?").bind(s.id,Date.now()).run();
      if(claimed.meta.changes!==1)continue;
      let ok=false;try{ok=await sendDemoPush(s.push_endpoint,env);}catch{}
      await env.DB.prepare("UPDATE demo_sessions SET push_status=? WHERE id=? AND push_status=\'attempted\'").bind(ok?"accepted":"failed",s.id).run();
    }
  },
  async fetch(request,env){
    try {
      const url=new URL(request.url),method=request.method;
      if(url.pathname===prefix && method==="GET")return response(null,308,{"Location":prefix+"/"});
      const mounted=url.pathname.startsWith(prefix+"/");
      const path=mounted?url.pathname.slice(prefix.length):url.pathname;
      if(method==="GET"&&path==="/")return response(mounted?page.replace('href="/style.css"','href="/temps-pro/style.css"').replace('src="/app.js"','src="/temps-pro/app.js"'):page,200,{"Content-Type":"text/html; charset=utf-8"});
      if(method==="GET"&&path==="/app.js")return response(js,200,{"Content-Type":"application/javascript; charset=utf-8"});
      if(method==="GET"&&path==="/notification-sw.js")return response(sw,200,{"Content-Type":"application/javascript; charset=utf-8"});
      if(method==="GET"&&path==="/api/demo/push-config")return json({publicKey:env.VAPID_PRIVATE_JWK?env.VAPID_PUBLIC_KEY||null:null});
      if(method==="GET"&&path==="/style.css")return response(style,200,{"Content-Type":"text/css; charset=utf-8"});
      if(method==="GET"&&path==="/api/health"){
        await env.DB.prepare("SELECT 1 FROM demo_sessions LIMIT 1").first();
        return json({ok:true,service:"tokrize-edge-pilot",database:"D1",mode:"synthetic_demo",officialSync:false});
      }
      if(method==="GET"&&path==="/api/demo/export"){const s=await session(request,env);if(!s)return json({error:"no_session"},401);const csv="simulation_non_officielle;date_utc;action;etat\r\n"+readHistory(s).map(e=>["DEMO",new Date(e.at).toISOString(),e.action,e.state].join(";")).join("\r\n");return response(csv,200,{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=tokrize-simulation.csv"});}
      if(!["/api/demo/session","/api/demo/action","/api/demo/push","/api/demo/push-cancel"].includes(path))return json({error:"not_found"},404);
      if(method==="GET"&&path==="/api/demo/session"){const s=await session(request,env);return s?json(view(s)):json({error:"no_session"},401);}
      if(method!=="POST")return json({error:"method_not_allowed"},405,{"Allow":"GET, POST"});
      if(request.headers.get("Origin")!==url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({error:"forbidden"},403);
      const limit=path==="/api/demo/push"?2048:256;const declared=Number(request.headers.get("Content-Length"));if(declared>limit)return json({error:"too_large"},413);
      const reader=request.body?.getReader();let raw="",size=0;const decoder=new TextDecoder();
      if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return json({error:"too_large"},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
      let data;try{data=JSON.parse(raw);}catch{return json({error:"invalid_json"},400);}
      if(!data || typeof data!=="object" || Array.isArray(data))return json({error:"invalid_input"},400);
      const s=await session(request,env);
      if(path==="/api/demo/session"){
        if(Object.keys(data).length)return json({error:"no_personal_data"},400);
        if(s)return json(view(s));
        const now=Date.now(),expires=now+86400000;
        const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
        await env.DB.prepare("DELETE FROM demo_sessions WHERE expires_at<=?").bind(now).run();
        const result=await env.DB.prepare("INSERT INTO demo_sessions(id,state,updated_at,expires_at) SELECT ?, 'ready', ?, ? WHERE (SELECT COUNT(*) FROM demo_sessions)<100").bind(await hash(token),now,expires).run();
        if(result.meta.changes!==1)return json({error:"pilot_capacity"},429);
        return json(view({state:"ready",kind:null,version:0,updated_at:now}),201,{"Set-Cookie":cookieName+"="+token+"; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400"});
      }
      if(!s)return json({error:"no_session"},401);
      if(path==="/api/demo/push"){
        if(!env.VAPID_PRIVATE_JWK||!env.VAPID_PUBLIC_KEY)return json({error:"push_disabled"},503);
        const endpoint=allowedPushEndpoint(data.endpoint);
        if(!endpoint||Object.keys(data).length!==1)return json({error:"invalid_subscription"},400);
        const now=Date.now();
        const result=await env.DB.prepare("UPDATE demo_sessions SET push_endpoint=?,push_due=?,push_status='scheduled' WHERE id=? AND push_status='none' AND expires_at>?").bind(endpoint,now+60000,s.id,now+300000).run();
        if(result.meta.changes!==1)return json({error:"already_used_or_expiring"},409);
        return json(view({...s,push_status:"scheduled"}));
      }
      if(path==="/api/demo/push-cancel"){
        if(Object.keys(data).length)return json({error:"invalid_input"},400);
        const result=await env.DB.prepare("UPDATE demo_sessions SET push_endpoint=NULL,push_due=NULL,push_status='revoked' WHERE id=? AND push_status='scheduled'").bind(s.id).run();
        if(result.meta.changes!==1)return json({error:"not_scheduled"},409);
        return json(view({...s,push_status:"revoked"}));
      }
      if(Object.keys(data).some(k=>!["action","version"].includes(k))||!Number.isInteger(data.version)||typeof data.action!=="string"||!Object.hasOwn(transitions[s.state],data.action))return json({error:"invalid_transition"},400);
      if(data.version!==s.version || s.version>=12)return json({error:"stale_or_limit"},409);
      const [next,kind=s.kind]=transitions[s.state][data.action],now=Date.now();
      const history=JSON.stringify([...readHistory(s),{at:now,action:data.action,state:next}]);
      const result=await env.DB.prepare("UPDATE demo_sessions SET state=?,kind=?,updated_at=?,history=?,version=version+1 WHERE id=? AND version=? AND expires_at>?").bind(next,kind,now,history,s.id,s.version,now).run();
      if(result.meta.changes!==1)return json({error:"stale_or_expired"},409);
      return json(view({...s,state:next,kind,version:s.version+1,updated_at:now,history}));
    }catch{return json({error:"temporarily_unavailable"},503);}
  }
};