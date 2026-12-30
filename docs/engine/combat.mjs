// Projects without a combat section retain the original single encounter.
const classic={hp:9,attack:3,enemies:[{name:'潮ガニ',kana:'しおがに',hp:12,moves:[
  {cue:'つめが くる！',damage:2,counter:false},
  {cue:'おおなみだ！ まもって はんげき',damage:8,counter:true}
]}]};
export const rules=w=>w.combat??classic;
export const move=b=>b.foe.moves[(b.turn-1)%b.foe.moves.length];
export function party(w,s){
  const {hp,attack,ally,weapon,growth}=rules(w);
  const joined=ally&&s.flags[ally.flag],armed=weapon&&s.items.includes(weapon.item);
  const trained=growth&&s.flags[growth.flag];
  return {hp:hp+(trained?growth.hp:0),attack:attack+(armed?weapon.attack:0)+(trained?growth.attack:0),
    assist:joined?ally.attack:0,level:trained?2:1};
}
export function battle(w,s,index=0){
  const foe=rules(w).enemies[index],team=party(w,s);
  return {index,foe,team,hp:team.hp,enemy:foe.hp,turn:1,guard:false};
}
export function fight(w,s,key){
  const b=s.battle;
  if(!b.hp){
    if(key==='action') s.battle=battle(w,s,b.index);
    return;
  }
  if(key!=='action'){
    if(key==='up'||key==='left') b.guard=false;
    if(key==='down'||key==='right') b.guard=true;
    return;
  }
  const action=move(b);
  b.enemy-=b.team.assist;
  if(!b.guard||action.counter) b.enemy-=b.team.attack;
  if(b.enemy<=0){delete s.battle;return;}
  if(!b.guard) b.hp=Math.max(0,b.hp-action.damage);
  b.turn++;
}

// Fixed transfer format shared by native fixtures and WASM. One-based condition slots.
export function combatBytes(w,bits){
  const {hp,attack,ally,weapon,growth,enemies}=rules(w);
  const slot=k=>bits.indexOf(k)+1;
  const bytes=new Uint8Array(9+8*18);
  bytes.set([hp,attack,slot(ally?.flag),ally?.attack??0,slot(weapon?.item),weapon?.attack??0,
    slot(growth?.flag),growth?.hp??0,growth?.attack??0]);
  enemies.forEach((e,i)=>bytes.set([e.hp,e.moves.length,...e.moves.flatMap(m=>[m.damage,+m.counter])],9+i*18));
  return bytes;
}
