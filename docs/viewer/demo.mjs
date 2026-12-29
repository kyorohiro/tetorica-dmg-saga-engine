import {inventory} from './maps.mjs';
// Original fixture for the viewer. No cartridge data, CPU code or game assets.
export function crossing() {
  const rom=new Uint8Array(0x40000);
  // Local tile patterns, encoded as four 8x8 bitplane pairs.
  const patterns=[
    (x,y)=>x===4 && y===9 || x===11 && y===3 ? 0 : 1,
    (x,y)=>y%8===2 && (x+y)%9<5 ? 1 : 2,
    (x,y)=>y%4===0 ? 0 : 1,
    (x,y)=>y===0 || y===15 || x%5===0 ? 3 : y===1 ? 1 : 0,
    (x,y)=>y>12 ? (x>5 && x<10 ? 3 : 1) :
      Math.abs(x-7)>Math.min(6,y%5+Math.floor(y/5)*2) ? 1 : y%5===4 ? 3 : x<6 ? 0 : 2
  ];
  patterns.forEach((color,i)=>{
    rom[0x1f800+i]=i;
    for(let y=0;y<16;y++) for(let x=0;x<16;x++){
      const p=0x8000+64*i+(x>>3)*16+(y>>3)*32+(y&7)*2;
      const c=color(x,y);
      rom[p]|=(c&1)<<(7-(x&7));
      rom[p+1]|=(c>>1)<<(7-(x&7));
    }
  });
  rom[0x1f001]=rom[0x1f004]=0x80;
  const ops=[];
  function rect(x,y,right,bottom,tile) {
    ops.push(0x20+(y>>2),((y&3)<<6)+x,0x40+(bottom>>2),((bottom&3)<<6)+right,tile);
  }
  rect(0,0,63,63,4);
  rect(8,10,55,53,0);
  rect(14,6,48,57,0);
  rect(4,19,59,43,0);
  for (const [x,y] of [[16,22],[20,23],[24,22],[16,37],[21,39],[39,22],[43,24],[46,25],[35,39],[40,37],[44,38]]) {
    rect(x,y,x+2,y+2,4);
    rect(x+1,y-1,x+1,y-1,4);
  }
  rect(0,31,63,33,2);
  for(let y=0;y<64;y+=4){
    const x=28+Math.round(3*Math.sin((y-24)/6));
    rect(x,y,x+6,y+3,1);
  }
  ops.push(0xa0,0x1f); // Only state 01–15 draws the bridge.
  rect(29,31,38,33,3);
  rom.set(ops,0x20000);
  // Point markers and events, using the same placement and script readers as a local file.
  const address=0x4800;
  const bank=rom.subarray(7*0x4000,8*0x4000);
  for(let i=0;i<511;i++) bank.set([0,0x48],4*i);
  bank.set([0,0,0,128,0,255, 0,15,25,32,0,129, 0,31,42,32,1,129, 255],address-0x4000);
  const [map]=inventory(bank);
  map.refs=['05:00'];
  const script=0x28000;
  rom.set([0,0x41,0,0x42,0,0x43],script);
  const kana='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんっゃゅょ';
  const encode=s=>Array.from(s,ch=>{
    const i=kana.indexOf(ch);
    if (i<0) throw Error('Unsupported demo character '+ch);
    return 0x8a+i;
  });
  rom.set([0x15,0,0,0x19,1,2,0,...encode('はしをわたれるよ'),0],script+0x100);
  rom.set([...encode('こちらへようこそ'),0],script+0x200);
  rom.set([...encode('はしをなおしているよ'),6,...encode('すこしまってね'),0],script+0x300);
  return {rom,maps:[map]};
}
