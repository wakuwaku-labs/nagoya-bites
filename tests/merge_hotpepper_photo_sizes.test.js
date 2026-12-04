'use strict';
// 写真の幅の台帳の専用マージドライバ（2026-12-03・12-04 に日次ジャーナルを止めた衝突の再発防止）。
// 写真ごとの3方向の合わせ方と、実際の git の stash の戻し（pull --autostash と同じ形）で衝突しないことを確かめる。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { mergeSizes, main } = require('../scripts/merge_hotpepper_photo_sizes');

const DRIVER = path.resolve(__dirname, '..', 'scripts', 'merge_hotpepper_photo_sizes.js');
const doc = (sizes) => ({ _comment: 'x', sizes });

test('両方の追記を残し、並びは写真IDの順', () => {
  const base = doc({ A: { s: 480, l: 1280 }, Z: { s: 480, l: 480 } });
  const ours = doc({ A: { s: 480, l: 1280 }, M: { s: 480, l: 1280 }, Z: { s: 480, l: 480 } });
  const theirs = doc({ A: { s: 480, l: 1280 }, B: { s: 345, l: 922 }, Z: { s: 480, l: 480 } });
  const out = mergeSizes(base, ours, theirs);
  assert.deepStrictEqual(Object.keys(out.sizes), ['A', 'B', 'M', 'Z']);
  assert.strictEqual(out._comment, 'x');
});

test('片方だけ変えた値・消した写真はその変更に従い、両方が変えたら ours', () => {
  const base = doc({ A: { s: 480, l: 480 }, D: { s: 480, l: 1 }, C: { s: 1, l: 1 } });
  const ours = doc({ A: { s: 480, l: 480 }, C: { s: 2, l: 2 } }); // D を消し、C を変えた
  const theirs = doc({ A: { s: 480, l: 1280 }, D: { s: 480, l: 1 }, C: { s: 3, l: 3 } }); // A・C を変えた
  const out = mergeSizes(base, ours, theirs);
  assert.deepStrictEqual(out.sizes, { A: { s: 480, l: 1280 }, C: { s: 2, l: 2 } });
});

test('JSON として読めないときは書かずに 1（git は衝突のまま残す）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hpsizes-'));
  const [b, o, t] = ['b', 'o', 't'].map((n) => path.join(dir, n));
  fs.writeFileSync(b, JSON.stringify(doc({})));
  fs.writeFileSync(o, '<<<<<<< 壊れた中身');
  fs.writeFileSync(t, JSON.stringify(doc({ A: { s: 1, l: 1 } })));
  const err = console.error; console.error = () => {};
  try { assert.strictEqual(main([b, o, t]), 1); } finally { console.error = err; }
  assert.strictEqual(fs.readFileSync(o, 'utf8'), '<<<<<<< 壊れた中身');
});

test('隣の行に別々の写真を足しても、stash の戻しが衝突しない（12-03 の再現）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hpsizes-git-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'pipe' }).toString();
  const file = path.join(dir, 'data', 'hotpepper_photo_sizes.json');
  const write = (sizes) => fs.writeFileSync(file, JSON.stringify(doc(sizes), null, 1) + '\n');
  git('init', '-q', '-b', 'main');
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, '.gitattributes'), 'data/hotpepper_photo_sizes.json merge=hpsizes\n');
  git('config', 'merge.hpsizes.driver', `node ${JSON.stringify(DRIVER)} %O %A %B`);
  write({ P010: { s: 480, l: 1016 }, P013: { s: 480, l: 1280 } });
  git('add', '-A'); git('commit', '-qm', 'base');
  // ジャーナルの生成が未コミットで足した写真
  write({ P010: { s: 480, l: 1016 }, P0122: { s: 480, l: 480 }, P013: { s: 480, l: 1280 } });
  git('stash', 'push', '-q');
  // その間にビルドが同じ隙間に別の写真を足してコミット
  write({ P010: { s: 480, l: 1016 }, P0127: { s: 480, l: 1280 }, P013: { s: 480, l: 1280 } });
  git('commit', '-qam', 'build');
  git('stash', 'pop', '-q');
  assert.strictEqual(git('ls-files', '--unmerged'), '');
  const got = JSON.parse(fs.readFileSync(file, 'utf8')).sizes;
  assert.deepStrictEqual(Object.keys(got), ['P010', 'P0122', 'P0127', 'P013']);
});
