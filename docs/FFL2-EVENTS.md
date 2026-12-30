# Sa・Ga2　同じ場所でイベントが一度だけ起きる仕組みを調べる

[調査記録](README.md) · [資料と利用条件](SOURCES.md) · [残件](TODO.md)

2026-12-30。英語版 Final Fantasy Legend II に関する公開資料の調査。ROMや編集ツールは実行していない。日本版との一致は未確認。

## 英語版で確認できる命令と文字の読み分け

Bananattack の逆アセンブル資料を静的に調べると、**CPU がスクリプト用の読み取り位置を持ち、そこから読んだ値で処理を選ぶ**経路がある。以下の名前は解析者によるラベル。原作の開発時の命名は不明。

1. [HRAM の定義](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/ram/hram.asm#L37-L40)に読み取り位置の下位・上位バイトがある。[読み取り処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1232-L1242)はその位置から1バイト取得して位置を1進め、保存する。[RST の転送先](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/rst.asm#L91-L95)でもこの処理を確認できる。
2. [通常の1ステップ処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1245-L1292)は先頭の値を次の3範囲に分ける。表は16進表記。

| 先頭の値 | 静的に追える動作 |
|---|---|
| `00–4D` | 値の2倍を[分岐表](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3649-L3727)内の位置として、2バイトのアドレスからCPUの処理先を選ぶ。 |
| `4E–9D` | 別バンクの表から2バイトを取り、それぞれを文字出力処理へ渡す。 |
| `9E–FF` | 読んだ値を直接同じ文字出力処理へ渡す。 |

分岐表にはテキストボックス内の位置変更やキャラクター作成と名付けられた処理が含まれる。78枠すべてが異なる有効命令とは限らない。[追加の読み取り例](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2144-L2148)もあり、先頭を1バイト読むことと命令全体の長さは別。将来の表示では、引数の長さが不明な箇所で次の命令位置を推測しない。

ここで確認できたのは文字出力を含む解釈処理。フィールドの全イベントがこの入口を通るか、次の Mask の状態をどこで判定するか、戦闘と命令表を共有するかは未確認。

[78枠の調査一覧](FFL2-OPCODES.md)に、4ビット値の更新と条件付きの読み飛ばしを記録した。

## どこから命令を読み、どの処理を呼ぶか

同じ固定版の `rom0/code.asm` で `call script_execute_step` を検索すると4箇所ある。いずれも呼び出しから普通に戻るとループする。画面の1フレームに1命令という意味ではない。件数はこのファイル内でラベルを直接指定する呼び出しに限る。

| 呼び出し行 | 入口からの経路 | 直前に確認できる処理 |
|---|---|---|
| [1491](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1457-L1492) | `routine_0800` の条件成立時 | バッファを初期化し、テキストの行頭と現在位置を設定する。 |
| [1527](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1498-L1528) | 同じ入口から `routine_084E` へ分岐 | 状態をコピーし、読み取り開始位置を設定する。1491行を通過した続きではない。 |
| [1811](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1738-L1812) | [2つの入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1621-L1648)が `routine_0916` に合流 | ウィンドウ描画とテキスト位置設定を経て読み取る経路がある。NPC会話専用かは不明。 |
| [3927](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3912-L3939) | `routine_155A` | 元の読み取り位置を退避し、別の位置に切り替える。直後の復元処理にどう制御が移るかは未確認。 |

最後の経路には[アドレスを直接用意する例](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2702-L2714)と[表から選ぶ例](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3241-L3253)がある。どちらも読み取り位置の切り替えを示す。イベントの進行フラグによる条件分岐を示す証拠にはならない。

### キャラクター作成は命令の呼び出し先

[分岐表](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3649-L3727)の先頭を0とし、各 DW 項目を順に数えると、`character_creator_event` は52番（16進 `$34`）。[その処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2842-L2853)は別バンクを呼び、[バンク1の入口定義](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom1/entry_points.asm#L1-L10)でも呼び先にキャラクター作成のラベルがある。両方とも同じ作者の資料で、入口定義の先は省略されている。

このため、命令を解釈した結果としてキャラクター作成側に制御を渡す経路があると読める。日本版での呼び出し位置と枠の制御は[命令34の仲間作成と復帰](PHASE-1.md#命令34の仲間作成と復帰)を参照。引数や文字の一部に同じ値が出現しても命令とは判定できない。

## マップを歩いた場合とイベントで移動した場合

2026-12-30。英語版の静的解析では、**種類 05・06・0E の移動は、タイルからでも命令 19 からでも同じ移動先選択と画面更新に合流する**。入口での2バイトの順序は逆。以下の数値は16進。

| 入口 | 読み取り順 | 移動処理まで |
|---|---|---|
| マップのタイル | 番号、種類 | [タイル判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L7258-L7269) → [マップ内の項目を選択](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L7509-L7525) → [マップループで種類を判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4819-L4841) → [移動してループに戻る](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4908-L4914) |
| スクリプト | 19、種類、番号 | [種類と番号を読み出す](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10234-L10262) → [種類を判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10328-L10351) → [移動して表示更新へ進む](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10389-L10392) |

### 入口と行き先は別のデータ

1. **各マップの入口**　[マップ読み込み](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5258-L5273)では件数の直後を記録し、その先を件数の2倍だけ進める。タイル側はビット6が立つ経路で下位5ビットを使って2バイトの項目を選ぶ。[保留中の処理を上書きしない判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L7564-L7579)があり、毎回その場で移動するわけではない。Taeveril の[マップ編集処理](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L46-L54)も件数と2バイトの組を分けている。全項目が出入口とは限らない。
2. **共通の行き先**　両経路とも種類と番号を同じ場所にセットし、[共通処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4921-L4953)から[移動先の選択](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5102-L5143)へ進む。そこで読む4バイトは[マップ参照と位置情報](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5172-L5215)。Taeveril の[表の区分](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L6-L13)と[4バイト単位の出入口管理](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L119-L135)でも2つの表の開始位置が一致する。通常の出入口を通るために 19 を実行する必要はない。

### 保存済みの位置を読む例外

種類 06、番号 FF は両経路で同じ例外に到達し得る。タイル側で空きを表すのは[両方が FF の場合](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L7564-L7579)。番号だけが FF でも空きとは限らない。表の末尾まで項目を列挙する編集ツールと、実行時にどの項目を使うかは区別する。

[置換定義の375行目](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L375)に現れる 06 FF は 15 の変数番号と範囲。19 の引数ではない。[前回の11件](FFL2-OPCODES.md)にもこの例外の使用例はなかった。原作のどのタイルやイベントが利用するかは未確認。実行時に照合する際は入口の種類、番号、参照した移動先、移動前後の位置を別々に記録する。

## NPCの配置からAボタンでのイベント選択まで

**話しかける前に、進行状態で配置候補を絞る処理がある。** 同じ場所で台詞が変わっても、会話スクリプトの中で条件分岐したとは限らない。

### 配置候補を選ぶ段階

Taeveril の[地図の読み込み](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L55-L75)では、NPCがある場合に画像番号を最大6件、その後に配置候補を1件6バイトずつ読む。Bananattack の[配置処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L9242-L9294)でも、先頭が FF なら終了し、条件に合わない項目は[残り4バイトを飛ばす](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L9375-L9389)。

| 先頭の値（16進） | 配置時に調べるもの |
|---|---|
| 80 | 2バイト目が指定する[個別のビット](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1017-L1050)。セット済みなら候補を飛ばす。 |
| FF・80 以外 | 先頭の下位5ビットで選ぶ[4ビット変数](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1053-L1093)。2バイト目の上位4ビットを下限、下位4ビットを上限として両端を含める。 |

例えば境界を仮に 4〜4 とすると、変数値4だけが通り、5になると候補から外れる。これは比較条件の説明用で、Mask の配置データを確認した例ではない。[命令15](FFL2-OPCODES.md)にも範囲判定があるが、ここではマップの読み込み処理が直接判定している。

### 配置された相手を選ぶ段階

1. [配置時の転記](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L9308-L9349)では、座標のほかに、候補の5バイト目と6バイト目の下位4ビットが実行時の各枠の +9、+10 に入る。
2. [Aボタンの処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8663-L8718)には正面のマスを調べ、[座標が合う枠を探す](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8884-L8939)経路がある。座標が合っても追加のビット判定で戻る場合がある。通過すると +9、+10 を読む。
3. [通常の引き渡し](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8719-L8755)ではこの組を C442、C443 に保存する。[マップ側の分岐](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10313-L10355)で C43D がゼロかつ種類が 00〜03 なら、[呼び出し元](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10518-L10531)から [RST](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/rst.asm#L73-L74) を経て [スクリプト入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1457-L1492)に到達する。種類によっては途中で別処理に入る。

したがって、配置候補の末尾を一律に台詞のアドレスとは扱えない。初回と再訪で比較する際は、配置に採用された候補、Aボタンで選ばれた種類と番号、実際の読み取り開始位置を別々に記録する。Mask の離脱がこの操作から始まるかも未確認。

## 事例　Mask の離脱

Taeveril の[変数メモの変数2](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt#L48-L59)では、仲間の進行状態を複数の値で表している。以下の数字は同資料の表記。メモリ番地や命令番号を意味しない。

| 値 | メモでの用途 | 読み取る際の注意 |
|---|---|---|
| 2 | 加入後。装備を確認するタイルで参照 | 参照する処理の場所は不明 |
| 3 | 装備取得後 | 離脱条件がこの値だけかは不明 |
| 4 | script 27 で設定。離脱場面に関係 | 27 は値を書いた側の記録。離脱演出の実行先と同一かは不明 |
| 5 | 離脱後。場面の繰り返しを防ぐ | どこで読み取るかは不明 |
| 6 | その後の別の出会い | 離脱済みという真偽値だけでは表せない |

同じ資料の[変数1の記録](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt#L39-L46)でも、Ki の離脱場面と再実行防止が区別されている。両者が同じ判定処理を通るかは分からない。

## 選択と分岐をどう区別するか

[地図の管理処理](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_maps.py#L26-L54)はタイル側の個数と、別に読んだトリガー件数・各2バイトの組を区別する。[スクリプトの管理処理](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_scripts.py#L50-L83)はバンクとIDで編集対象を指定する。トリガーの2バイトがそのままバンクとIDを表すという根拠は得られていない。

初回と再訪で、同じ地点・進入方向・操作をそろえる。地図に入った時点から、対象の有無、状態を読んだ時点、選ばれた処理の入口、最初に処理が分かれる地点、状態の書き換えを時系列で比較する。

| 最初に確認できた違い | 判断できる範囲 |
|---|---|
| 再訪時は対象のNPCやトリガー自体が存在しない | 地図や配置の準備まで遡る。イベント内の分岐は未確認 |
| 対象は同じだが、状態を読んでから別の処理を選ぶ、または選ばない | イベント選択時の判定を支持 |
| 同じイベントに入り、状態を読んだ後に次の命令位置が異なる | 実行中の分岐を支持。CPU命令とイベント命令を区別する |
| 演出の有無しか分からない | 判定の所在は保留 |

共通の呼び出し処理に入っただけでは同じイベントを選んだとは言えない。選択時と実行中の両方で判定する可能性も残す。

## メニュー・戦闘と共通か

[tehtmi の Saga2Edit 更新告知](https://gamefaqs.gamespot.com/boards/585710-final-fantasy-legend-ii/78947151)には、v0.2 でメニューのスクリプト編集、v0.3 で戦闘スクリプトの逆アセンブルとアセンブルが記載されている。戦闘の先行解析者として Alex Jackson に言及している。フィールドを含む3系統で命令表や読み取り処理を共有する証拠は得られていない。

### Start・Select と NPC 会話の入口

[マップでの入力判定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8663-L8675)から追うと、Start と Select は別の入口を使う。以下の番地は16進表記。メニュー名は Bananattack のラベルに基づく。

| 操作 | 最初に確認できる行き先 | 戻った後 |
|---|---|---|
| [Start](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8956-L8966) | 1884 経由でバンク01の 5000（メインメニュー） | C452 を調べる |
| [Select](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8942-L8954) | 188B 経由でバンク01の 5003（隊列変更） | 1EC2 を呼んだ後、C452 を調べる |
| [AでNPCを選択](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10518-L10531) | 種類00〜03の通常経路では RST 経由で 0800 | C305 の上位4ビットを調べる |

Start と Select の照合には[中継先](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/entry_points.asm#L56-L58)、[呼び出し先の指定](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4566-L4578)、[バンク切り替え](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L684-L713)、[バンク01の入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom1/entry_points.asm#L1-L6)を使った。両メニューは[復帰後の処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L8967-L8989)を共有する。ただし、[バンク01のメニュー本体](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom1/code.asm#L1-L42)にはラベルしかなく、内部でどの文字表示処理を呼ぶかは追えない。

### 読み取り開始位置の違い

[0800](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1457-L1528) と [0916](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1639-L1676) は、どちらも [07E9 でバンクを選び、07C7 で開始位置を得る](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1407-L1454)。その後に実行する1ステップ処理も共通。ただし、最初に命令として読む位置が異なる。

| 入口と条件 | バンクと参照表の先頭 | 最初の命令位置 |
|---|---|---|
| 0800、FF8B がゼロ、D がゼロ | 0B の 4000。E が 70 の場合は初期化が異なる | 表が指す位置 |
| 0800、FF8B がゼロ、D が非ゼロ | 0A の 4000 | 表が指す位置 |
| 0800、FF8B が非ゼロ | 0B の 6B80。番号は D90C から取得 | 表が指す位置 |
| 0916 | 0B の 7400 | 先頭4バイトを別に読み、位置を保存してから[命令を処理する経路](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1796-L1812)がある |

**0916 をメニュー専用とは断定できない。** [0901・0908 からの呼び出し](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1621-L1639)は確認できるが、5000・5003 からそこに至る証拠が欠けている。追加資料で照合する際は、メニューを開いた直後と項目を選んだ後を分け、呼び出し元、参照表、最初の命令位置を記録する。
