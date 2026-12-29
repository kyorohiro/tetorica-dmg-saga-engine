# 先行研究・作者・ライセンス

[調査記録に戻る](README.md)

2026-12-30 調査。FFLは初代の英語版、FFL2は2の英語版を指す。以下は参照資料で、コードやゲームデータの取り込みは行っていない。

## 魔界塔士Sa・Ga

| 作者・資料 | 対象・確認した内容 | 再利用条件の確認 |
|---|---|---|
| Tower Reversed [Fledermaus 1.03](https://towerreversed.neocities.org/projects) | 作者がGB版FFLと魔界塔士Sa・Gaの両方を明記したROMエディター。個別リビジョンは未確認 | 紹介ページに許諾表示を確認できず。配布物内は未確認 |
| Tower Reversed [Legendary Fight 2.02](https://towerreversed.neocities.org/projects) | 旧名Relic。FFLの戦闘を再現し、独自変更も加えた作品。作者が全体のエンジン再現を将来構想として説明。原作の挙動を確定する資料にはできない | 同上 |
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
| tehtmi [Saga2Edit 登録先](https://www.romhacking.net/utilities/1546/) | [Taeverilの謝辞](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/README.md)で作者とURLを確認。[Yohnstoppableの利用報告](https://ff5central.com/saga/yohnstoppables-chiptune-roadmap/)にも登場。上記2件の逆アセンブルとの関係は不明 | 登録先を直接閲覧できず。版、対応地域、配布物、ソース、許諾すべて未確認 |
| Amuseum [Final Fantasy Legend 2 Amuseum](https://www.geocities.ws/kattdood/ffl2/ffl2.htm) | 英語の資料集。独自企画neoFFL2の画面も掲載。Taeverilから参照あり | 再利用条件は未確認 |
| GameCenter GX [攻略・解析](https://gcgx.games/saga2/)・[成長](https://gcgx.games/saga2/lvup) | 日本語の挙動資料。GBとコレクションの版差に注意 | 再利用条件は未確認 |

### 版の識別情報

- BananattackのREADME記載のSHA-1は `6AB6890E8F688BCD87E97886A1748A4D9D341909`。
- daidの[rom.gb.md5](https://github.com/daid/FFL2-Disassembly/blob/a5c17a90d87d102a9a45d287042c9a36ffd06f97/rom.gb.md5) は `2bb0df1b672253aaa5f9caf9aab78224`。[iceboyの実カートリッジ記録](https://iceboy.a-singer.de/db/cart_DMG-S2E-0_iceboy_1.html)の米国版DMG-S2E-0と一致する。
- これらは資料の対象を識別するための記録。2件がバイト単位で同一の版を扱うかは未判定。

## 開発者インタビュー

[河津秋敏氏のインタビュー（電撃オンライン）](https://dengekionline.com/elem/000/000/988/988659/)では2のゲームシステムが初代を土台にしたと説明されている。
