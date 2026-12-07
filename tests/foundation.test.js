// 打基础微技能第一波 P0（2026-12-07 教育专家盲审审定）：逐题独立算法验算、短编号、讲解、三档分布、水题防线
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const K = require('../v2/skills.js'), HB = require('../v2/hardbank.js'), R = require('../v2/render.js');

const FOUND = K.HARD.filter(s => s.found);
const IDS = FOUND.flatMap(s => s.items.map(it => it.id));
const nums = s => (String(s).match(/\d+/g) || []).map(Number);

test('P0 第一波 9 个打基础微技能全部登记、标 late 与 found、级别与编号一致', () => {
  assert.equal(IDS.length, 9);
  FOUND.forEach(s => {
    assert.equal(s.late, true, s.id);
    assert.equal(s.found, true, s.id);
    s.items.forEach(it => {
      const lv = +it.id.match(/:g(\d+):/)[1];
      assert.equal(K.itemLevels(it.id)[0], lv, it.id);
    });
  });
});

test('P0 题池 30–300 道、短编号不重复、讲解含答案、无「全 ≤ 5」水题、示范卡完整', () => {
  IDS.forEach(id => {
    const p = HB.pools[id];
    assert.ok(p && p.length >= 30 && p.length <= 300, `${id} 题数 ${p && p.length}`);
    assert.equal(new Set(p.map(x => x.q.qk)).size, p.length, `${id} 短编号重复`);
    p.forEach(x => {
      assert.equal(x.q.view, 'eq', id);
      assert.ok(Number.isInteger(x.ans) && x.ans > 0 && x.ans <= 9999, `${id} 答案异常 ${x.ans}`);
      assert.ok(x.q.why && x.q.why.includes(String(x.ans)), `${id} 讲解不含答案: ${x.q.why}`);
      const allN = nums(x.q.text).concat(x.ans);
      assert.ok(allN.some(v => v > 5), `${id} 出现全 ≤ 5 题: ${x.q.text} = ${x.ans}`);
    });
    const sid = K.ITEM[id].skill;
    assert.ok(R.demo(sid).length > 40, `${sid} 示范卡过短`);
  });
});

test('P0 全部 9 个题池逐题独立算法重算答案', () => {
  // 1. 位值口算
  HB.pools['speed:g5:pv'].forEach(x => {
    const [a, b] = nums(x.q.text), op = x.q.text.includes('+') ? '+' : '-';
    assert.equal(x.ans, op === '+' ? a + b : a - b, x.q.text);
    assert.ok(!(op === '+' && a === 10), '已过滤 10 + k');
  });
  // 2. 两位数凑整十
  HB.pools['bond:g5:ten'].forEach(x => {
    const [a, hi] = nums(x.q.text);
    assert.equal(hi % 10, 0, x.q.text);
    assert.equal(a + x.ans, hi, x.q.text);
    assert.ok(x.ans >= 1 && x.ans <= 9, x.q.text);
  });
  // 3. 同数连加转乘法
  HB.pools['speed:g8:rep'].forEach(x => {
    const [left, right] = x.q.text.split('=');
    const terms = nums(left), sum = terms.reduce((s, v) => s + v, 0);
    assert.ok(terms.every(v => v === terms[0]), x.q.text);
    const rf = nums(right)[0];
    assert.equal(x.ans * rf, sum, x.q.text);
  });
  // 4. 邻近口诀推导
  HB.pools['speed:g8:adj'].forEach(x => {
    const [left, right] = x.q.text.split('=');
    const [m, k1, k2] = nums(left), rk = nums(right)[0];
    assert.equal(k1, k2); assert.equal(k1, rk);
    const val = left.includes('+') ? m * k1 + k2 : m * k1 - k2;
    assert.equal(x.ans * rk, val, x.q.text);
  });
  // 5. 未知因数 / 缺数乘除
  HB.pools['speed:g9:miss'].forEach(x => {
    const t = x.q.text, ns = nums(t);
    if (/^□ ×/.test(t)) assert.equal(x.ans * ns[0], ns[1], t);
    else if (/× □/.test(t)) assert.equal(ns[0] * x.ans, ns[1], t);
    else if (/÷ □/.test(t)) assert.equal(ns[0] / x.ans, ns[1], t);
    else if (/^□ ÷/.test(t)) assert.equal(x.ans / ns[0], ns[1], t);
    else assert.fail('未知格式: ' + t);
  });
  // 6. 乘加 / 乘减（含 30% c + a × b）
  let revCnt = 0;
  HB.pools['speed:g9:mix'].forEach(x => {
    const t = x.q.text, [n1, n2, n3] = nums(t);
    if (/^\d+ \+ \d+ ×/.test(t)) { revCnt++; assert.equal(x.ans, n1 + n2 * n3, t); }
    else if (t.includes('+')) assert.equal(x.ans, n1 * n2 + n3, t);
    else assert.equal(x.ans, n1 * n2 - n3, t);
  });
  assert.ok(revCnt >= 20, 'c + a × b 题量不足: ' + revCnt);
  // 7. 括号里最大能填几（严避整除边界陷阱）
  HB.pools['speed:g10:maxmul'].forEach(x => {
    const [b, n] = nums(x.q.text);
    assert.ok(x.ans * b < n && (x.ans + 1) * b > n, `不是唯一非整除最大商: ${x.q.text} ans=${x.ans}`);
  });
  // 8. 整十整百乘除一位数（含末尾 0 增减陷阱）
  let trapCnt = 0;
  HB.pools['speed:g11:mul0'].forEach(x => {
    const [a, b] = nums(x.q.text);
    if (x.q.text.includes('×')) {
      assert.equal(x.ans, a * b, x.q.text);
      if (String(x.ans).length > String(a).length && x.ans % 100 === 0) trapCnt++;
    } else {
      assert.equal(x.ans, a / b, x.q.text);
      if (a % 100 === 0 && x.ans % 100 !== 0) trapCnt++;
    }
  });
  assert.ok(trapCnt >= 15, '末尾 0 增减陷阱题不足: ' + trapCnt);
  // 9. 两位数乘一位数口算
  HB.pools['speed:g11:mul21'].forEach(x => {
    const [a, b] = nums(x.q.text);
    assert.ok(a >= 11 && a <= 99 && a % 10 !== 0 && b >= 2 && b <= 9, x.q.text);
    assert.equal(x.ans, a * b, x.q.text);
  });
});

test('L5 和 L11 已补全为完整 3 档（T0 / T1 / T2）', () => {
  for (const L of [5, 8, 9, 10, 11]) {
    const tiers = new Set();
    K.SKILLS.concat(K.HARD).forEach(s => s.items.forEach(it => {
      if (K.itemLevels(it.id).includes(L)) K.itemTiers(it.id).forEach(t => tiers.add(t));
    }));
    assert.deepEqual([...tiers].sort(), [0, 1, 2], `第 ${L} 级档位不全: ${[...tiers]}`);
  }
});
