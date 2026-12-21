/* ===== online.js – online režim Scrabble (Firebase Realtime Database) =====
   Načíta sa PO hlavnom skripte v index.html a používa jeho funkcie
   (render, validate, calcScore, cellClick, undo, makeBag...).
   Lokálna hra ostáva nezmenená. */
(function(){

// Konfigurácia Firebase; databaseURL je nutná pre Realtime Database
const firebaseConfig={
  apiKey:"AIzaSyC16DY1xRTDPiBaf4OvN8U3X-klB9WiTII",
  authDomain:"scraabllee.firebaseapp.com",
  databaseURL:"https://scraabllee-default-rtdb.europe-west1.firebasedatabase.app",
  projectId:"scraabllee",
  storageBucket:"scraabllee.firebasestorage.app",
  messagingSenderId:"754048316116",
  appId:"1:754048316116:web:162bef5ac733f411990141"
};
const V='10.12.2', MAX=4;
let online=false, db=null, F=null, code='', unsub=null, room=null;
let mySeat=-1, busy=false, lastMoves=-1, endShown=false;

// Anonymné ID zariadenia; podľa neho nás databáza pozná aj po obnovení stránky
const myId=localStorage.getItem('scrabble-uid')||(()=>{
  const i='u'+Math.random().toString(36).slice(2,10)+Date.now().toString(36);
  localStorage.setItem('scrabble-uid',i);return i})();

// Načíta Firebase až pri prvom použití, aby lokálna hra fungovala aj offline
async function initFb(){
  if(db)return;
  const a=await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  F=await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
  db=F.getDatabase(a.initializeApp(firebaseConfig));
}
// Skratka na odkaz do aktuálnej miestnosti (voliteľne podcesta)
const R=p=>F.ref(db,'rooms/'+code+(p?'/'+p:''));

/* ---------- Používateľské rozhranie ---------- */

// Dialóg pre vytvorenie/pripojenie do miestnosti a čakáreň
const dlg=document.createElement('dialog');
dlg.innerHTML=`<h2>Online hra</h2>
<div id="oMenu">
 <div class="field"><label for="oName">Tvoje meno</label><input id="oName" maxlength="18"></div>
 <div class="actions"><button id="oCreate">Vytvoriť hru</button></div>
 <div class="field"><label for="oCode">Alebo zadaj kód miestnosti</label><input id="oCode" maxlength="4" autocapitalize="characters" style="text-transform:uppercase"></div>
 <div class="actions"><button class="gold" id="oJoin">Pripojiť sa</button><button class="secondary" id="oCancel">Zrušiť</button></div>
</div>
<div id="oLobby" hidden>
 <p class="muted">Kód miestnosti (pošli ho ostatným):</p>
 <div class="score" id="oCodeShow" style="text-align:center;letter-spacing:6px"></div>
 <div class="players" id="oList" style="margin:12px 0"></div>
 <p class="muted" id="oHint"></p>
 <div class="actions"><button id="oStart">Spustiť hru</button><button class="secondary" id="oLeave">Opustiť</button></div>
</div>
<p class="muted" id="oMsg" style="color:#8c493d"></p>`;
document.body.appendChild(dlg);
const msg=t=>{$('oMsg').textContent=t};

// Tlačidlá v hlavičke: "Online hra" a "Opustiť online" (zobrazí sa len počas online hry)
const topBtn=document.createElement('button');topBtn.className='secondary';topBtn.textContent='Online hra';
const leaveBtn=document.createElement('button');leaveBtn.className='danger';leaveBtn.textContent='Opustiť online';leaveBtn.hidden=true;
const box=document.createElement('div');box.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
const newBtn=$('newGameTop'); // uložíme vopred, po odstránení zo stránky by ho $() už nenašlo
newBtn.replaceWith(box);box.append(topBtn,leaveBtn,newBtn);

const openSetup=()=>{if(!$('setup').open)$('setup').showModal()};

// Otvorí úvodný dialóg online hry
topBtn.onclick=()=>{
  if(online){alert('Už si v online hre (kód '+code+').');return}
  if($('setup').open)$('setup').close();
  $('oMenu').hidden=false;$('oLobby').hidden=true;msg('');
  $('oName').value=localStorage.getItem('scrabble-name')||'';
  dlg.showModal();
};
$('oCancel').onclick=()=>dlg.close();
// V čakárni nedovolíme zavrieť dialóg klávesom Esc (hráč by sa nevedel vrátiť)
dlg.addEventListener('cancel',e=>{if(online&&room&&room.status==='lobby')e.preventDefault()});

// "Nová hra" počas online hry najprv opýta, či chce hráč online hru opustiť
newBtn.onclick=()=>{
  if(online){if(!confirm('Opustiť online hru a začať lokálnu?'))return;leave()}
  openSetup();
};
leaveBtn.onclick=()=>{if(confirm('Opustiť online hru?'))leave()};

/* ---------- Miestnosť: vytvorenie, pripojenie, štart ---------- */

// Vygeneruje 4-písmenový kód (bez I, O, Q, aby sa nemýlili s číslami)
const genCode=()=>Array.from({length:4},()=>'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random()*23)]).join('');
const myName=()=>{const n=$('oName').value.trim()||'Hráč';localStorage.setItem('scrabble-name',n);return n};

// Spustí akciu s načítaním Firebase a zobrazí prípadnú chybu v dialógu
async function guard(fn){
  msg('Pripájam…');
  try{await initFb();await fn();msg('')}catch(e){msg('Chyba: '+e.message)}
}

// Vytvorenie novej miestnosti; hráč sa stane zakladateľom na sedadle 0
$('oCreate').onclick=()=>guard(async()=>{
  const name=myName();
  do{code=genCode()}while((await F.get(R())).exists()); // kód musí byť voľný
  await F.set(R(),{host:myId,status:'lobby',created:Date.now(),players:{[myId]:{name,seat:0}}});
  enter(code);
});

// Pripojenie do existujúcej miestnosti; transakcia zabráni obsadeniu rovnakého sedadla dvoma hráčmi
$('oJoin').onclick=()=>guard(async()=>{
  const name=myName(), c=$('oCode').value.trim().toUpperCase();
  if(c.length!==4)throw new Error('Zadaj 4-miestny kód.');
  code=c;
  const s=await F.get(R());
  if(!s.exists())throw new Error('Miestnosť neexistuje.');
  const d=s.val();
  if(!(d.players||{})[myId]){ // už pripojený hráč sa len vráti späť
    if(d.status!=='lobby')throw new Error('Hra už beží.');
    const t=await F.runTransaction(R('players'),cur=>{
      cur=cur||{};
      const used=Object.values(cur).map(p=>p.seat);
      if(used.length>=MAX)return; // návrat bez hodnoty = zrušenie transakcie
      let seat=0;while(used.includes(seat))seat++;
      cur[myId]={name,seat};return cur});
    if(!t.committed)throw new Error('Miestnosť je plná.');
  }
  enter(c);
});

// Zakladateľ spustí hru: zamieša bank, rozdá každému 7 písmen a vynuluje skóre
$('oStart').onclick=async()=>{
  const ps=Object.entries(room.players).sort((a,b)=>a[1].seat-b[1].seat);
  const b=makeBag(), racks={}, sc={}, cn={};
  ps.forEach(([id])=>{racks[id]=b.splice(b.length-7,7).join('');sc[id]=0;cn[id]=7});
  try{
    await F.update(R(),{status:'playing','game/turn':0,'game/moves':0,'game/passes':0,
      'game/scores':sc,'game/counts':cn,'hidden/bag':b.join(''),'hidden/racks':racks});
  }catch(e){msg('Chyba: '+e.message)}
};

// Opustenie čakárne: zakladateľ zruší miestnosť, ostatní sa z nej odhlásia
$('oLeave').onclick=async()=>{
  const r=room;
  if(unsub){unsub();unsub=null} // najprv prestaneme počúvať, aby sa nezobrazila hláška o zrušení
  try{if(r&&r.status==='lobby'){if(r.host===myId)await F.remove(R());else await F.remove(R('players/'+myId))}}catch(e){}
  dlg.close();leave();
};

/* ---------- Pripojenie k miestnosti a prijímanie zmien ---------- */

// Zapne online režim a začne počúvať zmeny v miestnosti
function enter(c){
  code=c;online=true;endShown=false;lastMoves=-1;pending=[];selected=null;
  localStorage.setItem('scrabble-online-session',JSON.stringify({code:c}));
  leaveBtn.hidden=false;makeBoard();
  unsub=F.onValue(R(),s=>apply(s.val()),e=>msg('Chyba spojenia: '+e.message));
}

// Vypne online režim a vráti poslednú uloženú lokálnu hru (alebo ponúkne novú)
function leave(){
  if(unsub){unsub();unsub=null}
  online=false;room=null;code='';pending=[];selected=null;leaveBtn.hidden=true;
  localStorage.removeItem('scrabble-online-session');
  if(dlg.open)dlg.close();
  state=null;bag=[];makeBoard();
  try{const old=JSON.parse(localStorage.getItem('slovne-dlazdice-save'));
    if(old&&old.state&&old.state.board){state=old.state;bag=old.bag||[]}}catch(e){}
  if(state)render();else openSetup();
}

// Spracuje každú zmenu v databáze: čakáreň alebo prekreslenie rozohranej hry
function apply(d){
  if(!d){alert('Miestnosť už neexistuje.');leave();return}
  room=d;
  const list=Object.entries(d.players||{}).map(([id,p])=>({id,name:p.name,seat:p.seat})).sort((a,b)=>a.seat-b.seat);
  mySeat=list.findIndex(p=>p.id===myId);
  if(mySeat<0){alert('Nie si členom tejto miestnosti.');leave();return}
  if(d.status==='lobby'){showLobby(list,d);return}
  if(dlg.open)dlg.close();
  buildState(d,list);render();
  if(state.finished&&!endShown){ // záverečné hlásenie ukážeme len raz
    endShown=true;
    const w=state.players.slice().sort((a,b)=>b.score-a.score)[0];
    alert(`Koniec hry! Víťaz: ${w.name} (${w.score} bodov).`);
  }
}

// Zobrazí čakáreň so zoznamom hráčov a tlačidlom Spustiť pre zakladateľa
function showLobby(list,d){
  $('oMenu').hidden=true;$('oLobby').hidden=false;$('oCodeShow').textContent=code;
  $('oList').innerHTML=list.map(p=>`<div class="player"><strong>${esc(p.name)}${p.id===d.host?' (zakladateľ)':''}</strong></div>`).join('');
  const host=d.host===myId;
  $('oStart').hidden=!host;$('oStart').disabled=list.length<2;
  $('oHint').textContent=host?(list.length<2?'Čakaj na aspoň jedného ďalšieho hráča…':`Pripojených ${list.length} z ${MAX}. Môžeš spustiť hru.`):'Čakaj, kým zakladateľ spustí hru…';
  if(!dlg.open)dlg.showModal();
}

// Z dát v databáze poskladá rovnaký objekt state, aký používa lokálna hra
function buildState(d,list){
  const g=d.game||{}, h=g.history||[], sc=g.scores||{}, cn=g.counts||{};
  const board=Array.from({length:N},()=>Array(N).fill(null));
  Object.entries(g.board||{}).forEach(([k,l])=>{const [r,c]=k.split('_');board[+r][+c]={letter:l}}); // doska je v DB uložená len ako obsadené políčka
  const mine=((d.hidden||{}).racks||{})[myId]||'';
  state={board,turn:g.turn||0,moves:g.moves||0,passes:g.passes||0,finished:!!g.finished,
    history:Array.isArray(h)?h:Object.values(h),
    // vlastný stojan poznáme, súperom ukazujeme len počet písmen
    players:list.map(p=>({id:p.id,name:p.name,score:sc[p.id]||0,rack:p.id===myId?mine.split(''):Array(cn[p.id]||0).fill('?')}))};
  bag=(((d.hidden||{}).bag)||'').split('');
  if(lastMoves!==state.moves){pending=[];selected=null} // rozložený ťah zahodíme, ak sa stav hry posunul
  lastMoves=state.moves;
  const rk=state.players[mySeat].rack;
  pending.forEach(x=>{const i=rk.indexOf(x.original);if(i>=0)rk.splice(i,1)}); // položené písmená už nie sú na stojane
  if(selected!==null&&selected>=rk.length)selected=null;
}

/* ---------- Úprava vykresľovania a klikania pre online režim ---------- */

// render: najprv pôvodné vykreslenie, potom prepíšeme stojan, stav a tlačidlá podľa môjho ťahu
const baseRender=render;
render=function(){
  baseRender();
  if(!online||!state||!state.players[mySeat])return;
  const me=state.players[mySeat], my=state.turn===mySeat&&!state.finished;
  $('turnLabel').textContent=state.finished?'Hra skončila':(my?'Na ťahu: ty':'Na ťahu: '+state.players[state.turn].name);
  $('status').textContent=state.finished?'Koniec hry.':(my
    ?`${me.name}, si na ťahu. Vyber písmeno zo stojana a polož ho na dosku. V banku zostáva ${bag.length} písmen.`
    :`Na ťahu je ${state.players[state.turn].name}. Počkaj, kým odohrá.`);
  const rack=$('rack');rack.innerHTML=''; // vždy ukazujeme len vlastný stojan
  me.rack.forEach((l,i)=>{
    const b=document.createElement('button');
    b.className='rack-tile'+(selected===i?' selected':'');
    b.innerHTML=(l==='*'?'?':l)+`<small>${points[l]}</small>`;
    b.onclick=()=>{selected=selected===i?null:i;render()};
    rack.appendChild(b);
  });
  $('playBtn').disabled=!(my&&pending.length&&!busy);
  $('undoBtn').disabled=!(my&&pending.length);
  $('exchangeBtn').disabled=!(my&&selected!==null&&!busy);
  $('passBtn').disabled=!my||busy;
};

// Klikanie na dosku je povolené len hráčovi, ktorý je na ťahu
const baseCell=cellClick;
cellClick=function(r,c){
  if(online&&(!state||state.turn!==mySeat||state.finished))return;
  baseCell(r,c);
};

// Tlačidlá ťahu: v online režime volajú online verzie, inak pôvodné lokálne funkcie
$('playBtn').onclick=()=>online?playOnline():play();
$('exchangeBtn').onclick=()=>online?exchangeOnline():exchange();
$('passBtn').onclick=()=>online?passOnline():pass();

/* ---------- Ťahy v online hre ---------- */

// Potvrdenie ťahu: skontroluje ťah, spočíta body, dobrať písmená a odošle všetko naraz
async function playOnline(){
  if(busy||state.turn!==mySeat)return;
  const err=validate();if(err){alert(err);return}
  const s=calcScore(), me=state.players[mySeat];
  const rack=me.rack.slice(), b=bag.slice();
  while(rack.length<7&&b.length)rack.push(b.pop()); // dobratie z banku
  await send({tiles:pending.map(x=>({r:x.r,c:x.c,letter:x.letter})),rack,bag:b,add:s.total,
    line:`${me.name}: ${s.desc.join(', ')} – ${s.total} bodov`,passes:0,moves:state.moves+1,
    ended:b.length===0&&rack.length===0});
}

// Výmena jedného vybraného písmena za náhodné z banku
async function exchangeOnline(){
  if(busy||state.turn!==mySeat)return;
  if(pending.length)return alert('Najprv vráť položené písmená.');
  if(selected===null)return alert('Vyber písmeno, ktoré chceš vymeniť.');
  if(bag.length<7)return alert('V banku musí zostať aspoň 7 písmen na výmenu.');
  const me=state.players[mySeat], rack=me.rack.slice(), b=bag.slice();
  b.push(rack.splice(selected,1)[0]);
  rack.push(b.splice(Math.floor(Math.random()*b.length),1)[0]); // najprv vrátime, až potom ťaháme
  selected=null;
  await send({tiles:[],rack,bag:b,add:0,line:`${me.name}: vymenil(a) jedno písmeno`,
    passes:state.passes,moves:state.moves,ended:false});
}

// Pass; ak všetci passujú dvakrát po sebe, hra sa skončí
async function passOnline(){
  if(busy||state.turn!==mySeat)return;
  if(pending.length){if(!confirm('Vrátiť položené písmená a passovať?'))return;undo()}
  const me=state.players[mySeat], n=state.passes+1;
  await send({tiles:[],rack:me.rack.slice(),bag:bag.slice(),add:0,line:`${me.name}: pass`,
    passes:n,moves:state.moves,ended:n>=state.players.length*2});
}

// Odošle celý ťah jedným atomickým zápisom (doska, skóre, stojan, bank, ďalší hráč naraz)
async function send(o){
  busy=true;
  try{
    const ps=state.players, sc={}, hist=state.history.slice(), u={};
    ps.forEach(p=>sc[p.id]=p.score);sc[myId]+=o.add;
    hist.push(o.line);
    o.tiles.forEach(t=>u[`game/board/${t.r}_${t.c}`]=t.letter);
    u['hidden/bag']=o.bag.join('')||null; // prázdny reťazec by sa v databáze neuložil, preto null
    u['hidden/racks/'+myId]=o.rack.join('')||null;
    u['game/counts/'+myId]=o.rack.length;
    u['game/moves']=o.moves;u['game/passes']=o.passes;
    if(o.ended){
      // Na konci sa každému odpočítajú body za písmená zostávajúce na stojane
      ps.forEach(p=>{
        const r=p.id===myId?o.rack:(((room.hidden||{}).racks||{})[p.id]||'');
        sc[p.id]-=[...r].reduce((s,l)=>s+(points[l]||0),0);
      });
      const w=ps.slice().sort((a,b)=>sc[b.id]-sc[a.id])[0];
      hist.push(`Koniec hry – víťaz: ${w.name}`);
      u['game/finished']=true;u['status']='finished';
    }else u['game/turn']=(state.turn+1)%ps.length;
    ps.forEach(p=>u['game/scores/'+p.id]=sc[p.id]);
    u['game/history']=hist;
    pending=[];selected=null; // položené písmená sú už súčasťou zápisu
    await F.update(R(),u);
  }catch(e){
    alert('Ťah sa nepodarilo odoslať: '+e.message);
    if(room)apply(room); // vrátime stav podľa databázy
  }
  busy=false;render();
}

/* ---------- Automatické obnovenie online hry po načítaní stránky ---------- */
(async()=>{
  let s=null;
  try{s=JSON.parse(localStorage.getItem('scrabble-online-session')||'null')}catch(e){}
  if(!s||!s.code)return;
  try{
    await initFb();code=s.code;
    const snap=await F.get(R());
    if(snap.exists()&&(snap.val().players||{})[myId]){
      if($('setup').open)$('setup').close(); // úvodné okno lokálnej hry nechceme
      enter(code);
    }else{code='';localStorage.removeItem('scrabble-online-session')}
  }catch(e){code=''} // bez internetu ostáva lokálna hra
})();

})();
