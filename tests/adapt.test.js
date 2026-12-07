// 自适应难度分档、水题过滤、多选层级排课单元测试
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../v2/core.js'), K = require('../v2/skills.js'), E = require('../v2/engine.js');

const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const D = n => C.addDays('2026-12-07', n);
const blank = levels => {
  const S = C.blank();
  S.placedAt = 1;
  S.demoSeen = Object.fromEntries(K.SKILLS.concat(K.HARD).map(s => [s.id, true]));
  if (levels) S.settings = {levels, levelsV: 2};
  return S;
};
const fast = {ok: true, fast: true, secs: 5};
const slow = {ok: true, fast: false, secs: 10};
const bad = {ok: false, fast: false, secs: 8};

test('水题过滤：50/100 以内不进位加减不出 +1/+2、-1/-2；乘法入门不出 1 × k', () => {
  assert.equal(K.isTrivial({id: 'L4:add1n', q: {a: 86, op: '+', b: 1}, ans: 87}), true);
  assert.equal(K.isTrivial({id: 'L4:add1n', q: {a: 86, op: '+', b: 2}, ans: 88}), true);
  assert.equal(K.isTrivial({id: 'L4:add1n', q: {a: 86, op: '+', b: 3}, ans: 89}), false);
  assert.equal(K.isTrivial({id: 'L4:sub1n', q: {a: 86, op: '-', b: 1}, ans: 85}), true);
  assert.equal(K.isTrivial({id: 'L3:sub1n', q: {a: 47, op: '-', b: 2}, ans: 45}), true);
  assert.equal(K.isTrivial({id: 'speed:h:mul', q: {view: 'eq', text: '1 × 5 ='}, ans: 5}), true);
  assert.equal(K.isTrivial({id: 'speed:h:mul', q: {view: 'eq', text: '2 × 5 ='}, ans: 10}), false);

  // 第 6 级跑一整天，绝不出 86+1、47+2 这类水题
  const S6 = blank([6]);
  const s6 = E.session(S6, D(0), {rnd: seeded(11)});
  for (let x = s6.next(), g = 0; x && g < 300; x = s6.next(), g++) {
    if (x.kind === 'q') {
      assert.equal(K.isTrivial(x.inst), false, `第 6 级冒出水题：${x.inst.id} ${JSON.stringify(x.inst.q)}`);
      s6.answer(fast);
    }
  }

  // 第 8 级跑一整天，绝不出 1 × k
  const S8 = blank([8]);
  const s8 = E.session(S8, D(0), {rnd: seeded(12)});
  for (let x = s8.next(), g = 0; x && g < 300; x = s8.next(), g++) {
    if (x.kind === 'q') {
      assert.equal(K.isTrivial(x.inst), false, `第 8 级冒出水题：${x.inst.id} ${JSON.stringify(x.inst.q)}`);
      s8.answer(fast);
    }
  }

  // 旧错题里如果有 86+1，不再回炉
  const Sm = blank([6]);
  E.addMistake(Sm, {id: 'L4:add1n', q: {a: 86, op: '+', b: 1}, ans: 87}, D(-3));
  assert.equal(E.dueMistakes(Sm, D(0)).length, 0);
});

test('多选层级不再死锁最低级：选 5–9 级当天即可练到 8、9 级乘除法', () => {
  const S = blank([5, 6, 7, 8, 9]);
  const s = E.session(S, D(0), {rnd: seeded(7)});
  const lvs = [];
  for (let x = s.next(), g = 0; x && g < 120; x = s.next(), g++) {
    if (x.kind === 'q') { lvs.push(K.levelOf(x.inst)); s.answer(fast); }
  }
  assert.ok(lvs.some(L => L === 8 || L === 9), '选 5–9 级当天没出 8/9 级：' + JSON.stringify(lvs));
  assert.ok(lvs.slice(0, 15).some(L => L >= 8), '前 15 题仍被卡在低级：' + JSON.stringify(lvs.slice(0, 15)));
});

test('第 9 级表内乘除按口诀对称分档：含 2–5 小口诀在 tier 0，6–9 × 6–9 难口诀在 tier 1，应用题在 tier 2', () => {
  assert.equal(K.tierOf({id: 'speed:h:mul2', q: {text: '3 × 4 ='}, ans: 12}), 0);
  assert.equal(K.tierOf({id: 'speed:h:mul2', q: {text: '5 × 7 ='}, ans: 35}), 0);
  assert.equal(K.tierOf({id: 'speed:h:mul2', q: {text: '7 × 8 ='}, ans: 56}), 1);
  assert.equal(K.tierOf({id: 'speed:h:div', q: {text: '16 ÷ 4 ='}, ans: 4}), 0);
  assert.equal(K.tierOf({id: 'speed:h:div', q: {text: '12 ÷ 6 ='}, ans: 2}), 0);
  assert.equal(K.tierOf({id: 'speed:h:div', q: {text: '35 ÷ 7 ='}, ans: 5}), 0);
  assert.equal(K.tierOf({id: 'speed:h:div', q: {text: '56 ÷ 8 ='}, ans: 7}), 1);
  assert.equal(K.tierOf({id: 'dock:h:mul', q: {text: '7 × 8 = □'}, ans: 56}), 2);
  assert.equal(K.tierOf({id: 'dock:h:div', q: {text: '56 ÷ 8 = □'}, ans: 7}), 2);
});

test('手选多级跨天不倒灌低级题：全程秒答 5 天，第 2–5 天仍聚焦 9 级（且每天练满 10 分钟）', () => {
  const S = blank([5, 6, 7, 8, 9]);
  for (let d = 0; d < 5; d++) {
    const s = E.session(S, D(d), {rnd: seeded(20 + d)});
    const lvs = [];
    for (let x = s.next(), g = 0; x && g < 300; x = s.next(), g++) {
      if (x.kind === 'q') { lvs.push(K.levelOf(x.inst)); s.answer(fast); }
    }
    assert.ok(s.elapsed >= 590, `第 ${d + 1} 天没练满 10 分钟：${s.elapsed}s`);
    if (d >= 1) {
      const hi89 = lvs.filter(L => L >= 8).length;
      const hi9 = lvs.filter(L => L >= 9).length;
      const lo = lvs.filter(L => L <= 6).length;
      assert.ok(hi89 / lvs.length >= 0.9, `第 ${d + 1} 天 8–9 级占比过低（${hi89}/${lvs.length}），倒灌低级题`);
      if (d >= 2) assert.ok(hi9 / lvs.length >= 0.9, `第 ${d + 1} 天 9 级占比过低（${hi9}/${lvs.length}）`);
      assert.equal(lo, 0, `第 ${d + 1} 天不应倒灌 5–6 级低级题，却出了 ${lo} 道`);
    }
  }
});

test('经常出错自动降档并往前挪一级：从第 9 级连续出错自动退回第 8 级、第 7 级', () => {
  const S = blank([6, 7, 8, 9]);
  const init = E.adaptState(S);
  // 人为定位到第 9 级核心档（tier 1）
  S.adapt.L = 9; S.adapt.t = 1; S.adapt.win = [];
  const s = E.session(S, D(0), {rnd: seeded(3)});
  const trace = [];
  for (let i = 0; i < 16; i++) {
    const x = s.next(); if (!x) break;
    if (x.kind !== 'q') continue;
    trace.push({L: K.levelOf(x.inst), t: K.tierOf(x.inst), targetL: S.adapt.L, targetT: S.adapt.t, retry: !!x.retry});
    s.answer(bad);
  }
  assert.ok(S.adapt.L < 9, '连续答错后未往前挪一级，仍在 L' + S.adapt.L + 'T' + S.adapt.t);
  assert.ok(trace.some(r => r.L <= 8 && !r.retry), '降档后实际出题未切到更低级别：' + JSON.stringify(trace));
});

test('连续秒答自动升档并跨级推进：从第 6 级基础档一路升到第 8、9 级乘除', () => {
  const S = blank([6, 7, 8, 9]);
  E.adaptState(S);
  S.adapt.L = 6; S.adapt.t = 0; S.adapt.win = [];
  const s = E.session(S, D(0), {rnd: seeded(5)});
  const levelsSeen = new Set();
  for (let i = 0; i < 50; i++) {
    const x = s.next(); if (!x) break;
    if (x.kind !== 'q') continue;
    levelsSeen.add(K.levelOf(x.inst));
    s.answer(fast);
  }
  assert.ok(S.adapt.L >= 8, '连续秒答后未升到 8/9 级，当前 L' + S.adapt.L + 'T' + S.adapt.t);
  assert.ok(levelsSeen.has(8) || levelsSeen.has(9), '升档后实际出题未出现 8/9 级：' + [...levelsSeen]);
});

test('自适应闭环：高频错先退回稳住，稳住连对后自动升回来', () => {
  const S = blank([8, 9]);
  E.adaptState(S);
  S.adapt.L = 9; S.adapt.t = 1; S.adapt.win = [];
  const s = E.session(S, D(0), {rnd: seeded(9)});
  // 先连错 4 次正常题（触发降档到 9-T0 乃至 8 级）
  let norm = 0;
  while (norm < 4) {
    const x = s.next(); if (!x) break;
    if (x.kind !== 'q') continue;
    if (!x.retry && !x.fun) norm++;
    s.answer(bad);
  }
  const afterDrop = S.adapt.L * 10 + S.adapt.t;
  assert.ok(afterDrop < 91, '连错后应该已降档，当前 ' + afterDrop);

  // 然后稳住连对 12 次正常题，应自动升回来
  let good = 0;
  while (good < 12) {
    const x = s.next(); if (!x) break;
    if (x.kind !== 'q') continue;
    if (!x.retry && !x.fun) good++;
    s.answer(fast);
  }
  const afterRecover = S.adapt.L * 10 + S.adapt.t;
  assert.ok(afterRecover > afterDrop, `稳住连对后应该升回来：降后 ${afterDrop}，恢复后 ${afterRecover}`);
});

test('家长改选层级、坏存档与导入合并安全兼容', () => {
  const S = blank([6, 7]);
  E.adaptState(S);
  assert.ok([6, 7].includes(S.adapt.L));

  // 家长改选到 [8, 9]：自动重定位到新范围
  S.settings.levels = [8, 9];
  const st = E.adaptState(S);
  assert.ok([8, 9].includes(st.a.L));

  // 坏值清洗不崩溃
  S.adapt = 'corrupted';
  const st2 = E.adaptState(S);
  assert.ok([8, 9].includes(st2.a.L));

  // 导入合并保留 adapt
  const backup = C.exportText(S);
  const S2 = blank([8, 9]);
  delete S2.adapt;
  const merged = C.importMerge(S2, backup);
  assert.ok(merged.adapt && [8, 9].includes(merged.adapt.L));
});
