import {textRun} from './text.mjs';
import {hex} from './maps.mjs';

// Fixed-width name slots can contain symbols outside the dialogue alphabet.
function nameAt(rom,pc) {
  let name='';
  for(let i=0;i<8;i++) {
    const glyph=textRun(rom,15,pc+i,1);
    name+=glyph.length?glyph.text:'[$'+hex(rom[0x38000+pc+i])+']';
  }
  return name.trimEnd();
}

// 0D:443A draws the low and high bytes separately through 00:016B.
export function initialHP({hp,id},low,high) {
  const limit=id===255?0:hp>>3;
  return hp-low%((limit&255)+1)-256*(high%((limit>>8)+1));
}

export function enemyRecord(rom,id) {
  const pc=0x6f80+10*id;
  const bytes=Array.from(rom.subarray(0x30000+pc,0x30000+pc+10));
  const abilityPC=bytes[8]+256*bytes[9];
  const abilities=Array.from(rom.subarray(0x30000+abilityPC,0x30000+abilityPC+1+(bytes[0]&15)));
  const namePC=0x6ec0+8*id;
  const enemy={id,pc,bytes,namePC,name:nameAt(rom,namePC),hp:bytes[2]+256*bytes[3],
    speed:bytes[5],defense:bytes[7],abilityPC,abilities,formations:[]};
  enemy.minHP=initialHP(enemy,(enemy.hp>>3)&255,enemy.hp>>11);
  return enemy;
}

export function abilityRecord(rom,id) {
  const pc=0x6f80+8*id, namePC=0x6640+8*id;
  const bytes=Array.from(rom.subarray(0x2c000+pc,0x2c000+pc+8));
  return {id,pc,bytes,namePC,name:nameAt(rom,namePC),script02Candidate:Boolean(bytes[0]&1),enemies:[]};
}

// Script 05 writes CFC0 before handing off to the regular damage routine.
export function apolloSetsFlag(ability,hp,turn) {
  return (ability===0xf9 || ability===0xfa) && (hp<10000 || turn>20);
}

// Script 02, normal status, first actor of group 1. groups bit n is D(5+n)01.
// party bit n corresponds to Dn01 != 0. No other actors consume C0A6.
export function enemyAction(rom,enemy,seed,{party=15,turn=0,cfc0=0,groups=1}={}) {
  if(!Number.isInteger(party)||party<1||party>31) throw new RangeError('Expected a nonempty five-slot party mask');
  if(![1,3,5,7].includes(groups)) throw new RangeError('Group 1 must include the acting enemy');
  const draw=()=>rom[0x3c000+(seed=(seed+1)&255)];
  let first=0,slot=0,ability;
  if(enemy.id===0xfe) {
    // 0C:499F bypasses the normal ability roll.
    ability=cfc0===1?0xfc:turn<6?0xf7:turn===6?0xf8:0xf9+(turn&1);
  } else {
    const roll=draw()%255;
    const base=0x32f00+8*(rom[0x33d50+enemy.id]>>4);
    const size=enemy.abilities.length;
    while(first<size-1 && roll>=rom[base+first]) first++;
    slot=first;
    while(!(rom[0x32f80+8*enemy.abilities[slot]]&1)) {
      slot=(slot+1)%size;
      if(slot===first) return;
    }
    ability=enemy.abilities[slot];
  }
  const flags=rom[0x32f80+8*ability];
  let target;
  if(flags&16) target=flags&32?9:8;
  else if(!(flags&32)) {
    // 0C:48E7 increments the candidate before checking its count.
    target=5+draw()%3;
    do {target=target===7?5:target+1;} while(!(groups&(1<<(target-5))));
  } else {
    if(flags&128) {
      for(let n=0;n<5;n++) {
        if((party&(1<<n)) && draw()%101<=50) {target=n;break;}
      }
    }
    if(target===undefined) {
      target=draw()%5;
      while(!(party&(1<<target))) target=(target+1)%5;
    }
  }
  return {first,slot,ability,target,seed};
}

// 0C:5F98, isolated group 1. Zero HP denotes an unavailable slot on input.
// Keep Dn01 separate from HP: 60A7 clears D441 directly, not D401.
export function apolloFC(rom,hp,seed) {
  if(hp.length!==5 || !hp.some(Boolean)) throw new RangeError('Expected five slots with a survivor');
  const count=hp.slice(0,4).filter(Boolean).length;
  const protectedParty=Boolean(hp[4] && count);
  const remaining=hp.slice(), active=hp.map(Boolean);
  const values=hp.map((life,i)=>{
    if(!life || (i===4 && protectedParty)) return 0;
    const roll=rom[0x3c000+(seed=(seed+1)&255)];
    const value=Math.floor((768+roll)/(hp[4]?count||1:4));
    if(!protectedParty) {
      remaining[i]=Math.max(0,life-value);
      active[i]=remaining[i]>0;
    }
    return value;
  });
  if(protectedParty) remaining[4]=0;
  return {remaining,active,values,protectedParty,seed,victory:active.some(Boolean)};
}

// Enemy FF, bank 0C:52CE. Input is HP lost before a single post-action check.
export function defenseStep(state,damage) {
  if(!Number.isInteger(damage)||damage<0||damage>65535||state.defeated)
    throw new RangeError('Expected 0–65535 damage to a living enemy');
  // The HP field can be restored even after D501 has dropped to zero.
  if(damage>=state.hp) state={...state,defeated:true};
  if(state.phase>=1) {
    const hp=Math.max(0,state.hp-damage);
    return {...state,hp,phase:hp<=5000?2:state.phase};
  }
  const totals=state.totals.slice();
  const slot=totals.findIndex(n=>n<=1000);
  totals[slot]+=Math.min(damage,state.hp);
  return {...state,totals,phase:totals.every(n=>n>1000)?1:0};
}

export function defenseAnimation({phase,totals,defeated}) {
  if(defeated)return null;
  return phase===2?0x19:phase===1?0:0x15+totals.filter(n=>n>1000).length;
}

// Observed CF74 values for the synthetic five-actor test, C0A5 = 0.
// These are examples, not a weapon damage formula.
export const defenseExamples=[
  {id:0x13,hits:[1104,1078,1060,1057,1048]},
  {id:0x7a,hits:[592,566,548,545,536]},
  {id:0x6d,hits:[377,351,333,330,321]}
];

// FD only for prepareDefenseParty's five slots with enemy stats 99.
// damageSeed and hitSeed are C0A5/C0A6 immediately before the enemy acts.
export function defenseLoss(rom,state,target,damageSeed,hitSeed,{speed=99,defense=99,party=31}={}) {
  const draw=()=>rom[0x3c000+(damageSeed=(damageSeed+1)&255)];
  const loss=Array(5).fill(0);
  let missed=false,threshold=null,roll=null;
  // The reserved target gates even the two party-wide attacks.
  if(!(party&(1<<target)))return {loss,missed,damageSeed,hitSeed,threshold,roll,cancelled:true};
  if(state.phase===0){
    let total=0;
    for(const n of state.totals)if(n<=1000)total+=30+draw()%31;
    for(let i=0;i<5;i++)if(party&(1<<i))loss[i]=total;
  }else if(state.phase===1){
    hitSeed=(hitSeed+1)&255;
    threshold=Math.max(0,97-((2*Math.max(0,speed-99))&255));
    roll=rom[0x3c000+hitSeed]%101;
    missed=roll>threshold;
    if(!missed)loss[target]=Math.max(0,495+draw()%100-5*defense);
  }else{
    for(let i=0;i<5;i++)if(party&(1<<i))loss[i]=9*(11+2*(draw()%31));
  }
  return {loss,missed,damageSeed,hitSeed,threshold,roll,cancelled:false};
}

// Each preceding attack in the seed-0 examples consumes one damage draw.
// The psychodagger also advances the hit stream.
export function defenseExampleLoss(rom,state,id,before) {
  const action=enemyAction(rom,enemyRecord(rom,255),0,{party:31});
  return defenseLoss(rom,state,action.target,before,action.seed+(id===0x6d?before:0));
}
