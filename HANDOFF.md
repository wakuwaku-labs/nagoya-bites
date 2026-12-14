status: in_progress

# 重複している店の記録を統合する（Ondine #3024）

## 目的
build の重複統合が漏れた原因を直し、audit_duplicate_stores --check を通す。

## 完了条件
原因の特定と修正・監査が exit 0（未確認の組は1組ずつ根拠）・main へ合流・build.yml の監査が通る。

## できていること
- 前回の作業ブランチ bg/work-relay30241-bd36a2 を今の main に取り込んだ（前提の build 失敗は #894 で解消）

## 次にやること
再現・試験 → PR → 合流 → 本番確認 → report/done

## 試したが駄目だったこと
なし
