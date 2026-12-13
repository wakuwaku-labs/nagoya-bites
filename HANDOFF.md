status: in_progress

# X の自動投稿を毎日 18:00 に出す（Ondine #3598・PR #895）

## 目的
本人の指示（2026-12-13「18:00代の投稿でいいです」）で、X の自動投稿を 11:30 から 18:00 に変える。

## 完了条件
PR #895 が main に入り、合流した後の最初の投稿が 18:00 台に出たことを data/x_post_log.json で確かめる。

## できていること
- postSlot を 18:00 に・x-post.yml の待つジョブを分割・見張り役の猶予を投稿枠から数える・判断 0088・試験の追加
- X の支出上限は本人が 30 ドルに上げた（画面で確認済み）。投稿が通るかは未確認

## 次にやること
- PR #894（サイト更新の直し・本人の返事待ち）が入り main のビルドが成功したら、main を取り込み、npm test が全件通ることを確かめて PR #895 を合流
- 朝の公開（9時台）より前に合流できれば、その日から 18:00。間に合わなければその日は 11:30

## 試したが駄目だったこと
なし

## 守るルール・判断メモ
- npm test の1件（写真なしの店が基準より増えた）は main で 12-06 から落ちている別件。基準値は上げない
- 手で X に投稿しない（gh workflow run x-post.yml も使わない）
- 施策 #22 は根拠が Instagram の数字だったので別の会話が取り下げる。18:00 は本人の判断

## 関連ファイル
docs/decisions/0088-x-post-slot-1800.md / data/x_post_policy.json / .github/workflows/x-post.yml / scripts/x_post_wait.js / scripts/check_x_post_health.js
