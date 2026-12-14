status: done

# X の自動投稿を毎日 18:00 に出す（Ondine #3598 → 確認 #3603・PR #895）

## 目的
本人の指示（2026-12-13「18:00代の投稿でいいです」）で、X の自動投稿を 11:30 から 18:00 に変える。

## 完了条件
PR #895 が main に入り、合流した後の最初の投稿が 18:00 台に出たことを data/x_post_log.json で確かめる。

## できていること
- PR #895 は main に合流（a1858ff9・docs/decisions/0088）
- 12-14 の記事は 18:01:20 JST に posted（https://x.com/i/status/2132400533604536538）。公開の push で始まった実行 49184873697 の wait1（09:25〜14:25）→ wait2（14:25〜18:00）→ post（18:00〜18:01）がすべて成功。直しは不要

## 次にやること
なし

## 試したが駄目だったこと
なし

## 守るルール・判断メモ
- 手で X に投稿しない（gh workflow run x-post.yml も使わない）
- 18:00 は本人の判断

## 関連ファイル
docs/decisions/0088-x-post-slot-1800.md / data/x_post_policy.json / .github/workflows/x-post.yml / scripts/x_post_wait.js / scripts/check_x_post_health.js
