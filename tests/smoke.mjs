import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import worker from "../src/worker.js";
const BASE="https://calendar4christmas.example";
const original={year:2026,days:Array.from({length:24},(_,i)=>({
 day:i+1,type:i<21?"album":"science",
 title:{fr:"Jour "+(i+1),en:"Day "+(i+1)},
 description:{fr:"Journal du laboratoire",en:"Laboratory log"},
 ...(i<21?{media:i<3?[
  {id:"m"+String(i*2+1).padStart(3,"0"),type:"image",filename:"portrait"+i+".jpg",caption:{fr:"",en:""},alt:{fr:"Photo",en:"Photo"}},
  {id:"m"+String(i*2+2).padStart(3,"0"),type:"image",filename:"portrait"+i+".jpg",caption:{fr:"",en:""},alt:{fr:"Photo",en:"Photo"}}]:[
  {id:"m"+String(i+4).padStart(3,"0"),type:"image",filename:"image"+i+".jpg",caption:{fr:"",en:""},alt:{fr:"Photo",en:"Photo"}}]
 }:{})
}))};
const images=new Map();
for(const d of original.days)for(const item of d.media||[])images.set("media/"+item.id+".jpg",new Uint8Array([255,216,255,217]));
const entries=new Map([["calendar.json",original],...images]);
const MEDIA={
 get:async(key)=>{if(!entries.has(key))return null;
  const content=entries.get(key);
  if(key==="calendar.json"||key.startsWith("leaderboard/"))return {json:async()=>structuredClone(content),etag:"test-etag"};
  return {body:new Blob([content]).stream(),size:content.byteLength,httpEtag:'"test"',
   writeHttpMetadata:headers=>headers.set("Content-Type","image/jpeg")};},
 put:async(key,value)=>{entries.set(key,typeof value==="string"?JSON.parse(value):new Uint8Array(value));return {etag:"test-etag"};},
 head:async(key)=>entries.has(key)?{key}:null,
 delete:async(keys)=>{for(const key of Array.isArray(keys)?keys:[keys])entries.delete(key)},
 list:async({prefix="",limit=500}={})=>({
    objects:[...entries.keys()].filter(k=>k.startsWith(prefix)).slice(0,limit).map(key=>({key})),
    truncated:[...entries.keys()].filter(k=>k.startsWith(prefix)).length>limit
 })
};
const ASSETS={fetch:async()=>new Response("Calendar",{headers:{"Content-Type":"text/html"}})};
async function call(path,options={}){
 const request=new Request(BASE+path,{...options,headers:{"Origin":BASE,...options.headers}});
 return worker.fetch(request,{MEDIA,ASSETS,AI:{run:async(model,args)=>({translated_text:"EN: "+args.text})}});
}
const json=async(path,method,body,headers={})=>call(path,{method,
 headers:{"Content-Type":"application/json",...headers},
 body:JSON.stringify(body)});
// The import parser must be served by the Cloudflare Worker allowlist.
// Previously /admin.html loaded but /import-folders.js returned 404.
const importScript=await call("/import-folders.js?v=16");
assert.equal(importScript.status,200,"Folder parser must be a publicly served static asset");
assert.equal((await call("/admin.js?v=16")).status,200);
assert.equal((await call("/nonexistent-test-script.js")).status,404);
const health=await (await call("/api/health")).json();
assert.equal(health.storageReady,true);
const regular=await (await call("/api/calendar")).json();
assert.equal(regular.days.length,24);
assert.ok(regular.days.every(d=>d.type==="album"),"All 24 days have media");
const dateParts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{
 timeZone:"Europe/Paris",year:"numeric",month:"numeric",day:"numeric"
}).formatToParts(new Date()).map(x=>[x.type,Number(x.value)]));
const parisHour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Paris",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
const released=dateParts.year>2026||(dateParts.year===2026&&dateParts.month===12&&(dateParts.day>1||(dateParts.day===1&&parisHour>=9)));assert.equal((await call("/api/day/1")).status,released?200:403);
assert.equal((await call("/api/admin/calendar")).status,403);
assert.equal((await call("/api/admin/calendar",{headers:{"Cookie":"c4c_demo=1"}})).status,403);
assert.equal((await call("/api/admin/calendar",{headers:{"Cookie":"c4c_demo=9999999999."+("0".repeat(64))}})).status,403);
assert.equal((await json("/api/demo","POST",{code:"incorrect"})).status,401);
const enabled=await json("/api/demo","POST",{code:"triche"});
assert.equal(enabled.status,200);
const token={"Cookie":enabled.headers.get("Set-Cookie").split(";")[0]};
const admin=await (await call("/api/admin/calendar",{headers:token})).json();
assert.equal(admin.manifest.schemaVersion,2);
assert.equal(admin.manifest.days.length,24);
assert.ok(admin.manifest.days.every(x=>x.media.length>=1),"No empty daily galleries after upgrade");
assert.equal(admin.manifest.days.reduce((a,x)=>a+x.media.length,0),original.days.reduce((a,x)=>a+(x.media||[]).length,0));
const preview=await (await call("/api/calendar",{headers:token})).json();
assert.ok(preview.days.every(d=>d.available));
const album=await (await call("/api/day/24",{headers:token})).json();
assert.ok(album.media.length>=1);
assert.equal(album.bonus.type,"surprise");
assert.equal((await call("/api/media/"+album.media[0].id,{headers:token})).status,200);
assert.equal((await json("/api/admin/calendar","PUT",{},token)).status,400);
const updated=admin.manifest;
const longStory="Premier paragraphe.\n\n"+"A".repeat(120000)+"\nDernière ligne.";
updated.days[0].description={fr:longStory,en:longStory};
updated.days[0].bonus={type:"quiz",
 question:{fr:"La bonne réponse ?",en:"Correct answer?"},
 options:{fr:["Oui","Non"],en:["Yes","No"]},
 correctIndex:0,explanation:{fr:"Explication",en:"Explanation"}};
updated.days[1].bonus={type:"info",title:{fr:"La science",en:"Science"},
 body:{fr:"Une information du jour",en:"A daily fact"}};
assert.equal((await json("/api/admin/calendar","PUT",updated,token)).status,200);
const changed=await (await call("/api/day/1",{headers:token})).json();
assert.equal(changed.bonus.type,"quiz");
assert.equal(changed.description.fr,longStory);
assert.ok(changed.description.fr.includes("\n\n"));
const first=await (await call("/api/admin/calendar",{headers:token})).json();
assert.equal(first.manifest.days[1].bonus.type,"info");
// An old day with "none" is upgraded to an automatic surprise on read,
// without replacing explicitly authored quizzes or facts.
const legacy=(await (await call("/api/admin/calendar",{headers:token})).json()).manifest;
legacy.days[2].bonus={type:"none"};
await MEDIA.put("calendar.json",JSON.stringify(legacy));
const migrated=(await (await call("/api/admin/calendar",{headers:token})).json()).manifest;
assert.equal(migrated.days[2].bonus.type,"surprise");
assert.equal(migrated.days[0].bonus.type,"quiz");
assert.equal(migrated.days[1].bonus.type,"info");

const image=Uint8Array.from([255,216,255,217]);
const uploaded=await call("/api/admin/media",{
 method:"POST",headers:{...token,"Content-Type":"image/jpeg","X-Filename":encodeURIComponent("cafetière.jpg")},
 body:image
});
assert.equal(uploaded.status,200);
const up=await uploaded.json();
assert.ok(/^m\d{3}$/.test(up.media.id));
assert.equal(up.media.type,"image");
assert.equal((await call("/api/media/"+up.media.id,{headers:token})).status,200);
const state=await (await call("/api/admin/calendar",{headers:token})).json();
assert.equal(state.manifest.mediaLibrary.length,updated.mediaLibrary.length+1);
state.manifest.days[23].media.push(up.media.id);
assert.equal((await json("/api/admin/calendar","PUT",state.manifest,token)).status,200);
assert.equal((await call("/api/admin/status",{headers:token})).status,200);
// Machine translation is deliberately disabled; English content is editorial.
assert.equal((await json("/api/admin/translate","POST",{texts:["Bonjour"]},token)).status,404);
// Refuse destructive deletion without explicit matching media-ID confirmation.
assert.equal((await json("/api/admin/media/"+up.media.id,"DELETE",{confirm:"wrong"},token)).status,400);
const deletion=await json("/api/admin/media/"+up.media.id,"DELETE",{confirm:up.media.id},token);
assert.equal(deletion.status,200);
assert.equal((await deletion.json()).deletedFromStorage,true);
assert.equal(entries.has("media/"+up.media.id+".jpg"),false);
const afterDelete=(await (await call("/api/admin/calendar",{headers:token})).json()).manifest;
assert.ok(!afterDelete.mediaLibrary.some(m=>m.id===up.media.id));
assert.ok(afterDelete.days.every(d=>!d.media.includes(up.media.id)));
// Reset all is intentionally destructive and must delete the full R2 gallery.
assert.equal((await json("/api/admin/reset-all","POST",{confirm:"wrong"},token)).status,400);
assert.equal((await json("/api/admin/reset-all","POST",{confirm:"RESET ALL 24"},token)).status,400);
const mediaBeforeReset=afterDelete.mediaLibrary.length;
const reset=await json("/api/admin/reset-all","POST",{confirm:"SUPPRIMER TOUT",deleteMedia:true},token);
assert.equal(reset.status,200);
const resetBody=await reset.json();
assert.equal(resetBody.ok,true);
assert.equal(resetBody.daysReset,24);
assert.equal(resetBody.libraryReset,true);
assert.equal(resetBody.deletedFromStorage,mediaBeforeReset);
const emptied=(await (await call("/api/admin/calendar",{headers:token})).json()).manifest;
assert.ok(emptied.days.every(day=>day.media.length===0&&day.bonus.type==="surprise"));
assert.equal(emptied.mediaLibrary.length,0);
assert.deepEqual([...entries.keys()],["calendar.json"]);
assert.equal((await (await call("/api/admin/status",{headers:token})).json()).total,0);
// Empty gallery/day state stays valid, and reset is idempotent.
assert.equal((await json("/api/admin/calendar","PUT",emptied,token)).status,200);
const again=await json("/api/admin/reset-all","POST",{confirm:"SUPPRIMER TOUT",deleteMedia:true},token);
assert.equal(again.status,200);
assert.equal((await again.json()).deletedFromStorage,0);
const exit=await call("/api/demo",{method:"DELETE",headers:token});
assert.equal(exit.status,200);
assert.match(exit.headers.get("Set-Cookie"),/Max-Age=0/);
const cleared={"Cookie":exit.headers.get("Set-Cookie").split(";")[0]};
assert.equal((await call("/api/admin/calendar",{headers:cleared})).status,403);
assert.equal((await call("/api/day/24",{headers:cleared})).status,dateParts.year>2026||(dateParts.year===2026&&dateParts.month===12&&(dateParts.day>24||(dateParts.day===24&&parisHour>=9)))?200:403);
assert.equal((await call("/api/admin/calendar",{method:"PUT",headers:{...token,"Origin":"https://evil.invalid"},body:"{}"})).status,403);
// Private, immutable one-attempt-per-day leaderboard.
assert.equal((await call("/daily-quizzes.js")).status,200);
assert.equal((await call("/onboarding.js")).status,200);
const created=await json("/api/quiz/register","POST",{nickname:"Renne Test"});
assert.equal(created.status,200);
const identity=await created.json();
assert.match(identity.playerId,/^[0-9a-f-]{36}$/);
const creds={playerId:identity.playerId,token:identity.token};
const me=await json("/api/quiz/me","POST",creds);
assert.equal(me.status,200);
assert.equal((await me.json()).score,0);
const answer=await json("/api/quiz/answer","POST",{...creds,day:1,choice:0});
assert.equal(answer.status,released?200:403);
if(released)assert.equal((await (await json("/api/quiz/answer","POST",{...creds,day:1,choice:1})).json()).alreadyAnswered,true);
const reg=await call("/api/admin/participants",{headers:token});
assert.equal(reg.status,200,"Demo admin can inspect participants");
const participants=await reg.json();
assert.equal(participants.total,1);
assert.equal(participants.participants[0].nickname,"Renne Test");
assert.equal(participants.participants[0].attempts,released?1:0);
assert.equal("tokenHash" in participants.participants[0],false,"Never expose authentication secrets");
assert.equal((await call("/api/admin/participants",{headers:cleared})).status,403,
 "Public visitors cannot view participant details");
const podium=await (await call("/api/quiz/podium")).json();
const podiumReleased=dateParts.year>2026||(dateParts.year===2026&&dateParts.month===12&&(dateParts.day>25||(dateParts.day===25&&parisHour>=9)));
assert.equal(podium.revealed,podiumReleased);
// Consolidation applies retroactively, without modifying original sessions.
const session=(id,nickname,createdAt,answers)=>entries.set("leaderboard/players/"+id+".json",
 {id,nickname,createdAt,answers,tokenHash:"private-test-token"});
const a="11111111-1111-4111-8111-111111111111";
const b="22222222-2222-4222-8222-222222222222";
const c="33333333-3333-4333-8333-333333333333";
const d="44444444-4444-4444-8444-444444444444";
session(a,"Éloïse Martin","2026-12-01T10:00:00Z",{
  1:{choice:0,correct:false,answeredAt:"2026-12-01T10:01:00Z"},
  2:{choice:0,correct:true,answeredAt:"2026-12-02T10:01:00Z"}
});
session(b,"eloise-martin","2026-12-01T10:02:00Z",{
  1:{choice:1,correct:true,answeredAt:"2026-12-01T10:03:00Z"},
  3:{choice:0,correct:true,answeredAt:"2026-12-03T10:00:00Z"}
});
session(c,"Eloise M","2026-12-04T10:00:00Z",{
  4:{choice:1,correct:true,answeredAt:"2026-12-04T10:01:00Z"}
});
session(d,"Éloïse Durand","2026-12-04T10:00:00Z",{});
const snapshot=structuredClone(entries.get("leaderboard/players/"+b+".json"));
const grouped=async()=>(await (await call("/api/admin/participants",{headers:token})).json()).participants;
let groups=await grouped(),eloise=groups.find(p=>p.id===a);
assert.equal(eloise.sessionCount,2);
assert.equal(eloise.attempts,3);
assert.equal(eloise.score,2,"Later correct answer cannot replace an earlier wrong answer");
assert.equal(eloise.answers[0].correct,false);
assert.ok(groups.some(p=>p.id===c),"Ambiguous names require confirmation");
assert.ok(groups.some(p=>p.id===d),"Different people stay separate");
const mergeBody={action:"merge",source:c,target:a};
assert.equal((await json("/api/admin/participants/links","POST",mergeBody,cleared)).status,403);
assert.equal((await json("/api/admin/participants/links","POST",mergeBody,token)).status,200);
groups=await grouped();eloise=groups.find(p=>p.id===a);
assert.equal(eloise.sessionCount,3);
assert.equal(eloise.attempts,4);
assert.equal(eloise.score,3);
assert.equal(eloise.manualLink,true);
assert.deepEqual(entries.get("leaderboard/players/"+b+".json"),snapshot);
const nativeDate=globalThis.Date;
try{
 globalThis.Date=class extends nativeDate{
   constructor(...args){super(...(args.length?args:["2026-12-25T10:00:00Z"]));}
 };
 const final=await (await call("/api/quiz/podium")).json();
 assert.equal(final.revealed,true);
 const winner=final.podium.find(p=>p.nickname==="Éloïse Martin");
 assert.deepEqual(winner,{nickname:"Éloïse Martin",score:3,attempts:4,rank:1});
 assert.ok(!final.podium.some(p=>p.nickname==="eloise-martin"||p.nickname==="Eloise M"));
}finally{globalThis.Date=nativeDate;}
assert.equal((await json("/api/admin/participants/links","POST",{action:"undo",source:a},token)).status,200);
groups=await grouped();
assert.equal(groups.find(p=>p.id===a).sessionCount,2);
assert.ok(groups.some(p=>p.id===c));
const scope={window:{}};
vm.runInNewContext(readFileSync("public/surprises.js","utf8"),scope);
vm.runInNewContext(readFileSync("public/surprises.en.js","utf8"),scope);
assert.equal(scope.window.SURPRISES.length,47);
assert.equal(scope.window.C4C_SURPRISES_EN.length,47);
vm.runInNewContext(readFileSync("public/daily-quizzes.js","utf8"),scope);
assert.equal(scope.window.C4C_DAILY_QUIZZES.length,24);
assert.ok(scope.window.C4C_DAILY_QUIZZES.every(q=>q.context.fr.length>35&&q.context.en.length>35));
assert.ok(scope.window.C4C_DAILY_QUIZZES.every(q=>q.explanation.fr.length>95&&q.explanation.en.length>95));
assert.ok(scope.window.C4C_DAILY_QUIZZES.every(q=>q.options.fr.length===3 && q.options.en.length===3));
for(const path of ["public/app.js","public/admin.js","public/secure-client.js","src/worker.js"]){
 assert.ok(readFileSync(path,"utf8").length>1000);
}
assert.ok(readFileSync("public/index.html","utf8").includes('id="admin-link"'));
assert.ok(readFileSync("public/admin.html","utf8").includes('id="admin-days"'));
console.log("PASS: fullscreen-ready calendar admin, media deletion, reset-all deleting R2 gallery, 24 scored bilingual QCMs and demo access");
