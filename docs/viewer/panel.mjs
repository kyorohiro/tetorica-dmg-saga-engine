import {soundRequest} from './sound.mjs';
import {raceMaps} from './race.mjs';
import {departureEntrance} from './party.mjs';
import {abilityRecord,apolloFC,apolloSetsFlag,defenseExamples,defenseExampleLoss,defenseLoss,defenseStep,defenseAnimation,enemyAction} from './enemies.mjs';
import {hex} from './maps.mjs';
import {clearGame,closeGame,openGame} from '../reference/app.mjs';

const $=s=>document.querySelector(s);
function element(tag,text) {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
function button(text,action) {
  const b=element('button',text);
  b.onclick=action;
  return b;
}

export function projectPanel({selectMap,current,previewScript}) {
  let project, dirty;
  const tabs=$('#tabs'), out=$('#resource');
  const id=()=>hex(current().address);
  const pathFor=folder=>folder+'/'+id()+'.json';
  const events=()=>project.files.get(pathFor('events'))??[];
  const mapWithId=key=>project.maps.find(m=>hex(m.address)===key);

  $('#openingNpc').onclick=$('#openingEvent').onclick=({currentTarget})=>{
    $('#filter').value='';
    selectMap(mapWithId('4833'));
    if(currentTarget.id==='openingEvent')show('events',null,Number(currentTarget.dataset.index));
    else show('npc');
  };

  function load(next) {
    clearGame();
    project=next;
    dirty=false;
    $('#files').hidden=tabs.hidden=$('#path').hidden=!next;
    $('aside').append($('#mapList'));
    $('#folders').replaceChildren();
    out.replaceChildren();
    if(!next) return;
    $('#fileCount').textContent=next.files.size+' files';
    const groups=new Map();
    for(const path of next.files.keys()) {
      const [folder,name]=path.split('/');
      if(!groups.has(folder)) groups.set(folder,[]);
      groups.get(folder).push(name);
    }
    for(const folder of ['maps','npc','events','battles','formations','party','enemies','abilities','sound','banks']) {
      const names=groups.get(folder);
      if(!names) continue;
      const group=document.createElement('details');
      group.dataset.folder=folder;
      group.append(element('summary',folder+'/ · '+names.length));
      if(folder==='maps') {
        group.open=true;
        group.append($('#mapList'));
      } else {
        for(const name of names) {
          const b=button(name,()=>{
            if(folder==='npc'||folder==='events'||folder==='battles') {
              $('#filter').value='';
              selectMap(mapWithId(name.split('.')[0]));
            }
            show(folder,folder+'/'+name);
          });
          b.dataset.path=folder+'/'+name;
          if(['enemies','abilities','party'].includes(folder)) b.append(' · '+next.files.get(b.dataset.path).name);
          group.append(b);
        }
      }
      $('#folders').append(group);
    }
  }

  function formationLink(n) {
    return button('編成 '+hex(n),()=>show('formations','formations/'+hex(n)+'.json'));
  }
  function linkBattle(node,n) {
    node.append(n===255 ? button('マップの抽選表 →',()=>show('battles')) : formationLink(n));
  }
  function row(...children) {
    const line=element('div','');
    line.className='fileRow';
    line.append(...children);
    out.append(line);
  }
  function linkSound(node,event) {
    const request=soundRequest(event);
    if(!request)return;
    const {kind,id}=request;
    node.append(button(kind.toUpperCase()+' $'+hex(id),()=>show('sound','sound/'+kind+'.json',id)));
  }
  function soundSources(item) {
    if(!item.refs.length)return 'イベント参照なし';
    const list=element('details','');
    list.append(element('summary','イベント参照 '+item.refs.length+' 件'));
    list.ontoggle=()=>{
      if(!list.open || list.childElementCount>1)return;
      for(const ref of item.refs){
        const e=project.files.get('events/'+ref.map+'.json')[ref.eventIndex];
        const label=hex(ref.type)+':'+hex(ref.arg)+' · 07:'+ref.map+' · '+e.source+' '+e.index+' → '+hex(ref.bank)+':'+hex(ref.commandPc);
        list.append(button(label,()=>{
          $('#filter').value='';
          selectMap(mapWithId(ref.map));
          show('events',null,ref.eventIndex,ref);
        }));
      }
    };
    return list;
  }
  function soundView(path,data,focusId) {
    const menu=project.files.get('sound/music-menu.json');
    const links=element('header','');
    for(const [label,name] of [['選曲','music-menu'],['BGM','bgm'],['SFX','sfx']]){
      const target='sound/'+name+'.json';
      const b=button(label,()=>show('sound',target));
      b.disabled=path===target;
      links.append(b);
    }
    const selector=element('details','');
    selector.append(element('summary','タイトルのサウンドテスト · B＋SELECT＋START'),
      element('p','タイトルメニューで3ボタンを同時に押して離します。上下で SFX / BGM を切り替え、左で番号を増やし、右で減らします。A で両方の番号を送信します。'),
      element('p','初期選択はセーブ識別値があると BGM、ないと SFX。日本版 Rev 0 の入力処理を CPU テストで確認。'));
    for(const [label,pc] of [['入口 · 01:68A9',0x68a9],['番号選択 · 01:6999',0x6999],
      ['SFX · C70D → FFB2 · 01:6A17',0x6a17],['BGM · C70E → FFB0 · 01:6A1A',0x6a1a]]){
      selector.append(button(label,()=>show('banks','banks/01.bin',pc-0x4000,{path})));
    }
    out.append(links,selector);
    if(data===menu){
      out.append(element('h2','選曲メニュー · '+menu.length+' 行'),
        element('p','命令 47 の選択行から、BGM の各チャンネルの開始番地を確認できます。'));
      menu.forEach(({name,value},i)=>row(button('BGM $'+hex(value),()=>show('sound','sound/bgm.json',value)),i+'　'+name));
      return;
    }
    const music=path==='sound/bgm.json';
    out.append(element('h2',(music?'BGM':'SFX')+' · '+data.length+' 件'),
      element('p',music?'曲番号 → CH 別のシーケンス開始番地。表は 0E:49F5 から CH2、CH1、CH3 の順。':
        '効果音番号 → CH 別の開始番地。CH1 表は 0E:7AC5、CH4 表は 0E:7B37。番号が違っても同じ番地を参照する場合があります。'));
    out.append(element('p','イベント参照は会話命令 19 内の種類 07 と画面演出 F0:0C・F0:12 を検索した結果です。仮入力での参照で、実際の発音や使用回数を示すものではありません。'));
    if(!music)out.append(element('p','直接要求は FFB2 に番号を書く命令の番地です。未検証はバイト列のみ一致した候補です。'));
    for(const item of data){
      const channels=music?[1,2,3]:[1,4];
      const id=element(item.id===focusId?'mark':'strong','$'+hex(item.id));
      row(id,...channels.map(ch=>{
        const pc=item['ch'+ch];
        return button('CH'+ch+' · 0E:'+hex(pc),()=>show('banks','banks/0E.bin',pc-0x4000,{path,id:item.id}));
      }),music?(menu[item.menuRow]?.name??'選曲メニュー外'):'',soundSources(item),
        ...(item.direct??[]).map(({bank,pc,label})=>button((label??'未検証')+' · '+hex(bank)+':'+hex(pc),
          ()=>show('banks','banks/'+hex(bank)+'.bin',pc%0x4000,{path,id:item.id}))));
      if(item.id===focusId)id.scrollIntoView({block:'nearest'});
    }
  }
  function battleView(data) {
    out.append(element('h2','戦闘命令への参照 · '+data.events.length+' 件'),
      element('p','命令 09 に届く仮入力を示します。実際にその位置で操作できるとは限りません。'));
    const stage=raceMaps.indexOf(current().address);
    if(stage>=0) out.append(element('p','レース初回（乗車枠1）では地形が先に起動。状態 '+hex(0x14+stage)+
      ' が 0 → 1（NPC 出現）→ 2（勝利後）に進みます。逃走不可。再挑戦は状態 1 のまま同じ戦闘に戻ります。乗車中の A は足元を調べ、徒歩での会話は戦闘に進みません。'));
    for(const call of data.events) {
      const {source,index}=events()[call.eventIndex];
      const scriptOnly=stage>=0 && source==='NPC';
      row(button(source+' '+index+' → Event',()=>show('events',null,call.eventIndex,{...call,scriptOnly})),
        ...(scriptOnly?['命令参照のみ · 乗車中は会話不可']:[]),
        assumptions(call),entranceText({...call,map:id()},index),hex(call.bank)+':'+hex(call.pc)+'　09 '+hex(call.argument),
        call.argument===255?'抽選（FF）':formationLink(call.argument));
    }
    out.append(element('h2','遭遇時の編成抽選'));
    if(!data.slots.length) return out.append(element('p','マップヘッダーに抽選行の指定なし。'));
    out.append(element('p','行 '+hex(data.row)+' · 歩行判定値 '+data.walk+' · 遭遇後に乱数の全 256 位置を試した列別の件数。'));
    data.slots.forEach(({formation,weight},i)=>row('列 '+i,formationLink(formation),weight+' / 256'));
  }
  function formationView(data) {
    out.append(button('← 07:'+id()+' の戦闘',()=>show('battles')),
      element('h2','編成 '+hex(data.id)+' · '+(data.escapeBlocked?'逃走不可':'逃走判定あり')),
      element('p','0D:'+hex(data.pc)+' · 設定 0D:'+hex(data.variant)+' · 0 体の組は戦闘開始時に詰められます。'));
    data.groups.forEach(({enemy,min,max},i)=>row('第 '+(i+1)+' 組',
      max?enemyLink(enemy):'出現なし',
      (min===max?min:min+'〜'+max)+' 体'));
    out.append(element('h2','抽選表・調査済みイベントからの参照 · '+data.maps.length));
    for(const address of data.maps) out.append(button('07:'+hex(address),()=>{
      $('#filter').value='';
      selectMap(mapWithId(hex(address)));
      show('battles');
    }));
  }
  function enemyLink(n) {
    const path='enemies/'+hex(n)+'.json';
    return button('敵 '+hex(n)+' · '+project.files.get(path).name,()=>show('enemies',path));
  }
  function fcPreview(options) {
    const panel=element('section','');
    const inputs=element('div','');
    inputs.className='fileRow';
    const result=element('p','');
    const field=(title,value,max)=>{
      const input=document.createElement('input');
      Object.assign(input,{type:'number',min:0,max,value});
      input.oninput=update;
      const label=element('label',title+' ');
      label.append(input);
      inputs.append(label);
      return input;
    };
    const seed=field('乱数位置 C0A5',0,255);
    const life=Array.from({length:5},(_,i)=>{
      const input=field('味方'+(i+1)+' HP',250,65535);
      input.min=1;
      return input;
    });
    panel.append(element('h2','FC · 行動直後の予測'),inputs,result);
    const links=element('div','5人目の加入データ　');
    links.append(memberLink(10),' → ',memberLink(11));
    panel.append(links);
    function update() {
      panel.hidden=!options.cfc0;
      if(panel.hidden) return;
      life.forEach((input,i)=>{input.disabled=!(options.party&(1<<i));});
      if([seed,...life].some(input=>!input.disabled && (!input.value || !input.validity.valid))) {
        links.hidden=true;
        result.textContent='乱数位置は 0〜255、対象の HP は 1〜65535 で指定してください。';
        return;
      }
      const hp=life.map(input=>input.disabled?0:input.valueAsNumber);
      const t=apolloFC(project.rom,hp,seed.valueAsNumber);
      const changes=hp.map((h,i)=>h?'味方'+(i+1)+'　'+h+' → '+t.remaining[i]:'').filter(Boolean);
      links.hidden=!t.protectedParty;
      result.textContent=changes.join('　／　')+'　'+(t.victory?'勝利':'敗北')+
        '（アポロン単独）　次の C0A5 $'+hex(t.seed)+
        (t.protectedParty?'　味方5 は HP 0 でも D401 は 1 のまま。戦闘 80 の確認例では勝利処理で HP 1 に戻り、復帰後の会話（0B:653B · 14 00 00）で離脱。':'');
    }
    return {panel,update};
  }
  function choices(enemy) {
    const options={party:15,turn:0,cfc0:0,groups:1};
    const hp=document.createElement('input');
    const followup=element('p','');
    let trials;
    const labels=['味方1','味方2','味方3','味方4','味方5','敵組1','敵組2','敵組3','全体指定 08','全体指定 09'];
    const name=n=>hex(n)+' · '+abilityRecord(project.rom,n).name;
    const special=enemy.id===0xfe;
    const preview=special?fcPreview(options):null;
    out.append(element('h2','行動選択 · 処理 02'),
      element('p','敵組1の先頭、状態異常なし。対象になれる枠を選択。乱数の開始位置 256 通りの集計で、実戦の確率とは異なります。'));
    const slots=labels.slice(0,5).map((text,i)=>{
      const box=document.createElement('input');
      box.type='checkbox';
      box.checked=Boolean(options.party&(1<<i));
      box.onchange=()=>{
        const next=options.party^(1<<i);
        if(!next) {box.checked=true;return;}
        options.party=next;
        refresh();
      };
      const label=element('label',text);
      label.prepend(box);
      return label;
    });
    if(enemy.abilities.some(n=>(abilityRecord(project.rom,n).bytes[0]&0x31)===1)) {
      for(let i=0;i<3;i++) {
        const box=document.createElement('input');
        box.type='checkbox';
        box.checked=box.disabled=i===0;
        box.onchange=()=>{options.groups^=1<<i;refresh();};
        const label=element('label',labels[5+i]);
        label.prepend(box);
        slots.push(label);
      }
    }
    row(...slots);
    if(special) {
      const turn=document.createElement('input');
      Object.assign(turn,{type:'number',min:0,max:255,value:0});
      turn.setAttribute('aria-label','ターン値 D848');
      turn.oninput=()=>{
        if(turn.value && turn.validity.valid) {options.turn=turn.valueAsNumber;refresh();}
      };
      turn.onchange=()=>{turn.value=options.turn;};
      const flag=document.createElement('input');
      flag.type='checkbox';
      flag.onchange=()=>{options.cfc0=Number(flag.checked);refresh();};
      const label=element('label','CFC0 = 1（優先）');
      label.prepend(flag);
      Object.assign(hp,{type:'number',min:1,max:enemy.hp,value:enemy.hp});
      hp.setAttribute('aria-label','行動時の残りHP');
      hp.oninput=refresh;
      row('専用分岐 · ターン値 D848',turn,'残りHP',hp,label);
      out.append(followup);
    }
    const summary=element('div','');
    out.append(summary);
    const seed=document.createElement('input');
    Object.assign(seed,{type:'range',min:0,max:255,value:0});
    seed.setAttribute('aria-label','乱数の開始位置');
    const result=element('output','');
    seed.oninput=()=>{
      const t=trials[seed.valueAsNumber];
      const via=special?'専用':t.first===t.slot?'枠 '+t.slot:'枠 '+t.first+' → 枠 '+t.slot;
      result.textContent='$'+hex(seed.valueAsNumber)+'　'+via+'　'+name(t.ability)+' → '+labels[t.target]+'　次の位置 $'+hex(t.seed);
    };
    function refresh() {
      trials=Array.from({length:256},(_,i)=>enemyAction(project.rom,enemy,i,options));
      if(special) {
        preview.update();
        followup.textContent=options.cfc0?'CFC0 がすでに 1 のため、今回は FC を選択。':
          !hp.value||!hp.validity.valid?'残りHPは 1〜'+enemy.hp+' を指定してください。':
          apolloSetsFlag(trials[0].ability,hp.valueAsNumber,options.turn)
            ?'行動処理 05 で CFC0 が 1 になり、次の行動選択は FC。'
            :'今回の行動では CFC0 は変化しません。';
      }
      summary.replaceChildren();
      for(const n of [...new Set(trials.map(t=>t.slot))].sort((a,b)=>a-b)) {
        const selected=trials.filter(t=>t.slot===n);
        const counts=labels.map((label,i)=>{
          const count=selected.filter(t=>t.target===i).length;
          return count?label+' × '+count:'';
        }).filter(Boolean);
        const line=element('div','');
        line.className='fileRow';
        line.append(special?'専用':'枠 '+n,name(selected[0].ability),selected.length+' / 256',counts.join('　'));
        summary.append(line);
      }
      seed.oninput();
    }
    refresh();
    row('乱数位置 C0A6',seed,result);
    if(enemy.id===0 || special) {
      const ability=special?'F8（D848 = 6、CFC0 = 0）':'86';
      out.append(element('p','処理 05 · 能力 '+ability+' で同じ味方を狙った敵2体の検証では、先に倒れると後続の攻撃は他の味方に移りません。上の集計は攻撃前の選択です。'));
    }
    if(preview) out.append(preview.panel);
  }
  function defensePreview(enemy) {
    const maxHP=enemy.hp;
    const initial={hp:maxHP,phase:0,totals:[0,0,0,0]};
    let state=initial;
    const loss=document.createElement('input');
    loss.type='number';
    loss.min=1;
    loss.max=65535;
    loss.value=1001;
    loss.setAttribute('aria-label','今回のダメージ');
    const result=element('output','');
    const apply=button('ダメージを適用',()=>{
      if(!loss.reportValidity()||!loss.value)return;
      state=defenseStep(state,loss.valueAsNumber);
      refresh();
    });
    function refresh() {
      loss.disabled=apply.disabled=Boolean(state.defeated);
      const counters=state.totals.map(n=>n+(n>1000?' ✓':'')).join(' ｜ ');
      const status=state.defeated?'撃破 · 生存数 0 · HP欄 '+state.hp
        :'HP '+state.hp+' · 最初の演出 $'+hex(defenseAnimation(state));
      result.textContent='段階 '+state.phase+' · '+status
        +'　累積 '+counters;
    }
    out.append(element('h2','メガスマッシュ · 段階 CFC0'),
      element('p','段階0では各枠の累積が1000を超えると次へ。毎回 HP が戻り、超過分は持ち越しません。4枠の後は残り HP 5000 以下で段階2。残り HP 以上のダメージでは、HP 欄が戻っても撃破扱いです。'));
    row('今回のダメージ',loss,apply,button('段階をリセット',()=>{state=initial;refresh();}));
    out.append(result);
    refresh();

    const examples=element('details','');
    examples.append(element('summary','1ターンの連続攻撃例 · 5人分'),
      element('p','各武器を5人全員に仮装備。能力値99、乱数位置0の記録です。敵の速度・防御は原本の99。上の手動入力とは独立しています。'));
    const weapon=element('select','');
    weapon.setAttribute('aria-label','連続攻撃の武器');
    for(const {id} of defenseExamples)weapon.append(element('option',abilityRecord(project.rom,id).name));
    const phase=element('select','');
    phase.setAttribute('aria-label','予約時の段階');
    phase.append(element('option','段階0 · 0枠完了'),element('option','段階1 · 4枠完了'));
    const table=element('table','');
    const header=table.createTHead().insertRow();
    for(const title of ['敵の行動順','直前のダメージ','完了枠','段階','敵 HP','最初の演出','味方の被害（1〜5人目）'])header.append(element('th',title));
    const body=table.createTBody();
    examples.append(weapon,'　予約時 ',phase,
      element('p','各行は敵が行動する順番だけを変えた別々の試行です。予約した能力はすべて FD。段階0は全員に同じ被害、1は予約した1人、2は全員に個別計算。'),table);
    function renderOrder(){
      body.replaceChildren();
      let current=phase.selectedIndex===0?initial:{hp:maxHP,phase:1,totals:Array(4).fill(1001)};
      const {id,hits}=defenseExamples[weapon.selectedIndex];
      for(let i=0;i<=hits.length;i++){
        if(i)current=defenseStep(current,hits[i-1]);
        const count=current.totals.filter(n=>n>1000).length;
        const line=body.insertRow();
        const order=i?i+'人目の後':'敵が先';
        const {loss}=defenseExampleLoss(project.rom,current,id,i);
        for(const value of [order,hits[i-1]??'—',count+'/4',current.phase,current.hp,'$'+hex(defenseAnimation(current)),loss.join(' / ')])
          line.insertCell().textContent=value;
      }
    }
    weapon.onchange=phase.onchange=renderOrder;
    renderOrder();
    const stats=element('details','');
    const action=enemyAction(project.rom,enemy,0,{party:31});
    const outcome=element('output','');
    stats.append(element('summary','段階1 · 5人目の防御とすばやさ'),
      element('p','敵が先に行動し、乱数位置は両方0から開始。予約された5人目だけを変更します。0〜255は検証用の値です。'));
    function statInput(name){
      const label=element('label',name+' ');
      const input=element('input','');
      input.type='number';
      input.min=0;
      input.max=255;
      input.value=99;
      input.required=true;
      input.oninput=renderStats;
      label.append(input);
      stats.append(label,'　');
      return input;
    }
    const defense=statInput('5人目の防御');
    const speed=statInput('5人目のすばやさ');
    function renderStats(){
      if(!speed.validity.valid||!defense.validity.valid){
        outcome.textContent='0〜255の整数を入力してください';
        return;
      }
      const {roll,threshold,missed,loss}=defenseLoss(project.rom,{phase:1},action.target,0,action.seed,
        {speed:speed.valueAsNumber,defense:defense.valueAsNumber});
      outcome.textContent=missed
        ? '外れ（'+roll+' > '+threshold+'） · 被害 0 · ダメージ乱数なし'
        : '命中（'+roll+' ≤ '+threshold+'） · 被害 '+loss[action.target]+' · ダメージ乱数1回';
    }
    stats.append(outcome);
    renderStats();
    out.append(examples,stats,defensePartyPreview(enemy));
  }
  function defensePartyPreview(enemy){
    const panel=element('details','');
    panel.append(element('summary','戦闘不能のタイミングと攻撃対象'),
      element('p','能力値99、乱数位置0から開始。5人目が倒れる時点を予約前と予約後で切り替えると、全体攻撃への影響も比較できます。'));
    const slots=Array.from({length:5},(_,i)=>{
      const label=element('label',(i+1)+'人目 ');
      const select=element('select','');
      for(const text of ['生存','予約前に倒れる','予約後に倒れる'])select.append(element('option',text));
      if(i===4)select.selectedIndex=2;
      select.onchange=render;
      label.append(select);
      panel.append(label,' ');
      return select;
    });
    const status=element('p','');
    const table=element('table','');
    const header=table.createTHead().insertRow();
    for(const text of ['段階','結果','被害（1〜5人目）','ダメージ乱数','命中乱数'])header.append(element('th',text));
    const body=table.createTBody();
    function render(){
      body.replaceChildren();
      let before=0,party=0;
      slots.forEach((slot,i)=>{
        if(slot.selectedIndex!==1)before|=1<<i;
        if(slot.selectedIndex===0)party|=1<<i;
      });
      table.hidden=!party;
      if(!party){
        status.textContent='全滅は検証対象外です。1人以上を生存にしてください。';
        return;
      }
      const action=enemyAction(project.rom,enemy,0,{party:before});
      status.textContent='予約対象は'+(action.target+1)+'人目。乱数回数は予約後のみ。— は戦闘不能。';
      for(const phase of [0,1,2]){
        const state={phase,totals:Array(4).fill(phase?1001:0)};
        const result=defenseLoss(project.rom,state,action.target,0,action.seed,{party});
        const losses=result.loss.map((n,i)=>party&(1<<i)?n:'—');
        const line=body.insertRow();
        for(const value of [phase?'段階'+phase:'段階0（0枠完了）',result.cancelled?'対象不在で中止':'実行',
          losses.join(' / '),result.damageSeed+'回',(result.hitSeed-action.seed)+'回'])line.insertCell().textContent=value;
      }
    }
    panel.append(status,table);
    render();
    return panel;
  }
  function enemyView(data) {
    out.append(element('h2','敵 '+hex(data.id)+' · '+data.name),
      element('p','基準 HP '+data.hp+'　初期 HP '+(data.hp===data.minHP?'固定':data.minHP+'〜'+data.hp+'（計算範囲）')),
      element('p','すばやさ '+data.speed+'　ぼうぎょ '+data.defense),
      element('pre','名前 0F:'+hex(data.namePC)+'　能力 0D:'+hex(data.pc)+'　'+data.bytes.map(hex).join(' ')),
      element('h2','能力枠 · 0D:'+hex(data.abilityPC)),
      element('p','表の順に表示。実際の行動順は敵の処理によって変わります。'));
    data.abilities.forEach((n,i)=>{
      const path='abilities/'+hex(n)+'.json';
      const ability=project.files.get(path);
      row('枠 '+i,button(hex(n)+' · '+ability.name,()=>show('abilities',path)),
        ability.script02Candidate?'行動候補（処理 02）':'処理 02 では選択対象外');
    });
    if(data.id===255) defensePreview(data);
    choices(data);
    out.append(element('h2','出現できる編成 · '+data.formations.length));
    for(const n of data.formations) out.append(formationLink(n));
  }
  function memberLink(state) {
    const path='party/'+hex(state)+'.json';
    return button(hex(state)+' · '+project.files.get(path).name,()=>show('party',path));
  }
  function assumptions(route) {
    const labels={battle:['戦闘復帰 C763 = 0'],choice:['はい','いいえ'],search:['不一致','一致'],creation:['作成完了']};
    const state=Object.entries(route.initial).map(([id,n])=>'状態 '+hex(Number(id))+' = '+n);
    return [...(state.length?state:['全状態 0']),...route.inputs.map((key,i)=>labels[key]?.[route.answers[i]]??(key==='C2A1'?'再戦回数':key)+' = '+route.answers[i])].join(' · ');
  }
  function entranceText(route,index) {
    const {cells,x,y,condition,slot}=departureEntrance(project.files,project.rom,route);
    const location=({x,y})=>'左'+x+'、上'+y;
    if(cells) return cells.length?'足元 · '+cells.map(location).join(' / '):'該当する地形なし';
    const {id,min,max}=condition;
    const range=min===max?min:min+'〜'+max;
    const rows=project.files.get('npc/'+route.map+'.json');
    const others=rows.filter(r=>r.x===x && r.y===y && r.number!==index);
    return location({x,y})+' · 出現条件 '+('bit' in condition?'ビット '+hex(condition.bit)+' = 0':'状態 '+hex(id)+' = '+range)+
      (slot?' · 配置枠 '+slot:' · 未配置')+
      (others.length?' · 同じ座標の候補 '+others.map(r=>'NPC '+r.number).join('、'):'');
  }
  function partyView(data) {
    out.append(element('h2','5人目 · '+data.name+'　加入時 HP '+data.hp),
      element('p','命令 38 が状態 00 の値 $'+hex(data.state)+' から ID $'+hex(data.id)+' を選択。加入時の初期値を表示しています。'),
      element('pre','名前 0F:'+hex(data.namePC)+'　能力 0D:'+hex(data.pc)),
      element('p','能力値（C28B〜C28E）　'+data.stats.join(' / ')),
      element('h2','初期装備 · 0D:'+hex(data.equipmentPC)));
    data.slots.forEach(({item,uses,countPC},i)=>{
      const path='abilities/'+hex(item)+'.json';
      const slot='枠 '+(i+1);
      if(item===255) return row(slot,'空欄');
      row(slot,button(hex(item)+' · '+project.files.get(path).name,()=>show('abilities',path)),
        uses===254?'回数 $FE':'残り '+uses+' 回','0C:'+hex(countPC));
    });
    const others=[...project.files.values()].filter(m=>m.name===data.name && m.slots && m.state!==data.state);
    if(others.length){
      out.append(element('h2','同名の加入データを比較'));
      for(const m of [data,...others].sort((a,b)=>a.state-b.state)){
        const items=m.slots.filter(s=>s.item!==255).map(s=>project.files.get('abilities/'+hex(s.item)+'.json').name);
        row(m===data?'表示中 · '+hex(m.state):memberLink(m.state),'HP '+m.hp,'種別 '+m.type,
          '能力値 '+m.stats.join(' / '),'装備 '+items.length+' 枠 · '+items.join('、'));
      }
    }
    function openRoute(route) {
      $('#filter').value='';
      selectMap(mapWithId(route.map));
      show('events',null,route.eventIndex,route);
    }
    if(data.transitions){
      out.append(element('h2','加入・離脱の流れ'),
        element('p','各イベントを個別に検証。戦闘は正常復帰を仮定し、移動や演出などを省略。状態 00 が 00 なら5人目は不在です。'));
      const who=n=>n?hex(n)+' '+project.files.get('party/'+hex(n)+'.json').name:'なし';
      const describe=s=>s.member!=null?'加入データ $'+hex(s.member):
        s.encounter!=null?'戦闘 $'+hex(s.encounter):who(s.value)+' → '+who(s.after);
      for(const route of data.transitions){
        const flow=route.timeline.map(describe).join(' · ');
        row(button('イベント '+route.event,()=>openRoute(route)),...(route.approach?[route.approach]:[]),flow);
      }
    }
    out.append(element('h2','加入・再設定の参照元 · '+data.recruitments.length),
      element('p','入口を選ぶと、下記の仮定で状態 00 の変更と命令 38 を表示します。実際の到達条件は未確認です。'));
    const address=s=>hex(s.bank)+':'+hex(s.pc);
    for(const route of data.recruitments) {
      const {source,index}=project.files.get('events/'+route.map+'.json')[route.eventIndex];
      row(button('07:'+route.map+' · '+source+' '+index+' → '+route.event,()=>openRoute(route)),
        assumptions(route),[...route.selection,route].map(address).join(' → '));
      if(route.changes.length){
        const changes=route.changes.map(c=>hex(c.id)+'番 '+c.value+' → '+c.after);
        row('会話内の進行状態（静的予測）',changes.join('、'));
      }
    }
    out.append(element('h2','離脱の参照元 · '+data.departures.length+' 配置'),
      element('p','仮の進行状態で、この仲間の在籍が解除される命令を強調します。本人専用の命令とは限りません。座標は初期配置で、徒歩での到達は別途確認が必要です。'));
    for(const route of data.departures){
      const {source,index}=project.files.get('events/'+route.map+'.json')[route.eventIndex];
      const timing=route.battle?'戦闘 $'+hex(route.battle.id)+(route.battle.beforeClear?' から復帰後':' の前'):'会話内に戦闘なし';
      row(button('離脱 07:'+route.map+' · '+source+' '+index+' → '+route.event,()=>openRoute(route)),
        entranceText(route,index),timing+' · '+address(route)+' · '+hex(data.state)+' → 00',
        (route.initial[0]===data.state?'開始時の在籍者を解除':'途中で加入した '+data.name+' を解除')+' · '+assumptions(route));
    }
    if(data.departures.some(r=>r.map==='6233')){
      const note=element('details','');
      note.append(element('summary','07:6233 · 入口から歩いた結果（原本）'),
        element('p','状態 0F = 3 で転送を直接指定。左32、上12の相手を調べた結果です。'),
        element('p','06:4E は南向き、06:BF と 06:CA は北向きで話しかけます。06:BF で状態 0D が 10 以上のときは、手前の NPC 6（01:E8）で止まります。'),
        element('div','状態 0D = 0 → NPC 3 · 00:8E'),
        element('div','状態 0D ≠ 0、11 = 1 → NPC 7 · 01:E6'),
        element('div','状態 0D = 3、11 = 0 → NPC 9 · 01:E6'),
        element('div','その他（11 = 0）→ 空きマス'),
        element('p','06:B7 からの連続試験（戦闘条件を仮入力）では、NPC 3 → 4 → 9 の順に会話。NPC 9 の会話で状態 0D が 3 → 4 に進み、その後だけ 11 が 1 になります。再配置で NPC 9 と 7 が交代し、重なりません。'),
        element('p','06:A8 で初期の状態 11 だけを変えた対照試験では、00:85 の戦闘前後で 0 → 1 → 0 なら NPC 9、1 → 2 → 1 なら NPC 7 が 01:E6 に応答します。フィールドに 1 を持ち込めば保存できます。初期値 0 で調べた会話 21 件では、20 件が会話内で 0 に戻り、01:E8 は再起動時に 0 に戻りました。'),
        element('p','戦闘 01 の敗北試験では、再戦に勝つと会話に戻り、状態 11 は 0 に戻りました。再戦しない場合も再起動時に 0 になります。'),
        element('p','06:4E で状態 0D = 0 のときは、北向きでも NPC 1 から 00:8E を起動できます。状態 0D・11 がともに 0 のとき、3 入口の徒歩探索では NPC 2 に隣接できませんでした。'));
      out.append(note);
    }
  }
  function abilityView(data) {
    out.append(element('h2','能力 '+hex(data.id)+' · '+data.name),
      element('pre','名前 0F:'+hex(data.namePC)+'　定義 0C:'+hex(data.pc)+'　'+data.bytes.map(hex).join(' ')),
      element('p','敵の行動選択処理 02 · 先頭バイトの bit 0 が '+(data.script02Candidate?'1 なので候補に含む':'0 なので次の枠へ進む')));
    if(data.id===0x4f) out.append(element('p','味方のパンチ · 2人で同じ組を狙い、先に1体を倒すと、次の人は同じ組の生き残りを攻撃します。組が全滅すると別の組には移らず、次の人の残り回数も減りません。'));
    if([1,4,8,0x0a,0x0f,0x15,0x6d,0x71].includes(data.id)) {
      out.append(element('p','味方の攻撃 · 先のパンチで指定した敵組が全滅すると、別の組には移らず、この武器の残り回数も減りません。同じ組に敵が残ると1回消費します。'));
    }
    if(data.id===0x4f) out.append(element('p','メカ（種別 03）· パンチの威力計算には常に残り85回を使い、最後の1回でも3倍になりません。例として、攻撃値21から敵のぼうぎょ6の5倍を引くと、命中してもダメージは0です。使用回数は1減ります。'));
    if([1,0x13,0x4f].includes(data.id)) out.append(element('p','最後の1回 · 攻撃直後に残り0回になり、次のターンでは選べません。戦闘終了時に装備者の種別 00・01 は空欄に、02・03 は残り0回で装備欄に残ります。'));
    if(data.id===0x7a) out.append(element('p','使用回数 FE · 攻撃しても回数を減らす処理を通らず、次のターンも選べます。勝利・逃走後も FE のままです。'));
    out.append(element('h2','この能力を持つ敵 · '+data.enemies.length));
    for(const n of data.enemies) out.append(enemyLink(n));
    if(data.members) {
      out.append(element('h2','5人目の初期装備'));
      for(const state of data.members) out.append(memberLink(state));
    }
  }

  function show(folder,path,focusIndex,replay) {
    const game=folder==='game', map=folder==='maps';
    $('#screen').hidden=!game;
    $('section').hidden=!map;
    out.hidden=game||map;
    out.replaceChildren();
    if(!game) closeGame();
    if(!project) return;
    const view=({formations:'battles',abilities:'enemies'})[folder]??folder;
    for(const b of tabs.children) b.setAttribute('aria-pressed',b.dataset.view===view);
    for(const group of $('#folders').children) group.open=group.dataset.folder===folder;
    if(folder==='party' && !path) path='party/01.json';
    if(folder==='enemies' && !path) path=[...project.files.keys()].find(p=>p.startsWith('enemies/'));
    path??=folder==='sound'?'sound/music-menu.json':pathFor(folder);
    const data=project.files.get(path);
    $('#path').textContent=game?'Game · 日本版 Rev 0':data?path:'07:'+id()+' · 参照なし';
    $('#folders .active[data-path]')?.classList.remove('active');
    const active=$('#folders [data-path="'+path+'"]');
    if(active) {
      active.classList.add('active');
      active.parentElement.scrollTop=active.offsetTop-active.parentElement.clientHeight/2;
    }
    if(game) return openGame(project);
    if(map) {
      $('#path').append(
        button('NPC · '+current().rows.length,()=>show('npc')),
        button('Event · '+events().length,()=>show('events')),
        button('Battle',()=>show('battles')));
      const selected=$('nav .active');
      if(selected) $('nav').scrollTop=selected.offsetTop-$('nav').clientHeight/2;
      return;
    }
    if(folder==='sound') return soundView(path,data,focusIndex);
    if(folder==='banks') {
      out.append(element('h2','原本 · 16 KiB'),element('p','コードとデータを含む編集前のバンク。左端はバンク内の位置です。'));
      const lines=[];
      for(let i=0;i<data.length;i+=16)
        lines.push(hex(i).padStart(4,'0')+'   '+Array.from(data.subarray(i,i+16),hex).join(' '));
      const pre=element('pre',lines.join('\n'));
      if(replay?.path){
        out.append(button(replay.id?'← Sound · $'+hex(replay.id):'← Sound',()=>show('sound',replay.path,replay.id)));
        const offset=Math.floor(focusIndex/16)*(lines[0].length+1)+7+3*(focusIndex%16);
        const text=pre.textContent;
        pre.replaceChildren(text.slice(0,offset),element('mark',text.slice(offset,offset+2)),text.slice(offset+2));
      }
      out.append(pre);
      pre.querySelector('mark')?.scrollIntoView({block:'center'});
      return;
    }
    if(folder!=='formations' && view!=='enemies')
      out.append(button('← 07:'+id()+' の地図',()=>show('maps')));
    if(folder==='formations') formationView(data);
    else if(folder==='party') partyView(data);
    else if(folder==='enemies') enemyView(data);
    else if(folder==='abilities') abilityView(data);
    else if(folder==='battles') battleView(data);
    else if(!data?.length) return out.append(element('p','このマップに該当する行はありません。'));
    else if(folder==='npc') {

      out.append(element('p','座標は 0〜63。編集はメモリ内のみ。Game の「Files から再起動」で反映します。'));
      for(const row of data) {
        const line=element('div','NPC '+row.number+'　');
        line.className='fileRow';
        for(const axis of ['x','y']) {
          const label=element('label',axis+' ');
          const field=document.createElement('input');
          Object.assign(field,{type:'number',min:0,max:63,value:row[axis]});
          field.onchange=()=>{
            if(!field.value || !field.validity.valid) {field.value=row[axis];return;}
            row[axis]=field.valueAsNumber;
            dirty=true;
            const raw=out.querySelector('details[open] pre');
            if(raw) raw.textContent=JSON.stringify(data,null,2);
            $('#status').textContent='座標変更あり · Game の再起動で反映';
          };
          label.append(field);
          line.append(label);
        }
        const index=events().findIndex(e=>e.source==='NPC'&&e.index===row.number);
        line.append(button('Event '+hex(row.type)+':'+hex(row.event)+' →',()=>show('events',null,index)));
        out.append(line);
      }
    } else {
      out.append(element('p','NPC と地形からの直接参照。選ぶと Map の仮の進行状態で命令を辿ります。実行中のゲームとは独立しています。'));
      const preview=document.createElement('article');
      const list=document.createElement('div');
      list.className='eventRows';
      for(const e of data) {
        const label=e.source+' '+e.index+'　'+hex(e.type)+':'+hex(e.number);
        const entry=e.entry;
        if(entry.kind==='script') {
          const title=label+' → '+hex(entry.bank)+':'+hex(entry.pc);
          const b=button(title,()=>{
            list.querySelector('.active')?.classList.remove('active');
            b.classList.add('active');
            preview.textContent=title+(replay?.selection?' · Party · '+assumptions(replay):replay?(replay.commandPc!=null?' · Sound · ':' · Battle · ')+assumptions(replay)+'。再選択で Map の状態を使用。':'');
            if(replay?.scriptOnly) preview.append(" 地形と共通の命令です。乗車中は NPC に話しかけられません。");
            previewScript(preview,entry,undefined,undefined,replay);
            if(replay?.selection) preview.prepend(memberLink(replay.returnState??replay.selection.at(-1).state),' ← Party　');
            replay=undefined;
          });
          list.append(b);
        } else if(e.target && mapWithId(hex(e.target))) {
          list.append(button(label+' → Map '+hex(e.target),()=>{
            $('#filter').value='';
            selectMap(mapWithId(hex(e.target)));
          }));
        } else list.append(element('div',label+(e.saved?' → 保存位置':' · 個別処理／未解決')));
      }
      out.append(list,preview);
      preview.textContent='参照先を選択してください。';
      const index=focusIndex??data.findIndex(e=>e.entry.kind==='script');
      const row=list.children[index];
      if(row) {
        list.scrollTop=row.offsetTop;
        if(data[index].entry.kind==='script') row.click();
        else {
          row.classList.add('active');
          preview.textContent=row.textContent;
        }
      }
    }
    const raw=document.createElement('details');
    raw.append(element('summary','JSON'),element('pre',''));
    raw.ontoggle=()=>{ if(raw.open) raw.lastChild.textContent=JSON.stringify(data,null,2); };
    out.append(raw);
  }
  for(const b of tabs.children) b.onclick=()=>b.dataset.view==='maps' ? selectMap(current()) : show(b.dataset.view);
  return {show,load,linkBattle,linkSound,onMap:()=>show('maps'),confirmReplace:()=>!project||(!dirty&&!$('#gameStatus').textContent)||confirm('編集とゲームの状態を破棄して開きますか？')};
}
