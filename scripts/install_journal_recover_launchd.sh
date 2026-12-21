#!/bin/bash
# 日次ジャーナルの「同じ日のうちの自動復旧」（com.nagoyabites.journal-recover）を launchd に登録する。何度実行しても同じ結果になる。
# 12:00 と 15:00 JST に run_journal_local.sh --recover-push を動かす（X の 18:00 に間に合う時刻・Ondine #3872）。
# 記事が commit 済みで push だけ失敗した日に、取り込みと push をやり直す。生成・検査はしない。やることが無い日は何もしない。
# 止めるとき: launchctl bootout gui/$(id -u)/com.nagoyabites.journal-recover && rm ~/Library/LaunchAgents/com.nagoyabites.journal-recover.plist
set -euo pipefail
LABEL=com.nagoyabites.journal-recover
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$HOME/nagoya-bites"
mkdir -p "$REPO/.local-logs"
cat >"$PLIST" <<X
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array>
<string>/bin/bash</string><string>$REPO/scripts/run_journal_local.sh</string><string>--recover-push</string>
</array>
<key>WorkingDirectory</key><string>$REPO</string>
<key>StartCalendarInterval</key><array>
<dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
<dict><key>Hour</key><integer>15</integer><key>Minute</key><integer>0</integer></dict>
</array>
<key>RunAtLoad</key><false/>
<key>ProcessType</key><string>Background</string>
<key>Nice</key><integer>10</integer>
<key>StandardOutPath</key><string>$REPO/.local-logs/launchd-recover-out.log</string>
<key>StandardErrorPath</key><string>$REPO/.local-logs/launchd-recover-err.log</string>
</dict></plist>
X
plutil -lint "$PLIST"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl print "gui/$(id -u)/$LABEL" | grep -E 'state|path' | head -3
