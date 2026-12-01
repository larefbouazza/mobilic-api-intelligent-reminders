import assert from "node:assert/strict";
import { test } from "node:test";
import { Script } from "node:vm";
import worker, {allowedPushEndpoint,sendDemoPush} from "./worker.mjs";
const origin="https://pilot.example";
function mock(){
  const rows=new Map();
  return {rows,DB:{prepare(sql){return {bind(...v){return {
    async all(){if(sql.startsWith("SELECT id,push_endpoint"))return {results:[...rows.values()].filter(s=>s.push_status==="scheduled"&&s.push_due<=v[0]&&s.expires_at>v[1]).slice(0,3).map(s=>({id:s.id,push_endpoint:s.push_endpoint}))};throw Error("unexpected query");},
    async first(){if(sql.startsWith("SELECT 1"))return null;const s=rows.get(v[0]);return s&&s.expires_at>v[1]?{...s}:null},
    async run(){
      if(sql.startsWith("DELETE")){for(const [id,s] of rows)if(s.expires_at<=v[0])rows.delete(id);return {meta:{changes:0}}}
      if(sql.startsWith("INSERT")){if(rows.size>=100)return {meta:{changes:0}};rows.set(v[0],{id:v[0],state:"ready",kind:null,version:0,updated_at:v[1],expires_at:v[2]});return {meta:{changes:1}}}
      if(sql.includes("SET push_status=\'attempted\'")){const s=rows.get(v[0]);if(!s||s.push_status!=="scheduled"||s.expires_at<=v[1])return {meta:{changes:0}};Object.assign(s,{push_status:"attempted",push_endpoint:null,push_due:null});return {meta:{changes:1}}}
      if(sql.includes("SET push_status=?")){const s=rows.get(v[1]);if(!s||s.push_status!=="attempted")return {meta:{changes:0}};s.push_status=v[0];return {meta:{changes:1}}}
      if(sql.includes("SET push_endpoint=?,push_due=?")){const s=rows.get(v[2]);if(!s||(s.push_status||"none")!=="none"||s.expires_at<=v[3])return {meta:{changes:0}};Object.assign(s,{push_endpoint:v[0],push_due:v[1],push_status:"scheduled"});return {meta:{changes:1}}}
      if(sql.includes("SET push_endpoint=NULL,push_due=NULL,push_status=")){const s=rows.get(v[0]);if(!s||s.push_status!=="scheduled")return {meta:{changes:0}};Object.assign(s,{push_endpoint:null,push_due:null,push_status:"revoked"});return {meta:{changes:1}}}
      if(sql.startsWith("UPDATE")){const s=rows.get(v[4]);if(!s||s.version!==v[5]||s.expires_at<=v[6])return {meta:{changes:0}};Object.assign(s,{state:v[0],kind:v[1],updated_at:v[2],history:v[3],version:s.version+1});return {meta:{changes:1}}}
      throw Error("unexpected SQL");
    }
  }},async first(){if(sql.startsWith("SELECT 1"))return null;throw Error("unexpected SQL")}}}}};
}
async function request(env,path,body,cookie,overrides={}){
  const headers={...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{Origin:origin,"Content-Type":"application/json"}),...overrides};
  return worker.fetch(new Request(origin+path,{method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body)}),env);
}
test("health and no real synchronization",async()=>{const r=await request(mock(),"/api/health");assert.equal(r.status,200);assert.equal((await r.json()).officialSync,false)});
test("session isolation, ordered actions and stale retry rejection",async()=>{
 const env=mock();assert.equal((await request(env,"/api/demo/session")).status,401);
 let r=await request(env,"/api/demo/session",{});assert.equal(r.status,201);
 const cookie=r.headers.get("set-cookie").split(";")[0];assert.match(r.headers.get("set-cookie"),/HttpOnly; SameSite=Strict/);
 assert.equal((await request(env,"/api/demo/action",{action:"pause",version:0},cookie)).status,400);
 r=await request(env,"/api/demo/action",{action:"mission",version:0},cookie);assert.equal((await r.json()).state,"working");
 assert.equal((await request(env,"/api/demo/action",{action:"pause",version:0},cookie)).status,409);
 for(const [action,version,state] of [["pause",1,"paused"],["resume",2,"working"],["end",3,"ended"]]){
  r=await request(env,"/api/demo/action",{action,version},cookie);assert.equal(r.status,200);assert.equal((await r.json()).state,state);
 }
 assert.equal((await request(env,"/api/demo/session")).status,401);
 const other=await request(env,"/api/demo/session",{});assert.equal((await other.json()).state,"ready");
 assert.equal((await (await request(env,"/api/demo/session",undefined,cookie)).json()).state,"ended");
});
test("reject cross-origin writes, personal data and oversized input",async()=>{
 const env=mock();assert.equal((await request(env,"/api/demo/session",{},undefined,{Origin:"https://other.example"})).status,403);
 assert.equal((await request(env,"/api/demo/session",{name:"fake"})).status,400);
 assert.equal((await request(env,"/api/demo/session",{x:"a".repeat(300)})).status,413);
 assert.equal(env.rows.size,0);
});

test("official path is isolated and assets use the same path",async()=>{
 const env=mock();
 let r=await request(env,"/temps-pro");assert.equal(r.status,308);assert.equal(r.headers.get("location"),"/temps-pro/");
 r=await request(env,"/temps-pro/");assert.equal(r.status,200);const html=await r.text();assert.match(html,/src="\/temps-pro\/app.js"/);assert.match(html,/href="\/temps-pro\/style.css"/);assert.match(html,/test-reminder/);
 r=await request(env,"/temps-pro/app.js");assert.equal(r.status,200);assert.match(await r.text(),/fetch\(base\+path/);
 r=await request(env,"/temps-pro/api/demo/session",{});assert.equal(r.status,201);const cookie=r.headers.get("set-cookie").split(";")[0];
 r=await request(env,"/temps-pro/api/demo/action",{action:"tour",version:0},cookie);assert.equal(r.status,200);assert.equal((await r.json()).kind,"tour");
 assert.equal((await request(env,"/temps-pro-other")).status,404);
});

test("scheduled cleanup only removes expired synthetic sessions",async()=>{
 const env=mock();const now=Date.now();
 env.rows.set("expired",{expires_at:now-1});env.rows.set("active",{expires_at:now+60000});
 await worker.scheduled({scheduledTime:now},env);
 assert.equal(env.rows.has("expired"),false);assert.equal(env.rows.has("active"),true);
});

test("event history and CSV export are scoped to the session",async()=>{
 const env=mock();
 let r=await request(env,"/temps-pro/api/demo/session",{});const cookie=r.headers.get("set-cookie").split(";")[0];assert.deepEqual((await r.json()).history,[]);
 r=await request(env,"/temps-pro/api/demo/action",{action:"mission",version:0},cookie);let s=await r.json();assert.equal(s.history.length,1);assert.equal(s.history[0].action,"mission");assert.ok(Number.isInteger(s.history[0].at));
 r=await request(env,"/temps-pro/api/demo/action",{action:"pause",version:1},cookie);assert.equal((await r.json()).history.length,2);
 r=await request(env,"/temps-pro/api/demo/export",undefined,cookie);assert.equal(r.status,200);assert.match(r.headers.get("content-disposition"),/tokrize-simulation.csv/);assert.match(await r.text(),/DEMO;.*;pause;paused/);
 assert.equal((await request(env,"/temps-pro/api/demo/export")).status,401);
 let other=await request(env,"/temps-pro/api/demo/session",{});let otherCookie=other.headers.get("set-cookie").split(";")[0];assert.doesNotMatch(await (await request(env,"/temps-pro/api/demo/export",undefined,otherCookie)).text(),/;pause;paused/);
});

test("optional push is one-time, requires a session and a permitted endpoint, and can be canceled",async()=>{
 const env=mock();env.VAPID_PRIVATE_JWK="configured";env.VAPID_PUBLIC_KEY="public";
 const endpoint="https://fcm.googleapis.com/fcm/send/synthetic-test-only";
 let r=await request(env,"/temps-pro/api/demo/session",{});const cookie=r.headers.get("set-cookie").split(";")[0];
 assert.equal((await request(env,"/temps-pro/api/demo/push",{endpoint})).status,401);
 assert.equal((await request(env,"/temps-pro/api/demo/push",{endpoint:"https://127.0.0.1/test"},cookie)).status,400);
 r=await request(env,"/temps-pro/api/demo/push",{endpoint},cookie);assert.equal(r.status,200);assert.equal((await r.json()).pushStatus,"scheduled");
 assert.equal((await request(env,"/temps-pro/api/demo/push",{endpoint},cookie)).status,409);
 r=await request(env,"/temps-pro/api/demo/action",{action:"mission",version:0},cookie);assert.equal((await r.json()).pushStatus,"scheduled");
 r=await request(env,"/temps-pro/api/demo/push-cancel",{},cookie);assert.equal((await r.json()).pushStatus,"revoked");
 assert.equal([...env.rows.values()][0].push_endpoint,null);
 assert.equal((await request(env,"/temps-pro/api/demo/push",{endpoint},cookie)).status,409);
});
test("push destination validation and ES256 VAPID authentication without actual network",async()=>{
 for(const bad of ["http://fcm.googleapis.com/fcm/send/x","https://fcm.googleapis.com.evil.example/fcm/send/x","https://fcm.googleapis.com:444/fcm/send/x","https://fcm.googleapis.com/fcm/send/x?redirect=1","https://u@fcm.googleapis.com/fcm/send/x","https://fcm.googleapis.com/other"]){assert.equal(allowedPushEndpoint(bad),null);}
 const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const privateJwk=await crypto.subtle.exportKey("jwk",pair.privateKey);
 const raw=new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey));
 const pub=Buffer.from(raw).toString("base64url");
 const endpoint="https://fcm.googleapis.com/fcm/send/synthetic";
 let calls=0;
 const ok=await sendDemoPush(endpoint,{VAPID_PRIVATE_JWK:JSON.stringify(privateJwk),VAPID_PUBLIC_KEY:pub},async(url,opts)=>{
  calls++;assert.equal(url,endpoint);assert.equal(opts.redirect,"error");assert.equal(opts.headers.TTL,"300");assert.equal(opts.body.length,0);
  const auth=opts.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);assert.equal(auth[2],pub);
  const [h,p,s]=auth[1].split(".");const claims=JSON.parse(Buffer.from(p,"base64url").toString());assert.equal(claims.aud,"https://fcm.googleapis.com");
  assert.ok(await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pair.publicKey,Buffer.from(s,"base64url"),new TextEncoder().encode(h+"."+p)));
  return {status:201};
 });
 assert.equal(ok,true);assert.equal(calls,1);
});

test("client and notification service worker parse as JavaScript",async()=>{
 const env=mock();
 for(const path of ["/temps-pro/app.js","/temps-pro/notification-sw.js"]){const r=await request(env,path);assert.equal(r.status,200);assert.doesNotThrow(()=>new Script(""));new Script(await r.text());}
});
test("scheduled delivery is claimed once and removes the endpoint",async()=>{
 const env=mock(),now=Date.now();
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 env.VAPID_PRIVATE_JWK=JSON.stringify(await crypto.subtle.exportKey("jwk",keys.privateKey));
 env.VAPID_PUBLIC_KEY=Buffer.from(await crypto.subtle.exportKey("raw",keys.publicKey)).toString("base64url");
 env.rows.set("due",{id:"due",push_status:"scheduled",push_endpoint:"https://fcm.googleapis.com/fcm/send/synthetic",push_due:now-1,expires_at:now+60000});
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return {status:201};};
 try{await worker.scheduled({scheduledTime:now},env);await worker.scheduled({scheduledTime:now},env);}finally{globalThis.fetch=original;}
 assert.equal(calls,1);assert.equal(env.rows.get("due").push_status,"accepted");assert.equal(env.rows.get("due").push_endpoint,null);
});
