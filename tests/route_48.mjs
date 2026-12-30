import assert from 'node:assert/strict';

// 初期状態08=0、秘宝42個。06:19 から 05:F3 までを接続する。
export function route48({ram,call,checkLocks=false,after42=false,itemSlot=0,checkSearch=false}){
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
    for(const k of path) step({U:64,D:128,L:32,R:16}[k]);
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
  function chest(number){
    const before=ram[0xc2d9],slot=0xc2da+number*2,amount=ram[slot];
    step(1);
    assert.equal(ram[0xc2d9],before+1);
    assert.equal(ram[slot],amount+1);
  }
  if(!after42){
    ram.set([0x19,6],0xc442);
    call(0x391d);
  }
  at(0x64fb,58,30);
  if(checkLocks){
    // 状態08=0で南下を試し、同じ初期状態から本経路を続ける。
    const memory=ram.slice(),cpu=call.save();
    run('L3D7L15D15');
    at(0x5751,10,9);
    ram.set(memory);
    call.restore(cpu);
  }
  run('L3D7L9U2');
  at(0x5671,28,39);
  run('L1U1L6U1R6U2R1U1',true);
  at(0x55ba,32,54);
  run('U17');
  at(0x55ba,32,10);
  step(1);
  assert.deepEqual(status(),[1,42]);
  run('D11L1D7');
  at(0x5671,28,29);
  walk('R');
  run('D2R7D1L8D2',true);
  at(0x64fb,46,36);
  run('D1L6D15');
  at(0x557e,39,41);
  if(checkLocks){
    const memory=ram.slice(),cpu=call.save();
    run('D4L1D1L2D1L1D1L6U1L1U1L1U6R1U1R1U1R6U15R14U1');
    at(0x557e,49,23);
    ram.set(memory);
    call.restore(cpu);
  }
  run('L2D5L1D1L1D1L7U2L1U6R1U5');
  at(0x576d,11,33);
  run('R1U11');
  at(0x576d,12,23);
  step(1);
  assert.deepEqual(status(),[2,42]);
  run('L1D11');
  at(0x557e,28,36);
  run('R7U13R14U1');
  at(0x57b1,2,2);
  run('D3R1D2R6D3R7D1R2U2R4D5L4D3');
  at(0x57c4,13,2);
  run('D1L12D9R5U3R5U1');
  at(0x5822,26,9);
  run('U6');
  at(0x5822,26,4);
  step(1);
  assert.equal(ram[0xc2b9+2*itemSlot],0x79);
  run('D8');
  at(0x57c4,11,9);
  run('L5D3R7D3');
  at(0x57db,2,2);
  if(checkLocks){
    const memory=ram.slice(),cpu=call.save();
    // 先頭が空でも検索が続くか、番号と残り回数を別々に検査する。
    if(checkSearch){
      assert.equal(memory[0xc2f6]>>4,0);
      function probe(address,uses,pass,guest=false){
        ram.fill(0xff,0xc2b9,0xc2d9);
        if(guest)ram[0xc2f6]|=0x10;
        ram.set([0x79,uses],address);
        run('D1R8D2R13U2R1U1');
        if(pass)at(0x5834,53,5);
        else at(0x57db,24,3);
        ram.set(memory);
        call.restore(cpu);
      }
      for(let slot=0;slot<16;slot++){
        for(const uses of [0,0xfe])probe(0xc2b9+slot*2,uses,true);
      }
      for(let member=0;member<5;member++){
        for(let slot=0;slot<8;slot++){
          const address=0xc20f+member*32+slot*2;
          probe(address,0,member<4);
          if(member===4)probe(address,0,true,true);
        }
      }
    }
    ram[0xc2b9+2*itemSlot]=0xff;
    run('D1R8D2R13U2R1U1');
    at(0x57db,24,3);
    ram.set(memory);
    call.restore(cpu);
  }
  run('D1R8D2R13U2R1U1');
  at(0x5834,53,5);
  run('U1L4');
  chest(1);
  walk('UL');
  chest(0);
  run('R7');
  chest(2);
  run('L3D5');
  at(0x57db,24,3);
  run('L1D2R6U2R8D5');
  at(0x57f4,2,2);
  run('D3R1D1R7D2R3U3');
  at(0x5834,58,23);
  run('U1L7U3');
  chest(5);
  walk('LLU');
  chest(3);
  walk('RD');
  chest(6);
  assert.deepEqual(status(),[2,48]);
  run('R3D2R5D4');
  at(0x57f4,13,6);
  run('D2L4D12R4D1L4D5');
  at(0x5809,10,2);
  run('D4L5D4R17U7L8U1');
  at(0x5648,46,39);
  run('L2D3');
  at(0x55ba,44,44);
  run('L1D1L1D3R1D1R1D4');
  at(0x5671,29,29);
  walk('LU');
  at(0x55ba,32,54);
  assert.deepEqual(status(),[2,48]);
  assert.equal(ram[0xc2b9+2*itemSlot],0x79);
}
