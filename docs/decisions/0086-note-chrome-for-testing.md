# 0086 note の自動投稿は、普段の Chrome ではなく Chrome for Testing で動かす

- 日付: 2026-12-02
- 状態: 採用（0057 のログインの決まりはそのまま。投稿に使うブラウザだけを分ける）
- 関連: Ondine #3018 / scripts/lib/note_browser.js（pickEngine・takeNoteLogin）/ scripts/note_login.js（--sync）/ scripts/run_journal_local.sh / ADR 0057

## 背景
普段の Chrome の実行ファイルを裏で動かすと、macOS が「もう起動中」と見なし、本人がアイコンを押しても窓が出なくなる（2026-12-02）。検査用と仕込みまとめツールを分けたあと、note の投稿が残っていた。本人「名古屋バイツの note も分けて」。

## 決めたこと
1. note の投稿・数字の取得・見出し画像の描画は Chrome for Testing と `~/.config/nagoya-bites/note-profile-cft` で動かす。窓なしだと note が下書き作成を断るので、投稿のときに窓が出るのは今までどおり。
2. 渡すのは note.com の Cookie だけ。Google の Cookie は渡さない（0057 の了承の範囲）。専用プロファイルの写しで試し、NAGOYA BITES のままで、開き直しても残った。
3. note のログインが切れたときだけ、元の専用プロファイル（note-profile-own）を開き、必要なら Google から入り直して、note の分を受け取る。手で渡すときは `node scripts/note_login.js --sync`。
4. 朝の投稿が1回目に失敗したら、2回目は元のブラウザ（`NOTE_BROWSER=chrome`）でやり直す。Chrome for Testing が無い端末も元のブラウザに戻る。
5. 偽のキーチェーンのまま使う（実物だと許可の窓が出て自動実行が止まりうる）。置き場所の権限は 700。

## 選ばなかった案と理由
- 元の専用プロファイルをそのまま Chrome for Testing で開く: 暗号の鍵が違い、ログインが消える（仕込みまとめツールの写しで確認）。
- Google のログインも移す: 了承の範囲を超える。

## 見直す条件
- note が Chrome for Testing からの投稿を断るとき（2回目のやり直しが続く）。戻すときはこの変更を git revert する。
