import {move,alive,targetsAlly,spriteFor} from './combat.mjs';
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
  function member(y,ally,hp,max,guard){
    const chosen=b.selectAlly===ally&&hp;
    const target=targetsAlly(b)===ally&&hp;
    label(9,y,ally?'なかま':'あなた');
    rect(36,y,48,7);
    rect(37,y+1,46,5,3);
    rect(38,y+2,Math.round(44*hp/max),3,1);
    label(89,y,!hp?'たおれた':b.heal===ally?'くすり':guard?'まもる':'たたかう');
    if(chosen) for(let i=-3;i<=3;i++) rect(3,y+3+i,4-Math.abs(i),1);
    if(target) label(127,y,'まと');
  }
  member(b.allyMax?72:84,false,b.hp,b.team.hp,b.guard);
  if(b.allyMax) member(88,true,b.allyHp,b.allyMax,b.allyGuard);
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
  if(spriteFor(b.foe,b.index)==='rock'){
    // The rocky shell distinguishes the rock crab even at 1x.
    for(let i=0;i<4;i++){
      rect(65+i*8,40-i%2*4,6,8,1);
      rect(66+i*8,40-i%2*4,4,2,3);
    }
  }
  if(!alive(b)) return message('たおれた！\nもういちど いどむ');
  message(move(b).cue+'\n たたかう  まもる'+(s.medicine?'   くすり':''));
  const guard=b.selectAlly?b.allyGuard:b.guard;
  const x=b.heal===b.selectAlly?105:guard?57:9;
  for(let i=-3;i<=3;i++) rect(x,131+i,4-Math.abs(i),1);
}
