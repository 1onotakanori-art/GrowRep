# ボスの絵

このフォルダに置いた WebP か PNG を、ビルド時に `BossArt.tsx` が読み込む。横長 4:3、背景は透明、800×600。

| ファイル | 使う場面 |
|---|---|
| boss_1.webp 〜 boss_5.webp | 立ち姿。体力が 80 / 60 / 40 / 20% 以下になるたびに次へ進む（傷つくほどムキムキになる） |
| boss_damage_1.webp 〜 boss_damage_5.webp | 投稿した直後の約1秒 |
| boss_recovery_1.webp 〜 boss_recovery_5.webp | 超回復。開いた直後と1分ごとに数秒 |
| boss_defeated.png | 倒した後の姿 |
| boss2_1.webp | 第二形態の立ち姿。無いときは、コードで描いた仮の絵で動く |
| boss2_2 / boss2_damage / boss2_recovery / boss2_defeated | 第二形態の本気の姿（体力が半分以下）、攻撃を受けた瞬間、超回復、討伐。無いものは boss2_1 で動く |
| boss2_shadow | boss2_1 の体だけを黒く塗った影。出てくる演出で重ねる。boss2_1 を替えたら作り直す |

- 立ち姿の5枚がそろっていないときは、コードで描いたボスを使う
- damage / recovery は、無い姿のところだけ立ち姿のまま動く
- boss_defeated.png が無いときは、boss_5.webp を暗くして傾ける
