# GB版 Sa・Ga1・2 の先行研究比較

[調査記録](README.md) · [作者・版・利用条件](SOURCES.md) · [未確認事項](TODO.md)

2026-12-30。**内部状態の可視化を研究するなら、まず英語版 Sa・Ga2 のイベントを調べたい。** 先行研究で、イベントをどの単位で編集できるか、場面の進行をどの変数で管理するかを別々に追える。日本版同士で挙動を比較するなら、両作の資料がある肉による変身が適している。

「挙動」は攻略・解析記事の報告、「構造」は先行ツールが区別しているデータや作者の説明、「観測」は既存のTetorica実験記録を指す。今回はROMやエディターを実行していない。英語版（FFL・FFL2）と日本版の対応、原作と改造版の差は個別に検証する必要がある。

## 8項目の比較

| 項目 | 魔界塔士Sa・Ga | Sa・Ga2 秘宝伝説 | まだ判断できないこと |
|---|---|---|---|
| マップ | 構造。FFLの[部屋別資料](https://towerreversed.neocities.org/fflsaga/maps)があり、[FFLRandomizer](https://github.com/eclipseyy/FFLRandomizer/blob/036e6736cc8a4d1b2702f4b8a573215376ed831f/randomize_ffl.py#L2579-L2586)ではマップを構成する部分のサイズを扱う。 | 構造。[MapManager](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py)は地図、タイルセット、イベントに関係するタイル、出入口、NPCを区別する。 | 地形データの圧縮方式と互換性。生成ツールの区分だけでは決まらない。 |
| イベント | [Fledermaus](https://towerreversed.neocities.org/projects)は日英版対応を明示。紹介文だけではイベント命令の仕様は分からない。 | 構造。[スクリプト管理](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_scripts.py)と[変数の調査メモ](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt)がある。 | 実行器の数、命令ごとの長さ、分岐、呼び出し。下記参照。 |
| 戦闘 | 挙動。[GB版戦闘記事](https://gcgx.games/saga-gb/battle)は先制・不意打ち、攻撃種別によるダメージ処理を扱う。[Legendary Fight](https://towerreversed.neocities.org/projects)は作者独自の変更も含む。 | 構造。[tehtmiのv0.3告知](https://gamefaqs.gamespot.com/boards/585710-final-fantasy-legend-ii/78947151)は戦闘スクリプトの逆アセンブルとアセンブラに言及。[武器資料](https://gcgx.games/saga2/weapon)には攻撃に関わる能力値の分類がある。 | 行動順の決定、乱数の消費順、ダメージ計算のどこまでがスクリプトか。 |
| 成長 | 挙動。[GB版の種族別解説](https://gcgx.games/saga-gb/chara)では人間はアイテム、エスパーは戦闘後に能力が成長する。 | 挙動。[人間も戦闘で成長](https://rrpg.jp/saga_2/basic.html)し、[成長判定](https://gcgx.games/saga2/lvup)には使った武器・能力や状態異常が関わる。メカは装備で能力が変わる。 | 両作の内部判定の共通性。成長結果だけで判定順までは確定できない。 |
| 肉による変身 | 挙動。[初代の解説](https://gcgx.games/saga-gb/meat)は種族の決定とレベルに応じた変身先の決定を分けている。 | 挙動。[2の解説](https://gcgx.games/saga2/meat)でも種族とレベルが関わる。同じ姿のままでもHP・使用回数が回復する例がある。 | 食い合わせ表の内部形式、同じ姿になる場合の版差。[変身先と回復の比較](MEAT.md)に資料別の根拠を記載。 |
| アイテム | 挙動。[武器・魔法](https://gcgx.games/saga-gb/weapon)には回数制限と残り回数による売却額の変化が記載されている。 | 挙動。[武器](https://gcgx.games/saga2/weapon)には回数制限がある。[メカの装備](https://rrpg.jp/saga_2/basic.html)は回数が変化し、宿で回復する。 | 残り回数を保持する単位、装備変更時の端数処理。 |
| セーブ | 挙動。[RRPG](https://rrpg.jp/saga/basic.html)では1枠。 | 挙動。[GB版の操作解説](https://gcgx.games/saga2/info.html)では3枠。構造。[英語版のメモリ資料](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/memory-map.md)は電池バックアップRAMを8 KiBと記載。 | 枠ごとのサイズ、保存対象の変数、作業用RAMとの対応。容量を枠数で割っても確定しない。 |
| サウンド | 観測。[初代GBSの追跡](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/SPEC.md#L382-L389)で音楽命令の読み出しとAPU書き込みを比較。 | 観測。[FFL2の音源制御](https://github.com/kyorohiro/hello_ymfm_wasm/blob/e8ce2172a5c078f18854f92fb2bc6d2bce84fa93/docs/synth-square-gb-sd/SPEC.md#L290-L310)で音量・変調・波形の参照とAPU書き込みを調査。 | ゲーム側からの選曲・効果音要求と、その発行元。GBSの観測だけではフィールドイベントの実行経路は分からない。 |

## Sa・Ga2のイベントは独自VMか

**英語版の[命令と文字を読み分ける処理](FFL2-EVENTS.md)を静的に確認。フィールド全体への適用範囲は未確認。** 用途ごとに根拠の強さが違う。

| 用途 | 公開資料で確認できたこと | 判断の限界 |
|---|---|---|
| フィールド | Taeverilの[ScriptManager](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_scripts.py#L5-L83)ではバンクとIDでスクリプトを編集する。[変数メモ](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt)に場面の再実行を防ぐ状態や、機械語側で設定しスクリプト側で参照する変数の記述がある。 | IDは編集上の識別子。[読み取り位置と条件分岐の一部](FFL2-OPCODES.md)は静的に確認した。個々の場面での実行経路は未確認。 |
| メニュー | [tehtmiの告知](https://gamefaqs.gamespot.com/boards/585710-final-fantasy-legend-ii/78947151)でSaga2Edit v0.2にメニュースクリプト編集が加わったと確認。 | [Start・Select の入口](FFL2-EVENTS.md)まで確認。内部で会話と同じ命令を使うかは不明。 |
| 戦闘 | 同じ告知のv0.3では、CPUの機械語と戦闘スクリプトを別々に扱う。作者は先行解析者としてAlex Jacksonを挙げている。 | 戦闘全体がスクリプトで動くとは限らない。フィールドとの命令共有も不明。 |

### 次の確認で区別したいこと

例として、初回だけ起こる会話を考える。2回目に会話が変わるという観察からは、何らかの状態が保持されたと分かる。イベントを選ぶ前に状態を判定したのか、同じイベント内で分岐したのかは分からない。

実行位置が進む記録、命令の種類に応じて処理を選ぶ根拠、状態の読み書きと次の実行位置の対応が揃えば、命令実行の説明ができる。現段階では「場面」「変数」「実行位置」を別々の調査項目にしておく。初代については、同様の資料が見つからないことを機能が存在しない根拠にはしない。
