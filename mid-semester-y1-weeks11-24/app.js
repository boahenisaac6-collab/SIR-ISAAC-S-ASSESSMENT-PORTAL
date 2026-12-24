(() => {
"use strict";
let DATA = window.MIDSEM_DATA || null;
let dataLoadPromise = null;
function ensureData(){
  if(DATA)return Promise.resolve(DATA);
  if(!dataLoadPromise){dataLoadPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='./data.js';script.async=true;script.onload=()=>{DATA=window.MIDSEM_DATA;if(DATA)resolve(DATA);else reject(new Error('The student materials could not be loaded. Refresh and try again.'));};script.onerror=()=>reject(new Error('Could not load the student materials. Check your connection and try again.'));document.head.appendChild(script);});}
  return dataLoadPromise;
}
function ensureMathFonts(){if(document.querySelector('link[data-katex-fonts]'))return;const link=document.createElement('link');link.rel='stylesheet';link.href='./katex-fonts.css';link.dataset.katexFonts='1';document.head.appendChild(link);}
const SUPABASE_URL = "https://dhnrrruishllmnhafjdd.supabase.co";
const SUPABASE_KEY = "sb_publishable_J8jRcVWg331fSd0rKMWKtw_bZAXD6hr";
const API_URL = SUPABASE_URL + "/rest/v1/rpc/midsem_y1_api";
const $ = s => document.querySelector(s);
const main = $("#main");
const state = {
  page:"home", subject:"m", className:"", studentName:"", phone:"", otherClassMode:false, otherClassName:"",
  token:localStorage.getItem("midsem_y1_student_token") || "",
  student:JSON.parse(localStorage.getItem("midsem_y1_student") || "null"), teacherPollId:null, teacherBusy:false,
  attempt:null, result:null, answerKey:null, settings:{exam_open:false,release_scores:false,release_scripts:false,retakes_enabled:false},
  retakeAvailable:false, retakeUsed:false,
  qIndex:0, answers:"----------------------------------------", flagged:[],
  viewed:new Set(), timerId:null, saveTimer:null, statusPollId:null, statusBusy:false, teacherToken:sessionStorage.getItem("midsem_y1_teacher_token") || "",
  teacherData:null, teacherRenderSnapshot:null, filterSubject:"m", filterClass:"", selectedStudents:[], pendingStudentAction:null, confirmSubmit:false, finalSubmitConfirm:false, submitting:false
};
const letters="ABCD";
function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function toast(t,type="info"){const x=$("#toast");x.textContent=t;x.dataset.type=type;x.classList.add("show");clearTimeout(toast._t);toast._t=setTimeout(()=>x.classList.remove("show"),3200);}
function setPage(p){const pageChanged=state.page!==p;state.page=p;document.body.dataset.page=p;document.documentElement.dataset.page=p;if(pageChanged)window.scrollTo(0,0);const studentPages=["home","register","notes"];if(studentPages.includes(p)){if(!state.statusPollId)state.statusPollId=setInterval(()=>{if(studentPages.includes(state.page))refreshStudentExamStatus();},12000);}else if(state.statusPollId){clearInterval(state.statusPollId);state.statusPollId=null;}if(p==="teacher"){if(!state.teacherPollId)state.teacherPollId=setInterval(()=>{if(state.page==="teacher")loadTeacherData();},10000);}else if(state.teacherPollId){clearInterval(state.teacherPollId);state.teacherPollId=null;}}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
async function api(action,payload={}){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
    const r=await fetch(API_URL,{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY},cache:"no-store",body:JSON.stringify({p_action:action,p_payload:payload}),signal:controller.signal});
    let d={};try{d=await r.json();}catch(e){}
    if(!r.ok||d.error)throw new Error(d.error||"The server could not complete the request.");
    return d;
  }catch(e){
    if(e.name==="AbortError")throw new Error("The server is taking too long to respond. Check your internet connection and try again.");
    if(e instanceof TypeError)throw new Error("Connection problem. Please check your internet connection and try again.");
    throw e;
  }finally{clearTimeout(timeout);}
}
function updateSettings(s){if(s)state.settings=s;}
function examStatusMarkup(){return '<section id="studentExamStatus" class="student-exam-status is-closed" role="status" aria-live="polite"><div class="student-status-kicker">LIVE EXAMINATION STATUS</div><div class="student-status-title"><span class="student-status-dot"></span><strong>QUIZ IS CURRENTLY OFF</strong></div><p>The quiz is locked by your teacher. You can continue practising the available learning materials while you wait for your teacher to unlock it.</p></section>';}
function paintStudentExamStatus(){
  const open=!!state.settings.exam_open,el=$("#studentExamStatus");
  if(el){el.dataset.loaded="1";el.className="student-exam-status "+(open?"is-open":"is-closed");el.innerHTML='<div class="student-status-kicker">LIVE EXAMINATION STATUS</div><div class="student-status-title"><span class="student-status-dot"></span><strong>'+(open?"QUIZ IS NOW ACTIVE!":"QUIZ IS CURRENTLY OFF")+'</strong></div><p>'+(open?"Your teacher has unlocked the quiz. You may now proceed to take your examination.":"The quiz is locked by your teacher. You can continue practising the available learning materials while you wait for your teacher to unlock it.")+'</p>';}
  const legacy=$("#examStatus");if(legacy)legacy.innerHTML=open?'<span class="status ok">TEST OPEN</span> Students may begin.':'<span class="status wait">TEST CLOSED</span> The teacher has not opened the test yet.';
  checkNotes();
}
async function refreshStudentExamStatus(){
  if(state.statusBusy||!["home","register","notes"].includes(state.page))return;
  state.statusBusy=true;
  try{const d=await api("config");updateSettings(d.settings);paintStudentExamStatus();}
  catch(e){const el=$("#studentExamStatus");if(el&&!el.dataset.loaded){const p=el.querySelector("p");if(p)p.textContent="Unable to check the quiz status right now. You can continue reviewing the materials; please check your connection.";}}
  finally{state.statusBusy=false;}
}
function studentPayload(){return {phone:state.student.phone,token:state.token};}
function persistExamPosition(){
  if(!state.attempt)return;
  try{localStorage.setItem("midsem_y1_exam_progress",JSON.stringify({started_at:state.attempt.started_at,qIndex:Math.max(0,Math.min(39,Number(state.qIndex)||0)),flagged:state.flagged||[],saved_at:Date.now()}));}catch(e){}
}
function restoreExamPosition(attempt){
  state.qIndex=0;
  try{
    const saved=JSON.parse(localStorage.getItem("midsem_y1_exam_progress")||"null");
    if(saved&&saved.started_at===attempt.started_at){
      const n=Number(saved.qIndex);
      if(Number.isInteger(n)&&n>=0&&n<40)state.qIndex=n;
      if(Array.isArray(saved.flagged))state.flagged=saved.flagged.filter(x=>Number.isInteger(x)&&x>=0&&x<40);
    }
  }catch(e){}
}
function home(){
  setPage("home");
  main.innerHTML='<section class="hero"><img src="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20160%20160%22%3E%3Crect%20width%3D%22160%22%20height%3D%22160%22%20rx%3D%2228%22%20fill%3D%22%23172554%22%2F%3E%3Cpath%20d%3D%22M80%2012%20138%2034v42c0%2038-25%2061-58%2076C47%20137%2022%20114%2022%2076V34z%22%20fill%3D%22%23fff%22%2F%3E%3Cpath%20d%3D%22M80%2027%20124%2044v31c0%2028-18%2048-44%2062-26-14-44-34-44-62V44z%22%20fill%3D%22%23d4a72c%22%2F%3E%3Ctext%20x%3D%2280%22%20y%3D%2291%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%22%20font-size%3D%2238%22%20font-weight%3D%22bold%22%20fill%3D%22%23172554%22%3EAM%3C%2Ftext%3E%3C%2Fsvg%3E" alt="School crest"><div class="eyebrow">Year 1 · Weeks 11–24</div><h1>Mid-Semester Test</h1><p>Mathematics and Additional Mathematics online assessment. You may review the topic notes before the test. Confirm that you have read or are familiar with the materials to proceed.</p><div class="pills"><span class="pill">40 questions</span><span class="pill">80 minutes</span><span class="pill">Automatic marking</span><span class="pill">Printable scripts</span></div></section>'+
  '<section class="panel"><h2>Student access</h2><p class="lead">Select your subject, class and name to begin. Use your own telephone number so you can return to your saved attempt and result.</p><div class="actions"><button class="btn" data-action="register-screen">Start / Continue</button>'+(state.token&&state.student?'<button class="btn secondary" data-action="continue">Continue my test / view result</button><button class="btn gold" data-action="student-notes">Open my '+(state.student.subject==="am"?"Additional Mathematics":"Mathematics")+' learner materials</button>':'')+'</div>'+(state.token&&state.student?'<p class="small muted">Your registration is locked to '+(state.student.subject==="am"?"Additional Mathematics":"Mathematics")+'. Your learning materials remain available here.</p>':'')+'</section>'+
  '<section class="panel"><h3>Examination information</h3><div class="info-grid"><div class="info-box"><b>2</b><span>Subjects</span></div><div class="info-box"><b>40</b><span>Questions per subject</span></div><div class="info-box"><b>14</b><span>Topics to review</span></div></div><p class="small muted" style="margin-top:12px">Questions and options are shuffled for each student. Your answers are saved online as you work. Do not close the browser unless you intend to pause and continue later.</p><p id="examStatus" class="small muted">Checking examination availability…</p></section>';
  const statusAnchor=$("#examStatus");if(statusAnchor)statusAnchor.outerHTML=examStatusMarkup();refreshStudentExamStatus();
}
function registerScreen(){
  setPage("register");
  if(!DATA.classes[state.subject])state.subject="m";
  if(!state.otherClassMode&&!DATA.classes[state.subject].includes(state.className))state.className=DATA.classes[state.subject][0];
  const classOptions=DATA.classes[state.subject].map(c=>'<option value="'+esc(c)+'" '+(!state.otherClassMode&&c===state.className?"selected":"")+'>'+esc(c)+'</option>').join("")+'<option value="__other__" '+(state.otherClassMode?"selected":"")+'>Other Class</option>';
  main.innerHTML='<section class="panel"><button class="btn ghost smallbtn" data-action="home">← Home</button><h2 style="margin-top:14px">Student registration</h2><p class="muted small">Choose your subject and class. Then enter your details.</p><label>Subject</label><div class="grid2"><button class="subject-card '+(state.subject==="m"?"selected":"")+'" data-action="subject" data-subject="m"><b>Mathematics</b><span>40 objective questions</span></button><button class="subject-card '+(state.subject==="am"?"selected":"")+'" data-action="subject" data-subject="am"><b>Additional Mathematics</b><span>40 objective questions</span></button></div><label for="regClass" style="display:block;margin-top:18px">Select your class</label><select id="regClass" style="width:100%;min-height:48px"><option value="" disabled>Select your class</option>'+classOptions+'</select>'+(state.otherClassMode?'<label for="otherNameInput" style="display:block;margin-top:16px">Enter your full name</label><input id="otherNameInput" maxlength="100" autocomplete="name" placeholder="Type your full name" value="'+esc(state.studentName)+'"><label for="otherClassNameInput" style="display:block;margin-top:16px">Enter the name of your class</label><input id="otherClassNameInput" maxlength="80" autocomplete="organization-title" placeholder="e.g. 2 Business, 2 Visual Arts" value="'+esc(state.otherClassName)+'"><p class="small muted">Please enter your actual class so your teacher can identify you correctly.</p>':'<div class="register-name-heading"><div><label for="nameSearch" style="display:block;margin-top:16px">Choose your name</label><p class="name-picker-hint">All names in your selected class are shown below. You can scroll or search.</p></div><span class="name-live-tag">CLASS REGISTER</span></div><input id="nameSearch" class="name-search-input" autocomplete="off" placeholder="Search names (optional)…"><div id="nameList" class="name-list"></div><p id="pickedName" class="small muted">'+(state.studentName?"Selected: "+esc(state.studentName):"No student selected yet.")+'</p>')+'<label for="phoneInput" style="display:block;margin-top:16px">Telephone number</label><input id="phoneInput" inputmode="numeric" autocomplete="tel" maxlength="10" placeholder="e.g. 0241234567" value="'+esc(state.phone)+'"><div id="regError"></div><div class="actions"><button class="btn" data-action="register" '+(!state.studentName.trim()?"disabled":"")+' >Continue to materials</button></div><p class="small muted">Use your own 10-digit telephone number. The same number cannot be used for another student.</p></section>';
  const regHeading=main.querySelector("h2");if(regHeading)regHeading.insertAdjacentHTML("afterend",examStatusMarkup());refreshStudentExamStatus();
  $("#regClass").onchange=e=>{
    state.studentName="";
    if(e.target.value==="__other__"){state.otherClassMode=true;state.className="Other Class";}
    else{state.otherClassMode=false;state.className=e.target.value;}
    registerScreen();
  };
  $("#nameSearch")&&($("#nameSearch").oninput=renderNameList);
  $("#otherNameInput")&&($("#otherNameInput").oninput=e=>{state.studentName=e.target.value;const b=$('[data-action="register"]');if(b)b.disabled=state.otherClassMode?(!state.studentName.trim()||!state.otherClassName.trim()):!state.studentName.trim();});
  $("#otherClassNameInput")&&($("#otherClassNameInput").oninput=e=>{state.otherClassName=e.target.value;const b=$('[data-action="register"]');if(b)b.disabled=!state.studentName.trim()||!state.otherClassName.trim();});
  $("#phoneInput").oninput=e=>{state.phone=e.target.value.replace(/\D/g,"").slice(0,10);e.target.value=state.phone;};
  renderNameList();
}
function renderNameList(){
  const el=$("#nameList");if(!el)return;
  const q=($("#nameSearch")?.value||"").trim().toUpperCase();
  const names=(DATA.lists[state.className]||[]).filter(n=>!q||q.split(/\s+/).every(w=>n.includes(w)));
  const visible=names;
  el.innerHTML='<div class="name-list-top"><b>'+names.length+' student'+(names.length===1?'':'s')+' found</b><span>Tap your name to select</span></div>'+
    (visible.length?'<div class="name-option-grid">'+visible.map((n,i)=>'<button type="button" class="name-option '+(n===state.studentName?'selected':'')+'" data-action="pick-name" data-name="'+esc(n)+'"><span class="name-avatar avatar-'+(i%6)+'">'+esc(n.split(/\s+/).slice(0,2).map(x=>x.charAt(0)).join(''))+'</span><span class="name-option-text">'+esc(n)+'</span><span class="name-option-check">'+(n===state.studentName?'✓':'›')+'</span></button>').join('')+'</div>':'<div class="name-empty"><span>🔎</span><b>No matching student found</b><small>Check the spelling or clear your search to see the full class register.</small></div>')+
    (names.length>100?'<div class="small muted">Type more letters to narrow the list.</div>':'');
}

function chooseName(n){state.studentName=n;const p=$("#pickedName");if(p)p.textContent="Selected: "+n;const b=$('[data-action="register"]');if(b)b.disabled=false;renderNameList();}
async function registerStudent(){
  const phone=(state.phone||$("#phoneInput")?.value||"").replace(/\D/g,"");
  const isOther=!!state.otherClassMode;
  const enteredClass=isOther?($("#otherClassNameInput")?.value||state.otherClassName||"").trim().replace(/\\s+/g," "):"";
  const className=isOther?enteredClass:state.className;
  const fullName=isOther?($("#otherNameInput")?.value||"").trim():state.studentName;
  if(!className)return toast(isOther?"Enter the name of your class.":"Select your class.");
  if(!fullName)return toast(isOther?"Enter your full name.":"Select your name from the class register.");
  if(isOther)state.otherClassName=enteredClass;
  if(!/^0\d{9}$/.test(phone))return toast("Enter a valid 10-digit telephone number beginning with 0.");
  state.phone=phone;
  const b=$('[data-action="register"]');if(b){b.disabled=true;b.classList.add("is-loading");b.textContent="Connecting…";}
  try{
    const d=await api("register",{phone,subject:state.subject,class_name:className,full_name:fullName,is_other_class:isOther});
    state.token=d.token;state.student=d.student;localStorage.setItem("midsem_y1_student_token",state.token);localStorage.setItem("midsem_y1_student",JSON.stringify(state.student));
    if(d.attempt){await continueStudent();return;}
    renderNotes();
  }catch(e){const er=$("#regError");if(er)er.innerHTML='<div class="error">'+esc(e.message)+'</div>';if(b){b.disabled=false;b.classList.remove("is-loading");b.textContent="Continue to materials";}}
}
async function continueStudent(){
  if(!state.token||!state.student){registerScreen();return;}
  try{
    const d=await api("student_result",studentPayload());updateSettings(d.settings);state.retakeAvailable=!!d.retake_available;state.retakeUsed=!!d.retake_used;
    if(!d.attempt){renderNotes();return;}
    state.attempt=d.attempt;state.answerKey=d.answer_key||null;
    if(d.attempt.status==="submitted"){state.result=d.attempt;localStorage.removeItem("midsem_y1_exam_progress");renderResult();return;}
    state.answers=d.attempt.answers||"-".repeat(40);state.flagged=JSON.parse(localStorage.getItem("midsem_y1_flags")||"[]");restoreExamPosition(d.attempt);renderTest();
  }catch(e){toast(e.message);if(e.message.toLowerCase().includes("session")){localStorage.removeItem("midsem_y1_student_token");localStorage.removeItem("midsem_y1_student");state.token="";state.student=null;registerScreen();}}
}
function renderNotes(){
  setPage("notes");
  const T=DATA[state.student.subject];
  const alreadySubmitted=!!((state.result||state.attempt)&&((state.result||state.attempt).status==="submitted"));
  const notesUrl="./learner-notes.html?subject="+encodeURIComponent(state.student.subject)+"&locked=1";
  main.innerHTML='<div class="notes-fullscreen"><iframe class="notes-reader" title="'+T.title+' learner notes for Weeks 11 to 24" src="'+notesUrl+'" loading="eager" allowfullscreen referrerpolicy="same-origin"></iframe><div class="notes-dock">'+
    '<div class="notes-dock-status">'+esc(state.student.full_name)+' · '+esc(state.student.class_name)+' <span id="examAvailability">'+(alreadySubmitted?'Test already submitted · You may continue studying.':'Review the materials, then confirm when you are ready.')+'</span></div>'+
    (alreadySubmitted?'<button class="btn ghost" data-action="home">Dashboard</button>':'<label class="notes-confirm"><input id="notesConfirm" type="checkbox"><span>I have reviewed the materials and am ready for the test.</span></label><div class="notes-dock-actions"><button class="btn ghost" data-action="home">Dashboard</button><button class="btn" id="beginBtn" data-action="begin-exam" disabled>Start the test</button></div>')+
    '</div></div>';
  refreshStudentExamStatus();
  const confirm=$("#notesConfirm");if(confirm)confirm.onchange=checkNotes;
}
function checkNotes(){
  const b=$("#beginBtn"),open=!!state.settings.exam_open,confirmed=!!$("#notesConfirm")?.checked;
  if(b){b.disabled=!(open&&confirmed);b.textContent=open?"Start the test":"Waiting for teacher to unlock";}
  const availability=$("#examAvailability");
  if(availability)availability.textContent=open?"The quiz is open. Once you have confirmed your review, you may start the examination.":"The quiz is currently off. You can continue practising these materials. The Start button will become available when your teacher unlocks the quiz.";
}
async function beginExam(retake=false){
  const b=main.querySelector(retake?'[data-action="retake-start"]':"#beginBtn");
  if(!b||b.disabled||b.dataset.busy==="1")return;
  b.dataset.busy="1";b.disabled=true;b.classList.add("is-loading");b.textContent="Checking test availability…";
  try{
    const cfg=await api("config");
    updateSettings(cfg.settings);
    if(!state.settings.exam_open&&!retake){
      toast("The test is currently closed. Please ask your teacher to open it before you start.");
      return;
    }
    b.textContent="Starting test…";
    const order=shuffle(Array.from({length:40},(_,i)=>i));
    const perm=Array.from({length:40},()=>shuffle([0,1,2,3]));
    const d=await api("start",{...studentPayload(),question_order:order,option_order:perm,retake});
    if(!d.attempt)throw new Error("The test could not start. Please try again or contact your teacher.");
    state.attempt=d.attempt;state.answers=d.attempt.answers||"-".repeat(40);state.qIndex=0;state.flagged=[];localStorage.removeItem("midsem_y1_exam_progress");localStorage.setItem("midsem_y1_flags","[]");renderTest();
  }catch(e){toast(e.message||"The test could not start. Please try again.");}
  finally{
    if(b.isConnected){b.dataset.busy="";b.classList.remove("is-loading");if(retake){b.disabled=false;b.textContent="I am ready — re-attempt now";}else{b.disabled=!$("#notesConfirm")?.checked;b.textContent="Start the test";}}
  }
}
function timeLeft(){if(!state.attempt)return 0;return Math.max(0,80*60000-(Date.now()-new Date(state.attempt.started_at).getTime()));}
function fmtTime(ms){const s=Math.ceil(ms/1000),m=Math.floor(s/60),r=s%60;return String(m).padStart(2,"0")+":"+String(r).padStart(2,"0");}
function renderTest(){
  ensureMathFonts();
  setPage("test");clearInterval(state.timerId);persistExamPosition();
  const order=state.attempt.question_order,qi=order[state.qIndex],q=DATA[state.student.subject].qs[qi],perm=state.attempt.option_order[qi];
  const answered=state.answers.replace(/-/g,"").length;
  main.innerHTML='<section class="panel"><div class="exam-head"><div><div class="small muted">'+esc(state.student.full_name)+' · '+esc(state.student.class_name)+'</div><h2 style="margin:5px 0">'+DATA[state.student.subject].title+' · Objective Test</h2><div class="small muted">Question '+(state.qIndex+1)+' of 40 · Week '+q.w+'</div></div><div class="timer" id="timer">80:00</div></div><div class="progress" style="margin-top:14px"><i style="width:'+(answered/40*100)+'%"></i></div><div class="q-card"><div class="q-top"><span>QUESTION '+(state.qIndex+1)+'</span><span>WEEK '+q.w+'</span></div><div class="q-stem">'+q.q+(q.f||"")+'</div><div id="options">'+perm.map((original,display)=>'<button class="option '+(state.answers[qi]===String(original)?"selected":"")+'" data-action="answer" data-option="'+original+'"><span class="letter">'+letters[display]+'</span><span class="optext">'+q.o[original]+'</span></button>').join("")+'</div></div><div class="q-nav"><button class="btn ghost" data-action="prev" '+(state.qIndex===0?"disabled":"")+'>← Previous</button><div class="small muted"><span>'+answered+' answered · '+(40-answered)+' remaining</span><span id="saveState" class="save-state">Saved</span></div><button class="btn" data-action="next">'+(state.qIndex===39?"Review & submit":"Next →")+'</button></div><details class="question-navigator"><summary>Question navigator · 40 questions <span>Open to jump to a question</span></summary><div class="q-grid">'+order.map((original,i)=>'<button class="'+(i===state.qIndex?"current ":"")+(state.answers[original]!=="-"?"answered ":"")+(state.flagged.includes(original)?"flagged":"")+'" data-action="jump" data-index="'+i+'">'+(i+1)+'</button>').join("")+'</div></details><div class="actions"><button class="btn ghost smallbtn" data-action="flag">'+(state.flagged.includes(qi)?"Remove flag":"Flag this question")+'</button><button class="btn red smallbtn" data-action="submit">Submit test</button></div><p class="small muted">Your answers are saved online as you work. Once submitted, you cannot change them.</p></section>';
  if(state.confirmSubmit){
    const unanswered=state.answers.split("").filter(x=>x==="-").length;
    main.insertAdjacentHTML("beforeend",'<div class="smart-modal-backdrop"><section class="smart-modal" role="dialog" aria-modal="true" aria-labelledby="submitTitle"><div class="modal-symbol">!</div><div class="eyebrow">SUBMISSION CHECK</div><h2 id="submitTitle">You are about to submit</h2><p>Take a moment to confirm that you have completed your work. Once submitted, you cannot change your answers.</p><div class="submit-summary"><div><b>'+(40-unanswered)+'/40</b><span>Answered</span></div><div class="'+(unanswered?'needs-attention':'')+'"><b>'+unanswered+'</b><span>Unanswered</span></div></div>'+(unanswered?'<p class="modal-warning">You still have '+unanswered+' unanswered question(s). You may go back and complete them.</p>':'<p class="modal-ready">All 40 questions have an answer.</p>')+'<div class="modal-actions"><button class="btn ghost" data-action="cancel-submit">Go back and review</button><button class="btn" data-action="continue-submit">Continue</button></div></section></div>');
  }
  if(state.finalSubmitConfirm){
    main.insertAdjacentHTML("beforeend",'<div class="smart-modal-backdrop"><section class="smart-modal" role="dialog" aria-modal="true" aria-labelledby="finalSubmitTitle"><div class="modal-symbol final">✓</div><div class="eyebrow">FINAL CONFIRMATION</div><h2 id="finalSubmitTitle">Submit your test now?</h2><p>This is your final confirmation. Your answers will be submitted for marking and you will no longer be able to edit them.</p><div class="modal-actions"><button class="btn ghost" data-action="cancel-final-submit">Not yet</button><button class="btn red" data-action="confirm-submit">Yes, submit my test</button></div></section></div>');
  }
  updateTimer();state.timerId=setInterval(updateTimer,1000);
}
function updateTimer(){const el=$("#timer");if(!el)return;const left=timeLeft();el.textContent=fmtTime(left);el.classList.toggle("danger",left<5*60000);if(left<=0){clearInterval(state.timerId);finishExam(true);}}
function queueSave(){clearTimeout(state.saveTimer);localStorage.setItem("midsem_y1_local_answers",state.answers);const status=$("#saveState");if(status){status.textContent="Saving…";status.className="save-state is-saving";}state.saveTimer=setTimeout(saveAnswers,250);}
async function saveAnswers(){
  try{const d=await api("save",{...studentPayload(),answers:state.answers});if(d.submitted&&d.attempt){state.attempt=d.attempt;await loadStudentResult();return;}const status=$("#saveState");if(status){status.textContent="Saved just now";status.className="save-state is-saved";}}
  catch(e){const status=$("#saveState");if(status){status.textContent="Not synced";status.className="save-state is-error";}toast("Could not sync your latest answer: "+e.message,"error");}
}
async function finishExam(auto=false,confirmed=false){
  clearInterval(state.timerId);clearTimeout(state.saveTimer);
  if(!auto&&!confirmed){state.confirmSubmit=true;state.finalSubmitConfirm=false;renderTest();return;}state.confirmSubmit=false;state.finalSubmitConfirm=false;state.submitting=true;
  try{
    const submitButton=main.querySelector("[data-action=confirm-submit]");if(submitButton){submitButton.disabled=true;submitButton.classList.add("is-loading");submitButton.textContent="Submitting your work…";}
    toast("Submitting your answers securely…");
    const d=await api("submit",{...studentPayload(),answers:state.answers});
    state.submitting=false;state.result=d.result;state.retakeAvailable=!!d.retake_available;state.retakeUsed=!!d.retake_used;state.answerKey=d.answer_key||null;localStorage.removeItem("midsem_y1_exam_progress");updateSettings(d.settings);toast(state.settings.retakes_enabled?"Your score has been submitted to your teacher. If you are not satisfied, you may re-attempt while your teacher keeps access open.":"Your score has been submitted to your teacher.","success");renderResult();
  }catch(e){state.submitting=false;toast(e.message||"Submission failed. Your saved answers are still available.","error");renderTest();}
}
async function loadStudentResult(){
  try{const d=await api("student_result",studentPayload());updateSettings(d.settings);state.retakeAvailable=!!d.retake_available;state.retakeUsed=!!d.retake_used;state.result=d.attempt;state.answerKey=d.answer_key||null;if(d.attempt&&d.attempt.status==="submitted")renderResult();else if(d.attempt){state.attempt=d.attempt;state.answers=d.attempt.answers;renderTest();}}
  catch(e){toast(e.message);}
}
function pct(score){return Math.round((Number(score||0)/40)*100);}
function remark(p){return p>=80?"Excellent":p>=70?"Very good":p>=60?"Good":p>=50?"Credit":p>=40?"Pass":"Needs improvement";}
function renderResult(){
  ensureMathFonts();
  setPage("result");clearInterval(state.timerId);
  const r=state.result||state.attempt,canScore=!!(state.settings.release_scores||state.settings.release_scripts),canScript=!!state.settings.release_scripts;
  const score=Number(r.score||0),p=pct(score);
  const breakdown=r.topic_breakdown||{};
  const topicHtml=Object.keys(DATA[r.subject].topics).map(w=>{const x=breakdown[w]||{correct:0,total:0};return '<tr><td>Week '+w+'</td><td>'+esc(DATA[r.subject].topics[w])+'</td><td><b>'+x.correct+'</b> / '+x.total+'</td></tr>';}).join("");
  main.innerHTML='<section class="panel"><div class="small muted">'+esc(r.full_name)+' · '+esc(r.class_name)+' · '+DATA[r.subject].title+'</div><div class="result-hero" style="margin-top:12px">'+(canScore?'<div class="score-big">'+score+' / 40</div><div class="remark">'+remark(p)+' · '+p+'%</div><div class="small muted" style="margin-top:7px">Score out of 20: '+(score/2).toFixed(1)+'</div>':'<div class="score-big" style="font-size:28px">Test submitted</div><div class="remark">Your teacher has not released the result yet.</div>')+'</div><div class="info-grid" style="margin-top:12px"><div class="info-box"><b>'+r.answers.replace(/-/g,"").length+' / 40</b><span>Questions answered</span></div><div class="info-box"><b>'+fmtTime(new Date(r.submitted_at||Date.now()).getTime()-new Date(r.started_at).getTime())+'</b><span>Time used</span></div><div class="info-box"><b>'+new Date(r.submitted_at||Date.now()).toLocaleDateString()+'</b><span>Submitted</span></div></div>'+(state.retakeAvailable&&state.settings.retakes_enabled?'<section class="panel retake-invitation" style="margin:16px 0 0;padding:16px;border:2px solid #d7b46a"><div class="eyebrow">OPTIONAL RE-ATTEMPT ACCESS IS OPEN</div><h3>Would you like to try again?</h3><p>Your submission has been received by your teacher. If you experienced technical difficulties or are not satisfied with your performance, you may re-attempt the examination.</p><p><b>Before you begin:</b> Read and understand the learner materials thoroughly. Set aside at least 1 hour 20 minutes of uninterrupted time and ensure you have a stable internet connection.</p><p><b>Please note:</b> You may re-attempt as many times as you need while your teacher keeps this access open. Each new submission becomes your latest official score. Your earlier attempts are retained for your teacher to review.</p><div class="actions"><button class="btn" data-action="retake-start">I am ready — re-attempt now</button></div></section>':state.settings.retakes_enabled?'':'<p class="small muted">Your score has been submitted to your teacher. Re-attempt access is currently locked.</p>')+(canScore?'<section class="panel" style="margin:16px 0 0;padding:14px"><h3>Score by topic</h3><div class="table-wrap"><table><tr><th>Topic</th><th>Week</th><th>Score</th></tr>'+topicHtml+'</table></div></section>':'')+'<div class="actions"><button class="btn secondary" data-action="refresh-result">Refresh my result</button>'+(canScore?'<button class="btn ghost" data-action="print-slip">Print result slip</button>':'')+(canScript?'<button class="btn gold" data-action="print-student-script">Print marked script & solutions</button>':'')+'<button class="btn gold" data-action="student-notes">Continue learning materials</button><button class="btn ghost" data-action="home">Home</button></div><p class="small muted">'+(canScript?"Your marked answers and worked solutions are now available.":canScore?"Your score has been released. The marked script will appear when your teacher releases it.":"Your script has been saved and marked. Your score and marked script will appear when your teacher releases them.")+'</p></section>';
}
function schoolHead(sub){return '<div class="school-head"><img src="'+"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20160%20160%22%3E%3Crect%20width%3D%22160%22%20height%3D%22160%22%20rx%3D%2228%22%20fill%3D%22%23172554%22%2F%3E%3Cpath%20d%3D%22M80%2012%20138%2034v42c0%2038-25%2061-58%2076C47%20137%2022%20114%2022%2076V34z%22%20fill%3D%22%23fff%22%2F%3E%3Cpath%20d%3D%22M80%2027%20124%2044v31c0%2028-18%2048-44%2062-26-14-44-34-44-62V44z%22%20fill%3D%22%23d4a72c%22%2F%3E%3Ctext%20x%3D%2280%22%20y%3D%2291%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%22%20font-size%3D%2238%22%20font-weight%3D%22bold%22%20fill%3D%22%23172554%22%3EAM%3C%2Ftext%3E%3C%2Fsvg%3E"+'" alt="crest"><div class="school-name">AKUSE METHODIST SENIOR HIGH / TECHNICAL SCHOOL<small>MATHEMATICS DEPARTMENT</small><small>'+esc(sub)+'</small></div><img src="'+"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20160%20160%22%3E%3Crect%20width%3D%22160%22%20height%3D%22160%22%20rx%3D%2228%22%20fill%3D%22%23172554%22%2F%3E%3Cpath%20d%3D%22M80%2012%20138%2034v42c0%2038-25%2061-58%2076C47%20137%2022%20114%2022%2076V34z%22%20fill%3D%22%23fff%22%2F%3E%3Cpath%20d%3D%22M80%2027%20124%2044v31c0%2028-18%2048-44%2062-26-14-44-34-44-62V44z%22%20fill%3D%22%23d4a72c%22%2F%3E%3Ctext%20x%3D%2280%22%20y%3D%2291%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%22%20font-size%3D%2238%22%20font-weight%3D%22bold%22%20fill%3D%22%23172554%22%3EAM%3C%2Ftext%3E%3C%2Fsvg%3E"+'" alt=""></div>';}
let activePrintFrame=null;
function printWrap(content){
  // Use an isolated print document so the live application layout cannot hide,
  // clip, or otherwise interfere with the marked script during browser printing.
  if(activePrintFrame){try{activePrintFrame.remove();}catch(e){}activePrintFrame=null;}
  const frame=document.createElement("iframe");
  frame.setAttribute("title","Print examination script");
  frame.setAttribute("aria-hidden","true");
  frame.style.cssText="position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:visible;";
  document.body.appendChild(frame);
  activePrintFrame=frame;
  const doc=frame.contentDocument;
  const styleLinks=Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(link=>{
    const el=doc.createElement("link");el.rel="stylesheet";el.href=link.href;return el;
  });
  const styleTags=Array.from(document.querySelectorAll("style")).map(style=>{
    const el=doc.createElement("style");el.textContent=style.textContent;return el;
  });
  doc.open();
  doc.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Marked Examination Script</title></head><body class="printing"><div id="printRoot" class="print-root"><div class="print-page">'+content+'</div></div></body></html>');
  doc.close();
  styleLinks.forEach(el=>doc.head.appendChild(el));
  styleTags.forEach(el=>doc.head.appendChild(el));
  const printStyle=doc.createElement("style");
  printStyle.textContent=`
    html,body{background:#fff!important;color:#111!important;margin:0!important;padding:0!important;width:100%!important;min-height:0!important}
    body.printing>*:not(#printRoot){display:none!important}
    body.printing #printRoot,.printing .print-root{display:block!important;visibility:visible!important}
    #printRoot{width:100%!important;overflow:visible!important}
    .print-page,.script-document{display:block!important;visibility:visible!important;width:100%!important;max-width:none!important;height:auto!important;overflow:visible!important}
    .script-columns{column-count:2;column-gap:7mm;column-rule:1px solid #bbb;column-fill:auto}
    .script-q{break-inside:avoid;page-break-inside:avoid}
    img,svg{max-width:100%;height:auto}
    @page{size:A4 portrait;margin:11mm 10mm 12mm}
    @media print{html,body{width:100%!important;margin:0!important;padding:0!important}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  `;
  doc.head.appendChild(printStyle);
  let printed=false;
  const cleanup=()=>{if(activePrintFrame===frame)activePrintFrame=null;try{frame.remove();}catch(e){}};
  frame.contentWindow.addEventListener("afterprint",cleanup,{once:true});
  const waitForReady=async()=>{
    try{
      if(doc.fonts&&doc.fonts.ready)await doc.fonts.ready;
      const sheets=Array.from(doc.querySelectorAll('link[rel="stylesheet"]'));
      await Promise.all(sheets.map(link=>new Promise(resolve=>{
        if(link.sheet)return resolve();
        link.addEventListener("load",resolve,{once:true});
        link.addEventListener("error",resolve,{once:true});
        setTimeout(resolve,2500);
      })));
      await Promise.all(Array.from(doc.images).map(img=>img.complete?Promise.resolve():new Promise(resolve=>{
        img.addEventListener("load",resolve,{once:true});img.addEventListener("error",resolve,{once:true});setTimeout(resolve,2000);
      })));
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(printed)return;printed=true;
        try{frame.contentWindow.focus();frame.contentWindow.print();}
        catch(e){cleanup();toast("The print window could not be opened. Please allow printing and try again.","error");}
      }));
    }catch(e){cleanup();toast("The marked script could not be prepared for printing. Please try again.","error");}
  };
  waitForReady();
}
window.addEventListener("afterprint",()=>document.body.classList.remove("printing"));
function printSlip(r){
 const score=Number(r.score||0),p=pct(score);
 printWrap(schoolHead("MID-SEMESTER TEST · RESULT SLIP")+'<h2>'+DATA[r.subject].title+'</h2><div class="score-large">'+score+' / 40 &nbsp; · &nbsp; '+(score/2).toFixed(1)+' / 20</div><div class="print-meta"><span><b>Name:</b> '+esc(r.full_name)+'</span><span><b>Class:</b> '+esc(r.class_name)+'</span><span><b>Telephone:</b> '+esc(r.student_phone||r.phone||"")+'</span><span><b>Remark:</b> '+remark(p)+' ('+p+'%)</span><span><b>Submitted:</b> '+new Date(r.submitted_at).toLocaleString()+'</span></div><div class="credit">Designed by Sir Isaac</div>');
}
function scriptHtml(r,keyRows){
 const keyMap={};(keyRows||[]).forEach(k=>keyMap[Number(k.question_no)-1]=k);
 const T=DATA[r.subject],score=Number(r.score||0),p=pct(score);
 const submittedAt=r.submitted_at?new Date(r.submitted_at):null;
 let out='<div class="script-document">'+schoolHead("MID-SEMESTER TEST · OFFICIAL MARKED SCRIPT · "+T.title.toUpperCase())+
 '<div class="script-title"><h1>'+T.title.toUpperCase()+'</h1><div class="script-subtitle">YEAR 1 · WEEKS 11–24 · OBJECTIVE ASSESSMENT</div></div>'+
 '<div class="script-score-panel"><div><span>MARK AWARDED</span><strong>'+score+' <small>/ 40</small></strong></div><div><span>SCORE OUT OF 20</span><strong>'+(score/2).toFixed(1)+' <small>/ 20</small></strong></div><div><span>PERCENTAGE</span><strong>'+p+'<small>%</small></strong></div><div><span>REMARK</span><strong class="script-remark">'+remark(p)+'</strong></div></div>'+
 '<div class="script-candidate"><div><b>STUDENT’S NAME</b><span>'+esc(r.full_name)+'</span></div><div><b>CLASS</b><span>'+esc(r.class_name)+'</span></div><div><b>TELEPHONE</b><span>'+esc(r.student_phone||r.phone||"—")+'</span></div><div><b>DATE SUBMITTED</b><span>'+(submittedAt?submittedAt.toLocaleString():"—")+'</span></div></div>'+
 '<div class="script-instructions"><b>EXAMINER’S MARKING:</b> The student’s chosen option is circled in red. A green tick identifies the correct answer. Each question is marked automatically against the official answer key. Worked explanations are printed beneath the relevant questions.</div>'+
 '<div class="script-columns">';
 T.qs.forEach((q,i)=>{
   const selected=(r.answers||"")[i]==="-"||!(r.answers||"")[i]?null:Number(r.answers[i]);
   const key=keyMap[i],correct=key&&key.correct_index!=null?Number(key.correct_index):null;
   const hasCorrect=Number.isInteger(correct)&&correct>=0&&correct<4;
   const isCorrect=selected!==null&&hasCorrect&&selected===correct;
   const options=q.o.map((o,j)=>{
     const picked=selected===j,answer=hasCorrect&&correct===j;
     return '<div class="script-option '+(picked?'is-selected ':'')+(answer?'is-answer':'')+'"><span class="script-option-letter '+(picked?'circled':'')+'">'+letters[j]+'</span><span class="script-option-text">'+o+'</span><span class="script-option-note">'+(picked?'STUDENT’S CHOICE':answer?'CORRECT ANSWER':'')+'</span></div>';
   }).join("");
   const solutions=key&&Array.isArray(key.solutions)?key.solutions.filter(x=>String(x??"").trim()):[];
   out+='<article class="script-q"><div class="script-q-heading"><span class="script-q-number">'+(i+1)+'</span><span class="script-q-week">WEEK '+esc(q.w??"—")+'</span><span class="script-q-mark '+(isCorrect?'mark-correct':selected===null?'mark-blank':'mark-wrong')+'">'+(selected===null?'NOT ANSWERED':isCorrect?'✓ CORRECT':'✗ INCORRECT')+'</span></div>'+
   '<div class="script-q-text">'+q.q+(q.f||"")+'</div><div class="script-options">'+options+'</div>'+
   (selected!==null?'<div class="script-student-answer"><b>STUDENT’S ANSWER:</b> '+letters[selected]+(q.o[selected]?' — '+q.o[selected]:'')+'</div>':'<div class="script-student-answer unanswered"><b>STUDENT’S ANSWER:</b> No response recorded.</div>')+
   (hasCorrect?'<div class="script-correct-answer"><b>OFFICIAL ANSWER:</b> '+letters[correct]+' — '+q.o[correct]+'</div>':'<div class="script-correct-answer unavailable"><b>OFFICIAL ANSWER:</b> Not available in the released marking key.</div>')+
   '<div class="script-solution"><b>WORKED SOLUTION / EXAMINER’S EXPLANATION</b>'+(solutions.length?'<ol>'+solutions.map(x=>'<li>'+x+'</li>').join("")+'</ol>':'<p class="solution-unavailable">No worked explanation was supplied for this question in the released answer key.</p>')+'</div></article>';
 });
 out+='</div><div class="script-final-summary"><div><b>FINAL SCORE</b><strong>'+score+' / 40</strong></div><div><b>SCORE OUT OF 20</b><strong>'+(score/2).toFixed(1)+'/20</strong></div><div><b>PERFORMANCE</b><strong>'+p+'% · '+remark(p)+'</strong></div></div><div class="script-signoff"><span>Teacher’s remarks: __________________________________________________</span><span>Teacher’s signature: __________________________</span></div><div class="credit">AKUSE METHODIST SENIOR HIGH / TECHNICAL SCHOOL · MATHEMATICS DEPARTMENT<br>Computer-marked examination script · Prepared for academic review</div></div>';
 return out;
}
function printStudentScript(){if(!state.result||!state.answerKey)return toast("The marked script has not been released yet.");ensureMathFonts();printWrap(scriptHtml(state.result,state.answerKey));}
function printPaper(subj){
 const T=DATA[subj];let out=schoolHead("MID-SEMESTER TEST · YEAR 1 (WEEKS 11–24)")+'<h2>'+T.title.toUpperCase()+' · OBJECTIVE TEST · 1 HOUR 20 MINUTES</h2><p style="font-size:11px"><b>Instructions:</b> Answer all questions. Each question is followed by four options lettered A to D. Choose the correct option for each question.</p>';
 T.qs.forEach((q,i)=>{out+='<div class="print-q"><b>'+(i+1)+'.</b><div>'+q.q+(q.f||"")+'<div class="opts">'+q.o.map((o,j)=>'<div class="print-opt"><b>'+letters[j]+'.</b><span>'+o+'</span></div>').join("")+'</div></div></div>';});
 out+='<div class="credit">Designed by Sir Isaac</div>';printWrap(out);
}
function printKey(subj,withSolutions){
 const T=DATA[subj],keys=(state.teacherData.answer_key||[]).filter(k=>k.subject===subj);let out=schoolHead("MID-SEMESTER TEST · ANSWER KEY")+'<h2>'+T.title.toUpperCase()+' · ANSWER KEY</h2><div class="key-grid">';
 keys.forEach(k=>{out+='<div><b>'+k.question_no+'.</b> '+letters[k.correct_index]+'</div>';});out+='</div>';
 if(withSolutions){keys.forEach(k=>{const q=T.qs[k.question_no-1];out+='<div class="solution"><b>Question '+k.question_no+' · Answer '+letters[k.correct_index]+'</b> ('+q.o[k.correct_index]+')<ol>'+k.solutions.map(x=>'<li>'+x+'</li>').join("")+'</ol></div>';});}
 out+='<div class="credit">Designed by Sir Isaac</div>';printWrap(out);
}
function teacherLoginScreen(){
  setPage("teacher-login");
  main.innerHTML='<section class="panel" style="max-width:480px;margin:30px auto"><button class="btn ghost smallbtn" data-action="home">← Back to student portal</button><h2 style="margin-top:16px">Teacher portal</h2><p class="muted small">Sign in to control the examination, release results and print scripts.</p><label for="teacherPassword">Teacher password</label><input id="teacherPassword" type="password" autocomplete="current-password" placeholder="Enter teacher password"><div id="teacherError"></div><div class="actions"><button class="btn" data-action="teacher-login">Sign in</button></div></section>';
  $("#teacherPassword").onkeydown=e=>{if(e.key==="Enter")teacherLogin();};
}
async function teacherLogin(){
  const pass=$("#teacherPassword")?.value||"",button=$('[data-action="teacher-login"]');
  if(button){button.disabled=true;button.classList.add("is-loading");button.textContent="Signing in…";}
  try{const d=await api("teacher_login",{password:pass});state.teacherToken=d.token;sessionStorage.setItem("midsem_y1_teacher_token",d.token);await ensureData();await loadTeacherData();}
  catch(e){const el=$("#teacherError");if(el)el.innerHTML='<div class="error">'+esc(e.message)+'</div>';}
  finally{if(button&&button.isConnected){button.disabled=false;button.classList.remove("is-loading");button.textContent="Sign in";}}
}
async function loadTeacherData(){
  if(state.teacherBusy)return;
  state.teacherBusy=true;
  try{const d=await api("teacher_data",{token:state.teacherToken});const snapshot=JSON.stringify(d);const changed=snapshot!==state.teacherRenderSnapshot;state.teacherData=d;updateSettings(d.settings);if(changed){state.teacherRenderSnapshot=snapshot;renderTeacher();}}
  catch(e){if(e.message.toLowerCase().includes("session")){toast(e.message);state.teacherToken="";sessionStorage.removeItem("midsem_y1_teacher_token");teacherLoginScreen();}}
  finally{state.teacherBusy=false;}
}
function isOtherClassRegistration(student){
  if(typeof student.is_other_class==="boolean")return student.is_other_class;
  const officialClasses=DATA?.classes?.[student.subject]||[];
  return !officialClasses.includes(student.class_name);
}
function matchesTeacherStudentFilter(student){
  if(student.subject!==state.filterSubject)return false;
  const other=isOtherClassRegistration(student);
  return state.filterClass==="__OTHER_CLASS__"?other:(!state.filterClass||(!other&&student.class_name===state.filterClass));
}
function filteredAttempts(){
  const d=state.teacherData;if(!d)return [];
  return d.attempts.filter(a=>a.subject===state.filterSubject&&(state.filterClass==="__OTHER_CLASS__"?!!a.is_other_class:(!state.filterClass||(!a.is_other_class&&a.class_name===state.filterClass))));
}
function renderTeacher(){
  const wasAlreadyOnTeacherPage=state.page==="teacher";
  const previousWindowScroll=window.scrollY;
  const previousPanelScroll=[...main.querySelectorAll(".table-wrap")].map((el,index)=>({index,top:el.scrollTop,left:el.scrollLeft}));
  setPage("teacher");
  const d=state.teacherData,L=filteredAttempts(),allAttempts=d.attempts,submitted=allAttempts.filter(a=>a.status==="submitted").length,active=allAttempts.filter(a=>a.status==="in_progress").length;
  const roster=d.roster.filter(x=>x.subject===state.filterSubject&&state.filterClass!=="__OTHER_CLASS__"&&(!state.filterClass||x.class_name===state.filterClass));
  const registered=d.students.filter(matchesTeacherStudentFilter);
  const identityCounts=registered.reduce((acc,s)=>{const k=String(s.class_name).trim().toLowerCase()+"|"+String(s.full_name).trim().toLowerCase();(acc[k]||(acc[k]={name:s.full_name,class_name:s.class_name,items:[]})).items.push(s);return acc;},{});
  const possibleDuplicates=Object.values(identityCounts).filter(g=>g.items.length>1);
  const historyRows=(d.attempt_history||[]).filter(h=>h.subject===state.filterSubject&&(!state.filterClass||(state.filterClass==="__OTHER_CLASS__"?!!h.attempt_data?.is_other_class:(!h.attempt_data?.is_other_class&&h.attempt_data?.class_name===state.filterClass))));
  main.innerHTML=(possibleDuplicates.length?'<section class="panel"><div class="error"><b>Possible duplicate registrations detected</b><p>'+possibleDuplicates.map(g=>esc(g.name)+' · '+esc(g.class_name)+' ('+g.items.length+' registrations)').join(' · ')+'</p><p class="small">Review the telephone numbers in the registration table below. Delete only records confirmed to be duplicates.</p></div></section>':'')+'<section class="panel"><div class="exam-head"><div><div class="small muted">ADMINISTRATION</div><h2 style="margin:4px 0">Teacher dashboard</h2><div class="admin-exam-state '+(state.settings.exam_open?"is-on":"is-off")+'" id="adminExamState"><span class="state-pulse"></span><b>TEST '+(state.settings.exam_open?"ON · OPEN":"OFF · CLOSED")+'</b><small>'+(state.settings.exam_open?"Students can start the examination.":"Students cannot start a new attempt.")+'</small></div></div><div class="actions" style="margin:0"><button class="btn ghost smallbtn" data-action="teacher-refresh">Refresh</button><button class="btn ghost smallbtn" data-action="teacher-logout">Log out</button></div></div><div class="info-grid" style="margin-top:14px"><div class="info-box"><b>'+submitted+'</b><span>Submitted scripts</span></div><div class="info-box"><b>'+active+'</b><span>In-progress tests</span></div><div class="info-box"><b>'+d.students.length+'</b><span>Registered students (all subjects)</span></div></div></section>'+
  '<section class="panel"><h3>Examination controls</h3><p class="small muted">These settings apply to every student on every device. Changes take effect immediately.</p>'+settingRow("exam_open","Open / close the test","When OFF, students cannot start a new attempt. Students already writing may finish or continue saving until their time expires.")+settingRow("release_scores","Allow students to view their scores","Students can see their score out of 40, score out of 20 and topic analysis.")+settingRow("release_scripts","Allow students to view and print marked scripts","Students can view correct answers, worked solutions and print their marked scripts.")+settingRow("retakes_enabled","Allow student re-attempts","When ON, students may re-attempt as many times as they need after submitting, until you turn this setting OFF. Each latest submission becomes the official score, and all earlier attempts are retained for comparison.")+'</section>'+
  '<section class="panel"><div class="exam-head"><div><h3>Student submissions</h3><p class="small muted">Filter, inspect and print results from the central database.</p></div></div><div class="field-row"><div><label>Subject</label><select id="filterSubject"><option value="m" '+(state.filterSubject==="m"?"selected":"")+'>Mathematics</option><option value="am" '+(state.filterSubject==="am"?"selected":"")+'>Additional Mathematics</option></select></div><div><label>Class</label><select id="filterClass"><option value="">All classes</option>'+DATA.classes[state.filterSubject].map(c=>'<option value="'+esc(c)+'" '+(state.filterClass===c?"selected":"")+'>'+esc(c)+'</option>').join("")+'<option value="__OTHER_CLASS__" '+(state.filterClass==="__OTHER_CLASS__"?"selected":"")+'>Other Class · all self-entered classes</option></select></div></div><div class="actions"><button class="btn smallbtn" data-action="print-sheet">Print score sheet</button><button class="btn ghost smallbtn" data-action="print-other-register">Print all Other Class students</button><button class="btn gold smallbtn" data-action="print-all-scripts">Print marked scripts (all shown)</button><button class="btn ghost smallbtn" data-action="export-csv">Export CSV</button><button class="btn ghost smallbtn" data-action="print-missing">Print not-yet-submitted list</button></div><div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>#</th><th>Student</th><th>Class</th><th>Telephone</th><th>Status</th><th>Score /40</th><th></th></tr></thead><tbody>'+L.map((a,i)=>'<tr><td>'+(i+1)+'</td><td><b>'+esc(a.full_name)+'</b></td><td>'+(a.is_other_class?'Other Class · '+esc(a.class_name):esc(a.class_name))+'</td><td>'+esc(a.student_phone)+'</td><td><span class="status '+(a.status==="submitted"?"ok":"wait")+'">'+(a.status==="submitted"?"Submitted":((d.attempt_history||[]).some(h=>h.student_phone===a.student_phone)?"Re-attempting":"In progress"))+'</span></td><td>'+(a.status==="submitted"?a.score:"—")+'</td><td>'+(a.status==="submitted"?'<button class="btn ghost smallbtn" data-action="print-one" data-phone="'+esc(a.student_phone)+'">Print script</button>':"")+'</td></tr>').join("")+'</tbody></table></div><p class="small muted">'+L.length+' registered attempts shown. Students without an attempt are listed below.</p></section>'+
  (historyRows.length?'<section class="panel"><h3>Attempt history comparison</h3><p class="small muted">Every earlier submission is retained here. The current attempt is shown separately in the registrations table.</p><div class="table-wrap"><table><tr><th>Student</th><th>Class</th><th>Original /40</th><th>Latest /40</th><th>Change</th><th>Latest status</th></tr>'+historyRows.map(h=>{const old=h.attempt_data||{},latest=d.attempts.find(a=>a.student_phone===h.student_phone),before=Number(old.score||0),after=Number(latest?.score||0),delta=after-before;return '<tr><td><b>'+esc(old.full_name||h.student_phone)+'</b></td><td>'+esc(old.class_name||"—")+'</td><td>'+before+'</td><td>'+(latest?.score??"—")+'</td><td>'+(delta>0?"+":"")+delta+'</td><td>'+(latest?.status==="submitted"?"Submitted":"In progress")+'</td></tr>';}).join("")+'</table></div></section>':'')+
  '<section class="panel"><div class="exam-head"><div><h3>Manage student registrations and attempts</h3><p class="small muted">Select one or more students. Deleting a student also removes that student’s submitted or in-progress attempt.</p></div></div><div class="bulk-toolbar"><div><b>'+registered.length+' students in this filter</b><small><span id="selectedStudentCount">'+state.selectedStudents.filter(phone=>registered.some(s=>s.phone===phone)).length+'</span> selected</small></div><button class="btn btn-danger smallbtn" data-action="bulk-delete-students" '+(state.selectedStudents.some(phone=>registered.some(s=>s.phone===phone))?'':'disabled')+'>Delete selected students</button></div><div class="table-wrap"><table><thead><tr><th><input type="checkbox" data-select-all-students aria-label="Select all students" '+(registered.length>0&&registered.every(s=>state.selectedStudents.includes(s.phone))?'checked':'')+'></th><th>Student</th><th>Class</th><th>Telephone</th><th>Registered</th><th>Attempt</th><th>Score /40</th><th>Admin actions</th></tr></thead><tbody>'+registered.map(s=>{const a=d.attempts.find(x=>x.student_phone===s.phone);return '<tr><td><input type="checkbox" data-select-student="'+esc(s.phone)+'" aria-label="Select '+esc(s.full_name)+'" '+(state.selectedStudents.includes(s.phone)?'checked':'')+'></td><td><b>'+esc(s.full_name)+'</b></td><td>'+(isOtherClassRegistration(s)?'Other Class · '+esc(s.class_name):esc(s.class_name))+'</td><td>'+esc(s.phone)+'</td><td>'+new Date(s.created_at).toLocaleString()+'</td><td>'+(a?(a.status==="submitted"?"Submitted":((d.attempt_history||[]).some(h=>h.student_phone===s.phone)?"Re-attempting":"In progress")):"Not started")+'</td><td>'+(a&&a.status==="submitted"?a.score:"—")+'</td><td><div class="actions" style="margin:0;gap:6px"><button class="btn ghost smallbtn" data-action="manage-student" data-mode="reset" data-phone="'+esc(s.phone)+'">Reset</button><button class="btn smallbtn btn-danger" data-action="manage-student" data-mode="delete" data-phone="'+esc(s.phone)+'">Delete</button></div></td></tr>';}).join("")+'</tbody></table></div><p class="small muted">Reset clears one attempt but keeps the registration. Delete removes the registration and all associated attempt data; the official class-register entry remains.</p></section>'+  '<section class="panel"><h3>Teacher print resources</h3><div class="grid2"><div><b>Mathematics</b><div class="actions"><button class="btn ghost smallbtn" data-action="paper" data-subject="m">Question paper</button><button class="btn ghost smallbtn" data-action="key" data-subject="m">Answer key + solutions</button></div></div><div><b>Additional Mathematics</b><div class="actions"><button class="btn ghost smallbtn" data-action="paper" data-subject="am">Question paper</button><button class="btn ghost smallbtn" data-action="key" data-subject="am">Answer key + solutions</button></div></div></div></section>';
  $("#filterSubject").onchange=e=>{state.filterSubject=e.target.value;state.filterClass="";state.selectedStudents=[];renderTeacher();};
  $("#filterClass").onchange=e=>{state.filterClass=e.target.value;state.selectedStudents=[];renderTeacher();};
  if(wasAlreadyOnTeacherPage){requestAnimationFrame(()=>{window.scrollTo(0,previousWindowScroll);const panels=main.querySelectorAll(".table-wrap");previousPanelScroll.forEach(saved=>{const el=panels[saved.index];if(el){el.scrollTop=saved.top;el.scrollLeft=saved.left;}});});}
}
function updateStudentSelectionUI(){
  const registered=state.teacherData?.students?.filter(matchesTeacherStudentFilter)||[];
  state.selectedStudents=state.selectedStudents.filter(phone=>registered.some(s=>s.phone===phone));
  const count=state.selectedStudents.length,label=$("#selectedStudentCount"),button=$('[data-action="bulk-delete-students"]'),all=$("[data-select-all-students]");
  if(label)label.textContent=String(count);
  if(button)button.disabled=count===0;
  if(all)all.checked=registered.length>0&&registered.every(s=>state.selectedStudents.includes(s.phone));
}
function requestBulkStudentDelete(){
  const phones=state.selectedStudents.slice();
  const selected=state.teacherData?.students?.filter(s=>phones.includes(s.phone))||[];
  if(!selected.length){toast("Select at least one student to delete.");return;}
  const submitted=state.teacherData.attempts.filter(a=>phones.includes(a.student_phone)&&a.status==="submitted").length;
  const active=state.teacherData.attempts.filter(a=>phones.includes(a.student_phone)&&a.status==="in_progress").length;
  state.pendingStudentAction={phones:selected.map(s=>s.phone),mode:"bulk_delete"};
  const overlay=document.createElement("div");overlay.className="student-action-overlay";
  overlay.innerHTML='<div class="student-action-card" role="dialog" aria-modal="true" aria-labelledby="studentActionTitle"><h3 id="studentActionTitle">Delete '+selected.length+' selected student'+(selected.length===1?'':'s')+'?</h3><p><b>'+selected.length+' registration(s)</b> selected · '+submitted+' submitted attempt(s) · '+active+' in-progress attempt(s).</p><p>This will permanently delete the selected student registrations and every associated attempt, including submitted scripts. Those deleted submissions will no longer be counted. The official class-register entries will remain, so the students can register again later.</p><div class="actions"><button class="btn ghost smallbtn" data-action="cancel-student-action">Cancel</button><button class="btn btn-danger smallbtn" data-action="confirm-student-action">Yes, delete all selected</button></div></div>';
  const prior=main.querySelector(".student-action-overlay");if(prior)prior.remove();main.appendChild(overlay);
}
function requestStudentAction(phone,mode){
  const student=state.teacherData?.students?.find(s=>s.phone===phone);
  if(!student)return;
  state.pendingStudentAction={phone,mode};
  const prior=main.querySelector(".student-action-overlay");if(prior)prior.remove();
  const isReset=mode==="reset";
  const overlay=document.createElement("div");
  overlay.className="student-action-overlay";
  overlay.innerHTML='<div class="student-action-card" role="dialog" aria-modal="true" aria-labelledby="studentActionTitle"><h3 id="studentActionTitle">'+(isReset?"Reset student attempt?":"Delete student attempt?")+'</h3><p><b>'+esc(student.full_name)+'</b> · '+esc(student.class_name)+'</p><p>'+(isReset?"All saved answers, the score and the current attempt will be cleared. The student's class-register entry stays, and the student must sign in again.":"The attempt and student login registration will be deleted. The student's name remains on the class register and the student can register again with the same details.")+'</p><div class="actions"><button class="btn ghost smallbtn" data-action="cancel-student-action">Cancel</button><button class="btn '+(isReset?'':'btn-danger')+' smallbtn" data-action="confirm-student-action">'+(isReset?"Yes, reset attempt":"Yes, delete record")+'</button></div></div>';
  main.appendChild(overlay);
}
async function confirmStudentAction(){
  const pending=state.pendingStudentAction;if(!pending)return;
  const btn=main.querySelector('[data-action="confirm-student-action"]');if(btn)btn.disabled=true;
  try{
    const result=pending.mode==="bulk_delete"
      ?await api("teacher_manage_students",{token:state.teacherToken,phones:pending.phones})
      :await api("teacher_manage_student",{token:state.teacherToken,phone:pending.phone,mode:pending.mode});
    state.pendingStudentAction=null;state.selectedStudents=[];
    await loadTeacherData();
    toast(result.message||(pending.mode==="reset"?"Student attempt reset.":"Student record deleted."),"success");
  }catch(err){if(btn)btn.disabled=false;toast(err.message||"The student action could not be completed.");}
}
function settingRow(key,title,desc){
  const on=!!state.settings[key];
  return '<div class="switch-row setting-row '+(on?'is-on':'is-off')+'" data-setting-row="'+key+'"><div class="setting-copy"><b>'+title+'</b><small>'+desc+'</small><div class="setting-live '+(on?'is-on':'is-off')+'" data-setting-state="'+key+'"><i></i><strong>'+(on?'ON':'OFF')+'</strong><span>'+(on?'Active':'Inactive')+'</span></div></div><label class="toggle"><input type="checkbox" data-setting="'+key+'" '+(on?"checked":"")+'><span></span></label></div>';
}
function paintSettingState(key,on){
  const row=main.querySelector('[data-setting-row="'+key+'"]'),badge=main.querySelector('[data-setting-state="'+key+'"]');
  if(row){row.classList.toggle("is-on",!!on);row.classList.toggle("is-off",!on);}
  if(badge){badge.classList.toggle("is-on",!!on);badge.classList.toggle("is-off",!on);badge.innerHTML='<i></i><strong>'+(on?'ON':'OFF')+'</strong><span>'+(on?'Active':'Inactive')+'</span>';}
}
async function changeSetting(el){
  const key=el.dataset.setting,value=el.checked,previous=!value;
  el.disabled=true;state.settings={...state.settings,[key]:value};paintSettingState(key,value);
  toast(value?'Turning ON…':'Turning OFF…');
  try{
    const d=await api("teacher_settings",{token:state.teacherToken,[key]:value});
    updateSettings(d.settings);
    const adminState=main.querySelector("#adminExamState");
    if(adminState&&key==="exam_open"){adminState.className="admin-exam-state "+(state.settings.exam_open?"is-on":"is-off");adminState.innerHTML='<span class="state-pulse"></span><b>TEST '+(state.settings.exam_open?"ON · OPEN":"OFF · CLOSED")+'</b><small>'+(state.settings.exam_open?"Students can start the examination.":"Students cannot start a new attempt.")+'</small>';}
    paintSettingState(key,!!state.settings[key]);
    toast((key==="exam_open"?"The examination":key==="release_scores"?"Score release":key==="release_scripts"?"Marked-script release":"Re-attempt access")+(value?' is now ON.':' is now OFF.'),"success");
  }catch(e){state.settings={...state.settings,[key]:previous};el.checked=previous;paintSettingState(key,previous);toast(e.message||"The setting could not be changed.","error");}
  finally{if(el.isConnected)el.disabled=false;}
}
function printOtherClassRegister(){
  const L=state.teacherData.students.filter(isOtherClassRegistration).sort((a,b)=>a.subject.localeCompare(b.subject)||a.class_name.localeCompare(b.class_name)||a.full_name.localeCompare(b.full_name));
  if(!L.length)return toast("There are no Other Class registrations yet.");
  let out=schoolHead("MID-SEMESTER TEST · OTHER CLASS REGISTER")+'<h2>OTHER CLASS STUDENTS · ALL SUBJECTS</h2><p class="small muted">All students who selected “My class is not listed” in Mathematics or Additional Mathematics are printed together here. Their typed class names are retained for reference.</p><table><tr><th>#</th><th>Student name</th><th>Subject</th><th>Class entered</th><th>Telephone</th></tr>';
  L.forEach((s,i)=>{out+='<tr><td>'+(i+1)+'</td><td>'+esc(s.full_name)+'</td><td>'+DATA[s.subject].title+'</td><td>'+esc(s.class_name)+'</td><td>'+esc(s.phone)+'</td></tr>';});
  out+='</table><div class="credit">Total: '+L.length+' Other Class registration(s) · Designed by Sir Isaac</div>';
  printWrap(out);
}
function printScoreSheet(){
  const L=filteredAttempts().filter(a=>a.status==="submitted"),sub=DATA[state.filterSubject].title;
  if(!L.length)return toast("There are no submitted scripts to print for this filter.");
  let out=schoolHead("MID-SEMESTER TEST · SCORE SHEET")+'<h2>'+sub+(state.filterClass==="__OTHER_CLASS__"?" · OTHER CLASS (ALL SELF-ENTERED CLASSES)":(state.filterClass?" · "+esc(state.filterClass):" · ALL OFFICIAL CLASSES"))+'</h2><table><tr><th>#</th><th>Student</th><th>Class</th><th>Telephone</th><th>Score /40</th><th>Score /20</th><th>Remark</th></tr>';
  L.forEach((a,i)=>{const p=pct(a.score);out+='<tr><td>'+(i+1)+'</td><td>'+esc(a.full_name)+'</td><td>'+(a.is_other_class?'Other Class · '+esc(a.class_name):esc(a.class_name))+'</td><td>'+esc(a.student_phone)+'</td><td>'+a.score+'</td><td>'+(a.score/2).toFixed(1)+'</td><td>'+remark(p)+'</td></tr>';});
  out+='</table><div class="credit">Designed by Sir Isaac</div>';printWrap(out);
}
function printAllScripts(){
  const L=filteredAttempts().filter(a=>a.status==="submitted"),keys=state.teacherData.answer_key.filter(k=>k.subject===state.filterSubject);
  if(!L.length)return toast("There are no submitted scripts to print for this filter.");
  printWrap(L.map(a=>scriptHtml(a,keys)).join('<div style="page-break-after:always"></div>'));
}
function printMissing(){
  if(state.filterClass==="__OTHER_CLASS__")return toast("Other Class students do not have an official class register. Use the Other Class register printout instead.");
  const done=new Set(state.teacherData.attempts.filter(a=>a.subject===state.filterSubject&&a.status==="submitted").map(a=>a.class_name+"|"+a.full_name));
  const roster=state.teacherData.roster.filter(r=>r.subject===state.filterSubject&&(!state.filterClass||r.class_name===state.filterClass));
  const groups={};roster.forEach(r=>{if(!done.has(r.class_name+"|"+r.full_name)){(groups[r.class_name]||(groups[r.class_name]=[])).push(r.full_name);}});
  let out=schoolHead("MID-SEMESTER TEST · NOT YET SUBMITTED")+'<h2>'+DATA[state.filterSubject].title+'</h2>';
  Object.keys(groups).forEach(c=>{out+='<h3>'+esc(c)+' · '+groups[c].length+' students</h3><table><tr><th>#</th><th>Student name</th></tr>'+groups[c].map((n,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(n)+'</td></tr>').join("")+'</table>';});
  if(!Object.keys(groups).length)out+='<p>All students on this class register have submitted.</p>';
  printWrap(out);
}
function exportCsv(){
  const L=filteredAttempts(),rows=[["No","Student","Class","Telephone","Subject","Status","Score /40","Score /20","Submitted"]];
  L.forEach((a,i)=>rows.push([i+1,a.full_name,a.class_name,a.student_phone,DATA[a.subject].title,a.status,a.score??"",a.score==null?"":a.score/2,a.submitted_at||""]));
  const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");
  const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="mid-semester-"+state.filterSubject+"-results.csv";a.click();URL.revokeObjectURL(u);
}
async function teacherLogout(){try{await api("teacher_logout",{token:state.teacherToken});}catch(e){}state.teacherToken="";state.teacherData=null;state.teacherRenderSnapshot=null;sessionStorage.removeItem("midsem_y1_teacher_token");home();}
main.addEventListener("click",async e=>{
  const b=e.target.closest("[data-action]");if(!b)return;
  const a=b.dataset.action;
  try{
    if(a==="home"){home();return;}
    if(a==="register-screen"){await ensureData();state.studentName="";state.phone="";registerScreen();return;}
    if(a==="subject"){state.subject=b.dataset.subject;state.className=DATA.classes[state.subject][0];state.studentName="";state.otherClassMode=false;state.otherClassName="";registerScreen();return;}
    if(a==="official-class"){state.otherClassMode=false;state.className=DATA.classes[state.subject][0];state.studentName="";state.otherClassName="";registerScreen();return;}
     if(a==="other-class"){state.otherClassMode=!state.otherClassMode;state.className=state.otherClassMode?"":DATA.classes[state.subject][0];state.studentName="";state.otherClassName="";registerScreen();return;}
    if(a==="pick-name"){chooseName(b.dataset.name);return;}
    if(a==="register"){await registerStudent();return;}
    if(a==="continue"){await continueStudent();return;}
    if(a==="student-notes"){await ensureData();if(state.student)renderNotes();return;}
    if(a==="begin-exam"){await beginExam(false);return;}
    if(a==="retake-start"){if(!state.retakeAvailable||!state.settings.retakes_enabled)return toast("Re-attempt access has been locked by your teacher.");if(!window.confirm("You are about to start another attempt. Make sure you have at least 1 hour 20 minutes free, a stable connection and no interruptions. You may re-attempt again after submitting, as long as your teacher keeps re-attempt access open. Continue?"))return;await beginExam(true);return;}
    if(a==="answer"){const order=state.attempt.question_order,qi=order[state.qIndex],orig=String(b.dataset.option);state.answers=state.answers.slice(0,qi)+orig+state.answers.slice(qi+1);main.querySelectorAll(".option").forEach(option=>option.classList.toggle("selected",option.dataset.option===orig));const answered=state.answers.split("").filter(x=>x!=="-").length;const progress=main.querySelector(".progress i");if(progress)progress.style.width=(answered/40*100)+"%";const summary=main.querySelector(".q-nav .small");if(summary){const span=summary.querySelector("span");if(span)span.textContent=answered+" answered · "+(40-answered)+" remaining";else summary.textContent=answered+" answered · "+(40-answered)+" remaining";}const grid=main.querySelector('.q-grid [data-index="'+state.qIndex+'"]');if(grid)grid.classList.add("answered");queueSave();return;}
    if(a==="prev"){state.qIndex=Math.max(0,state.qIndex-1);persistExamPosition();renderTest();return;}
    if(a==="next"){if(state.qIndex===39){state.confirmSubmit=true;renderTest();}else{state.qIndex++;persistExamPosition();renderTest();}return;}
    if(a==="jump"){state.qIndex=Number(b.dataset.index);persistExamPosition();renderTest();return;}
    if(a==="flag"){const qi=state.attempt.question_order[state.qIndex];if(state.flagged.includes(qi))state.flagged=state.flagged.filter(x=>x!==qi);else state.flagged.push(qi);localStorage.setItem("midsem_y1_flags",JSON.stringify(state.flagged));persistExamPosition();renderTest();return;}
    if(a==="submit"){state.confirmSubmit=true;state.finalSubmitConfirm=false;renderTest();return;}
    if(a==="cancel-submit"){state.confirmSubmit=false;renderTest();return;}
    if(a==="continue-submit"){state.confirmSubmit=false;state.finalSubmitConfirm=true;renderTest();return;}
    if(a==="cancel-final-submit"){state.finalSubmitConfirm=false;state.confirmSubmit=true;renderTest();return;}
    if(a==="confirm-submit"){await finishExam(false,true);return;}
    if(a==="refresh-result"){await loadStudentResult();return;}
    if(a==="print-slip"){if(state.result&&state.result.score!=null)printSlip(state.result);return;}
    if(a==="print-student-script"){printStudentScript();return;}
    if(a==="teacher-open"){teacherLoginScreen();return;}
    if(a==="teacher-login"){await teacherLogin();return;}
    if(a==="teacher-refresh"){await loadTeacherData();return;}
    if(a==="teacher-logout"){await teacherLogout();return;}
    if(a==="print-sheet"){printScoreSheet();return;}
     if(a==="print-other-register"){printOtherClassRegister();return;}
    if(a==="print-all-scripts"){printAllScripts();return;}
    if(a==="print-missing"){printMissing();return;}
    if(a==="export-csv"){exportCsv();return;}
    if(a==="print-paper"){printPaper(b.dataset.subject);return;}
    if(a==="print-key"){printKey(b.dataset.subject,true);return;}
    if(a==="print-one"){const attempt=state.teacherData.attempts.find(x=>x.student_phone===b.dataset.phone);if(attempt)printWrap(scriptHtml(attempt,state.teacherData.answer_key.filter(k=>k.subject===attempt.subject)));return;}
    if(a==="manage-student"){requestStudentAction(b.dataset.phone,b.dataset.mode);return;}
    if(a==="bulk-delete-students"){requestBulkStudentDelete();return;}
    if(a==="cancel-student-action"){state.pendingStudentAction=null;const modal=main.querySelector(".student-action-overlay");if(modal)modal.remove();return;}
    if(a==="confirm-student-action"){await confirmStudentAction();return;}
  }catch(err){toast(err.message||"Something went wrong.");}
});
main.addEventListener("change",e=>{
  if(e.target.matches("[data-setting]"))changeSetting(e.target);
  if(e.target.matches("[data-select-student]")){
    const phone=e.target.dataset.selectStudent;
    state.selectedStudents=e.target.checked?[...new Set([...state.selectedStudents,phone])]:state.selectedStudents.filter(x=>x!==phone);
    updateStudentSelectionUI();
  }
  if(e.target.matches("[data-select-all-students]")){
    const registered=state.teacherData?.students?.filter(s=>s.subject===state.filterSubject&&(!state.filterClass||s.class_name===state.filterClass))||[];
    state.selectedStudents=e.target.checked?registered.map(s=>s.phone):[];
    main.querySelectorAll("[data-select-student]").forEach(x=>x.checked=e.target.checked);
    updateStudentSelectionUI();
  }
});
main.addEventListener("input",e=>{if(e.target.id==="nameSearch")renderNameList();});
document.querySelector(".topbar [data-top=teacher]").addEventListener("click",()=>teacherLoginScreen());
async function init(){
  // Keep the landing page light. Load the large question bank only when a student or teacher needs it.
  home();
  if(state.teacherToken){try{await ensureData();await loadTeacherData();}catch(e){toast(e.message,"error");}return;}
  if(state.token&&state.student){try{await ensureData();await continueStudent();}catch(e){toast(e.message,"error");}return;}
}
init();
})();