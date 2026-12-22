// เกมหมาป่า: เซิร์ฟเวอร์ห้องออนไลน์ ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
// ห้องอยู่ในหน่วยความจำ ถ้าเซิร์ฟเวอร์รีสตาร์ต ห้องที่เล่นค้างจะหาย
const http = require('http'), fs = require('fs'), path = require('path'), { randomBytes, randomInt } = require('crypto');

const MIN = 5, MAX = 18;
const POLL_MS = +process.env.POLL_MS || 20000;   // ถือคำขอไว้รอข่าวได้นานเท่านี้
const OFFLINE_MS = +process.env.OFFLINE_MS || 45000;
const SPEED = +process.env.SPEED || 1;           // ใช้ตอนทดสอบ เร่งนาฬิกาทั้งเกม
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map();

// team: v ชาวบ้าน, w หมาป่า, n ฝ่ายตัวเอง · val: น้ำหนักสมดุล (บวกช่วยชาวบ้าน ลบช่วยหมาป่า)
const ROLES = {
  wolf: { n: 'หมาป่า', team: 'w', val: -6, d: 'ทุกคืนลืมตาพร้อมพวกเดียวกัน แล้วเลือกเหยื่อหนึ่งคน' },
  alpha: { n: 'จ่าฝูง', team: 'w', val: -9, d: 'เป็นหมาป่า และเปลี่ยนเหยื่อให้กลายเป็นหมาป่าแทนการฆ่าได้หนึ่งครั้ง' },
  cub: { n: 'ลูกหมาป่า', team: 'w', val: -8, d: 'เป็นหมาป่า ถ้าตาย คืนถัดไปฝูงได้ฆ่าสองคน' },
  minion: { n: 'สมุนหมาป่า', team: 'w', val: -6, d: 'รู้ว่าใครเป็นหมาป่า ชนะพร้อมหมาป่า แต่ผู้หยั่งรู้ส่องไม่เจอ' },
  sorc: { n: 'แม่มดดำ', team: 'w', val: -3, need: 'seer', d: 'อยู่ฝ่ายหมาป่า ทุกคืนส่องหนึ่งคนเพื่อตามหาผู้หยั่งรู้' },
  vil: { n: 'ชาวบ้าน', team: 'v', val: 1, d: 'ไม่มีพลังพิเศษ มีแต่ปากกับสายตา จับหมาป่าให้ได้' },
  seer: { n: 'ผู้หยั่งรู้', team: 'v', val: 7, d: 'ทุกคืนส่องหนึ่งคน ว่าเป็นหมาป่าหรือไม่' },
  appr: { n: 'ศิษย์ผู้หยั่งรู้', team: 'v', val: 4, need: 'seer', d: 'รับช่วงส่องแทนเมื่อผู้หยั่งรู้ตาย' },
  guard: { n: 'บอดี้การ์ด', team: 'v', val: 3, d: 'ทุกคืนคุ้มกันหนึ่งคน ห้ามซ้ำคนเดิมสองคืนติด' },
  witch: { n: 'แม่มด', team: 'v', val: 4, d: 'รู้ว่าหมาป่าเลือกใคร มียาแก้กับยาพิษอย่างละหนึ่งครั้ง ใช้ได้คืนละขวด' },
  hunter: { n: 'นายพราน', team: 'v', val: 3, d: 'ตายเมื่อไร ยิงคนอื่นตายตามได้หนึ่งคน' },
  aura: { n: 'ผู้เห็นออร่า', team: 'v', val: 3, d: 'ทุกคืนส่องหนึ่งคน ว่ามีบทพิเศษหรือเป็นแค่ชาวบ้านกับหมาป่าธรรมดา' },
  medium: { n: 'คนทรง', team: 'v', val: 3, d: 'ทุกคืนถามวิญญาณคนตายหนึ่งคน ว่าตอนมีชีวิตเป็นบทอะไร' },
  mason: { n: 'พี่น้องร่วมสาบาน', team: 'v', val: 4, size: 2, d: 'มีสองคน คืนแรกลืมตามาเจอกัน รู้ว่าอีกฝ่ายไว้ใจได้' },
  cupid: { n: 'กามเทพ', team: 'v', val: -3, d: 'คืนแรกเลือกคู่รักสองคน ถ้าคนหนึ่งตายอีกคนตายตาม คู่รักต่างฝ่ายชนะด้วยกันถ้าเหลือแค่สองคน' },
  prince: { n: 'เจ้าชาย', team: 'v', val: 3, d: 'ถูกโหวตประหารครั้งแรกจะรอด แต่ทุกคนจะรู้ว่าเป็นเจ้าชาย' },
  mayor: { n: 'ผู้ใหญ่บ้าน', team: 'v', val: 2, d: 'เสียงโหวตนับเป็นสองเสียง' },
  elder: { n: 'ผู้เฒ่าหนังเหนียว', team: 'v', val: 3, d: 'รอดจากหมาป่าได้หนึ่งครั้ง' },
  sick: { n: 'คนป่วย', team: 'v', val: 3, d: 'ถ้าหมาป่ากินเข้าไป คืนถัดไปฝูงจะป่วยจนล่าไม่ได้' },
  spell: { n: 'นักสะกดปาก', team: 'v', val: 1, d: 'ทุกคืนเลือกหนึ่งคน วันถัดไปคนนั้นห้ามพูด' },
  girl: { n: 'เด็กหญิงขี้สงสัย', team: 'v', val: 2, d: 'แอบหรี่ตาดูตอนหมาป่าลืมตาได้ แต่อย่าให้โดนจับได้' },
  lycan: { n: 'คนหน้าหมา', team: 'v', val: -1, d: 'เป็นชาวบ้าน แต่ผู้หยั่งรู้ส่องแล้วเห็นเป็นหมาป่า' },
  cursed: { n: 'ผู้ต้องสาป', team: 'v', val: -3, d: 'เป็นชาวบ้าน แต่ถ้าหมาป่ากัด จะกลายเป็นหมาป่าแทนที่จะตาย' },
  drunk: { n: 'คนเมา', team: 'n', val: -2, d: 'ชนะคนเดียวทันทีถ้าโดนโหวตประหาร' },
  killer: { n: 'ฆาตกรต่อเนื่อง', team: 'n', val: -5, d: 'ทุกคืนฆ่าหนึ่งคนตามลำพัง ชนะเมื่อเหลือตัวเองกับอีกไม่เกินหนึ่งคน' },
  cult: { n: 'เจ้าลัทธิ', team: 'n', val: 1, d: 'ทุกคืนดึงหนึ่งคนเข้าลัทธิ ชนะเมื่อทุกคนที่รอดอยู่ในลัทธิหมด' }
};
const PICKABLE = Object.keys(ROLES).filter(r => r !== 'wolf' && r !== 'vil');
const isWolf = r => r === 'wolf' || r === 'alpha' || r === 'cub';
const size = r => ROLES[r].size || 1;
// ลำดับการเรียกตอนกลางคืน first: เฉพาะคืนแรก
const CALLS = [
  ['cupid', 'กามเทพ', 'เลือกคู่รักสองคน', 1], ['lovers', 'คู่รัก', 'มองหน้ากันไว้ให้ดี', 1], ['mason', 'พี่น้องร่วมสาบาน', 'มองหน้ากันไว้ให้ดี', 1], ['minion', 'สมุนหมาป่า', 'ดูในมือถือว่าใครคือหมาป่า', 1],
  ['wolf', 'หมาป่า', 'เลือกคนที่จะฆ่า'], ['seer', 'ผู้หยั่งรู้', 'เลือกคนที่จะส่อง'], ['appr', 'ศิษย์ผู้หยั่งรู้', 'ดูมือถือของคุณ'], ['guard', 'บอดี้การ์ด', 'เลือกคนที่จะคุ้มกัน'],
  ['witch', 'แม่มด', 'เลือกว่าจะใช้ยาหรือไม่'], ['aura', 'ผู้เห็นออร่า', 'เลือกคนที่จะส่อง'], ['medium', 'คนทรง', 'เลือกวิญญาณที่จะถาม'], ['sorc', 'แม่มดดำ', 'ตามหาผู้หยั่งรู้'],
  ['killer', 'ฆาตกรต่อเนื่อง', 'เลือกคนที่จะฆ่า'], ['cult', 'เจ้าลัทธิ', 'เลือกคนเข้าลัทธิ'], ['spell', 'นักสะกดปาก', 'เลือกคนที่จะห้ามพูด']
];

class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- ตั้งค่าและสมดุล ----------
const TIMES = { talk: [30, 900, 30], vote: [10, 180, 10], defend: [10, 180, 10], confirm: [10, 120, 10], night: [10, 90, 5] };
const chosen = c => PICKABLE.filter(r => c.on[r]);
function problem(n, c) {
  const on = chosen(c), wolves = c.w + on.filter(isWolf).length, used = c.w + on.reduce((a, r) => a + size(r), 0);
  if (n < MIN) return `รออีก ${MIN - n} คน ถึงจะเริ่มได้`;
  if (wolves < 1) return 'ต้องมีหมาป่าอย่างน้อยหนึ่งตัว';
  if (wolves * 2 >= n - 1) return 'หมาป่าเยอะเกินไปสำหรับจำนวนคน';
  if (used > n) return `บทเกินจำนวนคนอยู่ ${used - n} ที่ ปิดบางบทก่อน`;
  for (const r of on) if (ROLES[r].need && !c.on[ROLES[r].need]) return `${ROLES[r].n}ต้องมี${ROLES[ROLES[r].need].n}ในเกมด้วย`;
  return '';
}
function score(n, c) { const on = chosen(c), used = c.w + on.reduce((a, r) => a + size(r), 0); return on.reduce((a, r) => a + ROLES[r].val, c.w * ROLES.wolf.val) + Math.max(0, n - used); }
const FAIR = 5;
function preset(room) {
  const n = room.players.length, c = room.cfg; if (c.custom) return;
  c.w = n < 7 ? 1 : n < 11 ? 2 : n < 16 ? 3 : 4; c.on = {};
  for (const [r, ok] of [['seer', 1], ['guard', n > 5], ['cursed', n === 6 || n > 8], ['hunter', n > 7], ['drunk', n > 9], ['witch', n > 10], ['elder', n > 13], ['mayor', n > 15]]) if (ok) c.on[r] = true;
}
// ปรับทีละอย่างจนสูสี เลือกการเปลี่ยนที่ช่วยได้มากสุดก่อน และแตะจำนวนหมาป่าก่อนแตะบทที่หัวหน้าวงเลือก
function balance(room) {
  const n = room.players.length, c = room.cfg, did = [], touched = new Set();
  for (let i = 0; i < 16 && (problem(n, c) || Math.abs(score(n, c)) > FAIR); i++) {
    const tries = [];
    for (const d of [-1, 1]) if (c.w + d >= 0 && c.w + d <= 6 && !touched.has('w' + -d)) tries.push([0, { ...c, w: c.w + d }, d > 0 ? 'เพิ่มหมาป่า 1 ตัว' : 'ลดหมาป่า 1 ตัว', 'w' + d]);
    for (const r of PICKABLE) if (!touched.has(r)) tries.push([c.on[r] ? 2 : 1, { ...c, on: { ...c.on, [r]: !c.on[r] } }, (c.on[r] ? 'เอาออก: ' : 'เพิ่ม: ') + ROLES[r].n, r]);
    const cost = x => { const e = problem(n, x); return (x.w + chosen(x).filter(isWolf).length < 1 ? 1000 : 0) + (e ? 100 + Math.max(0, x.w + chosen(x).reduce((a, r) => a + size(r), 0) - n) * 10 : 0) + Math.max(0, Math.abs(score(n, x)) - FAIR); };
    tries.sort((a, b) => cost(a[1]) - cost(b[1]) || a[0] - b[0] || Math.abs(score(n, a[1])) - Math.abs(score(n, b[1])));
    const best = tries[0]; if (cost(best[1]) >= cost(c)) break;
    c.w = best[1].w; c.on = best[1].on; did.push(best[2]); touched.add(best[3]);
  }
  c.custom = true; return did;
}

// ---------- ห้อง ----------
function createRoom() {
  if (rooms.size >= 1000) throw new Bad('ตอนนี้ห้องเต็ม ลองใหม่อีกที', 503);
  let code; do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
  const room = { code, players: [], nextId: 1, host: null, cfg: { w: 1, on: {}, custom: false, t: { talk: 180, vote: 30, defend: 30, confirm: 20, night: 30 } }, phase: 'lobby', g: null, v: 1, say: { n: 0, t: '' }, waiters: new Set(), touched: Date.now(), timer: null, fn: null, endAt: 0, paused: null, botTimer: null, test: { role: '', peek: false } };
  rooms.set(code, room); return room;
}
function cleanName(s) {
  s = [...String(s ?? '').replace(/[\p{C}<>]/gu, '').trim().replace(/\s+/g, ' ')].slice(0, 16).join('').trim();
  if (!s) throw new Bad('ตั้งชื่อก่อน');
  return s;
}
const newToken = () => randomBytes(18).toString('base64url');
const online = p => p.bot || Date.now() - p.seen < OFFLINE_MS;
function addPlayer(room, raw) {
  const name = cleanName(raw), same = room.players.find(p => p.name === name && !p.gone);
  if (same) { // เครื่องดับหรือเปิดเบราว์เซอร์ใหม่ พิมพ์ชื่อเดิมเพื่อกลับเข้าที่เดิม
    if (online(same)) throw new Bad('ชื่อนี้มีคนใช้อยู่ ตั้งให้ต่างกันหน่อย');
    same.token = newToken(); same.seen = Date.now(); return same;
  }
  if (room.phase !== 'lobby') throw new Bad('ห้องนี้เริ่มเล่นไปแล้ว รอตาหน้า หรือถ้าหลุดออกมา ให้ใส่ชื่อเดิม');
  if (room.players.length >= MAX) throw new Bad(`ห้องเต็มแล้ว (${MAX} คน)`);
  const p = { id: room.nextId++, token: newToken(), name, role: null, alive: true, seen: Date.now() };
  room.players.push(p); if (!room.host) room.host = p.id;
  preset(room); return p;
}

// ---------- บอทสำหรับทดสอบ ----------
const BOTS = ['สมชาย', 'ป้าแจ๋ว', 'ลุงดำ', 'น้องมิ้นต์', 'เฮียโต', 'เจ๊หมวย', 'พี่เบิร์ด', 'ตาหวัง', 'น้องฟ้า', 'ช่างเอก', 'ครูนก', 'หมวดเก่ง', 'ยายศรี', 'เสี่ยกบ', 'น้าต้อย', 'หนุ่ม', 'แพรว'];
const humans = room => room.players.filter(p => !p.bot && !p.gone);
const solo = room => humans(room).length === 1 && room.players.some(p => p.bot); // ตัวช่วยเทสใช้ได้เฉพาะตอนไม่มีคนจริงคนอื่นอยู่ด้วย
function addBot(room) {
  if (room.players.length >= MAX) throw new Bad(`ห้องเต็มแล้ว (${MAX} คน)`);
  const name = BOTS.map(n => 'บอท' + n).find(n => !room.players.some(p => p.name === n)); if (!name) throw new Bad('เพิ่มบอทอีกไม่ได้แล้ว');
  room.players.push({ id: room.nextId++, token: newToken(), name, role: null, alive: true, seen: 0, bot: true }); preset(room);
}
const pickOne = a => a[randomInt(a.length)], chance = n => randomInt(100) < n;
// บอทตัวถัดไปที่ต้องกดอะไรสักอย่าง คืน [บอท, คำสั่ง, ข้อมูล]
function botMove(room) {
  const g = room.g, ph = room.phase; if (!g) return null;
  const bots = room.players.filter(p => p.bot && !p.gone), live = bots.filter(p => p.alive);
  if (ph === 'role') { const p = bots.find(x => !g.ready.has(x.id)); return p && [p, 'ready', {}]; }
  if (ph === 'hunt') { const p = by(room, g.hunter); return p?.bot ? [p, 'shoot', { v: pickOne(living(room)).id }] : null; }
  if (ph === 'vote') {
    const todo = live.filter(x => g.vote[x.id] === undefined); if (!todo.length) return null;
    const p = pickOne(todo);
    const ok = living(room).filter(x => x !== p && !(isWolf(p.role) && isWolf(x.role)) && p.saw?.[x.id] !== false).map(x => x.id);
    const known = ok.find(id => p.saw?.[id]), t = new Map(); for (const v of Object.values(g.vote)) if (ok.includes(v)) t.set(v, (t.get(v) || 0) + 1);
    const lead = [...t].sort((a, b) => b[1] - a[1])[0]?.[0];
    return [p, 'vote', { v: known ?? (chance(12) || !ok.length ? 'skip' : lead && chance(65) ? lead : pickOne(ok)), day: g.day }];
  }
  if (ph === 'confirm') {
    const p = live.find(x => x.id !== g.accused && g.vote[x.id] === undefined); if (!p) return null;
    const saw = p.saw?.[g.accused], pal = isWolf(p.role) && isWolf(by(room, g.accused).role);
    return [p, 'confirm', { v: saw === true ? 'yes' : saw === false || pal ? 'no' : chance(62) ? 'yes' : 'no', day: g.day }];
  }
  if (ph === 'night' && g.step && !g.step.sleep) {
    const all = actors(room), lead = all.find(x => !x.bot && g.act[x.id]?.v) || all.find(x => g.act[x.id]?.v);
    for (const p of all.filter(x => x.bot)) {
      const a = g.act[p.id], step = g.step.id, j = job(room, p);
      if (g.step.k === 'wolf' && a?.v && lead && !same(a.v, g.act[lead.id].v)) return [p, 'act', { step, v: g.act[lead.id].v }];
      if (a?.done) continue;
      if (j.look || a?.result) return [p, 'ack', { step }];
      if (g.step.k === 'wolf' && lead) return [p, 'act', { step, v: g.act[lead.id].v, conv: chance(30) }];
      if (j.x) { if (j.x.some(([x]) => x === 'heal') && chance(55)) return [p, 'act', { step, x: 'heal' }]; if (!j.o.length || !chance(20)) return [p, 'act', { step, x: 'none' }]; }
      const fresh = p.saw ? j.o.filter(id => p.saw[id] === undefined) : j.o;
      return [p, 'act', { step, v: shuffle(fresh.length >= j.n ? fresh : j.o).slice(0, j.n), conv: chance(30) }];
    }
  }
  return null;
}
function wakeBots(room) { try { botClock(room); } catch (e) { console.error(e); } } // บอทพังต้องไม่ทำให้เซิร์ฟเวอร์ล้ม
function botClock(room) {
  if (room.botTimer || room.paused !== null || !botMove(room)) return;
  const left = Math.max(0, room.endAt - Date.now()), n = room.players.filter(p => p.bot).length;
  const wait = Math.min(room.phase === 'night' ? sec(2.5 + randomInt(25) / 10) : sec(0.4 + randomInt(10) / 10), left / (n + 2));
  room.botTimer = setTimeout(() => {
    room.botTimer = null; if (rooms.get(room.code) !== room || room.paused !== null) return;
    const m = botMove(room); if (!m) return;
    try { action(room, ...m); } catch (e) { if (!(e instanceof Bad)) console.error(e); }
    bump(room);
  }, wait);
}

// ---------- นาฬิกาและเสียงพากย์ ----------
function arm(room, ms, fn) {
  clearTimeout(room.timer); room.fn = fn; room.paused = null; room.endAt = Date.now() + ms;
  room.timer = setTimeout(() => { try { fn(room); } catch (e) { console.error(e); } bump(room); }, ms);
}
const sec = s => s * 1000 / SPEED;
function disarm(room) { clearTimeout(room.timer); room.timer = null; room.fn = null; room.paused = null; }
function phase(room, name, seconds, fn, say, fx) { room.phase = name; if (say) speak(room, say, fx); arm(room, sec(seconds), fn); }
// fx: เสียงประกอบที่เล่นก่อนพากย์ (howl หมาหอน, cock ไก่ขัน)
function speak(room, t, fx) { room.say = { n: room.say.n + 1, t, fx }; }

// ---------- เกม ----------
const by = (room, id) => room.players.find(p => p.id === id);
const nm = (room, id) => by(room, id).name;
const living = room => room.players.filter(p => p.alive);
function startGame(room) {
  const n = room.players.length, c = room.cfg, e = problem(n, c); if (e) throw new Bad(e);
  const deck = Array(c.w).fill('wolf'); for (const r of chosen(c)) for (let i = 0; i < size(r); i++) deck.push(r);
  while (deck.length < n) deck.push('vil');
  const d = shuffle(deck), want = room.test.role, hi = room.players.findIndex(p => p.id === room.host), at = d.indexOf(want);
  if (solo(room) && at >= 0) [d[hi], d[at]] = [d[at], d[hi]];
  room.players.forEach((p, i) => { Object.assign(p, { role: d[i], first: d[i], alive: true, notes: [], armor: d[i] === 'elder', notice: '', known: false, saw: null }); });
  room.g = { day: 1, night: 0, deck: new Set(deck), ready: new Set(), vote: {}, act: {}, pick: {}, lovers: [], cult: new Set(), heal: true, poison: true, conv: true, prince: true, double: false, sick: false, lastGuard: null, lastHush: null, hush: null, hunters: [], log: [], win: null, step: null };
  phase(room, 'role', 30, startDay, 'แจกบทแล้ว ดูบทของตัวเองในมือถือ อย่าให้ใครเห็น');
}
function startDay(room) { phase(room, 'day', room.cfg.t.talk, startVote, room.g.day === 1 ? 'เริ่มวันที่ 1 พูดคุยกันได้เลย' : `เริ่มพูดคุยของวันที่ ${room.g.day}`); }
function startVote(room) { room.g.vote = {}; phase(room, 'vote', room.cfg.t.vote, countVote, 'หมดเวลาพูดคุย เปิดโหวต เลือกคนที่สงสัยในมือถือ'); }
const weight = p => p.role === 'mayor' ? 2 : 1;
function countVote(room) {
  const g = room.g, t = new Map(), rows = [];
  for (const p of living(room)) { const v = g.vote[p.id] ?? 'skip'; rows.push([p.id, v]); t.set(v, (t.get(v) || 0) + weight(p)); }
  const need = Math.floor(living(room).length / 2) + 1, [who, max] = [...t].filter(([v]) => v !== 'skip').sort((a, b) => b[1] - a[1])[0] || [null, 0];
  const tie = [...t].filter(([v, c]) => v !== 'skip' && c === max).length > 1;
  g.count = { rows, sum: [...t], need }; g.accused = max >= need && !tie ? who : null;
  if (g.accused !== null) phase(room, 'count', 7, startDefend, `${nm(room, who)} ได้คะแนนเกินครึ่ง`);
  else { g.log.push(`วันที่ ${g.day}: ไม่มีใครได้คะแนนเกินครึ่ง`); phase(room, 'count', 9, proceedNight, 'ไม่มีใครได้คะแนนเกินครึ่ง วันนี้ไม่มีการประหาร'); }
}
function proceedNight(room) { room.g.then = 'night'; proceed(room); }
function startDefend(room) { phase(room, 'defend', room.cfg.t.defend, startConfirm, `${nm(room, room.g.accused)} แก้ต่างได้เลย`); }
function startConfirm(room) { room.g.vote = {}; phase(room, 'confirm', room.cfg.t.confirm, judge, `โหวตยืนยัน จะประหาร หรือปล่อย ${nm(room, room.g.accused)}`); }
function judge(room) {
  const g = room.g, a = by(room, g.accused), rows = living(room).filter(p => p !== a && g.vote[p.id] !== undefined).map(p => [p.id, g.vote[p.id]]);
  const sum = k => rows.filter(([, v]) => v === k).reduce((x, [id]) => x + weight(by(room, id)), 0), yes = sum('yes'), no = sum('no');
  g.verdict = { who: a.id, yes, no, rows, out: yes > no ? 'dead' : 'free' };
  if (yes > no && a.role === 'prince' && g.prince) { g.prince = false; g.verdict.out = 'prince'; a.known = 'prince'; }
  if (g.verdict.out === 'dead') { g.log.push(`วันที่ ${g.day}: ${a.name} ถูกประหาร ${yes} ต่อ ${no}`); if (a.role === 'drunk') g.win = 'drunk'; g.verdict.also = kill(room, [a.id]).filter(x => x !== a.id); }
  else g.log.push(`วันที่ ${g.day}: ${a.name} ${g.verdict.out === 'prince' ? 'เปิดตัวเป็นเจ้าชายและรอด' : 'ถูกปล่อยตัว'} ${yes} ต่อ ${no}`);
  g.then = 'night';
  phase(room, 'verdict', 9, proceed, { dead: `${a.name} ถูกประหาร`, free: `${a.name} รอดจากการประหาร`, prince: `${a.name} คือเจ้าชาย และไม่ถูกประหาร` }[g.verdict.out]);
}
function kill(room, ids) { // คืนรายชื่อคนที่ตายจริง รวมคู่รักที่ตายตาม
  const g = room.g, out = [], q = [...ids];
  while (q.length) {
    const p = by(room, q.shift()); if (!p || !p.alive) continue;
    p.alive = false; out.push(p.id);
    if (p.role === 'hunter' && !p.gone) g.hunters.push(p.id);
    if (p.role === 'cub') g.double = true;
    if (g.lovers.includes(p.id)) { const o = g.lovers.find(x => x !== p.id); if (by(room, o)?.alive) { g.log.push(`${nm(room, o)} ตรอมใจตายตาม ${p.name}`); q.push(o); } }
  }
  return out;
}
const team = p => ROLES[p.role].team;
function winner(room) {
  const g = room.g, a = living(room), w = a.filter(p => isWolf(p.role)).length;
  if (!a.length) return 'none';
  if (a.length === 2 && a.every(p => g.lovers.includes(p.id)) && team(a[0]) !== team(a[1])) return 'lovers';
  if (a.some(p => p.role === 'cult') && a.every(p => p.role === 'cult' || g.cult.has(p.id))) return 'cult';
  if (a.some(p => p.role === 'killer')) return a.length <= 2 ? 'killer' : null;
  return !w ? 'village' : w >= a.length - w ? 'wolf' : null;
}
function finish(room) { disarm(room); room.phase = 'end'; speak(room, 'จบเกม ' + { wolf: 'หมาป่าชนะ', village: 'ชาวบ้านชนะ', drunk: 'คนเมาชนะ', lovers: 'คู่รักชนะ', cult: 'เจ้าลัทธิชนะ', killer: 'ฆาตกรต่อเนื่องชนะ', none: 'ไม่มีใครรอด' }[room.g.win]); }
function proceed(room) {
  const g = room.g; if (g.win) return finish(room);
  while (g.hunters.length) {
    const h = by(room, g.hunters.shift()); if (!h || h.gone || !living(room).length) continue;
    g.hunter = h.id; h.known = 'hunter'; return phase(room, 'hunt', 25, r => { g.log.push(`${h.name} (นายพราน) ไม่ได้ยิงใคร`); proceed(r); }, `${h.name} คือนายพราน เลือกคนที่จะยิง`);
  }
  g.win = winner(room); if (g.win) return finish(room);
  if (g.then === 'day') startDay(room); else startNight(room);
}

// ---------- กลางคืน ----------
function startNight(room) {
  const g = room.g; g.night++; g.pick = {}; g.bite = []; g.useConv = false; g.hush = null; g.step = null;
  g.todo = CALLS.filter(([k, , , first]) => (k === 'lovers' ? g.deck.has('cupid') : k === 'wolf' ? true : g.deck.has(k)) && (!first || g.night === 1));
  phase(room, 'night', 10, nextStep, 'เข้าสู่เวลากลางคืน ทุกคนหลับตา', 'howl');
}
function nextStep(room) {
  const g = room.g, c = g.todo.shift(); if (!c) return dawn(room);
  g.act = {}; g.stepNo = (g.stepNo || 0) + 1; g.step = { id: g.stepNo, k: c[0], name: c[1], since: Date.now() };
  speak(room, `${c[1]} ลืมตา ${c[2]}`);
  // ไม่มีใครเหลือในบทนี้ก็เรียกเหมือนเดิม แล้วรอแบบสุ่มให้คนอื่นจับไม่ได้
  const look = ['lovers', 'mason', 'minion'].includes(c[0]);
  arm(room, sec(actors(room).length ? 4 + (look ? 10 : room.cfg.t.night) : 8 + randomInt(look ? 5 : 11)), endStep);
}
function actors(room) {
  const g = room.g, k = g.step?.k; if (!k || g.step.sleep) return [];
  return living(room).filter(p => k === 'wolf' ? isWolf(p.role) : k === 'lovers' ? g.lovers.includes(p.id) : p.role === k);
}
const seerGone = room => !living(room).some(p => p.role === 'seer');
function job(room, p) {
  const g = room.g, k = g.step.k, all = living(room).map(x => x.id), others = all.filter(x => x !== p.id), look = info => ({ look: true, info });
  switch (k) {
    case 'cupid': return { t: 'เลือกคู่รักสองคน', o: all, n: 2 };
    case 'lovers': return look(`คู่รักของคุณคือ ${g.lovers.filter(x => x !== p.id).map(x => nm(room, x)).join('')} ถ้าคนหนึ่งตาย อีกคนตายตาม`);
    case 'mason': { const o = room.players.filter(x => x.role === 'mason' && x !== p).map(x => x.name); return look(`พี่น้องของคุณคือ ${o.join(', ')}`); }
    case 'minion': return look(`หมาป่าคือ ${room.players.filter(x => isWolf(x.role)).map(x => x.name).join(', ')}`);
    case 'wolf': {
      if (g.sick) return look('ฝูงป่วยจากเหยื่อคืนก่อน คืนนี้ล่าไม่ได้');
      const o = others.filter(x => !isWolf(by(room, x).role)); return { t: g.double ? 'ลูกหมาป่าตาย คืนนี้ฆ่าได้สองคน' : 'เลือกคนที่จะฆ่า', o, n: Math.min(g.double ? 2 : 1, o.length), conv: p.role === 'alpha' && g.conv };
    }
    case 'appr': if (!seerGone(room)) return look('ผู้หยั่งรู้ยังอยู่ คืนนี้คุณยังไม่ต้องทำอะไร'); // falls through
    case 'seer': return { t: 'เลือกคนที่จะส่อง', o: others, n: 1 };
    case 'guard': return { t: 'เลือกคนที่จะคุ้มกัน', o: all.filter(x => x !== g.lastGuard), n: 1 };
    case 'witch': {
      if (!g.heal && !g.poison) return look('คุณใช้ยาหมดแล้ว');
      const hit = g.bite.map(x => nm(room, x)).join(', ');
      return { t: g.poison ? 'เลือกหนึ่งอย่าง หรือกดชื่อเพื่อวางยาพิษ' : 'จะใช้ยาแก้ไหม', info: g.heal ? (hit ? `หมาป่าเลือก ${hit}` : 'คืนนี้หมาป่าไม่ได้เลือกใคร') : '', o: g.poison ? others : [], n: 1, x: [['none', 'ไม่ใช้ยา'], ...(g.heal && hit ? [['heal', `ช่วย ${hit}`]] : [])] };
    }
    case 'aura': return { t: 'เลือกคนที่จะส่องออร่า', o: others, n: 1 };
    case 'medium': { const o = room.players.filter(x => !x.alive).map(x => x.id); return o.length ? { t: 'เลือกวิญญาณที่จะถาม', o, n: 1 } : look('ยังไม่มีวิญญาณให้ถาม'); }
    case 'sorc': return { t: 'ใครคือผู้หยั่งรู้', o: others, n: 1 };
    case 'killer': return { t: 'เลือกคนที่จะฆ่า', o: others, n: 1 };
    case 'cult': { const o = others.filter(x => !g.cult.has(x)); return o.length ? { t: 'เลือกคนเข้าลัทธิ', o, n: 1 } : look('ทุกคนอยู่ในลัทธิแล้ว'); }
    case 'spell': return { t: 'เลือกคนที่จะห้ามพูดพรุ่งนี้', o: all.filter(x => x !== g.lastHush), n: 1 };
  }
}
function reveal(room, k, id) {
  const p = by(room, id), r = p.role;
  if (k === 'seer' || k === 'appr') return isWolf(r) || r === 'lycan' ? `${p.name} เป็นหมาป่า` : `${p.name} ไม่ใช่หมาป่า`;
  if (k === 'aura') return r === 'vil' || r === 'wolf' ? `${p.name} ไม่มีบทพิเศษ` : `${p.name} มีบทพิเศษ`;
  if (k === 'medium') return `${p.name} เคยเป็น${ROLES[r].n}`;
  if (k === 'sorc') return r === 'seer' || (r === 'appr' && seerGone(room)) ? `${p.name} คือผู้หยั่งรู้` : `${p.name} ไม่ใช่ผู้หยั่งรู้`;
  return '';
}
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
function checkStep(room) { // ทุกคนในบทนี้เลือกเสร็จแล้ว ไปต่อโดยไม่รอหมดเวลา
  const g = room.g; if (room.phase !== 'night' || !g.step || g.step.sleep) return;
  const a = actors(room); if (!a.length || !a.every(p => g.act[p.id]?.done)) return;
  if (g.step.k === 'wolf') { const v = a.map(p => g.act[p.id].v || []); if (!v.every(x => same(x, v[0]))) return; }
  // รอให้เสียงพากย์พูดจบก่อน ถ้าหยุดเวลาอยู่ค่อยไปต่อหลังเล่นต่อ
  const wait = Math.max(sec(1), sec(5) - (Date.now() - g.step.since));
  if (room.paused !== null) { room.paused = wait; room.fn = endStep; } else arm(room, wait, endStep);
}
function endStep(room) {
  const g = room.g, k = g.step.k, acts = actors(room).map(p => g.act[p.id]).filter(a => a?.v || a?.x);
  if (k === 'wolf') {
    const t = new Map(); for (const a of acts) for (const v of a.v) t.set(v, (t.get(v) || 0) + 1);
    g.bite = g.sick ? [] : shuffle([...t]).sort((a, b) => b[1] - a[1]).slice(0, g.double ? 2 : 1).map(([v]) => v);
    g.useConv = g.conv && acts.some(a => a.conv); g.sick = false; g.double = false;
  } else if (k === 'cupid') { if (acts[0]) { g.lovers = acts[0].v; g.log.push(`กามเทพจับคู่ ${g.lovers.map(x => nm(room, x)).join(' กับ ')}`); } }
  else if (acts[0]) g.pick[k] = acts[0].x || acts[0].v[0];
  g.step.sleep = true; speak(room, `${g.step.name} หลับตา`);
  arm(room, sec(4), nextStep);
}
function dawn(room) {
  const g = room.g, k = g.pick, dead = [], L = [], N = id => nm(room, id); let saved = false;
  const turn = (p, why) => { p.role = 'wolf'; p.notice = 'เมื่อคืนคุณถูกกัด ตอนนี้คุณเป็นหมาป่าแล้ว'; L.push(`${p.name} ${why}`); };
  for (const id of g.bite) {
    const p = by(room, id); if (!p.alive) continue; L.push(`หมาป่าเลือก ${p.name}`);
    if (k.guard === id) { saved = true; L.push('บอดี้การ์ดกันไว้ได้'); }
    else if (k.witch === 'heal') { saved = true; L.push('แม่มดช่วยไว้ได้'); }
    else if (p.role === 'cursed') turn(p, 'กลายเป็นหมาป่าเพราะคำสาป');
    else if (g.useConv) { g.useConv = false; g.conv = false; turn(p, 'ถูกจ่าฝูงเปลี่ยนเป็นหมาป่า'); }
    else if (p.armor) { p.armor = false; saved = true; L.push('แต่หนังเหนียวเลยรอด'); }
    else { dead.push(id); if (p.role === 'sick') g.sick = true; }
  }
  if (k.killer !== undefined && by(room, k.killer).alive) { L.push(`ฆาตกรเลือก ${N(k.killer)}`); if (k.guard === k.killer) { saved = true; L.push('บอดี้การ์ดกันไว้ได้'); } else dead.push(k.killer); }
  if (k.witch === 'heal') g.heal = false; else if (typeof k.witch === 'number') { g.poison = false; dead.push(k.witch); L.push(`แม่มดวางยา ${N(k.witch)}`); }
  if (k.cult !== undefined) { g.cult.add(k.cult); L.push(`${N(k.cult)} เข้าลัทธิ`); }
  g.lastGuard = k.guard ?? null; g.log.push(`คืนที่ ${g.night}: ${L.join(', ') || 'ไม่มีอะไรเกิดขึ้น'}`);
  g.dead = kill(room, dead); g.saved = saved; g.lastHush = k.spell ?? null; g.hush = k.spell !== undefined && by(room, k.spell).alive ? k.spell : null;
  if (g.hush !== null) g.log.push(`${N(g.hush)} ถูกห้ามพูด`);
  g.step = null; g.day++; g.then = 'day';
  phase(room, 'morning', 17, proceed, `เช้าแล้ว ทุกคนลืมตา ${g.dead.length ? 'เมื่อคืน ' + g.dead.map(N).join(' และ ') + ' เสียชีวิต' : 'เมื่อคืนไม่มีใครเสียชีวิต'}`, 'cock');
}

function removePlayer(room, p) {
  if (room.phase === 'lobby') { room.players = room.players.filter(x => x !== p); preset(room); }
  else {
    const g = room.g, was = p.alive; p.gone = true; p.token = newToken();
    if (was && room.phase !== 'end') {
      g.log.push(`${p.name} ออกจากห้อง`); kill(room, [p.id]); delete g.vote[p.id]; delete g.act[p.id];
      for (const [k, v] of Object.entries(g.vote)) if (v === p.id) delete g.vote[k];
      for (const [k, a] of Object.entries(g.act)) if (a.v?.includes(p.id)) delete g.act[k];
      const w = winner(room);
      if (w && !g.hunters.length) { g.win = w; finish(room); }
      else if (['defend', 'confirm'].includes(room.phase) && g.accused === p.id) proceedNight(room);
      else if (room.phase === 'count' && g.accused === p.id) { g.accused = null; arm(room, sec(3), proceedNight); }
      else { checkVote(room); checkStep(room); }
    }
    if (room.phase === 'hunt' && g.hunter === p.id) proceed(room);
  }
  if (room.host === p.id) { const r = humans(room), n = r.find(online) || r[0]; room.host = n ? n.id : null; }
}
function checkVote(room) {
  const g = room.g, ph = room.phase; if (ph !== 'vote' && ph !== 'confirm') return;
  if (living(room).every(p => g.vote[p.id] !== undefined || (ph === 'confirm' && p.id === g.accused))) (ph === 'vote' ? countVote : judge)(room);
}
const need = (ok, msg) => { if (!ok) throw new Bad(msg || 'ตอนนี้กดปุ่มนี้ไม่ได้แล้ว', 409); };
const HOST = new Set(['cfg', 'start', 'skip', 'time', 'pause', 'kick', 'again', 'balance', 'bots', 'test']);
const SKIP = ['role', 'day', 'vote', 'count', 'defend', 'confirm', 'verdict', 'morning', 'hunt'];
function action(room, me, type, b) {
  const g = room.g, ph = room.phase, c = room.cfg;
  if (HOST.has(type)) need(room.host === me.id, 'เฉพาะหัวหน้าห้องกดได้');
  switch (type) {
    case 'cfg':
      need(ph === 'lobby'); room.changes = null;
      if (b.auto) { c.custom = false; preset(room); }
      if (Number.isInteger(b.w)) { c.w = Math.min(6, Math.max(0, b.w)); c.custom = true; }
      if (PICKABLE.includes(b.role)) { c.on = { ...c.on, [b.role]: !c.on[b.role] }; c.custom = true; }
      if (Object.hasOwn(TIMES, b.time) && (b.dir === 1 || b.dir === -1)) { const [lo, hi, st] = TIMES[b.time]; c.t[b.time] = Math.min(hi, Math.max(lo, c.t[b.time] + st * b.dir)); }
      break;
    case 'bots': {
      need(ph === 'lobby'); room.changes = null;
      if (b.d === 1) addBot(room);
      else { const p = room.players.filter(x => x.bot).pop(); need(p, 'ไม่มีบอทในห้อง'); removePlayer(room, p); }
      break;
    }
    case 'test': need(solo(room), 'ใช้ได้เฉพาะตอนเล่นกับบอทคนเดียว'); if (typeof b.peek === 'boolean') room.test.peek = b.peek; if (b.role === '' || Object.hasOwn(ROLES, b.role)) room.test.role = b.role; break;
    case 'balance': need(ph === 'lobby' && room.players.length >= MIN, `ต้องมีอย่างน้อย ${MIN} คนก่อน`); room.changes = balance(room); break;
    case 'start': need(ph === 'lobby'); startGame(room); room.changes = null; break;
    case 'ready': need(ph === 'role'); g.ready.add(me.id); if (room.players.every(p => p.gone || g.ready.has(p.id))) startDay(room); break;
    case 'vote': {
      need(ph === 'vote' && me.alive && b.day === g.day); const t = by(room, b.v); need(b.v === 'skip' || (t && t.alive && t !== me), 'เลือกคนนี้ไม่ได้');
      g.vote[me.id] = b.v; checkVote(room); break;
    }
    case 'confirm': need(ph === 'confirm' && me.alive && me.id !== g.accused && b.day === g.day && (b.v === 'yes' || b.v === 'no')); g.vote[me.id] = b.v; checkVote(room); break;
    case 'act': {
      need(ph === 'night' && g.step && b.step === g.step.id && actors(room).includes(me), 'หมดเวลาของบทนี้แล้ว');
      const j = job(room, me), k = g.step.k; need(!j.look);
      need(!(['seer', 'appr', 'aura', 'medium', 'sorc'].includes(k) && g.act[me.id]), 'คืนนี้ส่องไปแล้ว');
      if (b.x !== undefined) { need(j.x?.some(([x]) => x === b.x), 'เลือกแบบนี้ไม่ได้'); g.act[me.id] = { x: b.x, done: true }; }
      else {
        const v = [...new Set(Array.isArray(b.v) ? b.v : [])]; need(v.length === j.n && v.every(x => j.o.includes(x)), 'เลือกคนนี้ไม่ได้');
        const r = reveal(room, k, v[0]); if (r) me.notes.push(`คืนที่ ${g.night}: ${r}`);
        if (k === 'seer' || k === 'appr') me.saw = { ...me.saw, [v[0]]: isWolf(by(room, v[0]).role) || by(room, v[0]).role === 'lycan' };
        g.act[me.id] = { v, conv: !!(j.conv && b.conv), result: r, done: !r };
      }
      checkStep(room); break;
    }
    case 'ack': need(ph === 'night' && g.step && b.step === g.step.id && actors(room).includes(me)); { const j = job(room, me); need(j.look || g.act[me.id]?.result); g.act[me.id] = { ...g.act[me.id], done: true }; } checkStep(room); break;
    case 'shoot': {
      need(ph === 'hunt' && g.hunter === me.id); const t = by(room, b.v); need(t && t.alive, 'เลือกคนนี้ไม่ได้');
      g.log.push(`${me.name} (นายพราน) ยิง ${t.name}`); g.shot = { from: me.id, dead: kill(room, [t.id]), to: t.id }; phase(room, 'shot', 8, proceed, `${me.name} ยิง ${t.name}`); break;
    }
    case 'skip': need(SKIP.includes(ph) && b.phase === ph && b.day === g.day); { const f = room.fn; need(f); f(room); } break;
    case 'time': need(['day', 'vote', 'defend', 'confirm'].includes(ph)); if (room.paused !== null) room.paused += sec(30); else arm(room, Math.max(0, room.endAt - Date.now()) + sec(30), room.fn); break;
    case 'pause': need(room.fn); if (room.paused !== null) arm(room, room.paused, room.fn); else { room.paused = Math.max(0, room.endAt - Date.now()); clearTimeout(room.timer); } break;
    case 'again': need(ph === 'end'); room.players = room.players.filter(p => !p.gone); room.players.forEach(p => { p.role = null; p.alive = true; }); room.g = null; room.phase = 'lobby'; preset(room); break;
    case 'kick': { const t = by(room, b.id); need(t && t !== me && !t.gone); removePlayer(room, t); break; }
    case 'takehost': need(!by(room, room.host) || !online(by(room, room.host)), 'หัวหน้าห้องยังอยู่'); room.host = me.id; break;
    case 'leave': removePlayer(room, me); break;
    default: throw new Bad('ไม่รู้จักคำสั่งนี้');
  }
}

// ---------- สิ่งที่แต่ละคนเห็น: บทของคนอื่นไม่ถูกส่งไปก่อนจบเกม ----------
function view(room, me) {
  const g = room.g, ph = room.phase, end = ph === 'end', pack = !!g && isWolf(me.role), isHost = room.host === me.id;
  const knows = p => p === me || end || (isWolf(p.role) && (pack || me.role === 'minion'));
  const s = {
    code: room.code, v: room.v, phase: ph, me: me.id, host: room.host, cfg: { w: room.cfg.w, on: room.cfg.on, custom: room.cfg.custom, t: room.cfg.t },
    hostGone: !!by(room, room.host) && !online(by(room, room.host)), say: room.say, paused: room.paused !== null,
    players: room.players.map(p => ({ id: p.id, name: p.name, alive: p.alive, gone: !!p.gone, on: online(p), bot: !!p.bot, role: g && knows(p) ? p.role : g && p.known ? p.known : null, first: end ? p.first : undefined }))
  };
  if (isHost && solo(room)) { s.test = { ...room.test }; if (g && room.test.peek && !end) { s.test.all = room.players.map(p => [p.id, p.role]); s.test.log = g.log; } }
  const left = Math.max(0, room.paused ?? room.endAt - Date.now()) * SPEED;
  if (ph === 'lobby') { const n = room.players.length; s.problem = problem(n, room.cfg); s.score = score(n, room.cfg); s.fair = FAIR; s.changes = room.changes; return s; }
  s.day = g.day; s.night = g.night; s.notes = me.notes; s.notice = me.notice; s.hush = g.hush;
  // เวลาพูดคุยขึ้นที่เครื่องหัวหน้าห้องเครื่องเดียว ช่วงอื่นขึ้นทุกเครื่อง ส่วนกลางคืนเห็นเฉพาะคนที่ถูกเรียก
  if (ph === 'night') {
    const st = g.step; s.sleep = !st || !!st.sleep; s.step = st ? st.id : 0;
    if (actors(room).includes(me)) {
      s.job = job(room, me); s.mine = g.act[me.id] || null; s.left = left;
      if (st.k === 'wolf') s.pack = actors(room).filter(p => p !== me && g.act[p.id]?.v).map(p => [p.id, g.act[p.id].v]);
    }
  } else if (ph !== 'end' && (ph !== 'day' || isHost)) s.left = left;
  if (ph === 'role') { s.waiting = room.players.filter(p => !p.gone && !g.ready.has(p.id)).map(p => p.id); }
  if (ph === 'vote' || ph === 'confirm') { s.waiting = living(room).filter(p => g.vote[p.id] === undefined && !(ph === 'confirm' && p.id === g.accused)).map(p => p.id); s.picked = g.vote[me.id]; }
  if (ph === 'count') s.count = g.count;
  if (['count', 'defend', 'confirm'].includes(ph)) s.accused = g.accused;
  if (ph === 'verdict') s.verdict = g.verdict;
  if (ph === 'morning') { s.dead = g.dead; s.saved = g.saved; }
  if (ph === 'hunt') s.hunter = g.hunter;
  if (ph === 'shot') s.shot = g.shot;
  if (end) { s.win = g.win; s.log = g.log; s.lovers = g.lovers; s.cultists = [...g.cult]; }
  return s;
}
function bump(room) { room.v++; room.touched = Date.now(); for (const w of [...room.waiters]) w(); wakeBots(room); }

// ---------- HTTP ----------
const PAGE = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('/*ROLES*/{}', () => JSON.stringify(ROLES));
function json(res, status, body) { if (res.writableEnded || res.destroyed) return; res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
function readBody(req) {
  return new Promise((ok, no) => {
    let n = 0; const a = [];
    req.on('data', c => { n += c.length; if (n > 4096) { no(new Bad('ข้อมูลยาวเกินไป', 413)); req.destroy(); } else a.push(c); });
    req.on('end', () => { try { const b = JSON.parse(Buffer.concat(a).toString() || '{}'); if (!b || typeof b !== 'object' || Array.isArray(b)) throw 0; ok(b); } catch { no(new Bad('ข้อมูลไม่ถูกต้อง')); } });
    req.on('error', no);
  });
}
function auth(b) {
  const room = rooms.get(String(b.code || '').toUpperCase()); if (!room) throw new Bad('ไม่เจอห้องนี้ อาจปิดไปแล้ว', 404);
  const me = room.players.find(p => p.token === b.token && !p.gone); if (!me) throw new Bad('คุณไม่ได้อยู่ในห้องนี้แล้ว', 401);
  return [room, me];
}
async function handle(req, res) {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (url === '/healthz') return json(res, 200, { ok: true });
    if (url === '/' || /^\/[A-Za-z]{4}\/?$/.test(url)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
      return res.end(req.method === 'HEAD' ? undefined : PAGE);
    }
    return json(res, 404, { error: 'ไม่เจอหน้านี้' });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'ใช้ไม่ได้' });
  const b = await readBody(req);
  if (url === '/api/create' || url === '/api/join') {
    let room;
    if (url === '/api/create') { cleanName(b.name); room = createRoom(); }
    else { room = rooms.get(String(b.code || '').trim().toUpperCase()); if (!room) throw new Bad('ไม่เจอห้องนี้ ดูรหัสอีกที', 404); }
    const p = addPlayer(room, b.name);
    if (url === '/api/create' && Number.isInteger(b.bots)) for (let i = 0; i < Math.min(17, b.bots); i++) addBot(room);
    bump(room);
    return json(res, 200, { code: room.code, token: p.token, state: view(room, p) });
  }
  if (url === '/api/state') {
    const [room, me] = auth(b); me.seen = Date.now();
    if (b.v === room.v) await new Promise(done => {
      const fin = () => { clearTimeout(t); room.waiters.delete(fin); done(); }, t = setTimeout(fin, POLL_MS);
      room.waiters.add(fin); res.on('close', fin);
    });
    if (res.destroyed) return;
    const [r2, m2] = auth(b); m2.seen = Date.now();
    return json(res, 200, { state: view(r2, m2) });
  }
  if (url === '/api/do') {
    const [room, me] = auth(b); me.seen = Date.now();
    action(room, me, b.type, b); bump(room);
    return json(res, 200, b.type === 'leave' ? { left: true } : { state: view(room, me) });
  }
  json(res, 404, { error: 'ไม่เจอหน้านี้' });
}
setInterval(() => { for (const [c, r] of rooms) if (Date.now() - Math.max(r.touched, ...r.players.map(p => p.seen)) > 2 * 3600e3 || !humans(r).length) { disarm(r); rooms.delete(c); } }, 60000).unref();

const server = http.createServer((req, res) => handle(req, res).catch(e => { if (!(e instanceof Bad)) console.error(e); json(res, e.status || 500, { error: e instanceof Bad ? e.message : 'เซิร์ฟเวอร์สะดุด ลองใหม่อีกที' }); }));
server.keepAliveTimeout = 65000;
server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('เกมหมาป่า พร้อมที่พอร์ต ' + server.address().port));
