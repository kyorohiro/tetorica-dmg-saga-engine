import {layout,glyphs,marks} from './kana.mjs';
import {actors,exitFor} from './field.mjs';
import {renderer} from './draw.mjs';

export const maxBytes=128*1024;
export const maxMaps=16;
const maxActors=6, mapSize=3+3*maxActors+160, codeStart=4+maxMaps*mapSize;
const validId=k=>/^[a-z][a-z0-9_]{0,30}$/.test(k)&&!(k in Object.prototype);
const ops=['HAS','IF','SAY','GIVE','SET','WARP','END'];
const facing=['up','down','left','right'];
const bits=['pass','light','report'];
const font=Object.keys({...glyphs,...marks});
const record=v=>v && typeof v==='object' && !Array.isArray(v);
const fields=(v,list)=>record(v)&&Object.keys(v).every(k=>list.includes(k));
const label=v=>typeof v==='string' && v.trim() && v.length<=40;
const point=(m,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&['.',':','f'].includes(m.rows[y]?.[x]);
function check(ok,where){
  if(!ok) throw Error(where+' を確認してください。');
}

export function parseProject(text){
  check(new TextEncoder().encode(text).length<=maxBytes,'容量（128 KiB 以下）');
  const w=JSON.parse(text);
  check(fields(w,['format','start','maps','scripts']) && w.format==='tetorica-field-1' &&
    fields(w.start,['map','x','y','facing']) && record(w.maps) && record(w.scripts),'形式');
  const names=Object.keys(w.scripts);
  check(names.length<=16 && names.every(validId),'scripts');
  const ids=Object.keys(w.maps);
  check(ids.length>=1 && ids.length<=maxMaps && ids.every(validId),'maps');
  for(const [key,m] of Object.entries(w.maps)){
    check(fields(m,['name','rows','npc','npcs','exit','exits'])&&label(m.name)&&Array.isArray(m.rows)&&m.rows.length===10&&
      m.rows.every(r=>typeof r==='string'&&/^[.~Tf:<>=HL]{16}$/.test(r)),key+' の地図（16 × 10）');
    check(!('npc' in m && 'npcs' in m) && (!('npcs' in m)||Array.isArray(m.npcs)) &&
      (!('npc' in m)||record(m.npc)) && actors(m).length<=maxActors,key+'.npcs');
    const occupied=new Set();
    actors(m).forEach((n,i)=>{
      check(fields(n,['name','x','y','script']) && label(n.name)&&point(m,n.x,n.y)&&names.includes(n.script)
        && !occupied.has(n.y*16+n.x),key+'.npcs['+i+']');
      occupied.add(n.y*16+n.x);
    });
    check(!('exit' in m && 'exits' in m) && (!('exit' in m)||names.includes(m.exit)) &&
      (!('exits' in m)||fields(m.exits,['<','>'])&&Object.values(m.exits).every(v=>names.includes(v))),key+'.exit');
    for(const t of '<>') if(m.rows.some(r=>r.includes(t))) check(names.includes(exitFor(m,t)),key+' '+t);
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
  function destination(map,x,y){
    if(!Object.keys(w.maps).includes(map)) return false;
    const m=w.maps[map];
    return point(m,x,y)&&!actors(m).some(n=>x===n.x&&y===n.y);
  }
  const {map,x,y}=w.start;
  check(destination(map,x,y)&&facing.includes(w.start.facing),'start');
  const texts=[];
  for(const [name,code] of Object.entries(w.scripts)){
    check(Array.isArray(code)&&code.length<=64&&code.at(-1)?.[0]==='END',name+' の長さ・末尾 END');
    code.forEach((row,pc)=>{
      const at=name+' PC '+pc;
      check(Array.isArray(row)&&ops.includes(row[0]),at+' の命令');
      const [op,a,b,c]=row;
      check(row.length===[3,3,2,2,2,4,1][ops.indexOf(op)],at+' の引数');
      if(op==='HAS'||op==='GIVE') check(a==='pass',at+' のアイテム');
      if(op==='IF'||op==='SET') check(a==='light'||a==='report',at+' のフラグ');
      if(op==='IF'||op==='HAS') check(Number.isInteger(b)&&b>pc&&b<code.length,at+' の分岐先');
      if(op==='WARP') check(destination(a,b,c),at+' の移動先');
      if(op==='SAY'){
        check(typeof a==='string'&&a.trim()&&texts.length<64,at+' の会話');
        try { layout(a); } catch(e){throw Error(at+' '+e.message);}
        texts.push(a);
      }
    });
  }
  // Check tile budgets even for dialogue reached after a WARP.
  const render=renderer(w);
  for(const map of Object.keys(w.maps)) for(const items of [[],['pass']])
    for(const light of [false,true]) for(const dialogue of [null,...new Set(texts)])
      render({map,x:0,y:0,facing:'up',items,flags:{light},dialogue});
  return w;
}

// Private WASM transfer layout. Never accept this byte buffer from a file.
export function encodeProject(w){
  const maps=Object.keys(w.maps), scripts=Object.keys(w.scripts);
  const {map,x,y}=w.start;
  const bytes=new Uint8Array(codeStart+16*64*4+64*70);
  bytes.set([maps.indexOf(map),x,y,facing.indexOf(w.start.facing)]);
  maps.forEach((key,i)=>{
    const m=w.maps[key],offset=4+i*mapSize,npcs=actors(m);
    bytes.set([npcs.length,...['<','>'].map(t=>scripts.indexOf(exitFor(m,t))),
      ...npcs.flatMap(n=>[n.x,n.y,scripts.indexOf(n.script)])],offset);
    bytes.set([...m.rows.join('')].map(c=>c.charCodeAt(0)),offset+mapSize-160);
  });
  let count=0;
  scripts.forEach((name,i)=>w.scripts[name].forEach(([op,a,b=0,c=0],pc)=>{
    let arg=op==='WARP'?maps.indexOf(a):op==='END'?0:bits.indexOf(a);
    if(op==='SAY'){
      arg=count++;
      const chars=[...a.replaceAll(' ','　').normalize('NFD')];
      bytes.set([...chars.map(ch=>ch==='\n'?254:font.indexOf(ch)),255],codeStart+4096+arg*70);
    }
    bytes.set([ops.indexOf(op),arg,b,c],codeStart+(i*64+pc)*4);
  }));
  return bytes;
}
