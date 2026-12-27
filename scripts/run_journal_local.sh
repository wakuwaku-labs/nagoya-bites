#!/bin/bash
# NAGOYA BITES — 日次ジャーナル ローカル自動生成（コストゼロ運用）
#
# サブスク認証済みの claude CLI を使い、API 従量課金なしで毎日ジャーナルを生成する。
# launchd（~/Library/LaunchAgents/com.nagoyabites.journal.plist）から毎朝 9:00 JST に起動される想定。
#
# 経路設計:
#   1. 事前チェック: unmerged/conflict 残置や rebase 進行中なら即時 fail（誤生成を防ぐ）
#   2. origin/main を取り込む（失敗したら即時 fail。silentに進めない）
#   3. 既公開ならスキップ
#   4. claude --print --allowedTools（最小の道具）で生成
#   5. published.json 登録を検証（未登録なら fail）
#   6. ラッパー側で journal 関連を surgical に add → commit → push（claude の承認待ちに依存しない）
#   7. push が rejected なら 1 度だけ origin/main を取り込み直して retry（rebase→衝突なら merge・ISSUE-187）
#
# 過去の事故メモ:
#   - 2026-05-23 朝: data/cross_check_flags.json の UU 残置で git pull が silent fail し、
#     ヘッドレス claude が journal-today.md Step 10 の「ユーザー承認後のみ push」で停止 →
#     記事は生成されたが未 push でスキップ扱い。本スクリプトはこの両方を恒久対策する。
#
# 前提:
#   - この時刻に Mac が起動している（スリープ中は次回 wake 時に launchd が遅延実行）
#   - claude CLI がサブスクでログイン済み（ANTHROPIC_API_KEY を設定しない＝サブスク認証）
#   - git push 権限（SSH）が通っている

set -uo pipefail

# 実行中のこのファイルを取り込み（pull・退避で main を付け替える）が書き換えると、bash は同じ位置から
# 新しい中身を読み続けて壊れる。写しを作ってから実行し直し、写しはすぐ消す（開いたままなので読める・Ondine #2338）。
if [ -z "${JOURNAL_RUN_FROM_COPY:-}" ]; then
  _self_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if _copy="$(mktemp "${TMPDIR:-/tmp}/run_journal_local.XXXXXX")" && cp "${BASH_SOURCE[0]}" "$_copy"; then
    JOURNAL_RUN_FROM_COPY=1 JOURNAL_SCRIPT_DIR="$_self_dir" exec bash "$_copy" "$@"
  fi
else
  rm -f "${BASH_SOURCE[0]}"
fi
JOURNAL_SCRIPT_DIR="${JOURNAL_SCRIPT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"

# 2026-10-29（統合計画 0-d）: 全許可（--dangerously-skip-permissions）をやめ、日次ジャーナルに要る道具だけを許可する。
# push は含めない（commit/push はこのラッパーが行う）。許可外の道具は無人実行では拒否される。
CLAUDE_ALLOWED_TOOLS="Read,Write,Edit,Glob,Grep,WebSearch,WebFetch,Bash(node:*),Bash(mv:*),Bash(mkdir:*),Bash(ls:*),Bash(cat:*),Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(git add:*),Bash(git commit:*)"

REPO="/Users/katagirijakutou/nagoya-bites"
CLAUDE_BIN="/Users/katagirijakutou/.local/bin/claude"
LOG_DIR="${REPO}/.local-logs"
mkdir -p "$LOG_DIR"
LOG="${LOG_DIR}/journal-$(date +%Y-%m-%d).log"

# launchd は最小 PATH なので claude / git / node を見つけられるよう補強
export PATH="/Users/katagirijakutou/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"
# サブスク認証を使うため API キーは絶対にエクスポートしない
unset ANTHROPIC_API_KEY
export DISABLE_AUTOUPDATER=1
# 生成中の claude に Session Autopilot の自動コミット（autopilot/work-* ブランチを切ってコミット）と
# 最終チェックをさせない。2026-11-23 の 11-20 分のバックフィルで、記事一式が無関係な題のコミットとして
# autopilot ブランチに入り HEAD の検査で止まった（ISSUE-185 と同じ事故・コミットは人が行う設計）。
export AUTOPILOT_GIT=off
export AUTOPILOT_FINAL_REVIEW=off
# SNS分析ツールの next.json・note-next.json と note の数字の置き場（docs/decisions/0059）。
# launchd から動くと iCloud Drive を読めない（Operation not permitted）ので、SNS分析ツールが写しを置く普通のフォルダを使う。
export SNS_ANALYZER_X_DIR="$HOME/.config/sns-analyzer-x/nagoya_bites"

# ---- 写真取得用のクレデンシャル読み込み（ISSUE-091）----
# 2026-08-17 に「記事と無関係な別店の販促バナーが記事の顔になる」事故が起きた。
# 主役2店が新店で HotPepper 写真を持たず、実写を1枚も取れなかったことが引き金だが、
# 真の理由は CLAUDE.md が「優先3」として許可している Google Places 写真が、
# **ジャーナルを実際に生成するこの環境に一度も届いていなかった**こと。
# キーは GitHub Secrets（GOOGLE_PLACES_API_KEY）には入っているが、launchd は
# 最小環境で起動するためシェルの環境変数を一切引き継がない。結果、優先3 は
# 「規約上は使ってよい」のに「実装上は絶対に発火しない」死んだ経路になっていた。
#
# 置き場所はリポジトリの外（gitignore 頼みにすると、いつか誤ってコミットされる）。
# 権限は 600 を想定。存在しなくても実行は続行するが、下で必ず警告する。
JOURNAL_ENV="${JOURNAL_ENV:-$HOME/.config/nagoya-bites/journal.env}"
if [ -f "$JOURNAL_ENV" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$JOURNAL_ENV"
  set +a
fi

# ---- ハング対策の時間設定（2026-08-17 の事故）----
# 08-17 09:00 の実行が claude 呼び出しの直後で固まり、6時間47分ものあいだ CPU をほとんど
# 使わないまま応答を返さなかった。当時の実装には制限時間が無く、3回リトライも
# ネットワーク一時エラー判定も「呼び出しが戻ってくること」が前提だったため一度も発火しない。
# さらに PID ロックを握ったままだったので、翌朝以降の実行もすべて exit 0 で黙ってスキップされる
# 状態だった（1日の欠番ではなく、人が殺すまで無期限に止まる故障）。
CLAUDE_TIMEOUT_SEC="${CLAUDE_TIMEOUT_SEC:-1800}"   # 生成1回あたりの上限（30分）
STALE_LOCK_SEC="${STALE_LOCK_SEC:-5400}"           # これを超えたロックはハングとみなす（90分）

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" | tee -a "$LOG"; }

# origin/main の取り込み（rebase → 衝突したら畳んで merge）の唯一の実装。ISSUE-187。
# shellcheck source=lib/journal_git_sync.sh
. "${JOURNAL_SCRIPT_DIR}/lib/journal_git_sync.sh"

# ---- 電源状態の把握（2026-08-18 の教訓）----
# 08-05/07/08/09/13/16/18 と "Connection closed mid-response" による欠番が繰り返し発生していた。
# 真因は claude 生成の直後に "Clamshell Sleep"（蓋閉じスリープ）に入り、
# 数十分ストリーミング中の接続が切断されていたこと（pmset -g log で確認）。
# caffeinate -s は「システムスリープを防ぐ」が、man 記載の通り AC 電源時のみ有効。
# バッテリー駆動中の蓋閉じスリープは、ユーザー空間のどんな assertion でも防げない
# （Apple のバッテリー保護仕様）。つまりこのスクリプトだけでは全ケースを解決できず、
# 「AC電源に接続されていること」が実質的な前提条件になる。それを不可視のまま
# にしておくと、また同じ謎の "Connection closed mid-response" で行き詰まるので、
# 実行のたびに電源状態を記録し、失敗時の HOLD 理由に反映させる（原因つき通知の原則）。
POWER_SOURCE="AC"
if command -v pmset >/dev/null 2>&1 && pmset -g batt 2>/dev/null | head -1 | grep -qi "Battery Power"; then
  POWER_SOURCE="Battery"
fi
log "電源状態: ${POWER_SOURCE}$( [ "$POWER_SOURCE" = "Battery" ] && echo '（⚠️ バッテリー駆動中は蓋閉じスリープを防げず、生成中に接続が切れる可能性があります。ACアダプタの接続を推奨）' )"

# macOS には coreutils の timeout が無いため、バックグラウンド実行＋見張りで代替する。
# 制限時間を超えたら TERM → 5秒後に KILL し、専用の終了コード 124 を返す。
run_with_timeout() {
  local limit="$1"; shift
  "$@" >>"$LOG" 2>&1 &
  local cpid=$! waited=0
  while kill -0 "$cpid" 2>/dev/null; do
    if [ "$waited" -ge "$limit" ]; then
      log "⏱ ${limit}秒を超えても応答がないため打ち切ります（PID ${cpid}）"
      kill "$cpid" 2>/dev/null
      sleep 5
      kill -9 "$cpid" 2>/dev/null
      wait "$cpid" 2>/dev/null
      return 124
    fi
    sleep 10
    waited=$((waited + 10))
  done
  wait "$cpid"
}
die() { log "❌ $*"; record_health "die" "$*"; notify "日次ジャーナル停止" "$*"; exit 1; }

# ---- 実行状態を「Mac の外から見える場所」に記録する（ISSUE-084）----
# 2026-08-12 の教訓: 失敗の証跡（HOLD メモ・実行ログ）は .local-logs/ にしか無く、
# そこは .gitignore 対象＝この Mac から一歩も出なかった。警報は鳴っていたが誰にも聞こえず、
# 08-05〜09 の5日欠番も 08-10〜12 の3日欠番も、オーナーがサイトを見て気づくまで放置された。
# そこで実行結果を tracked ファイルに書いて push し、サーバ側の監視
# （.github/workflows/journal-watchdog.yml）が「原因つきで」Issue を起票できるようにする。
HEALTH_FILE="${REPO}/data/journal_health.json"
# hold() は最後に die() を呼ぶ。素直に書くと die 側の汎用メッセージが
# 「認証切れ」等の具体的な理由を上書きしてしまうため、最初の記録を勝たせる。
HEALTH_RECORDED=0
record_health() {
  [ "$HEALTH_RECORDED" = "1" ] && return 0
  HEALTH_RECORDED=1
  local status="$1" reason="$2"
  # 写真ソースの可用性も一緒に外へ出す（ISSUE-091）。
  # 「実写が取れなかった」を .local-logs の中だけで嘆いても Mac から一歩も出ない
  # （ISSUE-084 と同じ失敗）。tracked ファイルに書いて push することで、
  # 優先3 が死んでいることが人の目に触れる場所に残る。
  local places_key="absent"
  [ -n "${GOOGLE_MAPS_API_KEY:-}" ] && places_key="present"
  node -e '
    const fs = require("fs");
    const [file, date, status, reason, placesKey] = process.argv.slice(1);
    fs.writeFileSync(file, JSON.stringify({
      description: "日次ジャーナル ローカル実行(launchd)の最終状態。journal-watchdog.yml が原因表示に使う。",
      date, status, reason,
      photo_sources: {
        google_places_api_key: placesKey,
        _note: placesKey === "absent"
          ? "GOOGLE_MAPS_API_KEY が未設定のため、CLAUDE.md 優先3（Google Places の実写）が発火しません。~/.config/nagoya-bites/journal.env に設定してください（ISSUE-091）"
          : "優先3（Google Places）が利用可能",
      },
      recorded_at: new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace("Z", "+09:00"),
    }, null, 2) + "\n");
  ' "$HEALTH_FILE" "${TODAY_JST:-unknown}" "$status" "$reason" "$places_key" 2>>"$LOG" || return 0
}

# ローカル実行で使った Places の月次回数。書き手はこのジャーナルの実行だけ（CI が書く
# data/photo_pipeline_health.json とは別ファイル＝pull で衝突しない・P-436 / docs/decisions/0042）。
PLACES_LOCAL_USAGE_FILE="data/photo_pipeline_health_local.json"

# 状態ファイルだけを surgical に push する。記事本体の commit/push とは独立させ、
# 失敗しても本処理を止めない（監視は published.json 側でも成立するため）。
# data/journal_stash_alert.json も一緒に出す（SEO-104: out-of-band 通知経路）。
push_health() {
  git add data/journal_health.json >>"$LOG" 2>&1 || return 0
  [ -e "data/journal_stash_alert.json" ] && git add data/journal_stash_alert.json >>"$LOG" 2>&1
  # 失敗・HOLD の日に使った Places の回数も main の集計へ届ける（P-436）
  [ -e "$PLACES_LOCAL_USAGE_FILE" ] && git add "$PLACES_LOCAL_USAGE_FILE" >>"$LOG" 2>&1
  # note 投稿の最後の結果（失敗の理由）を GitHub の見張り役（note-post-watchdog.yml）へ運ぶ
  [ -e "data/note_post_health.json" ] && git add data/note_post_health.json >>"$LOG" 2>&1
  git diff --staged --quiet && return 0
  git -c user.name="NAGOYA BITES Daily" -c user.email="daily@nagoya-bites" \
      commit -m "chore(journal): ローカル実行状態を記録 ${TODAY_JST:-unknown} [skip actions]" \
      >>"$LOG" 2>&1 || return 0
  if ! git push origin main >>"$LOG" 2>&1; then
    journal_sync_origin_main \
      && git push origin main >>"$LOG" 2>&1 \
      || log "⚠️ journal_health.json の push に失敗（監視は published.json 側で継続します）"
  fi
}

# 目の前に居る場合の即時シグナル。届かない環境（離席・スリープ）もあるため、
# これは補助であって主経路ではない。主経路はあくまで watchdog の Issue → メール。
notify() {
  local title="$1" msg="$2"
  osascript -e "display notification \"${msg//\"/}\" with title \"NAGOYA BITES — ${title//\"/}\"" >/dev/null 2>&1 || true
}

# HOLD: 「公開はしないが、当日中に人が気づける形で残す」終了経路（ISSUE-077 / C）。
# 旧実装は die するだけだったため、記事が出ていない事実に数日後まで誰も気づかなかった
# （7/24 の停止が発覚したのは 7/27）。HOLD メモを固定パスに書き出し、次回実行時にも警告する。
hold() {
  local reason="$1"
  local holdfile="${LOG_DIR}/HOLD-${TODAY_JST}.md"
  {
    echo "# 日次ジャーナル HOLD — ${TODAY_JST}"
    echo
    echo "- 検出時刻: $(date '+%Y-%m-%d %H:%M:%S')"
    echo "- 理由: ${reason}"
    echo
    echo "## 状況"
    echo "- 記事HTML: $(ls journal/${TODAY_JST}-*.html 2>/dev/null || echo '(なし)')"
    echo "- SNS原稿 : $(ls docs/daily-posts/${TODAY_JST}.md 2>/dev/null || echo '(なし)')"
    echo "- 実行ログ: ${LOG}"
    echo
    echo "## 手動で公開する場合の手順"
    echo '```bash'
    echo "cd ${REPO}"
    echo "node scripts/validate_journal_draft.js journal/${TODAY_JST}-<slug>.html docs/daily-posts/${TODAY_JST}.md"
    echo "node scripts/register_journal_entry.js journal/${TODAY_JST}-<slug>.html"
    echo "node scripts/build_journal_index.js"
    echo "git add -A && git commit -m 'journal: ${TODAY_JST}' && git push origin main"
    echo '```'
    echo
    echo "解消したらこのファイルを削除してください（残っている限り毎朝の実行で警告が出ます）。"
  } > "$holdfile"
  log "🛑 HOLD: ${reason}"
  log "   HOLDメモを書き出しました: ${holdfile}"
  # HOLD メモはこの Mac の外に出ない（.local-logs/ は .gitignore 対象）。
  # 状態ファイルを push して、サーバ側の watchdog が原因つきで通知できるようにする。
  record_health "hold" "$reason"
  push_health
  notify "本日の記事は未公開（HOLD）" "$reason"
  die "本日は公開を見送りました（HOLD）。${holdfile} を確認してください。"
}

# ---- Claude の利用上限（ISSUE-184）----
# claude の出力に利用上限（"You've hit your session limit · resets 11:10am (Asia/Tokyo)" など）があれば、
# 解除を過ぎるまで待ってから作り直す。2026-10-09 は 09:00 に上限で止まり、11:10 に解けていたのに
# 作り直す経路が無く欠番になった（理由も「記事HTMLが存在しない」としか出なかった）。
# 待つ上限（data/journal_gate_policy.json の usage_limit_retry）を超えるとき・待ち終わりが日付をまたぐとき・
# 解除時刻が読めないとき・待つ回数を使い切ったときは、待たずに HOLD にして理由に「利用上限（解除 HH:MM）」を書く
# （data/journal_health.json の reason → watchdog の Issue に原因が出る）。判定器は scripts/lib/claude_usage_limit.js。
# 待つのは1分ずつ、壁時計の時刻で解除を過ぎたかを見る。Mac のスリープ中は sleep が進まないため、
# 1回の長い sleep だと解除を大きく過ぎてから（日付をまたいでから）作り直してしまう。待っている間は
# ロックの時刻を新しく保ち（90分でハング扱いされて手動の実行に奪われないように）、日付が変わったら
# 作り直さずに HOLD にする（起動時の日付の記事を翌日に作らない）。
# 戻り値: 0=待った（作り直してよい）/ 1=利用上限ではない。待たないと決めたときは hold で終わる。
USAGE_LIMIT_WAITS=0
usage_limit_wait() {
  local text="$1" where="$2" tmp line kind secs label max_waits why until_epoch left
  tmp=$(mktemp "${LOG_DIR}/usage-limit.XXXXXX") || return 1
  printf '%s\n' "$text" > "$tmp"
  line=$(node scripts/lib/claude_usage_limit.js "$tmp" 2>>"$LOG")
  rm -f "$tmp"
  read -r kind secs label <<<"$line"
  [ "$kind" = "WAIT" ] || [ "$kind" = "NOWAIT" ] || return 1
  label="${label//_/ }"
  [ -z "$label" ] || [ "$label" = "-" ] && label="不明"
  max_waits=$(node -e 'try{process.stdout.write(String((require("./data/journal_gate_policy.json").usage_limit_retry||{}).max_waits_per_run||2))}catch(e){process.stdout.write("2")}')
  if [ "$kind" = "WAIT" ] && [ "$USAGE_LIMIT_WAITS" -lt "$max_waits" ]; then
    USAGE_LIMIT_WAITS=$((USAGE_LIMIT_WAITS + 1))
    log "⏳ Claude の利用上限に達しています（${where}・解除 ${label}）。$(( (secs + 59) / 60 ))分待ってから作り直します（${USAGE_LIMIT_WAITS}/${max_waits}回目）。"
    until_epoch=$(( $(date +%s) + secs ))
    while :; do
      left=$(( until_epoch - $(date +%s) ))
      [ "$left" -le 0 ] && break
      caffeinate -i -s sleep $(( left < 60 ? left : 60 ))
      touch "$LOCKFILE" 2>/dev/null || true
      if [ "$(TZ=Asia/Tokyo date +%Y-%m-%d)" != "$TODAY_JST" ]; then
        hold "Claude の利用上限（解除 ${label}）を待っている間に日付が変わりました（${where}）。Mac がスリープしていた可能性があります。${TODAY_JST} の分は自動では作り直しません（ISSUE-184）。"
      fi
    done
    log "⏳ 待ち終わりました。作り直します。"
    return 0
  fi
  case "$kind:$secs" in
    WAIT:*) why="1回の実行で待つのは ${max_waits} 回までで、使い切ったため" ;;
    NOWAIT:too-long) why="解除まで待つ上限（data/journal_gate_policy.json の usage_limit_retry）を超えるため" ;;
    NOWAIT:next-day) why="待ち終わりが日付をまたぐため" ;;
    *) why="解除時刻が読めないため" ;;
  esac
  hold "Claude の利用上限（解除 ${label}）で生成できませんでした（${where}）。${why}、自動では作り直しません。解除の後、当日中なら bash scripts/run_journal_local.sh で作り直せます（ISSUE-184）。"
}

cd "$REPO" || die "repo not found: $REPO"

# ---- 0. 同時実行ロック（macOSにはflock無し → PIDfile方式）----
# 重複起動（前回の実行がハングしたままlaunchdが次回発火 等）を防ぐ。
LOCKFILE="${LOG_DIR}/run.lock"
if [ -f "$LOCKFILE" ]; then
  OLDPID=$(cat "$LOCKFILE" 2>/dev/null || echo "")
  if [ -n "$OLDPID" ] && kill -0 "$OLDPID" 2>/dev/null; then
    # 「PID が生きている＝正常に作業中」とは限らない（2026-08-17 の事故）。
    # ハングしたプロセスがロックを握り続けると、以降の実行が毎日 exit 0 で黙って
    # スキップされ、失敗としても記録されない。経過時間でハングを見分けて奪い返す。
    LOCK_MTIME=$(stat -f %m "$LOCKFILE" 2>/dev/null || echo 0)
    LOCK_AGE=$(( $(date +%s) - LOCK_MTIME ))
    if [ "$LOCK_MTIME" -gt 0 ] && [ "$LOCK_AGE" -ge "$STALE_LOCK_SEC" ]; then
      log "⚠️ PID ${OLDPID} は生存中だがロック取得から ${LOCK_AGE}秒 経過。ハングとみなし強制終了して引き継ぎます。"
      kill "$OLDPID" 2>/dev/null
      sleep 5
      kill -9 "$OLDPID" 2>/dev/null
      rm -f "$LOCKFILE"
    else
      log "別の実行 (PID ${OLDPID}) が進行中です。終了します。"
      exit 0
    fi
  else
    log "古いロックファイル (PID ${OLDPID}) を除去します"
    rm -f "$LOCKFILE"
  fi
fi
echo $$ > "$LOCKFILE"
trap 'rm -f "$LOCKFILE"' EXIT INT TERM

log "=== 日次ジャーナル ローカル生成開始 (PID $$) ==="
TODAY_JST=$(TZ=Asia/Tokyo date +%Y-%m-%d)

# ---- 同じ日のうちの自動復旧（--recover-push・Ondine #3872）----
# 午後に launchd がこの引数で起動する。記事が検査に通って commit 済みなのに push だけ失敗した日に、
# 取り込みと push をやり直す。記事の生成・検査はしない（作り直さない・検査に落ちた記事は出さない）。
# X の投稿（18:00）に間に合うよう 12:00 と 15:00 に起動する。やることが無い日は何もせず終わる。
if [ "${1:-}" = "--recover-push" ]; then
  log "（復旧モード: push だけやり直します）"
  journal_quarantine_foreign_commits >/dev/null 2>&1 || true
  journal_recover_unpushed_today "$TODAY_JST"
  rc=$?
  if [ "$rc" = "0" ]; then
    record_health "ok" "復旧: 午前に push できなかった記事を取り込み直して公開"
    push_health
    notify "日次ジャーナルを復旧" "午前に push できなかった記事を公開しました"
    NOTE_MODE=$(node -e "console.log(require('./data/note_post_policy.json').mode)" 2>/dev/null || echo off)
    if [ "$NOTE_MODE" = "draft" ] || [ "$NOTE_MODE" = "live" ]; then
      # note は台帳（data/note_post_log.json）に同じ記事があれば送らない（二重投稿しない）
      run_with_timeout 600 caffeinate -s -i -d -u node scripts/post_note.js --date "$TODAY_JST" >>"$LOG" 2>&1 \
        || log "⚠️ note への送信に失敗（非ブロッキング）"
      push_health
    fi
    exit 0
  fi
  [ "$rc" = "2" ] && exit 0
  die "復旧の push に失敗（取り込み・push のどちらか）。ログを確認してください。"
fi

# ---- SNS原稿(docs/daily-posts/<date>.md)を必須とするか ----
# 唯一の情報源は data/journal_sns_draft_policy.json の generate_sns_draft。
# 2026-09-05 にオーナー指示でこれが false になり generate_daily_draft.js が md を
# 生成しなくなったが、このラッパーの公開前チェック(c)は md の実在を無条件に要求した
# ままだったため、9/6 の記事は完成・published.json 登録済みなのに公開直前で die した
# （＝構造的に必ず失敗する条件が残っていた。ISSUE-084 と同じ「止まっても人が見に行く
# まで分からない」クラス）。validator 側は最初から md 省略可の設計なので、ここも
# 同じ情報源を読んで分岐させる。
# フェイルセーフのデフォルトは「必須」（ファイル欠損/破損時は従来どおり厳しく倒す）。
sns_draft_enabled() {
  node -e "
    try {
      const p = require('./data/journal_sns_draft_policy.json');
      process.exit(p.generate_sns_draft === false ? 1 : 0);
    } catch (e) { process.exit(0); }
  " 2>/dev/null
}
if sns_draft_enabled; then
  SNS_DRAFT_REQUIRED=1
else
  SNS_DRAFT_REQUIRED=0
  log "ℹ️ data/journal_sns_draft_policy.json の generate_sns_draft=false のため、SNS原稿(docs/daily-posts/${TODAY_JST}.md)は生成されません。存在しないことを正常として扱います。"
fi

# 過去の HOLD が未解消なら毎朝知らせる（気づかないまま欠番が積み上がるのを防ぐ）
PREV_HOLDS=$(ls "${LOG_DIR}"/HOLD-*.md 2>/dev/null | grep -v "HOLD-${TODAY_JST}.md" || true)
if [ -n "$PREV_HOLDS" ]; then
  log "⚠️ 未解消の HOLD が残っています（過去に公開を見送った日があります）:"
  echo "$PREV_HOLDS" | tee -a "$LOG"
  log "   内容を確認し、対応後に該当ファイルを削除してください。"
fi

# ---- 1. 事前チェック: 未解決衝突 / rebase 中なら即 fail ----
if [ -d ".git/rebase-merge" ] || [ -d ".git/rebase-apply" ]; then
  die "前回の rebase が未完了。.git/rebase-merge|rebase-apply を解消してから再実行してください。"
fi
# 写真の幅の台帳はビルドとジャーナルの両方が書くので、隣の行どうしの追記で git が衝突と見なす
# （2026-12-03 の autostash の戻しで衝突 → 12-03・12-04 の2日、ここで止まった）。
# 写真ごとに合わせる専用のマージドライバを登録し、取り込み・stash の戻し・push 前の rebase で自動で解く。
HP_SIZES_FILE="data/hotpepper_photo_sizes.json"
git config merge.hpsizes.name "hotpepper_photo_sizes を写真ごとに合わせる" >/dev/null 2>&1 || true
git config merge.hpsizes.driver "node scripts/merge_hotpepper_photo_sizes.js %O %A %B" >/dev/null 2>&1 || true
# 前回までに残った衝突がこの台帳だけなら、同じ規則でその場で解く（解けなければ従来どおり止める）
UNMERGED_PATHS=$(git diff --name-only --diff-filter=U)
if [ "$UNMERGED_PATHS" = "$HP_SIZES_FILE" ] && [ -f scripts/merge_hotpepper_photo_sizes.js ]; then
  _hp_tmp=$(mktemp -d)
  git show ":1:${HP_SIZES_FILE}" >"$_hp_tmp/base" 2>/dev/null || : >"$_hp_tmp/base"
  if git show ":2:${HP_SIZES_FILE}" >"$_hp_tmp/ours" 2>/dev/null \
    && git show ":3:${HP_SIZES_FILE}" >"$_hp_tmp/theirs" 2>/dev/null \
    && node scripts/merge_hotpepper_photo_sizes.js "$_hp_tmp/base" "$_hp_tmp/ours" "$_hp_tmp/theirs" >>"$LOG" 2>&1; then
    cp "$_hp_tmp/ours" "$HP_SIZES_FILE" \
      && git add -- "$HP_SIZES_FILE" >>"$LOG" 2>&1 \
      && git reset -q -- "$HP_SIZES_FILE" >>"$LOG" 2>&1 \
      && log "残っていた ${HP_SIZES_FILE} の衝突を写真ごとに合わせて解きました（両方の測定を残す）。"
  fi
  rm -rf "$_hp_tmp"
fi
UNMERGED=$(git ls-files --unmerged | wc -l | tr -d ' ')
if [ "$UNMERGED" != "0" ]; then
  log "未解決のマージ衝突ファイル:"
  git diff --name-only --diff-filter=U | tee -a "$LOG"
  die "git ls-files --unmerged が ${UNMERGED} 件。手動で解消後に再実行してください。"
fi

# ---- 2. main を取り込む（失敗したら fail-fast） ----
git checkout main >>"$LOG" 2>&1 || die "git checkout main 失敗"

# 既知のビルド副産物（cross_check_flags.json / crosscheck.json）は claude/build の度に変動するため、
# pull 前に origin/main の版へ強制リセットして恒常的な UU 発生を断つ。
# （これらは build 系スクリプトが必要時に再生成するため、ローカル差分を捨ててOK）
# スリープ明け直後の起動ではネットワークがまだ繋がっておらず ssh が即失敗する
# （2026-10-04 事故: 13:27 の起動で fetch 1回失敗→その日は公開ゼロ）。待って再試行する。
FETCH_OK=0
for i in 1 2 3 4 5 6; do
  if git fetch origin main >>"$LOG" 2>&1; then FETCH_OK=1; break; fi
  log "git fetch 失敗（${i}/6）。ネットワーク復帰を待って30秒後に再試行します。"
  sleep 30
done
[ "$FETCH_OK" = "1" ] || die "git fetch origin main 失敗（6回・約3分再試行してもネットワークに繋がらず）"
for f in data/cross_check_flags.json data/crosscheck.json; do
  if [ -f "$f" ] && ! git diff --quiet -- "$f"; then
    log "ビルド副産物 ${f} のローカル差分を捨てて origin/main の版にリセット"
    git checkout origin/main -- "$f" >>"$LOG" 2>&1 || true
  fi
done

# pull が "untracked working tree files would be overwritten by merge" → Aborting で
# 恒常的に死ぬデッドロックを断つ。原因は journal-today SKILL.md Step10 等が
# worktree→main へ cp した記事ファイルが main に未追跡で残り、後で origin/main 側に
# 同名でコミットされると pull が拒否されること（2026-06-18〜22 のジャーナル停止の真因）。
# origin/main に正本がある untracked は安全に削除してよい（消えても origin/main から復元される）。
# --exclude-standard により .gitignore 対象（node_modules / .local-logs 等）は触らない。
PRUNED=0
while IFS= read -r -d '' uf; do
  if git cat-file -e "origin/main:$uf" 2>/dev/null; then
    rm -f -- "$uf" && PRUNED=$((PRUNED+1))
  fi
done < <(git ls-files --others --exclude-standard -z)
[ "$PRUNED" -gt 0 ] && log "pull 前クリーンアップ: origin/main に正本のある untracked ファイル ${PRUNED} 件を除去（cp残骸・衝突防止）"

# 前回実行が生成後・commit前（例: validator FAIL）に die した場合、その差分が
# working tree に残ったまま次回実行を迎える。--autostash はこの残置差分を毎回
# stash→pop するだけで根治しないため、日をまたいで別の変更（他エージェントが
# 触った agent-backlog.md 等）と衝突し、reapply 失敗で pull ごと死ぬ
# （2026-07-24 の実事故: agent-backlog.md で UU 発生・9時ジョブが以後停止）。
# SEO-104: 「起動時の汚れ＝前回実行の残骸」という前提は成り立たない。9時台には
# SEO トリアージ・フィードバック triage・話題店発掘が同じ作業ツリーへ書く。
# → 退避対象をジャーナル固有パスに限定し、他ルーチンの成果物には触れない。
# → 他ルーチンとみられる差分を検出したら data/journal_stash_alert.json に記録
#    し push_health 経由で GitHub（＝メール）へ out-of-band に通知する（ISSUE-084 原則2）。
_JOURNAL_OWNED_RE='^(journal/|docs/daily-posts/|data/journal_|data/pending_stores\.json|data/editorial_column_backlog\.json|assets/journal-figures/|index\.html)'
JOURNAL_DEBRIS=()
OTHER_DIRTY_FILES=()
while IFS= read -r line; do
  f="${line:3}"
  # Places の回数の台帳は前回の失敗実行の分が残っていても退避しない（消すと回数が欠ける）。
  # 書き手は自分だけで pull と衝突しないので、そのまま持ち越して次のコミットに同乗させる（P-436）
  [ "$f" = "$PLACES_LOCAL_USAGE_FILE" ] && continue
  if [[ "$f" =~ $_JOURNAL_OWNED_RE ]]; then
    JOURNAL_DEBRIS+=("$f")
  else
    OTHER_DIRTY_FILES+=("$f")
  fi
done < <(git status --porcelain)

if [ ${#OTHER_DIRTY_FILES[@]} -gt 0 ]; then
  log "⚠️ 他ルーチンとみられる未コミット差分 ${#OTHER_DIRTY_FILES[@]} 件を検出（退避しません・他ルーチンの成果物を壊さないため）:"
  printf '   %s\n' "${OTHER_DIRTY_FILES[@]}" | tee -a "$LOG"
  # out-of-band 通知: tracked ファイルに書いて push_health 経由で GitHub へ届ける（ISSUE-084 原則2）
  node -e '
    const fs = require("fs");
    const files = JSON.parse(process.argv[1]);
    let existing = {_note:"ジャーナル起動時に他ルーチンの未コミット差分が検出された記録（SEO-104）",entries:[]};
    try { existing = JSON.parse(fs.readFileSync("data/journal_stash_alert.json","utf8")); } catch(_){}
    existing.entries.unshift({
      detected_at: new Date(Date.now()+9*3600000).toISOString().replace("Z","+09:00"),
      files,
      action:"skipped_stash",
      message:"ジャーナルは退避せず続行。`git stash pop` 等の手動操作は不要。他ルーチンが書いたとみられる差分。"
    });
    if(existing.entries.length>30) existing.entries=existing.entries.slice(0,30);
    fs.writeFileSync("data/journal_stash_alert.json",JSON.stringify(existing,null,2)+"\n");
  ' "$(printf '%s\n' "${OTHER_DIRTY_FILES[@]}" | node -e 'const l=[];process.stdin.on("data",d=>l.push(...d.toString().split("\n").filter(Boolean)));process.stdin.on("end",()=>process.stdout.write(JSON.stringify(l)));' 2>/dev/null)" 2>>"$LOG" \
    && log "out-of-band 通知: data/journal_stash_alert.json に記録（push_health で GitHub へ出ます）" \
    || log "⚠️ journal_stash_alert.json の書き込みに失敗（続行）"
fi

if [ ${#JOURNAL_DEBRIS[@]} -gt 0 ]; then
  DEBRIS_MSG="auto-cleanup-debris-$(TZ=Asia/Tokyo date +%Y%m%d-%H%M%S)"
  log "ジャーナル固有の残置差分 ${#JOURNAL_DEBRIS[@]} 件を stash に退避: ${DEBRIS_MSG}"
  printf '   %s\n' "${JOURNAL_DEBRIS[@]}" | tee -a "$LOG"
  git stash push -u -m "$DEBRIS_MSG" -- "${JOURNAL_DEBRIS[@]}" >>"$LOG" 2>&1 \
    && log "退避完了。復元: git stash pop stash@{0}（pop はしません）。" \
    || log "⚠️ stash 退避に失敗しましたが続行します（pull 側の --autostash に委ねます）。"
fi

# 対話の会話が main にローカルで合流・直接コミットしたものが残っていると、取り込みが衝突して
# HOLD になる（10-12・10-15・11-20 に同じ型で3回）。取り込めても PR を通らずに本番へ出てしまう。
# よそのコミットは backup/main-<日時> へ退避して main を origin/main に合わせ、記事は止めない（Ondine #2338）。
# 退避したことは data/journal_stash_alert.json に書き、記事と一緒に push → journal-watchdog.yml が Issue にする。
if journal_quarantine_foreign_commits; then
  if [ -n "$JOURNAL_QUARANTINE_BRANCH" ]; then
    printf '%s' "$JOURNAL_QUARANTINE_FOREIGN" | sed 's/^/   /' | tee -a "$LOG"
    node -e '
      const fs = require("fs");
      const [branch, foreign, dropped] = process.argv.slice(1);
      let existing = {_note:"ジャーナル起動時に他ルーチンの未コミット差分が検出された記録（SEO-104）",entries:[]};
      try { existing = JSON.parse(fs.readFileSync("data/journal_stash_alert.json","utf8")); } catch(_){}
      existing.entries.unshift({
        detected_at: new Date(Date.now()+9*3600000).toISOString().replace("Z","+09:00"),
        action: "quarantined_local_commits",
        backup_branch: branch,
        commits: foreign.split("\n").filter(Boolean),
        dropped_own_commits: Number(dropped) || 0,
        message: "~/nagoya-bites の main にだけあった（origin に無い）コミットを退避して記事を続行。必要なものは PR で出し直す。",
      });
      if (existing.entries.length > 30) existing.entries = existing.entries.slice(0, 30);
      fs.mkdirSync("data", { recursive: true });
      fs.writeFileSync("data/journal_stash_alert.json", JSON.stringify(existing, null, 2) + "\n");
    ' "$JOURNAL_QUARANTINE_BRANCH" "$JOURNAL_QUARANTINE_FOREIGN" "$JOURNAL_QUARANTINE_DROPPED" 2>>"$LOG" \
      || log "⚠️ journal_stash_alert.json の書き込みに失敗（続行）"
    notify "未送信のコミットを退避" "main にだけあったコミットを ${JOURNAL_QUARANTINE_BRANCH} に移して記事を続けます"
  fi
else
  log "⚠️ よそのコミットの退避に失敗。従来どおり取り込みを試みます。"
fi

if ! journal_sync_origin_main; then
  log "origin/main の取り込みに失敗。状態:"
  git status -sb | tee -a "$LOG"
  git diff --name-only --diff-filter=U | tee -a "$LOG"

  # 中断した rebase を必ず畳んでから終わる（ISSUE-079）。
  # 旧実装は die するだけで rebase 中断状態を放置していたため、リポジトリが
  # 「rebase in progress」のまま丸一日残り、翌朝の実行はもちろん seo-triage 等の
  # 他ルーチンまで巻き込んで全停止した（2026-07-31 に実発生。7/30 の未 push コミットが
  # agent-backlog.md で衝突 → 以後すべてブロック）。
  # abort すればローカルコミットは失われず、作業ツリーは健全な状態に戻るので、
  # 少なくとも「1日分の記事が出ない」だけで済み、翌朝は自動で再試行できる。
  if [ -d ".git/rebase-merge" ] || [ -d ".git/rebase-apply" ]; then
    log "中断した rebase を abort して作業ツリーを健全な状態へ戻します（ローカルコミットは保持）。"
    git rebase --abort >>"$LOG" 2>&1 \
      && log "rebase --abort 完了。リポジトリはクリーンです。" \
      || log "⚠️ rebase --abort に失敗。手動で解消してください。"
  fi
  hold "origin/main の取り込みに失敗（rebase も merge も衝突）。rebase / merge は abort 済みなのでリポジトリは操作可能な状態です。未 push のローカルコミットが origin と衝突していないか確認してください。"
fi

# pull 後の UU 再チェック（autostash 再適用で衝突した可能性）。発生したら die して以降の偽成功を防ぐ。
UNMERGED_AFTER=$(git ls-files --unmerged | wc -l | tr -d ' ')
if [ "$UNMERGED_AFTER" != "0" ]; then
  log "❌ pull --rebase --autostash の reapply で衝突が発生:"
  git diff --name-only --diff-filter=U | tee -a "$LOG"
  die "autostash 再適用で UU が ${UNMERGED_AFTER} 件発生。手動で解消してください。"
fi

# ---- 3. 既公開ならスキップ ----
ALREADY=$(node -e "
  try {
    const p = require('./data/journal_published.json');
    process.stdout.write((p.entries||[]).some(e=>e.date==='${TODAY_JST}') ? '1' : '0');
  } catch (e) { process.stdout.write('0'); }
")
if [ "$ALREADY" = "1" ]; then
  log "本日(${TODAY_JST})は既に公開済み。スキップします。"
  exit 0
fi

# ---- 4. claude で生成 ----
# ネットワーク瞬断（socket closed / FailedToOpenSocket 等）は claude 側の一時的な通信エラーで、
# 認証切れ（401 Invalid authentication credentials）とは別物。前者はリトライで復旧するが、
# 後者はリトライしても無駄なので即座に諦める（2026-07-14/07-15 のネットワーク瞬断による
# 欠番を教訓に導入。認証エラーまでリトライすると失敗ログが埋もれて気づくのが遅れる）。
#
# 2026-08-10 追記（08-05 / 08-07 / 08-08 / 08-09 の4日欠番の真因）:
#   claude CLI が実際に吐いたのは "API Error: Connection closed mid-response." で、
#   下の一時エラー判定パターンのどれにも当たらなかった。結果 MAX_CLAUDE_ATTEMPTS=3 の
#   リトライが一度も発火せず、瞬断1回で即 HOLD → その日の記事がゼロになっていた。
#   「リトライ機構はあるのに、エラー文言の形が変わると丸ごと空振りする」という壊れ方なので、
#   文言を足すときは実ログ（.local-logs/journal-YYYY-MM-DD.log）の原文に合わせること。
#
# 2026-08-12 追記（08-10 / 08-11 / 08-12 の3日欠番の真因）:
#   claude CLI が "Failed to authenticate: OAuth session expired and could not be refreshed"
#   を返し、認証切れとして即 HOLD になっていた。これはコードでは復旧できず、
#   Mac で対話ログインし直す以外に手が無い（＝人が気づくことが唯一の復旧経路）。
#   にもかかわらず通知経路が .local-logs/ しか無かったため3日間気づかれなかった。
#   下のプリフライトで「生成に40分費やす前に」認証を確かめ、
#   watchdog（サーバ側）が同じ朝のうちに Issue でオーナーに知らせる構成にした。

# ---- 3.5 認証プリフライト ----
# 認証切れは本番生成を回す前に判る。先に確かめれば、原因が「認証」だと確定した
# 状態で即座に HOLD でき、長い生成ログの中に埋もれない。
log "claude 認証プリフライトを実行（サブスク認証の有効性を確認）"
PREFLIGHT_OUT=$(caffeinate -s -i -d -u "$CLAUDE_BIN" --print "ok" --permission-mode dontAsk --allowedTools "$CLAUDE_ALLOWED_TOOLS" 2>&1)
PREFLIGHT_RC=$?
if [ "$PREFLIGHT_RC" != "0" ]; then
  echo "$PREFLIGHT_OUT" >>"$LOG"
  # 利用上限なら解除まで待って、プリフライトからやり直す（ISSUE-184）
  if usage_limit_wait "$PREFLIGHT_OUT" "プリフライト"; then
    log "claude 認証プリフライトをやり直します"
    PREFLIGHT_OUT=$(caffeinate -s -i -d -u "$CLAUDE_BIN" --print "ok" --permission-mode dontAsk --allowedTools "$CLAUDE_ALLOWED_TOOLS" 2>&1)
    PREFLIGHT_RC=$?
    [ "$PREFLIGHT_RC" != "0" ] && echo "$PREFLIGHT_OUT" >>"$LOG"
  fi
fi
if [ "$PREFLIGHT_RC" != "0" ]; then
  # 認証切れだけを特別扱いする。ネットワーク瞬断ならリトライ機構のある本番ループに委ねる。
  if echo "$PREFLIGHT_OUT" | grep -qE "Invalid authentication credentials|Failed to authenticate|OAuth session expired"; then
    hold "claude の認証が切れています（OAuth session expired）。コードでは復旧できません。Mac で 'claude' を対話起動してログインし直してください。確認: claude --print \"ok\" が応答すればOK。"
  fi
  log "⚠️ プリフライトは失敗しましたが認証エラーではないため本番生成に進みます（リトライ機構に委ねる）: RC=${PREFLIGHT_RC}"
else
  log "✅ 認証プリフライト OK"
fi

# ---- 3.6 中間成果物チェック（ISSUE-085: 接続断後の再開最適化）----
# 接続断のリトライ時に全工程をやり直す無駄を防ぐ。
# 前回実行が残した中間成果物を確認し、前回の到達点以降から再開する。
# ① 下書きHTML が存在 → claude 全工程をスキップし Step 5 の自動復旧に委ねる（最速）
# ② 採点済み候補(PASS)が存在 → リサーチ+候補生成をスキップする短縮プロンプトで再開
# ③ どちらも無し → 通常フロー（変更なし）
# ログに [RESUME] / [NEW] を出力するので、再開か新規かを後から識別できる（acceptance ③）
SKIP_CLAUDE=0
RESUME_FROM_CANDIDATES=0

# チェック A: 下書き HTML が存在すれば claude をスキップし Step 5 の自動復旧に委ねる
DRAFT_HTML=""
for f in "journal/drafts/${TODAY_JST}"-*.html; do
  [ -e "$f" ] && DRAFT_HTML="$f" && break
done
if [ -n "$DRAFT_HTML" ]; then
  DRAFT_SLUG=$(basename "$DRAFT_HTML" .html)
  DRAFT_DEST="journal/${DRAFT_SLUG}.html"
  log "🔄 [RESUME] 中間成果物を検出: 下書きHTML = ${DRAFT_HTML}"
  log "   claude 全工程をスキップ。ラッパーの検証フロー（Step 5）へ直接移行します。"
  if [ ! -f "$DRAFT_DEST" ]; then
    mv "$DRAFT_HTML" "$DRAFT_DEST" \
      && log "   下書きを journal/ へ昇格しました: ${DRAFT_DEST}" \
      || log "⚠️ 昇格失敗。Step 5 の自動復旧フローで再試行します。"
  fi
  SKIP_CLAUDE=1
fi

# チェック B: 採点済み候補が存在し PASS 候補があれば、リサーチ+候補生成をスキップして執筆から再開
CANDIDATES_JSON="data/journal_candidates/${TODAY_JST}.json"
if [ "$SKIP_CLAUDE" = "0" ] && [ -f "$CANDIDATES_JSON" ]; then
  BEST_SCORE=$(node -e "
    try {
      const d = require('./${CANDIDATES_JSON}');
      const ranked = d.ranked || [];
      const passing = ranked.find(c => c.verdict === 'PASS');
      process.stdout.write(passing ? String(passing.total) : '0');
    } catch(e) { process.stdout.write('0'); }
  " 2>/dev/null || echo "0")
  if [ "${BEST_SCORE}" -ge 95 ] 2>/dev/null; then
    log "🔄 [RESUME] 中間成果物を検出: 採点済み候補 = ${CANDIDATES_JSON}（最高スコア: ${BEST_SCORE}）"
    log "   Step 2〜3（リサーチ・候補生成）をスキップし、Step 3.5（写真調査）以降から再開します。"
    RESUME_FROM_CANDIDATES=1
  else
    log "[NEW] 候補JSON(${CANDIDATES_JSON})を検出しましたが PASS 候補なし（最高スコア: ${BEST_SCORE}）。通常フローで再生成します。"
  fi
fi
[ "$SKIP_CLAUDE" = "0" ] && [ "$RESUME_FROM_CANDIDATES" = "0" ] && log "[NEW] 中間成果物なし。通常フローで生成します。"

PROMPT=$(tail -n +5 .claude/commands/journal-today.md)
# 2026-10-06 事故: claude が起動ログと親プロセス（このスクリプト）を見て「別の自動実行が
# 生成中なので待つ」と判断し、記事を書かずに終了した（自分自身を待っていた）。
# 2026-10-13（P-335）: 末尾の「言葉の決まり」はオーナー指示の表現の決まり（正本は CLAUDE.md の【表現の決まり】）。
# journal-today.md の言い方は 2026-10-14 に直したため、読み替えの一文は無くした。
SELF_HEADER="【無人実行・launchd】あなたは run_journal_local.sh（launchd の日次自動実行）から起動された生成本体です。
実行中の run_journal_local.sh・caffeinate・.local-logs の「生成を開始」ログはすべてあなた自身の実行です。
別の実行の完了を待ったり、様子見で終了したりせず、本日 ${TODAY_JST} の記事生成を最後まで進めてください。
応答できる人はいないため、質問や確認待ちで止まらないこと。
【言葉の決まり（オーナー指示 2026-10-11・P-335）】店舗の選定にはAIによる情報収集・分析を活用しています。人間の飲食業界関係者が店を選んでいる・記事を書いているように読める言い方は、候補・angle・リード・タイトル・本文のどこにも書かないこと。「業界人」「現役の店長」「現役の飲食店マネージャー」「飲食のプロ」「中の人」「目利き」「編集部が選ぶ」を、選んだ人・書いた人・視点の持ち主の意味で使わない。仕入れ・原価・オペレーションなど業界の仕組みを解説する題材は、これまでどおり書いてよい。採点は語の有無で点が変わらない（P-333）。詳細は CLAUDE.md の【表現の決まり】と agents/editor.md。
【名古屋バイツの基本方針（本人 2026-11-16・原文 docs/brand-policy/nagoya_bites.md）】記事・SNS原稿・候補のすべてで、店の宣伝ではなく読者の判断材料を書く。確認できた事実・利用者の口コミ・編集部の分析・未確認の点を分けて書き、確かめられないことは推測で埋めない。料金・追加費用・席・利用条件・混み具合など来店前に知りたいことを重視する。実際に行っていない店を行ったように見せない（「行ってきた」「実食」「食レポ」「潜入」を使わない）。点数・順位で並べず「こんな人に合う」と相性で伝える。良い点だけでなく注意点も書く。煽り（「最強」「間違いない」「激安」「驚き価格」「必見」など）を使わない。主な型は店選びガイド・比較特集・話題のお店紹介の3つ。現地訪問を前提にしない。避ける言い回しは validate_journal_draft.js の 5c で止まる。"
PROMPT="${SELF_HEADER}

${PROMPT}"
if [ "$RESUME_FROM_CANDIDATES" = "1" ]; then
  RESUME_HEADER="【前回実行の中間成果物から再開 — [RESUME from candidates: ${TODAY_JST}]】
data/journal_candidates/${TODAY_JST}.json に採点済みの候補アングルが保存されています。
Step 2（テーマ取得）と Step 3（候補生成・採点）は完了済みです。
このファイルを読んで最高スコアの PASS 候補を確認し、journal-today.md の Step 3.5（写真調査）以降から作業を再開してください。
再開である旨を実行ログの冒頭に「[RESUME from candidates: ${TODAY_JST}]」と記録してください。"
  PROMPT="${RESUME_HEADER}

${PROMPT}"
  log "再開プロンプトを使用します（Step 3.5 以降から再開）"
fi

if [ "$SKIP_CLAUDE" = "0" ]; then
  MAX_CLAUDE_ATTEMPTS=3
  CLAUDE_ATTEMPT=1
  while :; do
    log "claude 生成を開始（サブスク認証・許可は最小の道具のみ・試行 ${CLAUDE_ATTEMPT}/${MAX_CLAUDE_ATTEMPTS}）"
    # この試行の出力だけを見て利用上限を判定するため、ログの位置を覚えておく（ISSUE-184）
    ATTEMPT_LOG_START=$(wc -c < "$LOG" | tr -d ' ')
    # caffeinate -s -i -d -u で生成中のスリープ（アイドル・蓋閉じ[AC時]・ディスプレイ）を防ぐ。
    # AC電源でなければ -s は無効化される（man caffeinate）ため、上で記録した電源状態の
    # 警告と併せて運用すること。
    run_with_timeout "$CLAUDE_TIMEOUT_SEC" \
      caffeinate -s -i -d -u "$CLAUDE_BIN" --print "$PROMPT" --permission-mode dontAsk --allowedTools "$CLAUDE_ALLOWED_TOOLS"
    CLAUDE_RC=$?
    log "claude 終了コード: ${CLAUDE_RC}"
    if [ "$CLAUDE_RC" = "0" ]; then
      break
    fi
    # 124 = run_with_timeout による打ち切り。ログには何も出ないまま止まるため、
    # 下のネットワークエラー判定（ログの文字列を見る）ではリトライ対象にならない。
    # ハングは再試行で直ることが多いので、ここで明示的に再試行へ回す。
    if [ "$CLAUDE_RC" = "124" ]; then
      if [ "$CLAUDE_ATTEMPT" -ge "$MAX_CLAUDE_ATTEMPTS" ]; then
        log "応答なしが ${MAX_CLAUDE_ATTEMPTS} 回続いたため諦めます。"
        record_health "hang" "claude が ${CLAUDE_TIMEOUT_SEC}秒 応答せず（${MAX_CLAUDE_ATTEMPTS}回連続）"
        break
      fi
      log "応答なしのため 30秒待機してリトライします。"
      sleep 30
      CLAUDE_ATTEMPT=$((CLAUDE_ATTEMPT + 1))
      continue
    fi
    # 利用上限なら解除まで待って作り直す（試行の回数には数えない。待つ回数は usage_limit_wait が数える・ISSUE-184）
    if usage_limit_wait "$(tail -c +$((ATTEMPT_LOG_START + 1)) "$LOG")" "生成の試行 ${CLAUDE_ATTEMPT}"; then
      continue
    fi
    if grep -qE "Invalid authentication credentials|Failed to authenticate" "$LOG"; then
      log "認証エラーを検出。リトライしても復旧しないため即座に諦めます。"
      break
    fi
    if [ "$CLAUDE_ATTEMPT" -ge "$MAX_CLAUDE_ATTEMPTS" ]; then
      log "最大試行回数（${MAX_CLAUDE_ATTEMPTS}）に到達。諦めます。"
      break
    fi
    # 2026-09-16: バッテリー駆動中の DNS 解決失敗（"API Error: Can't reach the API server — check your
    # internet or DNS (ENOTFOUND)"）がこの一覧に無く、リトライが一度も発火せず即 HOLD になった。
    # ENOTFOUND / EAI_AGAIN は名前解決の一時失敗（スリープ復帰直後・回線切替時）で、再試行で直る典型なので追加。
    if ! grep -qE "socket connection was closed|Connection closed mid-response|Connection error|stream (was )?(closed|interrupted)|FailedToOpenSocket|ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|network|Unable to connect to API|Can't reach the API server|check your internet or DNS|API Error: 5[0-9][0-9]|Overloaded" "$LOG"; then
      log "既知のネットワーク一時エラーではないためリトライしません。"
      break
    fi
    log "ネットワーク一時エラーを検出。30秒待機してリトライします。"
    sleep 30
    CLAUDE_ATTEMPT=$((CLAUDE_ATTEMPT+1))
  done
else
  log "🔄 [RESUME] claude 全工程をスキップしました（下書きHTMLから直接 Step 5 へ）"
fi

# ---- 5. 検証 ----
# (a) published.json に本日エントリが入ったか
OK=$(node -e "
  try {
    const p = require('./data/journal_published.json');
    process.stdout.write((p.entries||[]).some(e=>e.date==='${TODAY_JST}') ? '1' : '0');
  } catch (e) { process.stdout.write('0'); }
")
if [ "$OK" != "1" ]; then
  # ---- 自動復旧（ISSUE-077 / C: never-stop 保証）----
  # 「記事は完成しているのに published.json が未登録」= エージェントが登録前に停止した状態。
  # 実例: 2026-07-22（validator の誤検知で die → 本番404）/ 2026-07-27（95点ゲート未達で
  # 承認待ち。ヘッドレスなので誰も答えられない）。成果物が揃っていて独立 validator が
  # PASS するなら、ラッパー側で登録して通常フローに戻す。
  # ※ validator は迂回しない。品質ゲートを通らないものは HOLD にして公開しない。
  log "published.json に ${TODAY_JST} が未登録。エージェントが登録前に停止した可能性があるため、成果物からの自動復旧を試みます。"

  RESCUE_HTML=""
  for f in journal/"${TODAY_JST}"-*.html; do
    [ -e "$f" ] && RESCUE_HTML="$f" && break
  done
  RESCUE_MD="docs/daily-posts/${TODAY_JST}.md"

  if [ -z "$RESCUE_HTML" ]; then
    MISSING_REASON="記事HTML（journal/${TODAY_JST}-*.html）が存在しない。生成そのものが失敗しています。"
    if [ "$POWER_SOURCE" = "Battery" ] && grep -qE "Connection closed mid-response|socket connection was closed|ECONNRESET|ENOTFOUND|EAI_AGAIN|Can't reach the API server|stream (was )?(closed|interrupted)" "$LOG"; then
      MISSING_REASON="${MISSING_REASON} 実行時 Mac はバッテリー駆動でした。バッテリー駆動中は蓋閉じ(clamshell)スリープを caffeinate でも防げないため、生成中に接続が切断された可能性が高いです（2026-08-18 判明）。ACアダプタを接続した状態で再実行してください。"
    fi
    hold "$MISSING_REASON"
  fi
  if [ "$SNS_DRAFT_REQUIRED" = "1" ]; then
    if [ ! -f "$RESCUE_MD" ]; then
      hold "SNS原稿（${RESCUE_MD}）が存在しない。生成が途中で止まっています。記事HTML=${RESCUE_HTML}"
    fi
  else
    RESCUE_MD=""
  fi

  log "成果物を検出: ${RESCUE_HTML}${RESCUE_MD:+ / ${RESCUE_MD}}"
  log "独立 validator で公開可否を判定します（品質ゲートは迂回しません）。"
  if ! node scripts/validate_journal_draft.js "$RESCUE_HTML" ${RESCUE_MD:+"$RESCUE_MD"} >>"$LOG" 2>&1; then
    hold "validator が FAIL。品質ゲートを通らないため公開しません。詳細は ${LOG} の末尾を確認してください。"
  fi
  log "✅ validator PASS。ラッパー側で published.json に登録します。"

  node scripts/register_journal_entry.js "$RESCUE_HTML" --by-wrapper >>"$LOG" 2>&1 \
    || hold "published.json への登録に失敗しました（register_journal_entry.js）。"

  node scripts/build_journal_index.js >>"$LOG" 2>&1 \
    || hold "索引・フィードの再生成に失敗しました（build_journal_index.js）。"

  OK=$(node -e "
    try {
      const p = require('./data/journal_published.json');
      process.stdout.write((p.entries||[]).some(e=>e.date==='${TODAY_JST}') ? '1' : '0');
    } catch (e) { process.stdout.write('0'); }
  ")
  if [ "$OK" != "1" ]; then
    hold "登録処理は成功したのに published.json に ${TODAY_JST} が反映されていません。状態異常です。"
  fi
  log "🔧 自動復旧に成功しました。通常フロー（検証 → commit → push）に合流します。"
fi
log "✅ ${TODAY_JST} のジャーナルが published.json に登録されました。"

# (b) 本日エントリの slug を取得して、対応する journal/<slug>.html が実在するか確認
TODAY_SLUG=$(node -e "
  const p = require('./data/journal_published.json');
  const e = (p.entries||[]).find(x=>x.date==='${TODAY_JST}');
  process.stdout.write(e ? (e.slug||'') : '');
")
if [ -z "$TODAY_SLUG" ]; then
  die "published.json に本日エントリはあるが slug が空。整合性異常。"
fi
ARTICLE_HTML="journal/${TODAY_SLUG}.html"
if [ ! -f "$ARTICLE_HTML" ]; then
  # ドラフト残置のケースを救済（claude が Step 7 の mv に失敗した想定）
  DRAFT="journal/drafts/${TODAY_SLUG}.html"
  if [ -f "$DRAFT" ]; then
    log "本番に未移動のドラフトを発見。journal/ へ昇格します。"
    mv "$DRAFT" "$ARTICLE_HTML" || die "ドラフト昇格に失敗: $DRAFT → $ARTICLE_HTML"
  else
    die "記事HTMLが見つかりません: $ARTICLE_HTML（drafts/ にもなし）。生成異常。"
  fi
fi
log "✅ 記事HTML確認: $ARTICLE_HTML"

# (c) docs/daily-posts/<date>.md が実在するか
#     ただし SNS原稿の生成自体が停止されている場合（generate_sns_draft=false）は
#     「無いのが正常」なので必須にしない。ここを無条件必須にしていたことが 9/6 の
#     未公開事故の原因（上の SNS_DRAFT_REQUIRED のコメント参照）。
DAILY_MD="docs/daily-posts/${TODAY_JST}.md"
if [ "$SNS_DRAFT_REQUIRED" = "1" ]; then
  if [ ! -f "$DAILY_MD" ]; then
    die "SNS原稿が見つかりません: $DAILY_MD。生成異常。"
  fi
else
  if [ -f "$DAILY_MD" ]; then
    log "ℹ️ SNS原稿は不要設定ですが $DAILY_MD が存在するため validator に渡します。"
  else
    DAILY_MD=""
    log "✅ SNS原稿チェックはスキップ（generate_sns_draft=false）"
  fi
fi

# (d) 独立 validator（claude が PASS を主張しても、ラッパーが独立に検証）
#     md は省略可（validator は mdPath 無指定時に該当項目を自動スキップする設計）。
if ! node scripts/validate_journal_draft.js "$ARTICLE_HTML" ${DAILY_MD:+"$DAILY_MD"} >>"$LOG" 2>&1; then
  die "validator が FAIL を返しました（ラッパー側の独立検証）。$LOG の末尾を確認してください。"
fi
log "✅ ラッパー独立 validator PASS"

# (d2) 記事の事実の検査（S4-1〜S4-3・記録だけ）。
#     出典を取り直して本文の数字と照らし（事実台帳）、別プロセスの読み手に所見を出させ（独立した読み手）、
#     「本番の条件ならどの道か」を data/journal_audit/ に残す。公開の条件には一切使わない（claims_gate.mode が
#     shadow の間）。どの段が失敗・打ち切りでも公開は止めない（|| log のみ）。off にすると全部飛ばす。
#     enforce に切り替える配線は S4-5（本人の承認後）の別の変更で行う。ここは HOLD 判定を変えない。
CLAIMS_GATE_MODE=$(node -e "
  try { process.stdout.write(String((require('./data/journal_gate_policy.json').claims_gate||{}).mode||'shadow')); }
  catch (e) { process.stdout.write('shadow'); }
" 2>/dev/null)
if [ "$CLAIMS_GATE_MODE" = "off" ]; then
  log "ℹ️ claims_gate=off のため事実の検査（記録）を飛ばします"
else
  log "事実台帳と出典の照合（verify_article_claims.js・記録だけ）"
  run_with_timeout 300 node scripts/verify_article_claims.js --date "$TODAY_JST" >>"$LOG" 2>&1 \
    || log "⚠️ verify_article_claims.js 失敗（非ブロッキング・記録だけの段）"
  log "独立した読み手（review_article_independent.js・記録だけ）"
  run_with_timeout 300 caffeinate -s -i -d -u node scripts/review_article_independent.js --date "$TODAY_JST" --claude-bin "$CLAUDE_BIN" >>"$LOG" 2>&1 \
    || log "⚠️ review_article_independent.js 失敗（非ブロッキング・記録だけの段）"
  log "3つの道と監査の履歴（journal_lane.js・記録だけ）"
  node scripts/journal_lane.js --date "$TODAY_JST" >>"$LOG" 2>&1 \
    || log "⚠️ journal_lane.js 失敗（非ブロッキング・記録だけの段）"
fi

# (e) 記事 slug が feed.xml に載っているか。漏れていれば build_journal_index.js を走らせて救済。
if ! grep -q "${TODAY_SLUG}" journal/feed.xml 2>/dev/null; then
  log "feed.xml に ${TODAY_SLUG} が見当たらないため build_journal_index.js を再実行"
  node scripts/build_journal_index.js >>"$LOG" 2>&1 || die "build_journal_index.js が失敗"
  if ! grep -q "${TODAY_SLUG}" journal/feed.xml 2>/dev/null; then
    die "再生成しても feed.xml に ${TODAY_SLUG} が出現せず。状態異常。"
  fi
  log "✅ feed.xml に ${TODAY_SLUG} を確認（再生成後）"
fi

# ---- 5f. 関連記事リンクを更新（SEO-046）----
# 新記事公開後に全記事の <div class="related"> を「直近3本の他記事＋特集リンク」に更新する。
# 失敗しても記事公開を止めないため非ブロッキング（|| true）。
log "関連記事リンクを更新（refresh_journal_related.js）"
node scripts/refresh_journal_related.js >>"$LOG" 2>&1 || log "⚠️ refresh_journal_related.js 失敗（非ブロッキング）"

# ---- 5g. サイト紹介文を記事冒頭に注入（SEO-008）----
# 「NAGOYA BITES — 名古屋の厳選1,100店超…」1行 + index.html リンクを art-body 先頭に設置。
# 検索流入で入ったユーザーがサイト全体を知らないまま離脱するのを防ぐ。
# 失敗しても記事公開を止めないため非ブロッキング（|| true）。
log "サイト紹介文を記事冒頭に注入（add_journal_site_intro.js）"
node scripts/add_journal_site_intro.js "$ARTICLE_HTML" >>"$LOG" 2>&1 || log "⚠️ add_journal_site_intro.js 失敗（非ブロッキング）"

# ---- 5h. OGP画像を SNS が描画できる形に確定させる ----
# X / Facebook / LINE は og:image の SVG を描画しない。図解を hero にした日は
# そのままだとSNS共有でサムネイルが出ず、日次ジャーナルの主要導線の CTR を落とす。
# 記事HTMLは claude が直接書く経路もある（generate_daily_draft.js を通らない）ため、
# ラッパー側でも独立に正規化する（validator と同じ「ラッパーが独立に担保する」方針）。
# 記事公開そのものは止めないため非ブロッキング。取りこぼしは CI の --check が拾う。
# --only で当日分だけに絞るのは必須。過去記事まで書き換えると surgical な git add から漏れ、
# 作業ツリーが汚れたまま翌日を迎えて git pull が死ぬ（過去に複数回起きた故障モード）。
log "OGP画像を正規化（render_og_figures.js → normalize_og_images.js）"
node scripts/render_og_figures.js --only "$TODAY_JST" >>"$LOG" 2>&1 || log "⚠️ render_og_figures.js 失敗（非ブロッキング）"
node scripts/normalize_og_images.js --only "$TODAY_JST" >>"$LOG" 2>&1 || log "⚠️ normalize_og_images.js 失敗（非ブロッキング）"

# ---- 5i. X 用の文面を書く（P-476・docs/decisions/0047-x-post-drafts.md）----
# Claude（ツールなし・フックなし）に docs/x-post-prompt.md と今日の記事を渡し、投稿のときと同じ検査を
# 通った文面だけを data/x_post_drafts/<date>.json に保存する。下のコミットに同乗させるのは必須
# （x-post.yml は journal_published.json の push で動くので、別に push すると先に定型の投稿が出る）。
# 書けなくても公開は止めない（投稿は題名＋ポイントの定型に戻る）。打ち切りは write_x_draft.js の
# draft.timeoutSec × attempts と、ここの run_with_timeout（660秒＝300秒×2＋余裕・2026-11-24 に360から）の二重にする。
log "X 用の文面を作成（write_x_draft.js）"
run_with_timeout 660 caffeinate -s -i -d -u node scripts/write_x_draft.js --date "$TODAY_JST" --claude-bin "$CLAUDE_BIN" \
  || log "⚠️ write_x_draft.js 失敗（非ブロッキング・X は定型で投稿）"

# ---- 5i2. X の昼の投稿（1日の2本目・リンクなし・docs/decisions/0095）の文面 ----
# 5i の文面と別の切り口にするので、5i の後に書く。書けなくても公開は止めない（2本目が出ないだけ）。
# 打ち切り 210秒 = secondPost.timeoutSec 90 × attempts 2 ＋余裕
log "X の昼の投稿の文面を作成（write_x_second.js）"
run_with_timeout 210 caffeinate -s -i -d -u node scripts/write_x_second.js --date "$TODAY_JST" --claude-bin "$CLAUDE_BIN" \
  || log "⚠️ write_x_second.js 失敗（非ブロッキング・昼の投稿は休み）"

# ---- 5j. X 用の画像カード（自前の PNG・policy の imageCard）----
# 日付の偶奇（か SNS分析ツールの週の予定の media 指定）で付ける日だけ assets/x-cards/<date>.png を作る。
# 付ける・付けないの記録 data/x_post_cards/<date>.json も下のコミットに同乗させる（GitHub Actions は日本語の字形が
# 無いかもしれないので作るのは Mac 側）。失敗しても公開は止めない（画像なしで投稿される）。
log "X 用の画像カードを作成（make_x_image_card.js）"
run_with_timeout 120 node scripts/make_x_image_card.js --date "$TODAY_JST" \
  || log "⚠️ make_x_image_card.js 失敗（非ブロッキング・X は画像なしで投稿）"

# ---- 5k. 写真の提供表示と記事台帳をラッパーが必ず足す（2026-11-21 の build.yml 失敗の再発防止）----
# 本文写真（ホットペッパー）は足す段がフッターの生成より後なので、「画像提供」の表示が漏れることがある。
# 確認台帳（data/article_review_ledger.json）は書き手の Claude が足す手順だったが、足さない日に npm test が落ちた。
# どちらもべき等・通信なし。失敗しても公開は止めない（取りこぼしは CI の npm test が拾う）。
log "写真の提供表示と記事台帳を反映（add_hp_credit.js・build_article_review_ledger.js）"
node scripts/add_hp_credit.js >>"$LOG" 2>&1 || log "⚠️ add_hp_credit.js 失敗（非ブロッキング）"
node scripts/build_article_review_ledger.js >>"$LOG" 2>&1 || log "⚠️ build_article_review_ledger.js 失敗（非ブロッキング）"

# ---- 6. ラッパーが commit & push を確実に実行 ----
# claude (journal-today.md Step 10) は「ユーザー承認後のみ push」と定義されているため
# ヘッドレスでは承認者が居らず未 push 終了になる。それを補うため、ここで強制 commit/push する。
# 未追跡 junk（root の *.html や " 2.json" 等）の混入を防ぐため surgical に指定。
log "ラッパー側で commit & push を実行（claude の承認待ちフローを迂回）"

# 正常公開を記録する。ファイルは下の TRACKED_UPDATES に含めて通常のコミットに同乗させる
# （単独 push はしない＝作業ツリーを汚したまま翌朝を迎えることが無いようにする）。
record_health "ok" "正常に公開"

# 今日付の新規記事HTML、SNS原稿、本日付の SVG / candidates を列挙
TODAY_FILES=()
for p in \
  "journal/${TODAY_JST}"-*.html \
  "docs/daily-posts/${TODAY_JST}.md" \
  "data/journal_candidates/${TODAY_JST}.json" \
  "assets/journal-figures/${TODAY_JST}"-*.svg \
  "assets/journal-figures/${TODAY_JST}"-*.png \
  "data/x_post_drafts/${TODAY_JST}.json" \
  "data/x_second_drafts/${TODAY_JST}.json" \
  "data/x_post_cards/${TODAY_JST}.json" \
  "data/journal_claims/${TODAY_JST}.json" \
  "data/journal_claims/${TODAY_JST}.review.json" \
  "data/journal_audit/${TODAY_JST}.json" \
  "assets/x-cards/${TODAY_JST}.png" ; do
  for f in $p; do
    [ -e "$f" ] && TODAY_FILES+=("$f")
  done
done

# 既存 tracked file の更新（surgical）
TRACKED_UPDATES=(
  data/journal_published.json
  data/journal_health.json
  data/pending_stores.json
  data/editorial_column_backlog.json
  data/journal_stash_alert.json
  data/article_review_ledger.json
  # リンク画像選び（generate_daily_draft.js）が測った写真の幅。残すと翌朝の取り込みで衝突の元になるので記事に同乗させる
  data/hotpepper_photo_sizes.json
  "$PLACES_LOCAL_USAGE_FILE"
  index.html
  journal/feed.xml
  journal/feed.atom
  journal/index.html
)

# claude 実行中にグローバルの Session Autopilot フックが autopilot/work-* ブランチを切って
# 自動コミットすると、以降の `git push origin main` は古い main を送るだけで拒否される
# （2026-10-03 事故: 記事は生成・コミット済みなのに push 失敗で未公開）。
# そのブランチが main の子孫なら main をそこへ早送りして戻す（作業ツリーはそのまま）。
CUR_BRANCH=$(git branch --show-current)
if [ "$CUR_BRANCH" != "main" ]; then
  log "⚠️ 現在のブランチが main ではありません（${CUR_BRANCH}）。main へ戻します。"
  # 生成の途中で main 自体が origin へ進むと（取り込みの同期）、Autopilot ブランチは main の子孫で
  # なくなる（2026-11-17: 記事はできたのにここで止まり未公開）。autopilot/work-* は記事を含む
  # こちらの作業なので main として付け替え、push の段の journal_sync_origin_main（rebase）で origin に重ねる。
  if [ -n "$CUR_BRANCH" ] && { git merge-base --is-ancestor main HEAD || [[ "$CUR_BRANCH" == autopilot/work-* ]]; }; then
    git checkout -B main HEAD >>"$LOG" 2>&1 || die "main への付け替えに失敗（${CUR_BRANCH}）"
    git branch -D "$CUR_BRANCH" >>"$LOG" 2>&1 || true
    log "main を ${CUR_BRANCH} の先端へ早送りしました。"
  else
    die "ブランチ ${CUR_BRANCH:-detached} が main の子孫ではありません。手動で確認してください。"
  fi
fi

git add "${TODAY_FILES[@]}" 2>>"$LOG" || true
for f in "${TRACKED_UPDATES[@]}"; do
  [ -e "$f" ] && git add "$f" 2>>"$LOG" || true
done
# refresh_journal_related.js が更新した他記事の関連リンクも含める（SEO-046）
git add journal/ 2>>"$LOG" || true

# ステージに差分が無ければ「claude が既に commit 済み」の可能性。
# その場合は HEAD が origin/main より進んでいるはずなので、未push分を push する。
if git diff --staged --quiet; then
  # 念のため origin の最新を取得（push前提条件の比較に必要）
  git fetch origin main >>"$LOG" 2>&1 || true
  AHEAD=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
  REMOTE_HAS=$(git log origin/main --oneline -- "journal/${TODAY_JST}-"*.html 2>/dev/null | head -1)
  if [ "$AHEAD" -gt 0 ]; then
    log "ローカル HEAD が origin/main より ${AHEAD} コミット進んでいます（claude が commit 済み）。push します。"
    if ! git push origin main >>"$LOG" 2>&1; then
      log "push 拒否。origin/main を取り込み直して再 push します。"
      journal_sync_origin_main || die "再同期に失敗"
      git push origin main >>"$LOG" 2>&1 || die "再 push に失敗"
    fi
    log "🚀 既存ローカルコミットを main へ push 完了。"
    exit 0
  elif [ -n "$REMOTE_HAS" ]; then
    log "origin/main に既に本日記事のコミットあり: ${REMOTE_HAS}"
    exit 0
  else
    die "ステージ差分なし・HEAD は origin と同位・origin にも本日記事なし。状態が不明のため手動確認してください。"
  fi
fi

# commit: 失敗（UU 残置や hook エラー等）したら必ず die する。
# 旧コードは exit 状態を見ずに進み、後続の push が no-op で「Everything up-to-date」を
# 返したため、ラッパーが「🚀 成功」と偽の成功ログを出してしまっていた（2026-05-25 事故）。
if ! git -c user.name="NAGOYA BITES Daily" -c user.email="daily@nagoya-bites" \
       commit -m "journal: ${TODAY_JST} — ローカル自動生成（launchd）" >>"$LOG" 2>&1; then
  log "❌ git commit が失敗しました。直近の状態:"
  git status -sb | tee -a "$LOG"
  die "commit 失敗。手動で原因を確認してください。"
fi

# 念のため、commit 後 HEAD が実際に origin/main より進んだか検証（黙って commit が空だった等を弾く）
AHEAD_AFTER_COMMIT=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
if [ "$AHEAD_AFTER_COMMIT" -lt 1 ]; then
  die "commit 完了とされたが HEAD が origin/main を超えていません。状態不明。"
fi

# 記事HTML が今回のコミットに含まれているか（メタデータだけ commit のリンク切れを防ぐ）
if ! git diff --name-only "origin/main..HEAD" | grep -q "^${ARTICLE_HTML}$"; then
  log "コミット範囲に ${ARTICLE_HTML} が含まれていません:"
  git diff --name-only "origin/main..HEAD" | tee -a "$LOG"
  die "記事HTMLが未コミット。site でリンク切れになるため push しません。"
fi

# push: rejected なら 1回だけ origin/main を取り込み直して retry
if ! git push origin main >>"$LOG" 2>&1; then
  log "push 拒否。origin/main を取り込み直して再 push します。"
  journal_sync_origin_main || die "再同期に失敗"
  # 再同期後も UU が出ていないか確認
  UU_RETRY=$(git ls-files --unmerged | wc -l | tr -d ' ')
  [ "$UU_RETRY" != "0" ] && die "再同期で UU 発生。手動解消してください。"
  git push origin main >>"$LOG" 2>&1 || die "再 push に失敗"
fi

# 最終検証: origin に本当に反映されたか
git fetch origin main >>"$LOG" 2>&1 || true
if ! git log origin/main --oneline -1 -- "journal/${TODAY_JST}-"*.html >/dev/null 2>&1 || \
   [ -z "$(git log origin/main --oneline -- "journal/${TODAY_JST}-"*.html 2>/dev/null)" ]; then
  die "push 後も origin/main に本日記事の commit が見えません。状態を手動確認してください。"
fi

log "🚀 main へ push 完了（origin に本日記事の commit を確認）。"

# note への下書き保存（docs/decisions/0054）。非ブロッキング: 失敗しても公開済みの記事には影響しない。
# mode は data/note_post_policy.json（off / dry-run / draft / live）。窓が30秒ほど出る（画面なしだと note が 403 で拒否するため）。
# 台帳 data/note_post_log.json は .gitignore 済み（push 後に作業ツリーを汚して翌日の pull を壊さないため）
NOTE_MODE=$(node -e "console.log(require('./data/note_post_policy.json').mode)" 2>/dev/null || echo off)
if [ "$NOTE_MODE" = "draft" ] || [ "$NOTE_MODE" = "live" ]; then
  # 投稿に使う Chrome for Testing が消えていたら入れ直す（あれば一瞬で終わる・ADR 0086）。入れられない日も、普段の Chrome で投稿は続ける
  if ! run_with_timeout 1200 node scripts/note_login.js --install-browser >>"$LOG" 2>&1; then
    log "⚠️ 投稿に使う Chrome for Testing を入れ直せませんでした（非ブロッキング・この日は普段の Chrome で投稿します）"
  fi
  log "note へ送信（post_note.js・mode=${NOTE_MODE}）"
  if ! run_with_timeout 600 caffeinate -s -i -d -u node scripts/post_note.js --date "$TODAY_JST" >>"$LOG" 2>&1; then
    # 1回だけやり直す。下書きを保存できていれば同じ下書きを開き直して公開だけやり直す（下書きは増えない。
    # 公開まで済んでいた場合は「投稿する」が無いので二重には出ない）。2026-10-24 は公開に進めず下書きのまま残った
    # やり直しは元のブラウザ（普段の Chrome の実行ファイルと元の専用プロファイル）で行う。Chrome for Testing を note が断った日も止めない（ADR 0086）
    log "note への送信に失敗。60秒後に1回だけ、元のブラウザでやり直します"
    sleep 60
    if ! run_with_timeout 600 caffeinate -s -i -d -u env NOTE_BROWSER=chrome node scripts/post_note.js --date "$TODAY_JST" >>"$LOG" 2>&1; then
      log "⚠️ note への送信に失敗（非ブロッキング）。画面の写真: ~/.config/nagoya-bites/note-fail/"
      notify "note 下書き失敗" "ログ: $LOG。未ログインなら node scripts/note_login.js --google"
    fi
  fi
  # 成否を data/note_post_health.json に書いたので push する（Mac の通知は補助。主経路は見張り役の Issue）
  push_health
fi

# note の数字（自分の記事のビュー・スキ・コメントとフォロワー）を1日1回読む（docs/decisions/0059）。
# 非ブロッキング: 失敗しても公開済みの記事・X・note の投稿には影響しない。読むだけ（書き込み・スキ・フォローはしない）。
# 保存先は ~/.config/sns-analyzer-x/nagoya_bites/note_metrics.json（公開リポジトリには置かない。SNS分析ツールがここも読む）。同じ日に2回動いても行は増えない
log "note の数字を取得（fetch_note_stats.js）"
if ! run_with_timeout 240 caffeinate -s -i -d -u node scripts/fetch_note_stats.js >>"$LOG" 2>&1; then
  log "⚠️ note の数字の取得に失敗（非ブロッキング・その日は取得なし）"
  notify "note の数字の取得失敗" "ログ: $LOG。未ログインなら node scripts/note_login.js --google"
fi
exit 0
