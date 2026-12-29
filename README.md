# tetorica-dmg-saga-engine

GB版『魔界塔士Sa・Ga』と『Sa・Ga2 秘宝伝説』のゲームシステムを調べ、RPGの内部状態を可視化するための調査ノート。

[Phase 1 日本版の調査](docs/PHASE-1.md) · [Phase 0 総括・次の試作](docs/PHASE-0.md) · [初代と2の比較](docs/COMPARISON.md) · [調査記録](docs/README.md) · [先行研究・作者・ライセンス](docs/SOURCES.md) · [調査の残件](docs/TODO.md)

## ローカルのROM置き場

このリポジトリのルートを基準に `w/roms/` を使用する。`w/` は Git の管理対象から外し、ROM は配布物にも含めない。

調査の基準は『Sa・Ga2 秘宝伝説』日本版の通常版（Rev 0、256 KiB）とする。英語版の先行研究との対応は個別に確認する。

## NPC 配置ビューアー

リポジトリ直下で次を実行し、[ローカル画面](http://127.0.0.1:8080/)を開く。公開範囲は viewer ディレクトリだけ。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory viewer
```

「ROM を開く」で手元の Sa・Ga2 日本版 Rev 0 を選ぶ。最初の 07:56CB で状態 18 を 0 から 14 に変え、候補 5・13 と 17・18 の枠を比較できる。状態は別のマップにも引き継ぎ、初期化で全てゼロに戻る。座標図の点または表の行を選ぶと候補の番地が分かる。同じ位置の点は繰り返しクリックすると切り替わる。

座標は初期配置の下位6ビットを表示する。地形はROMの描画命令から静的に展開する。「地形 · $00」「地形 · $20」で表示層を選び、NPCの表示と2倍拡大を切り替えられる。移動中の補正、ゲーム進行の自動再現は未対応。資料と静的解析の範囲は [Phase 1](docs/PHASE-1.md) を参照。

- 合成データでの検査は Node.js 22 以降で `node --test tests/*.test.mjs` を実行。
- 手元に Playwright と Chromium、基準 ROM がある場合は `node tests/check_viewer.mjs` で画面も検査できる。
