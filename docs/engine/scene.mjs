import {enemyPixels} from './sprites.mjs';
import {skills,spark,move,alive,recovery,selectedTarget,targetsAlly,spriteFor} from './combat.mjs';
import {layout,dialogue} from './kana.mjs';

// Presentation layer shared by both interpreters. The inspector retains the field VRAM.
export function scene(ctx,s,menu,offer,loot,report,elapsed){
  function rect(x,y,w,h,color=0){
    ctx.fillStyle=['#000','#555','#aaa','#fff'][color];
    ctx.fillRect(x,y,w,h);
  }
  function label(x,y,text,color=0){
    for(const cell of layout(text)){
      for(let i=0;i<7;i++){
        const bits=parseInt(cell.bits.slice(i*2,i*2+2),16);
        for(let j=0;j<7;j++) if(bits&(64>>j)) rect(x+cell.x-8+j,y+cell.y-112+i,1,1,color);
      }
    }
  }
  function confirmUse(prompt,yes){
    message(prompt+'\n  はい    いいえ');
    for(let i=-3;i<=3;i++) rect(yes?16:64,131+i,4-Math.abs(i),1);
  }
  if(menu){
    const {name,rows,page,total,gold}=menu;
    rect(0,0,160,144);
    rect(2,2,156,140,3);
    rect(4,4,152,21);
    label(12,13,name,3);
    if(gold!==undefined) label(148-8*(String(gold).length+1),13,gold+'G',3);
    rows.forEach(([key,value],i)=>{
      const y=35+i*16;
      const selected=menu.cursor===i;
      if(selected||i%2) rect(5,y-7,150,16,selected?0:2);
      label(12,y,key,selected?3:0);
      label(148-value.length*8,y,value,selected?3:0);
    });
    if(menu.confirm){
      confirmUse('やくそうを つかう？',menu.yes);
      return;
    }
    rect(6,125,148,1,1);
    const footer=menu.progress?menu.progress:menu.options?(menu.slot==='armor'?'ぼうぎょ ':'こうげき ')+menu.value+' / '+menu.options[menu.cursor].value:
      menu.recovered?'たいりょく '+menu.recovered+' かいふく':(page+1)+' / '+total;
    label(80-4*footer.length,131,footer);
    if(total>1) for(let i=-3;i<=3;i++){
      rect(13+Math.abs(i),134+i,4-Math.abs(i),1);
      rect(143,134+i,4-Math.abs(i),1);
    }
    return;
  }
  function message(text){dialogue((x,y,w,h,c)=>rect(x,y+100,w,Math.min(h,44-y),c),text);}
  const paid='-'+s.price+'G のこり '+s.gold+'G';
  if(offer){
    rect(0,0,160,144);
    rect(2,2,156,140,3);
    rect(4,4,152,21);
    label(12,13,offer.title,3);
    const money=s.gold+'G';
    label(148-money.length*8,13,money,3);
    const {goods}=offer;
    const index=goods.findIndex(item=>item.selected);
    const first=Math.max(0,Math.min(index-1,goods.length-3));
    if(goods.length>1) label(52,13,(index+1)+'/'+goods.length,3);
    goods.slice(first,first+3).forEach((item,i)=>{
      const y=33+16*i,price=item.price+'G';
      if(item.selected&&goods.length>1) rect(7,y-3,146,14,2);
      label(12,y,item.label);
      label(148-price.length*8,y,price);
    });
    if(offer.comparison) label(12,84,offer.comparison);
    if(s.receipt) message(['',offer.label+' をてにいれた！\n'+paid,'おかねが たりない。','もう もっている。'][s.receipt]);
    else confirmUse(offer.owned?'もう もっている。':'かいますか？',s.choice);
    return;
  }
  if(s.service){
    const inn=s.service===1;
    if(s.receipt){
      message(['',(inn?'たいりょく +'+s.restoredHp:'くすり +1')+'\n'+paid,
        'おかねが たりない。',inn?'げんき いっぱい！':'もちきれない。'][s.receipt]);
    } else {
      confirmUse((inn?'とまる？ ':'くすりを かう？ ')+s.price+'G',s.choice);
    }
    return;
  }
  if(s.chestLoot&&!s.battle&&!s.cleared&&!s.victory){
    rect(2,4,156,26);
    rect(4,6,152,22,3);
    label(25,16,loot+' をてにいれた！');
    rect(11,17,7,1); rect(14,14,1,7); rect(13,16,3,3);
    return;
  }
  if((s.victory||loot)&&!s.battle&&!s.cleared){
    // Keep the dialogue window at y=100 visible during scripted victories.
    const v=s.victory;
    const members=v?.gain===undefined?[]:[['あなた',v]];
    if(v?.ally) members.push(['なかま',v.ally]);
    const end=23+(members.length?17+16*members.length:0);
    const height=end+(loot?20:0)+4;
    rect(2,1,156,height);
    rect(4,3,152,height-4,3);
    rect(6,5,148,18);
    label(12,13,'しょうり！',3);
    if(v?.gold!==undefined){
      const gold='+'+v.gold+'G';
      label(148-8*gold.length,13,gold,3);
    }
    if(members.length){
      label(48,31,'けいけん');
      label(110,31,'れべる');
      rect(10,40,140,1,2);
      members.forEach(([name,{gain,from,to}],i)=>{
        const y=48+16*i;
        label(12,y,name);
        const amount='+'+gain;
        label(80-8*amount.length,y,amount);
        if(to>from){
          rect(96,y-5,52,15);
          label(102,y,String(from),3);
          for(let d=-3;d<=3;d++) rect(117,y+3+d,4-Math.abs(d),1,3);
          label(130,y,to+'！',3);
        }else label(118,y,String(to));
      });
    }
    if(loot){
      rect(8,end+1,144,18,2);
      label(12,end+10,'にゅうしゅ');
      label(148-loot.length*8,end+10,loot);
    }
    return;
  }
  rect(0,0,160,144,3);
  if(s.cleared){
    label(52,16,'たびのおわり');
    rect(0,75,160,25,2);
    for(let i=0;i<20;i++) rect((i*29)%160,77+i%7*3,8,1,3);
    rect(78,35,2,38);
    for(let i=0;i<28;i++){
      rect(81,38+i,i+1,1,i<24?1:0);
      rect(76-i,38+i,i,1,2);
    }
    for(let i=0;i<8;i++) rect(46+i,69+i,68-i*2,1);
    message('おめでとう！\nたいとるへ もどる');
    return;
  }
  const b=s.battle;
  function meter(y,name,value,max){
    label(9,y,name);
    rect(55,y,96,7);
    rect(56,y+1,94,5,3);
    rect(57,y+2,Math.round(92*value/max),3,1);
  }
  if(!b.partner) meter(9,b.foe.kana,b.enemy,b.foe.hp);
  function member(y,ally,hp,max,guard){
    const chosen=b.selectAlly===ally&&hp;
    const target=!recovery(b)&&targetsAlly(b)===ally&&hp;
    const poison=ally?b.allyPoison:b.poison;
    label(9,y,poison?'どく'+poison:ally?'なかま':'あなた');
    rect(36,y,48,7);
    rect(37,y+1,46,5,3);
    rect(38,y+2,Math.round(44*hp/max),3,1);
    label(89,y,!hp?'たおれた':ally&&b.allySelected?spark.kana:!ally&&b.selected?skills[b.skill].kana:b.heal===ally?'くすり':guard?'まもる':'たたかう');
    if(chosen) for(let i=-3;i<=3;i++) rect(3,y+3+i,4-Math.abs(i),1);
    if(b.partner&&b.allyMax&&hp) label(130,y,ally&&b.allySelected?'ぜんぶ':(ally?b.allyTarget:b.target)?'みぎ':'ひだり');
    else if(target) label(132,y,'まと');
  }
  member(b.allyMax?72:84,false,b.hp,b.team.hp,b.guard);
  if(b.allyMax) member(88,true,b.allyHp,b.allyMax,b.allyGuard);
  function sprite(foe,index,x,y,scale,right=false){
    const slot=right?'partnerHp':'enemy';
    const flash=elapsed<90&&report.events.some(e=>e.key===slot&&e.delta<0);
    const dots=foe.pixels??enemyPixels(spriteFor(foe,index));
    for(let i=0;i<dots.length;i++) if(dots[i]!=='0')
      rect(x+i%32*scale,y+(i>>5)*scale,scale,scale,flash?2:3-Number(dots[i]));
  }
  if(b.partner){
    function side(x,foe,index,hp,selected){
      if(!hp) return;
      if(selected||(b.selectAlly&&b.allySelected)) for(let i=-3;i<=3;i++) rect(x+2,12+i,4-Math.abs(i),1);
      label(x+10,9,foe.kana);
      label(x+73-8*String(hp).length,9,String(hp));
      rect(x+7,19,66,6);
      rect(x+8,20,64,4,3);
      rect(x+8,20,Math.ceil(64*hp/foe.hp),4,1);
      sprite(foe,index,x+8,29,2,x>0);
    }
    side(0,b.foe,b.index,b.enemy,!selectedTarget(b));
    side(80,b.partner,b.partnerIndex,b.partnerHp,selectedTarget(b));
  }else sprite(b.foe,b.index,32,24,3);
  if(report){
    const {events,actions}=report;
    const signed=n=>(n>0?'+':'')+n;
    for(const right of [false,true]){
      const slot=right?'partnerHp':'enemy';
      const changes=events.filter(e=>e.key===slot);
      if(!changes.length) continue;
      const text=changes.map(e=>signed(e.delta)).join(' ');
      const x=(b.partner?(right?120:40):80)-text.length*4;
      const y=43-Math.min(6,Math.floor(elapsed/30));
      rect(x-3,y-2,text.length*8+5,11);
      label(x,y,text,3);
    }
    function result(key,name){
      const values=events.filter(e=>e.key===key).map(e=>(e.stage==='poison'?'どく':'')+signed(e.delta));
      return values.length?name+' '+values.join(' '):'';
    }
    const title=actions.map(a=>a.kana+'！').join(' ')||'たーん '+b.turn;
    const rows=[result('hp','あなた'),result('allyHp','なかま')].filter(Boolean);
    if(rows.length===2&&rows.join('  ').length>17){
      message(rows.join('\n'));
      rect(0,52,160,18);
      label(80-title.length*4,61,title,3);
    }else message(title+'\n'+rows.join('  '));
    return;
  }
  if(!alive(b)) return message('たおれた！\nもういちど いどむ');
  const attack=(b.selectAlly?b.allySelected:b.selected)?'わざ  ':'たたかう';
  const heal=recovery(b);
  message((heal?'かいふくする！ '+heal:move(b).cue)+'\n '+attack+'  まもる'+(s.medicine?'   くすり':''));
  const guard=b.selectAlly?b.allyGuard:b.guard;
  const x=b.heal===b.selectAlly?105:guard?57:9;
  for(let i=-3;i<=3;i++) rect(x,131+i,4-Math.abs(i),1);
}
