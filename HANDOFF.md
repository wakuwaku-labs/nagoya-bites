status: done

# トップの見た目の軽い指摘を直す（Ondine #3020）

## 目的
#3014 の design-qa で出た、トップの軽い所見5件を直す。

## 完了条件
5件それぞれを直すか理由を書く／スマホ幅・PC幅で design-qa 合格／写真の決まり・npm test・audit_design_system --check。

## できていること
- 5件を直した。design-qa の再検査は合格（~/orca/projects/AI組織設計/design/qa-log/2026-12-29-0020-nb-3020-top-minor-fixes.md）。
- ジャンル名の誤字「伝統적」→「伝統的」を直した。

## 次にやること
なし。

## 守るルール・判断メモ
- ジャンル特集は2枚のまま（2026-08-03 に占有量を絞った判断）。PC は横長カードにして中央にそろえた。
- 話題店の写真の中身（料理か外観か）は機械で判定しない（CLAUDE.md の写真の決まり）。

## 関連ファイル
index.html / scripts/lib/top_picks.js / tests/top_picks.test.js
