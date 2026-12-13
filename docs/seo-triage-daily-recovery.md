# SEO日次トリアージ 止まったときの回収手順

> 2026-12-13 から、判定は Mac の launchd `com.nagoyabites.triage` が動かす（`docs/decisions/0089`）。
> 「最新の1通」ではなく「まだ判定していないレポートすべて」を処理するので、
> **止まっていた間の分も、1回動かせばまとめて回収される**。1通ずつ貼り付ける必要は無い。

## いつ使うか

`seo-triage-daily-watchdog.yml` が Issue を起票したとき（`stale_daily`）。

## 手順

1. ログの最後を見る: `~/nagoya-bites/.local-logs/triage-日付.log`（失敗の理由が1行で出る）。ログが無ければ `~/.cache/nagoya-bites/triage/launchd.log`。
2. 登録を確かめる: `launchctl list | grep nagoyabites.triage`。出なければ `bash ~/nagoya-bites/scripts/install_triage_launchd.sh`。
3. ログイン切れ（401・Please run /login）なら、claude を対話起動してログインする。
4. 1回動かす: `launchctl kickstart gui/$(id -u)/com.nagoyabites.triage`
5. 数分後に main を取り込み、`node scripts/check_seo_triage_daily_health.js` が「✅ 健全」になることを確かめる。
   GitHub Actions で seo-triage-daily-watchdog を手動で動かすと、開いている Issue が閉じる。

## Gmail の検索の注意

- 件名の絵文字は付けない（`subject:"NAGOYA BITES 日次レポート"`）。絵文字の有無で結果が変わる日がある（SEO-152）。
- ゴミ箱も見る（`in:anywhere`）。
- 定期実行はこの形で検索する。`.claude/commands/seo-triage.md` の Step 0 の検索語（`newer_than:2d`）は手動用で、定期実行では使わない。
