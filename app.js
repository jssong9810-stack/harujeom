const $=s=>document.querySelector(s), app=$('#app');
const CFG=window.HARUJEOM_CONFIG||{};
const COLORS=['#121212','#2b50ff','#ff5b3a','#ffc21a','#2fbf71','#5ac8fa','#a15cff','#b9b4aa'];
const QUESTIONS=['오늘은 어떤 하루였나요?','오늘 처음 해본 일이 있었나요?','오늘의 소리 하나를 적어본다면?','오늘 가장 오래 머문 장면은?','오늘 고마웠던 순간은?','오늘의 색은 무엇이었나요?','내일의 나에게 한 줄 남긴다면?'];
let state=blankState(), identity=localStorage.getItem('harujeom-identity')||'me', unlocked=false;
let view='today', owner='me', mode='float', cursor=parseDate(todayStr()), monthCursor=new Date(cursor.getFullYear(),cursor.getMonth(),1);
let playing=false, saveTimer=null, pendingMedia=null, editing=null, nineTimer=null;

function blankState(){return {passwordHash:'',names:{me:'준석',partner:'서연'},settings:{musicApp:'youtube-music'},days:{}}}
function blankDay(){return {song:{title:'',artist:'',link:''},title:'',answer:'',hidden:false,moments:[]}}
function pad(n){return String(n).padStart(2,'0')}
function fmt(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function todayStr(){return fmt(new Date())}
function parseDate(s){const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8)}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200)}
async function hash(text){const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('harujeom:'+text));return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function backendOn(){return !!(CFG.supabaseUrl&&CFG.supabaseAnonKey)}
function headers(){return {apikey:CFG.supabaseAnonKey,Authorization:'Bearer '+CFG.supabaseAnonKey,'Content-Type':'application/json'}}

async function loadState(){
  if(backendOn()){
    try{
      const r=await fetch(`${CFG.supabaseUrl}/rest/v1/harujeom_state?id=eq.${encodeURIComponent(CFG.stateId||'main')}&select=data`,{headers:headers()});
      if(!r.ok) throw new Error(r.status);
      const rows=await r.json();
      if(rows[0]?.data&&Object.keys(rows[0].data).length){state=normalize(rows[0].data);localStorage.setItem('harujeom-state',JSON.stringify(state));return}
    }catch(e){console.warn('Supabase load failed, using local',e);toast('백엔드 연결 실패 · 이 기기 기록으로 열었어요')}
  }
  try{state=normalize(JSON.parse(localStorage.getItem('harujeom-state')||'{}'))}catch{state=blankState()}
}
function normalizeMoment(m){
  m=m||{};
  const media=m.media||m.photo||m.video||'';
  let mediaType=m.mediaType||(m.photo?'photo':m.video?'video':'');
  if(!media)mediaType='';
  if(mediaType!=='photo'&&mediaType!=='video')mediaType='';
  const pos=m.pos||(m.posX!=null&&m.posY!=null?{x:m.posX,y:m.posY}:null);
  return {id:m.id||uid(),time:m.time||'12:00',color:m.color||COLORS[1],size:m.size??50,memo:m.memo??m.caption??'',media,mediaType,pos};
}
function normalize(s){
  const b=blankState(),days={};
  for(const[date,byWho]of Object.entries(s.days||{})){
    days[date]={};
    for(const[who,day]of Object.entries(byWho||{})){
      days[date][who]={...blankDay(),...day,song:{...blankDay().song,...(day.song||{})},moments:(day.moments||[]).map(normalizeMoment)};
    }
  }
  return {...b,...s,names:{me:'준석',partner:'서연'},settings:{...b.settings,...(s.settings||{})},days};
}
function momentMedia(m,videoAttrs='muted playsinline'){
  if(!m.media)return '';
  if(m.mediaType==='photo')return `<img src="${m.media}" alt="">`;
  if(m.mediaType==='video')return `<video src="${m.media}" ${videoAttrs}></video>`;
  return '';
}
function save(){
  localStorage.setItem('harujeom-state',JSON.stringify(state));
  if(!backendOn())return;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(async()=>{
    try{
      const r=await fetch(`${CFG.supabaseUrl}/rest/v1/harujeom_state`,{method:'POST',headers:{...headers(),Prefer:'resolution=merge-duplicates'},body:JSON.stringify({id:CFG.stateId||'main',data:state,updated_at:new Date().toISOString()})});
      if(!r.ok)throw new Error(r.status);
    }catch(e){console.warn('Supabase save failed',e);toast('공유 저장 실패 · 이 기기에는 저장됐어요')}
  },500);
}
function dayData(date,who){state.days[date]=state.days[date]||{};state.days[date][who]=state.days[date][who]||blankDay();return state.days[date][who]}
function peekDay(date,who){return state.days[date]?.[who]||blankDay()}
function other(who){return who==='me'?'partner':'me'}

function render(){
  if(!unlocked)return renderLock();
  if(view==='month')return renderMonth();
  renderToday();
}
function renderLock(){
  const setup=!state.passwordHash;
  app.innerHTML=`<section class="lock">
    <div class="brand"><i></i>하루점</div>
    <h1>${setup?'둘만의 공간 만들기':'하루점 열기'}</h1>
    <p class="sub">${setup?'이름과 비밀번호를 정하면 둘이 같은 링크에서 쓸 수 있어요.':'비밀번호를 입력하고, 누구로 들어갈지 골라주세요.'}</p>
    ${setup?`<input id="nameMe" class="field" value="${esc(state.names.me)}" placeholder="내 이름">
    <input id="namePartner" class="field" value="${esc(state.names.partner)}" placeholder="상대 이름">`:''}
    <input id="pw" class="field" type="password" placeholder="비밀번호 (8자 이상)" autocomplete="current-password">
    <div class="ownerToggle">
      <button data-id="me" class="${identity==='me'?'on':''}">${esc(state.names.me)}</button>
      <button data-id="partner" class="${identity==='partner'?'on':''}">${esc(state.names.partner)}</button>
    </div>
    <button id="unlock" class="primary" style="width:100%">${setup?'만들고 시작하기':'들어가기'}</button>
    <p class="note" style="margin-top:18px">${backendOn()?'공유 백엔드에 연결돼 있어요.':'지금은 로컬 모드예요. 둘이 공유하려면 README대로 Supabase를 연결하세요.'}<br>비밀번호는 이 앱 안에서 확인하는 용도라, 링크를 아는 사람까지 완전히 막지는 못해요.</p>
  </section>`;
  app.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{identity=b.dataset.id;localStorage.setItem('harujeom-identity',identity);renderLock()});
  $('#unlock').onclick=async()=>{
    const pw=$('#pw').value;
    if(pw.length<8)return toast('비밀번호는 8자 이상으로 정해주세요');
    const h=await hash(pw);
    if(setup){state.names.me=$('#nameMe').value.trim()||'준석';state.names.partner=$('#namePartner').value.trim()||'서연';state.passwordHash=h;save()}
    else if(h!==state.passwordHash)return toast('비밀번호가 맞지 않아요');
    unlocked=true;owner=identity;render();
  };
  $('#pw').onkeydown=e=>{if(e.key==='Enter')$('#unlock').click()};
}

function header(){
  return `<div class="top"><div class="brand"><i></i>하루점</div><button class="iconbtn" id="settingsBtn" aria-label="설정">⚙</button></div>`;
}
function tabs(){
  return `<nav class="tabs"><button data-view="today" class="${view==='today'?'on':''}">오늘</button><button data-view="month" class="${view==='month'?'on':''}">한 달</button></nav>`;
}
function bindChrome(){
  $('#settingsBtn').onclick=renderSettings;
  app.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render()});
}
function questionFor(date){const n=Math.floor(parseDate(date)/86400000);return QUESTIONS[Math.abs(n)%QUESTIONS.length]}

function renderToday(){
  const date=fmt(cursor), isToday=date===todayStr();
  const mine=peekDay(date,identity), shown=peekDay(date,owner);
  const lockedPartner=owner!==identity&&mine.moments.length===0;
  const hiddenPartner=owner!==identity&&shown.hidden;
  const canEdit=owner===identity;
  const moments=[...shown.moments].sort((a,b)=>a.time.localeCompare(b.time));
  app.innerHTML=`${header()}
    <div class="row"><div><h1>${cursor.getMonth()+1}월 ${cursor.getDate()}일</h1>
    <div class="sub">${cursor.getFullYear()} · ${'일월화수목금토'[cursor.getDay()]}요일${isToday?'<span class="pill">오늘</span>':''}</div></div>
    <div><button class="navbtn" id="prevDay">‹</button><button class="navbtn" id="nextDay" ${isToday?'disabled':''}>›</button></div></div>
    <div class="ownerToggle">
      <button data-owner="${identity}" class="${owner===identity?'on':''}">내 하루</button>
      <button data-owner="${other(identity)}" class="${owner!==identity?'on':''}">${esc(state.names[other(identity)])}의 하루</button>
    </div>
    ${lockedPartner?`<div class="lockedBox"><b>내 기록을 먼저 남겨주세요</b>오늘 내 순간을 하나라도 남기면 상대의 하루가 열려요.</div>`
    :hiddenPartner?`<div class="lockedBox"><b>이 날은 기록이 없어요</b></div>`
    :`${songHtml(shown,canEdit)}
      <div class="row"><div class="counter">${'●'.repeat(moments.length)}${'○'.repeat(9-moments.length)} <b>${moments.length} / 9</b></div>
      <div class="viewToggle"><button data-mode="float" class="${mode==='float'?'on':''}">떠다니기</button><button data-mode="time" class="${mode==='time'?'on':''}">시간순</button></div></div>
      ${mode==='float'?canvasHtml(moments,canEdit):timelineHtml(moments,canEdit)}
      ${mode==='float'&&moments.length?`<div class="hint"><span>${canEdit?'점을 끌어서 원하는 자리로 옮길 수 있어요':'점 위치는 기록한 사람이 정해요'}</span>${canEdit?'<button id="arrange9">9 모양으로 배열</button>':''}</div>`:''}
      ${canEdit?`<div class="cta"><button class="primary" id="addMoment">+ 순간 남기기</button><button class="secondary" id="nineBtn" ${moments.length?'':'disabled'}>▶ 아홉 컷</button></div>
      <label class="hint" style="justify-content:flex-start;gap:8px"><input type="checkbox" id="hiddenDay" ${shown.hidden?'checked':''}> 이 날은 나만 보기</label>`
      :`<div class="cta"><button class="secondary" id="nineBtn" ${moments.length?'':'disabled'} style="flex:1;padding:16px">▶ 아홉 컷</button></div>`}
      <input id="dayTitle" class="titleInput" placeholder="오늘의 제목" value="${esc(shown.title)}" ${canEdit?'':'readonly'}>
      <input id="dayAnswer" class="answerInput" placeholder="${esc(questionFor(date))}" value="${esc(shown.answer)}" ${canEdit?'':'readonly'}>
    `}
    ${tabs()}`;
  bindChrome();
  $('#prevDay').onclick=()=>{cursor=addDays(cursor,-1);render()};
  const nd=$('#nextDay'); if(nd)nd.onclick=()=>{if(fmt(cursor)<todayStr()){cursor=addDays(cursor,1);render()}};
  app.querySelectorAll('[data-owner]').forEach(b=>b.onclick=()=>{owner=b.dataset.owner;stopSong();render()});
  app.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;render()});
  if(lockedPartner||hiddenPartner)return;
  bindSong(shown,canEdit,date);
  bindDots(moments,canEdit,date);
  const add=$('#addMoment'); if(add)add.onclick=()=>{if(moments.length>=9)return toast('하루에 아홉 개까지 남길 수 있어요');renderAddSheet(date)};
  const nine=$('#nineBtn'); if(nine)nine.onclick=()=>renderNine(moments,date);
  const arr=$('#arrange9'); if(arr)arr.onclick=()=>{arrangeNine(date);render();toast('9 모양으로 배열했어요')};
  const hid=$('#hiddenDay'); if(hid)hid.onchange=()=>{dayData(date,identity).hidden=hid.checked;save();toast(hid.checked?'이 날은 나만 볼 수 있어요':'숨김을 풀었어요')};
  if(canEdit){
    $('#dayTitle').oninput=e=>{dayData(date,identity).title=e.target.value;save()};
    $('#dayAnswer').oninput=e=>{dayData(date,identity).answer=e.target.value;save()};
  }
}

function songHtml(day,canEdit){
  const s=day.song||{};
  if(!s.title)return canEdit?`<button class="song" id="songEdit" style="width:100%;text-align:left"><span class="disc">♪</span><span><b>오늘의 노래</b><span>오늘을 떠올리게 하는 한 곡</span></span><span style="margin-left:auto">›</span></button>`:'';
  return `<div class="song"><span class="disc">◎</span><span><b>${esc(s.title)}</b><span>${esc(s.artist)}</span></span>
    ${canEdit?'<button id="songEdit" aria-label="노래 바꾸기">✎</button>':''}
    <button class="play" id="songPlay" aria-label="재생">${playing?'❚❚':'▶'}</button></div>
    ${playing?`<div class="playing">♪ 재생 중 ${s.link?`· <a href="${esc(s.link)}" target="_blank" rel="noopener">원본에서 열기 ↗</a>`:''}</div>`:''}
    <div class="hiddenPlayer" id="hiddenPlayer"></div>`;
}
function youtubeId(link){
  if(!link)return '';
  const m=String(link).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
  return m?m[1]:'';
}
function bindSong(day,canEdit,date){
  const edit=$('#songEdit'); if(edit)edit.onclick=()=>renderSongSheet(date);
  const play=$('#songPlay'); if(!play)return;
  play.onclick=()=>{
    if(playing)return stopSong(true);
    const s=day.song, id=youtubeId(s.link), box=$('#hiddenPlayer');
    const src=id?`https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1`
      :`https://www.youtube.com/embed?listType=search&list=${encodeURIComponent((s.title+' '+s.artist).trim())}&autoplay=1&playsinline=1`;
    box.innerHTML=`<iframe width="1" height="1" src="${src}" title="오늘의 노래" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    playing=true;render();
    // render()가 플레이어를 지우지 않도록 재생 상태를 다시 심는다
    const box2=$('#hiddenPlayer'); if(box2)box2.innerHTML=box.innerHTML;
  };
}
function stopSong(rerender){playing=false;const b=$('#hiddenPlayer');if(b)b.innerHTML='';if(rerender)render()}
function renderSongSheet(date){
  const s=dayData(date,identity).song;
  sheet(`<h2>오늘의 노래</h2><p>제목과 가수를 적어주세요. 링크를 넣으면 그 영상으로 바로 재생돼요.</p>
    <input id="songTitle" class="field" placeholder="노래 제목" value="${esc(s.title)}">
    <input id="songArtist" class="field" placeholder="가수" value="${esc(s.artist)}">
    <input id="songLink" class="field" placeholder="유튜브 링크 (선택)" value="${esc(s.link)}">
    <div class="actions"><button class="cancel" data-close>취소</button>${s.title?'<button class="cancel danger" id="songDelete">지우기</button>':''}<button class="save" id="songSave">저장</button></div>`);
  $('#songSave').onclick=()=>{dayData(date,identity).song={title:$('#songTitle').value.trim(),artist:$('#songArtist').value.trim(),link:$('#songLink').value.trim()};save();closeSheet();stopSong();render()};
  const del=$('#songDelete'); if(del)del.onclick=()=>{dayData(date,identity).song={title:'',artist:'',link:''};save();closeSheet();stopSong();render()};
}

function ninePositions(n){
  // 숫자 9: 위쪽 고리 + 아래로 내려오는 꼬리.
  // 점 지름 상한(nineDotDiameter)이 이 위치들의 최소 간격으로 정해지므로
  // 배열했을 때 사진점이 서로 겹치지 않는다.
  if(n<=1)return [{x:50,y:46}];
  if(n===2)return [{x:36,y:34},{x:64,y:62}];
  const ringParams={3:[42,26,22],4:[42,28,24],5:[40,29,25],6:[38,30,25]}[Math.min(n,6)];
  const ring=Math.min(n,6);
  const [cy,rx,ry]=n>6?[32,30,21]:ringParams;
  const pts=[];
  for(let i=0;i<ring;i++){const a=-Math.PI/2+i*(Math.PI*2/ring);pts.push({x:50+rx*Math.cos(a),y:cy+ry*Math.sin(a)})}
  const tails={7:[{x:72,y:72}],8:[{x:74,y:64},{x:56,y:80}],9:[{x:75,y:65},{x:57,y:79},{x:38,y:88}]};
  return pts.concat(tails[n]||[]);
}
function nineDotDiameter(m,n){
  // 캔버스 짧은 변 기준 % 지름. 위치 간 최소 거리와 가장자리 여유를
  // 넘지 않게 상한을 잡아, 중요도(size)가 커도 겹치지 않게 한다.
  const pts=ninePositions(n);
  let cap=56;
  pts.forEach((p,i)=>{
    cap=Math.min(cap,2*Math.min(p.x,100-p.x,p.y,100-p.y));
    for(let j=i+1;j<pts.length;j++)cap=Math.min(cap,Math.hypot(p.x-pts[j].x,p.y-pts[j].y));
  });
  const t=Math.min(1,Math.max(0,(m.size??50)/100));
  return +(cap*0.96*(0.65+0.35*t)).toFixed(2);
}
function canvasHtml(moments,canEdit){
  if(!moments.length)return `<div class="canvas"><div class="empty"><div><b>오늘의 첫 순간을 남겨보세요</b>하루에 아홉 개까지. 고르는 것부터가 일기예요.</div></div></div>`;
  const pos=ninePositions(moments.length);
  return `<div class="canvas" id="canvas" style="container-type:size">${moments.map((m,i)=>{
    const p=m.pos||pos[i], d=nineDotDiameter(m,moments.length);
    return `<button class="dot" data-dot="${m.id}" style="left:${p.x}%;top:${p.y}%;width:min(${d}cqw,${d}cqh);aspect-ratio:1;height:auto;background:${m.color}" aria-label="${esc(m.memo||m.time)}">${momentMedia(m)}</button>`;
  }).join('')}</div>`;
}
function timelineHtml(moments,canEdit){
  if(!moments.length)return `<div class="lockedBox"><b>아직 오늘의 점이 없어요</b>사진 한 장, 색 점 하나면 충분해요.</div>`;
  return `<div class="timeline">${moments.map(m=>`<button class="momentRow" data-dot="${m.id}" style="width:100%;text-align:left"><time>${esc(m.time)}</time><span class="thumb" style="background:${m.color}">${momentMedia(m)}</span><span>${esc(m.memo||'')}</span></button>`).join('')}</div>`;
}
function bindDots(moments,canEdit,date){
  app.querySelectorAll('[data-dot]').forEach(el=>{
    const m=moments.find(x=>x.id===el.dataset.dot); if(!m)return;
    let moved=false,sx=0,sy=0;
    el.addEventListener('pointerdown',e=>{
      if(!canEdit||mode!=='float')return;
      moved=false;sx=e.clientX;sy=e.clientY;el.setPointerCapture(e.pointerId);
      const move=ev=>{
        if(Math.hypot(ev.clientX-sx,ev.clientY-sy)<6&&!moved)return;
        moved=true;
        const box=$('#canvas').getBoundingClientRect();
        const x=Math.min(92,Math.max(8,(ev.clientX-box.left)/box.width*100));
        const y=Math.min(92,Math.max(8,(ev.clientY-box.top)/box.height*100));
        el.style.left=x+'%';el.style.top=y+'%';m._drag={x,y};
      };
      const up=()=>{
        el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);
        if(moved&&m._drag){const target=dayData(date,identity).moments.find(x=>x.id===m.id);if(target)target.pos=m._drag;save();toast('옮긴 자리를 저장했어요')}
      };
      el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);
    });
    el.onclick=()=>{if(moved){moved=false;return}renderMomentSheet(m,canEdit,date)};
  });
}
function arrangeNine(date){
  const day=dayData(date,identity);
  const sorted=[...day.moments].sort((a,b)=>a.time.localeCompare(b.time));
  const pos=ninePositions(sorted.length);
  sorted.forEach((m,i)=>{const t=day.moments.find(x=>x.id===m.id);if(t)t.pos=pos[i]});
  save();
}
function renderMomentSheet(m,canEdit,date){
  sheet(`<h2>${esc(m.time)}의 순간</h2><p>${esc(m.memo||'한 줄이 없어요')}</p>
    ${m.media&&m.mediaType==='photo'?`<img src="${m.media}" style="width:100%;border-radius:20px" alt="">`:''}
    ${m.media&&m.mediaType==='video'?`<video src="${m.media}" controls playsinline style="width:100%;border-radius:20px"></video>`:''}
    <div class="actions"><button class="cancel" data-close>닫기</button>
    ${canEdit?'<button class="cancel danger" id="delMoment">지우기</button><button class="save" id="editMoment">수정</button>':''}</div>`);
  if(!canEdit)return;
  $('#editMoment').onclick=()=>{closeSheet();renderEditor(date,{...m})};
  $('#delMoment').onclick=()=>{if(!confirm('이 순간을 지울까요?'))return;const d=dayData(date,identity);d.moments=d.moments.filter(x=>x.id!==m.id);save();closeSheet();render()};
}

function sheet(html){
  closeSheet();
  const wrap=document.createElement('div');wrap.className='sheetWrap';wrap.id='sheetWrap';
  wrap.innerHTML=`<div class="sheet">${html}</div>`;
  wrap.onclick=e=>{if(e.target===wrap)closeSheet()};
  document.body.appendChild(wrap);
  wrap.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeSheet);
}
function closeSheet(){$('#sheetWrap')?.remove()}

function renderAddSheet(date){
  const n=peekDay(date,identity).moments.length+1;
  sheet(`<h2>${n}번째 순간</h2><p>어떻게 남길까요?</p>
    <button class="choice" id="pickPhoto"><b>사진 고르기</b><span>갤러리에서 골라요 · 사진 찍은 시간으로 자동 설정돼요</span></button>
    <button class="choice" id="takePhoto"><b>사진 찍기</b><span>카메라로 바로</span></button>
    <button class="choice" id="pickVideo"><b>영상 고르기</b><span>갤러리에서 골라요</span></button>
    <button class="choice" id="onlyDot"><b>점 하나만</b><span>사진 없이 색과 한 줄로</span></button>`);
  $('#pickPhoto').onclick=()=>pickFile('#photoInput',date,'photo');
  $('#takePhoto').onclick=()=>pickFile('#cameraInput',date,'photo');
  $('#pickVideo').onclick=()=>pickFile('#videoInput',date,'video');
  $('#onlyDot').onclick=()=>{closeSheet();renderEditor(date,newMoment(date))};
}
function newMoment(date){
  const now=new Date();
  return {id:uid(),time:date===todayStr()?pad(now.getHours())+':'+pad(now.getMinutes()):'12:00',color:COLORS[1],size:50,memo:'',media:'',mediaType:'',pos:null};
}
function pickFile(sel,date,kind){
  const input=$(sel);input.value='';
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    closeSheet();toast('불러오는 중이에요');
    try{
      const m=newMoment(date);
      if(kind==='photo'){
        const exif=await readExifDate(file);
        if(exif){m.time=pad(exif.getHours())+':'+pad(exif.getMinutes());m._exifDate=fmt(exif);m._exif=true}
        m.media=await resizeImage(file);m.mediaType='photo';
      }else{
        m.media=await fileToDataUrl(file);m.mediaType='video';
        if(file.size>8*1024*1024)toast('영상이 커서 공유 저장이 느릴 수 있어요');
      }
      renderEditor(m._exifDate&&m._exifDate!==date?m._exifDate:date,m);
    }catch(e){console.error(e);toast('파일을 불러오지 못했어요')}
  };
  input.click();
}
function fileToDataUrl(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file)})}
async function resizeImage(file){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
    const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
    const c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*scale);c.height=Math.round(img.naturalHeight*scale);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',.82);
  }finally{URL.revokeObjectURL(url)}
}
// JPEG EXIF에서 DateTimeOriginal(0x9003) 또는 DateTime(0x0132)을 읽는다
async function readExifDate(file){
  if(!/jpe?g/i.test(file.type)&&!/\.jpe?g$/i.test(file.name))return null;
  const buf=await file.arrayBuffer(), v=new DataView(buf);
  if(v.getUint16(0)!==0xFFD8)return null;
  let off=2;
  while(off+4<buf.byteLength){
    const marker=v.getUint16(off), len=v.getUint16(off+2);
    if(marker===0xFFE1&&v.getUint32(off+4)===0x45786966){ // Exif
      const tiff=off+10, little=v.getUint16(tiff)===0x4949;
      const u16=o=>v.getUint16(o,little), u32=o=>v.getUint32(o,little);
      const readIfd=(ifdOff)=>{
        const out={};if(ifdOff<=0||tiff+ifdOff+2>buf.byteLength)return out;
        const count=u16(tiff+ifdOff);
        for(let i=0;i<count;i++){const e=tiff+ifdOff+2+i*12;out[u16(e)]={type:u16(e+2),count:u32(e+4),valueOff:e+8,value:u32(e+8)}}
        return out;
      };
      const ascii=entry=>{
        if(!entry)return '';
        const start=entry.count<=4?entry.valueOff:tiff+entry.value;let s='';
        for(let i=0;i<entry.count;i++){const ch=v.getUint8(start+i);if(!ch)break;s+=String.fromCharCode(ch)}
        return s;
      };
      const ifd0=readIfd(u32(tiff+4));
      let text='';
      if(ifd0[0x8769])text=ascii(readIfd(ifd0[0x8769].value)[0x9003]);
      if(!text)text=ascii(ifd0[0x0132]);
      const m=text.match(/(\d{4}):(\d{2}):(\d{2})[ ](\d{2}):(\d{2})/);
      if(m)return new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);
      return null;
    }
    if(len<2)break;off+=2+len;
  }
  return null;
}

function renderEditor(date,m){
  editing={date,m:{...m}};
  const isNew=!peekDay(date,identity).moments.some(x=>x.id===m.id);
  const wrap=document.createElement('div');wrap.className='editor';wrap.id='editor';
  wrap.innerHTML=`<div class="editorInner">
    <div class="row"><button id="edClose">닫기</button><span class="sub" style="color:#999">순간 · <input id="edTime" type="time" value="${esc(m.time)}" style="background:#1c1c1c;color:#fff;border:1px solid #2b50ff;border-radius:999px;padding:7px 12px"></span></div>
    ${m._exif?'<p style="text-align:center;color:#999">사진 찍은 시간으로 맞췄어요</p>':''}
    <div class="bigDot" id="bigDot" style="background:${m.color};width:${150+(m.size||50)*1.6}px;height:${150+(m.size||50)*1.6}px">${momentMedia(m,'controls playsinline')}</div>
    <div class="row" style="justify-content:center;gap:8px">
      <button class="secondary" id="edPhoto" style="background:#1c1c1c;color:#fff;border:0;padding:10px 16px">사진 바꾸기</button>
      <button class="secondary" id="edVideo" style="background:#1c1c1c;color:#fff;border:0;padding:10px 16px">영상 바꾸기</button>
      ${m.media?'<button class="secondary" id="edRemoveMedia" style="background:#1c1c1c;color:#fff;border:0;padding:10px 16px">빼기</button>':''}
    </div>
    <h3 style="text-align:center">얼마나 큰 순간이었나요?</h3>
    <input id="edSize" type="range" min="0" max="100" value="${m.size||50}">
    <div class="colors">${COLORS.map(c=>`<button class="color ${c===m.color?'on':''}" data-color="${c}" style="background:${c}" aria-label="색상"></button>`).join('')}</div>
    <input id="edMemo" class="caption" placeholder="어떤 순간이었나요? 한 줄로" value="${esc(m.memo||'')}">
    <div class="actions"><button class="cancel" id="edCancel" style="color:#fff">취소</button><button class="save" id="edSave" style="background:#fff;color:#121212">남기기</button></div>
  </div>`;
  document.body.appendChild(wrap);
  const close=()=>wrap.remove();
  $('#edClose').onclick=close;$('#edCancel').onclick=close;
  $('#edSize').oninput=e=>{editing.m.size=+e.target.value;const s=150+editing.m.size*1.6;const b=$('#bigDot');b.style.width=s+'px';b.style.height=s+'px'};
  wrap.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{editing.m.color=b.dataset.color;$('#bigDot').style.background=b.dataset.color;wrap.querySelectorAll('.color').forEach(x=>x.classList.toggle('on',x===b))});
  $('#edPhoto').onclick=()=>replaceMedia('#photoInput','photo');
  $('#edVideo').onclick=()=>replaceMedia('#videoInput','video');
  const rm=$('#edRemoveMedia');if(rm)rm.onclick=()=>{editing.m.media='';editing.m.mediaType='';close();renderEditor(date,editing.m)};
  $('#edSave').onclick=()=>{
    editing.m.time=$('#edTime').value||editing.m.time;
    editing.m.memo=$('#edMemo').value.trim();
    delete editing.m._exif;delete editing.m._exifDate;delete editing.m._drag;
    editing.m=normalizeMoment(editing.m);
    const day=dayData(date,identity);
    const idx=day.moments.findIndex(x=>x.id===editing.m.id);
    if(idx>=0)day.moments[idx]=editing.m;
    else{
      if(day.moments.length>=9)return toast('이 날은 이미 아홉 개가 찼어요');
      day.moments.push(editing.m);
    }
    save();close();cursor=parseDate(date);owner=identity;view='today';render();toast('남겼어요');
  };
  function replaceMedia(sel,kind){
    const input=$(sel);input.value='';
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      if(kind==='photo'){
        const exif=await readExifDate(file);
        if(exif){editing.m.time=pad(exif.getHours())+':'+pad(exif.getMinutes());editing.m._exif=true}
        editing.m.media=await resizeImage(file);editing.m.mediaType='photo';
      }else{editing.m.media=await fileToDataUrl(file);editing.m.mediaType='video'}
      close();renderEditor(date,editing.m);
    };
    input.click();
  }
}

function renderNine(moments,date){
  let i=0,paused=false;
  const wrap=document.createElement('div');wrap.className='nine';wrap.id='nine';
  document.body.appendChild(wrap);
  const draw=()=>{
    const m=moments[i];
    wrap.innerHTML=`<div class="progress">${moments.map((_,j)=>`<i class="${j<=i?'on':''}"></i>`).join('')}</div>
      <div class="sub" style="color:#aaa">${date} · ${pad(i+1)} / ${pad(moments.length)}</div>
      <div class="nineMedia">${momentMedia(m,'autoplay muted playsinline')||`<div class="nineNoMedia" style="background:${m.color}"></div>`}</div>
      <h2>${esc(m.memo||'')}</h2><div class="sub" style="color:#aaa">${esc(m.time)}</div>
      <div class="actions" style="width:min(420px,100%)"><button class="cancel" id="ninePrev" style="color:#fff">이전</button>
      <button class="cancel" id="ninePause" style="color:#fff">${paused?'재생':'일시정지'}</button>
      <button class="cancel" id="nineNext" style="color:#fff">다음</button></div>
      <button id="nineClose" style="margin-top:18px;color:#aaa">닫기</button>`;
    $('#nineClose').onclick=close;
    $('#ninePrev').onclick=()=>{i=Math.max(0,i-1);draw();restart()};
    $('#nineNext').onclick=()=>{i=Math.min(moments.length-1,i+1);draw();restart()};
    $('#ninePause').onclick=()=>{paused=!paused;draw();restart()};
  };
  const restart=()=>{clearInterval(nineTimer);if(paused)return;nineTimer=setInterval(()=>{if(i>=moments.length-1){clearInterval(nineTimer);return}i++;draw()},3000)};
  const close=()=>{clearInterval(nineTimer);wrap.remove()};
  draw();restart();
}

function renderMonth(){
  const y=monthCursor.getFullYear(),mo=monthCursor.getMonth();
  const first=new Date(y,mo,1), days=new Date(y,mo+1,0).getDate();
  const cells=[];
  for(let i=0;i<first.getDay();i++)cells.push('<span></span>');
  let recorded=0,momentCount=0;const list=[];
  for(let d=1;d<=days;d++){
    const date=fmt(new Date(y,mo,d)), future=date>todayStr();
    const mine=peekDay(date,identity), theirs=peekDay(date,other(identity));
    const hasMine=mine.moments.length>0, hasTheirs=theirs.moments.length>0&&!theirs.hidden&&hasMine;
    if(hasMine){recorded++;momentCount+=mine.moments.length;list.push({date,day:mine})}
    cells.push(`<button class="day ${date===todayStr()?'today':''}" data-date="${date}" ${future?'disabled':''}>${d}${hasMine?'<i></i>':''}${hasTheirs?'<i class="partner"></i>':''}</button>`);
  }
  app.innerHTML=`${header()}
    <div class="row"><h1>${y}년 ${mo+1}월</h1><div><button class="navbtn" id="prevMonth">‹</button><button class="navbtn" id="nextMonth" ${fmt(new Date(y,mo+1,1))>todayStr()?'disabled':''}>›</button></div></div>
    <p class="sub">${recorded?`${recorded}일 기록 · 순간 ${momentCount}개`:'이번 달은 아직 기록이 없어요'} · 주황 점은 상대가 기록한 날</p>
    <div class="calendar">${'일월화수목금토'.split('').map((d,i)=>`<div class="dow ${i===0?'sun':''}">${d}</div>`).join('')}${cells.join('')}</div>
    <div style="margin-top:24px">${list.reverse().map(({date,day})=>`<button class="listItem" data-date="${date}"><b>${esc(day.title||date)}</b><br><span>${date}${day.song.title?' · ♪ '+esc(day.song.title):''} · ${day.moments.length}/9</span></button>`).join('')}</div>
    ${tabs()}`;
  bindChrome();
  $('#prevMonth').onclick=()=>{monthCursor=new Date(y,mo-1,1);render()};
  const nm=$('#nextMonth');if(nm)nm.onclick=()=>{monthCursor=new Date(y,mo+1,1);render()};
  app.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{cursor=parseDate(b.dataset.date);owner=identity;view='today';render()});
}

function renderSettings(){
  sheet(`<h2>설정</h2><p>${backendOn()?'공유 백엔드에 연결돼 있어요.':'로컬 모드예요. 공유하려면 README대로 Supabase를 연결하세요.'}</p>
    <label class="sub">내 이름</label><input id="setMe" class="field" value="${esc(state.names.me)}">
    <label class="sub">상대 이름</label><input id="setPartner" class="field" value="${esc(state.names.partner)}">
    <label class="sub">노래 들을 앱</label>
    <select id="setMusic" class="field">${['youtube-music','youtube','spotify','melon'].map(v=>`<option value="${v}" ${state.settings.musicApp===v?'selected':''}>${{'youtube-music':'유튜브 뮤직','youtube':'유튜브','spotify':'스포티파이','melon':'멜론'}[v]}</option>`).join('')}</select>
    <label class="sub">새 비밀번호 (바꿀 때만)</label><input id="setPw" class="field" type="password" placeholder="8자 이상">
    <p class="sub">사진은 긴 쪽 1200px로 줄여 저장해요. 영상은 용량이 커서 공유 저장이 느릴 수 있어요.</p>
    <div class="actions"><button class="cancel" id="exportBtn">기록 내보내기</button><button class="cancel" id="importBtn">가져오기</button></div>
    <div class="actions"><button class="cancel" data-close>닫기</button><button class="save" id="settingsSave">저장</button></div>`);
  $('#settingsSave').onclick=async()=>{
    state.names.me=$('#setMe').value.trim()||state.names.me;
    state.names.partner=$('#setPartner').value.trim()||state.names.partner;
    state.settings.musicApp=$('#setMusic').value;
    const pw=$('#setPw').value;
    if(pw){if(pw.length<8)return toast('비밀번호는 8자 이상이에요');state.passwordHash=await hash(pw)}
    save();closeSheet();render();toast('저장했어요');
  };
  $('#exportBtn').onclick=()=>{
    const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='harujeom-backup.json';a.click();URL.revokeObjectURL(a.href);
  };
  $('#importBtn').onclick=()=>{
    const input=$('#importInput');input.value='';
    input.onchange=async()=>{const f=input.files[0];if(!f)return;try{state=normalize(JSON.parse(await f.text()));save();closeSheet();render();toast('기록을 가져왔어요')}catch{toast('파일을 읽지 못했어요')}};
    input.click();
  };
}

(async()=>{await loadState();render()})();
