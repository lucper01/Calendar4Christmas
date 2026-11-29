(() => {
  "use strict";
  const t=(key,vars)=>window.C4C_I18N?.t(key,vars)||key;
  let days=new Map(), currentAlbum=null, currentSlide=0, initialized=false, demo=false;
  const $=id=>document.getElementById(id);
  function localized(value) {
    if(typeof value==="string")return value;
    if(!value || typeof value!=="object")return "";
    const lang=window.C4C_I18N?.lang || "fr";
    return value[lang] || value.fr || value.en || "";
  }
  async function api(url) {
    const response=await fetch(url,{credentials:"same-origin",cache:"no-store"});
    if(!response.ok)throw Error("HTTP "+response.status);
    return response.json();
  }
  async function init(){
    // The existing invitation gate remains client-side; Cloudflare Access protects the whole domain.
    try {
      const data=await api("/api/calendar");
      days=new Map((data.days || []).map(item=>[item.day,item]));
      demo=data.demo===true;
      initialized=true;
      window.dispatchEvent(new CustomEvent("c4c:calendar"));
      return true;
    } catch { initialized=false;days.clear();demo=false;return false; }
  }
  function reset() {
    initialized=false; days.clear();currentAlbum=null;demo=false;
    if($("album-gallery")) $("album-gallery").replaceChildren();
  }
  function getDay(day){return days.get(Number(day))||null;}
  function make(tag,className,content) {
    const el=document.createElement(tag);
    if(className)el.className=className;
    if(content!=null)el.textContent=content;
    return el;
  }
  function isDayAvailable(day) {
    return days.get(day)?.available === true;
  }
  function prepareDialog(day) {
    $("dialog-day").textContent=t("day")+" "+String(day).padStart(2,"0")+" / 24";
    $("dialog-category").textContent=t("secure_album");
    $("dialog-illustration").textContent="📷";
    $("quiz-area").hidden=true;
    $("dialog-explanation").hidden=true;
    $("source-link").hidden=true;
    $("reroll-button").hidden=true;
    $("album-gallery").hidden=false;
    displayDayQuiz(day);
  }
  function mediaNode(item) {
    const src="/api/media/"+encodeURIComponent(item.id);
    if(item.type==="video") {
      const player=make("video","album-media");
      player.controls=true;player.playsInline=true;player.preload="metadata";
      player.src=src;
      player.setAttribute("aria-label",localized(item.alt)||t("video_label"));
      return player;
    }
    const image=make("img","album-media");
    image.src=src;image.loading="eager";image.decoding="async";
    image.alt=localized(item.alt)||t("image_alt");
    return image;
  }
  // All 24 science surprises are curated QCMs, independently of album content.
  function renderBonus(day){
    const area=make("section","daily-bonus");
    area.append(make("div","daily-bonus-eyebrow",t("daily_bonus")));
    const quiz=window.C4C_DAILY_QUIZZES?.[day-1];
    if(!quiz){
      area.append(make("p","daily-bonus-error",t("quiz_unavailable")));
      return area;
    }
    if(quiz.context)area.append(make("p","daily-bonus-context",localized(quiz.context)));
    area.append(make("h3","daily-bonus-heading",localized(quiz.question)));
    const options=quiz.options?.[window.C4C_I18N?.lang||"fr"]||quiz.options?.fr||[];
    const container=make("div","daily-bonus-options");
    const result=make("p","daily-bonus-explanation");
    result.hidden=true;
    const buttons=[];
    function showResult(answer,correctIndex,correct,preview=false){
      buttons.forEach((button,index)=>{
        button.disabled=true;
        button.classList.add(preview?"is-muted":index===correctIndex?"is-correct":index===answer?"is-wrong":"is-muted");
      });
      if(preview){
        result.textContent=t("Mode démo : aucun point enregistré. ","Preview mode: no points recorded. ")+localized(quiz.explanation);
      }else{
        result.textContent=(correct?t("Bonne réponse ! ","Correct! "):t("Pas tout à fait. ","Not quite. "))+localized(quiz.explanation);
      }
      result.hidden=false;
    }
    options.forEach((option,index)=>{
      const button=make("button","daily-bonus-choice",String.fromCharCode(65+index)+". "+option);
      button.type="button";buttons.push(button);
      button.addEventListener("click",async()=>{
        if(window.C4C_SECURE?.demo){
          showResult(index,null,false,true);
          return;
        }
        buttons.forEach(b=>{b.disabled=true});
        try{
          const saved=await window.C4C_PLAYERS.answer(day,index);
          showResult(saved.choice,saved.correctIndex,saved.correct);
        }catch(err){
          buttons.forEach(b=>{b.disabled=false});
          result.textContent=err.message||t("Réponse non enregistrée. Réessaie.","Answer not saved. Please try again.");
          result.hidden=false;
        }
      });
      container.append(button);
    });
    area.append(container,result);
    const saved=window.C4C_PLAYERS?.saved(day);
    if(saved && Number.isInteger(saved.choice)){
      buttons.forEach((b,i)=>{b.disabled=true;b.classList.add(i===saved.choice?(saved.correct?"is-correct":"is-wrong"):"is-muted")});
      result.textContent=t("Réponse déjà enregistrée pour cette journée. ","You have already answered today's question. ")+localized(quiz.explanation);
      result.hidden=false;
    }
    return area;
  }
  function displayDayQuiz(day){
    const panel=$("day-quiz-panel");
    if(!panel)return;
    panel.hidden=false;
    panel.replaceChildren(renderBonus(Number(day)));
  }
  function showSlide() {
    if(!currentAlbum)return;
    const gallery=$("album-gallery");
    gallery.replaceChildren();
    const items=currentAlbum.media||[];
    if(!items.length) {
      gallery.append(make("p","album-empty",t("no_photos")));
      return;
    }
    currentSlide=Math.max(0,Math.min(currentSlide,items.length-1));
    const item=items[currentSlide];
    const stage=make("div","album-stage");
    stage.setAttribute("aria-label",t("album_progress",{current:currentSlide+1,total:items.length}));
    stage.append(mediaNode(item));
    if(items.length>1){
      let touchStart=null;
      stage.addEventListener("touchstart",event=>{
        if(event.touches.length===1)touchStart={x:event.touches[0].clientX,y:event.touches[0].clientY};
      },{passive:true});
      stage.addEventListener("touchend",event=>{
        if(!touchStart||event.changedTouches.length!==1)return;
        const dx=event.changedTouches[0].clientX-touchStart.x;
        const dy=event.changedTouches[0].clientY-touchStart.y;
        touchStart=null;
        if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.3){
          currentSlide=(currentSlide+(dx<0?1:-1)+items.length)%items.length;
          showSlide();
        }
      },{passive:true});
    }
    gallery.append(stage);
    if(items.length>1){
      const controls=make("div","album-nav");
      const prev=make("button","album-arrow","‹");
      prev.type="button";prev.setAttribute("aria-label",t("prev_media"));
      prev.addEventListener("click",()=>{currentSlide=(currentSlide+items.length-1)%items.length;showSlide()});
      const count=make("span","album-count",t("album_progress",{current:currentSlide+1,total:items.length}));
      const next=make("button","album-arrow","›");
      next.type="button";next.setAttribute("aria-label",t("next_media"));
      next.addEventListener("click",()=>{currentSlide=(currentSlide+1)%items.length;showSlide()});
      controls.append(prev,count,next);
      gallery.append(controls);
      const thumbs=make("div","album-thumbnails");
      thumbs.setAttribute("role","group");
      thumbs.setAttribute("aria-label",t("secure_album"));
      items.forEach((media,index)=>{
        const button=make("button","album-thumb"+(index===currentSlide?" is-active":""));
        button.type="button";
        button.setAttribute("aria-label",t("album_progress",{current:index+1,total:items.length}));
        button.setAttribute("aria-pressed",String(index===currentSlide));
        if(media.type==="video"){
          const symbol=make("span","album-thumb-video","▶");
          symbol.setAttribute("aria-hidden","true");
          button.append(symbol);
        }else{
          const thumb=mediaNode(media);
          thumb.className="album-thumb-image";
          thumb.loading="lazy";
          button.append(thumb);
        }
        button.addEventListener("click",()=>{currentSlide=index;showSlide()});
        thumbs.append(button);
      });
      gallery.append(thumbs);
    }
    gallery.append(make("p","album-media-type",item.type==="video"?t("video_label"):t("photo_label")));
    // The daily QCM is separate from the gallery so it stays visible on every slide.
  }
  function render() {
    if(!currentAlbum)return;
    $("dialog-title").textContent=localized(currentAlbum.title)||t("gallery");
    $("dialog-body").textContent=localized(currentAlbum.description)||t("no_description");
    showSlide();
  }
  async function openAlbum(day) {
    day=Number(day);
    prepareDialog(day);
    $("dialog-title").textContent=t("loading");
    $("dialog-body").textContent="";
    $("album-gallery").replaceChildren();
    if(!isDayAvailable(day)){
      $("dialog-title").textContent=t("preview_only");
      $("dialog-body").textContent=t("photo_coming");
      return;
    }
    try {
      const album=await api("/api/day/"+day);
      // Cloudflare Access enforces the access policy before serving this API response.
      currentAlbum=album;currentSlide=0;
      if($("surprise-dialog").open)render();
    }catch{
      $("dialog-title").textContent=t("secure_album");
      $("dialog-body").textContent=t("album_error");
    }
  }
  async function demoRequest(method,code){
    const options={method,credentials:"same-origin",cache:"no-store"};
    if(method==="POST"){
      options.headers={"Content-Type":"application/json"};
      options.body=JSON.stringify({code});
    }
    const response=await fetch("/api/demo",options);
    if(!response.ok){
      const issue=new Error("Demo request rejected: "+response.status);
      issue.status=response.status;
      throw issue;
    }
    if(!await init())throw new Error("Could not refresh calendar after demo change");
    return demo;
  }
  const activateDemo=code=>demoRequest("POST",code);
  const deactivateDemo=()=>demoRequest("DELETE");
  // Calendar metadata contains no unreleased filenames or private media.
  void init();
  window.addEventListener("c4c:logout",reset);
  window.addEventListener("c4c:language",()=>{
    if(currentAlbum)render();
    const day=Number($("dialog-day").textContent.match(/\d+/)?.[0]||0);
    if(day && $("surprise-dialog").open)displayDayQuiz(day);
  });
  $("surprise-dialog").addEventListener("close",()=>{
    currentAlbum=null;
    $("album-gallery").replaceChildren();
    $("album-gallery").hidden=true;
    $("day-quiz-panel").hidden=true;
    $("day-quiz-panel").replaceChildren();
    $("reroll-button").hidden=false;
  });
  window.C4C_SECURE={getDay,openAlbum,displayDayQuiz,reset,activateDemo,deactivateDemo,get demo(){return demo;},get initialized(){return initialized;}};
})();