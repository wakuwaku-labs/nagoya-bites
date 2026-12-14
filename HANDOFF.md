status: in_progress

# 重複している店の記録を統合する（Ondine #3024）

## 目的
build の重複統合が漏れた原因を直し、audit_duplicate_stores --check を通す。

## 完了条件
原因の特定と修正・監査が exit 0（未確認の組は1組ずつ根拠）・main へ合流・build.yml の監査が通る。

## できていること
- 本体の直し（統合前の住所補完・確かめた記録）は PR #905 で main に入り、本番の build.yml 2回で監査が通過（2026-12-14）
- 追加: placeId が外れて二重に戻っていた組（傳DEN・結う）と店名変更で外れた組（SCENE SAKAE）を統合、特集 banquet のリンクと値を直した

## 次にやること
PR 合流 → build.yml 確認 → report/done（Ondine #3024）

## 試したが駄目だったこと
作業フォルダで npm test を流すと node_modules が無く note の試験13件が落ちる（node_modules のある作業コピーでは 0 fail）
