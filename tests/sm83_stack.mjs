// Japanese Rev 0, 00:0201 LD SP,d16. See docs/SM83-STACK.md.
export const bootSP=0xcf00;

// Direct entry at 01:5BC6 skips 01:547F (LD [C7D7],SP).
// Model one host call. Actual menu nesting is not known.
export function seedMenuStack(ram,call){
  const sp=call.save().sp-2;
  ram[0xc7d7]=sp&255;
  ram[0xc7d8]=sp>>8;
}

// Japanese Rev 0, 00:0262. C800 is screen memory (see TRAVEL-CCSTACK).
export function seedDialogueStack(ram) {
  ram.set([0xa0,0xcc],0xc779);
}
