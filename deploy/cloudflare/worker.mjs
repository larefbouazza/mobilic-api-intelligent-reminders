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
  return env.DB.prepare("SELECT id,state,kind,version,updated_at,expires_at,history FROM demo_sessions WHERE id=? AND expires_at>?").bind(await hash(token),Date.now()).first();
}
const readHistory = s => JSON.parse(s.history || "[]");
const view = s => ({history:readHistory(s),mode:"synthetic_demo",state:s.state,kind:s.kind,version:s.version,updatedAt:s.updated_at,officialSync:false});
const page = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tokrize — Pilote Cloudflare</title><link rel="stylesheet" href="/style.css"><script defer src="/app.js"></script></head><body><main><h1>Tokrize — Temps Pro</h1><p>Prototype Cloudflare. Simulation uniquement : aucune donnée de salarié, aucun relevé officiel, aucune transmission à Mobilic.</p><p id="status" role="status">Chargement…</p><div id="actions"></div><h2>Historique de simulation</h2><ol id="history"></ol><p><a id="export" hidden href="api/demo/export">Exporter le journal CSV (non officiel)</a></p><p id="reminder" role="status"></p><button id="test-reminder" type="button">Tester un rappel</button><button id="refresh" type="button">Actualiser la session</button><p>Les sessions de démonstration expirent après 24 h. Les rappels affichés sont uniquement des simulations dans cet onglet ouvert. Aucun compte d’entreprise ni aucune synchronisation officielle.</p></main></body></html>';
const style = 'body{font:1rem system-ui;background:#f2f5f8;color:#142b40;margin:0}main{max-width:38rem;margin:3rem auto;padding:1.5rem;background:white;border-radius:1rem}button{font:inherit;padding:.75rem;margin:.25rem;border:1px solid #142b40;border-radius:.5rem;background:#142b40;color:white}button:disabled{opacity:.5}#status{font-weight:bold}';
const js = 'const statusEl=document.querySelector("#status"),actions=document.querySelector("#actions"),reminder=document.querySelector("#reminder");const base=location.pathname.startsWith("/temps-pro/")?"/temps-pro":"";let current=null;let remindedVersion=null;const historyEl=document.querySelector("#history"),exportLink=document.querySelector("#export");const labels={ready:"Prêt à simuler",working:"Mission ou tournée simulée en cours",paused:"Pause simulée",ended:"Simulation terminée",off:"Pas de travail (simulation)"};const available={ready:[["mission","Mission"],["tour","Tournée"],["off","Pas aujourd’hui"]],working:[["pause","Pause"],["end","Fin"]],paused:[["resume","Reprendre"],["end","Fin"]],ended:[],off:[]};let busy=false;async function call(path,body){const r=await fetch(base+path,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(r.status===401)return null;if(!r.ok)throw Error("Service indisponible ou action refusée ("+r.status+"). Rechargez la page.");return r.json()}function button(text,fn){const b=document.createElement("button");b.textContent=text;b.onclick=async()=>{if(busy)return;busy=true;for(const x of actions.children)x.disabled=true;try{await fn()}catch(e){statusEl.textContent=e.message}finally{busy=false;for(const x of actions.children)x.disabled=false}};actions.append(b)}function render(s){current=s;reminder.textContent="";actions.replaceChildren();historyEl.replaceChildren();exportLink.hidden=!s;exportLink.href=base+"/api/demo/export";if(s){const names={mission:"Mission",tour:"Tournée",off:"Pas aujourd’hui",pause:"Pause",resume:"Reprise",end:"Fin"};for(const e of s.history||[]){const li=document.createElement("li");li.textContent=new Date(e.at).toLocaleString("fr-FR")+" — "+(names[e.action]||"Action");historyEl.append(li);}}if(!s){statusEl.textContent="Aucune session de test";button("Démarrer une simulation",async()=>render(await call("/api/demo/session",{})));return}statusEl.textContent=labels[s.state];for(const [action,label] of available[s.state]||[])button(label,async()=>render(await call("/api/demo/action",{action,version:s.version})));}function checkReminder(force=false){if(!current||document.hidden||!["ready","working","paused"].includes(current.state))return;if(!force&&(Date.now()-current.updatedAt<60000||remindedVersion===current.version))return;remindedVersion=current.version;reminder.textContent="Rappel de démonstration : "+({ready:"Commencer une mission",working:"Penser à la pause",paused:"Reprendre après la pause"}[current.state]);}document.querySelector("#test-reminder").onclick=()=>checkReminder(true);document.querySelector("#refresh").onclick=()=>call("/api/demo/session").then(render).catch(e=>statusEl.textContent=e.message);setInterval(checkReminder,5000);document.addEventListener("visibilitychange",()=>checkReminder());call("/api/demo/session").then(render).catch(e=>statusEl.textContent=e.message);';
export default {
  async scheduled(controller,env) {
    await env.DB.prepare("DELETE FROM demo_sessions WHERE expires_at<=?").bind(controller.scheduledTime).run();
  },
  async fetch(request,env){
    try {
      const url=new URL(request.url),method=request.method;
      if(url.pathname===prefix && method==="GET")return response(null,308,{"Location":prefix+"/"});
      const mounted=url.pathname.startsWith(prefix+"/");
      const path=mounted?url.pathname.slice(prefix.length):url.pathname;
      if(method==="GET"&&path==="/")return response(mounted?page.replace('href="/style.css"','href="/temps-pro/style.css"').replace('src="/app.js"','src="/temps-pro/app.js"'):page,200,{"Content-Type":"text/html; charset=utf-8"});
      if(method==="GET"&&path==="/app.js")return response(js,200,{"Content-Type":"application/javascript; charset=utf-8"});
      if(method==="GET"&&path==="/style.css")return response(style,200,{"Content-Type":"text/css; charset=utf-8"});
      if(method==="GET"&&path==="/api/health"){
        await env.DB.prepare("SELECT 1 FROM demo_sessions LIMIT 1").first();
        return json({ok:true,service:"tokrize-edge-pilot",database:"D1",mode:"synthetic_demo",officialSync:false});
      }
      if(method==="GET"&&path==="/api/demo/export"){const s=await session(request,env);if(!s)return json({error:"no_session"},401);const csv="simulation_non_officielle;date_utc;action;etat\r\n"+readHistory(s).map(e=>["DEMO",new Date(e.at).toISOString(),e.action,e.state].join(";")).join("\r\n");return response(csv,200,{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=tokrize-simulation.csv"});}
      if(!["/api/demo/session","/api/demo/action"].includes(path))return json({error:"not_found"},404);
      if(method==="GET"&&path==="/api/demo/session"){const s=await session(request,env);return s?json(view(s)):json({error:"no_session"},401);}
      if(method!=="POST")return json({error:"method_not_allowed"},405,{"Allow":"GET, POST"});
      if(request.headers.get("Origin")!==url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({error:"forbidden"},403);
      const declared=Number(request.headers.get("Content-Length"));if(declared>256)return json({error:"too_large"},413);
      const reader=request.body?.getReader();let raw="",size=0;const decoder=new TextDecoder();
      if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>256){await reader.cancel();return json({error:"too_large"},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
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
      if(Object.keys(data).some(k=>!["action","version"].includes(k))||!Number.isInteger(data.version)||typeof data.action!=="string"||!Object.hasOwn(transitions[s.state],data.action))return json({error:"invalid_transition"},400);
      if(data.version!==s.version || s.version>=12)return json({error:"stale_or_limit"},409);
      const [next,kind=s.kind]=transitions[s.state][data.action],now=Date.now();
      const history=JSON.stringify([...readHistory(s),{at:now,action:data.action,state:next}]);
      const result=await env.DB.prepare("UPDATE demo_sessions SET state=?,kind=?,updated_at=?,history=?,version=version+1 WHERE id=? AND version=? AND expires_at>?").bind(next,kind,now,history,s.id,s.version,now).run();
      if(result.meta.changes!==1)return json({error:"stale_or_expired"},409);
      return json(view({state:next,kind,version:s.version+1,updated_at:now,history}));
    }catch{return json({error:"temporarily_unavailable"},503);}
  }
};