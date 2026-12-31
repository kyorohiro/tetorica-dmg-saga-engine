import {paintEnemy} from './paint.mjs';
import {rules,spriteFor} from './combat.mjs';
import {layout} from './kana.mjs';

const $=id=>document.getElementById(id);
const basicMove=()=>({cue:'こうげき！',damage:1,counter:false});
const basicEnemy=()=>({name:'新しい敵',kana:'てき',sprite:'crab',hp:10,moves:[basicMove()]});

// Keep references by identity until the dialog commits. Deleting an unused
// enemy must not silently retarget a later BATTLE, including implicit index 0.
export function enemyDraft(world){
  const combat=structuredClone(rules(world)),list=combat.enemies,refs=[];
  list.forEach((e,i)=>e.sprite=spriteFor(e,i));
  for(const [script,code] of Object.entries(world.scripts)){
    code.forEach((row,pc)=>{
      if(row[0]==='BATTLE') refs.push({row,enemy:list[row[1]??0],label:script+' PC '+pc});
    });
  }
  for(const {name,encounter} of Object.values(world.maps??{})){
    if(encounter) for(const slot of ['enemy','partner']){
      if(slot in encounter) refs.push({encounter,slot,enemy:list[encounter[slot]],label:name+'の花畑'});
    }
  }
  const uses=enemy=>refs.filter(r=>r.enemy===enemy).map(r=>r.label);
  function remove(i){
    if(list.length<=1||!list[i]||uses(list[i]).length) return false;
    list.splice(i,1);
    return true;
  }
  function commit(){
    world.combat=combat;
    for(const {row,enemy,encounter,slot} of refs){
      if(encounter) encounter[slot]=list.indexOf(enemy);
      else if(row.length>1) row[1]=list.indexOf(enemy);
    }
  }
  return {list,uses,remove,commit};
}

export function editEnemies(world,index,refresh){
  const {list,uses,remove,commit}=enemyDraft(world);
  const dialog=$('foes'),choice=$('foeChoice'),error=$('foeError');
  const current=()=>list[index];
  const title=i=>i+' · '+list[i].name;
  function bind(input,obj,key){
    input.value=obj[key]??'';
    input.oninput=()=>{
      obj[key]=input.type==='number'?input.valueAsNumber:input.value;
      if(key==='name') choice.options[index].text=title(index);
      error.textContent='';
    };
  }
  function valid(){
    const fields=dialog.querySelectorAll('input:not([type=checkbox])');
    for(const el of fields){
      if(el.disabled) continue;
      const value=el.value.trim();
      let issue='';
      if(el.type==='number'){
        if(!value||!el.validity.valid) issue=el.min+'～'+el.max+' の整数を入力してください。';
      }else if(!value) issue='空欄を埋めてください。';
      else if(el.id!=='foeName'){
        const max=el.id==='foeKana'?5:17;
        try{
          if([...el.value].length>max) throw Error();
          layout(el.value);
        }catch{issue='画面で使えるかな・記号で'+max+'文字以内にしてください。';}
      }
      if(issue){
        error.textContent=el.parentElement.textContent+'　'+issue;
        el.focus();
        return false;
      }
    }
    return true;
  }
  function render(){
    const enemy=current(),moves=enemy.moves,links=uses(enemy);
    error.textContent='';
    choice.replaceChildren(...list.map((_,i)=>new Option(title(i),i)));
    choice.selectedIndex=index;
    $('foeUses').textContent=links.length?'使用先　'+links.join(' / '):'使用先なし · イベントの BATTLE で選択できます。';
    $('deleteFoe').disabled=!!links.length||list.length===1;
    $('copyFoe').disabled=$('addFoe').disabled=list.length>=8;
    $('addMove').disabled=moves.length>=8;
    bind($('foeName'),enemy,'name');
    bind($('foeKana'),enemy,'kana');
    bind($('foeHp'),enemy,'hp');
    const enabled=$('foeRecovery'),percent=$('foePercent'),heal=$('foeHeal');
    const rule=enemy.recovery??{percent:50,heal:4};
    enabled.checked=!!enemy.recovery;
    bind(percent,rule,'percent');
    bind(heal,rule,'heal');
    percent.disabled=heal.disabled=!enabled.checked;
    enabled.onchange=()=>{
      percent.disabled=heal.disabled=!enabled.checked;
      if(enabled.checked) enemy.recovery=rule;
      else delete enemy.recovery;
    };
    const drop=$('foeDrop');
    drop.replaceChildren(new Option('なし',''),...Object.entries(world.state.items).map(([id,name])=>new Option(name+' · '+id,id)));
    drop.value=enemy.drop??'';
    drop.onchange=()=>{
      if(drop.value) enemy.drop=drop.value;
      else delete enemy.drop;
    };
    const gold=$('foeGold');
    gold.parentElement.hidden=gold.disabled=!world.combat?.reward;
    if(!gold.disabled){
      bind(gold,enemy,'gold');
      gold.value=enemy.gold??world.combat.reward;
    }
    const xp=$('foeXp');
    xp.parentElement.hidden=xp.disabled=!world.combat?.growth?.thresholds;
    if(!xp.disabled){
      bind(xp,enemy,'xp');
      xp.value=enemy.xp??0;
    }
    const sprite=$('foeSprite');
    sprite.value=enemy.sprite;
    sprite.disabled=!!enemy.pixels;
    sprite.onchange=()=>enemy.sprite=sprite.value;
    $('enemyPaint').textContent=enemy.pixels?'自作の絵を編集':'ドット絵';
    $('enemyPaint').onclick=()=>paintEnemy(enemy,render);
    $('moves').replaceChildren(...moves.map((m,i)=>{
      const row=document.createElement('div');
      row.className='bar';
      row.innerHTML='<code></code><label class="cue">予告（かな17文字）<input></label>'+
        '<label>ダメージ <input type="number" min="1" max="255"></label>'+
        '<label>対象 <select><option value="hero">主人公</option><option value="ally">仲間</option></select></label>'+
        '<label><input type="checkbox">反撃可</label><label><input type="checkbox">毒</label>';
      row.firstChild.textContent=i+1;
      const [cue,damage,counter,poison]=row.querySelectorAll('input');
      bind(cue,m,'cue');
      bind(damage,m,'damage');
      const target=row.querySelector('select');
      target.value=m.target??'hero';
      target.onchange=()=>m.target=target.value;
      poison.checked=!!m.poison;
      poison.onchange=()=>{if(poison.checked) m.poison=true;else delete m.poison;};
      counter.checked=m.counter;
      counter.onchange=()=>m.counter=counter.checked;
      for(const [text,delta] of [['↑',-1],['↓',1],['削除',0]]){
        const b=document.createElement('button');
        b.textContent=text;
        b.disabled=delta?!moves[i+delta]:moves.length===1;
        b.setAttribute('aria-label',(i+1)+'手目を'+(delta?delta<0?'上へ':'下へ':'削除'));
        b.onclick=()=>{
          moves.splice(i,1);
          if(delta) moves.splice(i+delta,0,m);
          render();
        };
        row.append(b);
      }
      return row;
    }));
  }
  choice.onchange=()=>{
    if(!valid()){choice.selectedIndex=index;return;}
    index=choice.selectedIndex;
    render();
  };
  function add(enemy){
    if(!valid()) return;
    index=list.push(enemy)-1;
    render();
    $('foeName').select();
  }
  $('addFoe').onclick=()=>add(basicEnemy());
  $('copyFoe').onclick=()=>add(structuredClone(current()));
  $('deleteFoe').onclick=()=>{
    if(remove(index)){index=Math.min(index,list.length-1);render();}
  };
  $('addMove').onclick=()=>{
    current().moves.push(basicMove());
    render();
    $('moves').querySelector('.bar:last-child input').select();
  };
  $('cancelFoes').onclick=()=>dialog.close();
  $('acceptFoes').onclick=()=>{
    if(!valid()) return;
    commit();
    refresh();
    dialog.close();
  };
  render();
  dialog.showModal();
}
