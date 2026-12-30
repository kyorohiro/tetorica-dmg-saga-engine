import {ferry} from './ferry.mjs';
import {parseProject} from './project.mjs';

// The original field fixture stays available for editor and parity tests.
const story=structuredClone(ferry);
story.state.flags.victory='潮ガニ撃退';
story.scripts.keeper=[
  ['IF','victory',4],
  ['BATTLE'],
  ['SET','victory'],
  ['SAY','しおがにを おいはらった！'],
  ['IF','light',8],
  ['SET','light'],
  ['SAY','あかりが もどったよ。'],
  ['END'],
  ['SAY','こんやも うみの むこうまで\nみえるよ。'],
  ['END']
];
story.scripts.guard.splice(8,3,
  ['IF','victory',11],
  ['SAY','しおがにを おいはらってくれ。'],['END'],
  ['SET','report'],
  ['SAY','ここからも あかりが みえるよ！\nふねが かえってきた！'],
  ['CLEAR'],['END']);
story.hints[0].text='渡し守への報告を終えました。';
story.hints[1].text='左端から西岸へ戻り、渡し守に報告しよう。';
export const adventure=parseProject(JSON.stringify(story));
