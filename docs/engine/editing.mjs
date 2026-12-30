import {actors} from './field.mjs';

export function paintTile(w,map,x,y,t){
  const m=w.maps[map],rows=m.rows.map(r=>[...r]);
  const width='HL'.includes(t)?2:1, height=t==='L'?3:width;
  if(x+width>16||y+height>10||t==='L'&&(x===0||x===14)) throw Error('建物の位置を確認してください。灯台の左右には余白が必要です。');
  // Remove the entire previous building, including when painting over its corner.
  function clear(i,j,kind){
    if(rows[j]?.[i]!==kind) return;
    rows[j][i]='.';
    clear(i+1,j,kind);clear(i-1,j,kind);clear(i,j+1,kind);clear(i,j-1,kind);
  }
  for(let j=y;j<y+height;j++) for(let i=x;i<x+width;i++){
    if(!'.:f'.includes(t)&&(actors(m).some(a=>a.x===i&&a.y===j)||
        w.start.map===map&&w.start.x===i&&w.start.y===j)) throw Error('先に人物か開始地点を移動してください。');
    if('HL'.includes(rows[j][i])) clear(i,j,rows[j][i]);
  }
  for(let j=y;j<y+height;j++) for(let i=x;i<x+width;i++){
    if(width===2&&(rows[j][x-1]===t||rows[j][x+width]===t||rows[y-1]?.[i]===t||rows[y+height]?.[i]===t))
      throw Error('同じ建物の間は1マス空けてください。');
    rows[j][i]=t;
  }
  m.rows=rows.map(r=>r.join(''));
}

// Keep existing jumps attached to the same instruction across row edits.
export function spliceCommand(code,pc,insert){
  if(insert&&code.length>=64) throw Error('イベントは64命令までです。');
  if(!insert&&pc===code.length-1) throw Error('最後の END は削除できません。');
  for(const row of code) if(row[0]==='IF'||row[0]==='HAS'){
    if(insert&&row[2]>=pc) row[2]++;
    if(!insert&&row[2]>pc) row[2]--;
  }
  if(insert) code.splice(pc,0,['SAY','こんにちは。']);
  else code.splice(pc,1);
}
