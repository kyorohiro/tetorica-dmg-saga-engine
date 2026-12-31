// Original glyphs. Seven ink columns and seven rows in an 8x8 cell.
// Each hex pair is one row, with bit 6 on the left.
export const glyphs={
  0:'1c22262a32221c', 1:'0818080808081c', 2:'1c22020408103e', 3:'3c02021c02023c',
  4:'040c14243e0404', 5:'3e20203c02023c', 6:'0c10203c22221c', 7:'3e020408101010',
  8:'1c22221c22221c', 9:'1c22221e020418', G:'1c22202e22221c',
  '/':'01020408102040', '+':'0008087f080800', '-':'0000007f000000',
  あ:'107e143e555922', い:'00404241495120', う:'1c003c42020418',
  え:'1c007c08183446', お:'10744438545224',
  か:'10127a29294912', き:'087c043e201c00', く:'02040810080402',
  け:'44444f44444408', こ:'003e020040403e',
  さ:'087e04043a201e', し:'2020202021221c', す:'047f0434240408',
  せ:'24247f2428201e', そ:'3c08107f08100c',
  た:'107c101e20204e', ち:'107e203c02021c', つ:'00003e4101021c',
  て:'007f0810100806', と:'2020162040403e',
  な:'107412222e522c', に:'404e406050404f', ぬ:'24243e65554936',
  ね:'10701e31535516', の:'003e494949510e',
  は:'42424f42464b06', ひ:'0071234242423c', ふ:'180408044a4924',
  へ:'00001028440201', ほ:'4f424f42464b06',
  ま:'087e083e387409', み:'0074103e555122', む:'1074123050301e',
  め:'24243e65554906', も:'107c107c11211e',
  や:'24127f29121008', ゆ:'04445e65552604', よ:'08080e08384438',
  ら:'1c00203c42021c', り:'22222232020418', る:'3c04083e413906',
  れ:'10721d31515112', ろ:'3c04083c42021c',
  わ:'10701c3252110c', を:'107e103446180e', ん:'08081018242443',
  っ:'0000001e21010e', ゃ:'0000140a3f0904', ゅ:'000004161d1604',
  ょ:'00000407041c1a', '！':'08080808080008', '？':'1c220204080008',
  '。':'00000000304830', '　':'00000000000000', 'ー':'0000007f000000'
};
export const marks={'\u3099':'00000000000a0500','\u309a':'00000000060a0c00'};

export function layout(text){
  const lines=text.normalize('NFC').split('\n');
  if(lines.length>2) throw RangeError('Dialogue exceeds two lines');
  const cells=[];
  lines.forEach((line,row)=>{
    const chars=[...line];
    if(chars.length>17) throw RangeError('Dialogue exceeds 17 cells');
    chars.forEach((char,col)=>{
      const [base,mark]=char.normalize('NFD');
      const glyph=base===' '?glyphs['　']:glyphs[base];
      if(!glyph || (mark && !marks[mark])) throw Error('Unsupported kana: '+char);
      const x=8+col*8, y=112+row*16;
      cells.push({x,y,bits:glyph});
      if(mark) cells.push({x,y:y-8,bits:marks[mark]});
    });
  });
  return cells;
}

export function dialogue(box,text){
  box(0,0,160,48,3);
  box(2,2,156,40,0);
  box(3,3,154,38,3);
  for(const {x,y,bits} of layout(text)){
    for(let r=0;r<bits.length/2;r++){
      const line=parseInt(bits.slice(2*r,2*r+2),16);
      for(let c=0;c<7;c++) if(line & (64>>c)) box(x+c,y-100+r,1,1,0);
    }
  }
  for(let i=0;i<4;i++) box(146+i,32+i,7-2*i,1,0);
}
