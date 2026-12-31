# 先行研究・作者・ライセンス

[調査記録に戻る](README.md)

2026-12-30 調査。FFLは初代の英語版、FFL2は2の英語版を指す。以下は参照資料で、コードやゲームデータの取り込みは行っていない。

## 魔界塔士Sa・Ga

| 作者・資料 | 対象・確認した内容 | 再利用条件の確認 |
|---|---|---|
| Tower Reversed [Fledermaus 1.03](https://towerreversed.neocities.org/projects) | 英語版と日本版 v1.0・v1.1 の形式ファイルを確認。[説明書・配布元・照合結果](SAGA1-VERSIONS.md) | ZIP内のテキストで改変・再配布許諾を確認できず。バイナリ内部は未確認 |
| Tower Reversed [Legendary Fight 2.02](https://towerreversed.neocities.org/projects) | 旧名Relic。FFLの戦闘を再現し、独自変更も加えた作品。作者が全体のエンジン再現を将来構想として説明。原作の挙動を確定する資料にはできない | 紹介ページに許諾表示を確認できず。配布物内は未確認 |
| Tower Reversed [Speisemaus](https://towerreversed.neocities.org/projects) | 旧Meatcalcの後継。1・2の日英複数版を対象とする変身計算ツール。比較の入口になる | 同上 |
| Tower Reversed [調査ノート](https://towerreversed.neocities.org/notes) | [肉による変身](https://towerreversed.neocities.org/fflsaga/meat)・[部屋マップ](https://towerreversed.neocities.org/fflsaga/maps)。FFL表記。日本版での一致は未確認 | 記事・画像の転載条件は未確認 |
| eclipseyy [FFLRandomizer](https://github.com/eclipseyy/FFLRandomizer/tree/036e6736cc8a4d1b2702f4b8a573215376ed831f) | GB版FFL向け。READMEの履歴はv0.016。肉・装備・塔やダンジョンの変更事例。外部パッチを標準で併用するため結果には独自変更も含む。日本版対応は未確認 | [LICENSE](https://github.com/eclipseyy/FFLRandomizer/blob/036e6736cc8a4d1b2702f4b8a573215376ed831f/LICENSE) はCC0-1.0。第三者パッチ、ゲーム由来の表や同梱バイナリへの適用は推定しない |
| GameCenter GX [攻略・解析](https://gcgx.games/saga/)・[開設記事](https://gamecentergx.blog.fc2.com/blog-entry-1072.html) | 日本語。GBとWSCの記述を分けて読む | 記事の再利用条件は未確認 |

初代GB版の全体を対象とし、対象版と完成度を確認できる逆アセンブルは今回の検索では見つけられなかった。[SawGod](https://github.com/projectsawgod/sawgod) はWonderSwan Color版のため対象外。

## Sa・Ga2 秘宝伝説

| 作者・資料 | 対象・確認した内容 | 再利用条件の確認 |
|---|---|---|
| Bananattack [fflsaga2](https://github.com/Bananattack/fflsaga2/tree/34d43d78982c7b83709554c0016c02c491011edf) | READMEが英語版を明記。[memory-map.md](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/memory-map.md) はカートリッジ構成を記録。ROM欄にTODOあり | 固定版のツリーとREADMEに明示ライセンスを確認できず |
| daid [FFL2-Disassembly](https://github.com/daid/FFL2-Disassembly/tree/a5c17a90d87d102a9a45d287042c9a36ffd06f97) | バンク別ASM、メモリ定義、音楽関連プラグイン。下記の識別情報で米国版と照合。注釈率・再ビルドは未確認 | 固定版のツリーにREADME・LICENSEを確認できず。画像も含まれる |
| Taeveril [FFL2-Randomizer](https://github.com/Taeveril/FFL2-Randomizer/tree/525289c219dbd6d55d357531447a72282b84c99a) | READMEに3.4.0の記載。宝箱、秘宝、店、ワールド構成、成長調整。改変点と原作を区別する。対象ROMの版は未確認 | 固定版のツリーとREADMEに明示ライセンスを確認できず |
| tehtmi [Saga2Edit 登録先](https://www.romhacking.net/utilities/1546/) | [Taeverilの謝辞](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/README.md)で作者とURLを確認。[Yohnstoppableの利用報告](https://ff5central.com/saga/yohnstoppables-chiptune-roadmap/)にも登場。上記2件の逆アセンブルとの関係は不明 | 作者の[告知](https://gamefaqs.gamespot.com/boards/585710-final-fantasy-legend-ii/78947151)でv0.2、v0.3を確認。登録先の配布版、対応地域、ソース、許諾は未確認 |
| Amuseum [Final Fantasy Legend 2 Amuseum](https://www.geocities.ws/kattdood/ffl2/ffl2.htm) | 英語の資料集。独自企画neoFFL2の画面も掲載。Taeverilから参照あり | 再利用条件は未確認 |
| GameCenter GX [攻略・解析](https://gcgx.games/saga2/)・[成長](https://gcgx.games/saga2/lvup) | 日本語の挙動資料。GBとコレクションの版差に注意 | 再利用条件は未確認 |

### 版の識別情報

- BananattackのREADME記載のSHA-1は `6AB6890E8F688BCD87E97886A1748A4D9D341909`。
- daidの[rom.gb.md5](https://github.com/daid/FFL2-Disassembly/blob/a5c17a90d87d102a9a45d287042c9a36ffd06f97/rom.gb.md5) は `2bb0df1b672253aaa5f9caf9aab78224`。[iceboyの実カートリッジ記録](https://iceboy.a-singer.de/db/cart_DMG-S2E-0_iceboy_1.html)の米国版DMG-S2E-0と一致する。
- これらは資料の対象を識別するための記録。2件がバイト単位で同一の版を扱うかは未判定。

## 開発者インタビュー

[河津秋敏氏のインタビュー（電撃オンライン）](https://dengekionline.com/elem/000/000/988/988659/)では2のゲームシステムが初代を土台にしたと説明されている。


## 8項目比較で追加確認した資料

2026-12-30。[比較表](COMPARISON.md)の根拠。記事や掲示板については転載許諾を確認していない。外部の解析ツールは実行していない。

| 作者・サイト | 資料 | 確認範囲 |
|---|---|---|
| GameCenter GX（初代GB版） | [battle](https://gcgx.games/saga-gb/battle)、[chara](https://gcgx.games/saga-gb/chara)、[meat](https://gcgx.games/saga-gb/meat)、[weapon](https://gcgx.games/saga-gb/weapon) | 戦闘ページは検索結果の抜粋で確認。他は本文を確認。 |
| GameCenter GX（2） | [weapon](https://gcgx.games/saga2/weapon)、[meat](https://gcgx.games/saga2/meat)、[info.html](https://gcgx.games/saga2/info.html) | 戦闘後の成長、装備、変身、セーブ操作。 |
| RRPG | [初代](https://rrpg.jp/saga/basic.html)・[2](https://rrpg.jp/saga_2/basic.html) | 日本語の攻略記事。種族別の差とセーブ枠の記述。 |
| eclipseyy | [randomize_ffl.py](https://github.com/eclipseyy/FFLRandomizer/blob/036e6736cc8a4d1b2702f4b8a573215376ed831f/randomize_ffl.py#L2579-L2586) | 初代のマップに関係する関数名を確認。利用条件は初代の表を参照。 |
| Taeveril | [FFL2R_manager_maps.py](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py)、[FFL2R_manager_scripts.py](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_scripts.py)、[FFL2_variables.txt](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt) | 地図・スクリプトの管理項目と変数メモ。利用条件は2の表を参照。 |
| tehtmi / Alex Jackson | [作者の更新告知](https://gamefaqs.gamespot.com/boards/585710-final-fantasy-legend-ii/78947151) | tehtmiによる戦闘スクリプトの先行解析者への言及。Alex Jackson本人の原典は未照合。 |
| Tetorica | [初代の記録](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/SPEC.md#L382-L389)・[2の記録](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/SPEC.md#L290-L310) | Square GB Sound Driver Synthの既存観測。リンク先の対象GBSに限定。 |

2026-12-30 追記。[Mask 離脱の事例](FFL2-EVENTS.md)では上記 Taeveril の固定版と tehtmi の告知を再確認した。参照行は事例内に記載。

2026-12-30 追記。Bananattack [英語版の処理本体](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1232-L1292)・[RST](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/rst.asm#L91-L95)・[HRAM](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/ram/hram.asm#L37-L40) を照合。[命令と文字の調査記録](FFL2-EVENTS.md)に結果を記載。対象版と利用条件は上記 fflsaga2 の項を参照。コード・文字表の転載なし。

2026-12-30 追記。同じ Bananattack 固定版の[呼び出し側](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1457-L1528)・[命令表](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3649-L3727)・[バンク1入口のラベル](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom1/entry_points.asm#L1-L10)を照合。4箇所の個別参照は [FFL2-EVENTS.md](FFL2-EVENTS.md) に記載。対象・利用条件は上記 fflsaga2 と同じ。

2026-12-30 追記。Bananattack の同じ英語版固定資料から[分岐表](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3649-L3727)と[4ビット値の処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1053-L1081)を確認。各入口の参照行と判定基準は[78枠の調査一覧](FFL2-OPCODES.md)に記録。利用条件は上記 fflsaga2 と同じ。

2026-12-30 追記。Taeveril [FFL2R_manager_world.py](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L337-L380) の改造用定義・変数番号コメントと、同固定版の変数メモ Ver 2 を参照。Bananattack の[変数参照処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1053-L1093)との[比較・集計方法](FFL2-OPCODES.md)を記録した。両者の対象版と利用条件は上記の表を参照。改造用データの取り込みなし。

2026-12-30 追記。Bananattack の[19 の入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3762-L3799)と[別の読み取り処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10225-L10310)を確認し、上記 Taeveril の21件を[復帰位置別に再集計](FFL2-OPCODES.md)した。両資料とも上記と同じ固定版・利用条件。実行検証なし。

2026-12-30 追記。Bananattack の[マップ移動先の参照](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5102-L5215)と[画面更新](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4917-L4953)を追い、Taeveril の[置換定義11件](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L370-L380)を再集計した。[結果と制限](FFL2-OPCODES.md)。両者とも上記固定版、利用条件は同じ。ROMの動作確認なし。

2026-12-30 追記。Bananattack の[マップループ](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4819-L4841)と[タイル判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L7258-L7269)、Taeveril の[出入口の表](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L119-L135)を[イベント移動と比較](FFL2-EVENTS.md)。両者とも上記と同じ固定版・利用条件。ROMの実行なし。

2026-12-30 追記。Taeveril の[NPC項目の読み取り](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L55-L75)と Bananattack の[配置候補の判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L9254-L9294)・[Aボタンの処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8663-L8718)・[スクリプトへの転送](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/rst.asm#L73-L74)を照合。[配置と会話の区別](FFL2-EVENTS.md)に記録。対象版・利用条件は上記と同じ。静的調査のみ。

2026-12-30 追記。Bananattack の[メニュー入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom1/entry_points.asm#L1-L6)・[本体の記載範囲](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom1/code.asm#L1-L42)・[スクリプト位置の取得](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1407-L1454)を[入力別に照合](FFL2-EVENTS.md)。同じ英語版固定資料・利用条件。メニュー内部の呼び出しは未確認。

2026-12-30 追記。[肉による変身と回復](MEAT.md)では GameCenter GX の上記2作の食い合わせと初代の種族解説に加え、[2のモンスターレベル・特殊能力](https://gcgx.games/saga2/mlv)で変身例の個体レベルを照合した。[RRPG の初代基本情報](https://rrpg.jp/saga/basic.html)は前期・後期の識別と変身時の回復について参照。いずれも攻略資料。転載・再配布条件は未確認。表・画像・コードの取り込みなし。

2026-12-30 追記。[初代の版の識別](SAGA1-VERSIONS.md)で [RRPG](https://rrpg.jp/saga/basic.html) と [サガ用語辞典 Wiki](https://wikiwiki.jp/sagadic/【バージョン異同】) の画面表記、[Game Boy hardware database](https://gbhwdb.gekkio.fi/cartridges/gb.html) の登録情報を照合した。記事・写真の転載条件は未確認。Tower Reversed の配布案内と Icedrive のファイル名を確認。配布物の取り込みなし。

2026-12-30 追記。[ゲーム攻略メモ「SaGa2 秘宝伝説の第1世界（最初の世界）ワールドマップ」](https://saga.opatil.com/saga2/data/w01.html) を[07:4807の表示確認](PHASE-1.md#第1世界の地形表示の再検査)に参照。ユーザー提供の比較画像で町・洞窟・山と森の位置を目視確認。記事の対象リビジョンと転載条件は未確認。画像の同梱なし。

## 原作挙動の比較用エミュレーター

[Peanut-GB](https://github.com/deltabeard/Peanut-GB/blob/d0bcca771c83a2638c93a9ae61f3d51f226dc905/peanut_gb.h)（Mahyar Koshkouei、MIT、SameBoy 由来部分は Lior Halphon）。比較用 player.wasm に使用。[権利表示](reference/LICENSE.txt)・[用途と再ビルド手順](REFERENCE.md)。
