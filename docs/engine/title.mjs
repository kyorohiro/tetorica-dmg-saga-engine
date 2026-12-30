// Original 160 × 144 title art. The HTML buttons supply keyboard focus and hit areas.
const font={
  A:[14,17,17,31,17,17,17],C:[15,16,16,16,16,16,15],D:[30,17,17,17,17,17,30],
  E:[31,16,16,30,16,16,31],G:[15,16,16,23,17,17,15],I:[31,4,4,4,4,4,31],
  L:[16,16,16,16,16,16,31],N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],
  R:[30,17,17,30,20,18,17],S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4]
};
export function drawTitle(ctx,selected,canLoad){
  function box(x,y,w,h,c=0){
    ctx.fillStyle=['#000','#555','#aaa','#fff'][c];
    ctx.fillRect(x,y,w,h);
  }
  function text(word,x,y,scale,c){
    for(const letter of word){
      font[letter].forEach((row,i)=>{
        for(let j=0;j<5;j++) if(row&(16>>j)) box(x+j*scale,y+i*scale,scale,scale,c);
      });
      x+=6*scale;
    }
  }
  box(0,0,160,144,3);
  text('TETORICA',34,11,2,2);
  text('TETORICA',33,10,2,0);
  // Low sun, distant headlands, water and a striped lighthouse.
  for(let i=-10;i<=10;i++){
    const r=Math.floor(Math.sqrt(100-i*i));
    box(43-r,48+i,2*r+1,1,2);
  }
  for(let x=0;x<160;x++){
    const y=54+Math.floor(4*Math.sin(x/14)+2*Math.sin(x/5));
    box(x,y,1,62-y,1);
  }
  box(0,62,160,14,2);
  for(let i=0;i<45;i++) box(i*37%160,63+2*(i%6),3+i%8,1,i%3?3:1);
  for(let i=0;i<10;i++) box(91-i*3,66+i,69+i*3,1);
  for(let i=0;i<6;i++) box(108-i,31+i,1+i*2,1);
  box(102,37,13,9);
  box(104,38,9,5,3);
  box(108,38,1,5);
  box(100,44,17,2);
  for(let i=0;i<20;i++){
    const w=5+Math.floor(i/7);
    box(108-w,46+i,2*w+1,1);
    if(i<6||i>11) box(109-w,46+i,2*w-2,1,3);
  }
  box(107,61,3,5);
  box(0,76,160,68);
  ['START','LOAD','SETTING'].forEach((label,i)=>{
    const y=86+i*18;
    text(label,60,y,1,i===1&&!canLoad?1:3);
    if(selected===i) for(let j=-3;j<=3;j++) box(49,y+3+j,4-Math.abs(j),1,3);
  });
}
