status: in_progress

# トップの写真をきれいな写真に差し替える（Ondine #3014・relay で受けた作業）

## 目的
本人の依頼「名古屋バイツのトップの写真を、もっときれいな写真にしてほしい」。トップの1画面目の大きな写真が「全席完全個室」の文字だらけの販促画像（囲い屋 金山店・幅660px）だった。

## 完了条件
本番 https://nagoya-bites.com/ のトップの大きな写真がきれいな料理写真に替わり、スマホ・PC で確かめ、結果を #3014 に report する。報告の1行目は「結果: 完了／一部／失敗／確認待ち」。

## できていること（ブランチ wakuwaku-labs/work-relay30141 にコミット・未合流・本番は未反映）
- 原因: 最新記事の顔写真を、誰も見ないまま自動で大きく出していた。
- 対策（ADR 0086）: `data/top_hero_approved.json` の目で見て合格した料理写真5枚だけを日替わりで出す。幅960px以上・消えた写真は出ない。
- 小さな行と「ジャーナル」のカードは、除外写真（11/18〜12/2 の15枚を追加）を同じ記事の別の写真に替える。
- 変更後の画面を撮影済み（まだ目で見ていない）: /tmp/design-evidence/nb-3014-after/（前: /tmp/design-evidence/nb-3014-before/）

## 次にやること
1. `node "/Users/katagirijakutou/orca/projects/各種案件＆媒体　管理ツール/tools/ondine-agent.mjs" heartbeat 3014 --fence 1`（切れていたら claim 3014 で fence を取り直す。20分ごと）
2. /tmp/design-evidence/nb-3014-after/top-sp.png と top-pc.png を自分で見る
3. design-qa を Skill design-standards の5節のひな形で呼ぶ（確認表 web・ブランド表 nagoya-bites）。不合格は1回だけ直す
4. 試験: npm test は 2396件中 2391 pass・5 fail。同じ5件が変更前のコミット（59abe21914）でも失敗（2395件中 5 fail）で、この変更が原因ではない（特集の顔3件・特集の冒頭1件・SNS分析ツールの写し1件）。合流の前に `gh run list --workflow build.yml` で、この失敗が本番のビルドを止めていないか確かめる（止めていれば、トップの反映もできないので先に直す）
5. origin/main を取り込み、`node scripts/build_journal_index.js` → npm test → PR → 合流（build.yml の走行中はマージしない）。本番を shoot-web で撮って確かめる
6. 証拠の画像（前・後・本番）を ~/orca の下へ写し、`report 3014 --result ok --body … --ref 絶対パス` → `update 3014 --state done --reason …` → `release 3014 --fence N`

## 試したが駄目だったこと
- 横長だけ・幅900px以上に絞ると候補が11枚しか無い（正方形の写真を 16:9 に切って見た）

## 守るルール・判断メモ
- 写真はホットペッパー公式の URL 参照だけ（加工・自ホスト・生成・ストックは不可・ADR 0078）
- 終わった催しの記事の写真は選ばない。鍋は until 2027-03-15
- 今日の話題店の写真（Google）は選ぶ仕組みが別なので触っていない

## 関連ファイル
scripts/build_journal_index.js・scripts/measure_hotpepper_photo_sizes.js・data/top_hero_approved.json・data/top_hero_excluded.json・tests/top_articles_first.test.js・docs/decisions/0086-top-hero-approved-photos-only.md

## 追記 2026-12-02 15:10（再開後）
- 本番のビルドは 12/1 から npm test の4件で失敗（12/1 の月次の店の入れ替えで、特集19本の顔の店が掲載から外れた／デート特集の冒頭の自動欄）。トップの反映の前に直す。
- やること: ①feature_face.js の代わりの写真を重ならないようにする ②試験を「代わりの写真も可」に ③19本の写真を目で選び直し data/feature_faces.json に書く（候補は scratch の cands.json） ④見張り check_feature_roster_health.js に「代わりの写真のまま」を足す ⑤frozen の試験から自動欄（季節・結論の店）を除く
- PC で大きな写真が消えて見えたのは撮影時の通信切れ（撮り直し /tmp/design-evidence/nb-3014-re/ では出た）
- 金山の記事の小さい写真2枚（P042452932・P036974788）はロゴ入りなので除外に足す
