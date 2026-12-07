// 打基础微技能第一波 P0（2026-12-07 教育专家盲审审定，docs/审查/2026-12-07-各级基础断层与教育专家审查.md）
// 9 个原子微技能池（L5 位值口算/凑整十、L8 连加转乘法/邻近口诀推导、L9 未知因数/乘加乘减、L10 最大能填几、L11 整十整百乘除/两位数乘一位数）
// 全部采用现有单空手写题面 view:'eq'，带固定短编号 qk，讲解含答案，不含「所有数字 ≤ 5」的水题
'use strict';
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const shuf = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const eq = (qk, text, ans, why) => ({q: {view: 'eq', qk, text, why}, ans});

const P = {};

// 1. L5 T1：位值口算（过滤 10 + k；覆盖 整十+个位、两位数-个位、两位数-整十）
{
  const r = rng(501), add = [], subU = [], subT = [];
  for (let t = 2; t <= 9; t++) for (let u = 1; u <= 9; u++) {
    const n = t * 10 + u;
    add.push(eq(`pv_a_${t}_${u}`, `${t * 10} + ${u} =`, n, `${t} 个十加 ${u} 个一，是 ${n}`));
    subU.push(eq(`pv_u_${t}_${u}`, `${n} − ${u} =`, t * 10, `${n} 去掉 ${u} 个一，剩 ${t * 10}`));
    subT.push(eq(`pv_t_${t}_${u}`, `${n} − ${t * 10} =`, u, `${n} 去掉 ${t} 个十，剩 ${u}`));
  }
  P['speed:g5:pv'] = shuf(add, r).slice(0, 24).concat(shuf(subU, r).slice(0, 24), shuf(subT, r).slice(0, 24));
}

// 2. L5 T2：两位数凑整十（37 + □ = 40）
{
  const r = rng(502), out = [];
  for (let t = 1; t <= 8; t++) for (let u = 1; u <= 9; u++) {
    const a = t * 10 + u, hi = (t + 1) * 10, ans = 10 - u;
    out.push(eq(`ten_${a}`, `${a} + □ = ${hi}`, ans, `${u} 加 ${ans} 凑成 10，所以 ${a} + ${ans} = ${hi}`));
  }
  P['bond:g5:ten'] = shuf(out, r).slice(0, 64);
}

// 3. L8 T0：同数连加转乘法（结构映射：6 + 6 + 6 + 6 = □ × 6 / 7 + 7 + 7 + 7 = 4 × □）
{
  const r = rng(801), a = [], b = [];
  for (let k = 2; k <= 9; k++) for (let n = 3; n <= 6; n++) {
    if (k <= 5 && n <= 5) continue;   // 避免全 ≤ 5
    const sumStr = Array(n).fill(k).join(' + ');
    a.push(eq(`rep_n_${n}_${k}`, `${sumStr} = □ × ${k}`, n, `一共加了 ${n} 个 ${k}，所以是 ${n} × ${k}`));
    b.push(eq(`rep_k_${n}_${k}`, `${sumStr} = ${n} × □`, k, `加了 ${n} 个相同的数 ${k}，所以是 ${n} × ${k}`));
  }
  P['speed:g8:rep'] = shuf(a, r).slice(0, 24).concat(shuf(b, r).slice(0, 24));
}

// 4. L8 T1：邻近口诀推导（5 × 7 + 7 = □ × 7，10 × 8 − 8 = □ × 8）
{
  const r = rng(802), plus = [], minus = [];
  for (let k = 3; k <= 9; k++) {
    for (const m of [2, 3, 4, 5, 6, 7, 8]) {
      if (k <= 5 && m + 1 <= 5) continue;
      plus.push(eq(`adj_p_${m}_${k}`, `${m} × ${k} + ${k} = □ × ${k}`, m + 1, `${m} 个 ${k} 再加 1 个 ${k}，一共 ${m + 1} 个 ${k}`));
    }
    for (const m of [5, 6, 7, 8, 9, 10]) {
      if (k <= 5 && m <= 5) continue;
      minus.push(eq(`adj_m_${m}_${k}`, `${m} × ${k} − ${k} = □ × ${k}`, m - 1, `${m} 个 ${k} 去掉 1 个 ${k}，还剩 ${m - 1} 个 ${k}`));
    }
  }
  P['speed:g8:adj'] = shuf(plus, r).slice(0, 24).concat(shuf(minus, r).slice(0, 24));
}

// 5. L9 T0/T1/T2：未知因数 / 缺数乘除（□ × a = c、a × □ = c、c ÷ □ = b、□ ÷ b = a）
{
  const r = rng(901), mL = [], mR = [], dB = [], dA = [];
  for (let a = 2; a <= 9; a++) for (let b = 2; b <= 9; b++) {
    const p = a * b;
    if (p <= 5) continue;
    mL.push(eq(`ml_${a}_${b}`, `□ × ${b} = ${p}`, a, `想口诀：${a} × ${b} = ${p}，所以填 ${a}`));
    mR.push(eq(`mr_${a}_${b}`, `${a} × □ = ${p}`, b, `想口诀：${a} × ${b} = ${p}，所以填 ${b}`));
    dB.push(eq(`db_${a}_${b}`, `${p} ÷ □ = ${a}`, b, `想口诀：${a} × ${b} = ${p}，所以除数是 ${b}`));
    dA.push(eq(`da_${a}_${b}`, `□ ÷ ${b} = ${a}`, p, `反过来用乘法：${a} × ${b} = ${p}，所以被除数是 ${p}`));
  }
  P['speed:g9:miss'] = shuf(mL, r).slice(0, 32).concat(shuf(mR, r).slice(0, 32), shuf(dB, r).slice(0, 28), shuf(dA, r).slice(0, 28));
}

// 6. L9 T2：乘加 / 乘减（含 30% c + a × b 固化先乘后加减）
{
  const r = rng(902), p1 = [], p2 = [], sub = [];
  for (let a = 2; a <= 9; a++) for (let b = 2; b <= 9; b++) {
    const prod = a * b;
    if (prod < 10) continue;
    const c1 = 1 + ((a * 3 + b * 5) % 9);
    p1.push(eq(`mx_a_${a}_${b}_${c1}`, `${a} × ${b} + ${c1} =`, prod + c1, `先算乘法 ${a} × ${b} = ${prod}，再加 ${c1}，是 ${prod + c1}`));
    const c2 = 1 + ((a * 7 + b * 2) % 9);
    p2.push(eq(`mx_r_${c2}_${a}_${b}`, `${c2} + ${a} × ${b} =`, c2 + prod, `先算乘法 ${a} × ${b} = ${prod}，再算 ${c2} + ${prod} = ${c2 + prod}`));
    const c3 = 1 + ((a * 5 + b * 3) % Math.min(9, prod - 1));
    sub.push(eq(`mx_s_${a}_${b}_${c3}`, `${a} × ${b} − ${c3} =`, prod - c3, `先算乘法 ${a} × ${b} = ${prod}，再减 ${c3}，是 ${prod - c3}`));
  }
  P['speed:g9:mix'] = shuf(p1, r).slice(0, 35).concat(shuf(p2, r).slice(0, 27), shuf(sub, r).slice(0, 28));
}

// 7. L10 T0：括号里最大能填几（试商基本功，T0 避开整除边界陷阱，对称出 □×b<n 和 b×□<n）
{
  const r = rng(1001), left = [], right = [];
  for (let b = 2; b <= 9; b++) for (let q = 2; q <= 9; q++) {
    for (let rem = 1; rem < b; rem++) {
      const n = q * b + rem;
      if (n <= 5) continue;
      left.push({q: {view: 'eq', qk: `mm_l_${b}_${n}`, say: '方框里最大能填几？', text: `□ × ${b} &lt; ${n}`, why: `${q} × ${b} = ${q * b} 小于 ${n}，${q + 1} × ${b} = ${(q + 1) * b} 超过了，最大填 ${q}`}, ans: q});
      right.push({q: {view: 'eq', qk: `mm_r_${b}_${n}`, say: '方框里最大能填几？', text: `${b} × □ &lt; ${n}`, why: `${b} × ${q} = ${q * b} 小于 ${n}，${b} × ${q + 1} = ${(q + 1) * b} 超过了，最大填 ${q}`}, ans: q});
    }
  }
  P['speed:g10:maxmul'] = shuf(left, r).slice(0, 40).concat(shuf(right, r).slice(0, 40));
}

// 8. L11 T0：整十整百乘除一位数（含末尾 0 增减陷阱：50×4=200、200÷5=40）
{
  const r = rng(1101), muls = [], divs = [], trapsM = [], trapsD = [];
  for (let a = 2; a <= 9; a++) for (let b = 2; b <= 9; b++) {
    const prod = a * b;
    // 整十乘一位数
    const q1 = eq(`m0_t_${a}_${b}`, `${a * 10} × ${b} =`, prod * 10, `先算 ${a} × ${b} = ${prod}，末尾添 1 个 0，是 ${prod * 10}`);
    (prod % 10 === 0 ? trapsM : muls).push(q1);
    // 整百乘一位数
    if (prod * 100 <= 9999) {
      const q2 = eq(`m0_h_${a}_${b}`, `${a * 100} × ${b} =`, prod * 100, `先算 ${a} × ${b} = ${prod}，末尾添 2 个 0，是 ${prod * 100}`);
      (prod % 10 === 0 ? trapsM : muls).push(q2);
    }
    // 整十除以一位数（如 240 ÷ 6 = 40，含 200 ÷ 5 = 40 陷阱）
    const d1 = eq(`d0_t_${a}_${b}`, `${prod * 10} ÷ ${b} =`, a * 10, `先算 ${prod} ÷ ${b} = ${a}，末尾添 1 个 0，是 ${a * 10}`);
    (prod % 10 === 0 ? trapsD : divs).push(d1);
    // 整百除以一位数（如 1200 ÷ 3 = 400）
    if (prod * 100 <= 9999) {
      const d2 = eq(`d0_h_${a}_${b}`, `${prod * 100} ÷ ${b} =`, a * 100, `先算 ${prod} ÷ ${b} = ${a}，末尾添 2 个 0，是 ${a * 100}`);
      (prod % 10 === 0 ? trapsD : divs).push(d2);
    }
  }
  // 刻意保留末尾 0 增减陷阱题各 12 道，其余均匀抽样
  P['speed:g11:mul0'] = shuf(trapsM, r).slice(0, 12).concat(shuf(muls, r).slice(0, 28), shuf(trapsD, r).slice(0, 12), shuf(divs, r).slice(0, 28));
}

// 9. L11 T0/T1：两位数乘一位数口算（不进位 T0 + 进位 T1）
{
  const r = rng(1102), noC = [], carry = [];
  for (let a = 12; a <= 98; a++) {
    if (a % 10 === 0) continue;
    for (let b = 2; b <= 9; b++) {
      const t = Math.floor(a / 10) * 10, u = a % 10, ans = a * b;
      const item = eq(`m21_${a}_${b}`, `${a} × ${b} =`, ans, `拆成 ${t} × ${b} = ${t * b} 和 ${u} × ${b} = ${u * b}，合起来是 ${ans}`);
      if (u * b < 10 && Math.floor(a / 10) * b < 10) noC.push(item);
      else carry.push(item);
    }
  }
  P['speed:g11:mul21'] = shuf(noC, r).slice(0, 35).concat(shuf(carry, r).slice(0, 45));
}

module.exports = P;
