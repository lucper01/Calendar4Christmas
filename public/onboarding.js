(() => {
"use strict";
const $=id=>document.getElementById(id);
const t=(fr,en)=>window.C4C_I18N?.lang==="en"?en:fr;
const PROFILE_KEY="c4c-quiz-profile-2026";
const TUTORIAL_KEY="c4c-hide-welcome-2026"; // Opt-out only; closing does not disable future tutorials
let identity=null,scores={},registered=false,busy=false,shown=false;
try{identity=JSON.parse(localStorage.getItem(PROFILE_KEY)||"null")}catch{}
function store(){try{localStorage.setItem(PROFILE_KEY,JSON.stringify(identity))}catch{}}
async function call(path,body){
 const options={credentials:"same-origin",cache:"no-store"};
 if(body){options.method="POST";options.headers={"Content-Type":"application/json"};options.body=JSON.stringify(body);}
 const response=await fetch(path,options);
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||t("Une erreur s’est produite.","Something went wrong."));
 return data;
}
function credentials(){return {playerId:identity?.playerId,token:identity?.token}}
async function refreshProfile(){
 if(!identity)return;
 try{
   const result=await call("/api/quiz/me",credentials());
   registered=true;scores=result.answers||{};
   $("welcome-nickname").value=result.nickname||identity.nickname||"";
   showScore(result);renderText();
 }catch{registered=false;identity=null;scores={};store();renderText();}
}
function showScore(result){
 const node=$("quiz-personal-score");
 if(!node)return;
 const score=result?.score??Object.values(scores).filter(x=>x.correct).length;
 const attempts=result?.attempts??Object.keys(scores).length;
 node.textContent=t("Mon score : ","My score: ")+score+" / "+attempts+" "+t("QCM joués","quizzes played");
}
function tutorial(open){
 const dialog=$("welcome-dialog");
 if(!dialog)return;
 if(open){if(!dialog.open)dialog.showModal();renderText();}
 else if(dialog.open)dialog.close();
}
function renderText(){
 $("welcome-signature-text").textContent=t("NOËL AU CSGA","CHRISTMAS AT CSGA");
 $("welcome-eyebrow").textContent=t("LE GUIDE DU CALENDRIER","YOUR ADVENT GUIDE");
 $("welcome-art-caption").textContent=t("DÉCEMBRE","DECEMBER");
 $("welcome-join-kicker").textContent=t("LE DÉFI DE NOËL","THE CHRISTMAS CHALLENGE");
 $("welcome-join-title").textContent=t("Prêt à jouer ?","Ready to play?");
 $("welcome-join-explainer").textContent=t(
   "Choisis un pseudonyme pour enregistrer tes réponses aux QCM et tenter de rejoindre le podium.",
   "Choose a nickname to save your quiz answers and compete for a place on the podium."
 );
 $("welcome-privacy").textContent=t(
   "Un pseudonyme suffit. Une réponse comptabilisée par jour.",
   "All you need is a nickname. Only one answer counts per day."
 );
 $("welcome-bottom-note").textContent=t("24 jours, 24 souvenirs, 24 questions.","24 days, 24 memories, 24 questions.");
 $("welcome-close").setAttribute("aria-label",t("Fermer le tutoriel","Close the introduction"));
 document.querySelector(".welcome-timeline")?.setAttribute("aria-label",t("Fonctionnement du calendrier","How the calendar works"));
 document.querySelector(".welcome-language")?.setAttribute("aria-label",t("Choisir la langue","Choose language"));
 $("welcome-never-show-text").textContent=t("Ne plus afficher ce tutoriel automatiquement",
   "Don't show this introduction automatically again");
 $("welcome-title").textContent=t("Bienvenue au Noël du CSGA !","Welcome to Christmas at CSGA!");
 $("welcome-intro").textContent=t("24 jours de souvenirs, de science et de surprises.","24 days of memories, science and surprises.");
 $("welcome-step-one").textContent=t("Une nouvelle case chaque jour à 9 h","A new door every day at 9 am");
 $("welcome-step-one-body").textContent=t("Du 1er au 24 décembre, une case s’ouvre à 9 h, heure de Paris.","From 1 to 24 December, a new door opens at 9 am Paris time.");
 $("welcome-step-two").textContent=t("Un souvenir et un QCM scientifique","A memory and a science quiz");
 $("welcome-step-two-body").textContent=t("Derrière chaque case : les photos d’un moment partagé au CSGA et une question à choix multiples.","Behind every door: a photo album of life at CSGA and a multiple-choice science question.");
 $("welcome-step-three").textContent=t("Un podium après les 24 jours","A podium after all 24 days");
 $("welcome-step-three-body").textContent=t("Une seule réponse par jour compte. Le classement des trois meilleurs scores sera révélé le 25 décembre à 9 h.","Only your first answer each day counts. The top three scores will be revealed on 25 December at 9 am.");
 $("welcome-nickname-label").textContent=t("Ton pseudonyme pour participer au podium","Your nickname for the leaderboard");
 $("welcome-nickname").placeholder=t("Ex. RenneCurieux","e.g. CuriousReindeer");
 $("welcome-join").textContent=registered?
   t("Continuer avec mon pseudonyme","Continue with my nickname"):
   t("Participer et commencer","Join and start");
 $("welcome-nickname").readOnly=registered;
 $("welcome-skip").textContent=t("Explorer sans participer","Browse without joining");
 $("welcome-open-link").setAttribute("aria-label",t("Revoir le tutoriel","View the tutorial"));
 $("podium-open-link").setAttribute("aria-label",t("Voir le podium des QCM","View the quiz podium"));
 $("podium-title").textContent=t("Le podium de Noël","The Christmas podium");
 $("podium-overline").textContent=t("NOËL AU CSGA · 2026","CHRISTMAS AT CSGA · 2026");
 $("podium-eyebrow").textContent=t("LE CLASSEMENT SCIENTIFIQUE","THE SCIENCE LEADERBOARD");
 $("podium-subtitle").textContent=t("24 journées. 24 questions. Qui aura le plus de bonnes réponses ?",
   "24 days. 24 questions. Who will score the most correct answers?");
 $("podium-foot").textContent=t("Le podium sera dévoilé le 25 décembre à 9 h, heure de Paris.",
   "The podium will be revealed on 25 December at 9 am Paris time.");
 $("podium-close").setAttribute("aria-label",t("Fermer le podium","Close leaderboard"));
 showScore();
}
async function register(){
 if(busy)return;
 if(registered && identity){
   markSeen();tutorial(false);return;
 }
 const nickname=$("welcome-nickname").value.trim();
 if(nickname.length<2||nickname.length>24){
   $("welcome-error").textContent=t("Choisis un pseudonyme de 2 à 24 caractères.","Choose a nickname between 2 and 24 characters.");
   return;
 }
 busy=true;$("welcome-join").disabled=true;
 try{
   const result=await call("/api/quiz/register",{nickname});
   identity={playerId:result.playerId,token:result.token,nickname:result.nickname};
   store();registered=true;scores={};
   markSeen();showScore();renderText();
   $("welcome-error").textContent="";
   tutorial(false);
 }catch(e){$("welcome-error").textContent=e.message}
 finally{busy=false;$("welcome-join").disabled=false;}
}
function markSeen(){
 shown=true;
 // Only an affirmative opt-out persists across visits. The old “seen”
 // preference is intentionally ignored so users can make this choice.
 try{
   if($("welcome-never-show").checked)localStorage.setItem(TUTORIAL_KEY,"yes");
   else localStorage.removeItem(TUTORIAL_KEY);
 }catch{}
}
function saved(day){return scores[String(day)]||null}
async function answer(day,choice){
 if(!registered||!identity){
   tutorial(true);
   throw new Error(t("Choisis un pseudonyme pour enregistrer ta réponse.","Choose a nickname to record your answer."));
 }
 const res=await call("/api/quiz/answer",{...credentials(),day,choice});
 scores=res.answers||scores;showScore(res);
 return res;
}
async function openPodium(){
 const dlg=$("podium-dialog");
 if(!dlg.open)dlg.showModal();
 const area=$("podium-content");area.replaceChildren();
 const loading=document.createElement("p");loading.textContent=t("Chargement du classement…","Loading leaderboard…");area.append(loading);
 try{
   const result=await call("/api/quiz/podium");
   area.replaceChildren();
   if(!result.revealed){
     const notice=document.createElement("p");
     notice.className="podium-countdown";
     notice.textContent=t("Le classement sera dévoilé le 25 décembre 2026 à 9 h (heure de Paris). Continue à répondre aux QCM !",
       "The leaderboard will be revealed on 25 December 2026 at 9 am (Paris time). Keep playing!");
     area.append(notice);return;
   }
   if(!result.podium?.length){
     const empty=document.createElement("p");empty.textContent=t("Aucun score enregistré pour le moment.","No scores have been recorded.");
     area.append(empty);return;
   }
   for(const player of result.podium){
     const card=document.createElement("div");card.className="podium-player";
     const rank=document.createElement("span");rank.className="podium-rank";rank.textContent=["🥇","🥈","🥉"][player.rank-1]||String(player.rank);
     const name=document.createElement("strong");name.textContent=player.nickname;
     const points=document.createElement("span");points.textContent=player.score+" / 24";
     card.append(rank,name,points);area.append(card);
   }
 }catch(e){area.textContent=e.message;}
}
function maybeWelcome(){
 if(shown||!document.body.classList.contains("access-granted"))return;
 shown=true;
 let seen=false;try{seen=localStorage.getItem(TUTORIAL_KEY)==="yes"}catch{}
 $("welcome-never-show").checked=seen;
 if(!seen)tutorial(true);
}
$("welcome-open-link").addEventListener("click",()=>tutorial(true));
$("welcome-close").addEventListener("click",()=>{markSeen();tutorial(false)});
$("welcome-skip").addEventListener("click",()=>{markSeen();tutorial(false)});
$("welcome-dialog").addEventListener("close",markSeen);
$("welcome-dialog").addEventListener("cancel",()=>markSeen());
$("welcome-join").addEventListener("click",register);
$("welcome-nickname").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();void register();}});
$("podium-open-link").addEventListener("click",openPodium);
$("podium-close").addEventListener("click",()=>$("podium-dialog").close());
window.addEventListener("c4c:language",renderText);
window.addEventListener("c4c:unlocked",maybeWelcome);
renderText();
void refreshProfile();
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",maybeWelcome,{once:true});
else maybeWelcome();
window.C4C_PLAYERS={answer,saved,get joined(){return registered},tutorial,openPodium};
})();