import {advanceNpcTalk,compareNpcTalk,reserveTalk,frontSpeaker,leaderName,openingLine} from './talk.mjs';
import {assignNpcSprites,npcFrame,openingNpcState,npcMovementDifference,openingField,stepDown,openingSample} from './field.mjs';
import {openingButtons,endFrame,talkFrame,fieldSnapshot} from './opening.mjs';
const $ = s=>document.querySelector(s);
const ctx=$('#lcd').getContext('2d'), image=ctx.createImageData(160,144);
let generation=0, project, gb, playing=false, timer, last, loading;
const held=new Map();
function setBusy(busy){
  for(const id of ['#openingTalk','#opening','#pause','#reboot'])$(id).disabled=busy;
}
function pause(stop) {
  cancelAnimationFrame(timer);
  held.clear();
  playing=!stop;
  $('#pause').textContent=playing?'一時停止':'再開';
  if (playing) {
    $('#openingResult').hidden=true;
    $('#gameStatus').textContent='Files から起動 · 16 banks';
    last=performance.now();
    timer=requestAnimationFrame(run);
  }
}
function run(now) {
  const interval=1000*70224/4194304;
  last=Math.max(last,now-interval*4);
  let ptr;
  try {
    while(now-last>=interval) {
      ptr=gb.frame([...held.values()].reduce((a,b)=>a|b,0));
      if (!ptr) throw Error('フレーム待ちが上限を超えました。');
      last+=interval;
    }
    if(ptr)draw(ptr);
    timer=requestAnimationFrame(run);
  } catch(error) { pause(true); $('#gameStatus').textContent=error.message; }
}
function draw(ptr) {
  const shades=new Uint8Array(gb.memory.buffer,ptr,160*144);
  for(let i=0;i<shades.length;i++) {
    image.data.fill(255-85*shades[i],4*i,4*i+3);
    image.data[4*i+3]=255;
  }
  ctx.putImageData(image,0,0);
}
function boot() {
  $('#openingResult').hidden=true;
  pause(true);
  const rom=project.assemble();
  new Uint8Array(gb.memory.buffer,gb.image(),rom.length).set(rom);
  if (!gb.boot()) throw Error('起動できません。');
}
function start() {
  boot();
  pause(false);
}
export function closeGame() {
  generation++;
  if(project && $('#opening').disabled){
    $('#gameStatus').textContent='早送りを中断 · 一時停止';
    setBusy(false);
  }
  pause(true);
}
export function clearGame() {
  closeGame();
  project=null;
  ctx.clearRect(0,0,160,144);
  $('#gameStatus').textContent='';
}
export async function openGame(next) {
  if(project===next)return;
  const token=++generation;
  setBusy(true);
  $('#gameStatus').textContent='起動中…';
  try {
    loading ??= fetch(new URL('./player.wasm',import.meta.url)).then(async res=>{
      if(!res.ok) throw Error('player.wasm を読み込めません。');
      const api=(await WebAssembly.instantiate(await res.arrayBuffer())).instance.exports;
      api._initialize();
      return api;
    });
    gb=await loading;
    if(token!==generation || project===next) return;
    project=next;
    start();
    setBusy(false);
  } catch(error) {
    if(token!==generation) return;
    loading=null;
    project=null;
    $('#gameStatus').textContent=error.message;
  }
}
$('#reboot').onclick=()=>{if(confirm('セーブを消去して Files から再起動しますか？')) start();};
$('#pause').onclick=()=>pause(playing);
const keys=['KeyZ','KeyX','ShiftLeft','Enter','ArrowRight','ArrowLeft','ArrowUp','ArrowDown'];
window.onkeydown=e=>{
  const index=keys.indexOf(e.code);
  if(!playing || index<0 || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  held.set(e.code,1<<index);
};
window.onkeyup=e=>held.delete(e.code);
window.onblur=()=>held.clear();
for(const [i,name] of ['A','B','Select','Start','→','←','↑','↓'].entries()) {
  const b=document.createElement('button');
  b.textContent=name;
  b.onpointerdown=e=>{
    if(!playing) return;
    b.setPointerCapture(e.pointerId);
    held.set(e.pointerId,1<<i);
  };
  b.onlostpointercapture=e=>held.delete(e.pointerId);
  $('#pad').append(b);
}

let prediction;
$('#opening').onclick=async()=>{
  const choice=$('#openingTalk').value;
  const menu=choice==='Start'||choice==='Select';
  const button=menu?(choice==='Start'?8:4):1;
  const action=menu?choice:'A';
  const aStart=menu?12908:Number(choice);
  const finish=aStart?talkFrame:endFrame;
  if(!confirm('セーブを消去して Files から再起動し、冒頭を早送りしますか？ 最後の入力は'+(aStart?'下 → '+action+'（'+aStart+'）':'下')+'です。'))return;
  const token=++generation;
  setBusy(true);
  try {
    boot();
    const field=openingField(project.files);
    const npc=openingNpcState(field,0xf0);
    field.cells=npc.subarray(4096);
    let firstDifference;
    prediction=undefined;
    let stepResult,speaker,stepMatches=0;
    for(let frame=1;frame<=finish;frame++){
      if(!menu&&aStart&&frame===aStart+2){
        const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
        npc[0x42c]=field.player.x;
        npc[0x42d]=field.player.y;
        npc[0x434]=field.player.mask;
        npc[0x43d]=Number(field.player.remaining>0);
        speaker=frontSpeaker(npc);
        if(speaker.slot===0&&speaker.type===1&&speaker.event===8){
          const talk=reserveTalk(field,project.files.get('events/4833.json'),[leaderName(ram)],speaker);
          if(talk)prediction={talk,model:npc,slot:speaker.slot,table:project.files.get('banks/0F.bin'),mismatch:firstDifference};
        }
      }
      const raw=openingButtons(frame,aStart,button);
      const ptr=gb.frame(raw);
      if(!ptr)throw Error('フレーム待ちが上限を超えました。');
      if(frame===12840){
        const original=new Uint8Array(gb.memory.buffer,gb.work_ram()+4096,4096);
        const matches=field.cells.reduce((n,v,i)=>n+(v===original[i]),0);
        $('#fieldMatch').textContent='初期配置 · Files と原本の一致 '+matches+' / 4096 マス（フレーム 12840）'
          +' · 地形イベント '+field.links.length+' · NPC '+field.actors.length;
      }
      if(frame>=12863&&(!menu||frame<=endFrame)){
        const status=stepDown(field,frame===12863);
        stepResult??=status;
        const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
        if(prediction)advanceNpcTalk(prediction,frame,raw);
        else npcFrame(npc,project.files.get('banks/0F.bin'));
        if(prediction)compareNpcTalk(prediction,frame,ram);
        const diff=prediction?undefined:npcMovementDifference(npc,ram);
        if(diff!==undefined)firstDifference??=frame+' / '+(0xc000+diff).toString(16).toUpperCase();
        const {x,y,moving}=fieldSnapshot(gb);
        const actual=[x,y,moving,ram[0x434],ram[0x14df],ram[0x151f]];
        if(frame<=endFrame&&openingSample(field).every((v,i)=>v===actual[i]))stepMatches++;
        if(frame===endFrame){
          const label={started:'下に1歩',occupied:'NPC が正面を占有',blocked:'地形で停止'};
          $('#fieldMatch').textContent+=' · 下入力（JS）'+(label[stepResult]??'判定対象外')
            +' · 原本と一致 '+stepMatches+' / 17 フレーム'
            +' · NPC 移動（Files）'+(firstDifference?'最初の差 '+firstDifference:'17 フレーム一致');
        }
      }
      if(frame%360===0||frame===finish){
        draw(ptr);
        $('#gameStatus').textContent='早送り · '+frame+' / '+finish;
        if(frame!==finish){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if(token!==generation)return;
        }
      }
    }
    const {map,x,y,slots,offsets,moving,type,event}=fieldSnapshot(gb);
    $('#gameStatus').textContent='固定入力終了 · 一時停止 · 07:'+map+' ('+x+', '+y+')';
    if(map!=='4833'||x!==31||![19,20].includes(y)||moving){
      $('#gameStatus').textContent+=' · 想定地点と異なります';
      return;
    }
    $('#gameStatus').textContent+=y===19?' · 移動なし':' · 下に1歩';
    const link=$('#openingEvent');
    link.hidden=true;
    if(menu){
      $('#gameStatus').textContent+=' · '+action+' 開始 '+aStart;
    }else if(aStart){
      const events=project.files.get('events/'+map+'.json');
      const matches=events.filter(e=>e.source==='NPC'&&e.type===type&&e.number===event);
      const hex=n=>n.toString(16).padStart(2,'0').toUpperCase();
      const key=hex(type)+':'+hex(event);
      $('#gameStatus').textContent+=type===255&&event===255?' · A 後の予約なし':' · A 後の予約 '+key;
      $('#gameStatus').textContent+='（A 開始 '+aStart+'）';
      if(speaker){
        const {reason,x,y,slot,ox,oy}=speaker;
        const message={busy:'移動中',outside:'範囲外',empty:'占有なし',layer:'通行層が異なる',missing:'該当枠なし'};
        const target=reason==='found'?'枠'+slot+'（補正 '+ox+', '+oy+' px）':message[reason];
        const position=x===undefined?'':' ('+x+', '+y+')';
        $('#fieldMatch').textContent+=' · A 判定前 '+(aStart+2)+'（JS）正面'+position+' → '+target;
      }
      if(matches.length===1){
        const page=matches[0].page;
        if(page)$('#fieldMatch').textContent+=' · 会話 '+key+'（Files）名前枠 '+(page.partyIndex+1)
          +' ＋ 本文 '+Array.from(page.text).length+' 文字 → 入力待ち';
        link.dataset.index=events.indexOf(matches[0]);
        link.textContent='Event '+key+' を開く';
        link.hidden=false;
      }
    }
    $('#walkLog').hidden=true;
    const compare=$('#finishTalk');
    compare.dataset.mode=menu?'menu':'talk';
    compare.textContent=(menu?'B で戻って':'会話を閉じて')+'4人の歩行を比較';
    compare.hidden=!menu&&!(aStart&&type===1&&event===8&&slots.some(s=>s.slot===0&&s.type===type&&s.event===event));
    showSlots(slots,offsets,menu);
    $('#openingResult').hidden=false;
  } catch(error) {
    $('#gameStatus').textContent=error.message;
  } finally {
    if(token===generation)setBusy(false);
  }
};

function position(s,offsets){
  const {dx,dy}=offsets[s.slot];
  const shift=dx||dy?' + 移動補正 ('+dx+', '+dy+') px':'';
  return '枠'+s.slot+' ('+s.x+', '+s.y+')'+shift;
}

function showSlots(slots,offsets,menu=false){
  $('#openingResult p').textContent='配置中の NPC（マップ全体） · '+
    slots.map(s=>position(s,offsets)).join(' ／ ');
  if(menu)return;
  const copy=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192).slice();
  const candidates=assignNpcSprites(copy).map(({slot,offset})=>
    '枠'+slot+' → '+(offset===160?'空きなし':'OAM '+offset/4+'〜'+(offset/4+3)));
  $('#openingResult p').textContent+=' · 描画候補（現在座標） '+(candidates.join(' ／ ')||'なし');
}

$('#finishTalk').onclick=()=>{
  const menu=$('#finishTalk').dataset.mode==='menu';
  const log=$('#walkLog');
  const rows=log.querySelector('tbody');
  rows.replaceChildren();
  log.hidden=false;
  $('#finishTalk').hidden=true;
  const record=(frame,label,state)=>{
    const row=rows.insertRow();
    row.insertCell().textContent=frame;
    row.insertCell().textContent=label;
    for(let i=0;i<4;i++){
      const slot=state.slots.find(s=>s.slot===i);
      const cell=row.insertCell();
      if(!slot){cell.textContent='—';continue;}
      const {dx,dy}=state.offsets[i];
      cell.textContent='('+slot.x+', '+slot.y+') ['+dx+', '+dy+']';
    }
  };
  const before=fieldSnapshot(gb);
  record(talkFrame,menu?'メニュー中':'会話中',before);
  let releasedAt,arrived=false;
  const draws=[];
  const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  const limit=menu?13260:13256;
  const model=prediction?.model;
  for(let f=talkFrame+1;f<=limit;f++){
    const raw=f>=13200&&f<(menu?13205:13204)?(menu?2:1):0;
    const candidate=prediction&&advanceNpcTalk(prediction,f,raw);
    const ptr=gb.frame(raw);
    if(prediction)compareNpcTalk(prediction,f,ram);
    if(!ptr){
      $('#gameStatus').textContent='フレーム待ちが上限を超えました。';
      return;
    }
    if(f<13199)continue;
    const state=fieldSnapshot(gb);
    if(f===13199&&!menu){
      const page=project.files.get('events/4833.json').find(e=>e.page)?.page;
      if(page){
        const name=leaderName(new Uint8Array(gb.memory.buffer,gb.work_ram(),8192));
        const {pixels,width,x,y}=openingLine(project.files,page,name,16);
        const lcd=new Uint8Array(gb.memory.buffer,ptr,160*144);
        const matches=pixels.reduce((sum,v,i)=>sum+(v===lcd[(y+Math.floor(i/width))*160+x+i%width]),0);
        $('#fieldMatch').textContent+=' · 閉じる前の会話行（名前を含む）原本と一致 '+matches+' / '+pixels.length+' 画素';
      }
    }
    if(f===13199)record(f,menu?'B 入力直前':'A 入力直前',state);
    const changed=menu&&state.slots.some(s=>{
      if(s.slot>=4)return false;
      const old=before.slots.find(v=>v.slot===s.slot);
      const {dx,dy}=state.offsets[s.slot];
      return old&&(old.x!==s.x||old.y!==s.y||before.offsets[s.slot].dx!==dx||before.offsets[s.slot].dy!==dy);
    });
    if(!releasedAt&&(menu?changed:state.type===255&&state.event===255)){
      releasedAt=f;
      record(f,menu?'位置変化':'予約解除',state);
    }
    if(model&&releasedAt){
      const draw=candidate,firstDiff=prediction.mismatch;
      if(draw){
        const {slot,direction,decision}=draw;
        const result=direction===undefined?(model[0x600+16*slot]&128?'空き':'対象外'):
          ['下','上','左','右'][direction];
        let detail='';
        if(direction!==undefined){
          if(decision==='accepted')detail=firstDiff?' 1px（予測）':' 1px・占有移転一致';
          else detail=' '+({busy:'移動中',outside:'範囲外',occupied:'占有済み',blocked:'通行不可',layer:'通行層不一致'}[decision]??'対象外');
        }
        draws.push('+'+(f-releasedAt)+' 枠'+slot+'（'+result+'）'+detail);
      }
    }
    const offset=state.offsets[0];
    if(releasedAt&&!arrived&&offset&&offset.dx===0&&offset.dy===0){
      arrived=true;
      if(f!==releasedAt)record(f,'枠0 補正なし',state);
    }
    if(model&&releasedAt&&f===releasedAt+24)record(f,'解除から24フレーム',state);
    if((releasedAt&&f===releasedAt+(menu?25:40))||f===limit){
      record(f,'観測終了',state);
      if(prediction?.walking){
        const {resume,arrival,mismatch}=prediction;
        $('#fieldMatch').textContent+=' · 枠0（JS）再開 '+(resume??'未確認')+' → 到着 '+(arrival??'未確認')
          +(mismatch?' · 最初の差 '+mismatch:arrival?' · 到着まで原本と一致':'');
      }
      if(model&&releasedAt)$('#fieldMatch').textContent+=' · NPC 移動（Files）予約 '+prediction.reserved+' → '+['下','上','左','右'][prediction.facing]+'向き · 解除後 '
        +(prediction.mismatch?'最初の差 '+prediction.mismatch:(f-releasedAt+1)+' フレーム連続一致');
      if(model&&!prediction.mismatch)$('#fieldMatch').textContent+=' · 会話枠 20×8 を含む D000〜DFFF 全4,096バイト一致';
      if(draws.length)$('#fieldMatch').textContent+=' · 解除からの移動候補（JS）'+draws.join(' → ');
      draw(ptr);
      showSlots(state.slots,state.offsets);
      $('#gameStatus').textContent='一時停止 · '+f+' · 観測終了';
      break;
    }
  }
};
