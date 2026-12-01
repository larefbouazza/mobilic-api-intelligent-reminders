import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Script } from "node:vm";
import worker from "./team-worker.mjs";
const origin="https://tokrize.test",base="/temps-pro/equipe";
function env(){
 const sqlite=new DatabaseSync(":memory:");sqlite.exec("PRAGMA foreign_keys=ON;");sqlite.exec(readFileSync(new URL("./team-schema.sql",import.meta.url),"utf8"));
 return {sqlite,DB:{prepare(sql){function statement(args=[]){return {bind(...v){return statement(v)},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}}}}return statement();}}};
}
async function request(e,path,body,cookie,overrides={}){
 const h={...(body===undefined?{}:{Origin:origin,"Content-Type":"application/json"}),...(cookie?{Cookie:cookie}:{}),...overrides};
 return worker.fetch(new Request(origin+base+path,{method:body===undefined?"GET":"POST",headers:h,body:body===undefined?undefined:JSON.stringify(body)}),e);
}
async function create(e){const r=await request(e,"/api/create",{demo:true});assert.equal(r.status,201);const data=await r.json();return {...data,cookie:r.headers.get("set-cookie").split(";")[0]};}
async function invite(e,cookie){const r=await request(e,"/api/invite",{},cookie);assert.equal(r.status,201);return r.json();}
async function join(e,token){const r=await request(e,"/api/join",{invite:token});assert.equal(r.status,201);return {...await r.json(),cookie:r.headers.get("set-cookie").split(";")[0]};}
test("manager invites employee; one-use invitation; employee work log and manager isolation",async()=>{
 const e=env();const a=await create(e),b=await create(e);assert.notEqual(a.teamId,b.teamId);
 assert.equal((await request(e,"/api/me")).status,401);
 const inv=await invite(e,a.cookie),m=await join(e,inv.invite);
 assert.equal((await request(e,"/api/join",{invite:inv.invite})).status,409);
 const profile=await (await request(e,"/api/me",undefined,m.cookie)).json();assert.equal(profile.teamId,a.teamId);assert.equal(profile.role,"worker");
 assert.equal((await request(e,"/api/dashboard",undefined,m.cookie)).status,403);
 assert.equal((await request(e,"/api/invite",{},m.cookie)).status,403);
 assert.equal((await request(e,"/api/action",{action:"mission",version:0},a.cookie)).status,403);
 for(const [action,version,state] of [["mission",0,"working"],["pause",1,"paused"],["resume",2,"working"],["end",3,"ended"]]){
 const r=await request(e,"/api/action",{action,version},m.cookie);assert.equal(r.status,200);assert.equal((await r.json()).state,state);
 }
 assert.equal((await request(e,"/api/action",{action:"end",version:3},m.cookie)).status,409);
 const d=await (await request(e,"/api/dashboard",undefined,a.cookie)).json();assert.equal(d.members.length,1);assert.equal(d.members[0].history.length,4);assert.equal(d.invites[0].status,"used");
 const other=await (await request(e,"/api/dashboard",undefined,b.cookie)).json();assert.equal(other.members.length,0);
 assert.equal((await request(e,"/api/revoke-member",{id:profile.member.id},b.cookie)).status,404);
 assert.equal((await request(e,"/api/revoke-member",{id:profile.member.id},a.cookie)).status,200);
 assert.equal((await request(e,"/api/me",undefined,m.cookie)).status,401);
 assert.equal((await request(e,"/api/login",{key:m.key})).status,401);
 assert.equal((await request(e,"/api/login",{key:a.key})).status,200);
 e.sqlite.close();
});
test("reject personal data and cross-origin writes, revoke invites, expire team",async()=>{
 const e=env();
 assert.equal((await request(e,"/api/create",{demo:true,name:"Do not store"})).status,400);
 assert.equal((await request(e,"/api/create",{demo:true},undefined,{Origin:"https://other.example"})).status,403);
 const a=await create(e),inv=await invite(e,a.cookie);
 assert.equal((await request(e,"/api/revoke-invite",{id:inv.id},a.cookie)).status,200);
 assert.equal((await request(e,"/api/join",{invite:inv.invite})).status,409);
 const m=await join(e,(await invite(e,a.cookie)).invite);
 e.sqlite.prepare("UPDATE tp_teams SET expires_at=? WHERE id=?").run(Date.now()-1,a.teamId);
 assert.equal((await request(e,"/api/me",undefined,m.cookie)).status,401);
 await worker.scheduled({scheduledTime:Date.now()},e);
 assert.equal(e.sqlite.prepare("SELECT count(*) AS n FROM tp_members").get().n,0);
 assert.equal(e.sqlite.prepare("SELECT count(*) AS n FROM tp_invites").get().n,0);
 assert.equal(e.sqlite.prepare("SELECT count(*) AS n FROM tp_teams").get().n,0);
 e.sqlite.close();
});
test("static page and script, capacity and hash-only credential storage",async()=>{
 const e=env();let r=await request(e,"/");assert.equal(r.status,200);assert.match(await r.text(),/Entreprises et salariés/);
 r=await request(e,"/app.js");new Script(await r.text());
 const a=await create(e);assert.notEqual(e.sqlite.prepare("SELECT manager_hash FROM tp_teams").get().manager_hash,a.key);
 for(let i=1;i<30;i++)await create(e);
 assert.equal((await request(e,"/api/create",{demo:true})).status,429);
 e.sqlite.close();
});
