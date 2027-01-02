// Japanese Rev 0, 00:100B / 104B. Optional RAM uses absolute CPU addresses.
import {hex} from './maps.mjs';

export function textField(command,arg,ram){
  const mode=ram?.[0xff8b];
  function member(index,base){
    if(index==null||mode==null)return;
    if(mode)return (base+index*256)&0xffff;
    const slot=index>=4?4:(ram[0xc2a0]>>(index*2))&3;
    return base+slot*32;
  }
  if(command===0x1f){
    const base=mode?0xd002:0xc200;
    if(arg<5)return {source:'パーティー順 '+(arg+1),address:member(arg,base),size:4};
    if(arg<10){
      const address=base+(arg-5)*32;
      return {source:'$'+hex(address),address,size:4};
    }
    if(arg<13){
      const ref=0xd906+2*(arg-10);
      return {source:'$'+hex(ref)+' → $D002 基準',address:member(ram?.[ref],0xd002),size:8};
    }
    return {source:'$C709 → 現在の枠',address:member(ram?.[0xc709],base),size:4};
  }
  if(command!==0x21||arg>=0x14)return null;
  let ref,source;
  if(arg<5||arg===0x10){
    ref=member(arg===0x10?ram?.[0xc709]:arg,0xc204);
    source=arg===0x10?'$C709 → 現在の枠':'パーティー順 '+(arg+1);
    source+='（$C204 基準）';
  }else if(arg<0x10){
    ref=arg<13?0xc73d+arg-5:0xd906+2*(arg-13);
    source='$'+hex(ref);
  }else{
    const page=0xd500+(arg-0x11)*256;
    ref=page+10;
    source='$'+hex(page)+' ≠ 0 のとき $'+hex(ref);
    if(ram&&!ram[page])return {source,blank:true,size:8};
  }
  return {source:source+' → 0F:6EC0 の番号表',size:8,
    address:ref==null||!ram?undefined:0x6ec0+8*ram[ref]};
}
