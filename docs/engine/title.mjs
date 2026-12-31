import {layout,dialogue} from './kana.mjs';

// Original 160 × 144 title art. The HTML buttons supply keyboard focus and hit areas.
const font={
  A:[14,17,17,31,17,17,17],C:[15,16,16,16,16,16,15],D:[30,17,17,17,17,17,30],
  E:[31,16,16,30,16,16,31],G:[15,16,16,23,17,17,15],I:[31,4,4,4,4,4,31],
  L:[16,16,16,16,16,16,31],N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],
  R:[30,17,17,30,20,18,17],S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4]
};
function brush(ctx){
  return function box(x,y,w,h,c=0){
    ctx.fillStyle=['#000','#555','#aaa','#fff'][c];
    ctx.fillRect(x,y,w,h);
  };
}

function caption(box,text,x,y,color){
  for(const cell of layout(text)){
    for(let i=0;i<7;i++){
      const bits=parseInt(cell.bits.slice(i*2,i*2+2),16);
      for(let j=0;j<7;j++) if(bits&(64>>j)) box(x+cell.x-8+j,y+cell.y-112+i,1,1,color);
    }
  }
}

export function drawTitle(ctx,selected,canLoad){
  const box=brush(ctx);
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
  coast(box,false);
  caption(box,'とうだいの わたしば',13,34,0);
  box(0,76,160,68);
  ['START','LOAD','SETTING'].forEach((label,i)=>{
    const y=86+i*18;
    text(label,60,y,1,i===1&&!canLoad?1:3);
    if(selected===i) for(let j=-3;j<=3;j++) box(49,y+3+j,4-Math.abs(j),1,3);
  });
}

function coast(box,night){
  // Low sun, distant headlands, water and a striped lighthouse.
  if(!night) for(let i=-10;i<=10;i++){
    const r=Math.floor(Math.sqrt(100-i*i));
    box(64-r,52+i,2*r+1,1,2);
  }
  for(let x=0;x<160;x++){
    const y=54+Math.floor(4*Math.sin(x/14)+2*Math.sin(x/5));
    box(x,y,1,62-y,1);
  }
  box(0,62,160,14,2);
  for(let i=0;i<45;i++){
    const x=i*37%160;
    box(x,63+2*(i%6),Math.min(3+i%8,160-x),1,i%3?3:1);
  }
  for(let i=0;i<10;i++) box(91-i*3,66+i,69+i*3,1);
  for(let i=0;i<6;i++) box(108-i,31+i,1+i*2,1);
  box(102,37,13,9);
  box(104,38,9,5,night?3:1);
  box(108,38,1,5);
  box(100,44,17,2);
  for(let i=0;i<20;i++){
    const w=5+Math.floor(i/7);
    box(108-w,46+i,2*w+1,1);
    if(i<6||i>11) box(109-w,46+i,2*w-2,1,3);
  }
  box(107,61,3,5);
}

// Same cape as the title, now guiding the boat home.
export function drawHomecoming(ctx,progress=1){
  const box=brush(ctx);
  box(0,0,160,100);
  for(let i=0;i<25;i++){
    const x=i*73%159,y=3+i*17%42;
    if(x<52||x>108||y>23) box(x,y,1,1,2);
  }
  for(let x=0;x<102;x++){
    const radius=Math.floor((102-x)/9);
    box(x,40-radius,1,2*radius+1,1);
    box(x,40-Math.floor(radius/2),1,radius+1,2);
  }
  coast(box,true);
  box(97,40,5,1,3);
  box(115,40,7,1,3);
  box(0,76,160,24,1);
  for(let i=0;i<24;i++) box(i*43%152,77+i*7%22,6,1,i%3?2:0);
  const x=18+Math.round(progress*38),y=82-Math.round(Math.sin(progress*4*Math.PI));
  for(let i=0;i<5;i++) box(x-15+i,y+i,31-2*i,1);
  box(x-14,y,29,1,3);
  box(x,y-25,1,25);
  for(let i=0;i<19;i++){
    box(x+1,y-22+i,1+Math.floor(i*0.7),1,3);
    box(x-2-Math.floor(i/2),y-22+i,1+Math.floor(i/2),1,3);
  }
  box(x-17,y+5,34,1,3);
  caption(box,'たびのおわり',56,14,3);
  dialogue((x,y,w,h,c)=>box(x,y+100,w,Math.min(h,44-y),c),
    'あかりを たよりに ふねがきた！\nたいとるへ もどる');
}
