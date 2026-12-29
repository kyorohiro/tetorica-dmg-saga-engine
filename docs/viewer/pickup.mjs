import {hex} from './maps.mjs';
import {textRun} from './text.mjs';

// Japanese Rev 0. Dialogue 01:07 and 01:02 index different name tables.
export function pickup(rom,row,bits) {
  if (row.type!==9 && row.type!==10) return null;
  const relic=row.type===10, empty=!relic && row.event===255;
  const bit=row.condition.bit;
  const pc=(relic?0x6e40:0x6640)+8*row.event;
  const label=empty?'空の宝箱':(relic?'秘宝':'アイテム')+' · '+textRun(rom,15,pc,8).text.trimEnd();
  const rule=empty?'中身なし。調べるとフラグが立ちます。'
    : relic?'持ち物が満杯でも取得できます。秘宝の個数と合計が1増えます。'
    : '持ち物16枠に空きが必要です。満杯ならフラグは立たず、空きを作って再試行できます。';
  const status='Bit '+hex(bit)+(bits[bit]?' = 1 · 再配置されません':' = 0 · 未開封');
  return {label,detail:label+(empty?'':'（名前 0F:'+hex(pc)+'）')+' · '+status+'。'+(bits[bit]?'':rule)};
}
