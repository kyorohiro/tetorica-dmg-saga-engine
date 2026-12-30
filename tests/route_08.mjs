import assert from 'node:assert/strict';

// 秘宝48個の準備後または route48 の直後に実行。門の直前 (40,2) までを担当。
export function route08({ram,call,talks=2,after48=false,chests=[]}){
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    call(0x1a43);
  }
  function walk(path){
    for(const k of path) step({U:64,D:128,L:32,R:16,A:1}[k]);
  }
  const at=(id,x,y)=>assert.deepEqual([map(),...position()],[id,x,y]);
  function run(path,wait=false){
    for(const part of path.match(/[UDLR]\d+/g)){
      for(let n=0;n<Number(part.slice(1));n++){
        walk(part[0]);
        if(wait) for(let j=0;j<96;j++) call(0x1a43);
      }
    }
  }
  const status=()=>[ram[0xc2fa]>>4,ram[0xc2d9]];
  if(!after48){
    ram.set([0xf3,5],0xc442);
    call(0x391d);
  }
  at(0x55ba,32,54);
  run('U17');
  at(0x55ba,32,10);
  step(1);
  assert.deepEqual(status(),[after48?2:1,48]);
  run('D10');
  at(0x55ba,32,47);
  run('D1L1D1L4U1L1U1L4D1L1D1L1D4');
  at(0x5671,27,29);
  walk('LUUU');
  at(0x5671,26,27);
  step(1);
  assert.deepEqual(status(),[5,48]);
  walk('DDRRR');
  const south=()=>{
    at(0x5671,29,29);
    run('D2R7D1L8D2',true);
    at(0x64fb,46,36);
  };
  south();
  run('D1L6D2');
  at(0x5751,10,5);
  run('D13');
  at(0x557e,39,41);
  run('L2D5L1D1L1D1L12U4L1U3R1U1R1U4L1U1L1U1L3U12');
  at(0x586d,3,19);
  run('D4R2D5R7U6R1U1L1U13R1U1L1U6');
  at(0x5883,1,11);
  run('U2R3D9R7D2R1U1R3U1R3U4L6U5R1U1R5U4L3U3');
  at(0x58a0,18,6);
  run('U2L10D5L1D1L3D1L1U1L2D7R1D1R2U2');
  at(0x58b6,30,6);
  run('U2L7U1L13D1L8U3');
  at(0x58cc,2,22);
  run('U2R4U9L1U7R11U1R6D17L4U2');
  at(0x58ee,2,5);
  run('U1R11D6L3D1L5D1L3U2');
  at(0x5910,2,16);
  run('U4R2U7R7D2R13D15L1D14R6U2');
  at(0x5910,29,35);
  for(const id of chests){
    assert.ok(id===4 || id===7);
    const slot=0xc2da+2*id, before=ram[slot];
    walk(id===4?'LUA':'RUA');
    assert.equal(ram[slot],before+1);
    walk(id===4?'RU':'LU');
    at(0x5910,29,35);
  }
  step(1);
  assert.deepEqual(status(),[6,48+chests.length]);
  walk('LUU');
  at(0x557e,20,19);
  run('R7D4R1D6L1D6L1D4L1D2R1D1R1D4R1D1R1D1R10U8');
  at(0x5751,10,17);
  run('U13');
  at(0x64fb,40,37);
  run('R6U2');
  at(0x5671,28,39);
  run('L1U1L6U1R6U2R1U1',true);
  at(0x55ba,32,54);
  run('L1U2L1U1L2U1L1U2L1U1L4U2L1U1L1U1');
  at(0x55ba,12,17);
  run('U6');
  at(0x55ba,12,12);
  step(1);
  at(0x55ba,10,13);
  assert.deepEqual(status(),[8,48+chests.length]);
  walk('DDRRU');
  for(let n=0;n<talks;n++) step(1);
  walk('LUUURU');
  at(0x55ba,12,12);
  step(1);
  at(0x55ba,11,14);
  const count=Math.min(57+chests.length+talks,59);
  assert.deepEqual(status(),[10,count]);
  walk('RDDDDD');
  at(0x55ba,20,44);
  run('R2D1R1D1R1D1R5D2R2D6');
  at(0x5671,28,29);
  walk('R');
  south();
  run('D1R9U6R3U2');
  at(0x559f,32,61);
  ram[0xff89]=64;
  for(let n=0;n<1300 && position()[1]>2;n++) call(0x1a43);
  ram[0xff89]=0;
  for(let n=0;n<16;n++) call(0x1a43);
  at(0x559f,32,2);
  walk('DDRRRRRRURUR');
  at(0x559f,40,2);
  assert.deepEqual(status(),[10,count]);
  assert.equal(ram[0xc2fd],0xff);
}
