/* Text from the model and test runner is inserted as text, never markup. */
const CaseChat=(()=>{
  const id=name=>document.getElementById(name);
  let runId=null, version="", pending=null, dispatch=null, notebook=false;
  let lastArgs=null;
  const titles={calculator:"Calculator",task_counter:"Task Counter",average:"Average"};
  function node(tag,text,cls){
    const el=document.createElement(tag);if(cls)el.className=cls;
    if(text!=null)el.textContent=text;return el;
  }
  function message(who,text){
    const row=node("article",null,"message "+who);
    row.append(node("span",who==="holmes"?"You · Holmes":who==="notebook"?"Your notebook":who==="answer"?"Standard answer":"Watson","speaker"));
    const bubble=node("div",null,"bubble");row.append(bubble);
    if(text)bubble.append(node("p",text));id("messages").append(row);return bubble;
  }
  function section(parent,title,fill){
    const details=node("details");details.append(node("summary",title));
    const body=node("div",null,"detail");fill(body);details.append(body);parent.append(details);return details;
  }
  function programSource(parent,run,expanded=run.question===defaultQuestion){
    const inspected=run.trace.find(e=>e.action==="inspect_case" && typeof e.observation?.source_code==="string");
    if(!inspected)return;
    const viewer=section(parent,"View program source",body=>{
      body.append(node("small",run.case_id+".py"),node("pre",inspected.observation.source_code));
    });
    viewer.className="program-source";
    viewer.open=expanded;
  }
  let statusLine;
  function begin(title,question,model,replayed){
    Portrait.set(replayed?"idle":"thinking");
    id("reveal").hidden=true;id("open-notebook").hidden=true;
    id("chat-title").textContent=title+" inquiry";
    id("session-kind").textContent=replayed?"Saved replay":"Live investigation  /  "+model;
    id("messages").replaceChildren();
    if(!replayed && question)message("holmes",question);
    const bubble=message("watson");
    statusLine=node("p",replayed?"Opening the saved case…":"Let me open the case file, Holmes…","work-status");
    bubble.append(statusLine);
    id("thread").scrollTop=0;
    id("chat-notice").textContent="";
    id("read-only").hidden=true;
    id("compose").hidden=replayed;
    id("deduction").value="";
    id("deduction").disabled=true;
    id("save-note").hidden=true;id("send-note").disabled=true;
    id("allowance").textContent="Investigation in progress";
  }
  function progress(run){
    const last=run.trace.at(-1);
    if(!last || !statusLine)return;
    const bubble=statusLine.parentElement;
    if(!bubble.querySelector(".program-source"))programSource(bubble,run);
    const both=["inspect_case","run_checks"].every(name=>run.trace.some(e=>e.action===name));
    const text=both?"I’m comparing the test record with the written requirement…":last.action==="inspect_case"?
      "I have the case file. Let me check the evidence…":last.action==="run_checks"?
      "The test record is in. Let me read it closely…":"Checking the investigation record…";
    if(statusLine.textContent!==text)statusLine.textContent=text;
  }
  function failed(reason){
    Portrait.set("idle");
    if(statusLine){statusLine.textContent=reason;statusLine.classList.remove("work-status")}
    id("compose").hidden=true;
  }
  function render(run,replayed){
    const expanded=id("messages").querySelector(".program-source")?.open;
    id("messages").replaceChildren();
    message("holmes",run.question);
    const report=run.report;
    const initial=message("watson");
    programSource(initial,run,expanded);
    if(report?.overview)initial.append(node("p",report.overview,"program-overview"));
    if(report){
      const outcomes={failed:"A requirement needs attention",passed:"The supplied checks passed",tool_error:"The checks could not verify the result"};
      initial.append(node("div",outcomes[report.status]||"Investigation result","finding"));
      initial.append(node("p",report.hint));
      const lines=report.excerpt.trim().split("\n");
      if(lines.length>4||report.excerpt.length>400){
        const key=lines.find(line=>/^E\s/.test(line))||lines.at(-1);
        initial.append(node("pre",key));
        section(initial,"Full test excerpt",body=>body.append(node("pre",report.excerpt)));
      }else initial.append(node("pre",report.excerpt));
      initial.append(node("p",report.requirement));
    }else initial.append(node("p",run.error||"This investigation is incomplete."));
    if(report)section(initial,"Next step and limitation",body=>{
      body.append(node("p",report.next_step),node("p",report.limitation));
    });
    section(initial,"Investigation trail",body=>{
      run.trace.forEach(e=>{
        const step=node("div",null,"tool-step");step.append(node("strong",e.action),node("p",e.reason));
        if(e.observation)section(step,"Tool output",out=>out.append(node("pre",JSON.stringify(e.observation,null,2))));
        body.append(step);
      });
      body.append(node("small",run.tool_calls+" of 4 tool executions"));
    });
    if(report && replayed && !run.standard_answer)section(initial,"Recorded explanation",body=>{
      body.append(node("p",report.explanation),node("strong","Suggested next step"),node("p",report.next_step),
        node("strong","Limitation"),node("p",report.limitation));
    });
    for(const turn of run.discussion||[]){
      if(turn.kind==="notebook"&&!turn.prompt){
        message("notebook",turn.deduction);continue;
      }
      message("holmes",turn.deduction);
      if(turn.kind==="notebook"){
        const entry=message("notebook",turn.prompt);
        if(turn.reference)entry.append(node("blockquote",turn.reference));continue;
      }
      const reply=message("watson",turn.feedback||turn.error);
      if(turn.question)reply.append(node("p",turn.question));
      if(turn.excerpt)section(reply,"Supporting evidence",body=>body.append(node("pre",turn.excerpt)));
    }
    if(run.standard_answer){
      const answer=message("answer");answer.id="standard-answer";answer.tabIndex=-1;
      for(const [key,title] of Object.entries({conclusion:"Conclusion",analysis:"Code and evidence",recommended_action:"Recommended action",verification:"Verification and limits"})){
        answer.append(node("h3",title),node("p",run.standard_answer[key]));
        if(key==="analysis" && report?.excerpt)answer.append(node("pre",report.excerpt));
      }
    }
  }
  function bottom(){requestAnimationFrame(()=>{const t=id("thread");t.scrollTop=t.scrollHeight})}
  function show(args,emit){
    dispatch=emit;
    const run=args.record,isNew=runId!==run.id,replayed=args.mode==="replay";
    const done=pending&&args.acknowledged===pending.seq;
    lastArgs=args;
    const explaining=done && pending.kind==="explain";
    if(isNew){notebook=false;pending=null;id("deduction").value="";runId=run.id}
    if(done&&!isNew){if(args.notice&&!explaining)id("deduction").value=pending.text;pending=null}
    const revision=JSON.stringify([run.id,run.status,run.model_calls,run.discussion?.length,!!run.standard_answer,args.mode]);
    if(isNew||done||version!==revision){
      render(run,replayed);version=revision;
      const latest=run.discussion?.at(-1);
      if(!replayed && (isNew||done)){
        const speech=isNew?run.report?.hint:explaining?null:latest?.feedback;
        if(speech && !args.notice)Portrait.speak(speech);
        else Portrait.set("idle");
      }
      if(explaining && run.standard_answer)focusAnswer();else if(done)bottom();else if(isNew)id("thread").scrollTop=0;
    }
    id("chat-title").textContent=titles[run.case_id]+" inquiry";
    id("session-kind").textContent=(replayed?"Saved replay":"Live investigation")+"  /  "+run.model;
    const remaining=args.replies_left;
    const eligible=!replayed&&!!run.report;
    const writable=eligible&&(remaining!==0||notebook);
    id("compose").hidden=!writable;
    id("read-only").hidden=writable;
    id("open-notebook").hidden=!eligible||remaining!==0||notebook;
    id("open-notebook").textContent="Write a personal note";
    id("read-only").textContent=replayed?"Saved conversation · Read only":!run.report?
      "Investigation incomplete. Return to the case table to try again.":
      "Your question rounds are complete. You can still read the standard answer or write a note.";
    id("reveal").hidden=!eligible;
    id("reveal").disabled=!!pending;
    id("reveal").textContent=pending?.kind==="explain"?"Preparing standard answer…":
      run.standard_answer?"View standard answer":"Explain this case";
    id("deduction").placeholder=notebook?"Write a private case note…":"Ask Watson a question or share a deduction…";
    id("send-note").firstChild.textContent=notebook?"Save note ":"Send ";
    id("send-note").setAttribute("aria-label",id("send-note").textContent.trim());
    id("save-note").hidden=notebook||!writable;
    id("allowance").textContent=notebook?"Personal notes only":remaining===null?"Unlimited question rounds":
      remaining+" of "+(run.round_limit??5)+" question rounds left";
    id("chat-notice").textContent=args.notice||"";
    id("deduction").disabled=!!pending;syncSend();
    if(done && !explaining && writable)id("deduction").focus({preventScroll:true});
    else if(done && (!explaining || args.notice) && !id("reveal").hidden)id("reveal").focus({preventScroll:true});
  }
  function syncSend(){id("save-note").disabled=id("send-note").disabled=!!pending||!id("deduction").value.trim()}
  id("compose").onsubmit=e=>{
    e.preventDefault();const text=id("deduction").value.trim();
    if(!runId||pending||id("compose").hidden||!text)return;
    const local=notebook||e.submitter===id("save-note");
    pending={text,seq:dispatch("discuss",{run_id:runId,note:text,notebook:local})};
    id("deduction").value="";id("deduction").disabled=true;id("reveal").disabled=true;syncSend();
    message(local?"notebook":"holmes",text);
    if(!local){Portrait.set("thinking");message("watson","Let me check your deduction against the record…").classList.add("thinking")}
    bottom();
  };
  id("open-notebook").onclick=()=>{
    if(!lastArgs||id("open-notebook").hidden)return;
    notebook=true;
    show(lastArgs,dispatch);
    id("deduction").focus();
  };
  function focusAnswer(){
    const answer=id("standard-answer");
    if(answer){answer.focus({preventScroll:true});answer.scrollIntoView({block:"start"})}
  }
  id("reveal").onclick=()=>{
    if(!runId||pending||id("reveal").hidden)return;
    if(lastArgs.record.standard_answer){focusAnswer();return}
    pending={kind:"explain",seq:dispatch("explain",{run_id:runId})};
    id("reveal").textContent="Preparing standard answer…";id("reveal").disabled=true;
    id("deduction").disabled=true;syncSend();
  };
  id("deduction").oninput=syncSend;
  id("deduction").onkeydown=e=>{
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
      e.preventDefault();id("compose").requestSubmit();
    }
  };
  return {show,begin,progress,failed,leave(){lastArgs=null;notebook=false;Portrait.reset();runId=null;version="";pending=null}};
})();
