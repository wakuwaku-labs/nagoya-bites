status: done

# note 自動投稿の Chrome を分ける（Ondine #4161）

## 目的
note の自動投稿が、本人の普段の Chrome を使わないようにする。

## 完了条件
分けたブラウザで note に NAGOYA BITES として入れ、main に合流し、翌朝の投稿が分けたブラウザで出る。

## できていること
- 原因: 12/11 に共有の置き場所から Chrome for Testing が消え、12/12〜12/27 は普段の Chrome に戻っていた
- 専用の置き場所・投稿前の入れ直し・見張り役の知らせ（docs/decisions/0086 の追記）。PR #954
- 窓ありで開いて、NAGOYA BITES のログインと com.google.chrome.for.testing（別アプリ扱い）を実測
- main で落ちていた誘導ページへのリンク2ページも直した

## 次にやること
- 12/28 朝の投稿の後、data/note_post_health.json の browser が test か確かめる（chrome なら見張り役が Issue を出す）

## 試したが駄目だったこと
- 投稿の直前に自動で入れ直す作り: 回線が遅いと持ち時間を使い切る

## 守るルール・判断メモ
- 記事の図の描画（scripts/lib/og_figure_png.js）は note ではないので範囲外（普段の Chrome のまま）

## 関連ファイル
scripts/lib/note_browser.js / scripts/note_login.js / scripts/post_note.js / scripts/run_journal_local.sh / scripts/check_note_post_health.js
