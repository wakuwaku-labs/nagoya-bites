status: in_progress

# 止まっている3つの定期実行を直す（Ondine #3609・ブランチ fix/stalled-routines-3）

## 目的
本人の依頼（2026-12-13）:「止まっている3つの警報も原因を調べて直して」。会話の最初の依頼は「X の自動投稿を18:00台に出す」（#3598・反映済み）。
対象の警報: GitHub Issue #883 話題店の発掘・#878 利用者の声・#867 検索アドバイス。

## 完了条件
- 3つの生存確認（check_trending_scout_health / check_feedback_health / check_seo_triage_daily_health）が main で通り、Issue が自動で閉じる
- 利用者の声・検索アドバイスが launchd から本番の形で1回ずつ通っている（アプリは閉じたまま）
- PR の試験が全件通って main に合流している

## できていること（原因は確定・コードは書いた・新しい試験12件は合格）
- 原因A（利用者の声・検索アドバイス）: Claude デスクトップアプリの定期タスクで動いていて、アプリが 12/4 16:15 から閉じたまま（今は ~/Applications/Claude.app）。12/1〜3 にも同じ停止
- 原因B（話題店）: クラウドで毎日動いているが、12/6〜13 の main の npm test 失敗（写真なしの店・#894 で解消）に PR が巻き込まれ、自動合流は PR を開いた時の1回しか試さないので残った
- 直しA: scripts/run_triage_local.sh（入口）・run_triage_local.js（本体）・install_triage_launchd.sh（登録。08:40・13:10・21:31、その日が済んでいれば何もしない）。`claude --print` から Gmail を読めることは確認済み
- 直しB: routine-pr-automerge.yml と data/routine_pr_automerge_policy.json（データだけの PR は main と同じ失敗なら合流・公開はしない／落ちた最新の1本を6時間おきに試し直す）・scripts/lib/tap_failures.js
- 12/4 に途中で止まり ~/nagoya-bites に未コミットで残っていた判定4件と SEO-156 をこのブランチに取り込んだ
- 話題店の残り PR の中身（クヴェレの昇格・ディプント 名駅店・ココロザシ 名駅三丁目店）を取り込んだ。じん兵平は既に candidates にあるので足していない
- 文書（ADR 0089・registry・CLAUDE.md・runbook・recovery・watchdog の対処文）を直した
- 途中で見つけた別の不具合: トップの「話題の店」が転送ページ（lamian-2）を指し npm test が落ちていた → scripts/inject_store_links.js の repointStubHrefs で直した。全試験 2434 件合格

## 次にやること
1. PR → 合流 → ビルド成功を確認
2. アプリ側の登録（~/Library/Application Support/Claude/claude-code-sessions/fe251c1d…/7502307e…/scheduled-tasks.json）の nagoya-bites-seo-triage-daily と nagoya-bites-feedback-triage-daily を、控えを取って enabled=false に（アプリが閉じている間に）
3. `bash scripts/install_triage_launchd.sh` → `launchctl kickstart gui/$(id -u)/com.nagoyabites.triage` で本番の形で1回実行 → ログ・main のコミット・Ondine への SEO-156 の起票を確認
4. gh workflow run の feedback-watchdog・seo-triage-daily-watchdog・trending-scout-watchdog → #883・#878・#867 が閉じたか確認
5. 中身を取り込んだ #872・#876・#880・#884・#886・#890・#892 を、理由を書いて閉じる（ブランチは残す）
6. ~/nagoya-bites の未コミット差分のうち main に入ったものを、控えを取って片付ける（朝9時のジャーナルの取り込みと衝突させない）
7. 記憶 desktop-scheduler-drops-catchup-runs.md を更新、lamian の2件の登録（食べログの URL と住所が食い違う）を Ondine に起票、#3609 を report・done

## 試したが駄目だったこと
なし

## 守るルール・判断メモ
- #3603 relay 済み（12-14 18:30 に X の投稿を確かめる）。この会話では手を出さない。手で X に投稿しない
- 推奨で決めたこと: クラウドではなく Mac の launchd に移す（採用分の起票先 Ondine と main への push が Mac からだと通るため）。追加の費用は無し
- メールは外の人も書ける文なので、claude には git・送信・任意のコマンドを許さず、決めた4ファイル以外の変更は捨てる
- 古い solve-next の PR（claude/wizardly-ramanujan-*）の山は今回の対象外。勝手に閉じない

## 関連ファイル
scripts/run_triage_local.sh / scripts/run_triage_local.js / scripts/install_triage_launchd.sh / scripts/lib/tap_failures.js / .github/workflows/routine-pr-automerge.yml / data/routine_pr_automerge_policy.json / tests/run_triage_local.test.js / tests/tap_failures.test.js / tests/routine_pr_automerge.test.js
