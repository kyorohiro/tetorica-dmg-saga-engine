import {party,companion,weapons,equipped} from './combat.mjs';
import {stock,saleItem,enabled,hintText} from './field.mjs';
import {layout} from './kana.mjs';

// The inspector keeps project labels even when the tile font cannot draw them.
const readings=new Map([['森の鍵','もりのかぎ'],['通行証','つうこうしょう'],['銛','もり'],['斧','おの'],['盾','たて'],['カニのこうら','かにのこうら'],['剣','けん'],['鎧','よろい'],['灯台守','とうだいもり']]);
export function shortName(name,fallback){
  const text=readings.get(name)??name;
  if(text.length<=8&&!/\s/.test(text)){
    try { layout(text); return text; } catch { /* use a numbered label */ }
  }
  return fallback;
}

export function shopOffer(w,s){
  const id=saleItem(w,s);
  if(!id) return null;
  const name=w.state.items[id],label=shortName(name,'どうぐ '+(s.service-2));
  const weapon=weapons(w).find(v=>v.item===id);
  const armor=w.combat.armor?.find(v=>v.item===id);
  const team=party(w,s);
  const current=weapon?team.attack:team.defense;
  const next=weapon?current-(equipped(w,s)?.attack??0)+weapon.attack:armor?.defense;
  const shop=weapon?'武器屋':armor?'防具屋':'道具屋';
  const stat=weapon?'攻撃':'防御';
  const owned=s.items.includes(id);
  const goods=stock(w,s).map(([,item,price])=>({
    label:shortName(w.state.items[item],'どうぐ '+(Object.keys(w.state.items).indexOf(item)+1)),
    price,selected:item===id
  }));
  return {label,owned,goods,title:weapon?'ぶきや':armor?'ぼうぐや':'どうぐや',
    comparison:next===undefined?'':(weapon?'こうげき':'ぼうぎょ')+' '+current+' / '+next,
    detail:shop+' · '+name+(next===undefined?'':' · 装備時の'+stat+' '+current+' → '+next)+
      ' · 所持金 '+s.gold+' G'+(owned?' · 所持済み':'')};
}

export function menuPages(w,s){
  const c=w.combat,team=party(w,s),names=w.state.items;
  const pages=[];
  const itemName=id=>shortName(names[id],'どうぐ '+(s.items.indexOf(id)+1));
  const weapon=equipped(w,s);
  if(c){
    const hp=team.hp-s.wounds;
    const ally=team.assist?c.ally:null,stats=companion(w,s);
    const rows=[
      ['れべる '+team.level,'たいりょく'+hp+'/'+team.hp],
      ['こうげき '+team.attack,'ぼうぎょ '+team.defense],
      ['ぶき',weapon?itemName(weapon.item):'なし'],
      ['ぼうぐ',s.armor?itemName(s.armor):'なし'],
      [stats?.level?'なかま れべる'+stats.level:'なかま',ally?shortName(ally.name,'ひとり'):'なし']
    ];
    if(ally) rows.push(['こうげき '+team.assist,ally.hp?'たいりょく '+stats.hp:'おてつだい']);
    const detail=['Lv '+team.level,'HP '+hp+'/'+team.hp,'攻撃 '+team.attack,
      weapon?'装備 '+names[weapon.item]+'（攻撃 +'+weapon.attack+'）':'装備なし',
      s.armor?'防具 '+names[s.armor]+'（防御 +'+team.defense+'）':'防具なし',
      ally?'仲間 '+ally.name+'（攻撃 '+team.assist+(ally.hp?' · HP '+stats.hp:'')+'）':'仲間なし'];
    if(stats?.level) detail.push('仲間の経験値 '+s.allyXp+(stats.next?' · 次まで '+(stats.next-s.allyXp):' · 最高レベル'));
    const thresholds=c.growth?.thresholds;
    const next=thresholds?.find(n=>n>s.xp);
    const progress=thresholds?'けいけん '+s.xp+(next?' / '+next:''):'';
    if(progress) detail.push('経験値 '+s.xp+(next?' · 次まで '+(next-s.xp):' · 最高レベル'));
    pages.push({name:'つよさ',rows,progress,description:detail.join(' · ')});
  }
  const entries=s.items.map(id=>[itemName(id),id===weapon?.item||id===s.armor?'そうび':'1',names[id]]);
  if(c?.medicine) entries.unshift(['やくそう',String(s.medicine),'薬草 ×'+s.medicine+'（HP +'+c.medicine.heal+'）']);
  if(!entries.length) entries.push(['なし','','なし']);
  for(let i=0;i<entries.length;i+=6){
    const rows=entries.slice(i,i+6);
    const herbs=i===0&&c?.medicine;
    const heal=herbs&&s.medicine?Math.min(s.wounds,herbs.heal):0;
    const reason=!herbs?'':!s.medicine?' · 薬草なし':!heal?' · HP 満タン':'';
    pages.push({name:'もちもの',rows,heal,description:'持ち物　'+rows.map(r=>r[2]).join(' · ')+reason});
  }
  function equipment(list,slot,stat,base,name,label,empty,remove){
    const owned=list.filter(v=>s.items.includes(v.item));
    if(!owned.length) return;
    const choices=owned.map(v=>({id:v.item,label:itemName(v.item),name:names[v.item],value:base+v[stat]}));
    choices.push({id:null,label:'はずす',name:empty,value:base});
    for(let i=0;i<choices.length;i+=6){
      const options=choices.slice(i,i+6);
      const rows=options.map(v=>[v.label,(v.id===s[slot]?'そうび ':'')+v.value]);
      pages.push({name,rows,options,slot,label,remove,value:team[stat],
        cursor:Math.max(0,options.findIndex(v=>v.id===s[slot]))});
    }
  }
  equipment(weapons(w),'equipped','attack',team.attack-(weapon?.attack??0),'ぶき','攻撃','素手','unequip');
  equipment(c?.armor??[],'armor','defense',0,'ぼうぐ','防御','防具なし','removeArmor');
  for(let i=0;i<(w.quests?.length??0);i+=3){
    const rows=[],details=[];
    for(const q of w.quests.slice(i,i+3)){
      const done=enabled(s,q.done);
      const next=done?'たっせい！':hintText(q.steps,s);
      rows.push([q.name,q.optional?'よりみち':'ほんぺん'],[next,'']);
      details.push((q.optional?'寄り道':'本編')+' · '+q.name+' · '+next);
    }
    pages.push({name:'いらい',rows,description:details.join(' ／ ')});
  }
  return pages;
}
