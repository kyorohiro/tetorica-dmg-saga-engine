import {ferry,readData} from './ferry.mjs';
import {parseProject} from './project.mjs';

// The original field fixture stays available for editor and parity tests.
const story=structuredClone(ferry);
story.combat=JSON.parse(await readData('./combat.json'));
story.state.items.spear='銛';
const cape=story.maps.cape;
cape.npcs=[cape.npc,{name:'宿屋',script:'inn',x:9,y:6},{name:'薬屋',script:'shop',x:8,y:6}];
delete cape.npc;
story.scripts.inn=[['INN',8],['END']];
story.scripts.shop=[['SHOP',4],['END']];
const river=story.maps.river;
river.npcs=[river.npc,{kind:'chest',name:'宝箱',script:'weapon',openWhen:'spear',x:7,y:4}];
delete river.npc;
river.npcs.push({name:'釣り人',script:'angler',x:2,y:6,walk:'down'});
story.scripts.angler=[
  ['IF','light',3],['SAY','ひがしの とうだいが くらいよ。'],['END'],
  ['SAY','あかりが みえる！'],['END']
];
story.scripts.weapon=[
  ['HAS','spear',4],['GIVE','spear'],['SAY','もりを そうびした！'],['END'],
  ['SAY','からっぽだ。'],['END']
];
story.state.flags.victory='潮ガニ撃退';
story.scripts.keeper=[
  ['IF','victory',4],
  ['BATTLE'],
  ['SET','victory'],
  ['SAY','しおがにを おいはらった！\nつよくなった！'],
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
story.hints[1].text='灯台の南西に宿屋と薬屋。西岸へ戻り、渡し守の前で岩ガニを撃退しよう。';
story.hints[3].text='橋の手前の宝箱に銛がある。橋を渡って東の灯台へ。';
export const adventure=parseProject(JSON.stringify(story));
