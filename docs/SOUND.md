# Sound · 選曲と効果音の参照先

Sa・Ga2 日本版 Rev 0。ROM を開き、Sound の「選曲」で番号を押すと BGM の該当行が強調される。BGM と SFX の CH ボタンは banks/0E.bin の先頭バイトへ移動する。バンク表示左端はバンク内オフセットで、CPU 番地から $4000 を引いた値。戻るボタンで同じ番号へ戻れる。

## 選曲から BGM へ

[命令47の17行](PHASE-1.md#命令47の曲選択と再読)で選べるのは $02〜$0E と $10〜$13。表のうち $01 と $0F はこのメニュー外。用途や曲名の推定はしない。

0E:4000 から入る更新処理で、通常時は FFB0 と FFB3 の差を調べ、0E:409B で FFB3 を更新する。非ゼロの曲番号について、0E:49F5 + 6 × (番号 − 1) からリトルエンディアンで3本のポインターを読む。参照先の最小値は 0E:4A68。19行を数えた後の境界から1バイト空く。ドライバーによる上限検査は仮定しない。

| 表内の位置 | 対応 | RAM |
|---|---|---|
| +0 | CH2 | CB04–CB05 |
| +2 | CH1 | CB1C–CB1D |
| +4 | CH3 | CB34–CB35 |

## SFX

FFB2 が非ゼロなら 0E:4920 が同じ要求番号で次の2表を引き、CB1A と CB4A を1にして FFB2 を消す。表の間隔 $72 は57件分。後半の表の直後は $7BA9 で、参照先の最小値に一致する。

| 対応 | 表の先頭 | RAM | 異なる参照先の数 |
|---|---|---|---|
| CH1 | 0E:7AC5 | CBC4–CBC5 | 40 |
| CH4 | 0E:7B37 | CBC6–CBC7 | 42 |

各表の位置は先頭 + 2 × (番号 − 1)。番号 $01〜$39 は参照表の範囲。同じ開始番地を共有する行も残す。57種類の異なる音が鳴るという意味ではない。

## 根拠と追試

- [Square GB SD の FFL2 版判別と読出位置](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/analyzer/gbs_sequence.js)、[CH の順序](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/sequence.js)、[効果音の表](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/project/effect_layouts.js) を調査の起点とした。GBS と日本版 ROM の収録内容が一致するとは仮定しない。
- [参照索引](viewer/sound.mjs) と [SM83 試験](../tests/item_runtime.test.mjs) は独立に番地を取得する。手元の ROM で `node --test --test-name-pattern='sound requests' tests/item_runtime.test.mjs`。各回 RAM を初期化し、FFB0 または FFB2 に番号を与え、0E:4000 から 0E:4251 直前まで実行。19件と57件で RAM の参照先がすべて一致した。CH の名称は先行解析を参照。発音・終端・実際の使用箇所はこの試験の対象外。
- [ブラウザー試験](../tests/check_reference.mjs) は `node tests/check_reference.mjs`。選曲、BGM、SFX、原本への移動と ROM 再構成時の一致を検査。音声や曲データを同梱しない。

## イベントからの逆引き

Sound → SFX または BGM →「イベント参照」を開き、マップと入口を選ぶ。Event に移動し、その仮入力で通る会話命令19と要求行を強調する。行の SFX / BGM ボタンで同じ番号に戻れる。選曲メニュー17行と、イベント中に確認したBGM番号17種類は別集計。

| 要求 | 番号の種類 | 種類07の番地数 | マップ・入口・番地の組 |
|---|---:|---:|---:|
| SFX（FFB2） | 13 | 31 | 199 |
| BGM（FFB0） | 17 | 64 | 174 |

[命令19のフィールド処理](PHASE-1.md#会話中のフィールド処理と日本語)のうち、種類07で表の範囲内を指したものを集計した。会話命令の番地は pc、種類07の番地は commandPc。別の入口から同じ処理を呼ぶ場合は両方を残し、同じ入口から同じ番地に届く仮入力は1例に絞る。

[探索](viewer/dialogue.mjs)は Battle と同じく、非ゼロの初期状態は最大1項目、回答は最大6個。NPCの出現や入口までの移動、実際の発音は保証しない。要求があっても再生処理が読む前に上書きされる可能性がある。「イベント参照なし」にはメニュー操作や戦闘など別経路から使われる番号もあり得る。

[追試](../tests/item_runtime.test.mjs)は `node --test --test-name-pattern='sound requests|event sound references' tests/item_runtime.test.mjs`。全373組で仮入力から要求行を再確認。95番地で原本の種類と引数を C443・C442 に与え、00:391D から 00:3C93 まで実行し、FFB0 または FFB2 に対応する番号が入ることを照合した。入口からの全操作をCPUで実行した試験ではない。

## SFX の直接要求（日本版 Rev 0）

Sound → SFX で番地を押すと、原本の書き込み命令に移動する。戻ると元の効果音番号を強調する。
[索引](viewer/sound.mjs)の direct は、同一バンク内で即値を A に入れ、直後に FFB2 に書く並び（3E nn E0 B2、nn は 01〜39 の16進数）を検索したもの。pc は E0 の CPU 番地。12候補中、以下の6か所はローカルの原本を SM83 で部分実行して要求を確認した。会話から戦闘が始まる場合も、戦闘処理内での書き込みは直接要求に分類する。

|番号|番地|確認条件|
|---|---|---|
|13 / 37|01:5F01 / 01:5F0A|合成した所持品で装備を試行。不可で13、成功で37|
|16|00:1C9B|移動先06:FFで保存座標のYバイト全256通り。下位6ビットが座標、bit7が立つと要求|
|28|00:2B84|固定戦闘70経路 × 256種の乱数初期値で敵編成を読んだ直後|
|36|00:2973|00:2952から5枠のHPを1減算。初期値1は1のまま。呼び出し原因は未確定|
|38|0D:4141|逃走の成否と禁止条件を含む7組 × 256種。成功時のみ要求|

未検証は 00:3D9A、00:3F89、01:62E1、01:6566、0D:5DCE、0F:6097。データとの偶然の一致もあり得る。可変番号の書き込みや要求後の発音はこの検索では判定できない。

追試はローカル ROM と SM83 テスト環境で以下を実行する。

```sh
node --test --test-name-pattern='sound requests|event sound|direct SFX|synthetic Heart|escape script 01|fixed battle operands' tests/item_runtime.test.mjs tests/battle_index.test.mjs
node tests/check_reference.mjs
```
