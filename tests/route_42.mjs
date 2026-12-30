import assert from 'node:assert/strict';

// 05:E8から開始。39個の場合は01:74の取得で42個に届く。
export function route42({ram,call,events,battles,transfers,inventory,initialCounts,bag=new Uint8Array(32).fill(255),after40=false,collect=false}){
  const start=ram[0xc2d9];
  assert.ok(start===39 || start===40);
  const counts=initialCounts?.slice() ?? [start===40?5:4,5,5,5,5,4,5,4,0,0,1,0,0,1];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const y=()=>(ram[0xc42d]+4)&255;
  const at=(id,x,row)=>assert.deepEqual([map(),ram[0xc42c]+5,y()],[id,x,row]);
  function walk(path){
    for(const part of path.match(/[UDLR]\d+/g)){
      for(let n=0;n<Number(part.slice(1));n++){
        ram[0xff89]={U:64,D:128,L:32,R:16}[part[0]];
        call(0x1a43);
        ram[0xff89]=0;
        for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
        call(0x1a43);
      }
    }
  }
  function south(id){
    at(id,32,2);
    for(let frame=0;frame<1200 && map()===id;frame++){
      ram[0xff89]=(y()>=7 && y()<=58)||y()===63?0:128;
      call(0x1a43);
    }
  }
  function gate(id){
    at(id,32,2);
    walk('D2R6U1R1U1R1');
    at(id,40,2);
    walk('U1');
  }
  if(!after40){
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([0xe8,5],0xc442);
    call(0x391d);
    gate(0x5321);
  }
  at(0x61fe,32,20);
  walk('L4');
  south(0x5533);
  at(0x54fe,27,14);
  assert.equal(ram[0xc2fd],0x73);
  walk('L10U4');
  at(0x54fe,17,10);
  assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
  walk('U1');
  at(0x51de,17,16);
  assert.equal(ram[0xc2fd],0x83);

  assert.deepEqual(battles,[0x88]);

  counts[5]++;
  counts[7]++;
  assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));

  if(collect){
    assert.deepEqual([start,ram[0xc2f8]>>4,ram[0xc2f9]&15],[39,7,6]);
    walk('U3');
    at(0x51de,17,14);
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    assert.equal(events.at(-1),0x174);
    assert.equal(ram[0xc2f9]&15,7);
    counts[6]++;
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    walk('D2');
    at(0x51de,17,16);
  }
  walk('D2');
  at(0x5150,15,10);
  walk('D1L5D4R5D7L1D13');
  at(0x4fdf,36,19);
  walk('D1L3U1L2U1L1U1L1U1L2U2L1U2L1U1L1U1L4');
  at(0x5000,32,61);
  walk('U57');
  gate(0x5000);
  at(0x61fe,48,30);
  walk('L1U6L1U2L10D1L5');
  gate(0x5321);
  at(0x61fe,32,20);
  walk('L4');
  gate(0x5533);
  assert.deepEqual(events,[0x48,4,4,0x32,0x97,9,...(collect?[0x174]:[]),0x32,4,4,0x47,0x48,0x49].slice(after40?1:0));
  const route=[0x5e9,0x5ef,0x5ed,0x6d2,0x5a2,0x5c1,0x5c5,0x5e8,0x5e9,0x5ef].slice(after40?1:0);
  if(start===39 && !collect){
    at(0x5533,40,2);
  }else{
    at(0x61fe,26,22);
    walk('D4L1');
    south(0x559f);
    at(0x64fb,58,30);
    route.push(0x5f0,0x61b,0x619);
    assert.deepEqual(events.slice(-4),[4,4,0x32,0x98]);
    assert.deepEqual([ram[0xc2fd],ram[0xc2fa]>>4],[0x93,0]);
  }
  assert.deepEqual(transfers,route);
  assert.deepEqual(ram.slice(0xc2b9,0xc2d9),bag);
  assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
}
