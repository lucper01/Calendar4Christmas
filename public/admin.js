(() => {
"use strict";
const $=id=>document.getElementById(id);
const t=(fr,en)=>window.C4C_I18N?.lang==="en"?en:fr;
const lang=()=>window.C4C_I18N?.lang||"fr";
const loc=(value)=>value?.[lang()]||value?.fr||value?.en||"";
let manifest=null, selectedDay=1, loading=false, dirty=false, busy=false;
let activeMediaId=null, explorerItems=[], savedManifest=null;
let libraryFolder="all", explorerFolder="all";
let pendingImportPlan=null, importPreviewUrls=[];
let participantsCache=[], participantLinkBusy=false;
const control={
 titleFr:$("admin-title-fr"),titleEn:$("admin-title-en"),
 descFr:$("admin-desc-fr"),descEn:$("admin-desc-en"),
 bonus:$("admin-bonus-type"),
 infoTitleFr:$("admin-info-title-fr"),infoTitleEn:$("admin-info-title-en"),
 infoBodyFr:$("admin-info-body-fr"),infoBodyEn:$("admin-info-body-en"),
 questionFr:$("admin-question-fr"),questionEn:$("admin-question-en"),
 optionsFr:$("admin-options-fr"),optionsEn:$("admin-options-en"),
 correct:$("admin-correct"),explainFr:$("admin-explain-fr"),explainEn:$("admin-explain-en")
};
const message=(text,error=false)=>{
 const el=$("admin-message");el.textContent=text;el.classList.toggle("is-error",error);
};
function participantWords(){
 $("admin-participants-open").textContent=t("♟ Participants et scores","♟ Participants & scores");
 $("admin-participants-title").textContent=t("Participants et résultats","Participants and results");
 $("admin-participants-intro").textContent=t("Classement consolidé par personne : une seule réponse par jour, même sur plusieurs appareils.",
  "Consolidated ranking by person: one answer per day, even across devices.");
 $("admin-participants-count-label").textContent=t("Personnes inscrites","Registered people");
 $("admin-participants-active-label").textContent=t("Actifs","Active");
 $("admin-participants-answers-label").textContent=t("Réponses enregistrées","Recorded answers");
 $("admin-participants-search").placeholder=t("Rechercher un pseudonyme…","Search by nickname…");
 $("admin-participants-refresh").textContent=t("Actualiser","Refresh");
 $("admin-participants-export").textContent=t("Exporter CSV","Export CSV");
 $("admin-pt-name").textContent=t("Participant","Participant");
 $("admin-pt-score").textContent=t("Score","Score");
 $("admin-pt-attempts").textContent=t("QCM","Quizzes");
 $("admin-pt-registered").textContent=t("Inscription","Registered");
 $("admin-pt-detail").textContent=t("Détail","Details");
 $("admin-participants-close").setAttribute("aria-label",t("Fermer les participants","Close participants"));
 renderParticipants();
}
function csvSafe(value){
 const text=String(value??"");
 const safe=/^[\s]*[=+@\-]/.test(text)?"'"+text:text;
 return '"'+safe.replaceAll('"','""')+'"';
}
function exportParticipantCsv(){
 const cols=["ID","Pseudo","Autres pseudonymes","Sessions","IDs sessions","Inscription","Dernière réponse","Score","QCM",
   ...Array.from({length:24},(_,i)=>"Jour "+(i+1)+" (réponse/correct/horodatage)")];
 const rows=participantsCache.map(p=>{
   const answers=new Map(p.answers.map(a=>[a.day,a]));
   return [p.id,p.nickname,(p.aliases||[]).filter(n=>n!==p.nickname).join(" | "),p.sessionCount||1,(p.sessionIds||[p.id]).join(" | "),p.registeredAt,p.lastAnswerAt,p.score,p.attempts,
     ...Array.from({length:24},(_,i)=>{
       const a=answers.get(i+1);return a?String.fromCharCode(65+a.choice)+"/"+(a.correct?"1":"0")+"/"+(a.answeredAt||""):"";
     })];
 });
 const csv="\uFEFF"+[cols,...rows].map(row=>row.map(csvSafe).join(";")).join("\r\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download="CSGA_QCM_participants_2026.csv";
 document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
}
function renderParticipantDetail(p){
 const node=$("admin-participants-detail");
 node.hidden=false;node.replaceChildren();
 const title=el("h3","",p.nickname);node.append(title);
 const note=el("p","",t("Identifiant interne : ","Internal ID: ")+p.id);node.append(note);
 const aliases=p.aliases||[p.nickname];
 node.append(el("p","",t("Sessions regroupées : ","Grouped sessions: ")+(p.sessionCount||1)+" · "+aliases.join(" / ")));
 node.append(el("p","",t("Si deux sessions ont répondu le même jour, seule la première réponse est comptée.",
   "If two sessions answered on the same day, only the first answer counts.")));
 const links=el("div","admin-participant-links");
 const label=el("label","",t("Rapprocher avec un autre pseudonyme","Link to another nickname"));
 const select=el("select","");
 select.setAttribute("aria-label",t("Autre pseudonyme","Other nickname"));
 const placeholder=el("option","",t("Choisir un profil…","Choose a profile…"));placeholder.value="";select.append(placeholder);
 const normalize=name=>name.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
 const distance=(a,b)=>{
   a=normalize(a);b=normalize(b);
   if(a.length>=3&&b.length>=3&&(a.includes(b)||b.includes(a)))return 0;
   let d=Array.from({length:b.length+1},(_,i)=>i);
   for(let i=0;i<a.length;i++){
     const next=[i+1];
     for(let j=0;j<b.length;j++)next.push(Math.min(d[j+1]+1,next[j]+1,d[j]+(a[i]===b[j]?0:1)));
     d=next;
   }
   return d[b.length];
 };
 const candidates=participantsCache.filter(q=>q.id!==p.id).sort((a,b)=>
   distance(p.nickname,a.nickname)-distance(p.nickname,b.nickname)||a.nickname.localeCompare(b.nickname));
 for(const q of candidates){
   const option=el("option","",q.nickname+" · "+q.score+"/24");option.value=q.id;select.append(option);
 }
 label.append(select);links.append(label);
 const merge=el("button","admin-quiet-button",t("Regrouper les profils","Merge profiles"));
 merge.type="button";merge.disabled=true;select.onchange=()=>{merge.disabled=!select.value||participantLinkBusy};
 merge.onclick=()=>void saveParticipantLink("merge",p,select.value);
 links.append(merge);
 if(p.manualLink){
   const undo=el("button","admin-quiet-button",t("Annuler le rapprochement manuel","Undo manual merge"));
   undo.type="button";undo.onclick=()=>void saveParticipantLink("undo",p);links.append(undo);
 }
 node.append(links);
 const wrap=el("div","admin-answers-grid");
 const byDay=new Map(p.answers.map(a=>[a.day,a]));
 for(let d=1;d<=24;d++){
   const a=byDay.get(d);
   const cell=el("div","admin-answer-chip"+(a?(a.correct?" is-right":" is-wrong"):""));
   cell.append(el("strong","",t("J","D")+d),el("span","",a?(String.fromCharCode(65+a.choice)+" · "+(a.correct?"✓":"✗")):"—"));
   if(a?.answeredAt)cell.title=new Date(a.answeredAt).toLocaleString(lang()==="fr"?"fr-FR":"en-GB");
   wrap.append(cell);
 }
 node.append(wrap);
}
async function saveParticipantLink(action,p,target){
 if(participantLinkBusy)return;
 const other=participantsCache.find(q=>q.id===target);
 if(action==="merge"&&!other)return;
 const question=action==="merge"
   ?t("Ces deux profils appartiennent-ils à la même personne ? ","Do these profiles belong to the same person? ")+p.nickname+" / "+other.nickname
   :t("Annuler les rapprochements manuels de ce groupe ? Les réponses originales seront conservées.",
      "Undo manual links in this group? Original answers will be preserved.");
 if(!confirm(question))return;
 participantLinkBusy=true;
 try{
   await api("/api/admin/participants/links",{method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({action,source:p.id,target})});
   await loadParticipants();
 }catch(error){$("admin-participants-feedback").textContent=error.message;}
 finally{participantLinkBusy=false;}
}
function renderParticipants(){
 const term=$("admin-participants-search")?.value.trim().toLocaleLowerCase()||"";
 const list=participantsCache.filter(p=>(p.aliases||[p.nickname]).some(name=>name.toLocaleLowerCase().includes(term))||(p.sessionIds||[p.id]).some(id=>id.includes(term)));
 const body=$("admin-participants-rows");body.replaceChildren();
 for(const p of list){
   const row=document.createElement("tr");
   for(const value of [p.nickname+(p.sessionCount>1?" · "+p.sessionCount+" sessions":""),p.score+" / 24",p.attempts,p.registeredAt?
     new Date(p.registeredAt).toLocaleDateString(lang()==="fr"?"fr-FR":"en-GB"):"—"]){
     row.append(el("td","",String(value)));
   }
   const action=document.createElement("td");
   const button=el("button","admin-quiet-button",t("Consulter","View"));
   button.type="button";button.onclick=()=>renderParticipantDetail(p);
   action.append(button);row.append(action);body.append(row);
 }
 if(!list.length){
   const row=document.createElement("tr"),cell=document.createElement("td");
   cell.colSpan=5;cell.textContent=t("Aucun participant à afficher.","No participants to display.");
   row.append(cell);body.append(row);
 }
}
async function loadParticipants(){
 $("admin-participants-feedback").textContent=t("Chargement des profils…","Loading profiles…");
 try{
   const result=await api("/api/admin/participants");
   participantsCache=result.participants||[];
   $("admin-participants-count").textContent=String(result.total);
   $("admin-participants-active").textContent=String(result.active);
   $("admin-participants-answers").textContent=String(result.answers);
   $("admin-participants-feedback").textContent=t("Données actualisées.","Data updated.");
   $("admin-participants-detail").hidden=true;
   renderParticipants();
 }catch(error){
   $("admin-participants-feedback").textContent=error.message;
 }
}
function current(){return manifest.days.find(d=>d.day===selectedDay);}
const mediaById=id=>manifest.mediaLibrary.find(m=>m.id===id);
function markDirty(){dirty=true;$("admin-save").classList.add("has-changes");}
async function api(path,options={}){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",...options});
 let result=null;
 try{result=await response.json();}catch{}
 if(!response.ok){
   const err=new Error(result?.error || t("Une erreur est survenue.","An error occurred."));
   err.status=response.status;
   throw err;
 }
 return result;
}
function guard(demoMissing=true){
 $("admin-locked").hidden=!demoMissing;
 $("admin-workspace").hidden=demoMissing;
 $("admin-save").disabled=demoMissing;
 $("admin-status").disabled=demoMissing;
 $("admin-explore").disabled=demoMissing;
 $("admin-reset-all").disabled=demoMissing;
 if(demoMissing)message(t("Ouvrez le calendrier et activez la démo avec triche avant d'entrer dans l'administration.","Enable demo mode with triche in the calendar before opening administration."),true);
}
function setWords(){
 participantWords();
 $("admin-back").textContent=t("← Calendrier","← Calendar");
 $("admin-heading-title").textContent=t("Un Noël au CSGA, à votre façon.","Your Christmas at CSGA, your way.");
 $("admin-description").textContent=t(
   "Un album et une surprise scientifique pour chaque jour de décembre. Organise tous les souvenirs du CSGA depuis cet espace.",
   "One photo album and one science surprise for each day of December. Organize all CSGA memories here.");
 $("admin-save").textContent=t("Enregistrer les changements","Save changes");
 $("admin-status").textContent=t("Vérifier les fichiers","Check files");
 $("admin-explore").textContent=t("⛶ Galerie plein écran","⛶ Fullscreen gallery");
 $("admin-explore-library").textContent=t("⛶ Ouvrir en grand","⛶ Expand");
 $("admin-reset-all").textContent=t("Reset all · galerie comprise","Reset all · including gallery");
 $("admin-explorer-title").textContent=t("Explorer la médiathèque","Explore media library");
 $("admin-explorer-search").placeholder=t("Rechercher les photos, légendes, numéros…","Search photos, captions, IDs…");
 $("admin-explorer-help").textContent=t("Sélectionne un média pour l'agrandir, l'affecter ou le supprimer.","Select media to preview, assign, or delete.");
 $("admin-lightbox-prev").textContent=t("‹ Précédent","‹ Previous");
 $("admin-lightbox-next").textContent=t("Suivant ›","Next ›");
 $("admin-lightbox-add").textContent=t("+ Affecter au jour","+ Assign to day");
 $("admin-lightbox-delete").textContent=t("Supprimer définitivement","Delete permanently");
 for(const id of ["admin-library-filter","admin-explorer-filter"]){
   const opts=$(id).options;
   for(const [i,fr,en] of [[0,"Tous les médias","All media"],[1,"Photographies","Photos"],[2,"Vidéos","Videos"],[3,"Non affectés","Unassigned"]])opts[i].textContent=t(fr,en);
 }
 $("admin-export-translations").textContent=t("Exporter les textes FR/EN","Export FR/EN texts");
 $("admin-days-heading").textContent=t("Les 24 journées","All 24 days");
 $("admin-days-hint").textContent=t("Les cases peuvent rester vides pendant la préparation. Attention, Reset all efface aussi les fichiers R2.","Days may remain empty while editing. Warning: Reset all also deletes R2 files.");
 $("admin-selected-heading").textContent=t("Photos de cette journée","Photos for this day");
 $("admin-desc-fr-label").textContent=t("Description commune aux photos · Français","One description for all photos · French");
 $("admin-desc-en-label").textContent=t("Description commune aux photos · Anglais","One description for all photos · English");
 $("admin-media-help").textContent=t("Utilisez les flèches pour modifier l'ordre.","Use arrows to reorder photos.");
 $("admin-bonus-heading").textContent=t("Surprise du jour","Daily science bonus");
 $("admin-bonus-kind-label").textContent=t("Type de surprise","Bonus type");
 $("admin-bonus-type").options[0].textContent=t("Surprise scientifique automatique","Automatic science surprise");
 $("admin-bonus-type").options[1].textContent=t("Petite information personnalisée","Custom science fact");
 $("admin-bonus-type").options[2].textContent=t("Quiz personnalisé","Custom quiz");
 $("admin-library-heading").textContent=t("Médiathèque","Media library");
 $("admin-library-hint").textContent=t("Appuyez sur une photo pour l'affecter au jour sélectionné. Un média peut figurer dans plusieurs jours.","Tap a photo to assign it to the selected day. A media item may appear on multiple days.");
 $("admin-upload-label").textContent=t("Ajouter des photos ou vidéos","Add photos or videos");
 $("admin-folder-import-title").textContent=t("Choisir le dossier préparé","Choose your prepared folder");
 $("admin-import-menu").textContent=t("▣ Importer le calendrier","▣ Import calendar");
 $("admin-import-heading").textContent=t("Importer le calendrier","Import calendar");
 $("admin-import-subtitle").textContent=t("Prépare tes 24 journées dans des dossiers Jour1 à Jour24, avec des photos et un fichier infos.txt par jour.","Organize your 24 days in Jour1 to Jour24 folders, including photos and one infos.txt per day.");
 $("admin-import-step1").textContent=t("Sélectionner le dossier","Select the folder");
 $("admin-import-step1-help").textContent=t("Choisis le dossier parent décompressé. Les photos numérotées sont triées automatiquement.","Choose the extracted parent folder. Numbered photos are automatically sorted.");
 $("admin-import-step2").textContent=t("Contrôler les 24 journées","Review all 24 days");
 $("admin-import-step2-help").textContent=t("Vérifie les photos, les titres et les descriptions avant d'importer.","Review photos, titles, and descriptions before importing.");
 $("admin-import-step3").textContent=t("Enregistrer dans la médiathèque","Save to media library");
 $("admin-import-step3-help").textContent=t("L'importation conserve les fichiers R2 existants. Les textes anglais peuvent être revus manuellement depuis l'éditeur.","Importing keeps existing R2 files. English text can be reviewed and edited manually.");
 $("admin-import-cancel").textContent=t("Annuler","Cancel");
 $("admin-import-start").textContent=t("Importer les journées","Import selected days");
 $("admin-folder-import-hint").textContent=t("Sélectionne le dossier contenant Jour1 à Jour24 et leurs infos.txt","Select the folder containing Jour1 to Jour24 and their infos.txt files");
 $("admin-folder-mode-title").textContent=t("Affectation des nouvelles photos","New photo assignments");
 $("admin-folder-mode").options[0].textContent=t("Remplacer les photos des jours importés (sans les supprimer de R2)","Replace photos for imported days (keep old files in R2)");
 $("admin-folder-mode").options[1].textContent=t("Ajouter aux photos des jours existants","Append to existing daily photos");
 $("admin-upload-hint").textContent=t("JPEG, PNG, WebP, MP4 · 24 Mio maximum par fichier","JPEG, PNG, WebP, MP4 · 24 MiB maximum per file");
 $("admin-library-search").placeholder=t("Rechercher un média…","Search media…");
 $("admin-quiz-note").textContent=t("Saisissez 2 à 4 réponses dans chaque langue (une par ligne) et sélectionnez la bonne réponse.","Enter 2 to 4 answers in each language (one per line) and select the correct answer.");
 $("admin-correct-label").textContent=t("Numéro de la bonne réponse","Correct answer number");
 $("admin-locked-title").textContent=t("Accès réservé au mode démo","Demo mode required");
 $("admin-locked-message").textContent=t("Activez le mode démo avec triche depuis le calendrier, puis revenez ici.","Enable demo mode with triche in the calendar, then return here.");
 $("admin-locked-action").textContent=t("Revenir au calendrier","Return to calendar");
 $("admin-days-hint").title=t("Le contenu bonus automatique utilise la bibliothèque des 47 surprises scientifiques.","Automatic bonuses use the 47-science-surprise library.");
 if(manifest){writeForm();renderAll();}
 if(pendingImportPlan)renderImportPreview();
}
function el(tag,className,text){
 const node=document.createElement(tag);if(className)node.className=className;
 if(text!==undefined)node.textContent=text;
 return node;
}
function renderDays(){
 const grid=$("admin-days");grid.replaceChildren();
 for(const day of manifest.days){
   const button=el("button","admin-day"+(day.day===selectedDay?" is-active":""),
     String(day.day).padStart(2,"0"));
   button.type="button";button.title=loc(day.title);
   button.setAttribute("aria-pressed",String(day.day===selectedDay));
   button.append(el("small","",day.media.length+" 📷"));
   button.onclick=()=>{writeForm();selectedDay=day.day;renderAll()};
   button.ondragover=e=>e.preventDefault();
   button.ondrop=e=>{
     e.preventDefault();
     const id=e.dataTransfer?.getData("text/plain");
     if(!mediaById(id))return;
     writeForm();
     if(!day.media.includes(id)){day.media.push(id);markDirty()}
     selectedDay=day.day;renderAll();
   };
   grid.append(button);
 }
 $("admin-day-total").textContent=manifest.days.length+"/24";
}
function mediaThumb(item){
 const media=item.type==="video"?el("video","admin-thumb"):el("img","admin-thumb");
 media.src="/api/media/"+encodeURIComponent(item.id);
 if(item.type==="video"){media.muted=true;media.preload="metadata";media.playsInline=true;}
 else {media.loading="lazy";media.alt=item.original||item.id;}
 return media;
}
function renderSelected(){
 const day=current(),grid=$("admin-selected-media");grid.replaceChildren();
 $("admin-day-heading").textContent=t("Jour ","Day ")+String(day.day).padStart(2,"0");
 $("admin-current-count").textContent=day.media.length+t(" média"," media");
 if(!day.media.length)grid.append(el("p","admin-empty",t("Aucune photo pour ce jour. Ajoutez-en une depuis la médiathèque.","No photos assigned. Add one from the media library.")));
 day.media.forEach((id,index)=>{
   const item=mediaById(id);if(!item)return;
   const card=el("div","admin-assigned");
   card.append(mediaThumb(item),el("span","admin-media-name",item.original||item.filename));
   const controls=el("div","admin-mini-actions");
   for(const [symbol,label,dir] of [["↑","Up",-1],["↓","Down",1]]){
     const button=el("button","",symbol);button.type="button";
     button.title=t(dir<0?"Monter":"Descendre",label);
     button.disabled=index+dir<0||index+dir>=day.media.length;
     button.onclick=()=>{
       writeForm();const a=day.media[index];day.media[index]=day.media[index+dir];day.media[index+dir]=a;markDirty();renderAll();
     };controls.append(button);
   }
   const remove=el("button","is-remove","×");
   remove.type="button";remove.title=t("Retirer de ce jour","Remove from day");
   remove.onclick=()=>{writeForm();day.media.splice(index,1);markDirty();renderAll()};
   controls.append(remove);card.append(controls);
   grid.append(card);
 });
}
function assignedDays(id){return manifest.days.filter(d=>d.media.includes(id)).map(d=>d.day);}
function folderLabel(key){
 if(key==="all")return t("Tous les dossiers","All folders");
 if(key==="unassigned")return t("Non affectés","Unassigned");
 const day=Number(key.slice(3));
 return t("Jour ","Day ")+day;
}
function folderItems(key,items){
 if(key==="all")return items;
 if(key==="unassigned")return items.filter(item=>assignedDays(item.id).length===0);
 const day=Number(key.slice(3));
 return items.filter(item=>manifest.days.some(d=>d.day===day&&d.media.includes(item.id)));
}
function folderSections(items,chosen){
 if(chosen!=="all")return [{name:folderLabel(chosen),items:folderItems(chosen,items)}];
 const groups=manifest.days.map(day=>({
   name:t("Jour ","Day ")+day.day,items:items.filter(m=>day.media.includes(m.id))
 }));
 groups.push({name:t("Non affectés","Unassigned"),items:items.filter(m=>assignedDays(m.id).length===0)});
 return groups;
}
function renderFolderNavigation(id,active,isExplorer){
 const container=$(id);container.replaceChildren();
 const keys=["all",...manifest.days.map(x=>"day"+x.day),"unassigned"];
 for(const key of keys){
   const count=folderItems(key,manifest.mediaLibrary).length;
   const button=el("button","admin-folder-chip"+(key===active?" is-current":""),folderLabel(key));
   button.type="button";
   button.setAttribute("aria-pressed",String(key===active));
   button.append(el("small","",String(count)));
   button.onclick=()=>{
     if(isExplorer){explorerFolder=key;renderExplorer();}
     else{libraryFolder=key;renderLibrary();}
   };
   container.append(button);
 }
}
function filteredMedia(term="",filter="all"){
 const needle=term.trim().toLowerCase();
 return manifest.mediaLibrary.filter(m=>{
   const description=[m.id,m.original,m.filename,m.caption?.fr,m.caption?.en].join(" ").toLowerCase();
   return (!needle||description.includes(needle))&&
     (filter==="all"||(filter==="unassigned"?assignedDays(m.id).length===0:m.type===filter));
 });
}
function fullPreview(item){
 const node=mediaThumb(item);node.className="admin-full-media";
 if(item.type==="video"){node.controls=true;node.preload="metadata";node.muted=false;}
 else node.loading="eager";
 return node;
}
function openExplorer(){
 if(!manifest)return;
 writeForm();
 renderExplorer();
 $("admin-explorer").showModal();
}
function renderExplorer(){
 if(!manifest)return;
 const matching=filteredMedia($("admin-explorer-search").value,$("admin-explorer-filter").value);
 const sections=folderSections(matching,explorerFolder);
 const items=folderItems(explorerFolder,matching);
 explorerItems=[...new Set(items.map(m=>m.id))];
 renderFolderNavigation("admin-explorer-folder-nav",explorerFolder,true);
 $("admin-explorer-counter").textContent=items.length+" / "+manifest.mediaLibrary.length+" "+t("médias","media");
 const grid=$("admin-explorer-grid");grid.replaceChildren();
 for(const section of sections){
   const heading=el("div","admin-gallery-section-heading");
   heading.append(el("strong","",section.name),el("small","",section.items.length+" "+t("médias","media")));
   grid.append(heading);
   if(!section.items.length){
     grid.append(el("p","admin-empty admin-section-empty",t("Dossier vide","Empty folder")));
     continue;
   }
   for(const item of section.items){
     const card=el("button","admin-explorer-card");card.type="button";
     const photo=mediaThumb(item);photo.className="admin-explorer-thumb";
     card.append(photo,el("strong","",item.original||item.filename||item.id),
       el("small","",item.id+" · "+(assignedDays(item.id).length?
         t("Jours ","Days ")+assignedDays(item.id).join(", "):t("Non affecté","Unassigned"))));
     card.onclick=()=>openLightbox(item.id);grid.append(card);
   }
 }
}
function refreshLightbox(id){
 const item=mediaById(id);if(!item)return;
 activeMediaId=id;
 $("admin-lightbox-stage").replaceChildren(fullPreview(item));
 $("admin-lightbox-name").textContent=item.original||item.filename||id;
 $("admin-lightbox-usage").textContent=id+" · "+(assignedDays(id).length?
   t("Jours ","Days ")+assignedDays(id).join(", "):t("Non affecté","Unassigned"));
 $("admin-lightbox-add").disabled=current().media.includes(id);
 $("admin-lightbox-add").textContent=current().media.includes(id)?
   t("Déjà affecté","Already assigned"):t("+ Affecter au jour ","+ Assign to day ")+selectedDay;
}
function openLightbox(id){
 refreshLightbox(id);
 if(!$("admin-lightbox").open)$("admin-lightbox").showModal();
}
function stepLightbox(delta){
 const list=explorerItems.length?explorerItems:manifest.mediaLibrary.map(m=>m.id);
 const pos=list.indexOf(activeMediaId);
 if(pos>=0&&list.length)refreshLightbox(list[(pos+delta+list.length)%list.length]);
}
async function deleteMedia(id){
 const item=mediaById(id);if(!item||busy)return;
 if(dirty){message(t("Enregistre les changements avant de supprimer un média.","Save pending changes before deleting media."),true);return;}
 const usage=assignedDays(id);
 const title=item.original||item.filename||id;
 if(!window.confirm(t("Supprimer définitivement « "+title+" » de R2 et de tous les jours"+(usage.length?" ("+usage.join(", ")+")":"")+" ?",
 "Permanently delete “"+title+"” from R2 and all days"+(usage.length?" ("+usage.join(", ")+")":"")+"?")))return;
 const typed=window.prompt(t("Confirme en saisissant ","Confirm by typing ")+id);
 if(typed!==id)return;
 busy=true;
 try{
   const result=await api("/api/admin/media/"+encodeURIComponent(id),{
     method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:id})
   });
   manifest=(await api("/api/admin/calendar")).manifest;
   if($("admin-lightbox").open)$("admin-lightbox").close();
   renderAll();renderExplorer();
   message(result.deletedFromStorage?t("Média supprimé de R2 et des journées.","Media deleted from R2 and days."):
     result.warning,!result.deletedFromStorage);
 }catch(e){message(e.message,true);window.alert(e.message);}
 finally{busy=false;}
}
async function resetAll(){
 if(!manifest||busy)return;
 const warning=t(
  "ATTENTION : Reset all supprimera définitivement toutes les photos et vidéos de R2, la médiathèque et les contenus des 24 jours. Cette opération est irréversible. Continuer ?",
  "WARNING: Reset all will permanently delete every photo and video in R2, the media library and the content of all 24 days. This cannot be undone. Continue?"
 );
 if(!window.confirm(warning))return;
 const phrase="SUPPRIMER TOUT";
 const typed=window.prompt(t(
  "Dernière confirmation : saisis SUPPRIMER TOUT pour effacer définitivement la galerie et les 24 jours.",
  "Final confirmation: type SUPPRIMER TOUT to permanently erase the gallery and all 24 days."
 ));
 if(typed!==phrase)return;
 busy=true;$("admin-reset-all").disabled=true;
 try{
   const response=await api("/api/admin/reset-all",{
     method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({confirm:phrase,deleteMedia:true})
   });
   manifest=(await api("/api/admin/calendar")).manifest;
   savedManifest=structuredClone(manifest);
   dirty=false;$("admin-save").classList.remove("has-changes");
   $("admin-library-search").value="";
   $("admin-explorer-search").value="";
   if($("admin-lightbox").open)$("admin-lightbox").close();
   renderAll();renderExplorer();
   if(response.cleanupIncomplete){
     message(response.error||t("Des fichiers R2 n'ont pas pu être supprimés. Relance Reset all.","Some R2 files could not be removed. Run Reset all again."),true);
   }else{
     message(t("Reset all terminé : les 24 jours et la galerie R2 sont vides. "+response.deletedFromStorage+" fichiers supprimés.",
       "Reset all completed: all 24 days and the R2 gallery are empty. "+response.deletedFromStorage+" files deleted."));
   }
 }catch(e){message(t("Reset all a échoué : ","Reset all failed: ")+e.message,true);
   window.alert(t("La remise à zéro n'a pas pu être confirmée. ","Reset could not be confirmed. ")+e.message);
 }finally{busy=false;$("admin-reset-all").disabled=false;}
}
function renderLibrary(){
 const grid=$("admin-library-grid"),term=$("admin-library-search").value.trim().toLowerCase();
 const filter=$("admin-library-filter").value;
 grid.replaceChildren();
 const items=filteredMedia(term,filter);
 const sections=folderSections(items,libraryFolder);
 renderFolderNavigation("admin-folder-navigation",libraryFolder,false);
 $("admin-library-total").textContent=manifest.mediaLibrary.length+t(" médias"," media");
 for(const section of sections){
   const heading=el("div","admin-gallery-section-heading");
   heading.append(el("strong","",section.name),el("small","",section.items.length+" "+t("médias","media")));
   grid.append(heading);
   if(!section.items.length){grid.append(el("p","admin-empty admin-section-empty",t("Dossier vide","Empty folder")));continue;}
   for(const item of section.items){
     const assigned=current().media.includes(item.id);
     const card=el("button","admin-library-item"+(assigned?" is-assigned":""));
     card.type="button";card.title=(item.original||item.filename)+t(" · Appuyer pour affecter"," · Tap to assign");
     card.draggable=true;
     card.ondragstart=e=>e.dataTransfer?.setData("text/plain",item.id);
     card.append(mediaThumb(item),el("small","",item.id+(assigned?" ✓":"")));
     card.onclick=()=>{
       writeForm();
       const list=current().media;
       if(list.includes(item.id))list.splice(list.indexOf(item.id),1);
       else list.push(item.id);
       markDirty();renderAll();
     };
     card.addEventListener("contextmenu",e=>{e.preventDefault();openLightbox(item.id);});
     grid.append(card);
   }
 }
}
function renderForm(){
 const day=current(),bonus=day.bonus&&["quiz","info"].includes(day.bonus.type)?day.bonus:{type:"surprise"};
 control.titleFr.value=day.title.fr;control.titleEn.value=day.title.en;
 control.descFr.value=day.description.fr;control.descEn.value=day.description.en;
 control.bonus.value=bonus.type;
 control.infoTitleFr.value=bonus.title?.fr||"";
 control.infoTitleEn.value=bonus.title?.en||"";
 control.infoBodyFr.value=bonus.body?.fr||"";
 control.infoBodyEn.value=bonus.body?.en||"";
 control.questionFr.value=bonus.question?.fr||"";
 control.questionEn.value=bonus.question?.en||"";
 control.optionsFr.value=(bonus.options?.fr||[]).join("\n");
 control.optionsEn.value=(bonus.options?.en||[]).join("\n");
 control.correct.value=String(bonus.correctIndex||0);
 control.explainFr.value=bonus.explanation?.fr||"";
 control.explainEn.value=bonus.explanation?.en||"";
 showBonusForm();
}
function showBonusForm(){
 const value=control.bonus.value;
 $("admin-info-fields").hidden=value!=="info";
 $("admin-quiz-fields").hidden=value!=="quiz";
}
function lines(value){return value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);}
function writeForm(){
 if(!manifest)return;
 const day=current();
 day.title={fr:control.titleFr.value,en:control.titleEn.value};
 day.description={fr:control.descFr.value,en:control.descEn.value};
 const type=control.bonus.value;
 if(type==="surprise")day.bonus={type};
 if(type==="info")day.bonus={type,title:{fr:control.infoTitleFr.value,en:control.infoTitleEn.value},
    body:{fr:control.infoBodyFr.value,en:control.infoBodyEn.value}};
 if(type==="quiz")day.bonus={type,question:{fr:control.questionFr.value,en:control.questionEn.value},
   options:{fr:lines(control.optionsFr.value),en:lines(control.optionsEn.value)},
   correctIndex:Number(control.correct.value),
   explanation:{fr:control.explainFr.value,en:control.explainEn.value}};
}
function renderAll(){
 if(!manifest)return;
 renderDays();renderSelected();renderForm();renderLibrary();
}
async function load(){
 try{
   const session=await api("/api/demo");
   if(session.demo!==true){guard(true);return;}
   const result=await api("/api/admin/calendar");
   manifest=result.manifest;
   savedManifest=structuredClone(manifest);
   guard(false);renderAll();
   message(t("Le calendrier est prêt à être personnalisé.","Calendar ready to edit."));
 }catch(error){guard(true);message(error.message,true)}
}
function exportTranslationTexts(){
 if(!manifest)return;
 writeForm();
 const exportData={
  version:1,year:manifest.year,
  note:"Editorial translations. Keep day numbers and scientific meaning unchanged.",
  days:manifest.days.map(d=>({
   day:d.day,title:d.title,description:d.description,bonus:d.bonus
  }))
 };
 const data=new Blob([JSON.stringify(exportData,null,2)],{type:"application/json;charset=utf-8"});
 const url=URL.createObjectURL(data);
 const link=document.createElement("a");
 link.href=url;link.download="Calendar4Christmas_traductions_FR_EN.json";
 document.body.append(link);link.click();link.remove();
 URL.revokeObjectURL(url);
 message(t("Textes exportés pour relecture et traduction manuelle.","Texts exported for editorial review."));
}
async function importReviewedTranslations(file){
 if(!manifest||busy||!file)return;
 if(dirty){message(t("Enregistre tes modifications avant d'importer des corrections.","Save your edits before importing corrections."),true);return;}
 try{
  if(file.size>4*1024*1024)throw Error(t("Fichier trop volumineux.","File is too large."));
  const data=JSON.parse(await file.text());
  if(data.year!==manifest.year||!Array.isArray(data.days)||data.days.length!==24)
    throw Error(t("Le fichier doit contenir les 24 journées de 2026.","File must contain all 24 days of 2026."));
  const byDay=new Map(data.days.map(x=>[x.day,x]));
  if(byDay.size!==24)throw Error(t("Numéros de journées invalides.","Invalid day numbers."));
  let changed=0;
  const updates=[];
  for(const day of manifest.days){
   const reviewed=byDay.get(day.day);
   if(!reviewed||!reviewed.title||!reviewed.description)throw Error("Jour "+day.day+" : texte manquant.");
   for(const field of ["title","description"]){
    for(const lang of ["fr","en"]){
     const value=reviewed[field]?.[lang];
     if(typeof value!=="string")throw Error("Jour "+day.day+" : "+field+"."+lang+" manquant");
     if(value!==day[field]?.[lang])updates.push({day,field,lang,value});
    }
   }
   if(reviewed.bonus?.type===day.bonus?.type && ["quiz","info"].includes(day.bonus?.type)){
    const fields=day.bonus.type==="quiz"?["question","explanation"]:["title","body"];
    for(const field of fields)for(const lang of ["fr","en"]){
     const value=reviewed.bonus[field]?.[lang];
     if(typeof value!=="string")continue;
     if(value!==day.bonus[field]?.[lang])updates.push({day,bonus:true,field,lang,value});
    }
   }
  }
  if(!updates.length){message(t("Aucune différence détectée.","No changes detected."));return;}
  if(!confirm(t("Appliquer ","Apply ")+updates.length+t(" corrections aux textes des 24 jours ? Les photos ne seront pas modifiées."," text corrections to the 24 days? Photos will not be changed.")))return;
  for(const u of updates){
   const target=u.bonus?u.day.bonus:u.day;
   target[u.field][u.lang]=u.value;
   changed++;
  }
  selectedDay=1;
  markDirty();renderAll();
  message(t("Corrections chargées : ","Corrections loaded: ")+changed+t(". Clique sur Enregistrer les changements pour les publier.",". Click Save changes to publish."));
 }catch(e){message(t("Import impossible : ","Import failed: ")+e.message,true);}
}
async function save(){
 if(!manifest||busy)return;
 writeForm();
 busy=true;$("admin-save").disabled=true;
 try{

   const result=await api("/api/admin/calendar",{
     method:"PUT",headers:{"Content-Type":"application/json"},
     body:JSON.stringify(manifest)
   });
   savedManifest=structuredClone(manifest);
   dirty=false;$("admin-save").classList.remove("has-changes");
   renderAll();
   message(t("Les 24 journées ont été enregistrées sur Cloudflare R2.","All 24 days have been saved to Cloudflare R2."));
 }catch(error){message(error.message,true)}
 finally{busy=false;$("admin-save").disabled=false}
}
function fileMime(file){
 const type=(file.type||"").toLowerCase();
 if(["image/jpeg","image/png","image/webp","video/mp4"].includes(type))return type;
 const n=file.name.toLowerCase();
 if(/\.jpe?g$/.test(n))return "image/jpeg";
 if(/\.png$/.test(n))return "image/png";
 if(/\.webp$/.test(n))return "image/webp";
 if(/\.mp4$/.test(n))return "video/mp4";
 return "application/octet-stream";
}
function folderProgress(text,error=false){
 const node=$("admin-folder-progress");
 node.textContent=text;node.classList.toggle("is-error",error);
}
function countImportable(plan){
 return plan.days.filter(d=>d.files.length>0||Boolean(d.title?.trim())||Boolean(d.description?.trim())).length;
}
function renderImportPreview(){
 for(const url of importPreviewUrls)URL.revokeObjectURL(url);
 importPreviewUrls=[];
 const plan=pendingImportPlan,grid=$("admin-import-preview");
 grid.replaceChildren();
 $("admin-import-start").disabled=!plan||plan.errors.length>0||countImportable(plan)===0||busy||dirty;
 if(!plan){$("admin-import-summary").textContent=t("Sélectionne un dossier pour afficher l'aperçu.","Choose a folder to preview its contents.");return;}
 const issues=[...plan.errors,...plan.warnings];
 $("admin-import-summary").textContent=t("Dossiers détectés : ","Folders detected: ")+plan.days.length+
   " / 24 · "+plan.fileCount+t(" média(s) · "," media · ")+
   countImportable(plan)+t(" journée(s) à actualiser."," day(s) to update.")+
   (issues.length?" · "+issues.length+t(" avertissement(s)"," issue(s)"):"");
 if(issues.length){
   const warnings=el("div","admin-import-issues");
   for(const warning of issues)warnings.append(el("p","",warning));
   grid.append(warnings);
 }
 const byDay=new Map(plan.days.map(day=>[day.day,day]));
 for(let day=1;day<=24;day++){
   const info=byDay.get(day);
   const card=el("article","admin-import-day"+(info&&(info.files.length||info.title?.trim()||info.description?.trim())?" is-ready":" is-empty"));
   const heading=el("div","admin-import-day-heading");
   heading.append(el("strong","",t("Jour ","Day ")+String(day).padStart(2,"0")),
     el("span","",String(info?.files.length||0)+" "+t("média(s)","media")));
   card.append(heading);
   if(info?.title?.trim())card.append(el("h4","",info.title));
   if(info?.description?.trim())card.append(el("p","admin-import-day-desc",info.description));
   if(info?.files.length){
     const thumbs=el("div","admin-import-thumbnails");
     for(const file of info.files.slice(0,4)){
       if(!file.type?.startsWith("image/")&&!/\\.(jpg|jpeg|png|webp)$/i.test(file.name))continue;
       const thumb=el("img","admin-import-thumb");
       const url=URL.createObjectURL(file);
       importPreviewUrls.push(url);
       thumb.src=url;thumb.alt=file.name;thumb.loading="lazy";
       thumbs.append(thumb);
     }
     if(thumbs.childElementCount)card.append(thumbs);
     const names=el("p","admin-import-filenames",info.files.map(f=>f.name).join("  ·  "));
     card.append(names);
   }else if(!info?.title?.trim()&&!info?.description?.trim()){
     card.append(el("p","admin-import-empty-text",t("Aucun changement prévu","No changes planned")));
   }
   grid.append(card);
 }
}
async function previewDayFolders(files){
 if(busy)return;
 pendingImportPlan=null;
 $("admin-import-start").disabled=true;
 folderProgress(t("Analyse des dossiers en cours…","Inspecting folder contents…"));
 try{
   const parser=window.C4C_FOLDER_IMPORT;
   if(!parser||typeof parser.parseFolderFiles!=="function"){
     throw new Error(t(
       "Le module d'importation n'a pas été chargé. Recharge la page (Ctrl + F5). Si le problème persiste, le Worker Cloudflare doit être redéployé.",
       "The folder import module did not load. Refresh the page (Ctrl + F5). If this persists, the Cloudflare Worker must be redeployed."
     ));
   }
   pendingImportPlan=await parser.parseFolderFiles(files);
   folderProgress(pendingImportPlan.errors.length?
     t("Certains fichiers doivent être corrigés avant l'importation.","Some files need fixing before import."):
     t("Aperçu prêt. Vérifie les journées ci-dessous.","Preview ready. Review days below."),
     pendingImportPlan.errors.length>0);
 }catch(error){folderProgress(error.message,true);}
 renderImportPreview();
}
async function importDayFolders(plan){
 if(busy||!manifest)return;
 const input=$("admin-folder-input");
 try{
   if(dirty){
     folderProgress(t("Enregistre d'abord les modifications en cours avant d'importer le dossier.",
       "Save existing changes before importing a folder."),true);
     return;
   }
   if(!plan||plan.errors.length){
     folderProgress(plan.errors.join(" ; "),true);
     return;
   }
   const activeDays=plan.days.filter(d=>d.files.length>0||
     Boolean(d.title?.trim())||Boolean(d.description?.trim()));
   if(!activeDays.length){
     folderProgress(t("Ce dossier ne contient pas encore de photos ou de descriptions remplies. Aucun changement effectué.",
       "No photos or completed descriptions were found. Nothing was changed."),true);
     return;
   }
   const mode=$("admin-folder-mode").value;
   for(const d of activeDays){
     const existing=manifest.days.find(x=>x.day===d.day);
     if(mode==="append"&&existing.media.length+d.files.length>50){
       folderProgress(t("Jour ","Day ")+d.day+": "+t("plus de 50 médias après ajout.","more than 50 media files after append."),true);
       return;
     }
   }
   const warning=plan.warnings.length?(" "+plan.warnings.length+
     t(" fichier(s) ignoré(s)."," file(s) ignored.")):"";
   const summary=t("Importer ","Import ")+plan.fileCount+t(" média(s) réparti(s) sur "," media across ")+
     activeDays.length+t(" jour(s), et compléter les descriptions françaises ?",
       " day(s), and fill French titles and descriptions?")+
     "\n"+(mode==="replace"?
       t("Les photos des jours concernés seront remplacées dans le calendrier, mais resteront dans R2.",
         "Existing day assignments will be replaced, but previous R2 files will remain."):
       t("Les photos seront ajoutées aux jours existants.","Photos will be appended to existing days."))+warning;
   if(!window.confirm(summary))return;
   busy=true;input.disabled=true;
   $("admin-import-start").disabled=true;
   $("admin-import-close").disabled=true;
   $("admin-import-cancel").disabled=true;
   $("admin-save").disabled=true;
   const uploaded=new Map(activeDays.map(d=>[d.day,[]]));
   let done=0;
   const total=activeDays.reduce((sum,d)=>sum+d.files.length,0);
   let uploadError=null;
   for(const day of activeDays){
     for(const file of day.files){
       try{
         folderProgress(t("Importation des médias","Uploading media")+" "+(++done)+"/"+total+
           " · "+t("Jour ","Day ")+day.day+" · "+file.name);
         const result=await api("/api/admin/media",{
           method:"POST",
           headers:{"Content-Type":fileMime(file),"X-Filename":encodeURIComponent(file.name)},
           body:file
         });
         uploaded.get(day.day).push(result.media.id);
       }catch(e){uploadError=t("Échec pour ","Upload failed for ")+file.name+" : "+e.message;break;}
     }
     if(uploadError)break;
   }
   // Always synchronize with the server after uploads, which alter calendar.json
   // one file at a time. Never save an out-of-date mediaLibrary over the new one.
   const latest=(await api("/api/admin/calendar")).manifest;
   manifest=latest;savedManifest=structuredClone(latest);
   if(uploadError){
     renderAll();
     folderProgress(uploadError+" "+t(
       "Les fichiers déjà envoyés sont conservés dans la médiathèque sans être affectés. Vérifie avant de réessayer.",
       "Already uploaded files remain in the media library without day assignments. Check before retrying."),true);
     return;
   }
   for(const d of activeDays){
     const day=manifest.days.find(x=>x.day===d.day);
     const ids=uploaded.get(d.day);
     if(ids.length){
       day.media=mode==="replace"?ids:[...new Set([...day.media,...ids])];
     }
     if(d.title?.trim())day.title.fr=d.title.trim();
     if(d.description?.trim())day.description.fr=d.description.trim();
   }
   selectedDay=activeDays[0].day;
   libraryFolder="day"+selectedDay;
   explorerFolder="day"+selectedDay;
   dirty=true;$("admin-save").classList.add("has-changes");

   await api("/api/admin/calendar",{
     method:"PUT",headers:{"Content-Type":"application/json"},
     body:JSON.stringify(manifest)
   });
   savedManifest=structuredClone(manifest);
   dirty=false;$("admin-save").classList.remove("has-changes");
   renderAll();renderExplorer();
   folderProgress(t("Importation terminée : ","Import completed: ")+
     total+t(" média(s), "," media, ")+activeDays.length+t(" journée(s) actualisée(s).",
       " day(s) updated."));
   pendingImportPlan=null;
   $("admin-import-dialog").close();
 }catch(e){
   folderProgress(t("Erreur pendant l'importation : ","Import error: ")+e.message+
     (dirty?t(" Les changements préparés sont encore affichés, enregistre-les avant de recharger.",
       " Prepared changes remain visible; save them before reloading."):""),true);
   if(manifest)renderAll();
 }finally{
   busy=false;input.disabled=false;
   $("admin-import-close").disabled=false;
   $("admin-import-cancel").disabled=false;
   $("admin-save").disabled=false;
   input.value="";
   renderImportPreview();
 }
}
async function upload(files){
 if(!manifest||busy)return;
 writeForm();
 busy=true;$("admin-upload-input").disabled=true;
 const errors=[];
 let done=0;
 for(const file of files){
   if(file.size>24*1024*1024||file.size===0){errors.push(file.name+" : "+t("fichier trop volumineux","file too large"));continue;}
   try{
     message(t("Importation","Uploading")+" "+file.name+" ("+(done+1)+"/"+files.length+")");
     const result=await api("/api/admin/media",{
       method:"POST",headers:{"Content-Type":file.type||"application/octet-stream",
         "X-Filename":encodeURIComponent(file.name)},
       body:file
     });
     manifest.mediaLibrary.push(result.media);
     done++;
   }catch(err){errors.push(file.name+": "+err.message)}
 }
 busy=false;$("admin-upload-input").disabled=false;
 $("admin-upload-input").value="";
 renderAll();
 message(done+t(" fichier(s) importé(s). "," file(s) uploaded. ")+(errors.length?errors.join(" ; "):t("Sélectionnez un jour pour les affecter.","Assign them to a day.")),Boolean(errors.length));
}
async function status(){
 try{
   const result=await api("/api/admin/status");
   message(result.present+"/"+result.total+t(" fichiers présents dans R2."," files available in R2.")+
     (result.missing.length?t(" Manquants : "," Missing: ")+result.missing.join(", "):""));
 }catch(e){message(e.message,true)}
}
$("admin-explore").onclick=openExplorer;
$("admin-explore-library").onclick=openExplorer;
$("admin-explorer-close").onclick=()=>$("admin-explorer").close();
$("admin-lightbox-close").onclick=()=>$("admin-lightbox").close();
$("admin-lightbox-prev").onclick=()=>stepLightbox(-1);
$("admin-lightbox-next").onclick=()=>stepLightbox(1);
$("admin-lightbox-add").onclick=()=>{
 const id=activeMediaId;if(!mediaById(id))return;
 writeForm();if(!current().media.includes(id)){current().media.push(id);markDirty();renderAll();renderExplorer();}
 refreshLightbox(id);
};
$("admin-lightbox-delete").onclick=()=>deleteMedia(activeMediaId);
$("admin-reset-all").onclick=resetAll;
$("admin-export-translations").onclick=exportTranslationTexts;
$("admin-import-translations").addEventListener("change",event=>{const file=event.target.files[0];if(file)void importReviewedTranslations(file);event.target.value="";});
$("admin-explorer-search").addEventListener("input",renderExplorer);
$("admin-explorer-filter").addEventListener("change",renderExplorer);
$("admin-library-filter").addEventListener("change",renderLibrary);
$("admin-save").onclick=save;
$("admin-participants-open").onclick=()=>{
 $("admin-participants-dialog").showModal();
 void loadParticipants();
};
$("admin-participants-close").onclick=()=>$("admin-participants-dialog").close();
$("admin-participants-refresh").onclick=()=>void loadParticipants();
$("admin-participants-export").onclick=exportParticipantCsv;
$("admin-participants-search").addEventListener("input",renderParticipants);

$("admin-status").onclick=status;
$("admin-library-search").addEventListener("input",()=>manifest&&renderLibrary());
$("admin-upload-input").addEventListener("change",event=>upload([...event.target.files]));
$("admin-folder-input").addEventListener("change",event=>previewDayFolders([...event.target.files]));
$("admin-import-menu").onclick=()=>{
 if(!manifest)return;
 writeForm();
 $("admin-import-dialog").showModal();
 renderImportPreview();
};
$("admin-import-close").onclick=()=>{if(!busy)$("admin-import-dialog").close();};
$("admin-import-cancel").onclick=()=>{if(!busy)$("admin-import-dialog").close();};
$("admin-import-start").onclick=()=>{if(pendingImportPlan&&!busy)void importDayFolders(pendingImportPlan);};
$("admin-import-dialog").addEventListener("cancel",event=>{if(busy)event.preventDefault();});
$("admin-import-dialog").addEventListener("close",()=>{
 for(const url of importPreviewUrls)URL.revokeObjectURL(url);
 importPreviewUrls=[];
});
$("admin-folder-mode").addEventListener("change",renderImportPreview);
control.bonus.addEventListener("change",()=>{showBonusForm();markDirty()});
Object.values(control).forEach(field=>{
 if(field!==control.bonus)field.addEventListener("input",markDirty);
});
window.addEventListener("beforeunload",event=>{
 if(dirty){event.preventDefault();event.returnValue="";}
});
window.addEventListener("c4c:language",setWords);
setWords();void load();
})();