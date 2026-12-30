import assert from 'node:assert/strict';

export function collect25({ram,call,walk,at,inventory,events,transfers,battles},compareDoor=false){
  const counts=[3,2,2,2,2,2,2,2,0,0,0,0,0,1];
  const check=()=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
  ram.set(inventory(counts),0xc2d9);
  ram[0xc0a9]=38;
  ram.set([0x0a,0x4a],0xc2a5);
  ram.set([0x4b,5],0xc442);
  call(0x391d);
  at(0x4f3b,27,11);
  const rooms=[
    [1,37,26,'DDDDDDDDDRRDRDDDDDLDDDDDDDDLLUUUU',
      'LLLLLLLLLLLUURRRRRRRRRRUULLLLLLLLLLLUURRRRRRRRRRRRUULLLLLLLLLLLLLLDDDDDDLLUUUUUUUURRRRRRRRRRRRRRRRUULLLLLLLLLLLLLLUUUUUUUUUUUUUUUURURRRRRUURRRR'],
    [3,27,12,'DDDRRUUUUUUUURUUUUULULLLLDLDDDDDRRURUURU',
      'URRRRRRRRRRRRRRUUUUUUUUUUUUUUUUUULLLLDDDLDLDDDDDDLLLLLUULULULLUUUU'],
    [4,24,12,'LDDLDLLUUUUURURRUUULLLLDLDLDLDLDLDLDLDLDLDLDLDLL',
      'URRRRRRURUUUULLLLLLLLLUUUUUUUURURUUUUUUUUUUUUUUU'],
    [5,24,12,'RURURURURURURURURURURURURURRRRRRRRDRDRDRDRDRDRDRDRDRDRDRDRR',
      'ULLLLLLLUUURRRRRRRURUUUULLLLLLULUUUUUUULULUUUUUUUUUUUUU'],
    [6,28,10,'LULULULULULULULULULULULULULLLLDDDLLDLDDDDDRDDDDDDDDLDDDDDDDDDDRDDDRDDDDDDDDDDDLLU',
      'RRDDDDLLLULUUUULUUUUUUULUUURURUUUURURUURRRUUUUUUUUUUUL'],
    [7,46,17,'RRUUUUUUUUUUULUUULUUUUUUUUUURUUUUUUUULUUUUURURRRRDRDDDDDLDDDDDDDDRDDDDDDDDDDLDDDLDDDDDDDDDDDRRU',
      'UURRUUUUURRRUUUUUUUUUURRRUUUUURRRUUU'],
  ];
  for(const [i,[id,x,y,enter,approach]] of rooms.entries()){
    walk(enter);
    assert.equal(transfers.at(-1),0x57f+i);
    walk(approach);
    at(0x4f5a+18*i,x,y);
    check();
    walk('UA');
    assert.equal(events.at(-1),0x1f+i);
    assert.equal(transfers.at(-1),0x6ff);
    counts[id]++;
    check();
  }
  at(0x4f3b,30,58);
  walk('LLUUUUUUUUUUURUUURUUUUUUUUUULUUUUUUUURUUUUULULLUUUUUUUULLUUUUURUR');
  // 00:1E 直前から合計、内訳、6室の状態を独立に変更する。
  at(0x4f3b,27,6);
  if(compareDoor){
    const start=ram.slice(),before=call.save(),e=events.length,t=transfers.length;
    const restore=()=>{
      ram.set(start);call.restore(before);
      events.length=e;transfers.length=t;
    };
    assert.deepEqual([...start.slice(0xc2ff,0xc304)],[1,0x11,0x11,0,0x10]);
    const enter=open=>{
      walk('U');
      assert.deepEqual(events.slice(e),[0x1e]);
      if(open)at(0x4fc6,26,41);
      else at(0x4f3b,27,7);
    };
    for(let total=0;total<256;total++){
      restore();
      ram[0xc2d9]=total;
      enter(total>=24);
    }
    for(let mask=0;mask<64;mask++)for(const total of [23,24]){
      restore();
      for(const [i,offset] of [0,1,1,2,2,4].entries()){
        if(mask&(1<<i))ram[0xc2ff+offset]&=~(i%2?0x10:1);
      }
      const adjusted=counts.slice();
      adjusted[7]-=24-total;
      ram.set(inventory(adjusted),0xc2d9);
      enter(total===24);
    }
    restore();
  }
  walk('U');
  at(0x4fc6,26,41);
  walk('UUUUUUUUUUULLUUUUURUUULLLLLUUUUUURRDDDDRRRRU');
  at(0x4fc6,26,19);
  walk('UA');
  assert.deepEqual(battles,[0x8b]);
  assert.equal(ram[0xc2ff]&15,2);
  check();
  walk('UUU');
  at(0x4fc6,26,16);
  walk('UA');
  counts[2]++;
  check();
  at(0x4a0a,18,13);
  assert.deepEqual([ram[0xc2f8]>>4,ram[0xc304]&15],[0,0]);
  walk('D'.repeat(11));
  at(0x4a0a,39,31);
  walk('D'.repeat(14));
  at(0x4807,20,30);
  walk('LLUUULULULUUUUULUUURRURRUUUUURRRRUUURRRRRRRRRUUUR');
  at(0x4c1d,32,61);
  walk('U'.repeat(60));
  at(0x61fe,28,47);
  assert.deepEqual([ram[0xc2f8]>>4,ram[0xc304]&15],[0,0]);
  assert.deepEqual(events,[0x1f,0x20,0x21,0x22,0x23,0x24,0x1e,0x159,0x25,0x31,0x32,0x43,0x43,0x43,4]);
  assert.deepEqual(transfers,[0x54b,0x57f,0x6ff,0x580,0x6ff,0x581,0x6ff,0x582,0x6ff,
    0x583,0x6ff,0x584,0x6ff,0x57e,0x5b0,0x532,0x523,0x540,0x542]);
  check();
}

export function to501B({ram,walk,at,events,transfers}){
  const t=transfers.length,e=events.length;
  at(0x61fe,28,47);
  const gate='DDRRRRRRURURU';
  walk('RUUURURRRRRRR');
  at(0x4c51,32,2);
  walk(gate);
  at(0x61fe,41,43);
  walk('RUUUUUUUUULUUL');
  at(0x4e48,32,2);
  walk(gate);
  at(0x61fe,42,31);
  walk('RDDRRRR');
  at(0x5000,32,2);
  walk('D'.repeat(59));
  at(0x4fdf,20,12);
  assert.deepEqual([ram[0xc2f8]>>4,ram[0xc304]&15],[0,0]);
  walk('D'.repeat(13)+'RRRRRRU');
  at(0x501b,10,26);
  assert.deepEqual(events.slice(e),[0x45,0x46,4,4,0x32,0x95]);
  assert.deepEqual(transfers.slice(t),[0x565,0x566,0x579,0x57a,0x5c4,0x5c2,0x585]);
}
