import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const scope={window:{}};
vm.runInNewContext(readFileSync("public/import-folders.js","utf8"),scope);
const {parseMetadata,parseDayFromPath,parseFolderFiles}=scope.window.C4C_FOLDER_IMPORT;
const metadata=parseMetadata("# commentaires\nTitre_FR=Noël au labo\nDescription_FR=Première ligne\nDeuxième ligne\n");
assert.equal(metadata.title,"Noël au labo");
assert.equal(metadata.description,"Première ligne\nDeuxième ligne");
assert.equal(parseDayFromPath("Calendar4Christmas_Import/Jour 01/photo.jpg"),1);
assert.equal(parseDayFromPath("Root/Jour24/infos.txt"),24);
assert.equal(parseDayFromPath("Root/Jour25/photo.jpg"),null);
const sample=(name,path,type="image/jpeg")=>({
 name,webkitRelativePath:path,type,size:400,
 text:async()=>"Titre_FR=Jour test\nDescription_FR=Description test\nsur deux lignes"
});
const files=[
 sample("infos.txt","Calendar4Christmas_Import/Jour1/infos.txt","text/plain"),
 sample("photo_10.jpg","Calendar4Christmas_Import/Jour1/photo_10.jpg"),
 sample("photo_2.jpg","Calendar4Christmas_Import/Jour1/photo_2.jpg"),
 sample("1.jpg","Calendar4Christmas_Import/Jour1/1.jpg"),
 sample("infos.txt","Calendar4Christmas_Import/Jour24/infos.txt","text/plain"),
 sample("video.mp4","Calendar4Christmas_Import/Jour24/video.mp4","video/mp4"),
 sample("LISEZ_MOI.txt","Calendar4Christmas_Import/LISEZ_MOI.txt","text/plain")
];
const plan=await parseFolderFiles(files);
assert.equal(plan.errors.length,0);
assert.equal(plan.days.length,2);
assert.equal(plan.fileCount,4);
assert.equal(plan.days[0].files.map(f=>f.name).join(","),"1.jpg,photo_2.jpg,photo_10.jpg");
assert.equal(plan.days[0].day,1);
assert.equal(plan.days[1].day,24);
assert.equal(plan.days[0].title,"Jour test");
assert.equal(plan.days[0].description,"Description test\nsur deux lignes");

const paragraphs=parseMetadata("Titre_FR=Souvenirs\nDescription_FR=Premier paragraphe.\n\nDeuxième paragraphe.\n  Une dernière ligne.\n");
assert.equal(paragraphs.description,"Premier paragraphe.\n\nDeuxième paragraphe.\n  Une dernière ligne.");

assert.equal(plan.warnings.length,0);
const empty=await parseFolderFiles([sample("infos.txt","Root/Jour1/infos.txt","text/plain")]);
assert.equal(empty.days.length,1);
assert.equal(empty.fileCount,0);
const errors=await parseFolderFiles([
 sample("infos.txt","Root/Jour1/infos.txt","text/plain"),
 sample("INFOS.TXT","Root/Jour1/INFOS.TXT","text/plain")
]);
assert.ok(errors.errors.some(e=>e.includes("plusieurs")));
const bad=await parseFolderFiles([
 {...sample("big.jpg","Root/Jour2/big.jpg"),size:30*1024*1024}
]);
assert.ok(bad.errors.some(e=>e.includes("24 Mio")));
const longDescription="Première ligne.\n"+"A".repeat(6500)+"\n\nDernier paragraphe.";
const longPlan=await parseFolderFiles([{
 name:"infos.txt",webkitRelativePath:"Calendar/Jour14/infos.txt",
 type:"text/plain",size:longDescription.length,
 text:async()=>("Titre_FR=Souvenirs\nDescription_FR="+longDescription)
}]);
assert.equal(longPlan.errors.length,0,"Descriptions over 3000 characters must be supported");
assert.equal(longPlan.days[0].description.length,longDescription.length);
assert.ok(longPlan.days[0].description.includes("\n\n"),"Blank lines preserved");
console.log("PASS: Jour1..Jour24 folder detection, editable TXT parsing, file grouping, size and duplicate checks");
