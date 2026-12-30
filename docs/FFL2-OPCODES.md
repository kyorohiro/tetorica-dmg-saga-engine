# 英語版 Sa・Ga2　テキスト処理の命令表 78 枠

[イベント調査](FFL2-EVENTS.md) · [資料と利用条件](SOURCES.md) · [残件](TODO.md)

2026-12-30。Bananattack の [fflsaga2 固定版の分岐表](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3649-L3727)を静的に調査。**78枠、入口76種類**。00 と 0E、23 と 2B はそれぞれ同じ入口を指す。同じ入口でも呼び出し時の状態は異なり得る。ゲーム内の使用頻度や日本版との対応は未検証。

## 進行状態を追う手掛かり

- **12〜15** は同じ[4ビット値の読み書き](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1053-L1081)に関係する。12 と 13 は上下限で止まり、14 は下位4ビットを代入する。15 は2番目の引数の上位4ビットを下限、下位4ビットを上限として両端を含めて判定する。
- **15、16、17、1A、1B、43、44、45** には[読み取り位置を4バイト進める共通経路](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2210-L2223)がある。これは引数を読んだ後の移動量で、命令4個を飛ばす意味ではない。飛ばす部分の内容は未確認。
- これでスクリプトを読んでいる途中にも条件判定が可能だと分かる。[Mask 離脱の例](FFL2-EVENTS.md)でどの命令が実際に使われるか、先行資料の変数番号と引数が一致するかは未確認。

## 条件が外れると、何を飛ばすのか

2026-12-30 追記。英語版の[15 の処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2143-L2160)と[共通の移動処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2217-L2223)を、Taeveril の改造ツールが用意するスクリプトと照合した。以下の21件は**置換用の定義**であり、原作から採取した実行ログではない。命令と引数は16進、件数と変数番号は10進で表す。

| 置換定義 | 最初の 15 の直後の4バイト | 飛ばした先の先頭 |
|---|---|---|
| [359–368行](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L359-L368) 10件 | 19 と引数2バイト、続いて 31 | 全件 00 |
| [370–380行](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L370-L380) 11件 | 19 と引数2バイト、続いて 00 | 10件が 19、1件が 14 |

21件とも判定範囲は FF、つまり値が15のときだけ直後の処理へ進み、0〜14なら4バイト先へ進む。[19](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3762-L3779)は2バイトを読んだ後の処理が引数によって異なる。[31 はそのまま戻り、00 は反復を抜ける経路を持つ](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2007-L2030)。したがって4番目のバイトを一律に余白として消すことはできない。19 の後に必ず4番目を実行するとも限らない。

**再集計手順**　上記2区間の各置換定義で、先頭から最初の 15 までを確認した。前半は文字範囲と 06 のみ、後半は 19 と引数2バイト。15 の引数2バイトを除き、続く4バイトとその次の1バイトを数えた。後続の引数中に現れる同じ値を重複集計していない。他の条件命令や全スクリプトへの一般化は保留する。

## 19 の後でどこから読み直すか

2026-12-30。上の4バイトを先頭から数える。**19 の次の2バイトを先読みすることと、命令全体が3バイトで終わることは別**。[入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3762-L3779)で最初の引数位置を保持し、[読み取り処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1235-L1242)で引数を2回読む。以下は呼び先が通常復帰した場合の静的な読み取り結果。CPUの戻り先と、スクリプトの次の読み取り位置を区別した。

| 最初の引数 | 経路 | 次の読み取り位置 |
|---|---|---|
| 00〜03 | [別スクリプトの選択](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1457-L1498)へ進む。通常経路は[位置を含む4バイトを退避して反復、終了時に復元](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1498-L1561)する。 | 通常なら4番目。例外は下記。 |
| 04 | [別バンクの処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3781-L3799)を呼ぶ。前後に[退避](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3808-L3834)と[復元](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3843-L3872)があり、いずれもスクリプト位置を含む。 | 復元後は4番目。呼び先の画面の用途は未確認。 |
| 05〜FF | [転送先](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4683)で最初の引数位置から[別の読み取り処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10225-L10310)を実行し、戻った位置をスクリプト位置に保存する。 | 別の処理が消費した長さで変わる。 |

**00〜03 の例外**　入口の状態によって選択方法が変わる。特に、先行する状態判定がゼロで引数が 00、70 の組の場合、通常の退避経路を通らず、別の表示ループに入る。この場合に4番目へ戻る保証はない。[00・0E の終了処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2007-L2026)は呼び出し元のループを抜けるため、どのループで実行したかが重要になる。

**05 以上の注意点**　別の読み取り処理では先頭が FF なら1バイトで終了待ちに移る。F5・F6 は3バイトを読み、ほかの値はまず2バイトを読む。F0〜F6 では続けて読む経路もある。たとえば FF が最初なら、先読みした2番目の引数の位置が次のスクリプト位置になる。これらは処理経路の説明で、原作で全値が使われるという意味ではない。

### 21件の再集計

上の置換定義で最初の 15 の条件が成立した場合だけを考える。19 の直後の値と4番目の値を組にして数えた。

| 最初の引数 | 件数 | 通常復帰した場合 |
|---|---:|---|
| 00 | 10 | 2番目の引数に 70 はない。4番目の 31 で1ステップを終え、次の 00 でループを抜ける。 |
| 05、06、0E | 2、3、6 | [別の処理先を選択](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10327-L10354)し、いずれも2バイト分を消費して戻る。4番目の 00 でループを抜ける。 |

条件が外れると19自体を通らず、先の表の「飛ばした先」へ進む。これで置換例の4番目を読む理由は説明できる。画面更新までの静的な経路は下記参照。原作での利用箇所、Mask の離脱との関係は未確認。

### 05・06・0E はどこにつながるか

2026-12-30。英語版の公開資料で追える範囲では、**3つともマップの移動先を選び、画面を更新する経路**に入る。05・06・0E はこの節では 19 の第1引数を指す。通常の命令表で同じ値を読んだ場合とは意味が違う。以下は役割を表す調査上の説明で、原作の命令名は不明。

| 19 の後の値 | 第2引数の扱い | 改造用定義での件数 |
|---|---|---:|
| 05 | 通常の表の前半から移動先を選ぶ | 2 |
| 06 | 同じ表の後半から選ぶ。ただし FF は直前に保存した情報を読む経路 | 3（FF は0） |
| 0E | 別の表から選ぶ | 6 |

件数は Taeveril の[置換定義370〜380行](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L370-L380)で各行の最初の 15 に続く 19 を再集計したもの。原作での使用回数は不明。06 の例外は逆アセンブル資料のみで確認した。

1. **移動先を選ぶ。** [分岐処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10327-L10351)で3値が[共通入口](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10389-L10392)に合流する。[参照先の選択](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5102-L5143)では、05 と 06 は同じ表の異なる領域、0E は別の表を使う。06 の FF は表の読み出しと新たな退避を飛ばす。
2. **現在地を保存し、次の状態を設定する。** [退避と読み出し](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5144-L5215)はマップの参照先と位置に関係する情報を4バイト単位で扱う。退避時に一部の値を加工するため、復帰時に同じ座標・向きになるとは断定できない。ここでの4バイトは、15 が読み飛ばすスクリプト上の4バイトとは別のデータ。
3. **画面を更新する。** [共通処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4917-L4953)は[パレットのフェード](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L11129-L11163)を行い、[選んだマップの情報](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L5218-L5233)を読む。タイルセットやNPC画像の読み込みを省く分岐もあるが、どちらもタイルマップの表示を再設定する。最後に[垂直帰線待ちを含む処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L10819-L10842)から[マップのスプライト表示更新](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L4866-L4870)を呼ぶ。

この調査で追えたのは移動先の選択と表示更新。NPCを一歩ずつ動かす制御、個々の移動先の地名、同一マップ内での利用、06・FF が実際に使われる場面は未確認。ROMは実行していない。

## 変数番号の対応はどこまで分かるか

- **読み書きの構造**　[変数の参照位置を決める処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1053-L1093)は番号の下位5ビットを使う。16バイトに32個の値を収め、偶数番号が上位4ビット、奇数番号が下位4ビットを使う。これはこの処理の範囲で、ゲームの全変数の数ではない。
- **番号の照合**　Taeveril の[変数メモ Ver 2](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt)は0〜31の連番。特に[変数24](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt#L308-L330)と[同じ作者のコメント](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2R_manager_world.py#L337-L341)では、14 の第1引数 18 を変数24と説明している。番号をそのまま指定する解釈と合う。コメントは実行結果ではない。
- **Mask について**　21件の第1引数は10種類で、番号2は3件。いずれも値15を検査しており、[離脱に関係する値4・5](https://github.com/Taeveril/FFL2-Randomizer/blob/525289c219dbd6d55d357531447a72282b84c99a/FFL2_variables.txt#L48-L59)の判定例にはならない。原作の離脱処理で 15 が使われるか、別の場所でイベントが選択されるかは未確認。

## 一覧の読み方

[通常の分類処理](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L1245-L1292)に入った先頭値を16進で表す。4E 以降の文字処理、戦闘用命令表は集計外。各行のリンクは処理の入口付近。範囲末尾は命令の終端を示さない。

- **名称あり** 1枠。ゲーム上の目的を表す解析者のラベルが別バンクの入口名とも対応。
- **動作** 36枠。位置移動や比較など、局所的な働きを説明できる。変数の用途や副作用まで確定した意味ではない。
- **部分** 41枠。参照や呼び出しなどの手掛かりのみ。ゲーム上の役割は保留。

| 値 | 判定 | 読み取れたこと | 根拠行 |
|---|---|---|---|
| `00` | 動作 | 反復処理を抜ける。条件次第で入力待ちを伴う。0E と同じ入口 | [2007-2026](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2007-L2026) |
| `01` | 動作 | テキスト位置を1進める | [2510-2516](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2510-L2516) |
| `02` | 動作 | テキスト位置を1戻す | [2518-2524](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2518-L2524) |
| `03` | 動作 | 行位置を1行戻す | [2526-2552](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2526-L2552) |
| `04` | 動作 | 行位置を1行進める | [2536-2552](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2536-L2552) |
| `05` | 動作 | 次の行に移動。スクロール処理を含む | [2573-2606](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2573-L2606) |
| `06` | 動作 | 05 の処理を2回通る | [2569-2606](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2569-L2606) |
| `07` | 動作 | 次の1バイトを文字出力側へ渡す | [2358-2360](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2358-L2360) |
| `08` | 部分 | 入力値から表を参照し別バンクを読む | [2405-2432](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2405-L2432) |
| `09` | 部分 | 別バンクの処理と条件付きリセットを含む | [2717-2751](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2717-L2751) |
| `0A` | 部分 | 固定の別データに読み取り位置を切り替える | [2702-2714](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2702-L2714) |
| `0B` | 動作 | キーを離すのを待ち、入力検出後に再度解放を待つ | [2331-2339](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2331-L2339) |
| `0C` | 部分 | カーソル初期化とウィンドウ処理 | [2608-2634](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2608-L2634) |
| `0D` | 部分 | 条件付きで垂直帰線を待ちマップの表示情報を転送 | [2636-2650](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2636-L2650) |
| `0E` | 動作 | 00 と同じ入口。使い分けは不明 | [2007-2026](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2007-L2026) |
| `0F` | 部分 | テキスト位置を設定してウィンドウを描画 | [2652-2677](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2652-L2677) |
| `10` | 部分 | 表示用のOAM転送 | [2342-2345](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2342-L2345) |
| `11` | 部分 | 追加読み取りとOAM転送 | [2347-2356](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2347-L2356) |
| `12` | 動作 | 4ビット値を増加、15で止まる | [2033-2056](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2033-L2056) |
| `13` | 動作 | 4ビット値を減少、0で止まる | [2041-2056](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2041-L2056) |
| `14` | 動作 | 指定した変数に次の値の下位4ビットを書く | [2059-2063](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2059-L2063) |
| `15` | 動作 | 4ビット値が指定範囲外なら4バイト飛ばす | [2143-2160](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2143-L2160) |
| `16` | 動作 | 判定結果が非ゼロなら4バイト飛ばす | [2210-2223](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2210-L2223) |
| `17` | 部分 | 複数領域の検索結果に応じて4バイト飛ばす | [2097-2119](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2097-L2119) |
| `18` | 動作 | 指定ビットを立てる | [2066-2094](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2066-L2094) |
| `19` | 部分 | 別スクリプト・別バンク処理・可変長の読み取りに分かれる。復帰位置は上記参照。日本語通常版の[種類0Bによる入手](PHASE-1.md#種類0bと持ち物の入れ替え) | [3762-3794](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3762-L3794) |
| `1A` | 動作 | 比較値に1を加えた8ビット値以上なら4バイト飛ばす | [2163-2170](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2163-L2170) |
| `1B` | 動作 | 選んだ項目の下位4ビットが0なら4バイト飛ばす | [2173-2181](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2173-L2181) |
| `1C` | 部分 | 引数で表を参照 | [3026-3042](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3026-L3042) |
| `1D` | 部分 | 条件に応じて別の読み取り処理に移る | [3328-3349](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3328-L3349) |
| `1E` | 部分 | 共通処理を経て出力側へ移る | [3514-3527](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3514-L3527) |
| `1F` | 部分 | 引数で参照位置を計算 | [2914-2936](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2914-L2936) |
| `20` | 動作 | 状態を書き、次の値を文字分類を経ずに命令表へ渡す | [2889-2893](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2889-L2893) |
| `21` | 動作 | 引数の範囲で処理を選択。追加読み取りのある経路あり | [2963-2979](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2963-L2979) |
| `22` | 部分 | 引数の範囲によって参照先を切り替える | [3067-3088](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3067-L3088) |
| `23` | 部分 | 引数を読んで条件分岐。2B と同じ入口 | [3358-3376](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3358-L3376) |
| `24` | 部分 | 状態に応じて2つの参照元から選ぶ | [3270-3284](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3270-L3284) |
| `25` | 部分 | 共通処理を呼ぶ。表示対象不明 | [3305-3326](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3305-L3326) |
| `26` | 動作 | 表の値を最大99に制限し数値処理に渡す | [3482-3498](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3482-L3498) |
| `27` | 動作 | 27–2A で異なる参照元を選び共通の数値処理へ | [3455-3498](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3455-L3498) |
| `28` | 動作 | 27 と同系統。参照元が異なる | [3459-3498](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3459-L3498) |
| `29` | 動作 | 27 と同系統。参照元が異なる | [3463-3498](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3463-L3498) |
| `2A` | 動作 | 27 と同系統。参照元が異なる | [3468-3498](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3468-L3498) |
| `2B` | 部分 | 23 と同じ入口。使い分け不明 | [3358-3376](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3358-L3376) |
| `2C` | 動作 | 固定位置の値を最大99に制限し数値処理に渡す | [3477-3498](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3477-L3498) |
| `2D` | 部分 | 条件に応じて参照位置を計算し改行処理へ | [2896-2912](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2896-L2912) |
| `2E` | 部分 | カウンターを進めて位置情報を扱う | [2381-2403](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2381-L2403) |
| `2F` | 部分 | 0A と同系統。読み取り先が異なる | [2697-2714](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2697-L2714) |
| `30` | 部分 | 引数で選んだ値を数値処理に渡す | [3592-3603](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3592-L3603) |
| `31` | 動作 | そのまま呼び出し元へ戻る。00 のループ脱出とは異なる | [2029-2030](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2029-L2030) |
| `32` | 部分 | 引数を読みウィンドウ処理を呼ぶ | [2856-2868](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2856-L2868) |
| `33` | 動作 | 2バイトの値をゼロ拡張し24ビット比較。減算またはゼロ化 | [2822-2839](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2822-L2839) |
| `34` | 動作 | [引数なし。仲間の枠1〜3を作成し、完了後に次の命令へ復帰](PHASE-1.md#命令34の仲間作成と復帰) | [2842-2853](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2842-L2853) |
| `35` | 部分 | 引数を使い共通出力処理へ | [3501-3512](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3501-L3512) |
| `36` | 動作 | 引数だけテキスト位置を進める | [2554-2566](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2554-L2566) |
| `37` | 動作 | 状態が非ゼロなら別のスクリプト開始処理へ | [2184-2189](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2184-L2189) |
| `38` | 部分 | 別バンクからデータをコピー | [2779-2802](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2779-L2802) |
| `39` | 動作 | 読んだ値を記録して通常の命令・文字分類に戻す | [2363-2378](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2363-L2378) |
| `3A` | 部分 | 条件により数値処理などに分かれる | [3605-3617](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3605-L3617) |
| `3B` | 部分 | テキスト位置の更新を含む | [3280-3303](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3280-L3303) |
| `3C` | 部分 | 0A と同系統。読み取り先が異なる | [2692-2714](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2692-L2714) |
| `3D` | 部分 | 0A と同系統。読み取り先が異なる | [2687-2714](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2687-L2714) |
| `3E` | 部分 | 別バンク呼び出し。用途不明 | [2804-2808](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2804-L2808) |
| `3F` | 部分 | 2バイトを読んで別バンク処理へ | [2811-2819](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2811-L2819) |
| `40` | 動作 | [引数1バイト。C31D〜C33C の指定ビットを消す](PHASE-1.md#命令40と4cの書き込み) | [2073-2094](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2073-L2094) |
| `41` | 部分 | 表から読み取り先を選び改行処理へ | [3181-3204](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3181-L3204) |
| `42` | 部分 | 条件付きでウィンドウ関連処理を呼ぶ | [3214-3228](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3214-L3228) |
| `43` | 動作 | 4項目のうち1つでもビット4が0なら4バイト飛ばす | [2122-2140](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2122-L2140) |
| `44` | 動作 | [日本版でも FFB0 が引数と異なると4バイト飛ばす](PHASE-1.md#命令44の再検査) | [2192-2198](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2192-L2198) |
| `45` | 動作 | 値が引数未満なら4バイト飛ばす | [2201-2207](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2201-L2207) |
| `46` | 部分 | バンク切り替えを伴う複数の呼び出し | [2765-2777](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2765-L2777) |
| `47` | 部分 | [引数なし。FF8C が FF 以外なら 0F:7AEE＋選択値の1バイトを FFB0 と C31A に書く](PHASE-1.md#命令47の選択結果と命令44) | [2870-2887](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2870-L2887) |
| `48` | 部分 | 2バイトを読んで別バンク処理へ。3F と呼び先が異なる | [2320-2328](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2320-L2328) |
| `49` | 部分 | セーブRAMを有効にして複数領域を参照。セーブ実行とは未確定 | [2245-2295](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2245-L2295) |
| `4A` | 部分 | 2箇所に定数を書き込む。用途不明 | [3738-3743](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L3738-L3743) |
| `4B` | 部分 | 18 の処理を呼んだ後に別処理へ | [2240-2242](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2240-L2242) |
| `4C` | 部分 | [引数なし。C354 に FF を書く。用途不明](PHASE-1.md#命令40と4cの書き込み) | [2234-2237](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2234-L2237) |
| `4D` | 動作 | 別バンク処理と入力待ちを経てリセットへ | [2226-2232](https://github.com/Bananattack/fflsaga2/blob/34d43d78982c7b83709554c0016c02c491011edf/rom0/code.asm#L2226-L2232) |

## 照合方法

固定版の3650〜3727行の DW 項目を出現順に0から数え、参照ラベルの定義行と本表のリンク先頭行を全件照合した。重複はラベル名で集計。機械的に確認したのは件数と対応関係で、説明文は静的な読み取りに基づく。ROMの実行や原作データの取り込みは行っていない。
