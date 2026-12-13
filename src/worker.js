import {DAILY_ANSWERS,LEADERBOARD_PREFIX,isQuizReleased,isPodiumReleased,parisParts} from "./quiz-answers.js";
/**
 * Calendar4Christmas - Cloudflare Worker serving photo albums from private R2.
 *
 * Cloudflare Access must protect all Worker routes and media endpoints.
 * The existing client-side M2CSGA invitation gate stays in the Christmas UI.
 * Administration uses the same triche demo session, behind Cloudflare Access. No admin token.
 *
 * Do not commit or deploy private media as Workers static assets.
 */
const YEAR = 2026;
const MANIFEST = "calendar.json";
const ID = /^m[0-9]{3}$/;
const DEMO_COOKIE = "c4c_demo";
const DEMO_CODE = "triche";
const DEMO_SESSION_SECONDS = 2 * 60 * 60;
// Signed short-lived preview cookie: never trust a raw c4c_demo=1 cookie.
// DEMO_SIGNING_KEY is an optional Cloudflare Worker secret for rotation/hardening;
// the fallback supports the existing no-extra-configuration deployment, but Access
// must remain the actual protection for personal photographs and administration.
const encoder=new TextEncoder();
async function demoSignature(expires,env) {
  const secret=env.DEMO_SIGNING_KEY||"Calendar4Christmas/demo/"+DEMO_CODE+"/v2";
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(String(expires))));
  return [...signature].map(n=>n.toString(16).padStart(2,"0")).join("");
}
async function demoEnabled(request,env) {
  const cookie=(request.headers.get("Cookie")||"").split(";")
    .map(x=>x.trim()).find(x=>x.startsWith(DEMO_COOKIE+"="));
  if(!cookie)return false;
  const value=cookie.slice((DEMO_COOKIE+"=").length);
  const parts=value.split(".");
  if(parts.length!==2||!/^\d{10}$/.test(parts[0])||!/^[a-f0-9]{64}$/.test(parts[1]))
    return false;
  const expires=Number(parts[0]),now=Math.floor(Date.now()/1000);
  if(expires<=now||expires>now+DEMO_SESSION_SECONDS)return false;
  const expected=await demoSignature(expires,env);
  // Compare all bytes without early exit.
  let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^parts[1].charCodeAt(i);
  return diff===0;
}
async function demoCookie(enabled,env) {
  const expires=Math.floor(Date.now()/1000)+DEMO_SESSION_SECONDS;
  const value=enabled?expires+"."+(await demoSignature(expires,env)):"";
  return DEMO_COOKIE+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="
    +(enabled?DEMO_SESSION_SECONDS:0);
}
const PUBLIC_FILES = new Set([
  "/", "/index.html", "/styles.css", "/access.js", "/app.js", "/i18n.js",
  "/surprises.js", "/surprises.en.js", "/secure-client.js", "/sw.js",
  "/manifest.webmanifest", "/assets/favicon.svg", "/admin.html", "/admin.js", "/admin.css", "/import-folders.js", "/daily-quizzes.js", "/onboarding.js", 
]);
const BASE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY"
};
const send = (value, status=200, headers={}) => new Response(JSON.stringify(value), {
  status, headers:{...BASE_HEADERS,"Content-Type":"application/json; charset=utf-8",...headers}
});
const error = (status,message) => send({ok:false,error:message},status);
const originOk = request => {
  const origin=request.headers.get("Origin");
  const sec=request.headers.get("Sec-Fetch-Site");
  return sec!=="cross-site" && (!origin || origin===new URL(request.url).origin);
};
function released(day) {
  const parts=new Intl.DateTimeFormat("en-GB",{
    timeZone:"Europe/Paris",year:"numeric",month:"numeric",day:"numeric",hour:"2-digit",
    hourCycle:"h23"
  }).formatToParts(new Date());
  const values=Object.fromEntries(parts.filter(x=>["year","month","day","hour"].includes(x.type)).map(x=>[x.type,Number(x.value)]));
  if(values.year>YEAR)return true;
  if(values.year<YEAR)return false;
  if(values.month!==12)return false;
  return values.day>day || (values.day===day && values.hour>=9);
}

const MEDIA_PREFIX = "media/";
const allowedTypes = {"image/jpeg":".jpg","image/png":".png","image/webp":".webp","video/mp4":".mp4"};
const localized = value => {
  if(typeof value === "string")return {fr:value,en:value};
  return {fr:String(value?.fr||""),en:String(value?.en||"")};
};
function normalizeManifest(data) {
  if(!data || data.year!==YEAR || !Array.isArray(data.days)||data.days.length!==24)throw Error("Manifest invalid");
  if(data.schemaVersion===2 && Array.isArray(data.mediaLibrary)){
    // Older resets left day bonuses set to "none". Every day now defaults to
    // the automatic scientific surprise, preserving custom quizzes and facts.
    return {...data,days:data.days.map(day=>({
      ...day,bonus:day.bonus && ["quiz","info"].includes(day.bonus.type)
        ? day.bonus : {type:"surprise"}
    }))};
  }
  const library=[];
  const days=data.days.map((d,i)=>{
    const media=Array.isArray(d.media)?d.media:[];
    media.forEach(item=>library.push({
      id:item.id,type:item.type,filename:item.filename,
      caption:localized(item.caption),alt:localized(item.alt)
    }));
    return {day:i+1,type:"album",
      title:localized(d.title||{fr:"Jour "+(i+1),en:"Day "+(i+1)}),
      description:localized(d.description),
      media:media.map(x=>x.id),
      bonus:{type:"surprise"}};
  });
  // The original calendar had media only on days 1-21. Move exactly one
  // photograph from each of the three largest albums to days 22-24,
  // ensuring every day presents media as well as its scientific bonus.
  for(const day of days.filter(d=>d.media.length===0)){
    const donor=[...days].filter(d=>d.media.length>1)
      .sort((a,b)=>b.media.length-a.media.length||a.day-b.day)[0];
    if(donor)day.media.push(donor.media.pop());
  }
  return {year:YEAR,schemaVersion:2,mediaLibrary:library,days};
}
async function loadManifest(env) {
  if(!env.MEDIA)return null;
  const obj=await env.MEDIA.get(MANIFEST);
  if(!obj)return null;
  try{return normalizeManifest(await obj.json());}catch{return null;}
}
function entryFor(data,day){return data?.days.find(x=>x.day===Number(day));}
function mediaById(data,id){return data?.mediaLibrary.find(x=>x.id===id);}
function publicAlbum(data,entry) {
  return {day:entry.day,title:entry.title,description:entry.description,
    bonus:entry.bonus||{type:"surprise"},
    media:entry.media.map(id=>mediaById(data,id))
      .filter(Boolean).map(x=>({id:x.id,type:x.type,caption:x.caption||"",alt:x.alt||""}))};
}
function mediaInReleasedDay(data,id){
  return data?.days.some(d=>released(d.day)&&d.media.includes(id))===true;
}
async function streamMedia(request,env,id) {
  if(!ID.test(id))return error(404,"Fichier introuvable.");
  const data=await loadManifest(env);
  const item=mediaById(data,id);
  if(!item || !((await demoEnabled(request,env))||mediaInReleasedDay(data,id)))return error(404,"Fichier indisponible.");
  const ext=Object.values(allowedTypes).find(x=>item.filename.toLowerCase().endsWith(x))
    || (/\.jpeg$/i.test(item.filename)?".jpeg":null);
  if(!ext)return error(415,"Extension inconnue.");
  const mime=Object.entries(allowedTypes).find(([,value])=>value===ext)?.[0] || "image/jpeg";
  const range=request.headers.get("Range");
  if(range && !/^bytes=(\d*)-(\d*)$/.test(range))return error(416,"Plage invalide.");
  const file=await env.MEDIA.get(MEDIA_PREFIX+id+ext,range?{range:request.headers}:undefined);
  if(!file?.body)return error(404,"Fichier non importé.");
  const h=new Headers(BASE_HEADERS);
  file.writeHttpMetadata(h);
  h.set("Content-Type",mime);
  h.set("Content-Security-Policy","default-src 'none'; sandbox");
  h.set("Accept-Ranges","bytes");
  h.set("ETag",file.httpEtag);
  if(range && file.range){
    const r=file.range;
    const offset="offset" in r?r.offset:Math.max(0,file.size-r.suffix);
    const length="length" in r?r.length:file.size-offset;
    h.set("Content-Range",`bytes ${offset}-${offset+length-1}/${file.size}`);
    h.set("Content-Length",String(length));
    return new Response(file.body,{status:206,headers:h});
  }
  h.set("Content-Length",String(file.size));
  return new Response(file.body,{headers:h});
}
async function readJson(request,max=4*1024*1024){
  const declared=Number(request.headers.get("Content-Length")||0);
  if(declared>max)return null;
  const text=await request.text();
  if(new TextEncoder().encode(text).length>max)return null;
  try{return JSON.parse(text);}catch{return null;}
}
function validLocale(value,max,required=false){
  return value && typeof value==="object" && ["fr","en"].every(k=>
    typeof value[k]==="string" && (max==null || value[k].length<=max)
    && (!required || value[k].trim().length>0));
}
function validateManifest(data){
  if(!data || data.year!==YEAR || data.schemaVersion!==2 ||
     !Array.isArray(data.mediaLibrary)||!Array.isArray(data.days) ||
     data.days.length!==24 || data.mediaLibrary.length>500)return "Structure du calendrier invalide.";
  const ids=new Set();
  for(const m of data.mediaLibrary){
    if(!ID.test(m.id)||ids.has(m.id)||!["image","video"].includes(m.type) ||
       typeof m.filename!=="string"||m.filename.length>180 ||
       !/\.(jpg|jpeg|png|webp|mp4)$/i.test(m.filename) ||
       !validLocale(m.caption,800)||!validLocale(m.alt,320))return "Médiathèque invalide.";
    ids.add(m.id);
  }
  const days=new Set();
  for(const d of data.days){
    if(!Number.isInteger(d.day)||d.day<1||d.day>24||days.has(d.day) ||
       d.type!=="album"||!validLocale(d.title,180,true)||
       !validLocale(d.description,null)||!Array.isArray(d.media)||
       d.media.length>50||
       d.media.some(id=>!ids.has(id))||
       (new Set(d.media)).size!==d.media.length)return "Répartition ou contenu du jour invalide.";
    days.add(d.day);
    const b=d.bonus||{type:"surprise"};
    if(!["none","surprise","quiz","info"].includes(b.type))return "Bonus inconnu.";
    if(b.type==="info"&&(!validLocale(b.title,180,true)||!validLocale(b.body,3000,true)))return "Information quotidienne invalide.";
    if(b.type==="quiz" && (!validLocale(b.question,320,true) ||
       !b.options || !["fr","en"].every(lang=>Array.isArray(b.options[lang]) &&
           b.options[lang].length>=2 && b.options[lang].length<=4 &&
           b.options[lang].every(a=>typeof a==="string"&&a.trim()&&a.length<=250)) ||
       !Number.isInteger(b.correctIndex)||b.correctIndex<0 ||
       b.correctIndex>=b.options.fr.length||b.options.en.length!==b.options.fr.length ||
       !validLocale(b.explanation,1500)))return "Quiz quotidien invalide.";
  }
  return null;
}
async function listQuizSessions(env){
 const participants=[];
 let cursor;
 for(let page=0;page<100;page++){
   const result=await env.MEDIA.list({
     prefix:LEADERBOARD_PREFIX,limit:500,...(cursor?{cursor}:{})
   });
   for(const object of result.objects){
     try{
       const stored=await env.MEDIA.get(object.key);
       if(!stored)continue;
       const record=await stored.json();
       if(!record||typeof record.nickname!=="string"||!record.answers)continue;
       const answers=Object.entries(record.answers).map(([day,x])=>({
         day:Number(day),choice:x.choice,correct:x.correct===true,
         answeredAt:x.answeredAt||null
       })).filter(a=>a.day>=1&&a.day<=24).sort((a,b)=>a.day-b.day);
       participants.push({
         id:record.id,nickname:record.nickname,registeredAt:record.createdAt||null,
         lastAnswerAt:answers.length?answers.map(a=>a.answeredAt).filter(Boolean).sort().at(-1)||null:null,
         score:answers.filter(a=>a.correct).length,attempts:answers.length,answers
       });
     }catch{ /* Ignore malformed or partially written participant objects. */ }
   }
   if(!result.truncated||!result.cursor)break;
   cursor=result.cursor;
 }
 participants.sort((a,b)=>b.score-a.score||b.attempts-a.attempts||
   a.nickname.localeCompare(b.nickname,"fr"));
 return participants;
}
// Only the leaderboard view is consolidated; the original R2 player records
// and per-device authentication tokens are left untouched.
const PARTICIPANT_LINKS="leaderboard/participant-links.json";
function nicknameKey(name){
 return name.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
   .replace(/[\s\p{P}]+/gu,"") || name.normalize("NFC").toLowerCase();
}
function chronological(value){
 const time=Date.parse(value||"");
 return Number.isFinite(time)?time:Number.MAX_SAFE_INTEGER;
}
async function loadParticipantLinks(env){
 const object=await env.MEDIA.get(PARTICIPANT_LINKS);
 if(!object)return {groups:[],etag:null};
 const saved=await object.json();
 if(!Array.isArray(saved.groups))throw Error("Invalid participant links");
 return {groups:saved.groups,etag:object.etag||null};
}
function groupQuizSessions(sessions,links){
 const roots=new Map();
 for(const group of links){
   if(!Array.isArray(group)||group.length<2)continue;
   for(const key of group)roots.set(key,group[0]);
 }
 const buckets=new Map();
 for(const session of sessions){
   const key=nicknameKey(session.nickname),root=roots.get(key)||key;
   if(!buckets.has(root))buckets.set(root,[]);
   buckets.get(root).push(session);
 }
 const participants=[];
 for(const bucket of buckets.values()){
   // Stable display name and deterministic treatment of conflicting answers.
   bucket.sort((a,b)=>chronological(a.registeredAt)-chronological(b.registeredAt)||a.id.localeCompare(b.id));
   const first=bucket[0],choices=new Map();
   const candidates=bucket.flatMap(session=>session.answers.map(answer=>({
     answer,sessionId:session.id,registeredAt:session.registeredAt
   })));
   candidates.sort((a,b)=>chronological(a.answer.answeredAt)-chronological(b.answer.answeredAt)||
     chronological(a.registeredAt)-chronological(b.registeredAt)||a.sessionId.localeCompare(b.sessionId));
   // Never select the best answer: retain only the FIRST attempt on each day.
   for(const item of candidates)if(!choices.has(item.answer.day))choices.set(item.answer.day,item.answer);
   const answers=[...choices.values()].sort((a,b)=>a.day-b.day);
   const keys=[...new Set(bucket.map(p=>nicknameKey(p.nickname)))];
   participants.push({
     id:first.id,nickname:first.nickname,registeredAt:first.registeredAt,
     lastAnswerAt:answers.map(a=>a.answeredAt).filter(Boolean).sort().at(-1)||null,
     score:answers.filter(a=>a.correct).length,attempts:answers.length,answers,
     aliases:[...new Set(bucket.map(p=>p.nickname))],sessionCount:bucket.length,
     sessionIds:bucket.map(p=>p.id),keys,manualLink:keys.length>1
   });
 }
 return participants.sort((a,b)=>b.score-a.score||b.attempts-a.attempts||a.nickname.localeCompare(b.nickname,"fr"));
}
async function listQuizParticipants(env){
 const [sessions,links]=await Promise.all([listQuizSessions(env),loadParticipantLinks(env)]);
 return groupQuizSessions(sessions,links.groups);
}
async function changeParticipantLinks(request,env){
 if(!originOk(request))return error(403,"Origine non autorisée.");
 const body=await readJson(request,4096);
 if(!body||!["merge","undo"].includes(body.action)||typeof body.source!=="string")
   return error(400,"Action de rapprochement invalide.");
 const [sessions,links]=await Promise.all([listQuizSessions(env),loadParticipantLinks(env)]);
 const participants=groupQuizSessions(sessions,links.groups);
 const source=participants.find(p=>p.id===body.source);
 if(!source)return error(409,"Profil modifié : actualise les participants.");
 let keys=source.keys;
 if(body.action==="merge"){
   const target=participants.find(p=>p.id===body.target);
   if(!target||target.id===source.id)return error(400,"Sélectionne deux participants distincts.");
   keys=[...new Set([...target.keys,...source.keys])];
 }else if(!source.manualLink)return error(400,"Aucun rapprochement manuel à annuler.");
 // Remove previous links touching these keys, then save the combined group.
 const selected=new Set(keys);
 const groups=links.groups.filter(group=>!group.some(key=>selected.has(key)));
 if(body.action==="merge")groups.push(keys);
 const options={httpMetadata:{contentType:"application/json"}};
 if(links.etag)options.onlyIf={etagMatches:links.etag};
 else options.onlyIf={etagDoesNotMatch:"*"};
 const written=await env.MEDIA.put(PARTICIPANT_LINKS,JSON.stringify({groups}),options);
 if(written===null)return error(409,"Rapprochement modifié : actualise puis réessaie.");
 return send({ok:true});
}
async function adminApi(request,env,path,method,calendar){
  if(!(await demoEnabled(request,env)))return error(403,"Active le mode démo avec le code requis.");
  if(!env.MEDIA)return error(503,"Stockage R2 indisponible.");
  // Restricted to the demo/admin cookie, never exposed through public /api/quiz.
  if(path==="/api/admin/participants" && method==="GET"){
    const participants=await listQuizParticipants(env);
    return send({ok:true,total:participants.length,
      active:participants.filter(p=>p.attempts>0).length,
      answers:participants.reduce((n,p)=>n+p.attempts,0),
      participants});
  }
  if(path==="/api/admin/participants/links" && method==="POST")return changeParticipantLinks(request,env);
  if(path==="/api/admin/calendar" && method==="GET")
    return calendar?send({ok:true,manifest:calendar}):error(404,"Manifeste absent.");
  if(path==="/api/admin/reset-all" && method==="POST"){
    if(!originOk(request))return error(403,"Origine non autorisée.");
    if(!calendar)return error(404,"Manifeste introuvable.");
    const body=await readJson(request,512);
    if(body?.confirm!=="SUPPRIMER TOUT" || body?.deleteMedia!==true)
      return error(400,"Confirmation SUPPRIMER TOUT requise.");
    const reset={...calendar,mediaLibrary:[],days:calendar.days.map(d=>({
      ...d,title:{fr:"Jour "+d.day,en:"Day "+d.day},
      description:{fr:"",en:""},media:[],bonus:{type:"surprise"}
    }))};
    const invalid=validateManifest(reset);
    if(invalid)return error(400,invalid);
    // Remove gallery references first. In case of a storage deletion failure,
    // an orphan is safer than a public broken link, and reset can be retried.
    await env.MEDIA.put(MANIFEST,JSON.stringify(reset),{
      httpMetadata:{contentType:"application/json"}
    });
    let deleted=0, remaining=null;
    try{
      // Remove all private gallery objects, including uploads orphaned by
      // previous interrupted operations. Keep the root calendar.json object.
      for(let page=0;page<1000;page++){
        // Always list from the beginning after deletion, preventing skips
        // when the underlying storage listing changes between pages.
        const listed=await env.MEDIA.list({prefix:MEDIA_PREFIX,limit:500});
        const keys=listed.objects.map(x=>x.key).filter(k=>k.startsWith(MEDIA_PREFIX));
        if(!keys.length)break;
        for(let start=0;start<keys.length;start+=100){
          const batch=keys.slice(start,start+100);
          await env.MEDIA.delete(batch);
          deleted+=batch.length;
        }
      }
      const check=await env.MEDIA.list({prefix:MEDIA_PREFIX,limit:1});
      remaining=check.objects.length;
    }catch(cause){
      console.error("Reset all R2 media cleanup error",String(cause?.message||cause));
      return send({ok:false,daysReset:24,libraryReset:true,deletedFromStorage:deleted,
        cleanupIncomplete:true,error:"Journées et médiathèque réinitialisées, mais certains fichiers R2 n'ont pas pu être supprimés. Relance Reset all pour terminer."},207);
    }
    if(remaining!==0){
      return send({ok:false,daysReset:24,libraryReset:true,deletedFromStorage:deleted,
        cleanupIncomplete:true,error:"Médiathèque vidée, mais des fichiers R2 restent. Relance Reset all."},207);
    }
    return send({ok:true,daysReset:24,libraryReset:true,deletedFromStorage:deleted,
      message:"Les 24 journées et tous les fichiers de la galerie R2 ont été supprimés."});
  }
  if(path==="/api/admin/calendar" && method==="PUT"){
    if(!originOk(request))return error(403,"Origine non autorisée.");
    const body=await readJson(request);
    const invalid=validateManifest(body);
    if(invalid)return error(400,invalid);
    // Never trust a browser-supplied filename or media ID for existing objects.
    // Descriptive changes remain editable, but IDs/files must belong to R2's catalog.
    const old=new Map((calendar?.mediaLibrary||[]).map(m=>[m.id,m]));
    if(body.mediaLibrary.length!==old.size)return error(409,"Recharger la médiathèque avant de sauvegarder.");
    for(const item of body.mediaLibrary){
      const prev=old.get(item.id);
      if(!prev||prev.filename!==item.filename||prev.type!==item.type)
        return error(409,"Les fichiers existants ne peuvent pas être renommés ici.");
    }
    await env.MEDIA.put(MANIFEST,JSON.stringify(body),{
      httpMetadata:{contentType:"application/json"}
    });
    return send({ok:true,saved:true,days:24,media:body.mediaLibrary.length});
  }
  if(path==="/api/admin/media" && method==="POST"){
    if(!originOk(request))return error(403,"Origine non autorisée.");
    if(!calendar)return error(404,"Manifeste manquant.");
    const mime=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase();
    if(!allowedTypes[mime])return error(415,"Photo JPEG/PNG/WebP ou vidéo MP4 attendue.");
    const max=24*1024*1024;
    const expected=Number(request.headers.get("Content-Length")||0);
    if(expected>max)return error(413,"Média trop volumineux (24 Mio maximum).");
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength===0||bytes.byteLength>max)return error(413,"Taille du média invalide.");
    const view=new Uint8Array(bytes,0,Math.min(bytes.byteLength,16));
    const signature=(mime==="image/jpeg"&&view[0]===255&&view[1]===216) ||
      (mime==="image/png"&&view[0]===137&&view[1]===80&&view[2]===78&&view[3]===71) ||
      (mime==="image/webp"&&String.fromCharCode(...view.slice(0,4))==="RIFF"&&String.fromCharCode(...view.slice(8,12))==="WEBP") ||
      (mime==="video/mp4"&&String.fromCharCode(...view.slice(4,8))==="ftyp");
    if(!signature)return error(415,"Signature du fichier incompatible avec son format.");
    const next=Math.max(0,...calendar.mediaLibrary.map(x=>Number(x.id.slice(1))||0))+1;
    if(next>999)return error(409,"Nombre maximal de médias atteint.");
    const id="m"+String(next).padStart(3,"0");
    const ext=allowedTypes[mime];
    // Preserve original filename for reference only, not for R2 object paths.
    let original="";
    try{original=decodeURIComponent(request.headers.get("X-Filename")||"");}
    catch{original="uploaded-media";}
    original=original.slice(0,150).replace(/[\\/\x00-\x1f]/g,"");
    const item={id,filename:id+ext,type:mime==="video/mp4"?"video":"image",
      original,caption:{fr:"",en:""},alt:{fr:original||"Photo du laboratoire",en:original||"Laboratory photo"}};
    await env.MEDIA.put(MEDIA_PREFIX+id+ext,bytes,{httpMetadata:{contentType:mime}});
    const updated={...calendar,mediaLibrary:[...calendar.mediaLibrary,item]};
    await env.MEDIA.put(MANIFEST,JSON.stringify(updated),{
      httpMetadata:{contentType:"application/json"}
    });
    return send({ok:true,media:item,count:updated.mediaLibrary.length});
  }
  const deleteMatch=/^\/api\/admin\/media\/(m\d{3})$/.exec(path);
  if(deleteMatch && method==="DELETE"){
    if(!originOk(request))return error(403,"Origine non autorisée.");
    if(!calendar)return error(404,"Manifeste manquant.");
    const id=deleteMatch[1];
    const item=calendar.mediaLibrary.find(m=>m.id===id);
    if(!item)return error(404,"Média absent de la médiathèque.");
    const body=await readJson(request,512);
    if(!body || body.confirm!==id)return error(400,"Confirmation explicite requise.");
    const affected=calendar.days.filter(d=>d.media.includes(id)).map(d=>d.day);
    const sole=[]; // Deleting the last assigned photo now leaves the day empty.
    if(sole.length)return send({ok:false,error:"Cette photo est la seule du jour : remplace-la avant de la supprimer.",days:sole},409);
    const revised={
      ...calendar,
      mediaLibrary:calendar.mediaLibrary.filter(m=>m.id!==id),
      days:calendar.days.map(d=>({...d,media:d.media.filter(x=>x!==id)}))
    };
    const invalid=validateManifest(revised);
    if(invalid)return error(409,invalid);
    // Remove the reference first. If physical deletion fails, the R2 object is
    // orphaned but no user-facing calendar points at a broken file.
    await env.MEDIA.put(MANIFEST,JSON.stringify(revised),{
      httpMetadata:{contentType:"application/json"}
    });
    const extension=item.filename.slice(item.filename.lastIndexOf(".")).toLowerCase();
    try{
      await env.MEDIA.delete(MEDIA_PREFIX+id+extension);
    }catch(err){
      console.error("Calendar4Christmas: orphaned R2 object after manifest deletion",id,String(err));
      return send({ok:true,id,affected,deletedFromCalendar:true,
        deletedFromStorage:false,warning:"Fichier retiré du calendrier, mais suppression physique R2 à vérifier."});
    }
    return send({ok:true,id,affected,deletedFromCalendar:true,deletedFromStorage:true});
  }
  if(path==="/api/admin/status" && method==="GET"){
    if(!calendar)return error(404,"Manifeste manquant.");
    const present=await Promise.all(calendar.mediaLibrary.map(async m=>{
      const ext=m.filename.slice(m.filename.lastIndexOf("."));
      return {id:m.id,exists:Boolean(await env.MEDIA.head(MEDIA_PREFIX+m.id+ext))};
    }));
    return send({ok:true,total:present.length,present:present.filter(x=>x.exists).length,
      missing:present.filter(x=>!x.exists).map(x=>x.id)});
  }
  return error(404,"Route administrateur inconnue.");
}
async function tokenHash(secret){
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(secret)));
 return [...bytes].map(n=>n.toString(16).padStart(2,"0")).join("");
}
function safeNickname(text){
 if(typeof text!=="string")return null;
 const name=text.trim().replace(/\s+/g," ");
 return name.length>=2&&name.length<=24&&!/[<>\u0000-\u001f]/.test(name)?name:null;
}
async function playerFromRequest(env,body){
 if(typeof body?.playerId!=="string"||!/^[0-9a-f-]{36}$/.test(body.playerId) ||
    typeof body?.token!=="string"||!/^[0-9a-f]{64}$/.test(body.token))return null;
 const object=await env.MEDIA.get(LEADERBOARD_PREFIX+body.playerId+".json");
 if(!object)return null;
 const player=await object.json();
 if(player.id!==body.playerId||player.tokenHash!==await tokenHash(body.token))return null;
 return {player,object};
}
function publicPlayer(p){
 const answers=Object.fromEntries(Object.entries(p.answers||{}).map(([day,value])=>
   [day,{choice:value.choice,correct:value.correct}]));
 return {nickname:p.nickname,answers,score:Object.values(answers).filter(x=>x.correct).length,
   attempts:Object.keys(answers).length};
}
async function quizApi(request,env,path,method){
 if(!env.MEDIA)return error(503,"Stockage indisponible.");
 if(path==="/api/quiz/podium"&&method==="GET"){
   if(!isPodiumReleased())return send({ok:true,revealed:false,unlock:"2026-12-25T09:00:00 Europe/Paris"});
   const participants=(await listQuizParticipants(env)).filter(p=>p.attempts>0);
   let currentRank=0,previousScore=null;
   const ranking=participants.map((p,i)=>{
     if(p.score!==previousScore){currentRank=i+1;previousScore=p.score;}
     return {nickname:p.nickname,score:p.score,attempts:p.attempts,rank:currentRank};
   }).filter(p=>p.rank<=3);
   return send({ok:true,revealed:true,podium:ranking,participants:participants.length});
 }
 if(method!=="POST")return error(405,"Méthode non autorisée.");
 if(!originOk(request))return error(403,"Origine non autorisée.");
 const body=await readJson(request,2048);
 if(!body)return error(400,"Requête invalide.");
 if(path==="/api/quiz/register"){
   const nickname=safeNickname(body.nickname);
   if(!nickname)return error(400,"Pseudonyme : 2 à 24 caractères.");
   const id=crypto.randomUUID();
   const token=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,"0")).join("");
   const player={id,nickname,tokenHash:await tokenHash(token),answers:{},
     createdAt:new Date().toISOString()};
   await env.MEDIA.put(LEADERBOARD_PREFIX+id+".json",JSON.stringify(player),{
     httpMetadata:{contentType:"application/json"}
   });
   return send({ok:true,playerId:id,token,nickname});
 }
 const found=await playerFromRequest(env,body);
 if(!found)return error(401,"Profil non reconnu. Inscris-toi à nouveau.");
 const {player,object}=found;
 if(path==="/api/quiz/me")return send({ok:true,...publicPlayer(player)});
 if(path==="/api/quiz/answer"){
   const day=body.day,choice=body.choice;
   if(!Number.isInteger(day)||day<1||day>24||!Number.isInteger(choice)||choice<0||choice>2)
     return error(400,"Réponse invalide.");
   if(!isQuizReleased(day))return error(403,"Le QCM n'est pas encore ouvert (9 h, heure de Paris).");
   if(await demoEnabled(request,env))return error(403,"Les réponses en mode démo ne comptent pas.");
   const existing=player.answers?.[day];
   if(existing)return send({ok:true,alreadyAnswered:true,correct:existing.correct,
     choice:existing.choice,correctIndex:DAILY_ANSWERS[day-1],...publicPlayer(player)});
   const correct=choice===DAILY_ANSWERS[day-1];
   const next={...player,answers:{...(player.answers||{}),[day]:{
     choice,correct,answeredAt:new Date().toISOString()
   }}};
   const options={httpMetadata:{contentType:"application/json"}};
   if(object.etag)options.onlyIf={etagMatches:object.etag};
   const saved=await env.MEDIA.put(LEADERBOARD_PREFIX+player.id+".json",JSON.stringify(next),options);
   if(object.etag && !saved)return error(409,"Réponse déjà en cours d’enregistrement, recharge la page.");
   return send({ok:true,alreadyAnswered:false,correct,choice,
     correctIndex:DAILY_ANSWERS[day-1],...publicPlayer(next)});
 }
 return error(404,"Service QCM inconnu.");
}
async function api(request,env) {
  const path=new URL(request.url).pathname,method=request.method;
  if(path==="/api/demo"){
    if(method==="GET")return send({ok:true,demo:await demoEnabled(request,env)});
    if(method==="DELETE"){
      if(!originOk(request))return error(403,"Origine non autorisée.");
      return send({ok:true,demo:false},200,{"Set-Cookie":await demoCookie(false,env)});
    }
    if(method==="POST"){
      if(!originOk(request))return error(403,"Origine non autorisée.");
      if(Number(request.headers.get("Content-Length")||0)>256)return error(413,"Requête trop volumineuse.");
      const content=await request.text();
      if(content.length>256)return error(413,"Requête trop volumineuse.");
      let value;try{value=JSON.parse(content);}catch{return error(400,"Code démo requis.");}
      if(typeof value?.code!=="string"||value.code.trim().toLowerCase()!==DEMO_CODE)
        return error(401,"Code démo incorrect.");
      return send({ok:true,demo:true},200,{"Set-Cookie":await demoCookie(true,env)});
    }
    return error(405,"Méthode non autorisée.");
  }
  if(path==="/api/health"&&method==="GET"){
    return send({ok:true,worker:true,r2Bound:Boolean(env.MEDIA),storageReady:Boolean(await loadManifest(env))});
  }
  if(path.startsWith("/api/quiz/"))return quizApi(request,env,path,method);
  const calendar=await loadManifest(env);
  if(path.startsWith("/api/admin/"))return adminApi(request,env,path,method,calendar);
  if(path==="/api/calendar"&&method==="GET"){
    const preview=await demoEnabled(request,env);
    return send({ok:true,ready:Boolean(calendar),year:YEAR,demo:preview,
      days:calendar?calendar.days.map(d=>({
        day:d.day,type:"album",available:released(d.day)||preview,
        count:(released(d.day)||preview)?d.media.length:0,
        ...(released(d.day)||preview?{title:d.title}:{})
      })):[]});
  }
  const dayMatch=/^\/api\/day\/(\d{1,2})$/.exec(path);
  if(dayMatch&&method==="GET"){
    const day=Number(dayMatch[1]);
    if(day<1||day>24||!(released(day)||(await demoEnabled(request,env))))return error(403,"Case verrouillée.");
    const entry=entryFor(calendar,day);
    return entry?send({ok:true,...publicAlbum(calendar,entry)}):error(404,"Case introuvable.");
  }
  const mediaMatch=/^\/api\/media\/(m\d{3})$/.exec(path);
  if(mediaMatch&&method==="GET")return streamMedia(request,env,mediaMatch[1]);
  return error(404,"Route inconnue.");
}
export default {
  async fetch(request,env) {
    try {
      const url=new URL(request.url);
      if(url.pathname.startsWith("/api/"))return await api(request,env);
      if(!["GET","HEAD"].includes(request.method))return error(405,"Méthode non autorisée.");
      if(!PUBLIC_FILES.has(url.pathname)||!env.ASSETS)return error(404,"Fichier absent.");
      const resource=url.pathname==="/"?new Request(new URL("/index.html",url),request):request;
      const response=await env.ASSETS.fetch(resource);
      const h=new Headers(response.headers);
      h.set("X-Content-Type-Options","nosniff");
      h.set("Referrer-Policy","same-origin");
      h.set("X-Frame-Options","DENY");
      h.set("Content-Security-Policy","default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; media-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'");
      return new Response(response.body,{status:response.status,headers:h});
    }catch(e){
      console.error("Calendar4Christmas request failed",String(e?.message||e));
      return error(500,"Service temporairement indisponible.");
    }
  }
};
