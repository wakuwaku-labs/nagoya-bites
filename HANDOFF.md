status: blocked

# 重複している店の記録の統合（Ondine #3024）

## 目的
12月の店の入れ替え後に残った重複を統合し、監査を通す。

## 完了条件
統合漏れの原因を直す／`node scripts/audit_duplicate_stores.js --check` が通る（確認できない組は根拠を残す）。

## できていること
- 原因: 住所の補完が統合の後にあり、区の判定に使う住所が無い・手書きエリアの区が誤る組が漏れていた
- 修正と判定の記録（data/store_duplicate_reviewed.json）をブランチ bg/work-relay30241-bd36a2（8552052324）に push。本番の順を再現した監査は exit 0

## 次にやること
#3240（試験「写真なしの店の割合」が main でも失敗）が直ったら main に合流し、build.yml の監査が通ることを確かめる。

## 試したが駄目だったこと
なし

## 守るルール・判断メモ
試験が落ちている間は合流しない。基準値は緩めない。

## 関連ファイル
scripts/lib/store_dedup.js・build.js・scripts/audit_duplicate_stores.js
