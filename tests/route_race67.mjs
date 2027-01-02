import assert from 'node:assert/strict';
import {reach67} from './travel_to67.mjs';

export function raceControl(ram){
  return {
    map:()=>ram[0xc2a5]+256*ram[0xc2a6],
    position:()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255],
    entering:false,answer:0,skipDialogue:true,starts:[],
    read(a){
      // 二択は既定で「はい」。出走時の自動移動は実行する。
      if(this.entering && a===0x391d && this.map()===0x5a5e && ram[0xc443]===0xf0 && ram[0xc442]===3)
        this.starts.push(this.position());
      if(this.entering && this.skipDialogue && [0x14e3,0x4a6,0x1518,0x2d00].includes(a)) return 0xc9;
      if(this.entering && a===0x1498) return 0;
      if(this.entering && a>=0x18d5 && a<=0x18d7) return [0x3e,this.answer,0xc9][a-0x18d5];
    }
  };
}

// 門4Aを通過した直後から。入口の会話と転送を含めて照合する。
export function raceTo67({ram,call,walk,at,events,transfers,calls,battles,control,i,initialMoney,state01=0,checkInventory}){
  const {map,position}=control;
  const money=()=>ram[0xc2a2]+256*ram[0xc2a3]+65536*ram[0xc2a4];
  assert.equal(money(),initialMoney);
  control.entering=true;
  control.starts.length=0;
  at(0x61fe,23,29);
  walk('L'+'U'.repeat(10));
  at(0x594e,32,2);
  control.skipDialogue=false;
  for(let frame=0;frame<1200 && map()===0x594e;frame++){
    const y=position()[1];
    ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
    call(0x1a43);
  }
  ram[0xff89]=0;
  call(0x1a43);
  at(0x5943,20,10);
  assert.equal(ram[0xc2fd],0xa3);
  walk('DDDD'+'L'.repeat(14));
  at(0x5969,16,22);
  walk('U'.repeat(15)+'R'.repeat(7+2*i)+'UU');
  at(0x59e8,5+8*i,11);
  control.skipDialogue=true;
  walk('A');
  assert.deepEqual(events,[0x4a,4,4,0x32,0x99,0x1c2+i]);
  assert.deepEqual(transfers,[0x61c,0x621,0x61f,0x624,0x62b+3*i]);
  assert.deepEqual(control.starts,[[3,55],[4,55],[5,55],[6,55],[7,55]]);
  assert.deepEqual([ram[0xc2ff]&15,ram[0xc305]&15],[i+1,i+1]);
  assert.equal(money(),Math.max(0,initialMoney-[1000,800,600,0][i]));
  assert.equal(ram[0xc2d9],59);
  control.entering=false;
  events.length=transfers.length=0;
  function run(path){
    for(const part of path.match(/[UDLR]\d+/g)) walk(part[0].repeat(Number(part.slice(1))));
  }
  at(0x5a5e,8,55);
  run('U3R26U1R1U7L1U1L4U1L1U5R28');
  at(0x5a89,6,58);
  assert.equal(ram[0xc2d9],59+Math.max(0,1-i));
  run('U1R38U51');
  at(0x5ab7,51,56);
  assert.equal(ram[0xc2d9],59+Math.max(0,2-i));
  run('U29L1U1L1U1L2U1L2U1L2U1L2U1L2U1L33');
  at(0x5ae5,56,10);
  assert.equal(ram[0xc2d9],62-i);
  run('D2L20D5L20D3R15');
  at(0x5ae5,31,20);
  assert.equal(ram[0xc2d9],63);
  run('D36');
  at(0x5969,16,22);
  assert.deepEqual(events,[0x1c9,0x1ca,0x1cb,0x1cc,0x50]);
  assert.deepEqual(battles,[6,0x86,7,0x87].slice(i));
  assert.equal(ram[0xc2d9],63);
  assert.deepEqual([ram[0xc2fa]>>4,ram[0xc2ff]&15,ram[0xc300],ram[0xc301],ram[0xc305]&15],[11,0,0,0,0]);
  events.length=0;
  control.skipDialogue=false;
  walk('D');
  at(0x5943,6,15);
  walk('RUUUUU'+'R'.repeat(13)+'U');
  at(0x594e,32,61);

  ram[0xff89]=64;
  for(let n=0;n<1300 && position()[1]>2;n++) call(0x1a43);
  ram[0xff89]=0;
  for(let n=0;n<16;n++) call(0x1a43);
  at(0x594e,32,2);
  walk('DDRRRRRRURUR');
  at(0x594e,40,2);
  control.skipDialogue=true;
  ram[0xff89]=64;
  call(0x1a43);
  ram[0xff89]=0;
  call(0x1a43);
  assert.deepEqual(events,[0x32,4,4,0x4b]);
  assert.deepEqual(transfers,[0x625,0x61e,0x622]);
  assert.equal(ram[0xc2d9],63);
  at(0x61fe,19,22);
  const race=[[8,8,8],[9,8,7],[8,9,7],[8,8,8]][i];
  checkInventory(race,7);

  const resetTrace=()=>{calls.length=battles.length=0;};
  resetTrace();
  reach67({ram,call,walk,pos:()=>[map(),...position()],calls,battles,resetTrace,previousMember:0xe7,state01});
  checkInventory(race,8);
}
