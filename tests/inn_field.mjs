import assert from 'node:assert/strict';
import {bootSP} from './sm83_stack.mjs';

export function checkInnField(createCpu,rom,member,slot,item){
  for(const remove of [false,true])for(const stay of [false,true]){
    run(createCpu,rom,member,slot,item,remove,stay);
  }
}

function run(createCpu,rom,member,slot,item,remove,stay){
  const r=new Uint8Array(65536);
  // Cursor actions at 00:01A7, after key filtering. Cancel at the bag for controls.
  const keys=[16,16,1,1,...Array(slot).fill(16),1,remove?1:2,2,2,2,stay?1:2];
  const field=[8,0,16]; // Start, release, face the counter
  const name=[0xab,0xbc,0xcd,0xde];
  const count=rom[0x33e80+item];
  const gear=0xc20f+2*slot;
  function checkTransfer(){
    assert.deepEqual([...r.slice(gear,gear+2)],remove?[255,255]:[item,count]);
    assert.deepEqual([...r.slice(0xc2b9,0xc2bb)],remove?[item,count]:[255,255]);
  }
  // Skip display, waits and ancillary field routines as in travel_menu_sp.
  const skip=new Set([0x550,0xca,0x10,0x18,0xa4,0x1ad,0x1f23,0x2f7f,0x1a97,0x3e5b,
    0x2ece,0x1f55,0x20c8,0x3e4c,0x21ea,0x1ec2,0x29e2,0x68f,0x728,0x731,0x754,
    0xe06,0x1045,0x191b,0x2d00,0x14ee,0xe75]);
  const path=[];
  const end=Error('inn');
  const call=createCpu(a=>{
    if(a>=0xe000 && a<0xfe00)a-=0x2000;
    const bank=r[0x2100];
    if(a===0x4003 && bank===14)return 0xc9;
    if(bank===1){
      if(a===0x500f){
        // Simulate loading a party already beside the inn. No later party injection.
        r.set(member,0xc200);
        r.set(name,0xc220);
        r[0xc2a0]=0xe4;
        r.fill(255,0xc2b9,0xc2d9);
        r.set([10,0,0,0x40,0x49,42,11],0xc2a2);
        r.set([90,0,100,0],0xc207);
        r[0xff44]=0x90;
        return 0x37;
      }
      if([0x5010,0x5e77,0x5eb1,0x5f2b].includes(a))return 0xc9;
      if([0x5471,0x5685,0x628a,0x62fb,0x62e6].includes(a) && call.save().pc===a){
        path.push(a);
        if(a===0x5685)assert.deepEqual([r[0xc709],r[0xc350],r[0xc34e]],[0,slot,0]);
        if(a===0x628a){
          assert.deepEqual([r[0xc443],r[0xc442]],[4,255]);
          checkTransfer();
          assert.deepEqual([...r.slice(0xc220,0xc224)],name);
        }
        if(a===0x62e6 || a===0x62fb)throw end;
      }
    }
    if(a===0x1a43 && call.save().pc===a){
      assert.ok(field.length);
      if(path.length)checkTransfer();
      r[0xff89]=field.shift();
    }
    if(skip.has(a))return 0xc9;
    if(a===0x1a7)return 0x3e;
    if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
    if(a===0x1a9)return 0xc9;
    return a>=0x8000?r[a]:rom[a<0x4000?a:(bank-1)*0x4000+a];
  },(a,v)=>{
    if(a>=0xe000 && a<0xfe00)a-=0x2000;
    r[a]=v;
  },bootSP,0,0);
  assert.throws(()=>call(0x200),e=>e===end);
  assert.deepEqual(path,[0x5471,...(remove?[0x5685]:[]),0x628a,stay?0x62e6:0x62fb]);
  assert.equal(field.length+keys.length,0);
  assert.deepEqual([r[0xc2a2],r[0xc207]],stay?[0,100]:[10,90]);
  checkTransfer();
  if(remove && stay)name[0]=count;
  assert.deepEqual([...r.slice(0xc220,0xc224)],name);
}
