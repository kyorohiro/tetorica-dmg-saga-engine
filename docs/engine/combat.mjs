// Projects without a combat section retain the original single encounter.
const classic={hp:9,attack:3,enemies:[{name:'潮ガニ',kana:'しおがに',hp:12,moves:[
  {cue:'つめが くる！',damage:2,counter:false},
  {cue:'おおなみだ！ まもって はんげき',damage:8,counter:true}
]}]};
export const rules=w=>w.combat??classic;
export const spriteFor=(enemy,index)=>enemy.sprite??(index===1?'rock':'crab');
export const selectedTarget=b=>b.selectAlly?b.allyTarget:b.target;
export const focus=b=>selectedTarget(b)?b.partner:b.foe;
export function recovery(b,right=selectedTarget(b)){
  const foe=right?b.partner:b.foe,hp=right?b.partnerHp:b.enemy;
  const rule=foe?.recovery;
  return hp&&rule&&!(b.recovered&(right?2:1))&&hp*100<=foe.hp*rule.percent?rule.heal:0;
}
export const move=(b,foe=focus(b))=>foe.moves[(b.turn-1)%foe.moves.length];
export const weapons=w=>w.combat?.weapons??(w.combat?.weapon?[w.combat.weapon]:[]);
export const spark={name:'火花',kana:'ひばな',effect:'敵全体に攻撃力の2倍のダメージ'};
export const skills={
  parry:{code:1,name:'受け流し',kana:'うけながし',effect:'攻撃し、自分への一撃を防ぐ'},
  double:{code:2,name:'二段斬り',kana:'にだんぎり',effect:'攻撃力の2倍のダメージ'}
};
export const equipped=(w,s)=>weapons(w).find(v=>v.item===s.equipped);
export function give(world,s,id){
  if(s.items.includes(id)) return;
  s.items.push(id);
  if(!s.armor&&world.combat?.armor?.some(v=>v.item===id)) s.armor=id;
  if(!s.equipped&&weapons(world).some(v=>v.item===id)) s.equipped=id;
}

export function companion(w,s){
  const {ally,growth}=rules(w);
  if(!ally||!s.flags[ally.flag]) return null;
  const rule=growth?.ally;
  const gains=rule?.thresholds.filter(n=>s.allyXp>=n).length??0;
  return {hp:(ally.hp??0)+gains*(rule?.hp??0),attack:ally.attack+gains*(rule?.attack??0),
    level:rule?1+gains:null,next:rule?.thresholds[gains]};
}

export function party(w,s){
  const {hp,attack,growth}=rules(w);
  const weapon=equipped(w,s);
  const gains=growth?.thresholds?.filter(n=>s.xp>=n).length??Number(!!(growth&&s.flags[growth.flag]));
  return {defense:w.combat?.armor?.find(v=>v.item===s.armor)?.defense??0,
    hp:hp+gains*(growth?.hp??0),attack:attack+(weapon?.attack??0)+gains*(growth?.attack??0),
    assist:companion(w,s)?.attack??0,level:1+gains};
}
export function battle(w,s,index=0,partnerIndex){
  const partner=rules(w).enemies[partnerIndex];
  const foe=rules(w).enemies[index],team=party(w,s);
  const allyMax=companion(w,s)?.hp??0;
  return {index,foe,partnerIndex,partner,partnerHp:partner?.hp??0,target:false,allyTarget:false,team,skill:equipped(w,s)?.skill,selected:false,spent:false,hp:Math.max(1,team.hp-s.wounds),enemy:foe.hp,turn:1,guard:false,
    recovered:0,poison:0,allyPoison:0,allyMax,allySkill:allyMax?w.combat.ally.skill:null,allySelected:false,allySpent:false,allyHp:allyMax,allyGuard:false,selectAlly:false,heal:null,stock:s.medicine};
}
export const alive=b=>!!(b?.hp||b?.allyHp);
export const targetsAlly=(b,foe=focus(b))=>!b.hp||!!(b.allyHp&&move(b,foe).target==='ally');
export function fight(w,s,key,observeTurn){
  const b=s.battle;
  if(!alive(b)){
    if(key==='action'){
      s.medicine=b.stock;
      s.battle=battle(w,s,b.index,b.partnerIndex);
    }
    return;
  }
  const ally=b.selectAlly,guard=ally?'allyGuard':'guard';
  delete b.notice;
  if(key!=='action'){
    if(key==='target'){
      const slot=ally?'allyTarget':'target';
      if(!(ally&&b.allySelected)&&b.enemy&&b.partnerHp) b[slot]=!b[slot];
      return;
    }
    const selected=ally?'allySelected':'selected';
    if(key==='skill'&&(ally?b.allySkill&&!b.allySpent:b.skill&&!b.spent)){
      b[selected]=!b[selected];
      b[guard]=false;
      if(b.heal===ally) b.heal=null;
      return;
    }
    if(key==='up'&&b.hp&&b.allyHp) b.selectAlly=!ally;
    if(key==='down'&&w.combat?.medicine){
      if(!s.medicine) b.notice='薬草がありません';
      else if(ally?b.allyHp===b.allyMax:b.hp===b.team.hp) b.notice='HP は満タンです';
      else if(b.heal!==null&&b.heal!==ally) b.notice='薬草は1ターンに1人まで';
      else {b[selected]=false; b.heal=ally;b[guard]=false;}
    }else if(key==='left'||key==='right'||(!w.combat?.medicine&&(key==='up'||key==='down')&&!b.allyMax)){
      b[selected]=false;
      if(b.heal===ally) b.heal=null;
      b[guard]=key==='right'||key==='down';
    }
    return;
  }
  const target=b.target?'partnerHp':'enemy';
  // Commit the forecast before either party member deals damage.
  const heals=[recovery(b,false),recovery(b,true)];
  function counters(right,ally){
    if(heals[+right]) return false;
    const foe=right?b.partner:b.foe;
    return move(b,foe).counter&&targetsAlly(b,foe)===ally;
  }
  if(b.heal!==null){
    const heal=w.combat.medicine.heal;
    if(b.heal) b.allyHp=Math.min(b.allyMax,b.allyHp+heal);
    else b.hp=Math.min(b.team.hp,b.hp+heal);
    b[b.heal?'allyPoison':'poison']=0;
    s.medicine--;
  }
  if(b.heal!==null) observeTurn?.('herb',b);
  const skill=b.selected?b.skill:null;
  if(skill){
    b.spent=true;
    b.selected=false;
    if(skill==='double') b[target]-=b.team.attack;
  }
  if(b.hp&&b.heal!==false&&(!b.guard||counters(b.target,false))) b[target]-=b.team.attack;
  // Older projects use a passive assist without individual HP.
  const assistTarget=b.allyMax?(b.allyTarget?'partnerHp':'enemy'):target;
  if(b.allySelected){
    b.allySpent=true;
    b.allySelected=false;
    b.enemy-=2*b.team.assist;
    b.partnerHp-=2*b.team.assist;
  }else if((!b.allyMax||b.allyHp)&&b.heal!==true&&(!b.allyGuard||counters(b.allyTarget,true))) b[assistTarget]-=b.team.assist;
  b.enemy=Math.max(0,b.enemy);
  b.partnerHp=Math.max(0,b.partnerHp);
  observeTurn?.('attack',b);
  if(!b.enemy&&!b.partnerHp){
    const gold=s.gold;
    const drop=b.foe.drop;
    if(drop&&!s.items.includes(drop)){
      give(w,s,drop);
      s.loot=drop;
    }
    if(w.combat?.reward){
      s.gold=Math.min(9999,s.gold+(b.foe.gold??w.combat.reward));
      s.wounds=b.team.hp-Math.max(1,b.hp);
    }
    if(w.combat?.growth?.thresholds){
      const before=s.xp;
      s.xp=Math.min(9999,s.xp+(b.foe.xp??0));
      s.victory={gain:s.xp-before,from:b.team.level,to:party(w,s).level};
      if(b.allyMax&&w.combat.growth.ally){
        const previous=s.allyXp,from=companion(w,s).level;
        s.allyXp=Math.min(9999,previous+(b.foe.xp??0));
        s.victory.ally={gain:s.allyXp-previous,from,to:companion(w,s).level};
      }
    }
    if(w.combat?.reward){
      s.victory??={};
      s.victory.gold=s.gold-gold;
    }
    if(!s.event) s.hint=b.foe.name+'を倒した！';
    delete s.battle;
    return;
  }
  if(!b.enemy||!b.partnerHp) b.target=b.allyTarget=!b.enemy;
  let parry=skill==='parry',poison=false,allyPoison=false;
  for(let i=0;i<2&&alive(b);i++){
    const key=i?'partnerHp':'enemy',foe=i?b.partner:b.foe;
    if(!b[key]) continue;
    if(heals[i]){
      b[key]=Math.min(foe.hp,b[key]+heals[i]);
      b.recovered|=1<<i;
      continue;
    }
    const strike=move(b,foe);
    if(targetsAlly(b,foe)){
      if(b.allyGuard) continue;
      b.allyHp=Math.max(0,b.allyHp-strike.damage);
      allyPoison ||= !!strike.poison;
    }else{
      if(b.guard) continue;
      if(parry){parry=false;continue;}
      b.hp=Math.max(0,b.hp-Math.max(1,strike.damage-b.team.defense));
      poison ||= !!strike.poison;
    }
  }
  observeTurn?.('response',b);
  // Resolve the previous dose once per turn before refreshing it.
  function tick(hp,status,hit){
    if(b[status]&&b[hp]) b[hp]--;
    b[status]=!b[hp]?0:hit?2:Math.max(0,b[status]-1);
  }
  tick('hp','poison',poison);
  tick('allyHp','allyPoison',allyPoison);
  observeTurn?.('poison',b);
  b.heal=null;
  if(!b.hp||!b.allyHp) b.selectAlly=!!b.allyHp;
  b.turn++;
}

// Fixed transfer format shared by native fixtures and WASM. One-based condition slots.
export function combatBytes(w,bits){
  const {hp,attack,ally,growth,enemies}=rules(w);
  const slot=k=>bits.indexOf(k)+1;
  const reward=12+8*18;
  const xp=reward+1+32;
  const gold=xp+16,encounters=gold+8;
  const skillOffset=encounters+16*2;
  const dropOffset=skillOffset+16;
  const partners=dropOffset+8;
  const recoveryOffset=partners+16;
  const allyOffset=recoveryOffset+16;
  const bytes=new Uint8Array(allyOffset+11);
  bytes[allyOffset+10]=Number(ally?.skill==='spark');
  if(growth?.ally) bytes.set([growth.ally.hp,growth.ally.attack,...growth.ally.thresholds],allyOffset);
  enemies.forEach(({recovery:r},i)=>{
    if(r) bytes.set([r.percent,r.heal],recoveryOffset+2*i);
  });
  bytes.set(enemies.map(e=>slot(e.drop)),dropOffset);
  bytes.set(enemies.map(e=>e.gold??w.combat?.reward??0),gold);
  Object.values(w.maps).forEach(({encounter},i)=>{
    if(encounter?.partner!==undefined) bytes[partners+i]=encounter.partner+1;
    if(encounter) bytes.set([encounter.enemy,encounter.chance],encounters+i*2);
  });
  if(growth?.thresholds){
    bytes.set(growth.thresholds,xp);
    bytes.set(enemies.map(e=>e.xp??0),xp+8);
  }
  bytes[reward]=w.combat?.reward??0;
  for(const armor of w.combat?.armor??[]) bytes[reward+16+slot(armor.item)]=armor.defense;
  for(const weapon of weapons(w)){
    bytes[reward+slot(weapon.item)]=weapon.attack;
    if(weapon.skill) bytes[skillOffset+slot(weapon.item)-1]=skills[weapon.skill].code;
  }
  bytes.set([hp,attack,slot(ally?.flag),ally?.attack??0,0,0,
    slot(growth?.flag),growth?.hp??0,growth?.attack??0,ally?.hp??0,w.combat?.medicine?.count??0,w.combat?.medicine?.heal??0]);
  enemies.forEach((e,i)=>bytes.set([e.hp,e.moves.length,...e.moves.flatMap(m=>[m.damage,(+m.counter)|(m.target==='ally'?2:0)|(m.poison?4:0)])],12+i*18));
  return bytes;
}
