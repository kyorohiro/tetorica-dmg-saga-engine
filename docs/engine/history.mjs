// Adjacent edits share the same serialized project. Selection belongs to the
// action, since switching maps or inspecting an event is not itself an edit.
export function editHistory(world,limit=50){
  let current=JSON.stringify(world),cursor=0,group=null;
  const entries=[];
  return {
    get canUndo(){return cursor>0;},
    get canRedo(){return cursor<entries.length;},
    split(){group=null;},
    record(draft,before,after,field=null){
      const next=JSON.stringify(draft);
      if(next===current) return;
      if(field&&field===group){
        const entry=entries[cursor-1];
        entry.after={data:next,view:after};
        if(entry.before.data===next){
          entries.pop();
          cursor--;
          field=null;
        }
      } else {
        entries.length=cursor;
        entries.push({before:{data:current,view:before},after:{data:next,view:after}});
        if(entries.length>limit) entries.shift();
        cursor=entries.length;
      }
      current=next;
      group=field;
    },
    move(redo){
      if(redo?!this.canRedo:!this.canUndo) return;
      const snapshot=redo?entries[cursor++].after:entries[--cursor].before;
      group=null;
      current=snapshot.data;
      return {draft:JSON.parse(current),view:snapshot.view};
    }
  };
}
