import {rules,weapons} from './combat.mjs';
import {destination,maxMaps,maxScripts} from './project.mjs';
import {directions,actors,exitTiles,exitFor,stateIds} from './field.mjs';

export function reserved(m,x,y,except){
  return actors(m).some(a=>{
    if(a===except) return false;
    const [dx,dy]=directions[a.walk]??[0,0];
    return (a.x===x&&a.y===y)||(a.x+dx===x&&a.y+dy===y);
  });
}

export function paintTile(w,map,x,y,t){
  const m=w.maps[map],rows=m.rows.map(r=>[...r]);
  const width='HL'.includes(t)?2:1, height=t==='L'?3:width;
  if(x+width>16||y+height>10||t==='L'&&(x===0||x===14)) throw Error('建物の位置を確認してください。灯台の左右には余白が必要です。');
  // Remove the entire previous building, including when painting over its corner.
  function clear(i,j,kind){
    if(rows[j]?.[i]!==kind) return;
    rows[j][i]='.';
    clear(i+1,j,kind);clear(i-1,j,kind);clear(i,j+1,kind);clear(i,j-1,kind);
  }
  for(let j=y;j<y+height;j++) for(let i=x;i<x+width;i++){
    if(!'.:f'.includes(t)&&(reserved(m,i,j)||
        w.start.map===map&&w.start.x===i&&w.start.y===j)) throw Error('先に人物か開始地点を移動してください。');
    if('HL'.includes(rows[j][i])) clear(i,j,rows[j][i]);
  }
  for(let j=y;j<y+height;j++) for(let i=x;i<x+width;i++){
    if(width===2&&(rows[j][x-1]===t||rows[j][x+width]===t||rows[y-1]?.[i]===t||rows[y+height]?.[i]===t))
      throw Error('同じ建物の間は1マス空けてください。');
    rows[j][i]=t;
  }
  m.rows=rows.map(r=>r.join(''));
}

// Keep existing jumps attached to the same instruction across row edits.
export function spliceCommand(code,pc,insert){
  if(insert&&code.length>=64) throw Error('イベントは64命令までです。');
  if(!insert&&pc===code.length-1) throw Error('最後の END は削除できません。');
  for(const row of code) if(row[0]==='IF'||row[0]==='HAS'){
    if(insert&&row[2]>=pc) row[2]++;
    if(!insert&&row[2]>pc) row[2]--;
  }
  if(insert) code.splice(pc,0,['SAY','こんにちは。']);
  else {
    const [removed]=code.splice(pc,1);
    if(removed[0]==='BUY'&&code[pc][0]==='GOODS') code[pc][0]='BUY';
  }
}

export function addMap(w,source){
  if(Object.keys(w.maps).length>=maxMaps) throw Error('地図は16枚までです。');
  let i=1;
  while(w.maps['map'+i]) i++;
  const id='map'+i;
  const m=source?structuredClone(w.maps[source]):{rows:Array(10).fill('.'.repeat(16))};
  m.name=source?m.name.slice(0,36)+'の複製':'新しい地図 '+i;
  w.maps[id]=m;
  return id;
}

export function checkRemoval(w,id){
  const refs=[];
  if(w.start.map===id) refs.push('開始地点');
  for(const [script,code] of Object.entries(w.scripts)) code.forEach(([op,target],pc)=>{
    if(op==='WARP'&&target===id) refs.push(script+' PC '+pc+' (WARP)');
  });
  for(const q of w.quests??[]) if(q.steps.some(h=>h.map===id)) refs.push('依頼 '+q.name);
  w.hints?.forEach((h,i)=>{if(h.map===id) refs.push('案内文 hints['+i+']');});
  if(refs.length) throw Error(id+' を削除できません。参照先を変更してください。 '+refs.join('、'));
}

export function removeMap(w,id){
  checkRemoval(w,id);
  delete w.maps[id];
}

export function bindExit(m,t,id){
  if(m.exit){
    m.exits=Object.fromEntries(exitTiles.filter(k=>m.rows.some(r=>r.includes(k))).map(k=>[k,m.exit]));
    delete m.exit;
  }
  m.exits??={};
  m.exits[t]=id;
}

export function connect(w,map,t,dest,x,y){
  if(!destination(w,dest,x,y)) throw Error('人物がいない地面・道・花を選んでください。');
  const m=w.maps[map],old=exitFor(m,t),code=w.scripts[old];
  // A shared event or one containing story logic must stay intact.
  const shared=old&&Object.entries(w.maps).some(([k,other])=>
    actors(other).some(n=>n.script===old)||exitTiles.some(side=>
      (k!==map||side!==t)&&(other.exits?.[side]===old||
        other.exit===old&&other.rows.some(r=>r.includes(side)))));
  let id=old;
  if(!code||shared||code.length!==2||code[0][0]!=='WARP'){
    if(Object.keys(w.scripts).length>=maxScripts) throw Error('移動用のイベントを作れません。上限は'+maxScripts+'本です。');
    let i=1;
    while(w.scripts['warp'+i]) i++;
    id='warp'+i;
  }
  w.scripts[id]=[['WARP',dest,x,y],['END']];
  bindExit(m,t,id);
  return id;
}

export function addState(w,group){
  const ids=stateIds(w);
  if(ids.length>=16) throw Error('アイテムとフラグは合計16件までです。');
  const prefix=group==='items'?'item':'flag';
  let i=1;
  while(ids.includes(prefix+i)) i++;
  w.state[group][prefix+i]=(group==='items'?'アイテム':'フラグ')+i;
  return prefix+i;
}

// Keep the item ID stable so existing chests and conditions still work.
// A draft may contain a blank bonus until the story dialog validates it.
export function setWeapon(w,item,attack){
  setEquipment(w,item,'attack',attack);
}
export function setEquipment(w,item,stat,value){
  if(!Object.hasOwn(w.state.items,item)) throw Error('未登録のアイテムです');
  w.combat??=structuredClone(rules(w));
  const list=weapons(w);
  delete w.combat.weapon;
  w.combat.weapons=list;
  for(const [key,entries] of [['attack',list],['defense',w.combat.armor??=[]]]){
    const index=entries.findIndex(v=>v.item===item);
    if(key!==stat||value===null){
      if(index>=0) entries.splice(index,1);
    }else if(index>=0) entries[index][key]=value;
    else entries.push({item,[key]:value});
  }
}

export function removeState(w,group,id){
  const refs=[];
  for(const [map,m] of Object.entries(w.maps)) for(const n of actors(m))
    if(n.openWhen===id) refs.push(map+' · '+n.name);
  if(weapons(w).some(v=>v.item===id)||w.combat?.armor?.some(v=>v.item===id)) refs.push('装備');
  for(const enemy of w.combat?.enemies??[]) if(enemy.drop===id) refs.push(enemy.name+'のドロップ');
  if(w.combat?.ally?.flag===id) refs.push('仲間');
  if(w.combat?.growth?.flag===id) refs.push('成長');
  if(w.state.bridge===id) refs.push('橋');
  if(w.state.lamp===id) refs.push('灯台');
  for(const q of w.quests??[]) if(q.done===id||q.steps.some(h=>h.when===id)) refs.push('依頼 '+q.name);
  w.hints?.forEach((h,i)=>{if(h.when===id) refs.push('案内文 '+(i+1));});
  for(const [name,code] of Object.entries(w.scripts)) code.forEach(([op,arg],pc)=>{
    if(['HAS','GIVE','BUY','GOODS','IF','SET'].includes(op)&&arg===id) refs.push(name+' PC '+pc+' ('+op+')');
  });
  if(refs.length) throw Error(id+' は使用中です。'+refs.join('、'));
  delete w.state[group][id];
}

export function scriptUses(w,id){
  const uses=[];
  for(const [k,m] of Object.entries(w.maps)){
    for(const n of actors(m)) if(n.script===id) uses.push(k+' · '+n.name);
    for(const t of exitTiles) if(m.rows.some(r=>r.includes(t))&&exitFor(m,t)===id) uses.push(k+' · 出口 '+(({'<':'←','>':'→','^':'上り階段',v:'下り階段'})[t]));
  }
  return uses;
}

export function removeScript(w,id){
  if(scriptUses(w,id).length) throw Error('使用中のイベントです。');
  // An erased arrow can leave an inactive binding in either map format.
  for(const m of Object.values(w.maps)){
    if(m.exit===id) delete m.exit;
    for(const t of exitTiles) if(m.exits?.[t]===id) delete m.exits[t];
  }
  delete w.scripts[id];
}

// A shared script must remain intact for the other actors and exits.
export function generateProp(w,n,item,target){
  if(!['chest','door'].includes(n.kind)) throw Error('宝箱か扉を選んでください。');
  if((n.kind==='chest'||item)&&!Object.hasOwn(w.state.items,item))
    throw Error('先にアイテムを追加してください。');
  const code=[];
  if(n.kind==='chest'){
    code.push(['HAS',item,4],['GIVE',item],['SAY','たからを てにいれた！'],['END'],
      ['SAY','たからばこは からっぽだ。'],['END']);
  }else{
    if(!target||!destination(w,...target)) throw Error('移動先のマスを確認してください。');
    if(item) code.push(['HAS',item,3],['SAY','かぎが かかっている。'],['END']);
    code.push(['WARP',...target],['END']);
  }
  if(scriptUses(w,n.script).length>1){
    if(Object.keys(w.scripts).length>=maxScripts) throw Error('共有イベントを分けるには空きが必要です。');
    let i=1;
    while(w.scripts['event'+i]) i++;
    n.script='event'+i;
  }
  w.scripts[n.script]=code;
  if(item) n.openWhen=item;
  else delete n.openWhen;
}
