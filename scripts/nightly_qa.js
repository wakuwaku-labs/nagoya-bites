#!/usr/bin/env node
'use strict';

/**
 * scripts/nightly_qa.js
 *
 * 「その日に追加・変更されたシステムだけ」を対象に、夜間（3時デプロイの直前）で回す
 * 軽量QAランナー。全件総ざらいではなく、当日コミットで触れたファイルの
 * カテゴリに応じて、関連する単体テスト／既存監査スクリプトだけを起動する。
 *
 * 使い方:
 *   node scripts/nightly_qa.js                 # 前回QA済みSHA..HEAD を対象に実行
 *   node scripts/nightly_qa.js --since <sha>   # 起点SHAを明示
 *   node scripts/nightly_qa.js --hours 24      # マーカー無し時の遡り時間
 *   node scripts/nightly_qa.js --no-advance    # qa_state.json のマーカーを進めない（ドライ確認用）
 *
 * 出力:
 *   docs/qa/nightly-YYYY-MM-DD.md にレポートを書き出し、標準出力に要約。
 *   ハード失敗（単体テスト / isNagoya フィルタ）があれば exit code 1。
 *
 * 設計意図:
 *   - 既存 build.yml の3時デプロイは壊さない（これは独立した早期警報レイヤー）。
 *   - 依存ゼロ（Node 組み込みの node:test と child_process のみ）。
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  getChangedFiles, categorize, writeLastQaSha, ROOT,
} = require('./lib/changed_today.js');

// ── 引数パース ────────────────────────────────────────
const argv = process.argv.slice(2);
const getOpt = (name) => {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : undefined;
};
const sinceArg = getOpt('--since');
const hoursArg = getOpt('--hours');
const noAdvance = argv.includes('--no-advance');
const windowOnly = argv.includes('--window-only'); // CI: マーカー無視で時間窓モード

const today = (() => {
  // JST の当日日付（YYYY-MM-DD）
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
})();

// ── 当日の差分を取得・分類 ────────────────────────────
const { files, sinceRef, head } = getChangedFiles({
  sinceSha: sinceArg !== undefined ? sinceArg : undefined,
  fallbackHours: hoursArg ? Number(hoursArg) : 24,
  windowOnly,
});
const cat = categorize(files);

// ── 当日カテゴリから「回すチェック」を決める ──────────
// hard:true は失敗で exit 1（デプロイ前に止めたい級）。false は報告のみ。
const checks = [];

// ── 毎晩の3本柱（差分に関係なく常時実行）──────────────
// 1. テスト実行
checks.push({
  id: 'unit-tests',
  title: 'ユニットテスト（node:test 全件）',
  hard: true,
  trigger: '常時',
  cmd: ['node', ['--test', ...listTestFiles()]],
});
// 2. 性能測定（監視・SOFT。測定値を必ずレポートに載せる）
checks.push({
  id: 'perf',
  title: '性能測定（静的指標・前回比退行検知）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/perf_audit.js']],
});
// 3. セキュリティチェック（機密混入/シークレット=HARD・脆弱性=SOFT）
checks.push({
  id: 'security',
  title: 'セキュリティチェック（機密追跡/シークレット/npm監査）',
  hard: true,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/security_audit.js']],
});
// 4. デザインシステム準拠監査（DSN-001・SOFT。stores/の孤児ページが恒常的に違反を持つため
//    blocking 化は build.yml 側で段階的に行う。ここでは傾向を毎晩報告する）
checks.push({
  id: 'design-system',
  title: 'デザインシステム準拠監査（可読性ゲート・DSN-001）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_design_system.js', '--report', '--sample', '200']],
});
// 5. インラインJS構文監査（SEO-115・HARD）。店舗ページ約5,000本の GA4 が生成器のエスケープ誤りで
//    5か月止まっていた事故（2026-10-09 発覚）の再発検知。夜間QAは3時のビルド後に走るため、
//    再生成済みのページを見る。全件でも約1秒のためサンプリングしない。
checks.push({
  id: 'inline-js',
  title: 'インラインJS構文監査（GA4計測が動くか・SEO-115）',
  hard: true,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_inline_js_syntax.js', '--check']],
});
// 5b. 既にある静的ページの GA スニペットが正本（scripts/lib/ga_snippet.js）とそろっているか（SEO-144・SOFT）。
//     旧スニペットは localStorage を囲んでおらず、サイトデータを拒否した端末で gtag('config') まで止まっていた。
//     2026-10-09 に229本をそろえた。手で書いた新しいページに旧い形が戻っていないかを見る（直すのは apply_ga_snippet.js）
checks.push({
  id: 'ga-snippet',
  title: '静的ページの GA スニペットが正本とそろっている（SEO-144）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/apply_ga_snippet.js', '--check']],
});
// 6. アクセス文の駅名監査（SEO-120・SOFT で開始）。エリア「栄」の店23件が釧路市栄町・仙台の中野栄
//    などの他都市の店だった事故（2026-10-09 発覚・SEO-119）の再発検知。県外の駅名と確定できた店だけを
//    数える。初回は報告のみとし、緑を確認してから hard に上げる（ISSUE-121 と同じ段階導入）。
checks.push({
  id: 'station-names',
  title: 'アクセス文の駅名監査（県外の店の混入・SEO-120）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_station_names.js', '--check']],
});
// 7. 特集へのリンク文の件数（SEO-147・SOFT で開始）。ジャーナル・店舗ページの「N選」が、リンク先の特集の
//    確かめられる掲載数（ItemList＝要素数＝店カード枚数）とずれていないか。2026-10-09、店舗ページ839本・
//    ジャーナル17本で古い数が残っていた（生成器の手書きラベルが出どころ）。店舗ページは3時のビルドが、
//    ジャーナルは日次ジャーナルの refresh_journal_related.js が直すので、残っていれば直す流れが止まっている。
for (const target of ['stores', 'journal']) {
  checks.push({
    id: `feature-link-counts-${target}`,
    title: `${target}/ から特集へのリンク文の件数（SEO-147）`,
    hard: false,
    alwaysShow: true,
    trigger: '常時',
    cmd: ['node', ['scripts/sync_feature_counts.js', '--check', '--target', target]],
  });
}

// 8. ジャーナル本文冒頭の「合わせて読む」（SEO-149・SOFT で開始）。振り分け表に当たる記事に区画が入っているか。
//    新しい記事に入れる経路が無く、09-19 以降の27本に無かった。日次ジャーナルの refresh_journal_related.js が
//    入れるので、残っていれば入れる流れが止まっている。
checks.push({
  id: 'journal-feature-cta',
  title: 'ジャーナル本文冒頭の「合わせて読む」（SEO-149）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/inject_journal_feature_cta.js', '--check']],
});

checks.push({
  id: 'feature-conclusions',
  title: '特集の冒頭の「ここがポイント」がその日の掲載店と一致（SEO-122）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/apply_feature_conclusions.js', '--check']],
});
// 特集の予約導線と店舗リンクに計測が付き、予約申告プロンプトが入っているか（ISSUE-153・SOFT）。
// 冒頭の EDITORS' PICK が計測なしで毎日作り直され、#417 で足した予約送客の計測が同じ朝に消えていた。
// 生成器は scripts/lib/feature_tracking.js で書き、build.yml が add_feature_tracking.js で残りを補う。ここでは漏れを数える
checks.push({
  id: 'feature-tracking',
  title: '特集の予約導線と店舗リンクに計測と予約申告プロンプトがある（ISSUE-153）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/add_feature_tracking.js', '--check']],
});
// 特集・ジャーナル・ハブ・トップのリンクが誘導ページ（古い ID）を指していないか（ISSUE-182・SOFT で開始）。
// 誘導ページは今の店舗ページへ送るが、予約リンクと計測は古い ID のまま残る。0件が続いたら hard に上げる
checks.push({
  id: 'stub-links',
  title: '特集・ジャーナル・ハブ・トップのリンクが誘導ページ（古い ID）を指していない（ISSUE-182）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_stub_links.js', '--check']],
});
// 公開ページの内部リンクのリンク先が、リポジトリの中のファイルとして実在するか（P-383・SOFT で開始）。
// 一度も公開されていない記事へのリンクが 5 か月 404 のまま公開されていた（P-382）のに、実在を数える検査が無かった。
// 日次で増える特集・ジャーナルの本数を npm test の合否にしない（判断の記録 0033）ため、実ページの確認はここで行う。
// 0件が続いたら hard に上げる
checks.push({
  id: 'internal-links',
  title: '公開ページの内部リンクのリンク先が実在する（P-383）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_internal_links.js', '--check']],
});
// サイト全体の掲載店数の表記が、1つの値（営業中の店を 500 件単位に丸めた「約5,000」）にそろっているか（I-06・SOFT で開始）。
// トップ・stores/index.html・faq.html・特集は build.yml が日次でそろえる。journal/ の冒頭の紹介文だけは CI が触らない
// （書き手を1つにするため）ので、丸めた値が変わった日にここで知らせる。0件が続いたら hard に上げる
checks.push({
  id: 'store-count',
  title: 'サイト全体の掲載店数の表記が1つの値にそろっている（I-06）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/sync_store_count.js', '--check']],
});
// 電話のボタンを出す店（data/stores.json の「電話確認」）が、紐付け先の Google の住所・店名との照合と合っているか
// （I-36・SOFT で開始）。欄が残っているのに照合は通らない店は、別の店の番号にかかりうるので重い。
// 判定は build.js が日次で作り直す。0件が続いたら hard に上げる
checks.push({
  id: 'phone-links',
  title: '電話のボタンを出す店が、紐付け先の住所・店名の照合と合っている（I-36）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_phone_links.js', '--check']],
});
// 店と Google の紐付けの状態（確認済み・要確認・不一致）ごとの店の数と、設定（data/place_binding_policy.json）が
// 許していない状態で電話・評価・口コミ信頼度を出している店（MEO-005 の B3・SOFT で開始・判断の記録 0046）。
// 関門は build.js が日次でかけるので、ビルドの後は 0 になる。0 でなければ関門か欄の書き出しが壊れている。
// 状態ごとの数は毎晩この報告に残り、「確認済みの急な減り」の閾値を 2 週間の揺れから決める材料になる。0 件が続いたら hard に上げる
checks.push({
  id: 'place-binding-states',
  title: '紐付けの状態ごとの数と、設定が許していない状態で電話・評価を出す店が 0（MEO-005）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_places_binding.js', '--states', '--check']],
});
// 掲載店の Google の営業状態の取り直し（ISSUE-173・P-177・SOFT）。紐付けが確認済みで、取った名前と住所が掲載と合う店が
// 閉業に変わっていれば赤。自動では外さない（外すのは ISSUE-170 と同じ一次情報の確認の後）。通信はしない
checks.push({
  id: 'place-status-closures',
  title: '掲載店の Google の営業状態が閉業に変わっていない（ISSUE-173）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/refresh_place_status.js', '--report', '--check']],
});
// 別の支店・別の店と確かめた Instagram アカウントが、再解決などで戻っていないか（ISSUE-165・P-169・SOFT）。通信しない
checks.push({
  id: 'ig-account-review',
  title: '確かめて外した別支店の Instagram アカウントが戻っていない（ISSUE-165）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/clear_wrong_ig_accounts.js', '--check']],
});
// 毎日書き直されるはずの計測のファイル（GA4 の閲覧数・サイト全体・予約・電話・地図・Search Console）が
// 2 日より古くなっていないか（MEO-006・SOFT で開始）。鍵が切れて取得が止まっても、レポートは古い数字のまま出続けるため
checks.push({
  id: 'metrics-freshness',
  title: '計測のファイル（view_counts・site_metrics・store_referrals・gsc_metrics）が 2 日より古くない（MEO-006）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/check_metrics_freshness.js', '--check']],
});
// ── UI・UX 改修の後戻りを止める検査 4 本（I-35・SOFT で開始）──────────────────────────
// 直したものが、後の変更で戻らないように見張る。直す前は赤のままで、夜間QA の報告に件数が出る
// （hard にしない＝毎晩 Issue を起票しない）。対応する直しが入って 0 件になった検査から hard に上げる。
//   selection-wording      … オーナーの指示（2026-10-11）。直すのは P-237 #2 の決定のあと
//   inline-style-font-size … 直すのは I-26b（特集の style 属性の小さな文字）
//   image-sources          … P-237 #5 はオーナーが「続ける」と決めた（2026-10-13・判断の記録 0028）。直さず、赤のまま件数を見張る
//   page-weight            … 今は緑。ページが気づかないうちに重くなるのを止める
checks.push({
  id: 'selection-wording',
  title: '店の選び方に、人が全店を選んだと読める言い方が無い（I-35 ①・オーナーの指示）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_selection_wording.js', '--check']],
});
checks.push({
  id: 'inline-style-font-size',
  title: 'style 属性の文字の大きさが床（12px）を割っていない（I-35 ②・制約12）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_design_system.js', '--inline-style', '--check']],
});
checks.push({
  id: 'image-sources',
  title: '画像を外部の変換サービス（wsrv.nl）経由で配っていない（I-35 ③。オーナーは続けると決定＝赤のまま件数を見張る・判断の記録 0028）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_image_sources.js', '--check']],
});
checks.push({
  id: 'page-weight',
  title: 'ページ種別ごとの HTML の重さが上限を超えていない（I-35 ④）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_page_weight.js', '--check']],
});
// 公開ページの見出しの階層が飛んでいないか（I-26f・U-78・SOFT で開始）。h1 の次に h3、h2 の次に h4 のように段が飛ぶと、
// 画面の読み上げの見出し一覧で「親の無い見出し」になる。日次ジャーナルの生成器は店の一覧の先頭に見えない h2 を置くので、
// 新しい記事は飛ばない（本文に h2 が無い回でも）。手で書いたページが崩したときの検知。0 件が続いたら hard に上げる
checks.push({
  id: 'heading-levels',
  title: '公開ページの見出しの階層が飛んでいない（I-26f・U-78）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_heading_levels.js', '--check']],
});
// HotPepper の取得に取りこぼしが無いか（ISSUE-143・SOFT で開始）。1,000件の上限を超える中エリアは小エリアごとに
//    取り直し、API のエラーはやり直す。それでも取れなかった回は build.js が data/hotpepper_fetch_log.json に残す
checks.push({
  id: 'hotpepper-fetch',
  title: 'HotPepper の取得に取りこぼし（エラー・件数との差）が無い（ISSUE-143）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/hotpepper_fetch_report.js', '--check']],
});
// 8. 特集・ジャーナルに手で書かれた店舗リンクが別の店を指していないか（ISSUE-156・SOFT で開始）。
//    2026-09-03 に別の店と判定して店舗データから外した食べログURLが、特集とジャーナルの HTML では
//    2026-10-09 まで残っていた（ISSUE-155）。判定は照合キャッシュの事実だけで、外部へは問い合わせない。
checks.push({
  id: 'page-store-links',
  title: '特集・ジャーナルの店舗リンクが別の店を指していない（ISSUE-156）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_page_store_links.js', '--check']],
});
// 9. 店舗データの食べログリンクが、名前は合っていても別の支店・別の店を指していないか（ISSUE-159・SOFT）。
//    題名に支店名が無い食べログのページは、どの支店の名前とも一致と判定されていた（ISSUE-157: 丸の内店に
//    泉本店のページ）。照合キャッシュに残るページの住所と HotPepper の掲載住所を比べ直す（外部へは問い合わせない）。
//    2026-10-09 に ISSUE-160 で45件を1件ずつ確かめ、42件を外して0件。夜間QA で緑が続いたら hard に上げる。
checks.push({
  id: 'tabelog-branch',
  title: '店舗データの食べログリンクが別の支店を指していない（ISSUE-159）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_tabelog_branch_mismatch.js', '--check']],
});
// 10. 日次のリンク照合が食べログを取得できているか（ISSUE-164・SOFT）。食べログは遅くとも 2026-10-05 から CI の
//     取得に HTTP 403 を返し、照合の記録は 09-20 から更新されていない。照合キャッシュの記録だけで、最後に取得
//     できた日が30日より前なら赤（外部へは問い合わせない）。原因が外部で長く続くため hard にして夜間QA の Issue に
//     混ぜない（他の hard の失敗が埋もれる）。外へ知らせるのは専用の監視 link-audit-watchdog.yml（docs/decisions/0013）。
checks.push({
  id: 'link-audit-health',
  title: '日次のリンク照合が食べログを取得できている（ISSUE-164）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_store_link_identity.js', '--scope', 'all', '--health']],
});
// 11. 掲載店のホットペッパーのページが【閉店】を出していないか（ISSUE-174・SOFT）。2026-10-09 に、食べログが閉店と
//     表示していた19店を確かめたところ12店が閉店で、うち2店はホットペッパーのページが店名の上に【閉店】を出していた
//     （題名は変わらない）。日次のリンク照合が記録した判定だけで数え（外部へは問い合わせない）、閉店の表示があれば赤。
//     掲載終了（HTTP 404）は件数だけ出す（掲載の契約が終わっただけで営業を続ける店もある）。見つかった店は自動では
//     外さず、ISSUE-170 と同じ確認（data/store_liveness_reviews.json）を経て data/closed_stores.json へ入れる。
checks.push({
  id: 'hotpepper-closures',
  title: '掲載店のホットペッパーのページが閉店を出していない（ISSUE-174）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_store_link_identity.js', '--scope', 'all', '--closures']],
});

// 12. 切れていると確かめた外部リンクが公開ページに残っていないか（Ondine #3756・SOFT）。外部へは問い合わせない。
//     確かめるのは external-links.yml（毎日 1/7）と Mac の run_link_check_local.sh（食べログ）。店のページとトップの
//     ボタンは台帳に載った次の build.yml で消えるので、その間の1日は赤くなることがある（docs/decisions/0092）。
checks.push({
  id: 'external-links',
  title: '切れていると確かめた外部リンクが公開ページに残っていない（#3756）',
  hard: false,
  alwaysShow: true,
  trigger: '常時',
  cmd: ['node', ['scripts/audit_external_links.js', '--check']],
});

if (cat.buildCore.length) {
  checks.push({
    id: 'isnagoya-filter',
    title: 'isNagoyaStore 品質フィルタ単体テスト',
    hard: true,
    trigger: cat.buildCore.join(', '),
    cmd: ['node', ['scripts/audit_isnagoya_filter.js']],
  });
}

if (cat.featureHtml.length) {
  checks.push({
    id: 'feature-stores',
    title: '架空店監査（特集の掲載店 vs LOCAL_STORES）',
    hard: false,
    trigger: `${cat.featureHtml.length} 件の特集変更`,
    cmd: ['node', ['scripts/audit_feature_stores.js']],
  });
  checks.push({
    id: 'feature-schema',
    title: 'features スキーマ整合性監査',
    hard: false,
    trigger: `${cat.featureHtml.length} 件の特集変更`,
    cmd: ['node', ['scripts/audit_feature_schema_alignment.js']],
  });
}

if (cat.journalHtml.length && fs.existsSync(path.join(ROOT, 'scripts/audit_journal.js'))) {
  checks.push({
    id: 'journal-audit',
    title: 'ジャーナル監査',
    hard: false,
    trigger: `${cat.journalHtml.length} 件のジャーナル変更`,
    cmd: ['node', ['scripts/audit_journal.js']],
  });
}

if (cat.dataManual.length) {
  checks.push({
    id: 'manual-links',
    title: 'manual_stores.json リンク到達性監査',
    hard: false,
    trigger: 'data/manual_stores.json 変更',
    cmd: ['node', ['scripts/audit_manual_stores_links.js']],
  });
}

// 変更された Node スクリプトは構文チェック（壊れた push の早期検知）
const changedScripts = [...cat.scripts, ...cat.buildCore].filter(f => f.endsWith('.js'));
for (const f of changedScripts) {
  checks.push({
    id: `syntax:${f}`,
    title: `構文チェック ${f}`,
    hard: true,
    trigger: f,
    cmd: ['node', ['--check', f]],
  });
}

// ── 実行 ──────────────────────────────────────────────
function listTestFiles() {
  const dir = path.join(ROOT, 'tests');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).map(f => `tests/${f}`);
}

function run(check) {
  const [bin, args] = check.cmd;
  try {
    const out = execFileSync(bin, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ...check, ok: true, output: out };
  } catch (e) {
    const output = `${e.stdout || ''}${e.stderr || ''}` || e.message;
    return { ...check, ok: false, output };
  }
}

const results = checks.map(run);
const hardFails = results.filter(r => !r.ok && r.hard);
const softFails = results.filter(r => !r.ok && !r.hard);
const verdict = hardFails.length === 0 ? (softFails.length ? 'WARN' : 'PASS') : 'FAIL';

// ── レポート生成 ──────────────────────────────────────
const tail = (s, n = 25) => (s || '').trimEnd().split('\n').slice(-n).join('\n');
const icon = ok => (ok ? '✅' : '❌');

const changedSummary = Object.entries(cat)
  .filter(([, v]) => v.length)
  .map(([k, v]) => `| ${k} | ${v.length} | ${v.slice(0, 8).join('<br>')}${v.length > 8 ? `<br>…他${v.length - 8}件` : ''} |`)
  .join('\n');

const report = `# 夜間QAレポート ${today}

| 項目 | 値 |
|------|----|
| 判定 | **${verdict}** |
| 差分起点 | \`${sinceRef}\` |
| HEAD | \`${head.slice(0, 9)}\` |
| 変更ファイル数 | ${files.length} |
| ハード失敗 | ${hardFails.length} |
| ソフト警告 | ${softFails.length} |

## その日に変更されたシステム（QAスコープ）

${changedSummary || '_対象となる変更なし_'}

## チェック結果

| | チェック | 種別 | きっかけ |
|--|---------|------|---------|
${results.map(r => `| ${icon(r.ok)} | ${r.title} | ${r.hard ? 'hard' : 'soft'} | ${r.trigger} |`).join('\n')}

${results.filter(r => !r.ok || r.alwaysShow).map(r => `### ${icon(r.ok)} ${r.title}\n\n\`\`\`\n${tail(r.output, 30)}\n\`\`\`\n`).join('\n') || '_全チェック合格_'}

---
_generated by scripts/nightly_qa.js_
`;

const qaDir = path.join(ROOT, 'docs', 'qa');
fs.mkdirSync(qaDir, { recursive: true });
const reportPath = path.join(qaDir, `nightly-${today}.md`);
fs.writeFileSync(reportPath, report);

// ── 標準出力サマリ ────────────────────────────────────
console.log(`\n夜間QA ${today} — 判定: ${verdict}`);
console.log(`  差分: ${sinceRef}..${head.slice(0, 9)} / 変更 ${files.length} 件`);
for (const r of results) console.log(`  ${icon(r.ok)} [${r.hard ? 'hard' : 'soft'}] ${r.title}`);
console.log(`  レポート: ${path.relative(ROOT, reportPath)}`);

// ── 発見事項をbacklogへ起票しLinear同期の対象にする ────────────
// 設計: ここでは agent-backlog.md に [QA-*] エントリを冪等起票するだけ。
//       Linearへの反映はOrca CLIで /sync-backlog を実行したときに行う。
//       「修正点が見つかったら必ずLinear同期対象のbacklogにタスクとして残す」を単一経路で保証する。
function collectFindings() {
  const out = [];
  for (const [bin, args] of [['node', ['scripts/security_audit.js', '--json']], ['node', ['scripts/perf_audit.js', '--json', '--no-record']]]) {
    try {
      const json = execFileSync(bin, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const parsed = JSON.parse(json);
      if (Array.isArray(parsed.findings)) out.push(...parsed.findings);
    } catch (e) {
      // security_audit は HARD 検知で exit 1 でも stdout に JSON を出している
      try {
        const parsed = JSON.parse((e.stdout || '').toString());
        if (Array.isArray(parsed.findings)) out.push(...parsed.findings);
      } catch (_) { /* スキップ */ }
    }
  }
  return out;
}

function backlogEntry(f) {
  const lines = [
    `### [${f.id}] ${f.title}`,
    `- **priority**: ${f.priority || 'P2'} → **status**: ready`,
    `- **detected**: ${today}`,
    `- **category**: ${f.category || 'Security'}`,
    `- **owner**: ${f.owner || 'DataKeeper'}`,
    `- **source**: 夜間QA（scripts/nightly_qa.js 自動起票）${today}`,
  ];
  if (f.body) lines.push(...String(f.body).split('\n').map(l => l.length ? `- ${l.replace(/^- /, '')}` : l));
  return lines.join('\n');
}

function upsertBacklog(findings) {
  const BACKLOG = path.join(ROOT, 'agent-backlog.md');
  if (!fs.existsSync(BACKLOG)) return { created: [], existing: [] };
  let md = fs.readFileSync(BACKLOG, 'utf8');
  const created = [], existing = [];
  const newBlocks = [];
  for (const f of findings) {
    if (!f.id) continue;
    if (md.includes(`[${f.id}]`)) { existing.push(f.id); continue; }
    newBlocks.push(backlogEntry(f));
    created.push(f.id);
  }
  if (newBlocks.length) {
    const SECTION = '## 夜間QA検出課題（QA-*）';
    if (md.includes(SECTION)) {
      md = md.replace(SECTION, `${SECTION}\n\n${newBlocks.join('\n\n')}`);
    } else {
      md = `${md.trimEnd()}\n\n---\n\n${SECTION}\n\n${newBlocks.join('\n\n')}\n`;
    }
    fs.writeFileSync(BACKLOG, md);
  }
  return { created, existing };
}

const findings = collectFindings();
const routed = upsertBacklog(findings);
fs.writeFileSync(path.join(ROOT, 'data', 'qa_findings.json'),
  JSON.stringify({ date: today, head, verdict, findings, created: routed.created, existing: routed.existing }, null, 2) + '\n');

if (findings.length) {
  console.log(`  Linear同期対象: 発見 ${findings.length} 件 / backlog 新規起票 ${routed.created.length} 件${routed.created.length ? '（' + routed.created.join(', ') + '）' : ''}・既存 ${routed.existing.length} 件`);
  if (routed.created.length) console.log('  → GitHub ActionsからLinearへ自動同期します（ローカル実行時は /sync-backlog）');
}

// ── マーカー前進（次回の差分起点を HEAD に）───────────
if (!noAdvance) {
  writeLastQaSha(head, { updatedAt: today, lastVerdict: verdict });
}

// GitHub Actions 用の出力（Issue 本文などに使う）
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${verdict}\nreport_path=${path.relative(ROOT, reportPath)}\nhard_fails=${hardFails.length}\nsoft_fails=${softFails.length}\n`);
}

process.exit(hardFails.length ? 1 : 0);
