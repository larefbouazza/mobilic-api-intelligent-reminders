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
const page='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tokrize — Équipes de test</title><link rel="stylesheet" href="style.css"><script defer src="app.js"></script></head><body><main><a href="/temps-pro/">Retour à Temps Pro</a><h1>Entreprises et salariés</h1><p class="notice">Pilote de démonstration exclusivement. N’entrez ni nom, ni adresse e-mail, ni données réelles de salariés. Les entreprises et comptes fictifs expirent après 24 h. Aucun relevé officiel ou envoi à Mobilic.</p><p id="status" role="status"></p><section id="guest"><h2>Créer une entreprise fictive</h2><button id="create">Créer un compte responsable de test</button><h2>Rejoindre une entreprise fictive</h2><label>Code d’invitation <input id="invite" type="password" maxlength="64" autocomplete="off"></label><button id="join">Rejoindre comme salarié de test</button><h2>Se reconnecter</h2><label>Clé de compte <input id="key" type="password" maxlength="64" autocomplete="off"></label><button id="login">Connexion</button></section><section id="account" hidden><h2 id="role"></h2><p id="team"></p><button id="logout">Déconnexion</button><button id="refresh">Actualiser</button><section id="manager" hidden><h3>Inviter un salarié fictif</h3><button id="new-invite">Créer une invitation à usage unique</button><h3>Invitations</h3><ul id="invitations"></ul><h3>Salariés de test</h3><ul id="members"></ul></section><section id="worker" hidden><h3>Mon activité de test</h3><p id="work-state"></p><div id="actions"></div><ol id="journal"></ol></section></section><section id="credential" hidden><h2 id="credential-title"></h2><p>Copiez cette clé confidentielle. Elle ne sera plus affichée. Ne la communiquez qu’au destinataire de l’invitation, le cas échéant.</p><textarea id="credential-value" readonly rows="3"></textarea><button id="copy">Copier</button><button id="hide">Masquer</button></section></main></body></html>';
const css='body{margin:0;background:#f2f5f8;color:#142b40;font:1rem system-ui}main{max-width:48rem;margin:2rem auto;background:white;padding:1.5rem;border-radius:1rem}button,input,textarea{font:inherit;margin:.3rem;padding:.65rem;max-width:90%}button{background:#142b40;color:white;border:0;border-radius:.4rem}button:disabled{opacity:.5}label{display:block}section{margin-block:1.25rem}.notice{background:#f2f5f8;padding:.9rem}li{margin:.65rem 0}textarea{width:95%;box-sizing:border-box;overflow-wrap:anywhere}#status{font-weight:bold}';
const js=String.raw`
const $=id=>document.getElementById(id);
let me=null,busy=false;
const labels={ready:"Prêt",working:"Travail simulé",paused:"Pause",ended:"Terminé",off:"Pas aujourd’hui"};
const actions={ready:[["mission","Mission"],["tour","Tournée"],["off","Pas aujourd’hui"]],working:[["pause","Pause"],["end","Fin"]],paused:[["resume","Reprise"],["end","Fin"]],ended:[],off:[]};
async function call(path,body){const r=await fetch("api/"+path,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(r.status===401&&body===undefined)return null;const result=await r.json();if(!r.ok)throw Error("Action refusée ("+r.status+"). "+(r.status===409?"Actualisez la page.":"Vérifiez votre accès."));return result;}
async function task(fn){if(busy)return;busy=true;try{$("status").textContent="";await fn();}catch(e){$("status").textContent=e.message;}finally{busy=false;}}
function bind(id,fn){$(id).onclick=()=>task(fn);}
function makeButton(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=()=>task(fn);return b;}
function showKey(title,key){$("credential-title").textContent=title;$("credential-value").value=key;$("credential").hidden=false;}
function hideKey(){$("credential-value").value="";$("credential").hidden=true;}
async function refresh(){me=await call("me");$("guest").hidden=!!me;$("account").hidden=!me;$("manager").hidden=me?.role!=="manager";$("worker").hidden=me?.role!=="worker";if(!me){hideKey();return;}$("role").textContent=me.role==="manager"?"Responsable de test":"Salarié de test";$("team").textContent="Entreprise fictive : "+me.teamId;
if(me.role==="manager"){const d=await call("dashboard");$("members").replaceChildren();$("invitations").replaceChildren();for(const m of d.members){const li=document.createElement("li");li.textContent="Salarié "+m.id.slice(0,8)+" — "+(m.active?labels[m.state]:"Accès retiré");if(m.active)li.append(makeButton("Retirer l’accès",async()=>{await call("revoke-member",{id:m.id});await refresh();}));const details=document.createElement("details"),summary=document.createElement("summary"),journal=document.createElement("ol");summary.textContent="Journal de simulation ("+m.history.length+")";for(const e of m.history){const event=document.createElement("li");event.textContent=new Date(e.at).toLocaleString("fr-FR")+" — "+e.action;journal.append(event);}details.append(summary,journal);li.append(details);$("members").append(li);}
for(const inv of d.invites){const li=document.createElement("li");li.textContent="Invitation "+inv.id.slice(0,8)+" — "+inv.status;if(inv.status==="available")li.append(makeButton("Annuler",async()=>{await call("revoke-invite",{id:inv.id});await refresh();}));$("invitations").append(li);}}
else{$("work-state").textContent=labels[me.member.state];$("actions").replaceChildren();$("journal").replaceChildren();for(const [a,label] of actions[me.member.state])$("actions").append(makeButton(label,async()=>{await call("action",{action:a,version:me.member.version});await refresh();}));for(const e of me.member.history){const li=document.createElement("li");li.textContent=new Date(e.at).toLocaleString("fr-FR")+" — "+e.action;$("journal").append(li);}}}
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
