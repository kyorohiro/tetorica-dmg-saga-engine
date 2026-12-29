# 魔界塔士Sa・Ga　日本語GB版の識別と解析ツール

[調査記録](README.md) · [肉による変身](MEAT.md) · [資料と利用条件](SOURCES.md)

2026-12-30。公開資料の照合。カートリッジやROMの実測、配布ツールの実行は行っていない。

## 画面から区別できること

初代で変身前後のHPや能力回数を比較する際は、まずステータス画面の表記を記録する。[RRPG の基本情報](https://rrpg.jp/saga/basic.html)と[サガ用語辞典の「バージョン異同」](https://wikiwiki.jp/sagadic/【バージョン異同】)で判別方法が一致する。後者には戦闘中の補助的な目印もある。

| 観察箇所 | 前期 | 後期 | 情報源 |
|---|---|---|---|
| ステータスの項目 | ちから | こうげき | 両資料 |
| 戦闘の「たたかう」と食肉時の「たべない」の右側 | 後期の追加空白なし | 1文字分の空白あり | サガ用語辞典のみ |

食肉時の表示差は、回復処理に差がある根拠にはならない。文字だけの記録では空白を判別しにくいため、判別不能なら版を未確認とする。RRPG は攻略の基準を原則前期と明記している。別機種の移植版は比較対象から外す。

## カートリッジの情報と照合するには

[Game Boy hardware database のGB一覧](https://gbhwdb.gekkio.fi/cartridges/gb.html)で Makai Toushi Sa-Ga (Japan) を検索すると、通常項目に [DMG-SAJ-0](https://gbhwdb.gekkio.fi/cartridges/DMG-SAJ-0/)、Rev 1 に DMG-SAJ-1 がある。調査時点で後者は登録例が0件だった。

この一覧だけでは、どの個体でどの表記が出たかは分からない。同じ個体について画面と識別情報を記録できるまでは、資料の「前期・後期」とデータベースの番号を別々の欄で扱う。画面表記から番号を補完しない。

## 先行ツールの対応範囲

[Tower Reversed の配布案内](https://towerreversed.neocities.org/projects)で用途を確認した。

| ツール | 作者が明示した範囲 | 未確認 |
|---|---|---|
| Fledermaus 1.03 | 初代GB版の日英両タイトル向けのROMエディター | 日本版の前期・後期それぞれの対応、変身関係の編集範囲 |
| Speisemaus 1.00 | 初代と2の日英タイトルを対象とする複数版対応の変身計算機 | 日本版の個別リビジョン、HP・能力回数の扱い |

Fledermaus の配布名は [ffldm103.zip](https://icedrive.net/s/ffRVQSkhWgGX5DQFhtR8w5x84NV6)。配布ページでファイル名まで確認した。作者ページの FFL Chaoseum の説明書は別製品用。Fledermaus の独立した説明書は同ページで見つからず、ZIP内の説明書と利用条件は未確認。Speisemaus の複数版対応を Fledermaus の対応保証に流用しない。
