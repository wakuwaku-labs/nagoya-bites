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

## 追記 2026-12-02 15:05（最新。上の「次にやること」1〜4は済み・5以降はこちらを正とする）
### 済んだこと
- draft PR https://github.com/wakuwaku-labs/nagoya-bites/pull/850 （ブランチは push 済み・main に未合流・本番は未反映）
- 本番のビルドは 12/1 から npm test で停止中（月次の店の入れ替えで特集19本の顔の店が外れた）。生成（feature_face.js の resolveAll）・試験・見張り・写真の選び直しで直した（ADR 0086 の5）。npm test は 2397件中 1件だけ失敗（brand_policy の写しの照合。この Mac だけで CI では走らない・触らない）
- design-qa 1回目は不合格（重大2は特集一覧の「編集規約」「口コミ信頼度の読み方」の図）。図を外し、12月の特集の白飛び2枚（date・private-room）も替えた。2回目（直した所だけの再検査）を依頼済みで、結果は未確認
### 次にやること（順番どおり）
1. 済み: 再検査は合格（~/orca/projects/AI組織設計/design/qa-log/2026-12-02-1500-nb-3014-top-features-recheck.md・軽微2）。PR #850 は 2026-12-02 15:02 に squash 合流済み（main 72ca6ee725）。この worktree のブランチは合流済みなので、直しが要るときは origin/main から新しいブランチを切る
2. heartbeat 3014 --fence 1（20分ごと。切れていたら claim し直す）。build.yml の run 46821541670（15:02 開始・約15分）の結果を見る。`gh run view 46821541670`。待つときは見張り（Monitor / run_in_background の gh run watch）に任せる。失敗したら gh run view --log-failed で原因を直し、新しい PR で直す
3. 成功後、Pages の配信が済んだのを確かめ、本番 https://nagoya-bites.com/ と /features/ を shoot-web.mjs でスマホ・PC 撮影し、自分で見る（大きな写真は data/top_hero_approved.json の5枚のどれか。PC で消えて見えたら撮り直す）。12/1・12/2 のジャーナルも本番で開けるか確かめる
4. 証拠（前 /tmp/design-evidence/nb-3014-before・後 nb-3014-after3・本番）を ~/orca の下へ写す。qa-log の2件を AI組織設計 側でコミット（他の人の変更は含めない）
5. 残った軽い所見（qa-log の2件）を1件の課題に起票（ondine-ops を読んでから・重複を確かめる）
6. report 3014 --result ok（1行目「結果: 完了」）→ update 3014 --state done --reason … → release 3014 --fence 1。HANDOFF を done に
### 報告に書くこと
- 味噌煮込みの特集は掲載4店の写真が外観だけで替えられない／12/01 の金山の記事は使える写真がロゴ入りだけで文字のみ
- 写真の差し替えと別の軽い所見（今日の話題店の写真・斜めの明朝・札の読みにくさ など）は qa-log にあり未対応。合流後に1件の課題に起票する（ondine-ops を読んでから・重複を確かめる）
