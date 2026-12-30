import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'通常版ROMが必要':!existsSync(cpu)?'TETORICA_SM83を指定':false};


test('秘宝00〜02の9〜11個を装備欄、戦闘用転記、個数文字列で比較する',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    // 数字列の生成後と戦闘用の秘宝転記直後で戻る。
    if(a===0x1570 || (a===0x40b5 && ram[0x2100]===13)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  function run(bank,pc){
    ram[0xff88]=ram[0x2100]=bank;
    call(pc);
  }
  for(const v of [1,2,3,4]) for(const skip of [[],[4],[7],[4,7]]){
    // travel_first59 の00:84直後の内訳。
    const counts=[9,v===2?10:9,v===3?10:9,v===2||v===3?7:8,9,9,9,9,1,1,1,0,0,1];
    for(const id of skip){ counts[id]--; counts[0]++; }
    for(const id of [0,1,2]) for(let owner=0;owner<4;owner++){
      ram.fill(0);
      ram[0xc2a0]=0xe4;
      ram[0xc2d9]=75;
      counts.forEach((n,i)=>{
        if(n) ram.set([n,rom[0x33f80+i]],0xc2da+2*i);
      });
      const slot=0xc2da+2*id, field=0xc21f+32*owner;
      const inventory=ram.slice(0xc2d9,0xc2f6);
      const digit=0x80+counts[id]%10;
      function display(index){
        ram.set([0,0xd8],0xffa2);
        ram[0xd800]=index;
        ram.fill(0xee,0xc785,0xc78b);
        run(1,0x1237);
        assert.deepEqual([...ram.slice(0xc788,0xc78b)],[counts[id]>=10?0x81:0xff,digit,0]);
        assert.deepEqual([...ram.slice(0xc785,0xc787)],[digit,0]);
      }
      run(1,0x60aa);
      assert.equal(ram[0xc7e0+id],id);
      display(id);
      for(const [pack,unpack] of [[0x5b26,0x5b56],[0x607a,0x60aa]]){
        ram[field]=id;
        run(1,pack);
        assert.equal(ram[slot],((owner+1)<<4)|counts[id]);
        ram[0xc709]=owner;
        display(0x10);
        run(13,0x408f);
        const dest=0xd02a+256*owner;
        assert.deepEqual([...ram.slice(dest,dest+3)],[id,1,ram[slot+1]]);
        ram.fill(0,0xd000,0xd400);
        ram[field]=255;
        run(1,unpack);
        assert.equal(ram[field],id);
        assert.ok(!ram.subarray(0xc7e0,0xc7ee).includes(id));
        ram[field]=255;
        run(1,pack);
        assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory);
        run(1,unpack);
        assert.ok(ram.subarray(0xc7e0,0xc7ee).includes(id));
      }
    }
  }
});
