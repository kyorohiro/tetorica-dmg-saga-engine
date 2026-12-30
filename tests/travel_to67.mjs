import assert from 'node:assert/strict';

// Start just beyond the 63 gate, optionally replay without the recruit as a control.
export function reach67({ram,call,walk,pos,calls,battles,resetTrace,compareSkip=false,previousMember=0,state01=0}){
  const counts=()=>[4,5,6,7].map(id=>ram[0xc2da+2*id]);
  const before=counts();
  function cross(){
    calls.length=0;
    walk('DDLDDDL');
    assert.deepEqual(pos(),[0x5b30,32,2]);
    for(let frame=0;frame<1200 && pos()[0]===0x5b30;frame++){
      const y=pos()[2];
      ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
      call(0x1a43);
    }
    ram[0xff89]=0;
    call(0x1a43);
    assert.deepEqual(pos(),[0x5b1b,16,12]);
    assert.equal(ram[0xc2fd],0xb3);
  }
  if(compareSkip){
    const saved=ram.slice(),state=call.save();
    for(const flags of [0xa3,0xaf,0xf3,0xff]){
      ram[0xc2fd]=flags;
      cross();
      const passes=(flags&15)===3?4:2;
      assert.deepEqual(calls,[0x63e,...Array(passes).fill(4),0x32,0x9a,0x63c]);
      ram.set(saved);
      call.restore(state);
    }
  }
  assert.equal(ram[0xc2fd],compareSkip?0xa3:0xff);
  const passes=compareSkip?4:2;
  cross();
  const party=()=>{
    assert.equal(ram[0xc2f6]&15,state01);
    return [ram[0xc2fa],ram[0xc2f6]&0xf0,ram[0xc284]];
  };
  assert.deepEqual(party(),[0xb0,0,previousMember]);
  walk('DDRRRRRRRRRDDDDDRRRRRRRDDDDRDDDDDDLLLLLLUU');
  walk('U'.repeat(15)+'A');
  assert.deepEqual(battles,[0x85]);
  assert.deepEqual(party(),[0xb1,0,previousMember]);
  for(const path of ['DDDDDDDDDDDDDDDD','DRRRRRUURRRRDRRRRRR','DRRDDRRRRURRRU','UUA']) walk(path);
  assert.deepEqual(party(),[0xb2,0,previousMember]);
  for(const path of [
    'DDDDD',
    'DLLLLLUULLLLL',
    'LULLLLLLLDDLLLLLLUU',
    'UUUUUUUURRRRRU',
    'UURRRRRRRUULA',
  ]) walk(path);
  assert.deepEqual(pos(),[0x5dbb,35,33]);
  assert.deepEqual(party(),[0xb3,0,previousMember]);
  for(const path of [
    'RDDDDLLLLLLLDD',
    'DLLLLLDDDDDDDD',
    'DDDDDDDRRRRRRRD',
    'DDDDDRRRRRRDDRDDDDDDDD',
    'DDDDDDDRRRDDDDDDDDDDDLLLUUUULUUR',
    'DDDDDDDDD',
    'DLLUUUUUUURRUUUUUUUUUUURUA',
  ]) walk(path);
  assert.deepEqual(pos(),[0x5d0d,14,13]);
  assert.deepEqual(party(),[0xb4,0x80,0xe8]);
  for(const path of [
    'DDDLDDDDDDDDDDLLDDDDDRRUU',
    'UUUUUUUUU',
    'LDDDRDDDDRRRUUUUUUUUUUUUULLLUUUUUU',
    'UUUUUUUUUUUULLLLLLLUUU',
    'LLLLLDLDLDDLDLLLLLLU',
    'UUUUUU',
  ]) walk(path);
  assert.deepEqual(pos(),[0x5e72,12,17]);
  assert.deepEqual(party(),[0xb8,0,0xe8]);
  walk('UA');
  assert.deepEqual(party(),[0xbb,0x80,0xe8]);
  for(const path of 'DDDDDRDDD,DLLLLLUULLLLL,LULLLLLLLDDLLLLLLUU,UUUUUUUURRRRRU,UURRRRRRRUULLUUUURRRURU,ULLUUURRD'.split(',')) walk(path);
  assert.deepEqual(calls,[0x63e,...Array(passes).fill(4),0x32,0x9a,0x63c,
    0x671,0x1da,0x672,0x67e,0x680,0x75,0x670,0x67f,0x671,0x676,0x40,0x677,0x672,
    0x669,0x101,0x66d,0x66f,0x1d8,0x692,0x66e,0x14b,0x66a,0x668,0x1d5,0x77,
    0x670,0x67f,0x671,0x676,0x678,0x67a]);
  assert.deepEqual(battles,[0x85]);
  assert.equal(ram[0xc2d9],63);
  const before05=compareSkip && ram.slice(),cpu05=compareSkip && call.save();
  for(const join of compareSkip?[false,true]:[true]){
    if(join && compareSkip){
      ram.set(before05);
      call.restore(cpu05);
    }
    resetTrace();
    assert.deepEqual(pos(),[0x5de5,38,26]);
    walk('DDLLLLLLLLLLLLLLLLLULLLLLLLLLU');
    assert.deepEqual(pos(),[0x5e72,11,14]);
    assert.deepEqual(calls,[0x41]);
    assert.deepEqual(battles,[5]);
    assert.deepEqual(party(),[0xbc,0,0xe8]);
    if(join) walk('UA');
    assert.deepEqual(party(),join?[0xbd,0x90,0xe9]:[0xbc,0,0xe8]);
    walk('DDDDDRDDD');
    walk('DLLLLLUULLLLL');
    walk('LULLLLLLLDDDDLLDLDLLLLLLLLLLLLLLLLLUUUURRRRUUUURRUUU');
    assert.deepEqual(pos(),[0x5b4b,32,43]);
    walk('UUA');
    assert.deepEqual(calls,[0x41,...(join?[0x78]:[]),0x670,0x67f,0x641,0x3c]);
    assert.deepEqual(battles,join?[5,0xdc]:[5]);
    assert.equal(ram[0xc2fb]>>4,join?1:0);
    if(!join){
      walk('UU');
      assert.deepEqual(pos(),[0x5b4b,32,42]);
    }
  }
  // Keep the recruited member and the gate battle result.
  for(const p of ["UU",'UULLLLLLLLLLLLLUUULU','UUUUUUUUUURRRRRRRRRRRDD',
    'RRRRRRRRRRUUURRRRRDDDDDDDDDDDDDDDDDLLLLLULLU','LLLLLUULLLUULLLU',
    'UUULLLUUUUUUUUUUUUURRRRRRRRRRRRUURRRRUU','UULLDDLLDLLLDDDDDDLLLLLLLUUUUUUUURUU',
    'UULLDDDDDDDLLLLLLUUUUUULLLUUU','UURRDDDDDDDRRRRRRRRRRRRUUUUUUURUU','UULLDDDDDDDLLLLLUUUUUUUUU',
  ]){
    walk(p);
  }
  assert.deepEqual(pos(),[0x5c12,20,19]);
  walk('UUUUA');
  assert.equal(ram[0xc2fb]>>4,3);
  walk('UUA');
  assert.deepEqual(pos(),[0x5c45,27,20]);
  assert.equal(ram[0xc2d9],63);
  walk('UUUUA');
  assert.deepEqual(battles,[5,0xdc,4,0x84]);
  assert.deepEqual(party(),[0xbf,0,0xe9]);
  assert.deepEqual(pos(),[0x5b1b,16,12]);
  assert.equal(ram[0xc2fb]>>4,4);
  assert.equal(ram[0xc2d9],67);
  assert.deepEqual(counts(),before.map(n=>n+1));
  walk('UUUU');
  for(let n=0;n<1100 && (pos()[2]!==5 || ram[0xc43d]);n++)call(0x1a43);
  walk('UUUDDRRRRRRURURU');
  assert.deepEqual(pos(),[0x61fe,15,31]);
  assert.equal(ram[0xc2d9],67);
  assert.deepEqual(calls,[0x41,0x78,0x670,0x67f,0x641,0x3c,0x645,0x647,0x649,0x64f,0xaa,
    0x657,0x65b,0x65f,0x663,0x665,0x1d2,0x1d3,0x1d4,0x63b,0x32,4,4,0x4c,0x63f]);
}
