#!/bin/bash
# NAGOYA BITES — 食べログへのリンクが切れていないかを、1日1回 1/7 ずつ Mac で確かめる（docs/decisions/0092）。
# 食べログは CI の取得に 403 を返すので、GitHub の検査（external-links.yml）では開けない。Mac からは普通に開ける。
# Mac からも断られたら、5件続いた所でやめて次の日にまた試す（回避しない・docs/decisions/0013）。
#
# scripts/run_triage_local.sh（launchd・1日3枠）が、origin/main の写しの中で最後に呼ぶ。その日の分が済んでいれば何もしない。
# 止まったら external-links.yml が Issue で知らせる（食べログの一番古い確認が14日より前のとき）。
set -uo pipefail
BASE="${LINK_CHECK_BASE:-$HOME/.cache/nagoya-bites/triage}"
TODAY="$(TZ=Asia/Tokyo date +%Y-%m-%d)"
STAMP="$BASE/link-check-done"
log() { echo "[$(TZ=Asia/Tokyo date '+%F %T')] link-check: $*"; }
[ "$(cat "$STAMP" 2>/dev/null)" = "$TODAY" ] && { log "今日の分は済んでいる"; exit 0; }

git fetch -q origin main && git checkout -q --detach origin/main || { log "❌ 最新の main にできない"; exit 1; }
node scripts/audit_external_links.js --slice auto --host tabelog.com --write || { log "❌ 検査が失敗"; exit 1; }
# GitHub からは断られる・つながらないサイトのうち、Mac からは開ける物を確かめる（数字が日によって揺れないように）
node scripts/audit_external_links.js --retry --write || log "開き直しは次の回にする"
# 別の店を指していないかの照合も、CI では食べログを開けず止まっていたので、ここで少しずつ進める
node scripts/audit_store_link_identity.js --scope all --kind tabelog --limit 60 || true
node scripts/audit_external_links.js --sweep
node scripts/audit_internal_links.js --check && node scripts/audit_design_system.js --check \
  || { log "❌ 記事の検査に通らないので、何も反映しない"; git checkout -q -f --detach origin/main; exit 1; }

git add data/external_links_dead.json data/external_links_report.json \
  data/store_link_identity_checked.json data/store_link_identity_report.json features journal stores
if git diff --staged --quiet; then log "変更なし"; echo "$TODAY" >"$STAMP"; exit 0; fi
git commit -q -m "chore(links): 食べログのリンクの検査 $TODAY" || { log "❌ コミットできない"; exit 1; }
for i in 1 2 3 4; do
  if git push -q origin HEAD:main; then echo "$TODAY" >"$STAMP"; log "✅ 反映した"; exit 0; fi
  git fetch -q origin main
  git rebase -q origin/main || { git rebase --abort; log "main の変更と競合した（次の枠でやり直す）"; exit 1; }
done
log "❌ push が通らない（次の枠でやり直す）"
exit 1
