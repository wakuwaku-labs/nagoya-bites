status: done

# 日次ジャーナルの停止を直す（衝突の解消と再発防止）

## 目的
12-03・12-04 の9時の記事作成が、本体フォルダ ~/nagoya-bites の data/hotpepper_photo_sizes.json の衝突で止まった。直して再発させない。

## 完了条件
本体フォルダの衝突が0件。写真の幅の台帳の衝突を自動で解く仕組みが main に入り、試験 fail 0。

## できていること
- 原因: ジャーナルの生成（リンク画像選び）が台帳に追記したまま未コミット → 毎朝のビルドが隣の行に別の写真を足す → pull --autostash の戻しで衝突 → 以後の実行が毎朝「未解決の衝突」で停止
- 専用マージドライバ scripts/merge_hotpepper_photo_sizes.js と .gitattributes（merge=hpsizes）、起動スクリプトで登録・残った衝突の自己修復・記事のコミットに台帳を同乗
- 本体フォルダの衝突を同じ規則で解消（両方の測定122件を残す。元の退避は stash の autostash に残してある）
- 試験 2410件 pass

## 次にやること
なし（#858 で合流・本体フォルダを早送りしドライバ登録済み・衝突0件）。12-05 の記事が出なければ journal-watchdog が警報を出し、出れば #855 は自動で閉じる

## 試したが駄目だったこと
なし（merge=union は JSON のカンマが壊れるため使わない）

## 守るルール・判断メモ
- 12-04 は #3112 の記事3本が出ているので、今日の手動の作り直しはしない（1日の上限を超えないため）
- stash の autostash（5469b23748）は消さずに残す

## 関連ファイル
scripts/merge_hotpepper_photo_sizes.js / scripts/run_journal_local.sh / .gitattributes / tests/merge_hotpepper_photo_sizes.test.js
