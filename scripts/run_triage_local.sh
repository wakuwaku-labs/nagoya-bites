#!/bin/bash
# NAGOYA BITES — 「利用者の声」と「検索アドバイス」の判定を Mac の定期実行（launchd）で回す入口。
#
# なぜ必要か（docs/decisions/0089）: 以前は Claude デスクトップアプリの定期タスクで動かしており、
# アプリが閉じている間は1回も動かなかった（2026-12-01〜03・12-04〜13 に停止）。launchd はアプリと無関係に起動し、
# スリープで逃した回も起きた時に実行する。
#
# 起動: ~/Library/LaunchAgents/com.nagoyabites.triage.plist（08:40・13:10・21:31）。3つの枠のうち、その日の分が
# 済んでいれば何もしない。登録は scripts/install_triage_launchd.sh。
# メインの作業フォルダ（~/nagoya-bites）の作業ツリーには触らない。origin/main の写しを毎回作って使い、終わったら消す。
set -uo pipefail

REPO="${TRIAGE_REPO:-$HOME/nagoya-bites}"
BASE="$HOME/.cache/nagoya-bites/triage"
WT="$BASE/worktree"
LOCK="$BASE/lock"
LOG_DIR="$REPO/.local-logs"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
unset ANTHROPIC_API_KEY            # サブスク認証で動かす（従量課金にしない）
export DISABLE_AUTOUPDATER=1 AUTOPILOT_GIT=off AUTOPILOT_FINAL_REVIEW=off
mkdir -p "$BASE" "$LOG_DIR"
LOG="$LOG_DIR/triage-$(TZ=Asia/Tokyo date +%Y-%m-%d).log"
exec >>"$LOG" 2>&1 </dev/null
log() { echo "[$(TZ=Asia/Tokyo date '+%F %T')] $*"; }
log "---- 開始"

# 同時実行の防止。持ち主のプロセスがもう無ければ引き継ぐ
if ! mkdir "$LOCK" 2>/dev/null; then
  OLD="$(cat "$LOCK/pid" 2>/dev/null || echo "")"
  if [ -n "$OLD" ] && kill -0 "$OLD" 2>/dev/null; then log "別の実行中（PID $OLD）のため終了"; exit 0; fi
  log "前回の残りのロックを引き継ぐ（PID ${OLD:-不明}）"
fi
echo $$ >"$LOCK/pid"
cleanup() {
  git -C "$REPO" worktree remove --force "$WT" 2>/dev/null || rm -rf "$WT"
  git -C "$REPO" worktree prune 2>/dev/null
  rm -rf "$LOCK"
}
trap cleanup EXIT
trap 'exit 143' INT TERM

# スリープ明けの直後は通信がまだ無いことがあるので、間を空けて試す
ok=""
for wait in 0 20 60 120; do
  sleep "$wait"
  if git -C "$REPO" fetch -q origin main; then ok=1; break; fi
  log "origin/main を取得できない（次の試行まで待つ）"
done
[ -n "$ok" ] || { log "❌ 通信できないため終了（次の枠でやり直す）"; exit 1; }

git -C "$REPO" worktree remove --force "$WT" 2>/dev/null || rm -rf "$WT"
git -C "$REPO" worktree prune
git -C "$REPO" worktree add -q --detach "$WT" origin/main || { log "❌ 作業用の写しを作れない"; exit 1; }

cd "$WT" || exit 1
caffeinate -i -s node scripts/run_triage_local.js "$@"
RC=$?
# 外部リンクの検査のうち、GitHub から開けない食べログの分（docs/decisions/0092）。失敗しても判定の結果（RC）は変えない
if [ $# -eq 0 ]; then caffeinate -i -s bash scripts/run_link_check_local.sh || log "食べログのリンクの検査は次の枠でやり直す"; fi
log "---- 終了（コード $RC）"
exit "$RC"
