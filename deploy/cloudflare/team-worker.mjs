const prefix="/temps-pro/equipe";
const cookieName="__Host-tokrize-team";
const TTL=86400000;
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const response=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
const json=(body,status=200,extra={})=>response(JSON.stringify(body),status,{"Content-Type":"application/json; charset=utf-8",...extra});
const error=(code,status=400)=>json({error:code},status);
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
const secret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const valid=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const validId=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
const cookie=(s,max=86400)=>cookieName+"="+s+"; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age="+max;
const transitions={ready:{mission:"working",tour:"working",off:"off"},working:{pause:"paused",end:"ended"},paused:{resume:"working",end:"ended"},ended:{},off:{}};
const memberView=m=>({id:m.id,state:m.state,version:m.version,active:!!m.active,history:JSON.parse(m.history),updatedAt:m.updated_at});
async function actorFor(db,token,now=Date.now()){
 if(!valid(token))return null;
 const h=await hash(token);
 const team=await db.prepare("SELECT id,expires_at FROM tp_teams WHERE manager_hash=? AND expires_at>?").bind(h,now).first();
 if(team)return {role:"manager",teamId:team.id,expiresAt:team.expires_at};
 const m=await db.prepare("SELECT m.*,t.expires_at FROM tp_members m JOIN tp_teams t ON t.id=m.team_id WHERE m.token_hash=? AND m.active=1 AND t.expires_at>?").bind(h,now).first();
 return m?{role:"worker",teamId:m.team_id,expiresAt:m.expires_at,member:memberView(m)}:null;
}
function currentToken(req){return (req.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))?.slice(cookieName.length+1);}
async function readBody(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))return null;
 if(Number(req.headers.get("Content-Length"))>512)return null;
 const reader=req.body?.getReader();let size=0,raw="";const dec=new TextDecoder();
 if(reader){for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return null;}raw+=dec.decode(value,{stream:true});}raw+=dec.decode();}
 try{const data=JSON.parse(raw);return data&&typeof data==="object"&&!Array.isArray(data)?data:null;}catch{return null;}
}
const keys=(data,wanted)=>Object.keys(data).length===wanted.length&&wanted.every(k=>Object.hasOwn(data,k));
const page='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tokrize — Équipes de test</title><link rel="stylesheet" href="style.css"><script defer src="app.js"></script></head><body><header class="topbar"><a href="/">TOKRIZE <small>Temps Pro</small></a><a href="/temps-pro/">Simulation individuelle</a></header><main><p class="eyebrow">ESPACE PROFESSIONNEL · PILOTE</p><h1>Entreprises et salariés</h1><p class="notice">Pilote de démonstration exclusivement. N’entrez ni nom, ni adresse e-mail, ni données réelles de salariés. Les entreprises et comptes fictifs expirent après 24 h. Aucun relevé officiel ou envoi à Mobilic.</p><p id="status" role="status"></p><section id="guest" class="panel"><h2>Créer une entreprise fictive</h2><button id="create">Créer un compte responsable de test</button><h2>Rejoindre une entreprise fictive</h2><label>Code d’invitation <input id="invite" type="password" maxlength="64" autocomplete="off"></label><button id="join">Rejoindre comme salarié de test</button><h2>Se reconnecter</h2><label>Clé de compte <input id="key" type="password" maxlength="64" autocomplete="off"></label><button id="login">Connexion</button></section><section id="account" hidden><h2 id="role"></h2><p id="team"></p><button id="logout">Déconnexion</button><button id="refresh">Actualiser</button><section id="manager" hidden><div class="metrics"><article><small>Salariés actifs</small><strong id="metric-total">0</strong></article><article><small>En activité</small><strong id="metric-work">0</strong></article><article><small>En pause</small><strong id="metric-pause">0</strong></article><article><small>Absents</small><strong id="metric-off">0</strong></article></div><div class="panel"><h3>Activité simulée par statut</h3><div id="chart" class="chart"></div></div><div class="panel"><h3>Inviter un salarié fictif</h3><button id="new-invite">Créer une invitation à usage unique</button><h3>Invitations</h3><ul id="invitations"></ul></div><div class="panel"><h3>Salariés de test</h3><ul id="members"></ul></div><div class="panel"><h3>Fonctions en préparation</h3><p>Planning · Véhicules · Synchronisation Mobilic · Abonnement et factures</p><a href="/#tarifs">Tarifs de lancement prévus</a></div></section><section id="worker" hidden><div class="panel clockpanel"><small>Temps de travail simulé</small><strong id="elapsed" class="elapsed">00:00:00</strong><p id="work-state"></p><div id="actions" class="actiongrid"></div></div><div class="panel"><h3>Accès contrôleurs</h3><p>Non disponible : connexion Mobilic officielle nécessaire.</p></div><div class="panel"><h3>Historique</h3><ol id="journal"></ol></div><nav class="bottomnav"><a href="#account">Accueil</a><a href="#journal">Historique</a><a href="/temps-pro/">Rappels test</a></nav></section></section><section id="credential" hidden><h2 id="credential-title"></h2><p>Copiez cette clé confidentielle. Elle ne sera plus affichée. Ne la communiquez qu’au destinataire de l’invitation, le cas échéant.</p><textarea id="credential-value" readonly rows="3"></textarea><button id="copy">Copier</button><button id="hide">Masquer</button></section></main></body></html>';
const css=":root{color-scheme:light;--navy:#112a40;--muted:#52677b;--line:#dce5ec}*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#edf3f7;color:var(--navy);font:16px/1.55 system-ui,sans-serif}.topbar{background:var(--navy);color:white;display:flex;justify-content:space-between;align-items:center;padding:1rem max(4%,calc((100% - 1040px)/2));gap:1rem}.topbar a{color:white;text-decoration:none;font-weight:800}.topbar small{font-weight:500;display:block;font-size:.7rem}main{width:min(1040px,92%);margin:2rem auto}.eyebrow{font-size:.77rem;letter-spacing:.1em;color:var(--muted);font-weight:800}h1{font-size:clamp(1.8rem,4vw,2.8rem);letter-spacing:-.04em;margin:.3rem 0}h2,h3{line-height:1.2}.panel,#credential{background:white;border:1px solid var(--line);border-radius:1rem;padding:1.2rem;margin:1rem 0}.notice{background:#e2ebf2;padding:1rem;border-left:4px solid #244e70;border-radius:.5rem}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.8rem;margin:1rem 0}.metrics article{background:white;border:1px solid var(--line);padding:1rem;border-radius:.9rem}.metrics strong{display:block;font-size:2rem;font-variant-numeric:tabular-nums}.metrics small{color:var(--muted)}button,input,textarea{font:inherit;margin:.25rem;padding:.7rem;max-width:100%;border-radius:.5rem}button{background:var(--navy);color:white;border:1px solid var(--navy);font-weight:650;cursor:pointer}button:disabled{opacity:.5}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #5496ca;outline-offset:3px}input,textarea{border:1px solid var(--line);background:#fff;color:var(--navy)}label{display:block}li{margin:.65rem 0}textarea{width:95%;overflow-wrap:anywhere}#status{font-weight:bold}#team{overflow-wrap:anywhere}.chart{display:grid;gap:.7rem}.chartrow{display:grid;grid-template-columns:100px 1fr 30px;align-items:center;gap:.6rem}.chartrow progress{width:100%;accent-color:#244e70}.clockpanel{text-align:center}.elapsed{display:block;font-size:clamp(2.5rem,8vw,4.2rem);font-variant-numeric:tabular-nums;letter-spacing:-.06em}.actiongrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.6rem}.actiongrid button{min-height:76px;margin:0;background:white;color:var(--navy);border:1px solid var(--line)}.bottomnav{display:flex;justify-content:space-around;flex-wrap:wrap;gap:.5rem;background:white;border-radius:1rem;padding:1rem}.bottomnav a{font-weight:650}a{color:#244e70}@media(max-width:700px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}main{margin:1rem auto}.topbar{font-size:.85rem}.chartrow{grid-template-columns:85px 1fr 25px}}";
const js=String.raw`
const $=id=>document.getElementById(id);
let me=null,busy=false;
function timeSpent(m){if(!m)return 0;let total=0,start=null;for(const e of m.history){if(e.state==="working"&&start===null)start=e.at;else if(e.state!=="working"&&start!==null){total+=Math.max(0,e.at-start);start=null;}}if(start!==null)total+=Math.max(0,Math.min(Date.now(),me.expiresAt)-start);return total;}
function updateClock(){if(me?.role!=="worker")return;const seconds=Math.floor(timeSpent(me.member)/1000);$("elapsed").textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,"0")).join(":");}
function metrics(members){const active=members.filter(m=>m.active);const counts={working:active.filter(m=>m.state==="working").length,paused:active.filter(m=>m.state==="paused").length,off:active.filter(m=>m.state==="off").length,ready:active.filter(m=>m.state==="ready").length,ended:active.filter(m=>m.state==="ended").length};$("metric-total").textContent=active.length;$("metric-work").textContent=counts.working;$("metric-pause").textContent=counts.paused;$("metric-off").textContent=counts.off;$("chart").replaceChildren();for(const [state,n] of Object.entries(counts)){const row=document.createElement("div"),name=document.createElement("span"),bar=document.createElement("progress"),number=document.createElement("span");row.className="chartrow";name.textContent=labels[state];bar.max=Math.max(1,active.length);bar.value=n;bar.setAttribute("aria-label",labels[state]);number.textContent=n;row.append(name,bar,number);$("chart").append(row);}}
setInterval(updateClock,1000);
const labels={ready:"Prêt",working:"Travail simulé",paused:"Pause",ended:"Terminé",off:"Pas aujourd’hui"};
const actions={ready:[["mission","Mission"],["tour","Tournée"],["off","Pas aujourd’hui"]],working:[["pause","Pause"],["end","Fin"]],paused:[["resume","Reprise"],["end","Fin"]],ended:[],off:[]};
async function call(path,body){const r=await fetch("api/"+path,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(r.status===401&&body===undefined)return null;const result=await r.json();if(!r.ok)throw Error("Action refusée ("+r.status+"). "+(r.status===409?"Actualisez la page.":"Vérifiez votre accès."));return result;}
async function task(fn){if(busy)return;busy=true;try{$("status").textContent="";await fn();}catch(e){$("status").textContent=e.message;}finally{busy=false;}}
function bind(id,fn){$(id).onclick=()=>task(fn);}
function makeButton(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=()=>task(fn);return b;}
function showKey(title,key){$("credential-title").textContent=title;$("credential-value").value=key;$("credential").hidden=false;}
function hideKey(){$("credential-value").value="";$("credential").hidden=true;}
async function refresh(){me=await call("me");$("guest").hidden=!!me;$("account").hidden=!me;$("manager").hidden=me?.role!=="manager";$("worker").hidden=me?.role!=="worker";if(!me){hideKey();return;}$("role").textContent=me.role==="manager"?"Responsable de test":"Salarié de test";$("team").textContent="Entreprise fictive : "+me.teamId;
if(me.role==="manager"){const d=await call("dashboard");metrics(d.members);$("members").replaceChildren();$("invitations").replaceChildren();for(const m of d.members){const li=document.createElement("li");li.textContent="Salarié "+m.id.slice(0,8)+" — "+(m.active?labels[m.state]:"Accès retiré");if(m.active)li.append(makeButton("Retirer l’accès",async()=>{await call("revoke-member",{id:m.id});await refresh();}));const details=document.createElement("details"),summary=document.createElement("summary"),journal=document.createElement("ol");summary.textContent="Journal de simulation ("+m.history.length+")";for(const e of m.history){const event=document.createElement("li");event.textContent=new Date(e.at).toLocaleString("fr-FR")+" — "+e.action;journal.append(event);}details.append(summary,journal);li.append(details);$("members").append(li);}
for(const inv of d.invites){const li=document.createElement("li");li.textContent="Invitation "+inv.id.slice(0,8)+" — "+inv.status;if(inv.status==="available")li.append(makeButton("Annuler",async()=>{await call("revoke-invite",{id:inv.id});await refresh();}));$("invitations").append(li);}}
else{updateClock();$("work-state").textContent=labels[me.member.state];$("actions").replaceChildren();$("journal").replaceChildren();for(const [a,label] of actions[me.member.state])$("actions").append(makeButton(label,async()=>{await call("action",{action:a,version:me.member.version});await refresh();}));for(const e of me.member.history){const li=document.createElement("li");li.textContent=new Date(e.at).toLocaleString("fr-FR")+" — "+e.action;$("journal").append(li);}}}
bind("create",async()=>{const r=await call("create",{demo:true});await refresh();showKey("Clé du responsable",r.key);});
bind("join",async()=>{const token=$("invite").value.trim();$("invite").value="";const r=await call("join",{invite:token});await refresh();showKey("Clé du salarié",r.key);});
bind("login",async()=>{const key=$("key").value.trim();$("key").value="";await call("login",{key});await refresh();});
bind("new-invite",async()=>{const r=await call("invite",{});await refresh();showKey("Invitation unique (valable 1 heure)",r.invite);});
bind("logout",async()=>{await call("logout",{});hideKey();await refresh();});
bind("refresh",refresh);bind("hide",async()=>hideKey());bind("copy",async()=>{await navigator.clipboard.writeText($("credential-value").value);$("status").textContent="Clé copiée.";});
task(refresh);
`;
export default {
 async scheduled(controller,env){await env.DB.prepare("DELETE FROM tp_teams WHERE expires_at<=?").bind(controller.scheduledTime).run();},
 async fetch(req,env){
 try{
 const u=new URL(req.url),now=Date.now(),db=env.DB;
 if(u.pathname===prefix&&req.method==="GET")return response(null,308,{Location:prefix+"/"});
 if(!u.pathname.startsWith(prefix+"/"))return error("not_found",404);
 const p=u.pathname.slice(prefix.length),method=req.method;
 if(method==="GET"&&p==="/")return response(page,200,{"Content-Type":"text/html; charset=utf-8"});
 if(method==="GET"&&p==="/style.css")return response(css,200,{"Content-Type":"text/css; charset=utf-8"});
 if(method==="GET"&&p==="/app.js")return response(js,200,{"Content-Type":"application/javascript; charset=utf-8"});
 if(method==="GET"&&p==="/api/health"){await db.prepare("SELECT 1 FROM tp_teams LIMIT 1").first();return json({ok:true,mode:"synthetic_team_pilot",officialSync:false});}
 const actor=await actorFor(db,currentToken(req),now);
 if(method==="GET"&&p==="/api/me")return actor?json(actor):error("login_required",401);
 if(method==="GET"&&p==="/api/dashboard"){
  if(actor?.role!=="manager")return error("forbidden",403);
  const m=await db.prepare("SELECT id,state,active,version,history,updated_at FROM tp_members WHERE team_id=? ORDER BY created_at").bind(actor.teamId).all();
  const i=await db.prepare("SELECT i.id,i.expires_at,i.revoked,m.id AS member_id FROM tp_invites i LEFT JOIN tp_members m ON i.id=m.invite_id WHERE i.team_id=? ORDER BY i.created_at").bind(actor.teamId).all();
  return json({members:m.results.map(memberView),invites:i.results.map(x=>({id:x.id,status:x.member_id?"used":x.revoked?"revoked":x.expires_at<=now?"expired":"available"}))});
 }
 if(method!=="POST")return error("not_found",404);
 if(req.headers.get("Origin")!==u.origin)return error("origin_rejected",403);
 const data=await readBody(req);if(!data)return error("invalid_body",400);
 if(p==="/api/logout"){if(!keys(data,[]))return error("invalid_body");return json({ok:true},200,{"Set-Cookie":cookie("",0)});}
 if(p==="/api/login"){
  if(!keys(data,["key"])||!valid(data.key))return error("invalid_key",400);
  const a=await actorFor(db,data.key,now);return a?json({role:a.role},200,{"Set-Cookie":cookie(data.key,Math.max(1,Math.floor((a.expiresAt-now)/1000)))}):error("invalid_key",401);
 }
 if(p==="/api/create"){
  if(actor)return error("logout_first",409);
  if(!keys(data,["demo"])||data.demo!==true)return error("demo_only",400);
  await db.prepare("DELETE FROM tp_teams WHERE expires_at<=?").bind(now).run();
  const key=secret(),id=crypto.randomUUID();
  const r=await db.prepare("INSERT INTO tp_teams(id,manager_hash,created_at,expires_at) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM tp_teams)<30").bind(id,await hash(key),now,now+TTL).run();
  if(r.meta.changes!==1)return error("pilot_capacity",429);
  return json({key,teamId:id,role:"manager"},201,{"Set-Cookie":cookie(key)});
 }
 if(p==="/api/join"){
  if(actor)return error("logout_first",409);
  if(!keys(data,["invite"])||!valid(data.invite))return error("invalid_invite",400);
  const key=secret(),id=crypto.randomUUID(),h=await hash(data.invite);
  const r=await db.prepare("INSERT OR IGNORE INTO tp_members(id,team_id,invite_id,token_hash,created_at,updated_at) SELECT ?,i.team_id,i.id,?,?,? FROM tp_invites i JOIN tp_teams t ON t.id=i.team_id WHERE i.token_hash=? AND i.revoked=0 AND i.expires_at>? AND t.expires_at>?").bind(id,await hash(key),now,now,h,now,now).run();
  if(r.meta.changes!==1)return error("invite_unavailable",409);
  return json({key,role:"worker"},201,{"Set-Cookie":cookie(key)});
 }
 if(!actor)return error("login_required",401);
 if(p==="/api/invite"){
  if(actor.role!=="manager")return error("forbidden",403);
  if(!keys(data,[]))return error("invalid_body");
  const token=secret(),id=crypto.randomUUID();
  const r=await db.prepare("INSERT INTO tp_invites(id,team_id,token_hash,created_at,expires_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM tp_invites WHERE team_id=?)<20 AND EXISTS(SELECT 1 FROM tp_teams WHERE id=? AND expires_at>?)").bind(id,actor.teamId,await hash(token),now,Math.min(now+3600000,actor.expiresAt),actor.teamId,actor.teamId,now).run();
  if(r.meta.changes!==1)return error("invite_limit",429);
  return json({invite:token,id},201);
 }
 if(p==="/api/revoke-member"||p==="/api/revoke-invite"){
  if(actor.role!=="manager")return error("forbidden",403);
  if(!keys(data,["id"])||!validId(data.id))return error("invalid_id");
  const sql=p.endsWith("member")?"UPDATE tp_members SET active=0 WHERE id=? AND team_id=? AND active=1":"UPDATE tp_invites SET revoked=1 WHERE id=? AND team_id=? AND revoked=0 AND NOT EXISTS(SELECT 1 FROM tp_members WHERE invite_id=tp_invites.id)";
  const r=await db.prepare(sql).bind(data.id,actor.teamId).run();
  return r.meta.changes===1?json({ok:true}):error("not_found",404);
 }
 if(p==="/api/action"){
  if(actor.role!=="worker")return error("forbidden",403);
  const m=actor.member;
  if(!keys(data,["action","version"])||typeof data.action!=="string"||!Number.isInteger(data.version))return error("invalid_action");
  if(data.version!==m.version||m.version>=24)return error("stale_or_limit",409);
  if(!Object.hasOwn(transitions[m.state],data.action))return error("invalid_transition",400);
  const next=transitions[m.state][data.action],history=JSON.stringify([...m.history,{at:now,action:data.action,state:next}]);
  const r=await db.prepare("UPDATE tp_members SET state=?,version=version+1,history=?,updated_at=? WHERE id=? AND team_id=? AND active=1 AND version=? AND EXISTS(SELECT 1 FROM tp_teams WHERE id=? AND expires_at>?)").bind(next,history,now,m.id,actor.teamId,m.version,actor.teamId,now).run();
  return r.meta.changes===1?json({ok:true,state:next,version:m.version+1}):error("stale_or_revoked",409);
 }
 return error("not_found",404);
 }catch{return error("temporarily_unavailable",503);}
 }
};
