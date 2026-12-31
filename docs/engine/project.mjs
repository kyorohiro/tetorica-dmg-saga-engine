import {npcDirections,npcSheet,actorSheet,frames} from './sprites.mjs';
import {combatBytes,rules,skills} from './combat.mjs';
import {layout,glyphs,marks} from './kana.mjs';
import {directions,actors,exitTiles,exitFor,stateIds,actorKinds} from './field.mjs';
import {buildingHeights,terrainKeys,terrainBytes} from './art.mjs';
import {renderer} from './draw.mjs';

export const maxBytes=128*1024;
export const maxMaps=16, maxScripts=32;
const maxActors=6, mapSize=1+exitTiles.length+6*maxActors+160, codeStart=6+maxMaps*mapSize;
const validId=k=>/^[a-z][a-z0-9_]{0,30}$/.test(k)&&!(k in Object.prototype);
const ops=['HAS','IF','SAY','GIVE','SET','WARP','END','BATTLE','CLEAR','INN','SHOP','BUY','GOODS'];
const facing=npcDirections;
// Projects written before state declarations had these implicit IDs.
function legacyState(){
  return {items:{pass:'通行証'},flags:{light:'灯台',report:'帰還報告'},bridge:'pass',lamp:'light'};
}
const font=Object.keys({...glyphs,...marks});
const record=v=>v && typeof v==='object' && !Array.isArray(v);
const fields=(v,list)=>record(v)&&Object.keys(v).every(k=>list.includes(k));
const label=v=>typeof v==='string' && v.trim() && v.length<=40;
const point=(m,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&['.',':','f'].includes(m.rows[y]?.[x]);
export function destination(w,map,x,y){
  if(!Object.keys(w.maps).includes(map)) return false;
  const m=w.maps[map];
  return point(m,x,y)&&!actors(m).some(n=>x===n.x&&y===n.y);
}
function check(ok,where){
  if(!ok) throw Error(where+' を確認してください。');
}

export function parseProject(text){
  check(new TextEncoder().encode(text).length<=maxBytes,'容量（128 KiB 以下）');
  const w=JSON.parse(text);
  check(fields(w,['format','title','state','hints','quests','combat','sprites','terrain','buildings','start','maps','scripts']) && w.format==='tetorica-field-1' &&
    fields(w.start,['map','x','y','facing']) && record(w.maps) && record(w.scripts),'形式');
  if(!('state' in w)) w.state=legacyState();
  check(fields(w.state,['items','flags','bridge','lamp']),'state');
  for(const group of ['items','flags']){
    const table=w.state[group];
    check(record(table)&&Object.entries(table).every(([k,v])=>validId(k)&&label(v)),'state.'+group);
  }
  const bitmap=(s,n)=>typeof s==='string'&&s.length===n&&!/[^0-3]/.test(s);
  if('buildings' in w) check(fields(w.buildings,Object.keys(buildingHeights))&&
    Object.entries(w.buildings).every(([k,s])=>bitmap(s,32*buildingHeights[k])),'建物のドット絵');
  if('terrain' in w) check(fields(w.terrain,terrainKeys)&&Object.values(w.terrain).every(s=>bitmap(s,256)),'地形のドット絵');
  if('sprites' in w) check(fields(w.sprites,frames)&&Object.values(w.sprites).every(s=>bitmap(s,256)),'人物のドット絵');
  if('combat' in w){
    const c=w.combat;
    const byte=n=>Number.isInteger(n)&&n>0&&n<=255;
    const ref=(group,id)=>typeof id==='string'&&Object.hasOwn(w.state[group],id);
    check(fields(c,['hp','attack','weapon','weapons','armor','ally','growth','medicine','reward','enemies'])&&byte(c.hp)&&byte(c.attack),'combat');
    const weapon=v=>fields(v,['item','attack','skill'])&&(!('skill' in v)||(typeof v.skill==='string'&&Object.hasOwn(skills,v.skill)))&&ref('items',v.item)&&byte(v.attack);
    if('weapon' in c) check(!('weapons' in c)&&weapon(c.weapon),'weapon');
    if('weapons' in c) check(Array.isArray(c.weapons)&&c.weapons.every(weapon)&&
      new Set(c.weapons.map(v=>v.item)).size===c.weapons.length,'weapons');
    if('armor' in c){
      const used=new Set((c.weapons??(c.weapon?[c.weapon]:[])).map(v=>v.item));
      check(Array.isArray(c.armor)&&c.armor.every(v=>fields(v,['item','defense'])&&
        ref('items',v.item)&&!used.has(v.item)&&byte(v.defense))&&
        new Set(c.armor.map(v=>v.item)).size===c.armor.length,'armor');
    }
    if('ally' in c){
      const a=c.ally;
      check(fields(a,['flag','name','attack','hp','skill'])&&ref('flags',a.flag)&&label(a.name)&&
        byte(a.attack)&&(!('hp' in a)||byte(a.hp))&&(!('skill' in a)||(a.hp&&a.skill==='spark')),'ally');
    }
    if('reward' in c) check(byte(c.reward),'reward');
    if('medicine' in c) check(fields(c.medicine,['count','heal'])&&byte(c.medicine.count)&&byte(c.medicine.heal),'medicine');
    if('growth' in c){
      const g=c.growth;
      check(fields(g,['flag','thresholds','hp','attack','ally'])&&byte(g.hp)&&byte(g.attack),'growth');
      function validSteps(rule,hp){
        const t=rule.thresholds;
        return Array.isArray(t)&&t.length>0&&t.length<=8&&
          t.every((n,i)=>byte(n)&&(!i||n>t[i-1]))&&hp+t.length*rule.hp<=999;
      }
      if('thresholds' in g){
        check(!('flag' in g)&&validSteps(g,c.hp),'成長に必要な累計経験値・最大HP');
      }else check(ref('flags',g.flag),'growth.flag');
      if('ally' in g){
        const a=g.ally;
        check(c.ally?.hp&&g.thresholds&&fields(a,['thresholds','hp','attack'])&&
          byte(a.hp)&&byte(a.attack)&&validSteps(a,c.ally.hp),'仲間の成長');
      }
    }
    check(Array.isArray(c.enemies)&&c.enemies.length>=1&&c.enemies.length<=8,'敵の数');
    for(const e of c.enemies){
      if('drop' in (e??{})) check(ref('items',e.drop),'敵のドロップ');
      if('gold' in (e??{})) check(c.reward&&byte(e.gold),'敵の所持金');
      if('xp' in (e??{})) check(c.growth?.thresholds&&(e.xp===0||byte(e.xp)),'敵の経験値');
      check(fields(e,['name','kana','hp','xp','gold','drop','moves','recovery','sprite','pixels'])&&(!('pixels' in e)||bitmap(e.pixels,512))&&(!('sprite' in e)||['crab','rock'].includes(e.sprite))&&label(e.name)&&label(e.kana)&&!e.kana.includes('\n')&&
        [...e.kana].length<=5&&byte(e.hp)&&Array.isArray(e.moves)&&e.moves.length>=1&&e.moves.length<=8,e?.name??'敵');
      if('recovery' in e){
        const r=e.recovery;
        check(fields(r,['percent','heal'])&&byte(r.percent)&&r.percent<100&&byte(r.heal),e.name+' の回復');
      }
      layout(e.kana);
      for(const m of e.moves){
        check(fields(m,['cue','damage','counter','target','poison'])&&label(m.cue)&&!m.cue.includes('\n')&&
          (!('poison' in m)||typeof m.poison==='boolean')&&
          (!('target' in m)||['hero','ally'].includes(m.target))&&byte(m.damage)&&typeof m.counter==='boolean',e.name+' の行動');
        layout(m.cue);
      }
    }
  }
  const bits=stateIds(w);
  check(bits.length<=16&&new Set(bits).size===bits.length,'アイテムとフラグの合計（重複なし、16件まで）');
  for(const key of ['bridge','lamp']) if(key in w.state) check(bits.includes(w.state[key]),'state.'+key);
  if('title' in w) check(label(w.title),'title');
  const names=Object.keys(w.scripts);
  check(names.length<=maxScripts && names.every(validId),'scripts');
  const ids=Object.keys(w.maps);
  check(ids.length>=1 && ids.length<=maxMaps && ids.every(validId),'maps');
  if('quests' in w){
    check(Array.isArray(w.quests)&&w.quests.length<=16,'quests');
    const line=(v,n)=>label(v)&&v.length<=n&&!v.includes('\n')&&layout(v);
    for(const q of w.quests){
      check(fields(q,['name','done','optional','steps'])&&line(q.name,8)&&bits.includes(q.done)&&
        (!('optional' in q)||typeof q.optional==='boolean')&&Array.isArray(q.steps)&&
        q.steps.length>0&&q.steps.length<=32&&q.steps.every(h=>fields(h,['when','map','text'])&&
          line(h.text,17)&&(!('when' in h)||bits.includes(h.when))&&(!('map' in h)||ids.includes(h.map)))&&
        !q.steps.at(-1).when&&!q.steps.at(-1).map,'依頼 quests');
    }
  }
  if('hints' in w) check(Array.isArray(w.hints)&&w.hints.length<=32&&w.hints.every(h=>
    fields(h,['when','map','text'])&&label(h.text)&&(!('when' in h)||bits.includes(h.when))&&
    (!('map' in h)||ids.includes(h.map))),'hints');
  for(const [key,m] of Object.entries(w.maps)){
    check(fields(m,['name','rows','npc','npcs','exit','exits','encounter'])&&label(m.name)&&Array.isArray(m.rows)&&m.rows.length===10&&
      m.rows.every(r=>typeof r==='string'&&/^[.~Tf:<>=HL#BS^v]{16}$/.test(r)),key+' の地図（16 × 10）');
    if('encounter' in m){
      const e=m.encounter;
      check(fields(e,['enemy','partner','chance'])&&(!('partner' in e)||(Number.isInteger(e.partner)&&e.partner>=0&&e.partner<w.combat?.enemies.length))&&Number.isInteger(e.enemy)&&e.enemy>=0&&e.enemy<w.combat?.enemies.length&&
        Number.isInteger(e.chance)&&e.chance>=1&&e.chance<=100,key+' の花畑の敵・出現率');
    }
    check(!('npc' in m && 'npcs' in m) && (!('npcs' in m)||Array.isArray(m.npcs)) &&
      (!('npc' in m)||record(m.npc)) && actors(m).length<=maxActors,key+'.npcs');
    const occupied=new Set();
    actors(m).forEach((n,i)=>{
      check(fields(n,['name','x','y','script','kind','openWhen','pixels','walk','views']) &&
        (!('walk' in n)||((n.kind??'npc')==='npc'&&facing.includes(n.walk))) &&
        (!('views' in n)||((n.kind??'npc')==='npc'&&fields(n.views,facing)&&Object.values(n.views).every(v=>bitmap(v,256)))) &&
        (!('pixels' in n)||((n.kind??'npc')==='npc'&&bitmap(n.pixels,256))) &&
        (!('kind' in n)||actorKinds.includes(n.kind)) &&
        (!('openWhen' in n)||(n.kind&&n.kind!=='npc'&&bits.includes(n.openWhen))) && label(n.name)&&point(m,n.x,n.y)&&names.includes(n.script)
        && !occupied.has(n.y*16+n.x),key+'.npcs['+i+']');
      occupied.add(n.y*16+n.x);
      if(n.walk){
        const [dx,dy]=directions[n.walk],x=n.x+dx,y=n.y+dy;
        check(point(m,x,y)&&!occupied.has(y*16+x),key+' · '+n.name+' の往復先');
        occupied.add(y*16+x);
      }
    });
    check(!('exit' in m && 'exits' in m) && (!('exit' in m)||names.includes(m.exit)) &&
      (!('exits' in m)||fields(m.exits,exitTiles)&&Object.values(m.exits).every(v=>names.includes(v))),key+'.exit');
    for(const t of exitTiles) if(m.rows.some(r=>r.includes(t))) check(names.includes(exitFor(m,t)),key+' '+t);
    const covered=new Set();
    m.rows.forEach((row,y)=>[...row].forEach((t,x)=>{
      if(!['H','L'].includes(t)||covered.has(y*16+x)) return;
      check(row[x-1]!==t && m.rows[y-1]?.[x]!==t && (t!=='L'||(x>0&&x<14)),key+' の建物');
      for(let j=y;j<y+(t==='H'?2:3);j++) for(let i=x;i<x+2;i++){
        check(m.rows[j]?.[i]===t,key+' の建物 ('+x+','+y+')');
        covered.add(j*16+i);
      }
    }));
  }
  const {map,x,y}=w.start;
  check(destination(w,map,x,y)&&facing.includes(w.start.facing),'start');
  const texts=[];
  for(const [name,code] of Object.entries(w.scripts)){
    check(Array.isArray(code)&&code.length<=64&&code.at(-1)?.[0]==='END',name+' の長さ・末尾 END');
    code.forEach((row,pc)=>{
      const at=name+' PC '+pc;
      check(Array.isArray(row)&&ops.includes(row[0]),at+' の命令');
      const [op,a,b,c]=row;
      if(op==='BUY'||op==='GOODS'){
        if(op==='GOODS'){
          let first=pc;
          while(first>0&&code[first][0]==='GOODS') first--;
          check(code[first][0]==='BUY',at+' の追加商品は BUY の直後に置いてください');
          check(!code.slice(first,pc).some(row=>row[1]===a),at+' の商品が重複しています');
        }
        check(row.length===3&&typeof a==='string'&&Object.hasOwn(w.state.items,a)&&
          Number.isInteger(b)&&b>=1&&b<=255&&w.combat?.reward,at+' の商品・料金・報酬設定');
        return;
      }
      if(op==='INN'||op==='SHOP'){
        check(row.length===2&&Number.isInteger(a)&&a>=1&&a<=255&&w.combat?.reward&&
          (op==='INN'||w.combat.medicine),at+' の料金・報酬・薬草設定');
        return;
      }
      if(op==='BATTLE'){
        check(row.length===1||(row.length===2&&Number.isInteger(a)&&a>=0&&a<rules(w).enemies.length),at+' の敵番号');
        return;
      }
      check(row.length===[3,3,2,2,2,4,1,1,1][ops.indexOf(op)],at+' の引数');
      if(op==='HAS'||op==='GIVE') check(typeof a==='string'&&Object.hasOwn(w.state.items,a),at+' のアイテム');
      if(op==='IF'||op==='SET') check(typeof a==='string'&&Object.hasOwn(w.state.flags,a),at+' のフラグ');
      if(op==='IF'||op==='HAS') check(Number.isInteger(b)&&b>pc&&b<code.length&&code[b]?.[0]!=='GOODS',at+' の分岐先');
      if(op==='WARP') check(destination(w,a,b,c),at+' の移動先');
      if(op==='SAY'){
        check(typeof a==='string'&&a.trim()&&texts.length<64,at+' の会話');
        try { layout(a); } catch(e){throw Error(at+' '+e.message);}
        texts.push(a);
      }
    });
  }
  // Check tile budgets even for dialogue reached after a WARP.
  const render=renderer(w);
  const dialogues=[null,...new Set(texts)];
  for(const [map,m] of Object.entries(w.maps)){
    const controls=new Set([m.rows.some(r=>r.includes('='))&&w.state.bridge,
      m.rows.some(r=>r.includes('L'))&&w.state.lamp].filter(Boolean));
    let variants=[[]];
    for(const key of controls) variants=variants.concat(variants.map(ids=>[...ids,key]));
    for(const active of variants) for(const dialogue of dialogues){
      const items=active.filter(k=>Object.hasOwn(w.state.items,k));
      const flags=Object.fromEntries(active.filter(k=>Object.hasOwn(w.state.flags,k)).map(k=>[k,true]));
      render({map,x:0,y:0,facing:'up',items,flags,dialogue});
    }
  }
  return w;
}

// Private WASM transfer layout. Never accept this byte buffer from a file.
export function encodeProject(w){
  const bits=stateIds(w);
  const maps=Object.keys(w.maps), scripts=Object.keys(w.scripts);
  const {map,x,y}=w.start;
  const combat=combatBytes(w,bits);
  const terrain=terrainBytes(w),messageStart=codeStart+maxScripts*64*4,terrainStart=messageStart+64*70;
  const portraits=terrainStart+terrain.length,people=portraits+maxMaps*maxActors*4*64;
  const bytes=new Uint8Array(people+frames.length*64+combat.length);
  bytes.set(terrain,terrainStart);
  frames.forEach((key,i)=>bytes.set(actorSheet(w,key).data,people+i*64));
  bytes.set(combat,bytes.length-combat.length);
  bytes.set([maps.indexOf(map),x,y,facing.indexOf(w.start.facing),
    bits.indexOf(w.state.bridge)+1,bits.indexOf(w.state.lamp)+1]);
  maps.forEach((key,i)=>{
    const m=w.maps[key],offset=6+i*mapSize,npcs=actors(m);
    npcs.forEach((n,j)=>{
      if((n.kind??'npc')==='npc') facing.forEach((d,k)=>
        bytes.set(npcSheet(w,n,d).data,portraits+((i*maxActors+j)*4+k)*64));
    });
    bytes.set([npcs.length,...exitTiles.map(t=>scripts.indexOf(exitFor(m,t))),
      ...npcs.flatMap(n=>[n.x,n.y,scripts.indexOf(n.script),actorKinds.indexOf(n.kind??"npc"),bits.indexOf(n.openWhen)+1,
        facing.indexOf(n.walk)+1])],offset);
    bytes.set([...m.rows.join('')].map(c=>c.charCodeAt(0)),offset+mapSize-160);
  });
  let count=0;
  scripts.forEach((name,i)=>w.scripts[name].forEach(([op,a,b=0,c=0],pc)=>{
    let arg=['INN','SHOP','BATTLE'].includes(op)?(a??0):op==='WARP'?maps.indexOf(a):a===undefined?0:bits.indexOf(a);
    if(op==='SAY'){
      arg=count++;
      const chars=[...a.replaceAll(' ','　').normalize('NFD')];
      bytes.set([...chars.map(ch=>ch==='\n'?254:font.indexOf(ch)),255],messageStart+arg*70);
    }
    bytes.set([ops.indexOf(op),arg,b,c],codeStart+(i*64+pc)*4);
  }));
  return bytes;
}
