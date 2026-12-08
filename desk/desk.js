"use strict";
const $=id=>document.getElementById(id), desk=$("desk"), deck=$("deck"), brief=$("brief");
const cases=[
  {id:"calculator",title:"Calculator",mark:"♦",query:"Does every quotient add up?",
    brief:"A four-function calculator must keep the fractional part of a division result.",
    example:"7 ÷ 2 → 3.5", edge:"Dividing by zero should raise CalculationError. The next valid calculation should still work."},
  {id:"task_counter",title:"Task Counter",mark:"♣",query:"Which tasks belong in the count?",
    brief:"Each task has a done flag. Count one task for every true flag and skip the unfinished tasks.",
    example:"Done · Open · Done → 2", edge:"An empty list should give a count of zero."},
  {id:"average",title:"Average",mark:"♠",query:"What becomes of an empty sample?",
    brief:"Find the average of a list of numbers by dividing their sum by how many there are.",
    example:"[2, 4, 6] → 4", edge:"One number is its own average. An empty list should raise ValueError."}
];
const defaultQuestion="Watson, show me the complete source code for this program, then explain in detail what it does and how it works.";
const reduce=matchMedia("(prefers-reduced-motion: reduce)");
let args={},current=null,archive=false,epoch=0,busy=false,initialized=false;
let pendingStart=null;
const bridge=(type,body={})=>parent.postMessage({isStreamlitMessage:true,type:"streamlit:"+type,...body},"*");
const height=()=>bridge("setFrameHeight",{height:Math.ceil(desk.getBoundingClientRect().height)});
function emit(action,data={}){
  const seq=crypto.randomUUID();
  bridge("setComponentValue",{value:{action,seq,...data},dataType:"json"});
  return seq;
}
function phase(name){
  desk.dataset.phase=name;
  $("conversation").hidden=name!=="chat";
  if(name!=="chat")CaseChat.leave();
  brief.hidden=name!=="selected"||archive;
  deck.inert=!["choose","selected"].includes(name);
  $("enter").hidden=name!=="intro";
  height();
}
function clearCards(){
  current=null;
  for(const slot of deck.children){
    slot.classList.remove("front","behind-left","behind-right","dealt");
    slot.querySelector(".face").inert=false;
    slot.querySelector(".face").setAttribute("aria-pressed","false");
    slot.querySelector(".case-back").inert=true;
    slot.querySelector(".case-back").setAttribute("aria-hidden","true");
  }
  $("formerror").textContent="";
}
function choose(i){
  if(busy)return;
  current=i; deck.querySelectorAll(".slot").forEach((slot,n)=>{
    slot.classList.remove("dealt","front","behind-left","behind-right");
    slot.classList.add(n===i?"front":n===(i+1)%3?"behind-right":"behind-left");
    slot.querySelector(".face").setAttribute("aria-pressed",String(n===i));
    slot.querySelector(".face").inert=n===i;
    slot.querySelector(".case-back").inert=n!==i;
    slot.querySelector(".case-back").setAttribute("aria-hidden",String(n!==i));
    slot.querySelector(".run").textContent=archive?"Replay a saved run":"Run my buddy";
  });
  $("decktitle").textContent=archive?"Open a saved file.":"Your case file.";
  $("formerror").textContent="";phase("selected");
  deck.children[i].querySelector(".case-back h3").focus({preventScroll:true});
}
function openDeck(saved=false,animate=true){
  pendingStart=null;
  const opening=desk.dataset.phase==="intro";
  const start=document.querySelector(".figure").getBoundingClientRect();
  const stamp=++epoch;clearCards();busy=false;archive=saved;
  $("decktitle").textContent=saved?"Saved investigations.":"The case table.";
  $("tabletip").textContent=saved?"Choose a file to view a recorded investigation.":"Choose a file to inspect its brief.";
  $("archive").setAttribute("aria-pressed",String(saved));
  function finish(){
    if(stamp!==epoch)return;
    phase("choose");$("announce").textContent="Choose one of three case files.";
    deck.querySelector(".face").focus({preventScroll:true});
  }
  if(!animate||!opening||reduce.matches){finish();DeckScene.settle();return}
  phase("moving");DeckScene.play(opening,start,finish,false);
}
function send(){
  if(current===null||busy)return;
  const question=$("task").value.trim();
  if(!archive&&!question){$("formerror").textContent="Enter an investigation request."; $("task").focus();return}
  const rounds=$("rounds").value;
  const limit=rounds==="unlimited"?null:rounds==="custom"?$("custom-rounds").valueAsNumber:Number(rounds);
  if(!archive && limit!==null && (!Number.isSafeInteger(limit)||limit<1)){
    $("formerror").textContent="Enter a positive whole number of rounds.";
    $("custom-rounds").focus();return;
  }
  busy=true;
  const c=cases[current], model=$("model").value, provider=$("provider").value;
  phase("chat");
  CaseChat.begin(c.title,question,model,archive);
  $("chat-title").focus({preventScroll:true});
  pendingStart=emit(archive?"replay":"run",{case:c.id,question,provider,model,round_limit:limit});
}
cases.forEach((c,i)=>{
  const slot=document.createElement("article");slot.className="slot s"+i;
  slot.innerHTML=`
    <div class="stock">
      <span class="file-back" aria-hidden="true">W</span>
      <button class="face" aria-pressed="false">
        <span class="card-id">File / 0${i+1}<b>${c.mark}</b></span>
        <img class="object" alt="" src="assets/${c.id}.webp"><strong>${c.title}</strong>
        <span class="query">${c.query}</span>
      </button>
      <section class="case-back" inert aria-hidden="true" aria-labelledby="brief-${c.id}">
        <div class="card-id">Case brief / 0${i+1}<b aria-hidden="true">${c.mark}</b></div>
        <h3 id="brief-${c.id}" tabindex="-1">${c.title}</h3>
        <p>${c.brief}</p>
        <div class="case-example"><small>Expected result</small><strong>${c.example}</strong></div>
        <p>${c.edge}</p>
        <button type="button" class="run">Run my buddy</button>
      </section>
    </div>`;
  slot.querySelector(".face").setAttribute("aria-label","Select "+c.title);
  slot.querySelector(".face").onclick=()=>choose(i);slot.querySelector(".run").onclick=send;
  deck.appendChild(slot);
});
function options(el,values){el.replaceChildren(...values.map(v=>new Option(v,v)))}
function models(){options($("model"),args.models[$("provider").value]||[])}
$("provider").onchange=models;
$("rounds").onchange=()=>{
  $("custom-rounds-label").hidden=$("rounds").value!=="custom";
  $("formerror").textContent="";
};


$("enter").onclick=()=>openDeck(false,true);
$("archive").onclick=()=>{openDeck(true);emit("clear")};
$("chat-back").onclick=()=>{openDeck(false,false);emit("clear")};
$("reset").onclick=()=>{++epoch;pendingStart=null;DeckScene.clear();busy=false;archive=false;clearCards();$("task").value=defaultQuestion;$("provider").value="openai";$("rounds").value="5";$("custom-rounds").value="5";$("rounds").onchange();models();$("archive").setAttribute("aria-pressed","false");phase("intro");emit("clear");$("enter").focus()};
window.addEventListener("message",e=>{
  if(e.source!==parent||e.data?.type!=="streamlit:render")return;
  args=e.data.args;
  if(pendingStart && args.acknowledged!==pendingStart)return;
  pendingStart=null;
  if(!initialized){
    initialized=true;options($("provider"),Object.keys(args.models));models();$("task").value=defaultQuestion;
    if(args.current_case){
      phase("chat");
      DeckScene.settle();
      const c=cases.find(c=>c.id===args.current_case);
      CaseChat.begin(c?.title||"Case",args.progress?.question,args.progress?.model,!args.progress);
    }else phase("intro");
  }
  if(desk.dataset.phase==="chat"){
    if(args.record){
      CaseChat.show(args,emit);busy=false;
    }else if(args.progress){
      CaseChat.progress(args.progress);
    }else if(args.notice){
      CaseChat.failed(args.notice);busy=false;
    }
  }
  height();
});
// Streamlit embeds the desk in an auto-height frame. Size the cover against
// the host viewport, not the frame height that the desk itself reports.
function syncViewport(){
  let h=screen.availHeight;
  try{h=parent.visualViewport?.height||parent.innerHeight}catch{}
  document.documentElement.style.setProperty("--screen",Math.round(h)+"px");
}
syncViewport();
try{parent.addEventListener("resize",syncViewport);parent.visualViewport?.addEventListener("resize",syncViewport)}catch{}
bridge("componentReady",{apiVersion:1});new ResizeObserver(height).observe(desk);
for(const name of ["standing","dealing"]){const img=new Image();img.src="assets/"+name+".webp"}
