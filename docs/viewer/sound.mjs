// Japanese Rev 0 only. Store CPU addresses, never a copy of a stream.
import {musicChoices,eventRoutes} from './dialogue.mjs';

export function indexSound(files,rom){
  const menu=musicChoices(rom);
  const word=pc=>rom[0x34000+pc]|rom[0x34000+pc+1]<<8;
  const bgm=Array.from({length:19},(_,i)=>{
    const pc=0x49f5+6*i;
    return {id:i+1,pc,refs:[],menuRow:menu.findIndex(m=>m.value===i+1),
      ch1:word(pc+2),ch2:word(pc),ch3:word(pc+4)};
  });
  const sfx=Array.from({length:(0x7b37-0x7ac5)/2},(_,i)=>({
    id:i+1,refs:[],direct:[],ch1:word(0x7ac5+2*i),ch4:word(0x7b37+2*i)
  }));
  // LD A,d8 followed by LDH ($B2),A. A byte match alone may be data.
  const verified={
    0x1c9b:'移動先 Y の上位ビット',0x2973:'全員の HP 減算',0x2b84:'戦闘編成の読込後',
    0x3d9a:'F0:0C 画面揺れ',0x3f89:'F0:12 パレット反転',
    0x5f01:'装備不可・宿代不足など',0x5f0a:'装備成功・宿泊辞退など',
    0x62e1:'宿代支払い',0x6566:'商品購入',0x34141:'逃走成功',
    0x35dce:'メガスマッシュ・演出 $19 から $1C の共通処理へ',0x3e097:'戦闘 $00・敵残数ゼロ時の画面揺れ'
  };
  for(let offset=2;offset+1<rom.length;offset++){
    if(rom[offset]!==0xe0 || rom[offset+1]!==0xb2 || rom[offset-2]!==0x3e)continue;
    const bank=offset>>14, local=offset&0x3fff;
    if(local<2 || local===0x3fff)continue;
    const item=sfx[rom[offset-1]-1];
    if(item)item.direct.push({bank,pc:bank?local+0x4000:local,label:verified[offset]??null});
  }
  files.set('sound/music-menu.json',menu);
  files.set('sound/bgm.json',bgm);
  files.set('sound/sfx.json',sfx);
  indexRequests(files,rom);
}

// Type 07 and two field effects. Zero is not an entry in either table.
export function soundRequest(event){
  if(event.type!==7 && !(event.type===0xf0 && event.effect))return;
  const [address,id]=event.writes[0];
  if(address===0xffb0 && id>=1 && id<=19)return {kind:'bgm',id};
  if(address===0xffb2 && id>=1 && id<=57)return {kind:'sfx',id};
}

function indexRequests(files,rom){
  for(const [path,events] of files){
    if(!path.startsWith('events/'))continue;
    const map=path.slice(7,-5);
    events.forEach(({entry},eventIndex)=>{
      if(entry.kind!=='script')return;
      const seen=new Set();
      for(const {steps,initial,answers,inputs} of eventRoutes(rom,entry,{battleIndex:true})){
        for(const {bank,pc,events:commands} of steps){
          for(const command of commands??[]){
            const request=soundRequest(command);
            if(!request)continue;
            const key=bank+':'+command.pc;
            if(seen.has(key))continue;
            seen.add(key);
            const sound=files.get('sound/'+request.kind+'.json')[request.id-1];
            sound.refs.push({map,eventIndex,bank,pc,commandPc:command.pc,type:command.type,arg:command.arg,initial,answers,inputs});
          }
        }
      }
    });
  }
}
