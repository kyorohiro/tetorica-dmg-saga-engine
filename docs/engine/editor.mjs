import {layout} from './kana.mjs';
import {skills,weapons} from './combat.mjs';
import {editEnemies} from './enemies.mjs';
import {editHistory} from './history.mjs';
import {directions,actors,exitTiles,exitFor,stateIds} from './field.mjs';
import {parseProject,destination,maxMaps,maxScripts} from './project.mjs';
import {background} from './draw.mjs';
import {pixel} from './video.mjs';
import {paintBuildings,paintTerrain,paintNpc,paintPeople} from './paint.mjs';
import {npcSheet,actorSheet} from './sprites.mjs';
import {prop} from './art.mjs';
import {reserved,generateProp,paintTile,spliceCommand,addMap,checkRemoval,removeMap,bindExit,connect,addState,setEquipment,removeState,scriptUses,removeScript} from './editing.mjs';

const $=id=>document.getElementById(id);
const tools={npc:'人物・宝箱・扉',start:'開始地点','.':'地面',':':'道',f:'花',T:'木','#':'石壁',B:'ベッド',S:'剣立て','~':'水','=':'橋',H:'家',L:'灯台','<':'出口 ←','>':'出口 →','^':'上り階段','v':'下り階段'};
function options(el,values,current){
  el.replaceChildren(...values.map(v=>new Option(v,v)));
  el.value=current;
}
function button(text,fn){
  const b=document.createElement('button');
  b.textContent=text;
  b.onclick=fn;
  return b;
}

export function editProject(world,map,apply){
  let draft=structuredClone(world);
  const dialog=$('editor'),status=$('editStatus');
  let tool='npc',npc=null,script;
  const current=()=>draft.maps[map];
  const scripts=()=>Object.keys(draft.scripts);
  const at=(x,y)=>actors(current()).find(n=>n.x===x&&n.y===y);
  const isStart=(x,y)=>draft.start.map===map&&draft.start.x===x&&draft.start.y===y;
  function attempt(fn){
    status.textContent='';
    try {fn();} catch(e){status.textContent=e.message;}
  }
  const stateName=id=>(draft.state.items[id]??draft.state.flags[id])+' · '+id;
  function story(){
    const ids=stateIds(draft),hints=draft.hints??[];
    $('storyStatus').textContent='';
    $('bitCount').textContent=ids.length+' / 16';
    $('addItem').disabled=$('addFlag').disabled=ids.length>=16;
    function line(){
      const el=document.createElement('div');
      el.className='bar';
      return el;
    }
    function text(obj,key,label){
      const el=document.createElement('input');
      el.setAttribute('aria-label',label);
      el.maxLength=40;
      el.value=obj[key];
      el.oninput=()=>obj[key]=el.value;
      return el;
    }
    function condition(el,obj,key,none){
      const maps=key==='map';
      el.replaceChildren(new Option(none,''),...(maps?Object.keys(draft.maps):ids).map(id=>
        new Option(maps?draft.maps[id].name+' · '+id:stateName(id),id)));
      el.value=obj[key]??'';
      el.onchange=()=>{
        if(el.value) obj[key]=el.value;
        else delete obj[key];
      };
      return el;
    }
    function equipmentControls(id){
      const box=document.createElement('div');
      box.className='weaponControls';
      const controls=[];
      for(const [name,stat,label,list] of [['武器','attack','攻撃',weapons(draft)],['防具','defense','防御',draft.combat?.armor??[]]]){
        const current=list.find(v=>v.item===id);
        const toggle=document.createElement('input'),bonus=document.createElement('input');
        toggle.type='checkbox';
        toggle.checked=!!current;
        toggle.setAttribute('aria-label',id+' を'+name+'にする');
        bonus.type='number';
        bonus.min=1;
        bonus.max=255;
        bonus.required=true;
        bonus.value=current?.[stat]??1;
        bonus.setAttribute('aria-label',id+' の'+label+'加算値');
        const type=document.createElement('label'),amount=document.createElement('label');
        type.append(toggle,' '+name);
        amount.append(label+'力 ＋ ',bonus);
        const skill=document.createElement('select');
        if(stat==='attack'){
          skill.setAttribute('aria-label',id+' の武器技');
          skill.add(new Option('技なし',''));
          for(const [key,v] of Object.entries(skills)) skill.add(new Option(v.name,key));
          skill.value=current?.skill??'';
          const skillLabel=document.createElement('label');
          skillLabel.append('技 ',skill);
          box.append(type,amount,skillLabel);
          skill.onchange=()=>bonus.oninput();
        }
        const sync=()=>{
          amount.hidden=bonus.disabled=!toggle.checked;
          if(stat==='attack') skill.parentElement.hidden=skill.disabled=!toggle.checked;
        };
        controls.push({toggle,sync});
        sync();
        toggle.onchange=bonus.oninput=()=>{
          for(const control of controls){
            if(control.toggle!==toggle) control.toggle.checked=false;
            control.sync();
          }
          setEquipment(draft,id,stat,toggle.checked?(bonus.value===''?'':bonus.valueAsNumber):null);
          if(stat==='attack'&&toggle.checked){
            const weapon=weapons(draft).find(v=>v.item===id);
            if(skill.value) weapon.skill=skill.value;
            else delete weapon.skill;
          }
        };
        if(stat!=='attack') box.append(type,amount);
      }
      return box;
    }
    for(const group of ['items','flags']){
      const table=draft.state[group];
      $(group).replaceChildren(...Object.keys(table).map(id=>{
        const row=line(),key=document.createElement('code'),name=text(table,id,id+' の名前');
        key.textContent=id;
        name.addEventListener('input',()=>{
          for(const option of $('story').querySelectorAll('select:not(.mapChoice) option'))
            if(option.value===id) option.textContent=stateName(id);
        });
        row.append(key,name,button('削除',()=>{
          try {removeState(draft,group,id);story();}
          catch(e){$('storyStatus').textContent=e.message;}
        }));
        if(group==='items') row.append(equipmentControls(id));
        return row;
      }));
    }
    condition($('bridgeCondition'),draft.state,'bridge','常に渡れる');
    condition($('lampCondition'),draft.state,'lamp','常に消灯');
    $('addHint').disabled=hints.length>=32;
    function hintRows(list,prefix,quest=false){
      return list.map((h,i)=>{
        const row=line(),title=prefix+' '+(i+1);
        const fixed=quest&&i===list.length-1;
        function choice(key,label,none){
          const el=document.createElement('select');
          el.setAttribute('aria-label',title+' '+label);
          if(key==='map') el.className='mapChoice';
          return condition(el,h,key,none);
        }
        const input=text(h,'text',title);
        if(quest) input.maxLength=17;
        if(fixed) row.append('その他',input);
        else {
          row.append(String(i+1),choice('map','地図','全地図'),choice('when','条件','条件なし'),input);
          for(const delta of [-1,1]){
            const b=button(delta<0?'↑':'↓',()=>{
              list.splice(i,1);
              list.splice(i+delta,0,h);
              story();
            });
            b.disabled=!list[i+delta]||(quest&&i+delta===list.length-1);
            b.title=delta<0?'優先度を上げる':'優先度を下げる';
            row.append(b);
          }
          row.append(button('削除',()=>{list.splice(i,1);story();}));
        }
        return row;
      });
    }
    $('hints').replaceChildren(...hintRows(hints,'案内文'));
    const quests=draft.quests??[];
    $('addQuest').disabled=!ids.length||quests.length>=16;
    $('quests').replaceChildren(...quests.map((q,i)=>{
      const box=document.createElement('fieldset'),row=line(),prefix='依頼 '+(i+1);
      const name=text(q,'name',prefix+' 名前');
      name.maxLength=8;
      const done=condition(document.createElement('select'),q,'done','選択');
      done.options[0].disabled=true;
      done.setAttribute('aria-label',prefix+' 達成条件');
      const optional=document.createElement('input'),label=document.createElement('label');
      optional.type='checkbox';
      optional.checked=!!q.optional;
      optional.onchange=()=>q.optional=optional.checked;
      label.append(optional,'寄り道');
      const add=button('＋ 行き先',()=>{
        q.steps.splice(-1,0,{map,text:'つぎの ばしょ'});
        story();
      });
      add.disabled=q.steps.length>=32;
      row.append(prefix,name,label,'達成条件',done,add,button('依頼を削除',()=>{quests.splice(i,1);story();}));
      box.append(row,...hintRows(q.steps,prefix+' 行き先',true));
      return box;
    }));
  }
  $('addQuest').onclick=()=>{
    (draft.quests??=[]).push({name:'いらい',done:stateIds(draft)[0],steps:[{text:'はなしを きく'}]});
    story();
    $('quests').querySelector('fieldset:last-child input').select();
  };
  for(const [key,group] of [['addItem','items'],['addFlag','flags']]){
    $(key).onclick=()=>{
      addState(draft,group);
      story();
      $(group).querySelector('.bar:last-child input').select();
    };
  }
  $('addHint').onclick=()=>{
    (draft.hints??=[]).push({map,text:'新しい案内文'});
    story();
    $('hints').querySelector('.bar:last-child input').select();
  };
  $('storyEdit').onclick=()=>{story();$('story').showModal();};
  function validStory(){
    const blank=[...$('story').querySelectorAll('input:enabled')].find(el=>!el.value.trim()||!el.validity.valid);
    if(!blank){
      for(const el of $('quests').querySelectorAll('input:not([type=checkbox])')){
        try {layout(el.value);} catch {
          if(!$('story').open) $('story').showModal();
          $('storyStatus').textContent=el.getAttribute('aria-label')+' はひらがなで入力してください。';
          el.focus();
          return false;
        }
      }
      return true;
    }
    if(!$('story').open) $('story').showModal();
    $('storyStatus').textContent=blank.getAttribute('aria-label')+(blank.type==='number'?' は1〜255の整数で指定してください。':' を入力してください。');
    blank.focus();
    return false;
  }
  $('storyDone').onclick=()=>{if(validStory()) $('story').close();};
  $('story').onclose=()=>{showScript(script);refresh();};
  $('removeScript').onclick=()=>attempt(()=>{
    if(!script||!confirm('未使用のイベント「'+script+'」を削除しますか？')) return;
    removeScript(draft,script);
    showScript(scripts()[0]);
    refresh();
  });
  function enemies(index){
    editEnemies(draft,index,()=>{showScript(script); refreshEncounter();});
  }
  $('buildingEdit').onclick=()=>paintBuildings(draft,tool,preview);
  $('terrainEdit').onclick=()=>paintTerrain(draft,tools,tool,preview);
  $('peopleEdit').onclick=()=>paintPeople(draft,()=>preview());
  $('enemyEdit').onclick=()=>enemies(0);
  function showScript(id){
    script=id;
    options($('editScript'),scripts(),script);
    const uses=id?scriptUses(draft,id):[];
    $('removeScript').disabled=!id||uses.length>0;
    $('uses').textContent=uses.length?'使用先　'+uses.join(' / '):'使用先なし';
    const list=$('commands');
    list.replaceChildren();
    if(!id) return;
    const code=draft.scripts[id];
    const items=Object.keys(draft.state.items),flags=Object.keys(draft.state.flags);
    const defaults={SAY:['こんにちは。'],END:[],BATTLE:[],CLEAR:[],WARP:[draft.start.map,draft.start.x,draft.start.y]};
    if(draft.combat?.reward){
      defaults.INN=[8];
      if(items.length) defaults.BUY=defaults.GOODS=[items[0],6];
      if(draft.combat.medicine) defaults.SHOP=[4];
    }
    if(items.length) Object.assign(defaults,{GIVE:[items[0]],HAS:[items[0],code.length-1]});
    if(flags.length) Object.assign(defaults,{SET:[flags[0]],IF:[flags[0],code.length-1]});
    code.forEach((row,pc)=>{
      const line=document.createElement('div'),num=document.createElement('code');
      line.className='command';
      num.textContent=pc;
      line.append(num);
      function field(i,label,values){
        const el=document.createElement(values?'select':row[0]==='SAY'?'textarea':'input');
        el.setAttribute('aria-label','PC '+pc+' '+label);
        el.title=label;
        if(values){
          options(el,values,row[i]);
          if(values===items||values===flags) for(const o of el.options) o.textContent=stateName(o.value);
        }
        else {
          if(row[0]!=='SAY') el.type='number';
          el.value=row[i];
        }
        el.oninput=()=>{
          if(i===0){
            code[pc]=[el.value,...defaults[el.value]];
            showScript(id);
          } else row[i]=el.type==='number'?el.valueAsNumber:el.value;
        };
        line.append(el);
        return el;
      }
      const op=row[0],last=pc===code.length-1;
      field(0,'命令',Object.keys(defaults)).disabled=last;
      if(op==='BATTLE'&&draft.combat){
        const enemies=draft.combat.enemies;
        const select=field(1,'敵',enemies.map((e,i)=>i));
        select.value=row[1]??0;
        for(const option of select.options) option.textContent=enemies[option.value].name;
        select.oninput=()=>row[1]=Number(select.value);
      }
      if(op==='BATTLE') line.append(button('編集',()=>enemies(row[1]??0)));
      if(op==='BUY'||op==='GOODS'){
        line.append(op==='BUY'?'販売':'追加商品');
        field(1,'商品',items);
        Object.assign(field(2,'料金'),{min:1,max:255});
        line.append('G');
        const add=button('＋ 商品',()=>attempt(()=>{
          let first=pc,end=pc+1;
          while(first>0&&code[first][0]==='GOODS') first--;
          while(code[end][0]==='GOODS') end++;
          const item=items.find(id=>!code.slice(first,end).some(row=>row[1]===id));
          if(!item) throw Error('すべての商品を登録済みです。');
          spliceCommand(code,end,true);
          code[end]=['GOODS',item,6];
          showScript(id);
        }));
        add.disabled=code.length>=64;
        line.append(add);
      }
      if(op==='INN'||op==='SHOP'){
        line.append(op==='SHOP'?'薬草代':'宿泊費');
        Object.assign(field(1,'料金'),{min:1,max:255});
        line.append('G');
      }
      if(op==='SAY') field(1,'会話');
      if(op==='WARP'){
        field(1,'移動先',Object.keys(draft.maps));
        field(2,'X');field(3,'Y');
      }
      if(op==='HAS'||op==='GIVE') field(1,'アイテム',items);
      if(op==='IF'||op==='SET') field(1,'フラグ',flags);
      if(op==='IF'||op==='HAS'){
        line.append('→');
        field(2,'分岐先 PC');
      }
      for(const insert of [true,false]){
        const b=button(insert?'＋':'−',()=>attempt(()=>{
          spliceCommand(code,pc,insert);
          showScript(id);
        }));
        b.title=insert?'直前に挿入':'この命令を削除';
        b.disabled=insert?code.length>=64:last;
        line.append(b);
      }
      list.append(line);
    });
  }

  $('lampPreview').checked=false;
  $('lampPreview').onchange=()=>preview();
  function preview(id=map,picking=false){
    const m=draft.maps[id];
    const ctx=$(picking?'targetPreview':'preview').getContext('2d'), image=ctx.createImageData(256,160);
    function stamp(sheet,x,y,transparent){
      for(let j=0;j<sheet.rows*8;j++) for(let i=0;i<sheet.cols*8;i++){
        const shade=pixel(sheet.data,(j>>3)*sheet.cols+(i>>3),i,j);
        if(!shade&&transparent) continue;
        const p=4*((y*16+j)*256+x*16+i);
        image.data.fill(transparent&&shade===1?255:255-85*shade,p,p+3);
        image.data[p+3]=255;
      }
    }
    if(!picking) $('lampPreviewLabel').hidden=!m.rows.some(row=>row.includes('L'));
    // Preview lighting independently of any flags shared with the bridge.
    const view={...draft,state:{...draft.state,lamp:'$preview'}};
    stamp(background(view,{map:id,items:[draft.state.bridge],flags:{$preview:!picking&&$('lampPreview').checked}}),0,0,false);
    for(const n of actors(m)) stamp(n.kind&&n.kind!=='npc'?prop(n.kind,false):npcSheet(draft,n),n.x,n.y,true);
    if(draft.start.map===id) stamp(actorSheet(draft,draft.start.facing+'0'),draft.start.x,draft.start.y,true);
    ctx.putImageData(image,0,0);
    [...$(picking?'targetCells':'cells').children].forEach((b,i)=>{
      const x=i%16,y=i>>4,n=actors(m).find(a=>a.x===x&&a.y===y);
      b.title=x+','+y+' '+(n?.name??(draft.start.map===id&&draft.start.x===x&&draft.start.y===y?'開始地点':tools[m.rows[y][x]]));
      b.setAttribute('aria-label',b.title);
      b.setAttribute('aria-current',!picking&&!!n&&n===npc);
    });
  }
  function pickTarget(side,placement,generate){
    const picker=$('target'),select=$('targetMap');
    const code=generate?null:draft.scripts[exitFor(current(),side)];
    const old=code?.find(r=>r[0]==='WARP');
    $('targetNotice').textContent=!placement&&code&&(code.length!==2||!old)?
      'この出口は直接移動に切り替わります。会話や条件を残すには「戻る」を押し、イベント内の WARP を編集してください。':'';
    const ids=Object.keys(draft.maps);
    options(select,ids,old?.[1]??ids.find(k=>k!==map)??map);
    for(const option of select.options) option.textContent+=' · '+draft.maps[option.value].name;
    select.onchange=()=>{
      const id=select.value;
      $('targetCells').replaceChildren(...Array.from({length:160},(_,i)=>{
        const x=i%16,y=i>>4;
        const b=button('',()=>{
          picker.close();
          attempt(()=>{
            if(generate) return generate([id,x,y]);
            const rows=current().rows;
            if(placement) paintTile(draft,map,placement.x,placement.y,side);
            try {
              const event=connect(draft,map,side,id,x,y);
              refresh();
              showScript(event);
            } catch(e){
              current().rows=rows;
              throw e;
            }
          });
        });
        b.disabled=!destination(draft,id,x,y)||(id===map&&placement?.x===x&&placement.y===y);
        return b;
      }));
      preview(id,true);
    };
    select.onchange();
    $('cancelTarget').onclick=()=>picker.close();
    picker.showModal();
  }
  function editableActors(){
    const m=current();
    m.npcs=actors(m);
    delete m.npc;
    return m.npcs;
  }
  function addScript(){
    if(scripts().length>=maxScripts) throw Error('イベントは'+maxScripts+'本までです。');
    let i=1;
    while(draft.scripts['event'+i]) i++;
    const id='event'+i;
    draft.scripts[id]=[['SAY','こんにちは。'],['END']];
    return id;
  }
  function canWalk(n,x,y,dir){
    const [dx,dy]=directions[dir],m=current();
    return ['.',':','f'].includes(m.rows[y+dy]?.[x+dx])&&!reserved(m,x+dx,y+dy,n);
  }
  function click(x,y){
    const m=current(),n=at(x,y);
    if(tool==='npc'&&n) npc=n;
    else if(['npc','move','start'].includes(tool)){
      // An invalid placement must not leave the previous actor editable.
      if(tool==='npc'&&npc) selectTool('npc');
      if(n||isStart(x,y)||!'.:f'.includes(m.rows[y][x])) throw Error('空いている地面・道・花を選んでください。');
      if(tool!=='start'&&reserved(m,x,y,tool==='move'?npc:null)) throw Error('ここは人物の往復先です。');
      if(tool==='start') Object.assign(draft.start,{map,x,y});
      else if(tool==='move'){
        if(npc.walk&&!canWalk(npc,x,y,npc.walk)) throw Error('往復先がふさがります。歩き方を変更してください。');
        Object.assign(npc,{x,y});
        tool='npc';
      } else {
        if(actors(m).length>=6) throw Error('人物・宝箱・扉は各地図合計6個までです。');
        npc={x,y,name:'村人',script:addScript()};
        editableActors().push(npc);
      }
    } else {
      if(exitTiles.includes(tool)&&!m.rows.some(r=>r.includes(tool))){
        if(n||isStart(x,y)) throw Error('先に人物か開始地点を移動してください。');
        return pickTarget(tool,{x,y});
      }
      paintTile(draft,map,x,y,tool);
    }
    refresh();
    showScript(npc?.script??(exitTiles.includes(tool)?exitFor(m,tool):script));
  }
  const foe=$('encounterEnemy'),partner=$('encounterPartner'),chance=$('encounterChance');
  function refreshEncounter(){
    const e=current().encounter;
    foe.replaceChildren(new Option('なし',''));
    draft.combat?.enemies.forEach((enemy,i)=>foe.add(new Option(i+' · '+enemy.name,i)));
    foe.disabled=!draft.combat;
    foe.value=e?.enemy??'';
    partner.replaceChildren(...Array.from(foe.options,o=>new Option(o.text,o.value)));
    partner.disabled=!e;
    partner.value=e?.partner??'';
    chance.disabled=!e;
    chance.value=e?.chance??'';
  }
  foe.onchange=()=>{
    const m=current();
    if(foe.value==='') delete m.encounter;
    else m.encounter={chance:30,...m.encounter,enemy:Number(foe.value)};
    refreshEncounter();
  };
  partner.onchange=()=>{
    const e=current().encounter;
    if(partner.value==='') delete e.partner;
    else e.partner=Number(partner.value);
  };
  chance.oninput=()=>current().encounter.chance=chance.valueAsNumber;
  function refresh(){
    refreshEncounter();
    preview();
    for(const b of $('brushes').children) b.setAttribute('aria-pressed',b.dataset.tool===tool);
    const placement=actors(current()).length>=6?'配置は6個までです。人物・宝箱・扉を選んで編集または削除できます。':
      '空き地を押して追加し、下の「種類」で人物・宝箱・扉を選びます。';
    $('toolHint').textContent=tool==='npc'?placement:
      tool==='move'?'移動先を選んでください。':tools[tool]+'を置くマスを選んでください。';
    $('actorEdit').hidden=!npc;
    if(npc){
      $('npcName').value=npc.name;
      $('kind').value=npc.kind??'npc';
      $('npcArt').hidden=$('kind').value!=='npc';
      $('npcWalk').value=npc.walk??'';
      for(const o of $('npcWalk').options) o.disabled=!!o.value&&!canWalk(npc,npc.x,npc.y,o.value);
      $('resetNpc').disabled=!npc.pixels&&!npc.views;
      const copies=Object.values(draft.maps).flatMap(m=>actors(m)
        .filter(n=>n!==npc&&(n.pixels||n.views))
        .map(n=>new Option(m.name+' · '+n.name+' ('+n.x+', '+n.y+')',JSON.stringify({pixels:n.pixels,views:n.views}))));
      $('copyNpc').hidden=!copies.length;
      $('copyNpc').replaceChildren(new Option('絵をコピー…',''),...copies);
      $('appearance').hidden=$('kind').value==='npc';
      $('openWhen').replaceChildren(new Option('常に閉じる',''),...stateIds(draft).map(id=>new Option(stateName(id),id)));
      $('openWhen').value=npc.openWhen??'';
      const chest=npc.kind==='chest';
      $('propLabel').textContent=chest?'中身':'必要な品';
      $('propItem').replaceChildren(...(chest?[]:[new Option('不要','')]),
        ...Object.keys(draft.state.items).map(id=>new Option(stateName(id),id)));
      if(Object.hasOwn(draft.state.items,npc.openWhen)) $('propItem').value=npc.openWhen;
      $('generate').textContent=chest?'入手イベントを生成':'行き先を選んで生成';
      options($('npcScript'),scripts(),npc.script);
    }
    const m=current();
    $('exits').replaceChildren();
    for(const t of exitTiles) if(m.rows.some(r=>r.includes(t))){
      const el=document.createElement('select');
      el.setAttribute('aria-label',tools[t]);
      options(el,scripts(),exitFor(m,t));
      el.onchange=()=>{
        bindExit(m,t,el.value);
        showScript(el.value);
      };
      const link=button('出口の行き先',()=>pickTarget(t));
      link.dataset.exit=t;
      $('exits').append(button(tools[t],()=>showScript(exitFor(m,t))),el,link);
    }
  }
  function selectTool(t){
    tool=t;
    if(t!=='move') npc=null;
    refresh();
  }
  $('brushes').replaceChildren(...Object.entries(tools).map(([id,text])=>{
    const b=button(text,()=>selectTool(id));
    b.dataset.tool=id;
    return b;
  }));
  $('cells').replaceChildren(...Array.from({length:160},(_,i)=>button('',()=>attempt(()=>click(i%16,i>>4)))));
  function openMap(id){
    const ids=Object.keys(draft.maps);
    options($('editMap'),ids,id);
    $('mapCount').textContent=ids.length+' / '+maxMaps;
    $('addMap').disabled=$('copyMap').disabled=ids.length>=maxMaps;
    $('editMap').onchange();
  }
  $('addMap').onclick=()=>attempt(()=>openMap(addMap(draft)));
  $('copyMap').onclick=()=>attempt(()=>{
    openMap(addMap(draft,map));
    status.textContent='地形・人物を複製しました。イベントは元の地図と共有します。';
  });
  $('removeMap').onclick=()=>attempt(()=>{
    checkRemoval(draft,map);
    if(!confirm('「'+current().name+'」を削除しますか？')) return;
    removeMap(draft,map);
    openMap(draft.start.map);
  });
  $('editMap').onchange=()=>{
    map=$('editMap').value;
    $('mapName').value=current().name;
    npc=actors(current())[0]??null;
    tool='npc';
    refresh();
    showScript(npc?.script??scripts()[0]);
  };
  $('mapName').oninput=()=>current().name=$('mapName').value;
  $('npcWalk').onchange=()=>{
    if($('npcWalk').value) npc.walk=$('npcWalk').value;
    else delete npc.walk;
    refresh();
  };
  $('drawNpc').onclick=()=>paintNpc(draft,npc,refresh);
  $('resetNpc').onclick=()=>{delete npc.pixels;delete npc.views;refresh();};
  $('copyNpc').onchange=()=>{
    if(!$('copyNpc').value) return;
    delete npc.pixels;
    delete npc.views;
    Object.assign(npc,JSON.parse($('copyNpc').value));
    refresh();
  };
  $('kind').onchange=()=>{
    const names={npc:'村人',chest:'宝箱',door:'扉'};
    if(npc.name===names[npc.kind??'npc']) npc.name=names[$('kind').value];
    npc.kind=$('kind').value;
    if(npc.kind==='npc') delete npc.openWhen;
    else {delete npc.pixels;delete npc.views;delete npc.walk;}
    refresh();
    showScript(npc.script);
  };
  $('openWhen').onchange=()=>{
    if($('openWhen').value) npc.openWhen=$('openWhen').value;
    else delete npc.openWhen;
  };
  $('generate').onclick=()=>attempt(()=>{
    const item=$('propItem').value;
    const generate=target=>{
      generateProp(draft,npc,item,target);
      refresh();
      showScript(npc.script);
      status.textContent='イベントを生成しました。反映して試せます。';
    };
    if(npc.kind==='door') pickTarget(null,null,generate);
    else generate();
  });
  $('npcName').oninput=()=>{
    npc.name=$('npcName').value;
    preview();
    showScript(script);
  };
  $('npcScript').onchange=()=>showScript(npc.script=$('npcScript').value);
  $('moveNpc').onclick=()=>selectTool('move');
  $('deleteNpc').onclick=()=>{
    const list=editableActors();
    list.splice(list.indexOf(npc),1);
    selectTool('npc');
    showScript(script);
  };
  $('editScript').onchange=()=>showScript($('editScript').value);
  $('newScript').onclick=()=>attempt(()=>{
    showScript(addScript());
    refresh();
  });
  const history=editHistory(draft);
  const historyButtons=dialog.querySelectorAll('[data-history]');
  function updateHistory(){
    for(const b of historyButtons) b.disabled=b.dataset.history==='redo'?!history.canRedo:!history.canUndo;
  }
  function view(){
    return {map,script,tool,npc:actors(current()).indexOf(npc),story:$('story').open,
      scroll:$('commands').scrollTop};
  }
  function restore(redo){
    const saved=history.move(redo);
    if(!saved) return;
    draft=saved.draft;
    const v=saved.view;
    openMap(v.map);
    npc=actors(current())[v.npc]??null;
    tool=v.tool==='move'?'npc':v.tool;
    refresh();
    showScript(v.script);
    $('commands').scrollTop=v.scroll;
    story();
    if(v.story&&!$('story').open) $('story').showModal();
    if(!v.story&&$('story').open) $('story').close();
    status.textContent=redo?'やり直しました。':'取り消しました。';
    if(v.story) $('storyStatus').textContent=status.textContent;
    updateHistory();
  }
  for(const b of historyButtons) b.onclick=()=>restore(b.dataset.history==='redo');
  updateHistory();

  // Capture the view before a handler replaces its own controls. A single
  // click can create both an NPC and its event, or an exit and its WARP.
  const controller=new AbortController(),{signal}=controller;
  dialog.addEventListener('close',()=>controller.abort(),{once:true});
  for(const type of ['click','input','change']){
    const views=new WeakMap();
    dialog.addEventListener(type,e=>{
      if(!e.target.closest('[data-history]')) views.set(e,view());
    },{capture:true,signal});
    dialog.addEventListener(type,e=>{
      if(!views.has(e)||!dialog.open) return;
      const text=type==='input'&&e.target.matches('input,textarea');
      history.record(draft,views.get(e),view(),text?e.target:null);
      updateHistory();
    },{signal});
  }
  dialog.addEventListener('focusout',()=>history.split(),{signal});
  dialog.addEventListener('keydown',e=>{
    if(e.isComposing||e.altKey||!(e.metaKey||e.ctrlKey)||$('target').open||$('foes').open||$('paint').open||
       e.target.matches('input,textarea')) return;
    const key=e.key.toLowerCase();
    if(key!=='z'&&key!=='y') return;
    e.preventDefault();
    restore(key==='y'||e.shiftKey);
  },{signal});
  $('cancelEdit').onclick=()=>dialog.close();
  $('applyEdit').onclick=()=>attempt(()=>{
    story();
    if(!validStory()) return;
    apply(parseProject(JSON.stringify(draft)));
    dialog.close();
  });
  status.textContent='反映すると開始地点から再開します。キャンセルで現在のプレイに戻ります。';
  openMap(map);
  dialog.showModal();
}
