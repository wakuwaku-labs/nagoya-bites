status: done

# 地域×料理の一覧の分類の誤りを直す（Ondine #3852・施策 #24）

## 目的
地域の外の掲載が混じる誤りを直し、検索語と一覧の中身を一致させる。

## 完了条件
試験がすべて通り、main に合流して公開されている。

## できていること
- 判定を `scripts/lib/area_genre_pages.js` とトップの絞り込み（index.html）に入れた（docs/decisions/0093）
- 直した店と対象ページ: docs/qa/area-scope-3852/

## 次にやること
なし（効果の判定は 2027-01-18 に事業責任者）

## 試したが駄目だったこと
なし

## 守るルール・判断メモ
- 効果は直した一覧ページだけのクリックも分けて見る

## 関連ファイル
data/area_genre_pages_policy.json / docs/decisions/0093-area-list-scope.md
