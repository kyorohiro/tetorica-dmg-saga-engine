// Original pass-office example. IDs and locations are local to this demo.
import {evaluate} from './maps.mjs';

const clerk=(number,event,max=1,min=0)=>({
  number,event,x:25,y:32,imageSlot:1,condition:{id:0,min,max}
});
const maps={
  A:[clerk(1,1,0),clerk(2,2,1,1)],
  B:[clerk(3,3)]
};

export function office(mode) {
  const state=new Uint8Array(1);
  return function visit() {
    const before=state[0];
    const actor=evaluate(maps[mode],state,[]).find(row=>row.slot);
    const branch=actor.event===3 ? before : null;
    const issue=actor.event===1 || branch===0;
    if(issue) state[0]=1;
    return {before,actor:actor.number,entry:actor.event,branch,after:state[0],
      message:issue?'通行証を発行しました':'通行証を確認しました'};
  };
}

export function compareVisits(first,next) {
  if(first.actor!==next.actor) return '配置';
  if(first.entry!==next.entry) return '会話入口';
  if(first.branch!==next.branch) return '会話分岐';
  return '差なし';
}

export function showVisits(panel) {
  const mode=panel.querySelector('select');
  const list=panel.querySelector('dl');
  let visit,first,count;
  function restart(){
    visit=office(mode.value);
    first=visit();
    count=1;
    reenter();
  }
  function reenter(){
    const next=visit();
    const difference=compareVisits(first,next);
    const stages=[
      ['入場時の通行証',v=>v.before?'あり':'なし'],
      ['配置',v=>'人物 '+v.actor],
      ['会話入口',v=>'会話 '+v.entry],
      ['会話分岐',v=>v.branch===null?'':v.branch?'所持':'未所持'],
      ['状態変更',v=>v.before===v.after?'':v.before+' → '+v.after],
      ['台詞',v=>v.message]
    ];
    list.replaceChildren();
    for(const [name,a,b] of [['処理','初回',++count+'回目'],...stages.map(([name,f])=>[name,f(first),f(next)])]){
      const row=document.createElement('div');
      if(name===difference) row.className='different';
      for(const [tag,text] of [['dt',name],['dd',a],['dd',b]]){
        const el=document.createElement(tag);
        el.textContent=text;
        row.append(el);
      }
      list.append(row);
    }
    panel.querySelector('output').textContent='最初に判断が変わるのは「'+difference+'」';
  }
  mode.onchange=restart;
  panel.querySelector('#restartVisits').onclick=restart;
  panel.querySelector('#reenter').onclick=reenter;
  restart();
}
