import assert from 'node:assert/strict';
import {bootSP} from './sm83_stack.mjs';
export function checkInnField(createCpu,rom,member,slot,item){
  for(const remove of [false,true])for(const stay of [false,true]){
    run(createCpu,rom,member,slot,item,remove,stay);
  }
}
export function surveyNames(createCpu,rom,member,slot,codes){
  const totals={};
  for(const code of codes){
    const result=run(createCpu,rom,member,slot,0,true,true,code);
    totals[result]=(totals[result]??0)+1;
    if(code===0xbc)assert.equal(result,'ret');
    if(code===0x8a)assert.equal(result,'cursor');
    if(code===0x78)assert.equal(result,'cursor changed');
  }
  // Replay only the four capped runs with raw key transitions at FF89.
  for(const code of [0xb9,0xba,0xf2,0x92]){
    for(let answerMask=0;answerMask<(code===0x92?1:16);answerMask++){
      run(createCpu,rom,member,slot,0,true,true,code,answerMask);
    }
  }
  for(const distinct of [false,true])for(let row=0;row<3;row++){
    run(createCpu,rom,member,slot,0,true,true,0xe3,undefined,{row,distinct});
  }
  assert.deepEqual(totals,{ret:105,'ret changed':33,cursor:22,'cursor changed':1,wait:2,'rst changed':1});
}
function run(createCpu,rom,member,slot,item,remove,stay,second,answerMask,relic){
  const r=new Uint8Array(65536);
  // Cursor actions at 00:01A7, after key filtering. Cancel at the bag for controls.
  const keys=[16,16,1,1,...Array(slot).fill(16),1,remove?1:2,2,2,2,stay?1:2,1,2];
  const field=[8,0,16,0,8]; // Start, release, face the counter
  const name=[0xab,second??0xbc,0xcd,0xde];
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
  const changed=remove && stay;
  const broken=changed && item===0;
  const word=a=>r[a]+256*r[a+1];
  const writes=[],events=[];
  let capture=false;
  const path=[];
  const altered=()=>r[0xc2a2]!==0 || r[0xc207]!==100 || r[0xc220]!==count;
  const music=[0x58,0x59,0x78,0x9b,0xae,0xaf,0xb9,0xba,0xe5,0xe6,0xe7].includes(second);
  const choices=music?17:second===0xe3?3:0;
  let requests=0,firstChanged;
  const returns=[];
  const row=relic?.row??0;
  const fields=[],afterSelection=[];
  let waits=0,rsts=0,heldPolls=0;
  const releases=[],answers=[];
  // Low bit first, 0 = Yes, 1 = No. Cancel once before the first answer.
  const decisions=Array.from({length:4},(_,i)=>(answerMask>>i)&1);
  const confirm=[2,...decisions.flatMap(no=>no?[16,1]:[1])];
  const callers=[],resumed=[],copies=[],savedBy=[];
  const end=Error('inn');
  const call=createCpu(a=>{
    if(a>=0xe000 && a<0xfe00)a-=0x2000;
    const bank=r[0x2100];
    if(capture && a===0xffff && call.save().pc===a)throw end;
    if(a===0x4003 && bank===14)return 0xc9;
    if(bank===1){
      if(a===0x500f){
        // Simulate loading a party already beside the inn. No later party injection.
        r.set(member,0xc200);
        for(const addr of [0xc200,0xc240,0xc260])r.fill(0x8a,addr,addr+4);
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

      }
    }
    if(a===0x1a43 && call.save().pc===a){
      if(!field.length){
        assert.equal(call.save().sp,bootSP);
        events.push('field');
        throw end;
      }
      if(path.length)checkTransfer();
      r[0xff89]=field.shift();
    }
    if(!field.length && a===0x1570 && word(0xc781)===0xc837 && !capture){
      assert.deepEqual([...r.slice(0xc785,0xc789)],[changed?count:name[0],...name.slice(1)]);
      capture=true;
    }
    if(capture){
      if(relic){
        if(a===0xfbd && call.save().pc===a && relic.distinct){
          // Distinguish rows and check that 1D ignores the high nibble.
          r.set([1,2,3],0xc7eb);
          r[0xc2dc]=0x47;
          r[0xc2de]=0x55;
          r[0xc2e0]=0x62;
        }
        if(a===0x1570 && call.save().pc===a && word(0xffa2)>=0x7542 && word(0xffa2)<=0x7557){
          const i=fields.length>>1;
          const id=relic.distinct?i+1:0;
          const start=0x3ee40+8*id;
          if(fields.length%2)assert.deepEqual([...r.slice(0xc785,0xc787)],[0x80+[0,7,5,2][id],0]);
          else assert.deepEqual([...r.slice(0xc785,0xc78d)],[...rom.slice(start,start+8)]);
          fields.push(word(0xffa2));
        }
        if(returns.length===2 && requests<3+row){
          if(a===0xff8c)afterSelection.push('read');
          if(a===0x1518 && call.save().pc===a)afterSelection.push(r[0xff8c]);
          if(a===0x71d && call.save().pc===a && afterSelection.length<4)afterSelection.push(word(0xffa2));
        }
      }
      if(answerMask!==undefined && second!==0x92){
        if(a===0xc7d4 && call.save().pc===0x159d){
          assert.deepEqual(savedBy,[0x16a0,0x16a6]);
          assert.equal(word(a),0x16f2);
          copies.push(word(0xffa2));
        }
        if(a===0x1490 && call.save().pc===a){
          const {sp}=call.save();
          assert.deepEqual([word(sp),word(sp+2),word(0xffa2)],[0xc1c,0x1588,0xc787]);
          assert.deepEqual([...r.slice(0xc785,0xc788)],[0xf2,0x16,0]);
          callers.push(word(sp+8));
        }
        if(a===0x71d && callers.length>resumed.length && answers.length>callers.length && call.save().pc===a){
          assert.equal(call.save().registers[7],0);
          resumed.push(word(0xffa2));
        }
        if(a===0xfc7 && answers.length===5 && call.save().pc===a){
          assert.equal(word(0xffa2),0x3a52);
          events.push('music');
        }
      }
      if(second!==undefined && a===0x4aa && call.save().pc===a){
        if(answerMask===undefined){
          heldPolls++;
          assert.equal(r[0xff89],8);
        }else{
          releases.push([word(call.save().sp+2),r[0xff89]]);
          r[0xff89]=0;
        }
      }
      if(answerMask!==undefined && second===0x92 && a===0xcc8 && call.save().pc===a){
        assert.equal(r[0xff89],0);
        r[0xff89]=1;
      }
      if(answerMask!==undefined && a===0x149c && call.save().pc===a)answers.push(r[0xff8c]);
      if(second!==undefined && requests && (a===0xfc1 || a===0xfd0) && call.save().pc===a){
        assert.equal(a,music?0xfd0:0xfc1);
        returns.push(r[0xff8c]);
      }
      // Bound repeated paths under the synthetic clock. Never infer a hardware hang.
      if(second!==undefined && (a===0x1a7 || a===0x68f || a===0x38) && call.save().pc===a){
        if(a===0x1a7){
          assert.equal(word(call.save().sp),0x505f);
          if(answerMask!==undefined && second===0x92){
            assert.deepEqual([word(call.save().sp+16),r[0xc7ca]],[0xfc1,0]);
            events.push('empty');
            throw end;
          }
          if(answerMask!==undefined && requests===(music?2:0)){
            const screen=[word(call.save().sp+16),r[0xc7ca],word(0xffa2)];
            if(!confirm.length){
              assert.deepEqual(screen,[0xfd0,17,0x7cf0]);
              events.push('song-list');
              throw end;
            }
            assert.deepEqual(screen,[0x149c,2,0x75d1]);
            assert.equal(r[0xff9b],confirm[0]===1?decisions[callers.length-1]:0);
            if(!keys.length)keys.push(confirm[0]);
            assert.deepEqual(keys,[confirm.shift()]);
          }else{
            requests++;
            if(requests===1){
              firstChanged=altered();
              assert.deepEqual(keys,[2]); // B, then A on the repeated prompt
              keys.push(...Array(row).fill(16),1);
            }
            if(requests<=2+row || music){
              assert.equal(word(call.save().sp+16),music?0xfd0:0xfc1);
              assert.deepEqual([r[0xc7ca],r[0xff9b]],[choices,relic?Math.max(0,requests-2):0]);
              if(relic){
                assert.equal(word(0xffa2),0x7558);
                assert.deepEqual([...r.slice(0xc380,0xc386)],[31,30,33,30,35,30]);
              }
              if(choices)assert.equal(word(0xc380),music?0x050e:0x1e1f);
            }
            if(requests===3+row){
              if(music){events.push('cursor');throw end;}
              assert.deepEqual([word(call.save().sp+14),r[0xc7ca]],[0x549d,6]);
              keys.push(2); // Close the regular Start menu.
            }
          }
        }
        if(a===0x68f && ++waits===512){
          assert.ok(heldPolls>1);
          assert.equal(word(call.save().sp),0x4aa);
          events.push('wait');
          throw end;
        }
        if(a===0x38 && ++rsts===16){events.push('rst');throw end;}
      }
      if(word(0xffa2)===0xc787 && (a===0x1330 || a===0xfb7)){
        assert.equal(call.save().registers[7],name[1]);
        events.push(a);
      }
      if(a===0x1b9 && bank===1)events.push('input');
      if(a===0x71 && call.save().sp===0xcecd && word(0xcecd)===0xffff)events.push('ret');
    }
    // Release the field direction during the inn's wait for key-up.
    if(a===0x49f && call.save().pc===a)r[0xff89]=0;
    // Run the complete text interpreter on the second Start.
    if(skip.has(a) && (field.length || [0x10,0x18,0xa4,0x1ad].includes(a)))return 0xc9;
    if(a===0x1a7)return 0x3e;
    if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
    if(a===0x1a9)return 0xc9;
    return a>=0x8000?r[a]:rom[a<0x4000?a:(bank-1)*0x4000+a];
  },(a,v)=>{
    if(a>=0xe000 && a<0xfe00)a-=0x2000;
    if(capture && a===0xcecd && call.save().sp===a && call.save().pc===0x6e){
      assert.equal(word(a),0x0a62);
      assert.equal(v,255);
      events.push('overwrite');
    }
    if(capture && a===0xc837+writes.length && writes.length<4)writes.push(v);
    if(answerMask!==undefined && (a===0xc7d4 || a===0xc7d5)){
      savedBy[a-0xc7d4]=call.save().pc;
      if(savedBy[a-0xc7d4]!==0x77)assert.equal(v,r[0xc707+(a-0xc7d4)]);
    }
    r[a]=v;
  },bootSP,0,0);
  assert.throws(()=>call(0x200),e=>e===end);
  assert.ok(capture);
  if(answerMask!==undefined){
    assert.deepEqual(returns,music?[255,0]:[]);
    if(second===0x92){
      assert.deepEqual(releases,[[0xcc5,8],[0x898,1]]);
      assert.deepEqual(events,[0xfb7,'empty']);
    }else{
      assert.deepEqual(releases,decisions.flatMap((_,i)=>[[0x1496,i?0:8],[0x14a3,0]]));
      assert.deepEqual(answers,[255,...decisions]);
      assert.deepEqual(callers,[0x3a0a,0x3a1c,0x3a28,0x3a37]);
      assert.deepEqual(copies,callers);
      assert.deepEqual(resumed,decisions.map(no=>no?0xc78e:0xc788));
      assert.deepEqual(events,[0xfb7,'music','song-list']);
    }
    return;
  }
  if(second!==undefined){
    if(requests){
      assert.deepEqual(returns,[255,row]);
      if(relic){
        assert.deepEqual(fields,[0x7542,0x7545,0x754b,0x754e,0x7554,0x7557]);
        assert.deepEqual(afterSelection,[row,2,3,0x7313]);
      }
      assert.deepEqual(keys,[]);
      const limit=second===0xb9 || second===0xba;
      assert.equal(requests,limit?2:3+row);
      assert.deepEqual(events,music?[0xfb7,limit?'wait':'cursor']:[0xfb7,'input','field']);
      return firstChanged?'cursor changed':'cursor';
    }
    const result=events.at(-1);
    assert.deepEqual(events,result==='ret'?[0xfb7,'overwrite','ret']:[0xfb7,result]);
    if(result==='ret')assert.equal(call.save().pc,0xffff);
    assert.deepEqual(keys,[2]);
    return result+(altered()?' changed':'');
  }
  assert.deepEqual(events,broken?[0xfb7,'overwrite','ret']:[...(changed?[0x1330]:[]),'input','field']);
  if(!broken)assert.deepEqual(writes,changed?[255,133,136,131]:name);
  assert.deepEqual(path,[0x5471,...(remove?[0x5685]:[]),0x628a,...(stay?[0x62e6]:[]),0x62fb,0x5471]);
  assert.equal(field.length,0);
  assert.deepEqual(keys,broken?[2]:[]);
  assert.deepEqual([r[0xc2a2],r[0xc207]],stay?[0,100]:[10,90]);
  checkTransfer();
  if(remove && stay)name[0]=count;
  assert.deepEqual([...r.slice(0xc220,0xc224)],name);
}
