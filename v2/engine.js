// 空空数学岛 · 今日练习引擎（纯逻辑，无 DOM）：格子升级、错题本、每天 10 分钟排课、自由加练、首次摸底、统计
// 排课对标：知识图谱 + 前置掌握（Math Academy）、首次诊断定位（ALEKS）、跨技能交错；秒答才算学会（Ben 11-07，说明书-秒答时间）
// 浏览器里挂到 window.ENGINE（依赖 window.SM、window.SKILLS），node 里 require 后直接测
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'), require('./skills.js'));
  else root.ENGINE = factory(root.SM, root.SKILLS);
})(typeof self !== 'undefined' ? self : this, function (C, K) {
  'use strict';

  const BUDGET = 600, NEW_SEC = 360, BACKLOG = 10, DEMO_SEC = 5, FRONT = 4, NEW_PER_DAY = 5, STALE = 5;
  const REP = {card: 1, type8: 3, day5: 5}, MAXPER = {card: 2, type8: 6, day5: 6};
  const KEEP = [7, 14, 30, 60];          // 深红以后的维持复习间隔（天）
  const PLACE_MAX_N = 40, PLACE_MAX_SEC = 300, PROBE = 3, FREE_N = 12;
  const STATS_DAYS = 400;
  // Ben 11-07：一道题累计秒答（含闪电秒答）3 次就算熟练，不再出（11-05 定的是 4 次），奖励也就到头，刷不了。一天最多记 2 次，所以至少跨两天，「隔天还会」的底线还在
  const FAST_OUT = 3, FAST_PER_DAY = 2, MIST_EVERY = 2, MIST_DAY = 15;   // MIST_EVERY：每出 2 道别的题插 1 道到期错题；MIST_DAY：今日练习一天最多复习几道，多的顺延

  const skillOf = id => K.BY[K.ITEM[id].skill];
  // 讲解卡（说明书-到四年级第二批 §2、§6）：按概念出，看过记在 S.demoSeen['c:概念']；每天最多 2 张，每张最多计 90 秒
  const CARD_PER_DAY = 2, CARD_MAX_SEC = 90, INTRO_N = 5;
  // 返回：概念（今天出讲解卡）/ null（不用）/ false（要讲解但今天已经 2 张了）
  function cardFor(S, Dy, sid) {
    const c = K.BY[sid].concept; if (!c || S.demoSeen['c:' + c]) return null;
    Dy.cards = Dy.cards || []; if (Dy.cards.includes(c)) return c;
    if (Dy.cards.length >= CARD_PER_DAY) return false;
    Dy.cards.push(c); return c;
  }
  // 示范卡看过没有：17 个秒答技能共用一张「秒答：看到算式，马上写答案」，看过任一个就都算看过；旧进度不用迁移（捣蛋鬼第 1 轮第 6 条）
  const demoDone = (S, sid) => !!S.demoSeen[sid] || (!!K.BY[sid].speed && K.speed.some(s => S.demoSeen[s.id]));
  // 挑新技能时预算讲解卡名额（plan = 今天已出的 + 这次挑中的）：不用讲解或已在预算里 → 能开始；名额满了 → 明天再开始。不改 Dy.cards
  function planCard(S, plan, sid) {
    const c = K.BY[sid].concept; if (!c || demoDone(S, sid) || S.demoSeen['c:' + c] || plan.has(c)) return true;   // 和 next() 出卡的判断同一口径：技能示范看过的也不出讲解卡
    if (plan.size >= CARD_PER_DAY) return false;
    plan.add(c); return true;
  }
  // 这个技能今天还不能开始：一开始就要出讲解卡，但今天已经 2 张了（不改记录，只看）
  const cardWait = (S, Dy, sid) => { const c = K.BY[sid].concept, l = Dy.cards || []; return !!c && !demoDone(S, sid) && !(S.known && S.known[sid]) && !S.demoSeen['c:' + c] && !l.includes(c) && l.length >= CARD_PER_DAY; };
  // 15 级难度（说明书-难度分级）：S.settings.levels = 家长手选的级别；没选 = 自动，一级点亮 ≥ 70% 开下一级
  const AUTO_PASS = 0.7, ALL_ITEMS = K.SKILLS.concat(K.HARD).flatMap(s => s.items);
  const CELLS = K.LEVELS.map(l => ALL_ITEMS.filter(it => K.itemLevels(it.id)[0] === l.n));
  const chosen = S => { const l = S.settings && S.settings.levels; return Array.isArray(l) && l.length ? l : null; };
  // 自动：开放到「第一个还没点亮 70% 的级别」再往上一级，题量才够用满 10 分钟；摸底判为会的技能算点亮，全对的孩子不用从第 1 级起
  let topMemo = null;   // 排课时一题要查几百次；档位变了（bump、retire）、新一次练习开始时清掉
  // 三四年级（第 10 级起）开得慢一点（说明书-到四年级第一批，模拟）：上一级至少一半格子到淡红，上次开级后还要练满 HOLD_DAYS 个练习日。
  // 只看格子的话，一年级孩子两三个月就能开到四年级内容。S.lvTop = 已放行到第几级，S.lvTopDay = 放行那天。手选难度不受限
  const HOLD_FROM = 9, HOLD_DAYS = 25, HOLD_PASS = 0.5;
  // 级别只升不降（说明书-到四年级第二批 §6）：在已开放的级别里加新的灰格子，会让刚过线的孩子掉一级。
  // S.lvMax = 自动模式到过的最高级别（受 lvTop 限制之后），每次练习开始时写。旧存档第一次按「冻结的格子」算：
  // 引入 lvMax 之后加的技能都标 late（tests/lvmax.test.js 查冻结格子数），不算进迁移，否则新题一上线就把孩子关回去
  const FROZEN = CELLS.map(c => c.filter(it => !K.BY[it.skill].late));
  const rawLevel = (S, cells) => { let top = K.LEVELS.length; cells = cells || CELLS;
    for (let i = 0; i < cells.length; i++) { const hold = i >= HOLD_FROM - 1, need = hold ? 2 : 1, share = l => (l.length ? l.filter(it => lv(S, it.id) >= need || (S.known && S.known[it.skill])).length / l.length : -1), c = cells[i];
      // 理解和秒答分开算，有一条线过 70% 就算过：摸底不测秒答，不能因为秒答还灰把会的数位关掉
      if (c.length && Math.max(share(c.filter(it => skillOf(it.id).speed)), share(c.filter(it => !skillOf(it.id).speed))) < (hold ? HOLD_PASS : AUTO_PASS)) { top = Math.min(hold ? i + 1 : i + 2, K.LEVELS.length); break; } }
    return top; };
  const practiceDays = (S, since) => Object.keys(S.stats || {}).filter(d => d > since && S.stats[d].sec > 0).length;
  // 每次练习开始时调用：到了该开新级的时候，一次只放行一级
  const capTop = S => Math.max(HOLD_FROM, S.lvTop || 0);
  const frozenLevel = S => Math.min(rawLevel(S, FROZEN), capTop(S));   // 冻结格子只会越练越亮，按它算的级别只升不降
  const okMax = v => Number.isInteger(v) && v >= 0 && v <= K.LEVELS.length;   // 只认 0–15 的整数，坏值（存档损坏、导入的字符串）当没有
  const floorOf = S => (okMax(S.lvMax) ? S.lvMax : frozenLevel(S));   // 还没写 lvMax（第一次练习前）或坏值：临时按冻结格子算，不写存档
  function tickLevel(S, day) {
    if (!okMax(S.lvMax)) delete S.lvMax;
    S.lvMax = Math.max(S.lvMax || 0, frozenLevel(S));   // 迁移 + 兜底：每次都取冻结格子算出的级别，导入备份、整份替换后也不掉（代码审查 R1 第 1 条）；写在最前面，第 9 级以下的孩子也要有
    const raw = rawLevel(S);
    if (raw > HOLD_FROM) {
      if (!S.lvTop) { S.lvTop = HOLD_FROM; S.lvTopDay = day; }
      if (raw > S.lvTop && S.lvTop < K.LEVELS.length && (practiceDays(S, S.lvTopDay) >= HOLD_DAYS || (topMemo = null, allOut(S, day)))) { S.lvTop++; S.lvTopDay = day; }   // 开放的题全出完了就不用等，否则练不了、也攒不到练习日
    }
    S.lvMax = Math.max(S.lvMax, Math.min(raw, capTop(S)));
    topMemo = null;
  }
  function autoLevel(S) {
    if (topMemo && topMemo.S === S) return topMemo.top;
    const top = Math.max(Math.min(rawLevel(S), capTop(S)), floorOf(S));
    topMemo = {S, top};
    return top;
  }
  const levelFits = (S, L, top) => { const c = chosen(S); return c ? c.includes(L) : L <= (top === undefined ? autoLevel(S) : top); };
  const levelOn = (S, inst) => levelFits(S, K.levelOf(inst));
  const itemOn = (S, id) => { const top = chosen(S) ? 0 : autoLevel(S); return K.itemLevels(id).some(L => levelFits(S, L, top)); };
  const hardOn = S => K.HARD.filter(s => s.items.some(it => itemOn(S, it.id)));
  const activeItem = (S, id) => !skillOf(id).hard || itemOn(S, id);
  // 格子的种类看题目本身：固定题 = 卡；每次出新数 = 题型（秒答题型沿用 v2 的"一天 5 次"）
  const kindOf = id => !K.ITEM[id].gen ? 'card' : skillOf(id).speed ? 'day5' : 'type8';

  // ---------- 格子状态：秒答存在 S.cards（和 v1 / v2 同一个地方），理解技能存在 S.skills ----------
  function prog(S, id) {
    let p;
    if (skillOf(id).speed) p = C.cs(S, id);
    else { S.skills = S.skills || {}; p = (S.skills[id] = S.skills[id] || {lv: 0, d: [], seen: 0, lastDay: '', win: []}); }
    return C.fixCard(p);
  }
  const peek = (S, id) => (skillOf(id).speed ? S.cards[id] : (S.skills || {})[id]) || {lv: 0, d: [], seen: 0};
  const lv = (S, id) => peek(S, id).lv;
  // 上次练习日期：取 lastDay、v1 的 last（旧 v1 页练过只更新它）、最后一次升级日期三者最晚的
  const lastSeen = p => {
    let l = p.lastDay || '';
    const up = p.lv > 0 && p.d ? p.d[p.lv - 1] || '' : ''; if (up > l) l = up;
    if (p.last) { const t = new Date(p.last); if (!isNaN(t)) { const v = C.dayOf(t.getTime()); if (v > l) l = v; } }
    return l;
  };
  const learned = (S, sid) => K.BY[sid].items.every(it => lv(S, it.id) >= 1);
  // 前置只看已开放的题；家长手选难度时不管前置
  const learnedOn = (S, sid) => { const on = K.BY[sid].items.filter(it => itemOn(S, it.id)); return on.length > 0 && on.filter(it => lv(S, it.id) >= 1).length / on.length >= AUTO_PASS; };   // 已开放的题点亮 70% 算学会（和开下一级同一个标准）；前置还没开放 = 没学会
  const ready = (S, sid) => !!chosen(S) || K.BY[sid].pre.every(p => learnedOn(S, p));

  // 升一级：只升不降、一天最多一级、淡红到深红隔 ≥ 3 天、日期往回调不升
  function bump(p, day) {
    topMemo = null;
    const lastUp = p.lv > 0 ? p.d[p.lv - 1] : null;
    if (lastUp && day <= lastUp) return false;
    if (p.lv === 0) { p.lv = 1; p.d[0] = day; return true; }
    if (p.lv === 1) { p.lv = 2; p.d[1] = day; return true; }
    if (p.lv === 2 && C.dayDiff(p.d[1], day) >= C.GAP_DAYS) { p.lv = 3; p.d[2] = day; return true; }
    return false;
  }

  // 记录一次作答。r = {ok, fast, peeked}；返回 {pass, up}
  function record(S, id, r, day) {
    const p = prog(S, id), kind = kindOf(id);
    const pass = !!r.ok && !!r.fast;
    p.seen++; p.lastDay = day;
    if (skillOf(id).speed) { p.last = new Date().toISOString(); p.intro = true; }
    let up = false;
    if (r.peeked) return {pass: false, up, peeked: true};
    if (kind === 'card') up = pass && bump(p, day);
    else if (kind === 'day5') {                    // 同 v2：同一天合格 5 次
      if (pass) { if (p.fday !== day) { p.fday = day; p.fn = 0; } p.fn++; if (p.fn >= C.TYPE_NEED) up = bump(p, day); }
    } else {                                       // 最近 8 次（可以跨天）合格 ≥ 7
      const lastUp = p.lv > 0 ? p.d[p.lv - 1] : null;
      // 升级当天、以及淡红后不满 3 天的作答不计入下一级（下一级要另一天、隔 3 天再证明）
      if (lastUp && (day <= lastUp || (p.lv === 2 && C.dayDiff(lastUp, day) < C.GAP_DAYS))) return {pass, up};
      p.win = (p.win || []).concat(pass ? 1 : 0).slice(-8);
      if (p.win.length === 8 && p.win.reduce((a, b) => a + b, 0) >= 7 && bump(p, day)) { up = true; p.win = []; }
    }
    if (up) { const L = (S.log[day] = S.log[day] || {ups: [], n: 0}); if (!L.ups.includes(id)) L.ups.push(id); }
    return {pass, up};
  }

  // ---------- 秒答下架：S.fast[题的编号] = [累计次数, 最后一次的日子, 当天次数] ----------
  const qkey = inst => (K.ITEM[inst.id].gen && skillOf(inst.id).speed ? inst.id + '|' + inst.q.a + ',' + inst.q.b : K.mkey(inst));
  const fastCount = (S, inst) => { const f = (S.fast || {})[qkey(inst)]; return f ? f[0] : K.ITEM[inst.id].gen ? 0 : lv(S, inst.id); };   // 旧进度：卡每升一档算一次秒答
  const spent = (S, inst) => fastCount(S, inst) >= FAST_OUT || (!K.ITEM[inst.id].gen && lv(S, inst.id) === 3);
  const outOf = (S, id) => (K.ITEM[id].gen ? !!peek(S, id).out : lv(S, id) === 3);    // 这一格的题全部下架了
  function retire(S, id, day) {                     // 点亮到深红（只升不降）；返回这次有没有升
    const p = prog(S, id); if (p.lv === 3) return false;
    topMemo = null;
    for (let i = p.lv; i < 3; i++) p.d[i] = day;
    p.lv = 3;
    const L = (S.log[day] = S.log[day] || {ups: [], n: 0}); if (!L.ups.includes(id)) L.ups.push(id);
    return true;
  }
  function addFast(S, inst, day, lv0) {
    S.fast = S.fast || {};
    const k = qkey(inst), f = S.fast[k] || (S.fast[k] = [K.ITEM[inst.id].gen ? 0 : lv0, '', 0]);   // lv0：这次作答之前的档位
    if (f[1] !== day) { f[1] = day; f[2] = 0; }
    if (f[2] >= FAST_PER_DAY) return false;
    f[0]++; f[2]++;
    return !K.ITEM[inst.id].gen && f[0] >= FAST_OUT && retire(S, inst.id, day);
  }
  // 出一道还没下架的题；这一格的题全下架了返回 null，并把这一格点到深红
  // wantTier 可选（0/1/2）：优先抽匹配目标难度的非水题；过滤掉 K.isTrivial 水题
  function makeLive(S, id, r, day, wantTier) {
    if (outOf(S, id) || !itemOn(S, id)) return null;
    let live = false;
    const tries = wantTier !== undefined ? 120 : 400;
    for (let k = 0; k < tries; k++) {
      const inst = K.make(id, r);
      if (K.isTrivial(inst)) { if (!K.ITEM[id].gen) return null; continue; }
      if (!K.ITEM[id].gen && spent(S, inst)) { retire(S, id, day); return null; }
      if (!spent(S, inst)) {
        live = true;
        if (levelOn(S, inst) && (wantTier === undefined || K.tierOf(inst) === wantTier)) return inst;
      }
      if (!K.ITEM[id].gen) break;
    }
    if (K.ITEM[id].gen && !live && wantTier === undefined) { prog(S, id).out = 1; retire(S, id, day); }   // 这一格的题全下架了；只是级别没开放或指定档位没题不算
    return null;
  }
  // 下架的题不再以错题身份回来：对应的错题算过关
  function sweep(S, day) {
    for (const k in S.mistakes || {}) {
      const m = S.mistakes[k]; if (m.due === null || !K.ITEM[m.uid]) continue;
      if (spent(S, instOfMistake(m))) { m.due = null; m.out = 1; if (day) m.last = day; }   // out：不算「过完 5 次复习」；写 last：两台设备合并时按 last 取新，不把已下架的题带回复习（F 11-08）
    }
  }
  // 还有题能出吗（一格、一组、全部）：先看都到深红了没有，到了才真的试着抽，平时不动发牌进度
  const itemsOut = (S, its0, day) => { const its = its0.filter(it => itemOn(S, it.id)); return its.length > 0 && (!!chosen(S) || its.every(it => lv(S, it.id) === 3)) && its.every(it => !makeLive(S, it.id, Math.random, day)); };
  const groupItems = (S, group) => K.SKILLS.concat(K.HARD).filter(s => inGroup(s, group)).flatMap(s => s.items);
  // 趣味开关打开时，这块地这一级卡片上列着的趣味题（和 R.skillsOf / funOf 同一判断：开放、前置点亮）；还能出 = 没到深红、没下架（和 funChannel.pick 同一判断，审查 R1）
  const funItems = (S, group) => K.FUN_SEC > 0 ? (K.FUN || []).filter(s => inGroup(s, group) && funReady(S, s)).flatMap(s => s.items).filter(it => itemOn(S, it.id)) : [];
  const funCan = (S, id) => lv(S, id) < 3 && !outOf(S, id);
  // 全部通关：普通题照旧；有趣味题时还要趣味题都练完（只有趣味题的地块：趣味题都练完才算，按钮能点就一定出得了题）
  const groupOut = (S, group, day) => {
    const fi = funItems(S, group); if (!fi.length) return itemsOut(S, groupItems(S, group), day);
    const its = groupItems(S, group).filter(it => itemOn(S, it.id));
    return (!its.length || itemsOut(S, its, day)) && !fi.some(it => funCan(S, it.id));
  };
  // 这块地在现在的难度下没有题：卡片上一个都没有（普通题、趣味题都算；趣味题练完了算「全部通关」，不算没有题）
  const groupEmpty = (S, group) => !groupItems(S, group).some(it => itemOn(S, it.id)) && !funItems(S, group).length;
  const allOut = (S, day) => itemsOut(S, ALL_ITEMS, day);
  // 家长区题库页用：这一格有多少道题已经下架
  const spentCount = (S, id) => Object.keys(S.fast || {}).filter(k => (k === id || k.startsWith(id + '|')) && S.fast[k][0] >= FAST_OUT).length;

  // ---------- 错题本：秒答沿用 core（v2 格式），理解技能存题目数据 ----------
  // 题型的错题（每次数字不同）每种最多留最近 3 道还在复习的，避免同一类题堆成一串
  const TYPE_MIST_MAX = 3;
  function addMistake(S, inst, day) {
    const s = skillOf(inst.id);
    let key;
    if (s.speed) key = C.addMistake(S, {id: inst.id, a: inst.q.a, op: inst.q.op, b: inst.q.b, ans: inst.ans, L: s.L}, day);
    else {
      key = K.mkey(inst); const m = S.mistakes[key];
      if (m) { m.passes = 0; m.due = C.addDays(day, C.INTERVALS[0]); m.last = day; }
      else S.mistakes[key] = {key, uid: inst.id, src: s.group, q: inst.q, ans: inst.ans, passes: 0, due: C.addDays(day, C.INTERVALS[0]), added: day, last: day};
    }
    if (S.mistakes[key]) delete S.mistakes[key].out;   // 秒答下架过的题又错了：重新进本，不再算下架（F 11-08）
    if (K.ITEM[inst.id].gen) {
      const same = Object.values(S.mistakes).filter(m => m.uid === inst.id && m.due !== null && m.key !== key)
        .sort((a, b) => (a.last || a.added).localeCompare(b.last || b.added));
      same.slice(0, Math.max(0, same.length - (TYPE_MIST_MAX - 1))).forEach(m => delete S.mistakes[m.key]);
    }
    return key;
  }
  // 这道题进错题本会用哪个键（addMistake 同一算法；不写进存档）
  const mistKeyOf = (S, inst) => { const s = skillOf(inst.id); return s.speed ? C.mkeyOf({id: inst.id, a: inst.q.a, op: inst.q.op, b: inst.q.b}) : K.mkey(inst); };
  const funOff = uid => K.FUN_SEC > 0 ? false : !!(K.BY[K.ITEM[uid].skill] || {}).fun;   // 关掉趣味题时，趣味错题不回炉（说明书-第三批 §4.3）
  const isDue = (m, day) => m.due !== null && m.due <= day && !!K.ITEM[m.uid] && !funOff(m.uid) && !(m.q && C.isLow(m.q)) && !K.isTrivial(instOfMistake(m));
  // 手选难度时只回来选中级别的错题，其他的暂停不丢
  const mistOn = (S, m) => !!K.ITEM[m.uid] && activeItem(S, m.uid) && (!chosen(S) || chosen(S).includes(K.levelOf(instOfMistake(m))));
  const dueMistakes = (S, day, only) => Object.values(S.mistakes || {}).filter(m => isDue(m, day) && mistOn(S, m) && (!only || only(m.uid)))
    .sort((a, b) => a.due.localeCompare(b.due) || a.added.localeCompare(b.added));
  const dueCount = (S, day) => { let n = 0; for (const k in S.mistakes || {}) if (isDue(S.mistakes[k], day) && mistOn(S, S.mistakes[k])) n++; return n; };
  const instOfMistake = m => m.src ? K.make(m.uid, null, {q: m.q, ans: m.ans}) : {id: m.uid, q: {a: m.a, op: m.op, b: m.b}, ans: m.ans};

  // ---------- 第三批趣味题：单独的插入通道（docs/说明书-第三批.md §4.3）----------
  // 趣味技能不在 K.HARD（不进出熟练题、学新题、开级、挑战），只从这里插：FUN_SEC > 0；离上一道趣味题至少 FUN_GAP 道普通题；
  // 这一段已用秒数 + 这道的秒答时间 ≤ FUN_SEC。st 是计数（每日练习放 S.daily，和再练一会共用；自由加练每次一份），funSec 按实际用时累加
  const FUN_GAP = 5;
  const isFunId = id => !!(K.ITEM[id] && (K.BY[K.ITEM[id].skill] || {}).fun);
  const funLit = (S, p) => !!(S.known && S.known[p]) || (!!K.BY[p] && K.BY[p].items.filter(it => lv(S, it.id) >= 1).length / K.BY[p].items.length >= AUTO_PASS);   // 前置按点亮判，不看那一级开没开放
  const funReady = (S, s) => s.pre.every(p => funLit(S, p));
  function funChannel(S, day, st, o) {   // o = {r, room(id), group, mistOnly}
    const q = (inst, extra) => Object.assign({kind: 'q', inst, seg: 'fun', fun: 1}, extra);
    return {
      pick() {
        if (!(K.FUN_SEC > 0) || (!o.mistOnly && !(o.noGap && o.noGap()) && (st.sinceFun || 0) < FUN_GAP)) return null;   // 复习这一组只管 90 秒，不管间隔；o.noGap()：这一组没有普通题可出时不用先隔 5 道（只有趣味题的地块）
        const left = K.FUN_SEC - (st.funSec || 0); if (left <= 0) return null;
        const fits = inst => K.fastMs(inst, {}) / 1000 <= left, inG = sid => !o.group || inGroup(K.BY[sid], o.group);
        if (st.funRetry) { const inst = st.funRetry.inst; if (!fits(inst)) return null; st.funRetry = null; return q(inst, {retry: 1, credit: false}); }   // 答错只回来一次
        if (o.mistOnly) return null;   // 趣味题不进错题本（说明书 §4.3 第 162–163 行，中控 11-09），复习这一组没有趣味题
        st.funNew = st.funNew || [];
        const rank = it => { const l = lv(S, it.id); return l === 3 ? -1 : l >= 1 ? 0 : peek(S, it.id).seen > 0 ? 1 : 2; };   // 能升级的 → 开始了没点亮的 → 新题型
        const c = K.FUN.filter(s => inG(s.id) && funReady(S, s)).flatMap(s => s.items.map(it => ({s, it, k: rank(it)})))
          .filter(x => x.k >= 0 && !outOf(S, x.it.id) && o.room(x.it.id) && (x.k < 2 || st.funNew.includes(x.s.id) || st.funNew.length < 1))   // 每天最多开始 1 个新的
          .sort((a, b) => a.k - b.k || lastSeen(peek(S, a.it.id)).localeCompare(lastSeen(peek(S, b.it.id))));
        for (const x of c) { const inst = makeLive(S, x.it.id, o.r, day); if (!inst || !fits(inst)) continue; if (x.k === 2 && !st.funNew.includes(x.s.id)) st.funNew.push(x.s.id); return q(inst, {}); }
        return null;
      },
      answered(x, res) {
        if (!(K.FUN_SEC > 0)) return;   // 关掉时什么都不记，存档和改动前一样
        if (!x.fun) { st.sinceFun = (st.sinceFun || 0) + 1; return; }   // 错题穿插、当场再来的题都算普通题
        st.sinceFun = 0; st.funSec = Math.round(((st.funSec || 0) + (res.secs || 0)) * 10) / 10;
        if (!res.ok && !x.retry && !x.mkey) st.funRetry = {inst: x.inst};
      },
    };
  }
  // 新趣味题型第一次出：先放示范 / 讲解卡，不占计算讲解卡每天 2 张的名额
  const funDemo = (S, x) => { const sid = K.ITEM[x.inst.id].skill; if (x.retry || x.mkey || lv(S, x.inst.id) > 0 || demoDone(S, sid) || (S.known && S.known[sid])) return null; const c = K.BY[sid].concept; return {skill: sid, concept: c && !S.demoSeen['c:' + c] ? c : undefined}; };

  // ---------- 统计（意图卡的指标） ----------
  function stat(S, day) { S.stats = S.stats || {}; return (S.stats[day] = S.stats[day] || {sec: 0, n: 0, ups: 0, over: 0, gap: 0}); }
  function trimStats(S) { const ks = Object.keys(S.stats || {}).sort(); ks.slice(0, Math.max(0, ks.length - STATS_DAYS)).forEach(k => delete S.stats[k]); }
  // 护栏 3：已开始、还没全部深红的理解技能里，最久没练的那个隔了几天
  function gapNow(S, day) {
    let g = 0;
    K.understand.forEach(s => {
      const ps = s.items.map(it => peek(S, it.id));
      if (!ps.some(p => p.seen > 0) || ps.every(p => p.lv === 3)) return;
      const last = ps.map(lastSeen).sort().pop();
      if (last) g = Math.max(g, C.dayDiff(last, day));
    });
    return g;
  }
  const daily = (S, day) => {
    if (!S.daily || S.daily.day !== day) S.daily = {day, sec: 0, done: false, budget: BUDGET, fresh: [], asked: {}, tally: {n: 0, pass: 0}};
    return S.daily;
  };
  // ---------- 习惯记录（docs/说明书-习惯记录.md）：只记录，不影响排课、判题、升级、下架 ----------
  const SLIPS_MAX = 30, HABIT_DAYS = 14, HABIT_KEYS = ['a', 'r', 'f', 'd', 'k', 'ks', 'wn', 'ws', 'in', 'is', 'ia', 'ic', 'say'];
  const habDay = (S, day) => { const st = stat(S, day); return (st.h = st.h || {}); };
  const inc = (h, k, n = 1) => { h[k] = (h[k] || 0) + n; };
  // 熟题：作答前所在格已到淡红以上，或这道题已算过 2 次秒答
  // 「已算 2 次秒答」要跨天：一天最多记 2 次，所以 ≥ 3 次一般已跨天；正好 2 次时，最后一天只记了 1 次才算跨天。卡的次数有按档位打底的，家长手选难度时可能同一天就够，影响小
  const isKnown = (S, inst, lv0) => { if (lv0 >= 2) return true; const f = (S.fast || {})[qkey(inst)]; return !!f && (f[0] >= 3 || (f[0] === 2 && f[2] < 2)); };
  function noteAnswer(S, day, inst, res, known) {
    try {
      const h = habDay(S, day), wrong = !res.ok && !res.dunno;
      inc(h, 'a'); if (res.ok) inc(h, 'r'); if (res.ok && res.fast) inc(h, 'f'); if (res.dunno) inc(h, 'd');
      if (inst.q && inst.q.say) { inc(h, 'wn'); inc(h, 'ws', res.readSecs === undefined ? res.secs || 0 : res.readSecs); }
      if (known && !res.dunno) {
        inc(h, 'k');
        if (wrong) {
          inc(h, 'ks');
          const s = skillOf(inst.id);
          S.slips = (S.slips || []).concat(s.speed ? {d: day, uid: inst.id, a: inst.q.a, op: inst.q.op, b: inst.q.b} : {d: day, uid: inst.id, src: s.group, q: inst.q}).slice(-SLIPS_MAX);
        }
      }
    } catch (e) {}
  }
  // digits：每一位是什么数字。按数字分别记：不同数字的评分不可比（h.ds[数字] = [个数, 评分之和]）
  function noteInk(S, day, scores, clear, digits) {
    try {
      const h = habDay(S, day), ok = scores.filter(x => x !== null); inc(h, 'in', ok.length); inc(h, 'is', ok.reduce((a, b) => a + b, 0)); inc(h, 'ia'); if (clear) inc(h, 'ic');
      (digits || []).forEach((d, i) => { if (scores[i] === null) return; const ds = h.ds = h.ds || {}, c = ds[d] = ds[d] || [0, 0]; c[0]++; c[1] += scores[i]; });
    } catch (e) {}
  }
  function noteSay(S, day) { try { inc(habDay(S, day), 'say'); } catch (e) {} }
  // 汇总：近 n 天和再往前 n 天；days = 有作答的天数
  function habit(S, day, n = HABIT_DAYS) {
    const sum = (from, to) => { const o = {days: 0, ds: {}}; HABIT_KEYS.forEach(k => { o[k] = 0; }); for (let i = from; i < to; i++) { const st = (S.stats || {})[C.addDays(day, -i)], h = st && st.h; if (!h) continue; if (h.a) o.days++; HABIT_KEYS.forEach(k => { o[k] += h[k] || 0; }); for (const d in h.ds || {}) { const c = o.ds[d] = o.ds[d] || [0, 0]; c[0] += h.ds[d][0]; c[1] += h.ds[d][1]; } } return o; };
    return {now: sum(0, n), prev: sum(n, n * 2), n, slips: (Array.isArray(S.slips) ? S.slips : []).filter(m => m && K.ITEM[m.uid]).slice().reverse()};
  }

  // 笔迹校准等练习以外的时间：计入当天 10 分钟和用时统计
  function addTime(S, day, sec) { daily(S, day).sec += sec; stat(S, day).sec += sec; }

  // 逐题用时（秒答校准第一步，中控 11-09；存储按 F《F-逐题用时-存储要求.md》）：S.ftime = {技能编号: [倍数, …]}，最旧在前，每技能最多 FTIME_N 条。
  // 只记录，不改任何判断；写入前顺手洗掉这个技能数组里的坏值（合并、读档清洗归 F）
  const FTIME_N = 10, okRatio = v => typeof v === 'number' && isFinite(v) && v > 0 && v <= 10;
  function noteThink(S, skill, r) {
    r = typeof r === 'number' ? Math.round(r * 100) / 100 : r;   // 先取两位再判：小于 0.005 的取整成 0 就不记（F 审查）
    if (!okRatio(r)) return;
    if (!S.ftime || typeof S.ftime !== 'object' || Array.isArray(S.ftime)) S.ftime = {};
    const a = (Array.isArray(S.ftime[skill]) ? S.ftime[skill] : []).filter(okRatio);
    a.push(r); S.ftime[skill] = a.slice(-FTIME_N);
  }
  // 一题作答之后的共同处理：升级、错题、维持复习档位、统计
  function settle(S, x, res, day, onTime) {
    if (x.afterDemo) S.demoSeen[x.afterDemo] = true;
    if (x.afterConcept) { S.demoSeen['c:' + x.afterConcept] = true; S.introStat = S.introStat || {}; S.introStat[x.afterConcept] = S.introStat[x.afterConcept] || [0, 0, 0]; }
    { const c = skillOf(x.inst.id).concept, st = c && S.introStat && S.introStat[c]; if (st && st[0] < INTRO_N && !x.retry && !res.peeked) { st[0]++; if (res.ok) st[1]++; if (res.dunno) st[2]++; } }   // 讲解卡后这个概念的前 5 题：题数、答对、不会（只记录）
    const id = x.inst.id, p = prog(S, id);
    if (!x.retry && !res.peeked) { let known = false; try { known = isKnown(S, x.inst, p.lv); } catch (e) {} noteAnswer(S, day, x.inst, res, known); }   // 先于这次作答判断
    const lv0 = p.lv, out = record(S, id, res, day);
    const counted = res.ok && res.fast;
    if (counted && !res.peeked && !x.retry && addFast(S, x.inst, day, lv0)) out.up = true;
    if (counted) sweep(S, day);
    if (x.keep) {
      if (out.pass && p.keepDay !== day) { p.keep = (p.keep || 0) + 1; p.keepDay = day; }
      if (!out.pass && !out.peeked) p.keep = 0;
    }
    const m = x.mkey && S.mistakes[x.mkey];
    // 错题记录（docs/方案-错题数据字段.md §6）：只记录，不改排课；再来一次、看过提示的不记（同能力观察口径）
    const note = !x.retry && !res.peeked, skill = K.ITEM[id].skill;
    const ev = (k, fresh) => ({k, w: k === 'd' || res.oral || res.typed === undefined ? null : res.typed, s: res.secs, o: res.oral ? 1 : 0, skill, fresh});
    if (m && isDue(m, day)) {
      const r = out.pass ? 'fast' : res.ok ? 'slow' : 'wrong';
      C.reviewMistake(S, x.mkey, r, day);
      if (note && r !== 'fast') C.noteMistake(S, x.mkey, ev(r === 'slow' ? 's' : res.dunno ? 'd' : 'w', false), day);
      if (S.mistakes[x.mkey] && S.mistakes[x.mkey].due === null) C.notePassed(S, x.mkey, day, skill);
    } else if (!res.ok && !(K.BY[skill] || {}).fun) {   // 10-29 Ben：写错的题都要进错题宝箱（含还在学的灰格），孩子才看得到、隔天能回炉；趣味题不进（只当场回来一次，说明书-第三批 §4.3）
      const k0 = mistKeyOf(S, x.inst), m0 = k0 && S.mistakes[k0], fresh = !m0 || m0.due === null;   // 先判断是不是新进本（已过关 / 下架的算新）
      const key = addMistake(S, x.inst, day);
      if (note) C.noteMistake(S, key, ev(res.dunno ? 'd' : 'w', fresh), day);
    }
    if (note && res.ok && !res.oral && res.think != null) noteThink(S, skill, res.think);   // 逐题用时：答对、不是再来一次、没看提示、不是口答
    const st = stat(S, day); st.sec += res.secs || 0; st.n++; if (out.up) st.ups++;
    if (K.BY[skill] && K.BY[skill].fun) {   // 第三批趣味题（说明书-第三批 §4.3）：和习惯记录 h 并列，合并、清洗归 F（core.importMerge）
      st.funSec = Math.round(((st.funSec || 0) + (res.secs || 0)) * 10) / 10;   // 实际用时，再来一次也算：管每天 90 秒
      if (note) { st.fun = st.fun || {}; const a = st.fun[skill] = Array.isArray(st.fun[skill]) ? st.fun[skill] : [0, 0]; a[0]++; if (res.dunno) a[1]++; }   // 按题型的作答数、「不会」数（不会率）；再来一次、看过提示不算，同能力观察口径
    }
    st.over = dueCount(S, day); st.gap = gapNow(S, day);
    if (onTime) onTime(res.secs || 0);
    return out;
  }

  // 同一技能不连续超过 3 题：从排队里挑第一个不违反的；学新的里已经点亮的不再出
  function picker(S, asked, recent, extra) {   // extra：题型多给的次数（练这一块题少时用）
    const room = id => (asked[id] || 0) < MAXPER[kindOf(id)] + (extra && K.ITEM[id].gen ? extra : 0);
    const usable = x => room(x.inst.id) && !(x.seg === 'new' && lv(S, x.inst.id) > 0) && !spent(S, x.inst);   // 排着队时下架了也不再出
    return list => {
      for (let i = list.length - 1; i >= 0; i--) if (!usable(list[i])) list.splice(i, 1);
      const last = recent[recent.length - 1];
      const run3 = recent.length >= 3 && recent.slice(-3).every(x => x === last) ? last : null;
      let i = list.findIndex(x => K.ITEM[x.inst.id].skill !== run3);
      if (i < 0) i = list.length ? 0 : -1;
      return i < 0 ? null : list.splice(i, 1)[0];
    };
  }
  // 当场再来一次（连续再学习）：写错的题隔 RETRY_GAP 题原题（同样的数）再出一次；错题明天照样回来。
  // 只有原来还是灰格的卡，再来一次做对才照常记合格（= 当天第二次机会，能点亮淡黄 = 第 1 天达标）；
  // 已点亮的格子、题型（同样的数）再来一次只算练习（按「再看一次」处理），不升级、不进 8 次窗口——淡红 / 深红必须是隔天真的还会。
  // 不计入「今天做得好就多学新的」的合格率。Ben 11-05：多练——按具体的题算，隔 3 题再来一次，再隔 8 题又来一次（两次都不算秒答次数）；比当天上限（卡 2、题型 6）多 RETRY_EXTRA 次。
  // 防扎堆：最多连着出 RUN_MAX 道再来一次就先出别的；题出完了的收尾只出离原题至少隔 1 题的、最多 TAIL_MAX 道，其余留给明天的错题宝箱
  const RETRY_GAP = 3, RETRY_GAP2 = 8, RETRY_EXTRA = 2, TAIL_MAX = 3, RUN_MAX = 2;
  function retrier(S, once, room) {
    const wait = []; let n = 0, tail = 0, run = 0;
    return {
      answered(x, res) {
        n++; run = x.retry ? run + 1 : 0;
        const k = K.mkey(x.inst);
        if (!res.ok && !x.retry && !once[k] && room(x.inst.id)) {
          once[k] = 1;
          wait.push({at: n + RETRY_GAP, from: n, x: {kind: 'q', inst: x.inst, seg: x.seg, retry: 1, credit: kindOf(x.inst.id) === 'card' && lv(S, x.inst.id) === 0}});
          return true;
        } else if (x.retry === 1 && once[k] === 1 && room(x.inst.id)) {
          once[k] = 2;
          wait.push({at: n + RETRY_GAP2, from: n, x: {kind: 'q', inst: x.inst, seg: x.seg, retry: 2, credit: false}});
          return true;
        }
        return false;
      },
      due(atEnd) {
        for (let i = wait.length - 1; i >= 0; i--) if (!room(wait[i].x.inst.id)) wait.splice(i, 1);   // 已经正常出满了：不再来
        if (atEnd ? tail >= TAIL_MAX : run >= RUN_MAX) return null;
        const i = wait.findIndex(w => w.at <= n || (atEnd && n - w.from >= 1));
        if (i < 0) return null;
        if (atEnd) tail++;
        return wait.splice(i, 1)[0].x;
      },
    };
  }
  const asRetry = (x, res) => (x.retry && !x.credit ? Object.assign({}, res, {peeked: true}) : res);
  // 题型被选中出好几题，和别的题交错：按轮次铺开
  function spreadOut(lists) {
    const out = [];
    for (let k = 0; lists.some(l => l.length > k); k++) lists.forEach(l => { if (l[k]) out.push(l[k]); });
    return out;
  }

  // ---------- 自适应难度分档（每级分 0=基础 / 1=核心 / 2=进阶；做得又快又对往难升，常错自动往前挪一档/一级）----------
  const ALL_SKILLS = K.SKILLS.concat(K.HARD);
  const SKILL_RANK = Object.fromEntries(ALL_SKILLS.map((s, i) => [s.id, i]));
  const ADAPT_WIN = 6;
  const adaptKey = S => { const c = chosen(S); return c ? 'c:' + c.slice().sort((a, b) => a - b).join(',') : 'auto:' + autoLevel(S); };
  // 当前允许范围内的有序难度轨道：[{L, t}, ...]（只含实际有题的节点，按级别升序、档位升序）
  function adaptTrack(S) {
    const c = chosen(S), lvls = c ? c.slice().sort((a, b) => a - b) : Array.from({length: autoLevel(S)}, (_, i) => i + 1);
    const set = new Set();
    ALL_SKILLS.forEach(s => {
      if (!c && !ready(S, s.id)) return;
      s.items.forEach(it => {
        if (outOf(S, it.id) || !itemOn(S, it.id)) return;
        const ls = K.itemLevels(it.id).filter(L => lvls.includes(L));
        const ts = K.itemTiers(it.id);
        ls.forEach(L => ts.forEach(t => set.add(L * 10 + t)));
      });
    });
    const track = [...set].sort((a, b) => a - b).map(v => ({L: Math.floor(v / 10), t: v % 10}));
    if (!track.length) return lvls.map(L => ({L, t: 1}));
    return track;
  }
  const slotIndex = (track, L, t) => {
    let best = 0, bestD = Infinity;
    track.forEach((x, i) => { const d = Math.abs((x.L * 3 + x.t) - (L * 3 + t)); if (d < bestD) { bestD = d; best = i; } });
    return best;
  };
  // 读取或初始化当前自适应档位（兼容旧存档与坏值；家长改选层级时自动重定位）
  function adaptState(S) {
    const track = adaptTrack(S), key = adaptKey(S), c = chosen(S);
    let a = S.adapt;
    const okObj = a && typeof a === 'object' && !Array.isArray(a) && Number.isInteger(a.L) && Number.isInteger(a.t);
    if (!okObj || a.key !== key) {
      // 手选多级：从轨道约 70%（偏高核心位置）起步，避免卡死在最低级刷水题；手选单级：从核心档起步；自动模式：保持从已就绪轨道中低位起步
      let idx = 0;
      if (c && c.length > 1) idx = Math.min(track.length - 1, Math.floor(track.length * 0.7));
      else if (c && c.length === 1) idx = Math.min(track.length - 1, Math.floor(track.length / 2));
      else idx = 0;
      a = S.adapt = {key, L: track[idx].L, t: track[idx].t, win: []};
    } else {
      const idx = slotIndex(track, a.L, a.t);
      a.L = track[idx].L; a.t = track[idx].t;
      if (!Array.isArray(a.win)) a.win = [];
    }
    return {a, track, idx: slotIndex(track, a.L, a.t)};
  }
  // 每次正常作答后判定升降档：返回 +1（升档）、-1（降档/往前挪一级）、0（保持）
  function updateAdapt(S, res) {
    const {a, track, idx} = adaptState(S);
    const code = !res.ok ? 'w' : res.fast ? 'f' : 's';
    a.win = a.win.concat(code).slice(-ADAPT_WIN);
    const n = a.win.length, wrongs = a.win.filter(x => x === 'w').length, fasts = a.win.filter(x => x === 'f').length;
    const last2 = a.win.slice(-2), last4 = a.win.slice(-4);
    const shouldDown = (last2.length === 2 && last2.every(x => x === 'w'))
      || (n >= 4 && wrongs >= Math.ceil(n / 2))
      || (n >= 4 && fasts <= 1 && wrongs >= 1);
    if (shouldDown) {
      if (idx > 0) { const nxt = track[idx - 1]; a.L = nxt.L; a.t = nxt.t; a.win = []; return -1; }
      a.win = []; return 0;
    }
    const shouldUp = (last4.length === 4 && last4.every(x => x === 'f'))
      || (n >= ADAPT_WIN && fasts >= ADAPT_WIN - 1 && !last2.includes('w'));
    if (shouldUp) {
      if (idx < track.length - 1) { const nxt = track[idx + 1]; a.L = nxt.L; a.t = nxt.t; a.win = []; return 1; }
      a.win = []; return 0;
    }
    return 0;
  }
  // 计算某个格子 / 技能离当前自适应目标轨道位置的距离（越近越优先；同距优先不低于当前目标）
  function itemDist(it, track, targetIdx, allowedLvls) {
    const ls = K.itemLevels(it.id).filter(L => !allowedLvls || allowedLvls.includes(L));
    const ts = K.itemTiers(it.id);
    let best = Infinity, prefer = 1;
    ls.forEach(L => ts.forEach(t => {
      const i = slotIndex(track, L, t), d = Math.abs(i - targetIdx), p = i >= targetIdx ? 0 : 1;
      if (d < best || (d === best && p < prefer)) { best = d; prefer = p; }
    }));
    return best * 2 + prefer;
  }
  function skillDist(s, S, track, targetIdx, allowedLvls) {
    let best = Infinity;
    s.items.forEach(it => {
      if (outOf(S, it.id) || !itemOn(S, it.id)) return;
      const d = itemDist(it, track, targetIdx, allowedLvls);
      if (d < best) best = d;
    });
    return best;
  }

  // ---------- 今日练习 ----------
  // 用法：const s = session(S, day, {rnd, extra}); for (let x = s.next(); x; x = s.next()) { …显示 x… if (x.kind === 'q') s.answer({ok, fast, secs, peeked}); }
  // x = {kind:'demo', skill} 示范卡 | {kind:'q', inst, seg:'review'|'new'|'fluency', mkey?, keep?}
  // extra：今天练完以后「再练一会」多给的秒数
  function session(S, day, opts) {
    opts = opts || {};
    const r = opts.rnd || Math.random, Dy = daily(S, day);
    topMemo = null; tickLevel(S, day);
    S.demoSeen = S.demoSeen || {}; S.known = S.known || {};
    if (opts.extra && Dy.done) { Dy.budget = Dy.sec + opts.extra; Dy.done = false; Dy.seg = null; Dy.mistN = 0; }
    const CHOSEN_EXTRA = 60, extra = chosen(S) ? CHOSEN_EXTRA : 0;   // 手选难度时题少，题型放宽，才练得满 10 分钟（一道题一天只记 2 次秒答）
    const recent = [], pick = picker(S, Dy.asked, recent, extra), room = id => (Dy.asked[id] || 0) < MAXPER[kindOf(id)] + (K.ITEM[id].gen ? extra : 0);
    let cur = null, queue = [], pending = [];
    const RT = retrier(S, Dy.retried = Dy.retried || {}, id => (Dy.asked[id] || 0) < MAXPER[kindOf(id)] + RETRY_EXTRA + (K.ITEM[id].gen ? extra : 0));
    const finished = () => { Dy.done = true; if (stat(S, day).n > 0) stat(S, day).done = 1; };   // 今天的题做完了：家的累计天数要用（说明书-v5-家）
    if (!Dy.seg || Dy.seg === 'review') Dy.seg = 'new';
    Dy.sinceM = Dy.sinceM || 0;
    const FC = funChannel(S, day, Dy, {r, room: id => (Dy.asked[id] || 0) < MAXPER[kindOf(id)] + RETRY_EXTRA});
    // 到期错题不再集中在开头，穿插进练习（Ben 11-05）；错题积压时每隔 1 题插一道
    sweep(S, day); Dy.mistN = Dy.mistN || 0;
    const nextMistake = () => { if (Dy.mistN >= MIST_DAY) return null; const m = dueMistakes(S, day).find(y => room(y.uid) && !isFunId(y.uid)); return m && {kind: 'q', inst: instOfMistake(m), mkey: m.key, seg: 'review'}; };   // 趣味错题走插入通道
    const started = sid => K.BY[sid].items.some(it => peek(S, it.id).seen > 0);
    const makeForTarget = (id, target) => {
      if (target && K.ITEM[id].gen && K.itemTiers(id).length > 1 && K.itemTiers(id).includes(target.t)) {
        const inst = makeLive(S, id, r, day, target.t);
        if (inst) return inst;
      }
      return makeLive(S, id, r, day);
    };
    // 学新的：手选模式按自适应目标档位选最贴近的技能（不再死锁最低级）；自动模式保留原前置与推进节奏
    function frontSkills() {
      const c = chosen(S);
      const hasRoom = s => s.items.some(it => lv(S, it.id) === 0 && room(it.id) && !outOf(S, it.id) && itemOn(S, it.id));
      const ok = s => ready(S, s.id) && hasRoom(s) && (!!c || started(s.id) || Dy.fresh.includes(s.id) || Dy.fresh.length < NEW_PER_DAY);
      const stale = s => { const l = s.items.map(it => lastSeen(peek(S, it.id))).sort().pop(); return started(s.id) && l && C.dayDiff(l, day) >= STALE; };
      const byStale = list => list.filter(stale).concat(list.filter(s => !stale(s)));
      const notKnown = l => l.filter(s => !S.known[s.id]).concat(l.filter(s => S.known[s.id]));
      let front;
      if (c) {
        const {a: target, track, idx} = adaptState(S);
        // 手选模式：新技能只从当前目标级及紧邻前一级（L >= target.L - 1）里挑，避免高级点亮后隔天回头翻更低级灰格倒灌；防冷落技能豁免
        const inWin = s => stale(s) || s.items.some(it => itemOn(S, it.id) && K.itemLevels(it.id).some(L => c.includes(L) && L >= target.L - 1));
        const allOk = byStale(ALL_SKILLS.filter(s => ok(s) && inWin(s)).sort((a, b) => skillDist(a, S, track, idx, c) - skillDist(b, S, track, idx, c) || SKILL_RANK[b.id] - SKILL_RANK[a.id]));
        front = allOk.slice(0, FRONT);
      } else {
        const u = byStale(notKnown(K.understand.filter(ok).concat(hardOn(S).filter(ok)))), sp =
          byStale(K.speed.filter(ok));
        front = u.slice(0, 1).concat(sp.slice(0, 1));
        for (const s of u.slice(1).concat(sp.slice(1))) { if (front.length >= FRONT) break; front.push(s); }
      }
      const picked = [], plan = new Set(Dy.cards || []);   // 讲解卡名额：挑技能时只在这里预算，不写进 Dy.cards，真出了卡（next 里 cardFor）才占（A 转，中控 11-08）
      for (const s of front.slice(0, FRONT)) {
        if (!started(s.id) && !S.known[s.id] && !Dy.fresh.includes(s.id)) { if ((!c && Dy.fresh.length >= NEW_PER_DAY) || !planCard(S, plan, s.id)) continue; Dy.fresh.push(s.id); }
        picked.push(s);
      }
      return picked;
    }
    function fillNew() {
      const c = chosen(S), st = c ? adaptState(S) : null;
      queue = spreadOut(frontSkills().map(s => {
        const gray = s.items.filter(it => lv(S, it.id) === 0 && room(it.id) && itemOn(S, it.id));
        if (c) gray.sort((a, b) => itemDist(a, st.track, st.idx, c) - itemDist(b, st.track, st.idx, c));
        const out = [];
        const add = it => { const inst = makeForTarget(it.id, st && st.a); if (inst) out.push({inst, seg: 'new'}); };
        gray.filter(it => !it.gen).slice(0, 6).forEach(add);
        gray.filter(it => it.gen).forEach(it => { for (let k = 0; k < REP[kindOf(it.id)]; k++) add(it); });
        return out;
      }));
    }
    function fillReview() { queue = dueMistakes(S, day).filter(m => room(m.uid)).slice(0, Math.max(0, MIST_DAY - Dy.mistN)).map(m => ({inst: instOfMistake(m), mkey: m.key, seg: 'review'})); }
    function fillFluency() {
      const due = [], learning = [], keep = [], c = chosen(S);
      const st = c ? adaptState(S) : null, target = st && st.a, track = st && st.track, idx = st && st.idx;
      K.SKILLS.concat(hardOn(S)).forEach(s => s.items.forEach(it => {
        const p = peek(S, it.id), seen = lastSeen(p);
        if (!room(it.id) || outOf(S, it.id) || !itemOn(S, it.id)) return;
        if (c) { if (!(p.lv === 0 && cardWait(S, Dy, it.skill))) learning.push(it); return; }   // 家长手选：这几级的题都能出，不等到期；要讲解但今天讲解卡满了的新技能明天再出
        if (p.lv === 0 || p.lastDay === day) return;
        if ((p.lv === 1 && p.d[0] < day) || (p.lv === 2 && C.dayDiff(p.d[1], day) >= C.GAP_DAYS)) due.push(it);
        else if (p.lv < 3) learning.push(it);
        else if (!seen || C.dayDiff(seen, day) >= KEEP[Math.min(p.keep || 0, KEEP.length - 1)]) keep.push(it);
      }));
      const old = it => lastSeen(peek(S, it.id));
      const staleIt = it => { const l = old(it); return l && C.dayDiff(l, day) >= STALE ? 0 : 1; };   // 防冷落：≥ STALE 天没练的先出
      const rank = it => (c ? (SKILL_RANK[it.skill] ?? -1) : K.SKILLS.findIndex(s => s.id === it.skill));
      const hardFirst = c
        ? (a, b) => itemDist(a, track, idx, c) - itemDist(b, track, idx, c) || rank(b) - rank(a) || old(a).localeCompare(old(b))
        : (a, b) => rank(b) - rank(a) || old(a).localeCompare(old(b));
      const mix = list => { const st = list.filter(it => !staleIt(it)).sort((a, b) => old(a).localeCompare(old(b))), rest = list.filter(staleIt).sort(hardFirst), out = []; while (st.length || rest.length) { for (let i = 0; i < 2 && rest.length; i++) out.push(rest.shift()); if (st.length) out.push(st.shift()); } return out; };
      due.splice(0, due.length, ...mix(due));
      if (c) {
        // 手选模式：优先只在当前目标级别（L === target.L）巩固，不够再放宽到紧邻前一级（L >= target.L - 1），最后才兜底全范围，杜绝跨天倒灌低级水题
        const atL = learning.filter(it => K.itemLevels(it.id).includes(target.L));
        const nearL = atL.length ? atL : learning.filter(it => K.itemLevels(it.id).some(L => c.includes(L) && L >= target.L - 1));
        learning.splice(0, learning.length, ...mix(nearL.length ? nearL : learning));
      } else {
        learning.splice(0, learning.length, ...mix(learning));
      }
      keep.sort((a, b) => old(a).localeCompare(old(b)));
      queue = spreadOut(due.concat(learning, keep).map(it => {
        const isKeep = peek(S, it.id).lv === 3;
        return Array.from({length: REP[kindOf(it.id)]}, () => makeForTarget(it.id, target)).filter(Boolean).map(inst => ({inst, seg: lv(S, it.id) === 0 ? 'new' : 'fluency', keep: isKeep}));   // 灰的（手选时才有）算新题，第一次有示范卡
      }));
    }
    function advance() {
      if (Dy.seg === 'new') {
        {
          if (Dy.newEnd == null) Dy.newEnd = Dy.sec + NEW_SEC;
          if (Dy.sec < Dy.newEnd) { if (!queue.length) fillNew(); if (queue.length) return true; }
        }
        Dy.seg = 'fluency'; queue = [];
      }
      if (!queue.length) fillFluency();
      // 别的都做完了还有时间：今天还行（合格 ≥ 60%）就接着学新的，把 10 分钟用满（Ben 11-05：不要老是最简单的题）
      if (!queue.length && Dy.tally.n >= 5 && Dy.tally.pass / Dy.tally.n >= 0.6) fillNew();
      // 别的题都出完了、还有到期错题：接着复习
      if (!queue.length && dueCount(S, day) && Dy.mistN < MIST_DAY) fillReview();
      return queue.length > 0;
    }
    const api = {
      get elapsed() { return Dy.sec; }, get done() { return Dy.done; }, get tally() { return Dy.tally; },
      demoTime(sec) { const extra = Math.max(0, Math.min(CARD_MAX_SEC, sec) - DEMO_SEC); Dy.sec += extra; stat(S, day).sec += extra; },   // 讲解卡按实际停留计时，最多 90 秒
      next() {
        if (pending.length) { cur = pending.shift(); return cur; }
        if (Dy.sec < Dy.budget) {
          const rt = RT.due(false); if (rt) { cur = rt; return cur; }
          if (Dy.sinceM >= (dueCount(S, day) > BACKLOG ? 1 : MIST_EVERY)) { const m = nextMistake(); if (m) { Dy.sinceM = 0; cur = m; return cur; } }
          const fq = FC.pick();
          if (fq) { const dm = funDemo(S, fq); if (dm) { Dy.sec += DEMO_SEC; stat(S, day).sec += DEMO_SEC; pending.push(Object.assign({afterDemo: dm.skill, afterConcept: dm.concept}, fq)); cur = Object.assign({kind: 'demo'}, dm); return cur; } cur = fq; return cur; }
        }
        for (let guard = 0, skips = 0; guard < 6; guard++) {
          if (Dy.sec >= Dy.budget) { finished(); cur = null; return null; }
          if (!advance()) { const rt = RT.due(true); if (rt) { cur = rt; return cur; } finished(); cur = null; return null; }
          const x = pick(queue);
          if (!x) { queue = []; continue; }
          const sid = K.ITEM[x.inst.id].skill;
          if (x.seg === 'new' && !demoDone(S, sid) && !S.known[sid]) {
            const c0 = cardFor(S, Dy, sid);
            if (c0 === false) { queue = queue.filter(y => K.ITEM[y.inst.id].skill !== sid); if (++skips < 50) guard--; continue; }   // 今天讲解卡满 2 张：这个新技能的题今天不出，换下一道（不算进 guard）
            Dy.sec += DEMO_SEC; stat(S, day).sec += DEMO_SEC;
            const c = c0 || undefined;
            pending.push(Object.assign({kind: 'q', afterDemo: sid, afterConcept: c}, x));      // 孩子答了示范卡后面那题，才算看过
            cur = {kind: 'demo', skill: sid, concept: c}; return cur;
          }
          cur = Object.assign({kind: 'q'}, x); return cur;
        }
        finished(); cur = null; return null;
      },
      inject(x) { cur = x; },             // 测试用：直接指定当前题
      answer(res) {
        if (!cur || cur.kind !== 'q') return null;
        const x = cur; cur = null;
        Dy.asked[x.inst.id] = (Dy.asked[x.inst.id] || 0) + 1;
        recent.push(K.ITEM[x.inst.id].skill); const again = x.fun ? false : RT.answered(x, res);   // 趣味题不走当场再来（隔 3 / 8 题），只回来一次，见 funChannel
        FC.answered(x, res);
        if (x.seg !== 'review' && !x.retry && !x.fun) Dy.sinceM++;
        if (x.mkey) Dy.mistN++;
        const out = settle(S, x, asRetry(x, res), day, sec => { Dy.sec += sec; }); out.again = again;
        if (!out.peeked && !x.retry && !x.fun) {
          Dy.tally.n++; if (out.pass) Dy.tally.pass++;
          if (chosen(S)) {   // 手选模式启用实时自适应升降档与即刻切队；自动模式沿用前置与自动开级节律，不无效重排队列
            const shift = updateAdapt(S, res);
            if (shift !== 0) { out.adaptShift = shift; queue = []; }
          }
        }   // 趣味题不算进「今天做得好就多学新的」和自适应升降档
        if (Dy.sec >= Dy.budget) Dy.done = true;
        return out;
      },
    };
    return api;
  }

  // 「今天练完啦」以后还能不能排出题：决定显示不显示「再练一会」（在副本上试排，不改存档）
  function hasMore(S, day, extra) {
    const T = JSON.parse(JSON.stringify(S));
    return !!session(T, day, {extra: extra || 300}).next();
  }

  // 技能组：look / bond / place / cmp / line；秒答按级别 speed:L1…L4；也可以直接给技能编号
  const inGroup = (s, g) => s.group === g || s.id === g || (s.speed && g === 'speed:L' + (s.L + 1));
  // ---------- 自由加练：技能组地图「练这个」，12 题；规则同今日练习，计入用时统计，不计入今日 10 分钟 ----------
  // opts.mistOnly：错题本「复习这一组」，只出这一组的到期错题，出完就停
  function free(S, day, group, opts) {
    opts = opts || {};
    const r = opts.rnd || Math.random, n = opts.n || (opts.mistOnly ? Infinity : FREE_N);
    topMemo = null;
    S.demoSeen = S.demoSeen || {}; S.known = S.known || {}; sweep(S, day);
    const Dd = daily(S, day), skills = hardOn(S).concat(K.SKILLS).filter(s => inGroup(s, group) && !cardWait(S, Dd, s.id)), inSet = id => skills.includes(skillOf(id));   // 讲解卡满了的新技能今天不出
    const FREE_EXTRA = 6, asked = {}, recent = [], pick = picker(S, asked, recent, FREE_EXTRA);
    let since = 0;
    const mist = dueMistakes(S, day, inSet).map(m => ({inst: instOfMistake(m), mkey: m.key, seg: 'review'}));
    // Ben 11-05：12 题不许被第一个技能占满：能练的技能轮流出，靠后（更难）的先；同一技能里灰的先、久没练的先
    // 题不够一组：同题型多出几道（不超过当天上限），还不够再按从易到难带上后面的技能
    const byIt = (a, b) => (lv(S, a.id) - lv(S, b.id)) || lastSeen(peek(S, a.id)).localeCompare(lastSeen(peek(S, b.id)));
    const rd = skills.filter(s => ready(S, s.id)), tiers = [rd.slice().reverse()].concat(skills.filter(s => !rd.includes(s)).map(s => [s]));
    const queue = [], seg = it => (lv(S, it.id) === 0 ? 'new' : 'fluency');
    if (!opts.mistOnly) for (const tier of tiers) {
      if (queue.length >= n) break;
      const its = spreadOut(tier.map(s => s.items.filter(it => !outOf(S, it.id) && itemOn(S, it.id)).sort(byIt)));
      queue.push(...spreadOut(its.map(it => Array.from({length: REP[kindOf(it.id)]}, () => makeLive(S, it.id, r, day)).filter(Boolean).map(inst => ({inst, seg: seg(it)})))));
      for (let more = true; queue.length < n && more;) {
        more = false; const per = {}; queue.forEach(x => { per[x.inst.id] = (per[x.inst.id] || 0) + 1; });
        its.forEach(it => { if (queue.length >= n || !it.gen || (per[it.id] || 0) >= MAXPER[kindOf(it.id)] + FREE_EXTRA) return; const inst = makeLive(S, it.id, r, day); if (inst) { queue.push({inst, seg: 'fluency'}); more = true; } });
      }
    }
    let cur = null, count = 0;
    const pending = [], RT = retrier(S, {}, id => (asked[id] || 0) < MAXPER[kindOf(id)] + RETRY_EXTRA + (K.ITEM[id].gen ? FREE_EXTRA : 0));
    const onlyFun = !queue.length && !mist.length;   // 开练时这一组这一级就没有普通题（只有趣味题的地块）：趣味题不用先隔 5 道；普通题练完以后不算
    const FC = funChannel(S, day, {}, {r, group, mistOnly: !!opts.mistOnly, noGap: () => onlyFun, room: id => (asked[id] || 0) < MAXPER[kindOf(id)] + RETRY_EXTRA + FREE_EXTRA});   // 自由加练按组出、这一次另外封顶；复习这一组只管 90 秒
    const api = {
      demoTime(sec) { stat(S, day).sec += Math.max(0, Math.min(CARD_MAX_SEC, sec) - DEMO_SEC); },
      next() {
        if (pending.length) { cur = pending.shift(); return cur; }
        const rt = RT.due(count >= n); if (rt) { cur = rt; return cur; }
        let x = null;
        if (count < n) {   // 错题穿插：每 2 道别的题插 1 道；别的题出完了就接着出错题
          const fq = FC.pick();
          if (fq) { const dm = funDemo(S, fq); if (dm) { stat(S, day).sec += DEMO_SEC; pending.push(Object.assign({afterDemo: dm.skill, afterConcept: dm.concept}, fq)); cur = Object.assign({kind: 'demo'}, dm); return cur; } cur = fq; return cur; }
          if (since >= MIST_EVERY && mist.length) { x = pick(mist); if (x) since = 0; }
          if (!x) x = pick(queue) || pick(mist);
        }
        if (!x) { cur = RT.due(true); return cur; }        // 题出完了：收尾再来一次（见 retrier）
        const sid = K.ITEM[x.inst.id].skill;
        if (lv(S, x.inst.id) === 0 && !demoDone(S, sid) && !S.known[sid]) {
          const c0 = cardFor(S, daily(S, day), sid);
          if (c0 === false) { [queue, mist].forEach(l => { for (let i = l.length - 1; i >= 0; i--) if (K.ITEM[l[i].inst.id].skill === sid) l.splice(i, 1); }); return api.next(); }   // 今天讲解卡满 2 张：这个新技能今天不出
          stat(S, day).sec += DEMO_SEC;
          const c = c0 || undefined;
          pending.push(Object.assign({kind: 'q', afterDemo: sid, afterConcept: c}, x)); cur = {kind: 'demo', skill: sid, concept: c}; return cur;
        }
        cur = Object.assign({kind: 'q'}, x); return cur;
      },
      answer(res) {
        if (!cur || cur.kind !== 'q') return null;
        const x = cur; cur = null;
        if (!x.retry) count++;
        if (x.seg !== 'review' && !x.retry && !x.fun) since++;
        asked[x.inst.id] = (asked[x.inst.id] || 0) + 1;
        FC.answered(x, res);
        recent.push(K.ITEM[x.inst.id].skill); const again = x.fun ? false : RT.answered(x, res);
        const out = settle(S, x, asRetry(x, res), day); out.again = again;
        return out;
      },
    };
    return api;
  }

  // ---------- 首次摸底：每个技能组按难度排成一条链，先测最难的，再二分往下找；3 题全部秒答算会，错或慢一题提前结束这次 ----------
  const GROUPS = ['look', 'bond', 'place', 'cmp', 'line'];
  function placement(S, day, opts) {
    opts = opts || {};
    const r = opts.rnd || Math.random, Dy = daily(S, day);
    S.known = S.known || {};
    const st = S.placement = S.placement || {g: 0, lo: null, hi: null, best: -1, n: 0, sec: 0, first: true, probe: null};
    let cur = null;
    const chain = () => K.understand.filter(s => s.group === GROUPS[st.g]);
    function finishGroup() {
      const c = chain();
      for (let i = 0; i <= st.best; i++) S.known[c[i].id] = true;
      st.g++; st.lo = st.hi = null; st.best = -1; st.first = true; st.probe = null;
    }
    function nextProbe() {
      while (st.g < GROUPS.length) {
        const c = chain();
        if (st.lo === null) { st.lo = 0; st.hi = c.length - 1; st.first = true; }
        if (st.lo > st.hi) { finishGroup(); continue; }
        const m = st.first ? st.hi : (st.lo + st.hi) >> 1;
        st.first = false;
        // 3 题不放回抽：卡多的技能抽 3 张不同的卡；只有一个题型时同一题型出 3 次（每次数字不同）
        const items = c[m].items, bag = items.slice(), qs = [];
        for (let k = 0; k < PROBE; k++) {
          if (!bag.length) bag.push(...items);
          qs.push(K.make(bag.splice(Math.floor(r() * bag.length), 1)[0].id, r));
        }
        return {m, sid: c[m].id, qs, ans: []};
      }
      return null;
    }
    const done = () => { S.placedAt = Date.now(); delete S.placement; };
    return {
      next() {
        if (st.n >= PLACE_MAX_N || st.sec >= PLACE_MAX_SEC) { while (st.g < GROUPS.length) finishGroup(); done(); return null; }
        if (!st.probe || st.probe.ans.length >= st.probe.qs.length) st.probe = nextProbe();
        if (!st.probe) { done(); return null; }
        cur = {kind: 'q', inst: st.probe.qs[st.probe.ans.length], seg: 'place', skill: st.probe.sid};
        return cur;
      },
      answer(res) {
        if (!cur) return;
        const pr = st.probe, secs = res.secs || 0;
        st.n++; st.sec += secs; Dy.sec += secs; stat(S, day).sec += secs;   // 摸底时间计入当天 10 分钟
        pr.ans.push(!!res.ok && !!res.fast);
        const failed = !res.ok || !res.fast, full = pr.ans.length >= pr.qs.length;
        if (failed || full) {
          if (!failed) {                                   // 3 题全对：测过的格子点亮淡黄
            pr.qs.forEach(q => { const p = prog(S, q.id); if (p.lv === 0) bump(p, day); p.seen++; p.lastDay = day; });
            st.best = Math.max(st.best, pr.m); st.lo = pr.m + 1;
          } else st.hi = pr.m - 1;
          pr.ans.length = pr.qs.length;                    // 错一题就提前结束这次探测
          if (st.lo > st.hi) finishGroup();
        }
        cur = null;
      },
    };
  }

  return {qkey, demoDone, settle, noteThink, FTIME_N, BUDGET, NEW_SEC, BACKLOG, KEEP, REP, MAXPER, kindOf,
    chosen, funReady, autoLevel: S => { topMemo = null; return autoLevel(S); }, levelOn, itemOn, mistOn, groupEmpty, learnedOn, hardOn, activeItem,   // funReady：A 的地块卡片按同一个前置判断列趣味技能（A 11-09，经中控）
    adaptTrack, adaptState, updateAdapt,
    prog: (S, id) => { topMemo = null; return prog(S, id); }, peek, lv, learned, ready, record, isKnown, noteAnswer, noteInk, noteSay, habit, addMistake, dueMistakes, session, free, placement, trimStats, stat, gapNow,
    hasMore, addTime, inGroup, lastSeen, GROUPS, FAST_OUT, MIST_DAY, spent, spentCount, outOf, addFast, sweep, groupOut, allOut,
    review: (S, day, group, opts) => free(S, day, group, Object.assign({mistOnly: true}, opts))};
});
