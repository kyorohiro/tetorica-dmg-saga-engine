import {party,weapons,equipped} from './combat.mjs';
import {layout} from './kana.mjs';

// The inspector keeps project labels even when the tile font cannot draw them.
const readings=new Map([['通行証','つうこうしょう'],['銛','もり'],['斧','おの'],['灯台守','とうだいもり']]);
function shortName(name,fallback){
  const text=readings.get(name)??name;
  if(text.length<=8&&!/\s/.test(text)){
    try { layout(text); return text; } catch { /* use a numbered label */ }
  }
  return fallback;
}

export function menuPages(w,s){
  const c=w.combat,team=party(w,s),names=w.state.items;
  const pages=[];
  const itemName=id=>shortName(names[id],'どうぐ '+(s.items.indexOf(id)+1));
  const weapon=equipped(w,s);
  if(c){
    const hp=team.hp-s.wounds;
    const ally=team.assist?c.ally:null;
    const rows=[
      ['あなた','れべる '+team.level],
      ['たいりょく',hp+' / '+team.hp],
      ['こうげき',String(team.attack)],
      ['そうび',weapon?itemName(weapon.item):'なし'],
      ['なかま',ally?shortName(ally.name,'ひとり'):'なし']
    ];
    if(ally) rows.push(['こうげき '+team.assist,ally.hp?'たいりょく '+ally.hp:'おてつだい']);
    const detail=['Lv '+team.level,'HP '+hp+'/'+team.hp,'攻撃 '+team.attack,
      weapon?'装備 '+names[weapon.item]+'（攻撃 +'+weapon.attack+'）':'装備なし',
      ally?'仲間 '+ally.name+'（攻撃 '+team.assist+(ally.hp?' · HP '+ally.hp:'')+'）':'仲間なし'];
    pages.push({name:'つよさ',rows,description:detail.join(' · ')});
  }
  const entries=s.items.map(id=>[itemName(id),id===weapon?.item?'そうび':'1',names[id]]);
  if(c?.medicine) entries.unshift(['やくそう',String(s.medicine),'薬草 ×'+s.medicine+'（HP +'+c.medicine.heal+'）']);
  if(!entries.length) entries.push(['なし','','なし']);
  for(let i=0;i<entries.length;i+=6){
    const rows=entries.slice(i,i+6);
    const herbs=i===0&&c?.medicine;
    const heal=herbs&&s.medicine?Math.min(s.wounds,herbs.heal):0;
    const reason=!herbs?'':!s.medicine?' · 薬草なし':!heal?' · HP 満タン':'';
    pages.push({name:'もちもの',rows,heal,description:'持ち物　'+rows.map(r=>r[2]).join(' · ')+reason});
  }
  const owned=weapons(w).filter(v=>s.items.includes(v.item));
  if(owned.length){
    const base=team.attack-(weapon?.attack??0);
    const choices=owned.map(v=>({id:v.item,label:itemName(v.item),name:names[v.item],attack:base+v.attack}));
    choices.push({id:null,label:'はずす',name:'素手',attack:base});
    for(let i=0;i<choices.length;i+=6){
      const options=choices.slice(i,i+6);
      const rows=options.map(v=>[v.label,(v.id===s.equipped?'そうび ':'')+v.attack]);
      pages.push({name:'ぶき',rows,options,attack:team.attack,
        cursor:Math.max(0,options.findIndex(v=>v.id===s.equipped))});
    }
  }
  return pages;
}
