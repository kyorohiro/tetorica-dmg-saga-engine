// Japanese Rev 0, glyph IDs from 04:4800. Leave ambiguous symbols numeric.
function glyph(id) {
  if (id>=0x80 && id<=0x89) return String(id-0x80);
  if (id>=0x8a && id<=0xbb) return 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんっゃゅょ'[id-0x8a];
  if (id===0xd8 || id===0xe8) return;
  if (id>=0xbc && id<=0xef) return 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフ·ホマミムメモヤユヨラリルレロワ|ンァィッャュョ'[id-0xbc];
  return ({0xf0:'゛',0xf1:'゜',0xf2:'ー',0xf3:'！',0xf4:'？',0xf5:'ェ',0xf6:'ォ',0xff:'　'})[id];
}

// Never scan through a control opcode or into another bank.
export function textRun(rom,bank,pc,limit=64) {
  let text='',unknown=0;
  const start=pc, base=(bank-1)*0x4000;
  while (pc<0x8000 && base+pc<rom.length && pc-start<limit) {
    const code=rom[base+pc];
    if (code<0x4e) break;
    const id=code<0x80 ? rom[0x3faa0+code-0x4e] : code;
    const char=glyph(id);
    if (!char) {
      text+='[$'+code.toString(16).toUpperCase()+']';
      unknown++;
    } else if (code<0x80) {
      text+=(char+(code<0x76?'\u3099':'\u309a')).normalize('NFC');
    } else text+=char;
    pc++;
  }
  return {text,unknown,length:pc-start};
}
