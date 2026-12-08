/* Draw the actor and his packet in the same coordinate system as the files.
   The dealer illustration is articulated at the elbow; the fingers are a
   foreground layer so the packet can slide out from under the thumb. */
const DeckScene = (() => {
  const $ = id => document.getElementById(id);
  const stage = document.querySelector(".stage"), canvas = $("performance");
  const ctx = canvas.getContext("2d");
  const clamp = x => Math.max(0,Math.min(1,x));
  const mix = (a,b,t) => a+(b-a)*t;
  const smooth = x => {x=clamp(x);return x*x*(3-2*x)};
  const glide = x => { x=clamp(x); return x*x*x*(10+x*(-15+6*x)) };
  const beats=[1.47,1.78,2.11], flight=.80;
  const listener=$("listener");
  let flights=[];
  const restStart=beats[2]+flight-.05, endTime=restStart+.64;
  let frame=0, active=false, still=false, art=null, generation=0;
  const slots = () => [...document.querySelectorAll(".slot")];

  function bitmap(name){
    const im=new Image();im.src="assets/"+name+".webp";
    return im.decode().then(()=>im);
  }
  function plate(){const c=document.createElement("canvas");c.width=966;c.height=887;return c}
  function traced(g,points){
    g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();
  }
  const ready=Promise.all([bitmap("standing"),bitmap("dealing"),bitmap("listening")]).then(([standing,dealing,listening])=>{
    const full=plate(), g=full.getContext("2d");
    g.scale(966/500,887/459);
    // Follow the thumb and fingertips, leaving out the painted paper fan.
    traced(g,[[0,0],[362,0],[362,314],[351,318],[355,324],[370,334],[370,340],[362,345],[344,340],[359,377],[360,384],[332,384],[327,393],[330,459],[0,459]]);
    g.clip();g.drawImage(dealing,0,0,500,459);
    const arm=plate(), a=arm.getContext("2d");
    const sleeve=[[23,324],[40,292],[79,250],[116,235],[169,271],[199,293],[247,309],[288,317],[307,301],[369,319],[378,347],[363,383],[328,399],[278,398],[250,411],[205,402],[116,369],[45,354]];
    a.scale(966/500,887/459);traced(a,sleeve);a.clip();a.drawImage(full,0,0,500,459);
    const torso=plate(), t=torso.getContext("2d");t.scale(966/500,887/459);
    t.fillStyle="#172b40";traced(t,[[43,280],[168,255],[310,302],[322,413],[60,414]]);t.fill();
    t.save();t.beginPath();t.rect(0,0,500,459);
    t.moveTo(...sleeve[0]);sleeve.slice(1).forEach(p=>t.lineTo(...p));t.closePath();
    t.clip("evenodd");t.drawImage(full,0,0,500,459);t.restore();
    art={standing,arm,torso,listening};
    if(still)paintStill();
  });
  // A failed optional art decode must not prevent case selection.
  ready.catch(()=>{});
  function size(){
    const w=stage.clientWidth,h=stage.clientHeight,d=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
    return {w,h};
  }
  function finalBox(w,h){
    const mobile=w<=680, width=mobile?Math.min(w*.36,h*.27):Math.min(w*.31,h*.52);
    const height=width*459/500;
    return {x:w*(mobile?.205:.167)-width/2,y:h*(mobile?.40:.72)-height,w:width,h:height};
  }
  function armAngle(s){
    let a=-.48*(1-glide((s-.91)/.54)) + .15*glide((s-restStart+.18)/.40);
    for(const b of beats){
      const d=s-b;
      if(d>=-.18&&d<0) a-=.12*Math.sin(Math.PI*(d+.18)/.18);
      if(d>=0&&d<.30) a+=.16*Math.sin(Math.PI*d/.30)*Math.exp(-4*d);
    }
    return a;
  }
  function gripPoint(box,angle,x=376,y=345){
    const u=x-108,v=y-291,c=Math.cos(angle),s=Math.sin(angle);
    return {x:box.x+box.w*(108+c*u-s*v)/500,y:box.y+box.h*(291+s*u+c*v)/459};
  }
  function drawDealer(box,s,alpha){
    const g=ctx;g.save();g.globalAlpha=alpha;
    g.translate(box.x,box.y);g.scale(box.w/500,box.h/459);
    g.drawImage(art.torso,0,0,500,459);
    g.translate(108,291);g.rotate(armAngle(s));g.translate(-108,-291);
    // Three separate folders unfurl from the clutch; each disappears at release.
    beats.forEach((b,i)=>{
      if(s>=b)return;
      const f=glide((s-.86)/.54),reach=smooth((s-(b-.22))/.22);
      const draw=glide((s-.72)/.67);
      g.save();g.translate(mix(263,337+9*i+reach*13,draw),mix(272,338-i*3,draw));
      g.rotate(mix(-.23,(i-1)*.21*f+.24,draw));
      g.fillStyle=["#756044","#816548","#705740"][i];g.strokeStyle="#e1c998";g.lineWidth=1.6;
      g.beginPath();g.roundRect(-6,-21,57+reach*12,80,3);g.fill();g.stroke();
      g.strokeStyle="#d6bd8e";g.strokeRect(-2,-17,48,72);
      g.fillStyle="#ead2a5";g.font="italic 24px Georgia";g.fillText("W",10,28);g.restore();
    });
    g.drawImage(art.arm,0,0,500,459);g.restore();
  }
  function listeningBox(box,w){
    const h=box.h*1.02, width=h*art.listening.width/art.listening.height;
    return {x:w*(w<=680?.205:.167)-width/2,y:box.y+box.h-h,w:width,h};
  }
  function paintStill(){
    if(active||!still||!art)return;
    const {w,h}=size(),b=listeningBox(finalBox(w,h),w);
    Object.assign(listener.style,{left:b.x+"px",top:b.y+"px",width:b.w+"px",height:b.h+"px"});
    listener.hidden=false;
  }
  function stopFlights(){
    flights.forEach(animation=>animation.cancel());
    flights=[];
  }
  function clear(){
    generation++;cancelAnimationFrame(frame);stopFlights();active=false;still=false;
    listener.hidden=true;size();
  }

  // The compositor interpolates the card transforms independently of the
  // illustrated arm. Both clocks share the same release times.
  function launchFiles(box,startTime,h){
    stopFlights();
    slots().forEach((slot,i)=>{
      const dest={x:slot.offsetLeft,y:slot.offsetTop};
      const stock=slot.querySelector(".stock");
      const hand=gripPoint(box,armAngle(beats[i]),370+9*i,351-3*i);
      const small=box.w*.135/slot.offsetWidth, frames=[],flips=[];
      const tilt=parseFloat(getComputedStyle(slot).getPropertyValue("--tilt"));
      for(let n=0;n<=48;n++){
        const u=n/48, time=1-Math.pow(1-u,2.65);
        const x=mix(hand.x,dest.x,time);
        const y=mix(hand.y,dest.y,time)-Math.sin(Math.PI*time)*Math.min(110,h*.16);
        const landing=clamp((u-.73)/.27);
        const bounce=Math.sin(landing*Math.PI)*Math.pow(1-landing,2);
        const scale=mix(small,1,smooth(time))+.017*bounce;
        const rotation=mix(-11+i*4,tilt,glide(time))+4*Math.sin(time*Math.PI*2)*(1-time);
        frames.push({offset:u,opacity:n?1:0,
          transform:`translate(-50%,-50%) translate3d(${x-dest.x}px,${y-dest.y-5*bounce}px,0) rotate(${rotation}deg) scale(${scale})`});
        flips.push({offset:u,transform:`perspective(850px) rotateY(${169*(1-glide((u-.06)/.72))}deg) rotateX(${-11*Math.sin(Math.PI*u)}deg)`});
      }
      const opts={duration:flight*1000,delay:beats[i]*1000,fill:"both",easing:"linear"};
      for(const anim of [slot.animate(frames,opts),stock.animate(flips,opts)]){
        anim.startTime=startTime;flights.push(anim);
      }
    });
  }

  async function play(opening,start,finish,reduced){
    clear();const id=generation;
    try{await ready}catch{if(id===generation)finish();return}
    if(id!==generation)return;
    if(reduced){still=true;finish();paintStill();return}
    active=true;
    const stageRect=stage.getBoundingClientRect();
    const initial={x:start.left-stageRect.left,y:start.top-stageRect.top,w:start.width,h:start.height};
    let lastWidth=0,lastHeight=0;
    const started=document.timeline.currentTime??performance.now();
    function tick(now){
      if(id!==generation)return;
      const t=(now-started)/1000;
      const {w,h}=size(),end=finalBox(w,h);
      if(w!==lastWidth||h!==lastHeight){
        launchFiles(end,started,h);lastWidth=w;lastHeight=h;
      }
      // Lead with the shoulder, travel on a shallow arc, then extend the arm.
      const travel=glide((t-.10)/1.25),anticipation=Math.sin(Math.PI*clamp(t/.28));
      const lift=Math.sin(Math.PI*travel);
      const actor={x:mix(initial.x,end.x,travel)+w*.008*anticipation,
        y:mix(initial.y,end.y,travel)-h*.045*lift,
        w:mix(initial.w,end.w,travel),h:mix(initial.h,end.h,travel)};
      const turn=opening?glide((t-.54)/.25):1;
      if(turn<1){
        ctx.save();ctx.globalAlpha=1-turn;
        ctx.translate(actor.x+actor.w*(.5-.075*turn),actor.y+actor.h);
        ctx.rotate(.012*anticipation-.043*lift);
        ctx.drawImage(art.standing,-actor.w*.5,-actor.h,actor.w,actor.h);ctx.restore();
      }
      const settle=glide((t-restStart)/.57);
      const front=listeningBox(end,w);
      const pivot=glide((t-restStart+.12)/.60);
      // Register eyes while turning, so the face doesn't jump across the bust.
      const dx=(front.x+front.w*.50)-(end.x+end.w*.35);
      const dy=(front.y+front.h*.16)-(end.y+end.h*.19);
      if(turn>0&&settle<1){
        drawDealer({...actor,x:actor.x+actor.w*.075*(1-turn)+dx*pivot,y:actor.y+dy*pivot},t,turn*(1-settle));
      }
      if(settle>0){
        ctx.save();ctx.globalAlpha=settle;
        ctx.drawImage(art.listening,front.x-dx*(1-pivot),front.y-dy*(1-pivot),front.w,front.h);
        ctx.restore();
      }
      if(t<endTime){frame=requestAnimationFrame(tick);return}
      clear();still=true;finish();paintStill();
    }
    frame=requestAnimationFrame(tick);
  }
  new ResizeObserver(()=>{if(still)paintStill()}).observe(stage);
  return {play,clear,settle(){clear();still=true;paintStill()}};
})();
