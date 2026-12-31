// Observe committed HP changes only. No playback timers or effects enter save data.
import {skills,spark} from './combat.mjs';

export function turnReport(b,allyName){
  const before={...b},last={...b},events=[];
  const names={
    enemy:(b.partner?'左 ':'')+b.foe.name,partnerHp:'右 '+b.partner?.name,
    hp:'あなた',allyHp:allyName
  };
  const actions=[b.selected&&skills[b.skill],b.allySelected&&spark].filter(Boolean);
  function observe(stage,state){
    for(const key of Object.keys(names)){
      const delta=state[key]-last[key];
      if(delta) events.push({stage,key,delta});
      last[key]=state[key];
    }
  }
  function summary(){
    const parts=actions.map(a=>a.name);
    for(const {stage,key,delta} of events){
      const cause=stage==='poison'?'毒 ':stage==='herb'?'薬草 ':delta>0?'回復 ':'';
      parts.push(names[key]+' '+cause+(delta>0?'+':'')+delta);
    }
    return '第'+before.turn+'ターン結果 · '+(parts.join(' / ')||'HP変化なし');
  }
  return {before,events,actions,observe,summary};
}
