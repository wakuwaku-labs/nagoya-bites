status: done

# 12-11 の note 記事を公開する（ブランチ fix/note-draft-resume-eyecatch）

## 目的
本人の依頼（2026-12-14）:「12-11を公開して」＝下書きのまま残っていた note の記事「味噌おでん・どて煮の居酒屋、駅から歩いてすぐの4選」。

## 完了条件
note で公開済み（見出し画像・写真カード・タグつき・二重投稿なし）。同じ失敗が朝の自動投稿で繰り返さない。

## できていること
- 12-14 01:47 に公開: https://note.com/nagoya_bites/n/n64366834e173 （見出し画像あり・カード9枚・タグ5個）。台帳（~/nagoya-bites/data/note_post_log.json）は live
- 失敗の原因: note が本文の Instagram カードの説明文のタグを自動で全部入れ（46個）、上限30個を超えて投稿を断った。断る小窓を閉じないので画面が固まり、時間切れに見えていた
- 直し（scripts/post_note.js・ADR 0090 の5〜7）: 選んだタグ以外を外す／小窓を閉じて文面を失敗の理由に残す／残った下書きに見出し画像が無ければ入れる。試験 2452 件合格

## 次にやること
なし

## 試したが駄目だったこと
- 直す前の post_note.js で下書きの公開だけをやり直す → 同じ所で固まった（タグの上限）

## 守るルール・判断メモ
- data/note_post_health.json は 12-13 の記録のまま（最後の1件だけを持つファイルなので、12-11 で上書きしない）

## 関連ファイル
scripts/post_note.js / tests/note_post_slow_upload.test.js / docs/decisions/0090-note-slow-upload-retry.md
