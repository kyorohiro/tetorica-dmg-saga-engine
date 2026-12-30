# Phase 3　渡し場のデータを差し替える

[灯台の渡し場](engine/) で「書き出す」を押すと、[標準の JSON](engine/ferry.json) と同じ形式のファイルを保存できる。
まず scripts.guard の最初の SAY を「おはよう！」に変え、UTF-8 で保存して「JSON を開く」を押す。
A で渡し守に話すと変更を確認できる。会話中に JavaScript と C / WASM を切り替えても続きから操作できる。

読み込みに成功すると最初から始まる。「最初から」は現在の地図を維持し、「標準に戻す」は標準の地図を読み直す。
出力対象は地図、初期配置、イベント。プレイ中の座標・所持品・履歴は含まない。外部ファイルの選択はページを閉じると解除される。

## 自作形式 tetorica-field-1

渡し場の仕組みを変更するための試作。最大 128 KiB。既存作品とのバイナリ互換性はない。

- start は map、左上原点の x と y、facing（up / down / left / right）。
- maps は river と cape の2枚。各地図に name、rows（横16 × 縦10）、npc（name、x、y、script）、exit（スクリプト名）を置く。
- 地面は .、道は :、花は f。木 T と水 ~ は通行不可。橋 = は pass で開通。&lt; と &gt; に進むと exit が起動する。
- 家 H は横2 × 縦2、灯台 L は横2 × 縦3。灯台の左右には光のため1マス以上空ける。開始地点と移動先は地面・道・花のうち NPC と重ならない場所。
- scripts は最大16本。名前は英小文字で始まる英小文字・数字・下線の31文字以内。各スクリプトは最大64命令、最後は END。PC は配列の先頭を0とする。

| 命令例 | 動き |
| --- | --- |
| `["HAS","pass",5]` | 通行証があれば PC 5 へ |
| `["IF","light",8]` | light または report の指定フラグが立っていれば指定 PC へ |
| `["GIVE","pass"]` | 通行証を渡す |
| `["SET","report"]` | light または report を立てる |
| `["SAY","おはよう！"]` | 入力待ち。自作かなフォントで各行17文字、2行まで。全体で64件まで |
| `["WARP","cape",1,5]` | 指定位置へ移動する |
| `["END"]` | イベントを終える |

分岐先は同一スクリプト内の前方の命令に限定。読み込み時に両マップの橋・灯台の全状態で各会話を描画し、タイル上限も検査する。
地図の行き止まりやイベント達成可否は未判定。内部状態の項目と絵柄は渡し場専用。

## 検証

ブラウザーでは [検査と変換](engine/project.mjs) を通したデータを WASM のメモリに渡す。配列の順序は [C 側](../engine/ferry.c) と共有する。ネイティブ C99 はビルド時に同じ JSON を選択する。

```sh
mkdir -p w/build
node tools/build_ferry.mjs docs/engine/ferry.json > w/build/ferry.h
cc -std=c99 -Iw/build engine/field.c engine/video.c engine/ferry.c -o w/build/ferry
echo a | w/build/ferry > w/build/first.pgm
node --test tests/field*.test.mjs tests/visits.test.mjs
node tests/check_engine.mjs
```

標準の624フレームを比較。変更した地図・会話・分岐で JS と WASM の状態、VRAM、OAM を比較した。
別途、cape の (10,5) から上向きで始めて keeper の PC 2 を「ぱんだ！」に変更し、A 直後の23,040画素が JS とネイティブ C99 で一致した。
Chromium ではダウンロード、再読込、分岐エラー時の会話維持、標準への復帰を確認した。
