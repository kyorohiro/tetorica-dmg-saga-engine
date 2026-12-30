import {applyStep,dialogueBitOffset,evaluate,hex} from './maps.mjs';
import {interaction,movementOptions} from './movement.mjs';
import {drawTiles} from './terrain.mjs';
import {dialogue,dialogueBlocks} from './dialogue.mjs';

// The input is a completed, non-transfer conversation. Do not reuse answers
// when the second script asks for input, even if it has the same entry.
export function revisit(rom,map,terrain,values,bits,actor,side,steps) {
  const state=values.slice(), flags=bits.slice();
  for(const s of steps){
    applyStep(s,state,flags);
  }
  const rows=evaluate(map.rows,state,flags);
  const next=rows.find(r=>r.slot && r.x===actor.x && r.y===actor.y);
  const change={state,flags,next};
  if(!next) return {...change,kind:'absent'};
  const cells=drawTiles(terrain,state,rom);
  const move=movementOptions(rom,terrain.set,cells,rows,next)[side];
  const entry=interaction(rom,next,move,side,state[31]);
  if(entry.kind!=='script') return {...change,kind:entry.kind};
  const run=dialogue(rom,entry,state);
  const result={...change,kind:'script',...run};
  const last=run.steps.at(-1);
  // Only compare a first unanswered relic count, with no earlier choices.
  if(run.end==='counter' && last.op===0x1a){
    const alternatives=[last.threshold-1,last.threshold].map(value=>{
      const trial=dialogue(rom,entry,state,[value]);
      const index=run.steps.length-1;
      const decision=trial.steps[index];
      if(trial.end!=='finished' || decision?.pc!==last.pc || decision.bank!==last.bank ||
        decision.counter!==value || !trial.steps[index+1]) return null;
      return {value,steps:trial.steps.slice(index+1)};
    });
    if(alternatives.every(Boolean)) result.alternatives=alternatives;
  }
  if(actor.number!==next.number) return result;
  for(let i=0;i<Math.min(steps.length,run.steps.length);i++){
    const a=steps[i], b=run.steps[i];
    if(a.bank!==b.bank || a.pc!==b.pc) break;
    if(a.op===0x15 && a.pass!==b.pass) return {...result,branch:[a,b]};
  }
  return result;
}

const address=s=>hex(s.bank)+':'+hex(s.pc);
export function revisitView(actor,steps,values,bits,comparison){
  const {next,state,flags,kind,branch}=comparison;
  const panel=document.createElement('details');
  panel.className='revisit';
  const title=document.createElement('summary');
  const label=!next?'配置なし':next.number!==actor.number?'候補 '+actor.number+' → '+next.number:
    kind!=='script'?'会話入口を再確認':branch?'命令15の分岐が変化 · '+address(branch[0]):'候補 '+next.number+' のまま';
  title.textContent='同じ位置で再訪を比較 · '+label;
  panel.append(title);
  const changes=[];
  for(const [name,before,after] of [['状態',values,state],['会話Bit',bits.subarray(dialogueBitOffset),flags.subarray(dialogueBitOffset)]]){
    after.forEach((v,i)=>{ if(before[i]!==v) changes.push(name+' '+hex(i)+' '+before[i]+' → '+v); });
  }
  panel.append(changes.join('、') || '状態・Bit の差なし');
  function describe(name,row,trace,decision){
    const p=document.createElement('p');
    p.textContent=name+' · 候補 '+row.number+' · 入口 '+address(trace[0]);
    if(decision) p.append('\n状態 '+hex(decision.id)+' = '+decision.value+
      (decision.pass?' · 範囲内 → 続行':' · 範囲外 → 4バイト飛ばす'));
    for(const block of dialogueBlocks(trace)) p.append('\n'+block);
    panel.append(p);
  }
  describe('今回',actor,steps,branch?.[0]);
  if(kind==='script'){
    describe('再訪',next,comparison.steps,branch?.[1]);
    if(comparison.alternatives){
      const last=comparison.steps.at(-1);
      panel.append(address(last)+' · 命令1A · 秘宝の合計（C2D9）が不明のため、境界の前後を比較');
      for(const {value,steps:tail} of comparison.alternatives){
        const line=document.createElement('p');
        line.textContent=value+'個と仮定 → '+address(tail[0]);
        for(const block of dialogueBlocks(tail)) line.append('\n'+block);
        panel.append(line);
      }
    } else if(comparison.end!=='finished') panel.append('再訪の追跡停止 · '+address(comparison.steps.at(-1))+'（'+comparison.end+'）');
  } else {
    panel.append(({absent:'再訪時は同じ座標にNPCなし',alternate:'状態1Fによる別処理',
      unavailable:'同じ位置からの会話不可',blocked:'地形マスク不一致',up:'取得処理',special:'特殊処理'})[kind]??'通常会話を判定できません');
  }
  const note=document.createElement('small');
  note.textContent='終了時の状態・Bit だけを引き継ぎ、再入場時の初期配置で予測。再訪時の選択や戦闘結果は未指定。';
  panel.append(document.createElement('br'),note);
  return panel;
}
