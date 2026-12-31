import test from 'node:test';
import assert from 'node:assert/strict';
import {adventure} from '../docs/engine/adventure.mjs';
import {ferry} from '../docs/engine/ferry.mjs';
import {start} from '../docs/engine/field.mjs';
import {menuPages} from '../docs/engine/menu.mjs';
import {scene} from '../docs/engine/scene.mjs';

test('inspect equipment, growth, ally and remaining herbs without changing the game',()=>{
  const s=start(adventure);
  s.items.push('pass','spear');
  s.equipped='spear';
  s.flags.light=s.flags.victory=true;
  s.xp=10;
  s.medicine=1;
  s.wounds=4;
  const before=structuredClone(s);
  const [status,bag]=menuPages(adventure,s);
  assert.equal(status.progress,"けいけん 10 / 25");
  assert.match(status.description,/次まで 15/);
  assert.match(status.description,/HP 8\/12.*攻撃 6.*装備 銛.*仲間 灯台守/);
  assert.deepEqual(bag.rows.map(r=>r.slice(0,2)),[['やくそう','1'],['つうこうしょう','1'],['もり','そうび']]);
  assert.deepEqual(s,before);
});

test('non-combat projects show the bag, paginate and retain custom names outside the tile font',()=>{
  const w=structuredClone(ferry),s=start(w);
  assert.equal(menuPages(w,s)[0].description,'持ち物　なし');
  for(let i=1;i<=13;i++){
    w.state.items['item'+i]='道具'+i;
    s.items.push('item'+i);
  }
  const pages=menuPages(w,s);
  assert.deepEqual(pages.map(p=>p.rows.length),[6,6,1]);
  assert.deepEqual(pages[2].rows[0],['どうぐ 13','1','道具13']);
  pages.forEach((p,page)=>scene({fillRect(x,y,width,height){
    assert.ok(x>=0&&y>=0&&x+width<=160&&y+height<=144);
  }},s,{...p,page,total:pages.length}));
});

test('quest directions follow map and progress without treating the shield as proof',()=>{
  const s=start(adventure);
  const page=()=>menuPages(adventure,s).at(-1);
  assert.match(page().description,/わたしもりに はなす.*はなばたけ/);
  s.items.push('shield','shell','pass');
  assert.match(page().description,/はしを わたり.*こうらを みせる/);
  s.map='cape';
  assert.match(page().description,/とうだいもり.*にしの わたしば/);
  s.flags.light=s.flags.shown=true;
  assert.match(page().description,/ほうこく.*つりびと · たっせい！/);
  const w=structuredClone(adventure);
  w.quests.push(...w.quests);
  assert.deepEqual(menuPages(w,s).filter(p=>p.name==='いらい').map(p=>p.rows.length),[6,2]);
});

test('quest references and tile labels are checked on import and editing',async()=>{
  const {parseProject}=await import('../docs/engine/project.mjs');
  const {removeState,checkRemoval}=await import('../docs/engine/editing.mjs');
  const w=structuredClone(adventure);
  assert.throws(()=>removeState(w,'flags','shown'),/依頼/);
  assert.throws(()=>checkRemoval(w,'cape'),/依頼/);
  for(const patch of [{done:'unknown'},{name:'灯台'},{steps:[]},{steps:[{when:'pass',text:'あ'}]},
    {steps:[{text:'あ'.repeat(18)}]}]){
    assert.throws(()=>parseProject(JSON.stringify({...w,quests:[{...w.quests[0],...patch}]})));
  }
});
