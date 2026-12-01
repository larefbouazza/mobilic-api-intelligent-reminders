import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./worker.mjs";
const origin="https://pilot.example";
function mock(){
  const rows=new Map();
  return {rows,DB:{prepare(sql){return {bind(...v){return {
    async first(){if(sql.startsWith("SELECT 1"))return null;const s=rows.get(v[0]);return s&&s.expires_at>v[1]?{...s}:null},
    async run(){
      if(sql.startsWith("DELETE")){for(const [id,s] of rows)if(s.expires_at<=v[0])rows.delete(id);return {meta:{changes:0}}}
      if(sql.startsWith("INSERT")){if(rows.size>=100)return {meta:{changes:0}};rows.set(v[0],{id:v[0],state:"ready",kind:null,version:0,updated_at:v[1],expires_at:v[2]});return {meta:{changes:1}}}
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
