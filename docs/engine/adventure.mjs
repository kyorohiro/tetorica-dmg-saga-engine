import {ferry,readData} from './ferry.mjs';
import {actorPixels,npcDirections} from './sprites.mjs';
import {parseProject} from './project.mjs';

// The original field fixture stays available for editor and parity tests.
const story=structuredClone(ferry);
story.combat=JSON.parse(await readData('./combat.json'));
story.state.items.spear='銛';
story.state.items.axe='斧';
story.state.items.shield='盾';
story.scripts.shield=[
  ['HAS','shield',4],['GIVE','shield'],['SAY','たてを てにいれた！'],['END'],
  ['SAY','からっぽだ。'],['END']
];
story.scripts.axe=[
  ['HAS','axe',4],['GIVE','axe'],['SAY','おのを てにいれた！'],['END'],
  ['SAY','からっぽだ。'],['END']
];
const cape=story.maps.cape;
cape.encounter={enemy:0,partner:2,chance:100};
cape.npcs=[cape.npc,{kind:'door',name:'宿屋の扉',script:'enter_inn',x:9,y:6},{name:'薬屋',script:'shop',x:8,y:6}];
cape.npcs.push({kind:'chest',name:'斧の宝箱',script:'axe',openWhen:'axe',x:7,y:6});
story.state.items.sword='剣';
story.state.items.mail='鎧';
story.state.items.shell='カニのこうら';
story.combat.weapons.push({item:'sword',attack:5});
story.combat.armor.push({item:'mail',defense:3});
cape.npcs.push({kind:'door',name:'武器屋の扉',script:'enter_smith',x:6,y:6},{name:'防具屋',script:'armorer',x:5,y:6});
story.scripts.smith=[['BUY','sword',8],['GOODS','spear',3],['END']];
story.scripts.armorer=[['BUY','mail',6],['GOODS','shield',2],['END']];
delete cape.npc;
cape.rows[7]='T...TTHH.HH~~~~~';
cape.rows[8]='TT....HH.HH~~~~~';
for(const [id,name,x,prop] of [['inn','宿屋',9,'B'],['smith','武器屋',6,'S']]){
  story.maps[id]={
    name,exit:'leave_'+id,
    rows:[
      '################',
      '################',
      '#####::::::#####',
      '#####X::::X#####'.replaceAll('X',prop),
      '#####X::::X#####'.replaceAll('X',prop),
      '#####::::::#####',
      '########<#######',
      '################',
      '################',
      '################'
    ],
    npcs:[{name,x:8,y:4,script:id}]
  };
  story.scripts['enter_'+id]=[['WARP',id,8,5],['END']];
  story.scripts['leave_'+id]=[['WARP','cape',x,5],['END']];
}
story.scripts.inn=[['INN',8],['END']];
story.scripts.shop=[['SHOP',4],['END']];
const river=story.maps.river;
river.rows=river.rows.map(row=>row.replaceAll('f','.'));
river.rows[6]='T..ffff.~~~.::..';
river.rows[7]='TT.ffff.~~~....T';
river.encounter={enemy:2,chance:30};
river.npcs=[river.npc,{kind:'chest',name:'宝箱',script:'weapon',openWhen:'spear',x:7,y:4}];
delete river.npc;
river.npcs.push({kind:'chest',name:'盾の宝箱',script:'shield',openWhen:'shield',x:7,y:6});
river.npcs.push({name:'釣り人',script:'angler',x:2,y:6,walk:'down'});
// Store the villager art in the same editable 16×16 views as user projects.
function villagerViews(hat,short=false){
  return Object.fromEntries(npcDirections.map(direction=>{
    const rows=actorPixels('npc',direction).match(/.{16}/g);
    rows.splice(0,5,...hat);
    if(short) rows.splice(9,2);
    return [direction,rows.join('').padStart(256,'0')];
  }));
}
river.npcs.push({
  name:'子ども',script:'child',x:3,y:4,walk:'right',
  views:villagerViews([
    '0000003333000000',
    '0000032222300000',
    '0000333333330000',
    '0003111111113000',
    '0003333333333000'
  ],true)
},{
  name:'船乗り',script:'sailor',x:12,y:4,
  views:villagerViews([
    '0000333333330000',
    '0003111111113000',
    '0003111331113000',
    '0003222222223000',
    '0003333333333000'
  ])
});
story.scripts.child=[
  ['IF','light',6],['HAS','pass',4],
  ['SAY','おとうさんの ふねが こないの。\nわたしもりに きいてみて。'],['END'],
  ['SAY','はしの むこうに ふなのりが\nいるよ。こえを かけてね。'],['END'],
  ['SAY','あっ！ しろい ほだ！\nおとうさんの ふねだよ！'],['END']
];
story.scripts.sailor=[
  ['IF','light',3],
  ['SAY','くらくて ふねが はいれない。\nひがしの とうだいを たのむ！'],['END'],
  ['SAY','ふねを つなぐ なわを よういだ！\nにしの わたしもりに しらせて。'],['END']
];
story.state.flags.shown='釣り人にこうらを見せた';
story.quests=[
  {name:'とうだい',done:'report',steps:[
    {when:'light',text:'にしの わたしもりに ほうこく'},
    {map:'cape',text:'とうだいもりに はなす'},
    {when:'pass',text:'はしを わたり ひがしへ'},
    {text:'わたしもりに はなす'}
  ]},
  {name:'つりびと',optional:true,done:'shown',steps:[
    {map:'cape',text:'にしの わたしばへ もどる'},
    {when:'shell',text:'つりびとに こうらを みせる'},
    {text:'はなばたけで こがにを たおす'}
  ]}
];
story.scripts.angler=[
  ['HAS','shell',6],
  ['IF','light',4],['SAY','ひがしの とうだいが くらいよ。\nこがにの こうらを みせてね。'],['END'],
  ['SAY','あかりが みえる！\nこがにの こうらを みせてね。'],['END'],
  ['SET','shown'],['HAS','shield',11],['GIVE','shield'],['SAY','いい こうらだ！\nおれいに たてを あげよう。'],['END'],
  ['SAY','その たてを だいじにね。'],['END']
];
story.scripts.weapon=[
  ['HAS','spear',4],['GIVE','spear'],['SAY','もりを てにいれた！'],['END'],
  ['SAY','からっぽだ。'],['END']
];
story.state.flags.victory='潮ガニ撃退';
story.scripts.keeper=[
  ['IF','victory',4],
  ['BATTLE'],
  ['SET','victory'],
  ['SAY','しおがにを おいはらった！'],
  ['IF','light',8],
  ['SET','light'],
  ['SAY','あかりが もどったよ。\nわたしも いっしょに いくよ！'],
  ['END'],
  ['SAY','こんやも うみの むこうまで\nみえるよ。'],
  ['END']
];
story.scripts.guard.splice(8,3,
  ['BATTLE',1],['SET','report'],
  ['SAY','ここからも あかりが みえるよ！\nふねが かえってきた！'],
  ['CLEAR'],['END']);
story.hints[0].text='渡し守への報告を終えました。';
story.hints[1].text='南西に宿と店、東に潮の洞窟。M で装備。西岸の渡し守へ。';
story.hints[3].text='橋の手前の宝箱に銛。小ガニのこうらは釣り人へ。橋を渡って東の灯台へ。';
story.hints.at(-1).text='東の灯台に明かりを取り戻そう。まずは目の前の渡し守に A で話しかけよう。';
story.hints.unshift(...['inn','smith'].map(map=>({
  map,text:story.maps[map].name+'。上を向いて A で話す。下の矢印から外へ。'
})));
// Optional tidal cave. Each landing is beside the stairs, never on a warp.
story.hints.find(h=>h.map==='cape').text+='東の階段は潮の洞窟。';
cape.rows[5]='<::::::::::::v~~';
cape.exits={'<':cape.exit,v:'cave_in'};
delete cape.exit;
story.maps.cave={
  name:'潮の洞窟 地下1階',exits:{'^':'cave_out',v:'descend'},
  rows:[
    '################',
    '##:::::###::::##',
    '##:###:###:##:##',
    '##:##:::::::####',
    '#####:#~~~#:####',
    '#####:#~~~#:####',
    '#####:#~~~#::v##',
    '#^::::#####::###',
    '################',
    '################'
  ]
};
story.maps.vault={
  name:'潮の洞窟 地下2階',exits:{'^':'ascend'},
  rows:[
    '################',
    '#:::::#####::^##',
    '#:###:#####::###',
    '#:###:######:###',
    '#####:#~~~~#:###',
    '##::::#~~~~#:###',
    '##:##:######:###',
    '##:##::::::::###',
    '################',
    '################'
  ],
  npcs:[{kind:'chest',name:'潮の宝箱',script:'treasure',openWhen:'scale',x:2,y:7}]
};
story.scripts.cave_in=[['WARP','cave',2,7],['END']];
story.scripts.cave_out=[['WARP','cape',12,5],['END']];
story.scripts.descend=[['WARP','vault',12,1],['END']];
story.scripts.ascend=[['WARP','cave',12,6],['END']];
story.state.items.scale='うろこのたて';
story.combat.armor.push({item:'scale',defense:4});
story.scripts.treasure=[
  ['HAS','scale',6],['SAY','はこの なかで おとがする！'],
  ['BATTLE'],['GIVE','scale'],['SAY','うろこのたてを てにいれた！'],['END'],
  ['SAY','からっぽだ。'],['END']
];
story.hints.unshift(
  {map:'cave',text:'潮の洞窟 地下1階。東の階段で下へ。西の階段で町へ。'},
  {map:'vault',when:'scale',text:'北東の階段で戻ろう。M で防具を選べる。'},
  {map:'vault',text:'地下2階。南西の宝箱から音がする。'}
);
export const adventure=parseProject(JSON.stringify(story));
