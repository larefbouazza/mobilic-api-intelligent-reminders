import assert from "node:assert/strict";
import { test } from "node:test";
import marketing,{plans} from "./marketing-worker.mjs";
import team from "./team-worker.mjs";
import demo from "./worker.mjs";
const get=(worker,path,method="GET")=>worker.fetch(new Request("https://tokrize.com"+path,{method}),{});
test("approved subscription prices and limits; sales not open",async()=>{
 assert.deepEqual(plans.map(p=>[p.price,p.limit]),[[10,20],[20,50],[35,100]]);
 const r=await get(marketing,"/");assert.equal(r.status,200);const h=await r.text();
 for(const p of plans){assert.ok(h.includes(p.price+" €"));assert.ok(h.includes("Jusqu’à "+p.limit+" salariés"));}
 assert.match(h,/Souscription et facturation non ouvertes/);assert.match(h,/Aucun paiement/);assert.match(h,/Interopérabilité Mobilic en préparation/);
 assert.equal((await get(marketing,"/","POST")).status,405);assert.equal((await get(marketing,"/api/health")).status,404);
 assert.equal((await get(marketing,"/presentation/style.css")).status,200);
 assert.equal((await get(marketing,"/presentation/confidentialite")).status,200);
});
test("responsive dashboards expose real pilot data placeholders and no official QR",async()=>{
 const h=await (await get(team,"/temps-pro/equipe/")).text();for(const id of ["metric-total","metric-work","metric-pause","metric-off","chart","elapsed","actions"])assert.ok(h.includes('id="'+id+'"'));
 assert.match(h,/Non disponible : connexion Mobilic officielle nécessaire/);
 const j=await (await get(team,"/temps-pro/equipe/app.js")).text();assert.match(j,/metrics\(d.members\)/);assert.match(j,/function timeSpent/);
 const d=await (await get(demo,"/temps-pro/")).text();assert.match(d,/id="elapsed"/);
});
