import {skills,spark,party,companion,equipped,move,alive,recovery,selectedTarget,targetsAlly} from './combat.mjs';
import {adventure} from './adventure.mjs';
import {menuPages,shopOffer,shortName} from './menu.mjs';
import {turnReport} from './turn.mjs';
import {scene} from './scene.mjs';
import {drawTitle,drawHomecoming} from './title.mjs';
import {editProject} from './editor.mjs';
import {analyze} from './reach.mjs';
import {createFerry} from './wasm.mjs';
import {inspector} from './inspect.mjs';
import {ferry} from './ferry.mjs';
import {maxBytes,parseProject} from './project.mjs';
import {fieldKeys,start,input,firstDifference,actors,actorKey,facingActor,bridgeOpen,lampLit,objective} from './field.mjs';
import {display,walkPose} from './draw.mjs';

let menu=null;
let world=ferry,s=start(world);
const $=selector=>document.querySelector(selector);
const control=key=>$('[data-key="'+key+'"]');
const ctx=$('canvas').getContext('2d');
let renderField=display(ctx,world);
const inspect=inspector(()=>actors(world.maps[s.map]));
const image=ctx.createImageData(160,144);
let wasm,active=false,pending=[];
function selectEngine(useWasm){
  active=useWasm;
  $('#js').setAttribute('aria-pressed',!active);
  $('#wasm').setAttribute('aria-pressed',active);
  paint(s);
}
$('#js').onclick=()=>selectEngine(false);
$('#wasm').onclick=()=>selectEngine(true);

function unavailable(error){
  console.error(error);
  wasm=pending=null;
  $('#wasm').disabled=true;
  $('#wasm').textContent='C / WASM';
  $('#warning').textContent=error.message+'　JavaScript で続行します。';
  selectEngine(false);
}
async function load(){
  try {
    const response=await fetch(new URL('./ferry.wasm',import.meta.url));
    if(!response.ok) throw Error(response.statusText);
    wasm=await createFerry(await response.arrayBuffer());
    if(world!==ferry) wasm.configure(world);
    for(const key of pending) wasm.send(key);
    pending=null;
  } catch {
    unavailable(Error('WASM を読み込めませんでした。'));
    return;
  }
  if(!wasm.check(s)) return unavailable(Error('C と JS の内部状態が一致しません。'));
  $('#wasm').textContent='C / WASM';
  $('#wasm').disabled=false;
}
function homecoming(){
  return s.cleared&&lampLit(world,s);
}
function draw(previous,progress=16){
  drawField(previous,progress);
  if(homecoming()) return drawHomecoming(ctx);
  const item=s.loot??s.chestLoot;
  if(menu||s.service||s.battle||s.cleared||s.victory||item)
    scene(ctx,s,menu,shopOffer(world,s),item&&shortName(world.state.items[item],'どうぐ'));
}
function drawField(previous,progress){
  if(!active){
    inspect(renderField(s,progress===16?undefined:walkPose(previous,s,progress,foot)));
    return;
  }
  const {pixels,video}=wasm.frame(progress);
  for(let i=0;i<pixels.length;i++){
    const j=4*i;
    image.data[j]=image.data[j+1]=image.data[j+2]=pixels[i];
    image.data[j+3]=255;
  }
  ctx.putImageData(image,0,0);
  inspect(video);
}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
let frame,foot=0;
function paint(previous){
  cancelAnimationFrame(frame);
  if(homecoming()&&!previous.cleared&&$('#motion').checked){
    drawField(s,16);
    const start=performance.now();
    function sail(now){
      const progress=Math.max(0,Math.min(1,(now-start)/1800));
      drawHomecoming(ctx,progress);
      if(progress<1) frame=requestAnimationFrame(sail);
    }
    return sail(start);
  }
  // Sweep a highlight along the result window without redrawing field VRAM.
  const purchase=s.receipt===1&&previous.receipt!==1;
  const opened=s.chestLoot&&previous.chestLoot!==s.chestLoot;
  if((purchase||opened)&&!menu&&!s.battle&&!s.cleared&&!s.victory&&$('#motion').checked){
    draw(s);
    const started=performance.now(),y=purchase?102:4;
    function shine(now){
      const t=Math.max(0,(now-started)/320);
      ctx.fillStyle='#000';
      ctx.fillRect(2,y,156,2);
      if(t>=1) return;
      ctx.fillStyle='#fff';
      ctx.fillRect(2+Math.floor(136*t),y,20,1);
      frame=requestAnimationFrame(shine);
    }
    return shine(started);
  }
  const report=previous.report;
  if(report&&$('#motion').checked){
    const started=performance.now();
    const snapshot={battle:report.before,medicine:s.medicine};
    function hit(now){
      const elapsed=Math.max(0,now-started);
      if(elapsed>=650) return draw(s);
      scene(ctx,snapshot,null,null,null,report,elapsed);
      frame=requestAnimationFrame(hit);
    }
    return hit(started);
  }
  const dx=s.x-previous.x, dy=s.y-previous.y;
  if(previous.map!==s.map || Math.abs(dx)+Math.abs(dy)!==1){
    draw(s);
    return;
  }
  // Animation never delays inputs or advances event state.
  foot=1-foot;
  if(!$('#motion').checked) return draw(s);
  const startTime=performance.now();
  function tick(now){
    const pixels=Math.max(0,Math.min(16,Math.round((now-startTime)*16/100)));
    draw(previous,pixels);
    if(pixels<16) frame=requestAnimationFrame(tick);
  }
  tick(startTime);
}
function compare(npc){
  if(!npc){
    $('#actor').textContent='人物なし';
    $('#branch').textContent='';
    $('#paths').replaceChildren();
    return;
  }
  const history=s.comparisons[actorKey(s.map,npc)];
  const diff=firstDifference(history);
  const row=diff?.before??history?.first.branches[0];
  $('#actor').textContent=npc.name;
  $('#branch').textContent=row?
    npc.script+' · PC '+row.pc+' · '+row.op+' '+row.key+(diff?'　最初の分岐差':''):
    '調べると、命令が読んだ値と進み先を記録します。';
  const describe=(label,entry,b)=>{
    const line=document.createElement('span');
    line.textContent=b?label+'（入場 '+entry.visit+'）　'+b.value+' → PC '+b.next:label+'　未記録';
    return line;
  };
  $('#paths').replaceChildren(
    describe('初回',history?.first,row),
    describe('再訪',history?.latest,diff?.after??history?.latest?.branches[0]));
}
function render(previous=s){
  const map=world.maps[s.map];
  paint(previous);
  const npc=facingActor(map,s)??s.lastActor??actors(map)[0];
  compare(npc);
  const speaker=s.event?.speaker??map.name;
  $('#map').textContent=map.name;
  $('#pos').textContent='X '+s.x+'  Y '+s.y;
  for(const id of Object.keys(world.state.items))
    $('#state-'+id).textContent=s.items.includes(id)?'所持 × 1':'なし';
  for(const id of Object.keys(world.state.flags))
    $('#state-'+id).textContent=id===world.state.lamp?(s.flags[id]?'点灯':'消灯'):(s.flags[id]?'ON':'OFF');
  if($('#bridge')) $('#bridge').textContent=bridgeOpen(world,s)?'開通':'未開通';
  $('#visits').textContent=s.visits[s.map]+' 回目';
  const goal=objective(world,s)??(map.name+' · 調べられる場所 '+actors(map).length);
  $('#speech').textContent=s.dialogue?speaker+(s.paused?' · Step で次へ':' · A で次へ'):
    s.event?'イベントを実行中。Step で次へ。':s.hint||goal;
  ctx.canvas.setAttribute('aria-label',s.dialogue?speaker+'「'+s.dialogue+'」':'黒い帽子が主人公、「！」の人物が話せる人。宝箱と扉は A で調べる');
  if(s.victory?.gain!==undefined){
    const {gain,from,to}=s.victory;
    $('#speech').textContent='経験値 +'+gain+(to>from?' · レベルアップ！ Lv '+from+' → '+to:'')+' · '+$('#speech').textContent;
    const a=s.victory.ally;
    if(a) $('#speech').textContent+=' · '+world.combat.ally.name+' 経験値 +'+a.gain+(a.to>a.from?' · Lv '+a.from+' → '+a.to:'');
  }
  if(s.victory?.gold!==undefined) $('#speech').textContent+=' · '+s.victory.gold+' G 獲得';
  if(s.loot) $('#speech').textContent+=' · '+world.state.items[s.loot]+' を入手';
  if(s.chestLoot) $('#speech').textContent+=' · '+world.state.items[s.chestLoot]+' を入手';
  if(s.victory||s.loot||s.chestLoot) ctx.canvas.setAttribute('aria-label',$('#speech').textContent+(s.dialogue?'「'+s.dialogue+'」':''));
  control('pause').textContent=s.paused?'Resume':'Pause';
  control('pause').setAttribute('aria-pressed',s.paused);
  control('step').disabled=!s.paused||!s.event;
  control('action').disabled=!!s.event && (!s.dialogue||s.paused);
  for(const b of document.querySelectorAll('.pad button')) b.disabled=!!s.event;
  $('#menu').disabled=!!(s.event||s.battle||s.cleared||s.paused);
  $('#menu').setAttribute('aria-pressed',!!menu);
  const b=s.battle;
  const team=party(world,s);
  const weapon=equipped(world,s);
  const c=world.combat;
  const stats=companion(world,s);
  $('#party').textContent=c?[
    'Lv '+team.level,c.growth?.thresholds?'経験値 '+s.xp:'',c.reward?'HP '+(b?.hp??team.hp-s.wounds)+'/'+team.hp:'最大HP '+team.hp,c.reward?s.gold+' G':'','攻撃 '+team.attack,
    weapon?'装備 '+world.state.items[weapon.item]+'（攻撃 +'+weapon.attack+'）':'',
    s.armor?'防具 '+world.state.items[s.armor]+'（防御 +'+team.defense+'）':'',
    team.assist?'仲間 '+c.ally.name+(stats.level?' Lv '+stats.level+' 最大HP '+stats.hp:'')+(c.ally.hp?'（攻撃 '+team.assist+'）':'（毎ターン +'+team.assist+'）'):'',
    c.medicine?'薬草 ×'+s.medicine+'（HP +'+c.medicine.heal+'）':''
  ].filter(Boolean).join(' · '):'';
  control('pause').disabled=!!s.cleared;
  control('action').textContent=s.cleared?'A　タイトルへ':b?(alive(b)?'A　決定':'A　再挑戦'):'A　調べる / 次へ';
  const target=control('target');
  target.hidden=!alive(b)||!b.partner;
  if(!target.hidden) target.textContent=b.allyMax?'T　'+(b.selectAlly?c.ally.name:'あなた')+'の標的を変更':'T　ねらう敵を変更';
  const allTargets=b?.selectAlly&&b.allySelected;
  target.disabled=target.hidden||s.paused||!b.enemy||!b.partnerHp||!!allTargets;
  const skill=b?.selectAlly?(b.allySkill?spark:null):skills[b?.skill];
  const skillSelected=b?.selectAlly?b.allySelected:b?.selected;
  const spent=b?.selectAlly?b.allySpent:b?.spent;
  $('#skillBar').hidden=!skill||!alive(b);
  if(skill){
    control('skill').disabled=s.paused||spent||!(b.selectAlly?b.allyHp:b.hp);
    control('skill').textContent='B　'+skill.name+(spent?'（使用済み）':skillSelected?'（選択中）':'');
    control('skill').setAttribute('aria-pressed',!!skillSelected);
    $('#skillEffect').textContent=skill.effect+' · 1戦に1回';
  }
  if(b||s.cleared){
    for(const button of document.querySelectorAll('.pad button')) button.disabled=!alive(b)||s.paused;
    control('action').disabled=!!b&&s.paused;
    control('step').disabled=true;
    function forecast(foe,hp,right){
      if(!hp) return '';
      const side=b.partner?((allTargets||selectedTarget(b)===right?'▶ ':'')+(right?'右 ':'左 ')):'';
      const heal=recovery(b,right);
      if(heal) return side+foe.name+' '+hp+'/'+foe.hp+' → 自分を回復（最大 '+heal+' HP）';
      return side+foe.name+' '+hp+'/'+foe.hp+' → '+(targetsAlly(b,foe)?c.ally.name:'あなた')+
        (b.partner?' '+move(b,foe).cue:'')+(move(b,foe).poison?'【毒】':'');
    }
    const status=s.cleared?(homecoming()?'クリア · 灯台の明かりを頼りに船が帰ってきた！ · A でタイトルへ':'クリア · A でタイトルへ'):!alive(b)?'敗北 · A で再挑戦':
      (s.event?'':'花畑 · ')+'第'+b.turn+'ターン · '+[forecast(b.foe,b.enemy,false),forecast(b.partner,b.partnerHp,true)].filter(Boolean).join(' / ')+
      (b.partner&&b.allyMax?' · '+[b.hp&&('あなた→'+(b.target?'右':'左')),b.allyHp&&(c.ally.name+'→'+(b.allySelected?'全体':b.allyTarget?'右':'左'))].filter(Boolean).join(' / '):'')+
      ' · HP '+b.hp+'/'+team.hp+(b.allyMax?' · '+c.ally.name+' '+b.allyHp+'/'+b.allyMax:'')+
      (b.poison?' · あなた 毒 残り'+b.poison+'回':'')+(b.allyPoison?' · '+c.ally.name+' 毒 残り'+b.allyPoison+'回':'')+
      '\n'+(b.allyMax?'↑ 交代'+(b.allySkill&&b.allyHp&&!b.selectAlly&&!b.allySpent?'（仲間の技あり）':'')+' / ':'')+'← 攻撃 / → 防御'+(c?.medicine?' / ↓ 薬草':'')+
      ' · '+(b.notice??((b.selectAlly?c.ally.name:'あなた')+' '+(skillSelected?skill.name:b.heal===b.selectAlly?'薬草':(b.selectAlly?b.allyGuard:b.guard)?'防御':'攻撃')));
    $('#speech').textContent=(s.paused&&!s.cleared?'Resume で再開 · ':'')+status;
    ctx.canvas.setAttribute('aria-label',status+(alive(b)&&!recovery(b)?' · '+move(b).cue:''));
  }
  if(s.service){
    const inn=s.service===1,offer=shopOffer(world,s),multiple=offer?.goods.length>1;
    for(const button of document.querySelectorAll('.pad button')){
      button.disabled=s.paused||!!s.receipt||(!multiple&&!['left','right'].includes(button.dataset.key));
    }
    control('action').disabled=s.paused;
    control('action').textContent=s.receipt?'A　次へ':'A　決定';
    control('step').disabled=true;
    const result=[(multiple?'↑↓ 商品 / ':'')+'← はい / → いいえ · '+(s.choice?'はい':'いいえ'),offer?'購入しました':inn?'HP 全回復 +'+s.restoredHp:'薬草 +1',
      '所持金が足りません',offer?'すでに持っています':inn?'HP は満タンです':'薬草は持ちきれません'][s.receipt];
    const status=(s.paused?'Resume で再開 · ':'')+(offer?.detail??(inn?'宿屋':'薬屋'))+' · '+s.price+' G · '+result+
      (s.receipt===1?' · 残金 '+s.gold+' G':'');
    $('#speech').textContent=status;
    ctx.canvas.setAttribute('aria-label',status);
  }
  const e=s.event;
  $('#next').textContent=(s.paused?'一時停止中　':'')+(e?
    (s.paused?'Step → ': 'A で続行 → ')+e.script+' ['+e.pc+'] '+world.scripts[e.script][e.pc][0]:
    '会話またはマップ移動で開始');
  if(s.service) $('#next').textContent=s.receipt?'A で続行':'支払いの確認中';
  if(b||s.cleared) $('#next').textContent=(b?'戦闘中':'クリア')+' · VRAM はフィールドの状態';
  if(menu){
    const option=menu.options?.[menu.cursor];
    const change=option&&option.id!==s[menu.slot];
    control('action').textContent=change?(option.id?'A　装備':'A　外す'):menu.confirm?'A　決定':menu.heal?'A　薬草を使う':'A　閉じる';
    control('pause').disabled=true;
    for(const button of document.querySelectorAll('.pad button')) button.disabled=menu.total===1;
    const description=option?
      '↑↓ 選択 · '+option.name+' · '+menu.label+' '+menu.value+' → '+option.value+(change?'':'（装備中）'):
      menu.confirm?
      '薬草を1個使って HP を '+menu.heal+' 回復しますか？　← はい / → いいえ · '+(menu.yes?'はい':'いいえ'):
      menu.description;
    $('#speech').textContent=description;
    $('#next').textContent='メニュー · '+(!menu.confirm&&menu.total>1?'矢印で切り替え · ':'')+(menu.page===0&&world.quests?.length?'← 依頼 · ':'')+'M で戻る';
    ctx.canvas.setAttribute('aria-label',menu.name+' '+(menu.page+1)+'/'+menu.total+' '+description);
  }
  $('#events tbody').replaceChildren(...s.trace.map(({script,pc,op,result})=>{
    const tr=document.createElement('tr');
    for(const v of [script,pc,op,result]){
      const td=tr.insertCell();
      td.textContent=v;
      td.title=v;
    }
    return tr;
  }));
}
const limit=8192;
let historyKeys=[];
function openPage(index,recovered=0){
  const pages=menuPages(world,s);
  const page=(index+pages.length)%pages.length;
  menu={...pages[page],page,total:pages.length,gold:world.combat?.reward?s.gold:undefined};
  if(recovered){
    menu.recovered=recovered;
    menu.description='HP が '+recovered+' 回復しました · '+menu.description;
  }
  render();
}
$('#menu').onclick=()=>send('menu');
function send(key){
  // Inspecting the party never enters the input log or advances the town.
  if(key==='reset') menu=null;
  if(menu){
    const option=menu.options?.[menu.cursor];
    if(option&&(key==='up'||key==='down')){
      const count=menu.options.length;
      menu.cursor=(menu.cursor+count+(key==='up'?-1:1))%count;
      return render();
    }
    const change=option&&option.id!==s[menu.slot];
    if(key==='menu'||(key==='action'&&!menu.heal&&!change)){
      menu=null;
      return render();
    }
    if(key==='action'&&change){
      key=option.id?'equip:'+option.id:menu.remove;
    } else if(key==='action'){
      if(!menu.confirm){
        menu.confirm=true;
        menu.yes=false;
        return render();
      }
      if(!menu.yes) return openPage(menu.page);
      // Only the confirmed transaction is a replayable field input.
      key='herb';
    } else {
      const prev=key==='left'||key==='up';
      if(!prev&&key!=='right'&&key!=='down') return;
      if(!menu.confirm) return openPage(menu.page+(prev?-1:1));
      menu.yes=prev;
      return render();
    }
  }
  if(key==='menu'){
    if(!$('#menu').disabled) openPage(0);
    return;
  }
  if(s.cleared&&key!=='reset'){
    if(key==='action') showTitle();
    return;
  }
  if(key==='reset') historyKeys=[];
  else if(historyKeys.length<=limit) historyKeys.push(key);
  $('#saved').textContent=historyKeys.length>limit?'保存可能な操作数を超えました':'';

  const previous={map:s.map,x:s.x,y:s.y,receipt:s.receipt,chestLoot:s.chestLoot,cleared:s.cleared};
  if(key==='reset'){s=start(world);foot=0;}
  else {
    if(key==='action'&&!s.paused&&alive(s.battle))
      previous.report=turnReport(s.battle,world.combat?.ally?.name);
    input(world,s,key,previous.report?.observe);
  }
  if(pending) pending.push(key);
  if(wasm){
    wasm.send(key);
    if(!wasm.check(s)) unavailable(Error('C と JS の内部状態が一致しません。'));
  }
  if(menu?.options) return openPage(menu.page);
  if(key==='herb') return openPage(menu.page,menu.heal);
  render(key==='reset'?s:previous);
  if(previous.report) $('#speech').textContent+='\n'+previous.report.summary();
}
for(const b of document.querySelectorAll('[data-key]')) b.onclick=()=>{
  if (b.matches(':focus') && !b.matches(':focus-visible')) b.blur();
  send(b.dataset.key);
};
document.addEventListener('keydown',event=>{
  if($('#editor').open||$('#preferences').open) return;
  if(menu&&event.key==='Escape'){
    event.preventDefault();
    if(!event.repeat) send('menu');
    return;
  }
  if(!$('main').hidden && event.target===document.body && event.key==='Escape') return showTitle();
  if($('main').hidden){
    if(event.ctrlKey||event.metaKey||event.altKey) return;
    if(['ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();
      const delta=event.key==='ArrowUp'?2:1;
      do selected=(selected+delta)%3; while(options[selected].disabled);
      options[selected].focus();
    } else if(['a','A','Enter'].includes(event.key)){
      event.preventDefault();
      if(!event.repeat) (event.target===$('#back')?event.target:options[selected]).click();
    }
    return;
  }
  if((event.target.matches('input') && event.key.startsWith('Arrow')) || event.ctrlKey||event.metaKey||event.altKey) return;
  if(event.key==='Enter' && event.target.matches('button')) return;
  if(event.key==='t'||event.key==='T'){
    if(!event.repeat&&!control('target').disabled) send('target');
    return;
  }
  if(event.key==='b'||event.key==='B'){
    if(!event.repeat&&!$('#skillBar').hidden&&!control('skill').disabled) send('skill');
    return;
  }
  const key=({m:'menu',M:'menu',ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',a:'action',A:'action',Enter:'action'})[event.key];
  if (!key) return;
  event.preventDefault();
  if(!event.repeat||!['action','menu'].includes(key)) send(key);
});
let fileName='ferry.json',request=0;
function describeIssue(t){
  if(t.kind==='branch'){
    const reason={never:'常に不成立（成立時の分岐先 PC '+t.jump+'）',
      always:'常に成立（不成立時の進み先 PC '+(t.pc+1)+'）',
      unvisited:'この命令を実行できません'};
    return t.script+' · PC '+t.pc+' · '+t.op+' '+t.id+'　'+reason[t.outcome];
  }
  if(t.kind==='map') return t.map+' · '+t.name+'　移動できません';
  return t.map+' ('+t.x+', '+t.y+') · '+(t.kind==='exit'?'出口 '+t.name+' に進めません':t.name+(t.kind==='npc'?' に話しかけられません':' を調べられません'));
}
function setupPanel(){
  const report=analyze(world);
  $('#reachSummary').textContent='到達チェック · '+(report.complete?
    (report.issues.length?report.issues.length+' 件を確認':'指摘なし'):'探索上限のため判定保留')+'（'+report.states+' 状態）';
  $('#issues').replaceChildren(...report.issues.map(t=>{
    const line=document.createElement('li');
    line.textContent=describeIssue(t);
    return line;
  }));
  const title=world.title??fileName;
  $('#title').textContent=title;
  document.title=title+' · Tetorica DMG';
  const list=$('#state');
  list.replaceChildren();
  function add(id,label,key=''){
    const term=document.createElement('dt'),value=document.createElement('dd');
    term.textContent=label;
    term.title=key;
    value.id=id;
    list.append(term,value);
  }
  for(const [id,label] of Object.entries({...world.state.items,...world.state.flags}))
    add('state-'+id,label,id);
  if(Object.values(world.maps).some(m=>m.rows.some(r=>r.includes('=')))) add('bridge','橋',world.state.bridge);
  add('visits','現在地への入場');
}
setupPanel();
function replaceWorld(next,name){
  menu=null;
  wasm?.configure(next);
  if(pending) pending=[];
  historyKeys=[];
  $('#saved').textContent='';
  world=next;
  fileName=name;
  setupPanel();
  s=start(world);
  foot=0;
  renderField=display(ctx,world);
  $('#restore').disabled=world===ferry;
  $('#project').textContent=name+(world===ferry?' · 戦闘なし':world===adventure?' · 短編RPG':' · 読み込み完了');
  render();
}
for(const name of ['shore','seed','key']) $('#'+name).onclick=async()=>{
  const id=++request;
  try {
    const response=await fetch(new URL('./'+name+'.json',import.meta.url));
    if(!response.ok) throw Error(response.statusText);
    const text=await response.text();
    if(id===request) replaceWorld(parseProject(text),name+'.json');
  } catch(e){
    if(id===request) $('#project').textContent=fileName+' を継続中。読込失敗　'+e.message;
  }
};
$('#edit').onclick=()=>{
  request++;
  editProject(world,s.map,next=>{
    replaceWorld(next,fileName);
    $('#project').textContent=fileName+' · 反映済み。書き出すと保存できます。';
  });
};
$('#open').onclick=()=>$('#file').click();
$('#file').onchange=async event=>{
  const file=event.target.files[0];
  if(!file) return;
  event.target.value='';
  const id=++request;
  try {
    if(file.size>maxBytes) throw Error('128 KiB 以下のファイルを選んでください。');
    const text=await file.text();
    if(id===request) replaceWorld(parseProject(text),file.name);
  } catch(e){
    if(id===request) $('#project').textContent=fileName+' を継続中。読込失敗　'+e.message;
  }
};
$('#restore').onclick=()=>{ request++; replaceWorld(ferry,'ferry.json'); };
$('#save').onclick=()=>{
  const link=document.createElement('a');
  const pretty=JSON.stringify(world,null,2);
  const text=new TextEncoder().encode(pretty).length<=maxBytes?pretty:JSON.stringify(world);
  link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  link.download=fileName.replace(/\.json$/i,'')+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
render();
load();

const slot='tetorica.field.save.1',animation='tetorica.field.motion';
const options=Array.from(document.querySelectorAll('#cover button'));
let selected=0;
function readLocal(key){
  try{return localStorage.getItem(key);}catch{return null;}
}
$('#motion').checked=(readLocal(animation)??String(!reducedMotion.matches))==='true';
$('#motion').onchange=()=>{
  try{localStorage.setItem(animation,String($('#motion').checked));}
  catch{$('#notice').textContent='設定はこの画面を閉じるまで有効です。';}
};
function highlight(i){
  selected=i;
  drawTitle($('#cover canvas').getContext('2d'),i,!$('#resume').disabled);
}
options.forEach((button,i)=>button.onfocus=()=>highlight(i));
function showTitle(){
  cancelAnimationFrame(frame);
  menu=null;
  request++;
  $('main').hidden=true;
  $('#intro').hidden=false;
  $('#resume').disabled=!readLocal(slot);
  $('#notice').textContent='↑ ↓ で選択、A または Enter で決定';
  document.title='灯台の渡し場 · Tetorica DMG';
  highlight(0);
  $('#begin').focus();
}
function enter(){
  $('#intro').hidden=true;
  $('main').hidden=false;
  $('#back').hidden=false;
  document.title=$('#title').textContent+' · Tetorica DMG';
  render();
}
$('#home').onclick=showTitle;
$('#back').onclick=enter;
$('#begin').onclick=()=>{
  replaceWorld(adventure,'adventure.json');
  enter();
};
$('#settings').onclick=()=>$('#preferences').showModal();
$('#checkpoint').onclick=()=>{
  try{
    if(historyKeys.length>limit) throw Error('保存可能な操作数を超えました。');
    parseProject(JSON.stringify(world));
    localStorage.setItem(slot,JSON.stringify({version:1,individualTargets:true,world,fileName,keys:historyKeys}));
    $('#saved').textContent='進行を保存しました';
  }catch(e){$('#saved').textContent='保存失敗　'+e.message;}
};
$('#resume').onclick=()=>{
  try{
    const data=JSON.parse(readLocal(slot));
    if(data?.version!==1||typeof data.fileName!=='string'||!Array.isArray(data.keys)||
      data.keys.length>limit) throw Error('保存形式を確認してください。');
    const next=parseProject(JSON.stringify(data.world));
    const allowed=fieldKeys(next);
    if(data.keys.some(k=>!allowed.includes(k))) throw Error('保存された操作を確認してください。');
    const restored=start(next);
    const replay=[];
    for(const key of data.keys){
      input(next,restored,key);
      replay.push(key);
      // Earlier saves used T for both members. Mirror it without changing the cursor.
      const b=restored.battle;
      if(!data.individualTargets&&key==='target'&&b?.hp&&b.allyHp&&b.enemy&&b.partnerHp&&!restored.paused){
        for(const extra of ['up','target','up']){
          input(next,restored,extra);
          replay.push(extra);
        }
      }
    }
    replaceWorld(next,data.fileName);
    s=restored;
    historyKeys=replay;
    if(pending) pending=historyKeys.slice();
    if(wasm){
      for(const key of historyKeys) wasm.send(key);
      if(!wasm.check(s)) unavailable(Error('C と JS の復元結果が一致しません。'));
    }
    enter();
  }catch(e){$('#notice').textContent='読み込み失敗　'+e.message;}
};
showTitle();
