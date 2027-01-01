// Single name + text page. Call on an accepted south-facing interaction.
export function reserveTalk(field,events,names){
  const {player,actors}=field;
  if(player.remaining)return;
  const npc=actors.find(a=>a.x===player.x&&a.y===player.y+1);
  if(!npc)return;
  const event=events.find(e=>e.source==='NPC'&&e.index===npc.number&&
    e.type===npc.type&&e.number===npc.event);
  const page=event?.page;
  if(!page||typeof names[page.partyIndex]!=='string')return;
  return {event,glyphs:Array.from(names[page.partyIndex]+page.text),count:0,
    phase:'opening',delay:5};
}

// One call per following frame, with FF89 at the start of the frame.
// Bit events may coincide (last glyph and page wait, poll and accept).
export const GLYPH=1, WAIT=2, POLL=4, ACCEPT=8, RETURN=16;
export function advanceTalk(t,keys,speed=6,mask=0){
  let flags=0;
  switch(t.phase){
    case 'opening':
      if(--t.delay)return 0;
      t.phase='text';
      break;
    case 'text':
      break;
    case 'release':
      if(keys)return 0;
      t.phase='poll';
      return 0;
    case 'poll':
      if(!keys)return POLL;
      t.phase='closing';
      t.delay=4;
      return POLL|ACCEPT;
    case 'closing':
      if(keys||--t.delay)return 0;
      t.phase='field';
      return RETURN;
    case 'field': return 0;
  }
  if(t.delay)--t.delay;
  else {
    t.count++;
    flags=GLYPH;
    t.delay=(speed*2)&255;
  }
  const buttons=keys&~mask;
  if(buttons&1)t.delay=0;
  else if(t.delay&&(buttons&2))t.delay++;
  if(t.delay===0&&t.count===t.glyphs.length){
    t.phase='release';
    return flags|WAIT;
  }
  // Wait a frame for the next glyph even while fast-forwarding.
  return flags;
}
