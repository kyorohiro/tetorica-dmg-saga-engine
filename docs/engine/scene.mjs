import {move} from './combat.mjs';
import {layout,dialogue} from './kana.mjs';

// Presentation layer shared by both interpreters. The inspector retains the field VRAM.
export function scene(ctx,s){
  function rect(x,y,w,h,color=0){
    ctx.fillStyle=['#000','#555','#aaa','#fff'][color];
    ctx.fillRect(x,y,w,h);
  }
  function label(x,y,text){
    for(const cell of layout(text)){
      for(let i=0;i<7;i++){
        const bits=parseInt(cell.bits.slice(i*2,i*2+2),16);
        for(let j=0;j<7;j++) if(bits&(64>>j)) rect(x+cell.x-8+j,y+cell.y-112+i,1,1);
      }
    }
  }
  const message=text=>dialogue((x,y,w,h,c)=>rect(x,y+100,w,h,c),text);
  rect(0,0,160,144,3);
  if(s.cleared){
    label(52,16,'たびのおわり');
    rect(0,75,160,25,2);
    for(let i=0;i<20;i++) rect((i*29)%160,77+i%7*3,8,1,3);
    rect(78,35,2,38);
    for(let i=0;i<28;i++){
      rect(81,38+i,i+1,1,i<24?1:0);
      rect(76-i,38+i,i,1,2);
    }
    for(let i=0;i<8;i++) rect(46+i,69+i,68-i*2,1);
    message('おめでとう！\nたいとるへ もどる');
    return;
  }
  const b=s.battle;
  function meter(y,name,value,max){
    label(9,y,name);
    rect(55,y,96,7);
    rect(56,y+1,94,5,3);
    rect(57,y+2,Math.round(92*value/max),3,1);
  }
  meter(9,b.foe.kana,b.enemy,b.foe.hp);
  meter(84,'あなた',b.hp,b.team.hp);
  // Two mirrored claws, eye stalks and a shell.
  const crab=[
    '  # #     ##    ',
    ' ## ##   #..#   ',
    ' ## ##   #.##   ',
    ' #####    ##    ',
    '  ###   ########',
    '   ##  #..++++++',
    '    ###..+++++++',
    '      #++++++++#',
    '   ###++++++++++',
    '  #   ##++++....',
    '    ##  ########',
    '   #  ##    ##  ',
    '     #     #    '];
  crab.forEach((row,y)=>[...row].forEach((p,x)=>{
    if(p===' ') return;
    for(const col of [x,31-x]) rect(32+col*3,24+y*3,3,3,'# +.'.indexOf(p));
  }));
  if(b.index===1){
    // The rocky shell distinguishes the second encounter even at 1x.
    for(let i=0;i<4;i++){
      rect(65+i*8,40-i%2*4,6,8,1);
      rect(66+i*8,40-i%2*4,4,2,3);
    }
  }
  if(!b.hp) return message('たおれた！\nもういちど いどむ');
  message(move(b).cue+'\n たたかう    まもる');
  for(let i=-3;i<=3;i++) rect(b.guard?73:9,131+i,4-Math.abs(i),1);
}
