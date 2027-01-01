// Frame numbers start at 1 after boot. No RAM writes or save states.
export const endFrame=12879;
export const talkFrame=12960;
export function openingButtons(frame,aStart=0,button=1){
  if(frame<=180)return 0;
  if(frame<=12840)return (frame-181)%30<4?1:0;
  if(frame<=12868)return 128;
  return frame>=aStart&&frame<aStart+6?button:0;
}

export function fieldSnapshot(gb){
  const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  const map=(r[0x2a5]+256*r[0x2a6]).toString(16).toUpperCase().padStart(4,'0');
  const slots=[],offsets=[];
  const signed=value=>value<128?value:value-256;
  for(let p=0x600;p<0x700;p+=16){
    if(r[p]&128)continue;
    offsets[(p-0x600)/16]={dx:signed(r[p+1]),dy:signed(r[p+3])};
    slots.push({slot:(p-0x600)/16,x:r[p]&63,y:r[p+2]&63,type:r[p+10],event:r[p+9]});
  }
  return {map,x:(r[0x42c]+(r[0x42e]>>4))&63,y:(r[0x42d]+(r[0x42f]>>4))&63,
    moving:r[0x43d],event:r[0x442],type:r[0x443],slots,offsets};
}
