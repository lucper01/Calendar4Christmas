(() => {
"use strict";
/**
 * Parse a browser-selected folder tree into 24 optional daily collections.
 * No network access, file upload, or modification occurs in this parser.
 * It accepts Jour1, Jour 1 and Jour01, nested below any root folder name.
 */
const DAY_RE=/^jour[ _-]*0*([1-9]|1[0-9]|2[0-4])$/i;
const IMAGE_EXT=/\.(jpe?g|png|webp)$/i;
const VIDEO_EXT=/\.mp4$/i;
const MAX_FILE=24*1024*1024;
const ALLOWED=new Set(["image/jpeg","image/png","image/webp","video/mp4"]);
function parseMetadata(text){
  const data={title:null,description:null};
  let active=null;
  for(const line of String(text).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").split("\n")){
    const pair=/^\s*(Titre_FR|Description_FR)\s*=\s*(.*)$/i.exec(line);
    if(pair){
      active=/^titre_fr$/i.test(pair[1])?"title":"description";
      data[active]=pair[2].trim();
      continue;
    }
    if(!active || /^\s*#/.test(line))continue;
    data[active]+="\n"+line;
  }
  // Keep internal paragraph breaks, blank lines and indentation as written.
  // Only remove outer empty lines added by editing the TXT template.
  for(const key of ["title","description"]){
    if(data[key]!=null)data[key]=data[key].replace(/^\n+|\n+$/g,"").trimEnd();
  }
  return data;
}
function parseDayFromPath(path){
 const parts=String(path||"").replace(/\\/g,"/").split("/").filter(Boolean);
 for(let i=0;i<parts.length-1;i++){
   const m=DAY_RE.exec(parts[i]);
   if(m)return Number(m[1]);
 }
 return null;
}
function category(file){
 const name=String(file.name||"");
 const ext=IMAGE_EXT.test(name)?"image":VIDEO_EXT.test(name)?"video":null;
 if(!ext)return null;
 // Browser-reported file.type can be empty for older Windows browsers.
 if(file.type && !ALLOWED.has(file.type))return null;
 if(ext==="video"&&file.type && file.type!=="video/mp4")return null;
 if(ext==="image"&&file.type && !file.type.startsWith("image/"))return null;
 return ext;
}
async function parseFolderFiles(fileList){
 const days=new Map(),warnings=[],errors=[];
 const files=Array.from(fileList||[]);
 for(const file of files){
   const path=file.webkitRelativePath||file.relativePath||file.path||file.name;
   const day=parseDayFromPath(path);
   if(day===null){
     if(!/^(LISEZ_MOI|README)(\.txt|\.md)?$/i.test(file.name||"") &&
       !String(file.name||"").startsWith("."))warnings.push("Ignoré hors dossier JourN : "+path);
     continue;
   }
   if(!days.has(day))days.set(day,{day,files:[],title:null,description:null,metadataSeen:false});
   const entry=days.get(day);
   if(/^infos\.txt$/i.test(file.name)){
     if(entry.metadataSeen){errors.push("Jour"+day+" : plusieurs fichiers infos.txt");continue;}
     entry.metadataSeen=true;
     try{
       const info=parseMetadata(await file.text());
       entry.title=info.title;
       entry.description=info.description;
       if(info.title!==null&&info.title.length>180)errors.push("Jour"+day+" : titre de plus de 180 caractères");
       if(info.description!==null&&info.description.length>3000)errors.push("Jour"+day+" : description de plus de 3000 caractères");
     }catch{errors.push("Jour"+day+" : lecture de infos.txt impossible");}
     continue;
   }
   const type=category(file);
   if(type===null){
     warnings.push("Fichier non pris en charge : "+path);
     continue;
   }
   if(!file.size||file.size>MAX_FILE){errors.push("Fichier vide ou supérieur à 24 Mio : "+path);continue;}
   entry.files.push(file);
 }
 const grouped=[...days.values()].sort((a,b)=>a.day-b.day);
 // Preserve an intuitive gallery ordering (photo2 before photo10).
 for(const entry of grouped)entry.files.sort((a,b)=>{
   const aName=a.name.replace(/\.[^.]+$/,""),bName=b.name.replace(/\.[^.]+$/,"");
   const an=/(?:^|\D)(\d+)(?!.*\d)/.exec(aName);
   const bn=/(?:^|\D)(\d+)(?!.*\d)/.exec(bName);
   if(an&&bn&&Number(an[1])!==Number(bn[1]))return Number(an[1])-Number(bn[1]);
   return a.name.localeCompare(b.name,"fr",{numeric:true,sensitivity:"base"});
 });
 if(!grouped.length)errors.push("Aucun dossier Jour1 à Jour24 trouvé. Sélectionner le dossier parent qui les contient.");
 for(const entry of grouped)if(entry.files.length>50)errors.push("Jour"+entry.day+" : plus de 50 médias (limite par journée).");
 if(files.length>1000)errors.push("Plus de 1 000 fichiers : importer en plusieurs fois.");
 return {days:grouped,warnings,errors,fileCount:grouped.reduce((n,d)=>n+d.files.length,0)};
}
window.C4C_FOLDER_IMPORT={parseMetadata,parseDayFromPath,parseFolderFiles};
})();
