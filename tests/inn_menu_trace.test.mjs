import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {openingButtons, talkFrame} from '../docs/reference/opening.mjs';

const rom='w/roms/SaGa2.gb', wasm='w/build/opening_trace.wasm';
test('Rev 0 field Start with injected second name: display scratch and four choices', {
  skip:existsSync(rom)&&existsSync(wasm)?false:'Requires local ROM and sh tools/build_reference.sh --trace'
},async ()=>{
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(readFileSync(rom),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const io=memory.subarray(gb.display_mode()-0x96);
  const cursor=()=>io[0xa2]+256*io[0xa3];
  const screen=()=>[ram[0x7ca],cursor()];
  for(let f=1;f<=12150;f++)assert.ok(gb.frame(openingButtons(f)));
  const naming=memory.slice();
  let position;
  function finishName(keys,expected,letters){
    memory.set(naming);
    position=expected;
    const changes=[],copies=[];
    for(let f=12151;f<=talkFrame;f++){
      // Substitute only the fourth character's name-entry buttons.
      const index=Math.floor((f-12211)/30);
      const buttons=openingButtons(f);
      gb.begin_frame(buttons===1 ? (keys[index] ?? buttons) : buttons);
      for(let n=0;;n++){
        const before=ram[0x7d6];
        const pc=gb.step();
        if(pc<0)break;
        if(n>=100000)assert.fail('frame timeout');
        if(before!==ram[0x7d6])changes.push([gb.rom_bank(),pc,ram[0x7d6]]);
        // LD (DE),A in the block copy, including writes of the same value.
        if(pc===0x82 && gb.destination()===0xc7d6)copies.push([gb.source_address()-1,ram[0x7d6]]);
      }
    }
    assert.deepEqual(changes,[[1,0x61b0,0],[1,0x621f,1],
      ...keys.filter(k=>k!==8).map((k,i)=>[1,k===2?0x61e8:k===4?0x6208:0x621f,k===2?0:i+2])]);
    assert.deepEqual(copies.at(-1),[0xd6d1,letters]);
    assert.equal(ram[0x7d6],expected);
    assert.deepEqual([...ram.slice(0x260,0x264)],Array.from({length:4},(_,i)=>i<letters?0x8a:0xff));
    assert.deepEqual([...ram.slice(0x2a5,0x2a7)],[0x33,0x48]);
  }
  finishName([1,1,1],4,4);
  const field=memory.slice();
  const callers=[0x3a0a,0x3a1c,0x3a28,0x3a37];
  const music=[17,0x7cf0], prompt=[2,0x75d1];

  // Step through the CPU until the next input wait, including rendering and interrupts.
  function press(key){
    const copies=[],resumed=[];
    let returning=false,questions=0;
    for(let f=0;f<64;f++){
      gb.begin_frame(f<4?key:0);
      for(let n=0;;n++){
        const pc=gb.step();
        if(pc<0)break;
        if(n>=100000)assert.fail('frame timeout');
        if(pc===0x1570 && callers.includes(cursor())){
          copies.push(cursor());
          assert.deepEqual([...ram.slice(0x7d4,0x7d7)],[0xf2,0x16,position]);
          assert.deepEqual(ram.slice(0x785,0x788),ram.slice(0x7d4,0x7d7));
        }
        if(pc===0x1490 && cursor()===0xc787)questions++;
        if(pc===0x14a3)returning=true;
        if(pc===0x71d && returning){
          if(cursor()<0xc785||cursor()>0xc78e)returning=false;
          else resumed.push(cursor());
        }
      }
    }
    assert.equal(questions,copies.length);
    return {copies,resumed};
  }

  function answer(depth){
    assert.deepEqual(screen(),prompt);
    const before=memory.slice();
    for(const no of [false,true]){
      memory.set(before);
      if(no)press(128);
      const result=press(1);
      assert.deepEqual(result.resumed,no?[0xc78e]:position?[0xc788,0xc78b]:[0xc788]);
      assert.deepEqual(result.copies,callers.slice(depth+1,depth+2));
      if(depth===3)assert.deepEqual(screen(),music);
      else answer(depth+1);
    }
  }

  for(const code of [0xbc,0xe3,0xb9,0xba,0xf2]){
    memory.set(field);
    // Isolate the menu reader. No inn, inventory change or simulated input callback.
    ram.set([code===0xbc?0xab:0x32,code,0xcd,0xde],0x220);
    let result=press(8);
    if(code===0xbc||code===0xe3){
      assert.deepEqual(screen(),code===0xbc?[6,0x72d5]:[3,0x7558]);
      assert.deepEqual(result.copies,[]);
      continue;
    }
    if(code!==0xf2){
      assert.deepEqual(screen(),music);
      assert.deepEqual(result.copies,[]);
      press(2);
      assert.deepEqual(screen(),music);
      result=press(1);
    }
    assert.deepEqual(result.copies,[callers[0]]);
    answer(0);
  }

  // B backs up the cursor and Select advances it without changing the first letter.
  for(const [keys,index,count] of [
    [[2,8],0,1],[[8],1,1],[[1,8],2,2],[[1,1,8],3,3],[[4,4,4,8],4,1]
  ]){
    finishName(keys,index,count);
    ram.set([0x32,0xf2,0xcd,0xde],0x220);
    assert.deepEqual(press(8).copies,[callers[0]]);
    answer(0);
  }
});
