/* ===== temy.js – vzhľad hry Scrabble: farebné témy, tmavý režim, oprava dosky na iPhone =====
   Načíta sa na konci index.html (po online.js). Pôvodné CSS nemení, len ho prebije. */
(function(){

// Farebné palety tém (svetlý režim); názvy kľúčov sa menia na CSS premenné --green, --cell...
const TEMY={
  klasicka:{n:'Klasická zelená',green:'#244b3c',green2:'#35634e',cream:'#f3e8cf',paper:'#fff8e9',ink:'#24352d',line:'#cdbb98',board:'#a89470',cell:'#e6d6b7',cline:'#b5a27e',center:'#c9ad72',tw:'#d58f83',dw:'#e9b5a9',tl:'#83b4b1',dl:'#a9c8b7',status:'#edf1df',sec:'#e8dcc2'},
  modra:{n:'Modrá',green:'#1f3f66',green2:'#2f5f94',cream:'#e8eef6',paper:'#f7faff',ink:'#1c2b3d',line:'#b9c8dc',board:'#7f93ad',cell:'#d3deec',cline:'#9fb0c7',center:'#a9bddb',tw:'#d98a8a',dw:'#efb7b7',tl:'#6fa8d6',dl:'#a6cbe8',status:'#e4edf8',sec:'#dbe5f1'},
  ruzova:{n:'Ružová',green:'#7a2e55',green2:'#a34574',cream:'#f8eaf0',paper:'#fffafc',ink:'#3b2230',line:'#e0c0d0',board:'#b58a9f',cell:'#efd8e2',cline:'#cfa9bb',center:'#e0b0c8',tw:'#c9647a',dw:'#eba2b3',tl:'#7fb3b0',dl:'#b4d4cf',status:'#f8e6ee',sec:'#f1dce6'}
};
const KLUC='scrabble-vzhlad';

// Zloží CSS: premenné jednotlivých tém, tmavý režim a pravidlá, ktoré prebijú pôvodné farby a rozmery
const premenne=t=>Object.entries(t).filter(([k])=>k!=='n').map(([k,v])=>`--${k}:${v}`).join(';');
const css=`
html{--tile:#f6e8c8;--tileline:#b69b68;--tileink:#342b1d;--pend:#ffe5a7;--rack:#f1dfb8;--active:var(--status);--head:var(--green);--muted:#786e5c;--field:#fffdf6;--bt:#3d2b27;--bt2:#66573e}
${Object.entries(TEMY).map(([id,t])=>`html[data-tema="${id}"]{${premenne(t)}}`).join('\n')}
/* Tmavý režim prepíše len neutrálne farby, aby si téma zachovala svoj akcent */
html[data-tma="1"]{--cream:#12171a;--paper:#1c2328;--ink:#e8e4d8;--line:#3a464d;--board:#0b0f11;--cell:#2a343a;--cline:#3a464d;--center:#4a5a63;--tw:#8f4a4a;--dw:#6e3c43;--tl:#2f6a78;--dl:#355f52;--status:#232d33;--active:#26343b;--sec:#2c363c;--head:#e6d9b5;--muted:#a9a48f;--field:#222b31;--bt:#f0e6d8;--bt2:#b8b29c;--rack:#d9c9a5;--tile:#e9dcc0;--tileink:#2a2418;--pend:#f0c96a;color-scheme:dark}
/* Pozadie celej stránky, aby pri oddialení nevznikol "odstrihnutý" pruh */
html,body{background:var(--cream);overflow-x:hidden}
h2,.score{color:var(--head)}
.muted{color:var(--muted)}
.status{background:var(--status);border-color:var(--line)}
.player{border-color:var(--line)}
.player.active{background:var(--active)}
.history div{border-color:var(--line)}
.secondary{background:var(--sec);border-color:var(--line)}
.field input,.field select{background:var(--field);border-color:var(--line)}
/* Doska: žiadna pevná minimálna šírka, štvorce sa prispôsobia šírke displeja */
.board-wrap{overflow:visible;padding:0}
.board{min-width:0!important;max-width:min(100%,850px);grid-template-columns:repeat(15,minmax(0,1fr));gap:2px;padding:3px;background:var(--board)}
.cell{background:var(--cell);border-color:var(--cline);color:var(--bt2)}
.cell.center{background:var(--center)}
.cell.tw{background:var(--tw);color:var(--bt)}.cell.dw{background:var(--dw);color:var(--bt)}
.cell.tl{background:var(--tl);color:var(--bt)}.cell.dl{background:var(--dl);color:var(--bt)}
.cell .bonus{font-size:clamp(6px,2vw,10px);font-weight:800}
.cell .tile{background:var(--tile);border-color:var(--tileline);color:var(--tileink);font-size:clamp(13px,4.4vw,21px)}
.tile.pending{background:var(--pend)}
.tile small{font-size:clamp(6px,1.9vw,8px)}
.rack-tile{background:var(--rack);border-color:var(--tileline);color:var(--tileink)}
@media(max-width:560px){header{padding:12px 14px}header p{display:none}h1{font-size:22px}main{padding:8px;gap:8px}.panel{padding:8px}}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

/* ---------- Ukladanie a použitie vzhľadu ---------- */

// Načíta uložený výber (téma + režim) alebo predvolené hodnoty
function nacitaj(){
  const def={tema:'klasicka',rezim:'svetly'};
  try{return Object.assign(def,JSON.parse(localStorage.getItem(KLUC)||'{}'))}catch(e){return def}
}

// Nastaví na <html> atribúty, podľa ktorých CSS vyberie tému a svetlý/tmavý režim
function pouzi(){
  const v=nacitaj();
  const tma=v.rezim==='tmavy'||(v.rezim==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches); // "auto" sleduje nastavenie telefónu
  const r=document.documentElement;
  r.dataset.tema=TEMY[v.tema]?v.tema:'klasicka';
  r.dataset.tma=tma?'1':'0';
}
pouzi();
try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',pouzi)}catch(e){}

/* ---------- Dialóg "Vzhľad" ---------- */

// Okno s dvoma výbermi: farebná téma a režim; zmena sa použije hneď
const dlg=document.createElement('dialog');
dlg.innerHTML=`<h2>Vzhľad</h2>
<div class="field"><label for="tTema">Farebná téma</label><select id="tTema">${Object.entries(TEMY).map(([id,t])=>`<option value="${id}">${t.n}</option>`).join('')}</select></div>
<div class="field"><label for="tRezim">Režim</label><select id="tRezim"><option value="svetly">Svetlý</option><option value="tmavy">Tmavý</option><option value="auto">Podľa telefónu</option></select></div>
<div class="actions"><button id="tZavri">Hotovo</button></div>`;
document.body.appendChild(dlg);

// Uloží aktuálny výber a prekreslí vzhľad
function zmena(){
  try{localStorage.setItem(KLUC,JSON.stringify({tema:dlg.querySelector('#tTema').value,rezim:dlg.querySelector('#tRezim').value}))}catch(e){}
  pouzi();
}
dlg.querySelector('#tTema').onchange=zmena;
dlg.querySelector('#tRezim').onchange=zmena;
dlg.querySelector('#tZavri').onclick=()=>dlg.close();

// Tlačidlo "Vzhľad" v hlavičke (vedľa tlačidla Nová hra)
const btn=document.createElement('button');btn.className='secondary';btn.textContent='Vzhľad';
const ng=document.getElementById('newGameTop');
ng.parentNode.insertBefore(btn,ng);
btn.onclick=()=>{
  const v=nacitaj();
  dlg.querySelector('#tTema').value=TEMY[v.tema]?v.tema:'klasicka';
  dlg.querySelector('#tRezim').value=v.rezim;
  dlg.showModal();
};

/* ---------- Skrátené popisy prémiových políčok ---------- */

// Na malých štvorcoch sa dlhé popisy nezmestia, preto ich po každom vykreslení skrátime (3× SLOVO -> 3S)
const SKR={'3× SLOVO':'3S','2× SLOVO':'2S','3× PÍSMENO':'3P','2× PÍSMENO':'2P'};
const povodny=render; // render môže byť už upravený súborom online.js, preto ho len obalíme
render=function(){
  povodny();
  document.querySelectorAll('.cell .bonus').forEach(e=>{const s=SKR[e.textContent];if(s)e.textContent=s});
};
render();

})();
