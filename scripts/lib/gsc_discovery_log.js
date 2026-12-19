/**
 * SEO-161: 発見型（discovery）の全検索語を日付つきで残すログ。
 * data/gsc_metrics.json は上位300語しか保存せず、発見型の語別の中身は取得時に捨てていたため、
 * 減った語が「消えた」のか「上位30から落ちただけ」か区別できなかった。
 *
 * 形: { version, unit, keepWeeks, snapshots: [{ date(窓の終了日), start, rows: [[語, 表示, クリック, 順位], ...] }] }
 * 同じ週（ISO週）に複数回書かれたら最新の1件だけ残し、直近 KEEP_WEEKS 週で打ち切る（肥大化防止）。
 */
const path = require('path');

const LOG_PATH = path.join(__dirname, '..', '..', 'data', 'gsc_discovery_queries.json');
const KEEP_WEEKS = 8;

/** YYYY-MM-DD → その週の月曜日の YYYY-MM-DD（UTC） */
function weekKey(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7; // 月=0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

function appendSnapshot(prev, dateRange, rows, keepWeeks = KEEP_WEEKS) {
  const date = dateRange.endDate;
  const snap = {
    date,
    start: dateRange.startDate,
    rows: (rows || []).map(r => [r.query, r.impressions, r.clicks, Math.round((r.position || 0) * 10) / 10]),
  };
  const old = prev && Array.isArray(prev.snapshots) ? prev.snapshots : [];
  const byWeek = new Map();
  old.concat([snap])
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach(s => byWeek.set(weekKey(s.date), s)); // 同週は後勝ち（最新）
  const snapshots = Array.from(byWeek.values()).slice(-keepWeeks);
  return {
    version: 1,
    unit: '各スナップショットは GSC の28日窓（start〜date）の発見型の語。rows = [語, 表示, クリック, 掲載順位]',
    keepWeeks,
    snapshots,
  };
}

module.exports = { appendSnapshot, weekKey, LOG_PATH, KEEP_WEEKS };
