import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../docs/engine/project.mjs';
import {generateProp} from '../docs/engine/editing.mjs';
import {input,start} from '../docs/engine/field.mjs';

test('generated key and door keep shared events and reject blocked destinations',()=>{
  const w=parseProject(readFileSync('docs/engine/key.json','utf8'));
  const [door,chest]=w.maps.wood.npcs;
  chest.script=door.script;
  const previous=w.scripts.door;
  generateProp(w,chest,'key');
  assert.notEqual(chest.script,door.script);
  assert.equal(w.scripts.door,previous);
  assert.throws(()=>generateProp(w,door,'key',['spring',0,0]));
  generateProp(w,door,'key',['spring',1,5]);
  parseProject(JSON.stringify(w));
  const s=start(w);
  for(const k of ['action','action']) input(w,s,k);
  assert.equal(s.map,'wood');
  for(const k of ['left','left','up','action','action','action']) input(w,s,k);
  assert.match(s.dialogue,/からっぽ/);
  for(const k of ['action','right','right','up','action']) input(w,s,k);
  assert.equal(s.map,'spring');
});
