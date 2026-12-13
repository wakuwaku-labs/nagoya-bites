#!/bin/bash
# 「利用者の声」「検索アドバイス」の定期実行（com.nagoyabites.triage）を launchd に登録する。何度実行しても同じ結果になる。
# 本体は毎回 origin/main の版を読むので、メインの作業フォルダが古い・汚れていても動く。
# 止めるとき: launchctl bootout gui/$(id -u)/com.nagoyabites.triage && rm ~/Library/LaunchAgents/com.nagoyabites.triage.plist
set -euo pipefail
LABEL=com.nagoyabites.triage
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$HOME/nagoya-bites"
mkdir -p "$HOME/.cache/nagoya-bites/triage"
cat >"$PLIST" <<X
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array>
<string>/bin/bash</string><string>-c</string>
<string>B="\$HOME/.cache/nagoya-bites/triage"; /usr/bin/git -C "$REPO" fetch -q origin main; /usr/bin/git -C "$REPO" show origin/main:scripts/run_triage_local.sh &gt;"\$B/run.\$\$.sh" &amp;&amp; mv "\$B/run.\$\$.sh" "\$B/run.sh" &amp;&amp; exec /bin/bash "\$B/run.sh"</string>
</array>
<key>StartCalendarInterval</key><array>
<dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>40</integer></dict>
<dict><key>Hour</key><integer>13</integer><key>Minute</key><integer>10</integer></dict>
<dict><key>Hour</key><integer>21</integer><key>Minute</key><integer>31</integer></dict>
</array>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key><string>$HOME/.cache/nagoya-bites/triage/launchd.log</string>
<key>StandardErrorPath</key><string>$HOME/.cache/nagoya-bites/triage/launchd.log</string>
</dict></plist>
X
plutil -lint "$PLIST"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl print "gui/$(id -u)/$LABEL" | grep -E 'state|path' | head -3
