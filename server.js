// เกมหมาป่า: เซิร์ฟเวอร์ห้องออนไลน์ ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
// ห้องอยู่ในหน่วยความจำ ถ้าเซิร์ฟเวอร์รีสตาร์ต ห้องที่เล่นค้างจะหาย
const zlib = require('zlib'), http = require('http'), fs = require('fs'), path = require('path'), { randomBytes, randomInt } = require('crypto');

const MIN = 5, MAX = 30;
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
  ['cupid', 'กามเทพ', 'เลือกคู่รักสองคน', 1], ['lovers', 'ทุกคน', 'บังจอไว้ แล้วแตะดูว่ากามเทพจับคู่คุณหรือไม่', 1], ['mason', 'พี่น้องร่วมสาบาน', 'มองหน้ากันไว้ให้ดี', 1], ['minion', 'สมุนหมาป่า', 'ดูในมือถือว่าใครคือหมาป่า', 1],
  ['wolf', 'หมาป่า', 'เลือกคนที่จะฆ่า'], ['seer', 'ผู้หยั่งรู้', 'เลือกคนที่จะส่อง'], ['appr', 'ศิษย์ผู้หยั่งรู้', 'ดูมือถือของคุณ'], ['guard', 'บอดี้การ์ด', 'เลือกคนที่จะคุ้มกัน'],
  ['witch', 'แม่มด', 'เลือกว่าจะใช้ยาหรือไม่'], ['aura', 'ผู้เห็นออร่า', 'เลือกคนที่จะส่อง'], ['medium', 'คนทรง', 'เลือกวิญญาณที่จะถาม'], ['sorc', 'แม่มดดำ', 'ตามหาผู้หยั่งรู้'],
  ['killer', 'ฆาตกรต่อเนื่อง', 'เลือกคนที่จะฆ่า'], ['cult', 'เจ้าลัทธิ', 'เลือกคนเข้าลัทธิ'], ['spell', 'นักสะกดปาก', 'เลือกคนที่จะห้ามพูด']
];

class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- แอดวานซ์โหมด: อาร์ติแฟกต์คนละชิ้น ใช้ได้ครั้งเดียว ----------
// when: day ช่วงพูดคุยกับแก้ต่าง, bite ตื่นมาหลังถูกทำร้าย, exec หลังถูกตัดสินประหาร
const RELICS = {
  ring: { n: 'แหวนสัจจะ', when: ['day'], d: 'เลือกหนึ่งคน ทั้งวงจะรู้ว่าคนนั้นเป็นหมาป่าหรือไม่' },
  mirror: { n: 'กระจกแลกบท', when: ['day'], d: 'เลือกหนึ่งคน เปิดบทของคุณและของคนนั้นให้ทั้งวงเห็น' },
  eye: { n: 'ดวงตาที่สาม', when: ['day'], d: 'เลือกสามคน ทั้งวงจะรู้ว่าในสามคนนี้มีหมาป่ากี่ตัว' },
  scale: { n: 'ตาชั่งสองใจ', when: ['day'], d: 'เลือกสองคน ทั้งวงจะรู้ว่าสองคนนี้อยู่ฝ่ายเดียวกันหรือไม่' },
  compass: { n: 'เข็มทิศหมาป่า', when: ['day'], d: 'ทั้งวงจะรู้ว่าตอนนี้เหลือหมาป่ากี่ตัว' },
  candle: { n: 'เทียนส่องวิญญาณ', when: ['day'], d: 'ทั้งวงจะรู้ว่าในคนที่ตายแล้วมีหมาป่ากี่ตัว' },
  diary: { n: 'สมุดคนนอนไม่หลับ', when: ['day'], d: 'เลือกหนึ่งคน ทั้งวงจะรู้ว่าเมื่อคืนคนนั้นถูกเรียกให้ลืมตาหรือไม่' },
  letter: { n: 'จดหมายจากผี', when: ['day'], d: 'เลือกคนที่ตายแล้วหนึ่งคน เปิดบทของคนนั้น' },
  charm: { n: 'ยันต์กันหมาป่า', when: ['day'], d: 'เลือกหนึ่งคน คืนนี้หมาป่าและฆาตกรทำอะไรคนนั้นไม่ได้' },
  chain: { n: 'โซ่ตรวน', when: ['day'], d: 'เลือกหนึ่งคน คืนนี้คนนั้นใช้พลังไม่ได้ แต่ก็ไม่มีใครทำร้ายได้' },
  flute: { n: 'ขลุ่ยสะกดจิต', when: ['day'], d: 'เลือกหนึ่งคน คืนนี้คนนั้นใช้พลังไม่ได้' },
  bell: { n: 'ระฆังวัด', when: ['day'], d: 'คืนนี้หมาป่าทั้งฝูงล่าไม่ได้' },
  prism: { n: 'ปริซึมสามคน', when: ['day'], d: 'เลือกสามคน คืนนี้หมาป่าล่าได้แค่ในสามคนนี้' },
  honey: { n: 'น้ำผึ้งล่อหมาป่า', when: ['day'], d: 'เลือกหนึ่งคน คืนนี้หมาป่าล่าได้แค่คนนี้' },
  mask: { n: 'หน้ากากปิดปาก', when: ['day'], d: 'เลือกหนึ่งคน ห้ามพูดจนจบวันนี้' },
  whistle: { n: 'นกหวีดสั่งเงียบ', when: ['day'], d: 'ทุกคนต้องเงียบ ให้คุณพูดคนเดียวสามสิบวินาที' },
  cane: { n: 'ไม้เท้าขับไล่', when: ['day'], d: 'เลือกหนึ่งคน ออกจากหมู่บ้านวันนี้ โหวตไม่ได้และถูกโหวตไม่ได้' },
  hat: { n: 'หมวกล่องหน', when: ['day'], d: 'วันนี้ไม่มีใครโหวตคุณได้' },
  seal: { n: 'ตราประทับหมู่บ้าน', when: ['day'], d: 'เสียงโหวตของคุณนับเป็นสองเสียงไปจนจบเกม' },
  crown: { n: 'มงกุฎวันเดียว', when: ['day'], d: 'วันนี้เสียงโหวตของคุณนับเป็นสามเสียง' },
  quill: { n: 'ปากกาตัดสิทธิ์', when: ['day'], d: 'เลือกหนึ่งคน โหวตไม่ได้ไปจนจบเกม' },
  magnet: { n: 'แม่เหล็กโหวต', when: ['day'], d: 'เลือกหนึ่งคน วันนี้คนนั้นมีคะแนนโหวตติดตัวไปก่อนสองคะแนน' },
  trumpet: { n: 'แตรศึก', when: ['day'], d: 'วันนี้คนที่ได้คะแนนมากที่สุดต้องแก้ต่าง ไม่ต้องได้เกินครึ่ง' },
  glass: { n: 'นาฬิกาทราย', when: ['day'], d: 'เพิ่มเวลาคุยสองนาที หรือตัดจบแล้วไปต่อทันที' },
  key: { n: 'กุญแจปล่อยตัว', when: ['day'], d: 'ใช้ระหว่างแก้ต่าง ปล่อยตัวผู้ถูกกล่าวหาแล้วเข้ากลางคืนทันที' },
  axe: { n: 'ขวานเพชฌฆาต', when: ['day'], d: 'ใช้ระหว่างแก้ต่าง ตัดสินประหารทันทีโดยไม่ต้องโหวตยืนยัน' },
  rope: { n: 'เชือกผูกชะตา', when: ['day'], d: 'เลือกสองคน ถ้าคนหนึ่งตาย อีกคนตายตาม' },
  swap: { n: 'หน้ากากสลับบท', when: ['day'], d: 'เลือกหนึ่งคน สลับบทกับคนนั้นโดยไม่มีใครรู้ว่าได้บทอะไร' },
  potion: { n: 'น้ำยาแปลงร่าง', when: ['day'], d: 'คุณได้บทใหม่แบบสุ่มที่ไม่มีใครรู้ แต่หมาป่าใช้แล้วยังเป็นหมาป่า' },
  lamp: { n: 'ตะเกียงเรียกวิญญาณ', when: ['day'], d: 'เลือกคนที่ตายแล้วหนึ่งคน ให้กลับมาเป็นชาวบ้าน' },
  dice: { n: 'ลูกเต๋าชะตากรรม', when: ['day'], d: 'สุ่มหนึ่งเหตุการณ์ อาจดีหรือร้ายกับคุณก็ได้' },
  box: { n: 'กล่องสลับของ', when: ['day'], d: 'เลือกหนึ่งคน เอาของที่เขายังไม่ได้ใช้มาเป็นของคุณ แล้วเขาได้ชิ้นใหม่แบบสุ่ม' },
  ruby: { n: 'ทับทิมบังคับเปิด', when: ['day'], d: 'เลือกหนึ่งคน ของของเขาทำงานทันทีแบบสุ่มเป้าหมาย ถ้ายังไม่ถึงจังหวะของมันก็สูญเปล่า' },
  hammer: { n: 'ค้อนทุบของ', when: ['day'], d: 'เลือกหนึ่งคน ทำลายของที่เขายังไม่ได้ใช้' },
  chest: { n: 'หีบสมบัติ', when: ['day'], d: 'แลกหีบนี้เป็นของชิ้นใหม่แบบสุ่ม แล้วใช้ชิ้นใหม่ได้อีกครั้ง' },
  amber: { n: 'อำพันรุ่งอรุณ', when: ['day'], d: 'ทุกคนที่ใช้ของไปแล้ว รวมทั้งคุณ ได้ของชิ้นใหม่แบบสุ่ม' },
  shield: { n: 'โล่ไม้ตะเคียน', when: ['bite'], d: 'ตื่นมาพบว่าถูกทำร้าย ใช้แล้วรอดตาย' },
  claw: { n: 'กรงเล็บล้างแค้น', when: ['bite'], d: 'ถูกหมาป่ากัด ใช้แล้วลากหมาป่าหนึ่งตัวตายตามไปด้วย' },
  blood: { n: 'รอยเลือด', when: ['bite'], d: 'ถูกหมาป่ากัด ทั้งวงได้ชื่อสองคน หนึ่งในนั้นเป็นหมาป่า' },
  rod: { n: 'คทาคืนชีพ', when: ['bite', 'exec'], d: 'ฟื้นจากความตายพร้อมบทใหม่แบบสุ่มที่ไม่มีใครรู้ ถ้าเป็นหมาป่าจะกลายเป็นชาวบ้าน' },
  doll: { n: 'ตุ๊กตาตัวแทน', when: ['bite', 'exec'], d: 'คุณรอด แต่ความตายย้ายไปหาคนอื่นหนึ่งคนแบบสุ่ม' },
  bomb: { n: 'ระเบิดดินปืน', when: ['bite', 'exec'], d: 'ก่อนตาย เลือกหนึ่งคนให้ตายไปพร้อมคุณ' },
  will: { n: 'พินัยกรรม', when: ['bite', 'exec'], d: 'ก่อนตาย เลือกหนึ่งคน เปิดบทของคนนั้นให้ทั้งวงเห็น' },
  cloak: { n: 'ผ้าคลุมเจ้าชาย', when: ['exec'], d: 'ถูกตัดสินประหารแล้ว ใช้แล้วรอด' }
};
const RIDS = Object.keys(RELICS), castSec = t => Math.max(9, Math.ceil(t.length / 12) + 1); // วินาทีที่เว้นให้คัทซีนและเสียงพากย์เล่นจบ ตามความยาวประโยค
const REBORN = ['vil', 'elder', 'sick', 'lycan', 'cursed', 'mayor']; // บทใหม่จากคทา เป็นบทที่ไม่ต้องถูกเรียกตอนกลางคืน
const relicPool = c => RIDS.filter(r => !c.off?.[r]);
function dealRelics(room) {
  const pool = relicPool(room.cfg); let bag = [];
  for (const p of shuffle(room.players)) { if (!bag.length) bag = shuffle(pool); p.relic = room.cfg.adv && pool.length ? bag.pop() : null; p.spent = false; p.seal = false; p.novote = false; }
  if (room.cfg.adv && solo(room) && relicPool(room.cfg).includes(room.test.relic)) { const h = by(room, room.host), o = room.players.find(p => p.relic === room.test.relic); if (o) o.relic = h.relic; h.relic = room.test.relic; }
}
const draw = (room, ...not) => { const b = relicPool(room.cfg).filter(i => !not.includes(i)); return b.length ? b[randomInt(b.length)] : null; };
const freshRole = p => { const c = REBORN.filter(z => z !== p.role); return c[randomInt(c.length)]; };
const setRole = (p, role, notice) => { p.role = role; p.known = false; p.armor = role === 'elder'; p.notes = []; p.saw = null; p.notice = notice; };
const casting = room => !!room.g?.cast && Date.now() < room.g.cast.until;
// ตอนนี้ใช้ของได้ไหม คืนเป้าหมายที่เลือกได้ หรือ null
function relicJob(room, p, forced) {
  const g = room.g, ph = room.phase, r = p.relic; if (!r || p.spent || (!p.alive && ph !== 'end')) return null;
  const all = living(room).map(x => x.id), o = all.filter(x => x !== p.id), pend = g.pend;
  if (ph === 'wake' || ph === 'last') {
    const f = pend?.[p.id]; if (!f || f.done || !RELICS[r].when.includes(ph === 'wake' ? 'bite' : 'exec')) return null;
    if (['claw', 'blood'].includes(r) && (f.by !== 'wolf' || !wolvesAlive(room).some(w => w !== p))) return null;
    return ['bomb', 'will'].includes(r) && o.length ? { o, n: 1 } : { o: [], n: 0 };
  }
  if (!RELICS[r].when.includes('day') || !['day', 'defend'].includes(ph)) return null;
  const has = o.filter(x => by(room, x).relic && !by(room, x).spent), dead = room.players.filter(x => !x.alive && !x.gone).map(x => x.id), pickN = (list, n) => list.length >= n ? { o: list, n } : null;
  switch (r) {
    case 'ring': case 'mirror': case 'mask': case 'flute': case 'chain': case 'swap': return pickN(o, 1);
    case 'magnet': return ph === 'day' ? pickN(o, 1) : null;
    case 'charm': case 'honey': return pickN(all, 1);
    case 'eye': case 'prism': return pickN(all, 3);
    case 'scale': case 'rope': return pickN(all, 2);
    case 'diary': return g.night > 0 ? pickN(o, 1) : null;
    case 'candle': return dead.length ? { o: [], n: 0 } : null;
    case 'letter': case 'lamp': return pickN(dead, 1);
    case 'quill': return voters(room).length > 3 ? pickN(o.filter(x => !by(room, x).novote), 1) : null;
    case 'cane': return voters(room).length > 3 ? pickN(o.filter(x => !g.exile.has(x) && !(ph === 'defend' && x === g.accused)), 1) : null;
    case 'glass': return ph === 'day' ? { o: [], n: 0, x: [['more', 'เพิ่ม 2 นาที'], ['stop', 'ตัดจบเลย']] } : null;
    case 'key': return ph === 'defend' ? { o: [], n: 0 } : null;
    case 'axe': return ph === 'defend' && g.accused !== p.id ? { o: [], n: 0 } : null;
    case 'box': case 'ruby': case 'hammer': return forced ? null : pickN(has, 1);
    case 'crown': case 'hat': case 'trumpet': case 'dice': return ph === 'day' ? { o: [], n: 0 } : null;
    default: return { o: [], n: 0 };
  }
}
const wolvesAlive = room => living(room).filter(p => isWolf(p.role));
// ทำผลของชิ้นนั้น คืนข้อความผลที่จะประกาศ
function relicEffect(room, p, v, x) {
  const g = room.g, r = p.relic, t = v.length ? by(room, v[0]) : null; p.spent = true;
  switch (r) {
    case 'ring': return isWolf(t.role) ? `${t.name} เป็นหมาป่า` : `${t.name} ไม่ใช่หมาป่า`;
    case 'mirror': p.known = p.role; t.known = t.role; return `${p.name} คือ${ROLES[p.role].n} และ ${t.name} คือ${ROLES[t.role].n}`;
    case 'diary': return g.awake.has(t.id) ? `เมื่อคืน ${t.name} ลืมตาขึ้นมา` : `เมื่อคืน ${t.name} หลับทั้งคืน`;
    case 'letter': t.known = t.role; return `${t.name} เคยเป็น${ROLES[t.role].n}`;
    case 'eye': return `ใน ${v.map(i => nm(room, i)).join(', ')} มีหมาป่า ${v.filter(i => isWolf(by(room, i).role)).length} ตัว`;
    case 'scale': { const [a, b] = v.map(i => by(room, i)); return `${a.name} กับ ${b.name} ${team(a) === team(b) && team(a) !== 'n' ? 'อยู่ฝ่ายเดียวกัน' : 'อยู่คนละฝ่าย'}`; }
    case 'compass': return `ตอนนี้เหลือหมาป่า ${wolvesAlive(room).length} ตัว`;
    case 'candle': return `ในคนที่ตายแล้วมีหมาป่า ${room.players.filter(q => !q.alive && isWolf(q.role)).length} ตัว`;
    case 'chain': g.charm.add(t.id); g.block.add(t.id); return `คืนนี้ ${t.name} ถูกล่ามไว้ ทำอะไรไม่ได้ และไม่มีใครทำร้ายได้`;
    case 'flute': g.block.add(t.id); return `คืนนี้ ${t.name} ใช้พลังไม่ได้`;
    case 'bell': g.prism = []; return 'คืนนี้หมาป่าล่าไม่ได้';
    case 'honey': g.prism = [t.id]; return `คืนนี้หมาป่าล่าได้แค่ ${t.name}`;
    case 'whistle': g.shift = 30; return `ทุกคนเงียบ ฟัง ${p.name} พูดคนเดียว`;
    case 'hat': g.hide.add(p.id); return `วันนี้ไม่มีใครโหวต ${p.name} ได้`;
    case 'crown': g.crown = p.id; return `วันนี้เสียงของ ${p.name} นับเป็นสามเสียง`;
    case 'quill': t.novote = true; return `${t.name} โหวตไม่ได้ไปจนจบเกม`;
    case 'magnet': g.magnet.push(t.id); return `${t.name} มีคะแนนติดตัวสองคะแนนในวันนี้`;
    case 'trumpet': g.plural = true; return 'วันนี้คนคะแนนสูงสุดต้องแก้ต่าง แม้ไม่ถึงครึ่ง';
    case 'key': g.jump = proceedNight; return `${nm(room, g.accused)} ถูกปล่อยตัว วันนี้ไม่มีการประหาร`;
    case 'axe': g.jump = q => condemn(q, 0, 0, [], true); return `${nm(room, g.accused)} ถูกตัดสินประหารทันที`;
    case 'rope': g.links.push(v); return `ชะตาของ ${nm(room, v[0])} กับ ${nm(room, v[1])} ผูกกันแล้ว`;
    case 'swap': { const a = p.role, b = t.role; setRole(p, b, 'คุณสลับบทมาแล้ว'); setRole(t, a, 'มีคนสลับบทกับคุณ'); return `${p.name} กับ ${t.name} สลับบทกันแล้ว`; }
    case 'potion': if (!isWolf(p.role)) setRole(p, freshRole(p), 'คุณได้บทใหม่แล้ว'); return `${p.name} แปลงร่างแล้ว ไม่มีใครรู้ว่าเป็นอะไร`;
    case 'lamp': t.alive = true; setRole(t, 'vil', 'คุณกลับมามีชีวิตในฐานะชาวบ้าน'); return `${t.name} กลับมามีชีวิตเป็นชาวบ้าน`;
    case 'dice': return [
      () => { g.shift = 60; return 'ออกหนึ่ง ทุกคนได้เวลาคุยเพิ่มหนึ่งนาที'; }, () => { g.mute.add(p.id); return `ออกสอง ${p.name} ห้ามพูดจนจบวันนี้`; },
      () => { g.charm.add(p.id); return `ออกสาม คืนนี้ ${p.name} ปลอดภัยจากหมาป่า`; }, () => { p.known = p.role; return `ออกสี่ เปิดบท ${p.name} คือ${ROLES[p.role].n}`; },
      () => { g.crown = p.id; return `ออกห้า วันนี้เสียงของ ${p.name} นับเป็นสามเสียง`; }, () => { g.magnet.push(p.id); return `ออกหก วันนี้ ${p.name} มีคะแนนติดตัวสองคะแนน`; }][randomInt(6)]();
    case 'hammer': t.spent = true; return `${RELICS[t.relic].n}ของ ${t.name} ถูกทำลาย`;
    case 'chest': p.relic = draw(room, 'chest') || 'chest'; p.spent = p.relic === 'chest'; return `${p.name} ได้ของชิ้นใหม่`;
    case 'amber': { const who = room.players.filter(q => q.alive && q.relic && q.spent); for (const q of who) { const z = draw(room, 'amber', q.relic); if (z) { q.relic = z; q.spent = false; } } return `${who.map(q => q.name).join(', ')} ได้ของชิ้นใหม่`; }
    case 'charm': g.charm.add(t.id); return `คืนนี้ ${t.name} ปลอดภัยจากหมาป่า`;
    case 'prism': g.prism = v; return `คืนนี้หมาป่าเลือกได้แค่ ${v.map(i => nm(room, i)).join(', ')}`;
    case 'mask': g.mute.add(t.id); return `${t.name} ห้ามพูดจนจบวันนี้`;
    case 'cane': g.exile.add(t.id); return `${t.name} ต้องออกจากหมู่บ้านวันนี้`;
    case 'seal': p.seal = true; return `เสียงโหวตของ ${p.name} นับเป็นสองเสียง`;
    case 'glass': g.shift = x === 'more' ? 120 : -1; return x === 'more' ? 'เพิ่มเวลาพูดคุยอีกสองนาที' : 'หมดเวลาพูดคุยแล้ว';
    case 'box': { const got = t.relic; p.relic = got; p.spent = false; t.relic = draw(room, got, 'box') || got; return `${p.name} ได้ของของ ${t.name} ไป ส่วน ${t.name} ได้ชิ้นใหม่`; }
    case 'ruby': {
      const j = relicJob(room, t, true), i = RELICS[t.relic]; if (!j) { t.spent = true; return `${t.name} ถือ${i.n} แต่ใช้ไม่ได้ผล จึงสูญเปล่า`; }
      const res = relicEffect(room, t, shuffle(j.o).slice(0, j.n), j.x ? j.x[randomInt(j.x.length)][0] : undefined); return `${i.n}ของ ${t.name} ทำงาน ${res}`;
    }
    case 'shield': delete g.fall[p.id]; g.saved = true; return `${p.name} รอดจากการถูกทำร้าย`;
    case 'cloak': g.verdict.out = 'cloak'; return `${p.name} ไม่ถูกประหาร`;
    case 'claw': { const w = wolvesAlive(room), k = w[randomInt(w.length)]; g.fall[k.id] = g.fall[k.id] || { by: 'claw' }; return `${k.name} เป็นหมาป่า และตายตามไปด้วย`; }
    case 'blood': { const w = wolvesAlive(room).filter(q => q !== p), k = w[randomInt(w.length)], c = living(room).filter(q => q !== p && !isWolf(q.role)); return `หมาป่าคือ ${shuffle([k, ...(c.length ? [c[randomInt(c.length)]] : [])]).map(q => q.name).join(' หรือ ')} คนใดคนหนึ่ง`; }
    case 'bomb': if (!t) return 'ไม่มีใครอยู่ใกล้พอ'; if (room.phase === 'last') g.extra.push(t.id); else g.fall[t.id] = g.fall[t.id] || { by: 'bomb' }; return `${t.name} ตายไปพร้อมกับ ${p.name}`;
    case 'will': if (!t) return 'ไม่มีใครให้เปิดบท'; t.known = t.role; return `${t.name} คือ${ROLES[t.role].n}`;
    case 'doll': {
      const c = living(room).filter(q => q !== p && !g.fall[q.id]), k = c.length ? c[randomInt(c.length)] : null;
      if (room.phase === 'last') { g.verdict.out = 'doll'; if (k) g.extra.push(k.id); } else { delete g.fall[p.id]; if (k) g.fall[k.id] = { by: 'doll' }; }
      return k ? `${p.name} รอด แต่ ${k.name} ตายแทน` : `${p.name} รอด`;
    }
    case 'rod': {
      if (room.phase === 'last') g.verdict.out = 'reborn'; else delete g.fall[p.id];
      setRole(p, isWolf(p.role) ? 'vil' : freshRole(p), 'คุณฟื้นคืนชีพ และได้บทใหม่แล้ว'); return `${p.name} ฟื้นคืนชีพพร้อมบทใหม่`;
    }
  }
}
function useRelic(room, p, b) {
  const g = room.g, j = relicJob(room, p); need(j, 'ตอนนี้ยังใช้ของชิ้นนี้ไม่ได้'); need(!casting(room), 'รอให้ของชิ้นก่อนหน้าแสดงผลจบก่อน'); need(room.paused === null, 'หยุดเวลาอยู่ เดินเวลาต่อก่อน');
  const v = [...new Set(Array.isArray(b.v) ? b.v : [])]; need(v.length === j.n && v.every(i => j.o.includes(i)), 'เลือกเป้าหมายให้ครบก่อน'); need(!j.x || j.x.some(([k]) => k === b.x), 'เลือกก่อนว่าจะใช้แบบไหน');
  const id = p.relic, i = RELICS[id], left = Math.max(0, room.endAt - Date.now()); g.shift = 0; g.jump = null;
  const res = relicEffect(room, p, v, b.x);
  const line = `${p.name} ใช้ ${i.n} ... ${i.d} ... ผลคือ ${res}`, CAST = castSec(line);
  g.cast = { n: (g.cast?.n || 0) + 1, by: p.id, name: p.name, relic: id, res, until: Date.now() + sec(CAST) };
  g.used.push([p.id, id]); g.log.push(`${room.phase === 'wake' ? 'เช้า' : ''}วันที่ ${g.day}: ${p.name} ใช้${i.n} — ${res}`);
  speak(room, line);
  if (g.pend?.[p.id]) g.pend[p.id].done = true;
  // หยุดรอให้ประกาศจบ แล้วคืนเวลาที่เหลือให้
  if (room.phase === 'wake' || room.phase === 'last') settlePend(room);
  else if (g.jump) arm(room, sec(CAST), g.jump);
  else arm(room, g.shift < 0 ? sec(CAST) : left + sec(CAST + g.shift), room.fn);
  setTimeout(() => { if (rooms.get(room.code) === room && room.g === g) bump(room); }, sec(CAST) + 50).unref();
}
function settlePend(room) {
  const g = room.g, open = Object.keys(g.pend).some(id => !g.pend[id].done && relicJob(room, by(room, +id)));
  const hold = casting(room) ? g.cast.until - Date.now() : 0; arm(room, open ? Math.max(room.endAt - Date.now(), hold + sec(12)) : hold + sec(1.5), room.fn);
}
// เปิดช่วงรอของช่วยชีวิต ถ้าไม่มีใครใช้ได้ก็รอแบบสุ่มเหมือนกัน คนอื่นจึงเดาไม่ออก
function openPend(room, name, ids, fn, say, fx, lead) {
  const g = room.g; g.pend = Object.fromEntries(ids.map(([id, w]) => [id, { by: w, done: false }])); room.phase = name;
  const any = ids.some(([id]) => relicJob(room, by(room, id))); phase(room, name, lead + (any ? 15 : 3 + randomInt(4)), fn, say, fx);
}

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
  c.w = n < 7 ? 1 : n < 11 ? 2 : n < 16 ? 3 : n < 20 ? 4 : n < 25 ? 5 : n < 29 ? 6 : 7; c.on = {};
  for (const [r, ok] of [['seer', 1], ['guard', n > 5], ['cursed', n === 6 || n > 8], ['hunter', n > 7], ['drunk', n > 9], ['witch', n > 10], ['elder', n > 13], ['mayor', n > 15], ['prince', n > 19], ['medium', n > 21], ['aura', n > 23], ['mason', n > 25], ['sick', n > 28]]) if (ok) c.on[r] = true;
}
// ปรับทีละอย่างจนสูสี เลือกการเปลี่ยนที่ช่วยได้มากสุดก่อน และแตะจำนวนหมาป่าก่อนแตะบทที่หัวหน้าวงเลือก
function balance(room) {
  const n = room.players.length, c = room.cfg, did = [], touched = new Set();
  for (let i = 0; i < 16 && (problem(n, c) || Math.abs(score(n, c)) > FAIR); i++) {
    const tries = [];
    for (const d of [-1, 1]) if (c.w + d >= 0 && c.w + d <= 9 && !touched.has('w' + -d)) tries.push([0, { ...c, w: c.w + d }, d > 0 ? 'เพิ่มหมาป่า 1 ตัว' : 'ลดหมาป่า 1 ตัว', 'w' + d]);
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
  const room = { code, players: [], nextId: 1, host: null, cfg: { w: 1, on: {}, custom: false, adv: false, off: {}, t: { talk: 180, vote: 30, defend: 30, confirm: 20, night: 30 } }, phase: 'lobby', g: null, v: 1, say: { n: 0, t: '' }, waiters: new Set(), touched: Date.now(), timer: null, fn: null, endAt: 0, paused: null, botTimer: null, test: { role: '', relic: '', peek: false } };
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
const BOTS = ['สมชาย', 'ป้าแจ๋ว', 'ลุงดำ', 'น้องมิ้นต์', 'เฮียโต', 'เจ๊หมวย', 'พี่เบิร์ด', 'ตาหวัง', 'น้องฟ้า', 'ช่างเอก', 'ครูนก', 'หมวดเก่ง', 'ยายศรี', 'เสี่ยกบ', 'น้าต้อย', 'หนุ่ม', 'แพรว', 'ลุงพล', 'ป้าติ๋ม', 'น้องพลอย', 'เสี่ยอ้วน', 'ครูแดง', 'พี่หนึ่ง', 'น้าหมู', 'ตาสม', 'ยายจันทร์', 'น้องเมย์', 'เฮียเล้ง', 'หมอก้อง', 'จ่าดำ'];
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
  const bots = room.players.filter(p => p.bot && !p.gone), live = bots.filter(p => p.alive && voters(room).includes(p));
  if (['day', 'defend', 'wake', 'last'].includes(ph) && !casting(room)) for (const p of bots) {
    const j = relicJob(room, p); if (!j) continue;
    if (ph === 'wake' || ph === 'last') return [p, 'relic', { v: shuffle(j.o).slice(0, j.n) }];
    p.plan ??= g.day + randomInt(3); if (g.day < p.plan) continue;
    return [p, 'relic', { v: shuffle(j.o).slice(0, j.n), x: j.x && pickOne(j.x)[0] }];
  }
  if (ph === 'role') { const p = bots.find(x => !g.ready.has(x.id)); return p && [p, 'ready', {}]; }
  if (ph === 'hunt') { const p = by(room, g.hunter); return p?.bot ? [p, 'shoot', { v: pickOne(living(room)).id }] : null; }
  if (ph === 'vote') {
    const todo = live.filter(x => g.vote[x.id] === undefined); if (!todo.length) return null;
    const p = pickOne(todo);
    const ok = living(room).filter(x => x !== p && votable(room, x.id) && !(isWolf(p.role) && isWolf(x.role)) && p.saw?.[x.id] !== false).map(x => x.id);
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
  const wait = Math.min(['day', 'defend'].includes(room.phase) ? sec(3 + randomInt(6)) : room.g?.step?.k === 'lovers' ? sec(0.3) : ['night', 'wake', 'last'].includes(room.phase) ? sec(2.5 + randomInt(25) / 10) : sec(0.4 + randomInt(10) / 10), left / (n + 2));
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
  room.players.forEach((p, i) => { Object.assign(p, { role: d[i], first: d[i], alive: true, notes: [], armor: d[i] === 'elder', notice: '', known: false, saw: null, plan: undefined }); });
  room.g = { day: 1, night: 0, deck: new Set(deck), ready: new Set(), vote: {}, act: {}, pick: {}, lovers: [], cult: new Set(), heal: true, poison: true, conv: true, prince: true, awake: new Set(), charm: new Set(), mute: new Set(), exile: new Set(), prism: null, block: new Set(), hide: new Set(), magnet: [], links: [], extra: [], crown: null, plural: false, pend: null, fall: {}, cast: null, used: [], double: false, sick: false, lastGuard: null, lastHush: null, hush: null, hunters: [], log: [], win: null, step: null };
  dealRelics(room);
  phase(room, 'role', room.cfg.adv ? 45 : 30, startDay, 'แจกบทแล้ว ดูบทของตัวเองในมือถือ อย่าให้ใครเห็น');
}
function startDay(room) { phase(room, 'day', room.cfg.t.talk, startVote, room.g.day === 1 ? 'เริ่มวันที่ 1 พูดคุยกันได้เลย' : `เริ่มพูดคุยของวันที่ ${room.g.day}`); }
function startVote(room) { room.g.vote = {}; phase(room, 'vote', room.cfg.t.vote, countVote, 'หมดเวลาพูดคุย เปิดโหวต เลือกคนที่สงสัยในมือถือ'); }
const weight = (room, p) => room.g.crown === p.id ? 3 : p.role === 'mayor' || p.seal ? 2 : 1;
const voters = room => living(room).filter(p => !room.g.exile.has(p.id) && !p.novote);
const votable = (room, id) => !room.g.exile.has(id) && !room.g.hide.has(id);
function countVote(room) {
  const g = room.g, t = new Map(), rows = [];
  for (const p of voters(room)) { const v = g.vote[p.id] ?? 'skip'; rows.push([p.id, v]); t.set(v, (t.get(v) || 0) + weight(room, p)); }
  for (const id of g.magnet) if (by(room, id).alive && votable(room, id)) t.set(id, (t.get(id) || 0) + 2);
  const need = Math.floor(voters(room).length / 2) + 1, [who, max] = [...t].filter(([v]) => v !== 'skip').sort((a, b) => b[1] - a[1])[0] || [null, 0];
  const tie = [...t].filter(([v, c]) => v !== 'skip' && c === max).length > 1;
  g.count = { rows, sum: [...t], need, total: voters(room).length }; g.accused = (max >= need || (g.plural && max > 0)) && !tie ? who : null;
  if (g.accused !== null) phase(room, 'count', 7, startDefend, `${nm(room, who)} ได้คะแนน${max >= need ? 'เกินครึ่ง' : 'สูงสุด'}`);
  else { g.log.push(`วันที่ ${g.day}: ไม่มีใครได้คะแนนเกินครึ่ง`); phase(room, 'count', 9, proceedNight, 'ไม่มีใครได้คะแนนเกินครึ่ง วันนี้ไม่มีการประหาร'); }
}
function proceedNight(room) { room.g.then = 'night'; proceed(room); }
function startDefend(room) { phase(room, 'defend', room.cfg.t.defend, startConfirm, `${nm(room, room.g.accused)} แก้ต่างได้เลย`); }
function startConfirm(room) { room.g.vote = {}; phase(room, 'confirm', room.cfg.t.confirm, judge, `โหวตยืนยัน จะประหาร หรือปล่อย ${nm(room, room.g.accused)}`); }
function judge(room) {
  const g = room.g, a = by(room, g.accused), rows = voters(room).filter(p => p !== a && g.vote[p.id] !== undefined).map(p => [p.id, g.vote[p.id]]);
  const sum = k => rows.filter(([, v]) => v === k).reduce((x, [id]) => x + weight(room, by(room, id)), 0), yes = sum('yes'), no = sum('no');
  condemn(room, yes, no, rows, yes > no);
}
function condemn(room, yes, no, rows, dead) {
  const g = room.g, a = by(room, g.accused); g.extra = [];
  g.verdict = { who: a.id, yes, no, rows, out: dead ? 'dead' : 'free' };
  if (dead && a.role === 'prince' && g.prince) { g.prince = false; g.verdict.out = 'prince'; a.known = 'prince'; }
  if (g.verdict.out === 'dead' && room.cfg.adv) return openPend(room, 'last', [[a.id, 'exec']], sentence, `คำตัดสินคือ ประหาร ${a.name} รอดูว่ามีของช่วยชีวิตหรือไม่`, null, 4);
  sentence(room);
}
function sentence(room) {
  const g = room.g, a = by(room, g.accused), { yes, no } = g.verdict; g.pend = null;
  if (g.verdict.out === 'dead') { g.log.push(`วันที่ ${g.day}: ${a.name} ถูกประหาร ${yes} ต่อ ${no}`); if (a.role === 'drunk') g.win = 'drunk'; g.verdict.also = kill(room, [a.id, ...g.extra]).filter(x => x !== a.id); }
  else g.log.push(`วันที่ ${g.day}: ${a.name} ${{ prince: 'เปิดตัวเป็นเจ้าชายและรอด', cloak: 'ใช้ผ้าคลุมและรอด', reborn: 'ฟื้นคืนชีพ', doll: 'รอดเพราะตุ๊กตาตัวแทน' }[g.verdict.out] || 'ถูกปล่อยตัว'} ${yes} ต่อ ${no}`);
  if (g.verdict.out !== 'dead' && g.extra.length) g.verdict.also = kill(room, g.extra);
  g.then = 'night';
  phase(room, 'verdict', 9, proceed, { dead: `${a.name} ถูกประหาร`, free: `${a.name} รอดจากการประหาร`, prince: `${a.name} คือเจ้าชาย และไม่ถูกประหาร`, cloak: `${a.name} รอดจากการประหาร`, reborn: `${a.name} กลับมามีชีวิตอีกครั้ง`, doll: `${a.name} รอด มีคนตายแทน` }[g.verdict.out]);
}
function kill(room, ids) { // คืนรายชื่อคนที่ตายจริง รวมคู่รักที่ตายตาม
  const g = room.g, out = [], q = [...ids];
  while (q.length) {
    const p = by(room, q.shift()); if (!p || !p.alive) continue;
    p.alive = false; out.push(p.id);
    if (p.role === 'hunter' && !p.gone) g.hunters.push(p.id);
    if (p.role === 'cub') g.double = true;
    for (const l of g.links) if (l.includes(p.id)) for (const x of l) if (by(room, x)?.alive) { g.log.push(`${nm(room, x)} ตายตามเพราะเชือกผูกชะตา`); q.push(x); }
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
  const g = room.g; g.night++; g.pick = {}; g.bite = []; g.useConv = false; g.hush = null; g.step = null; g.mute = new Set(); g.exile = new Set(); g.hide = new Set(); g.magnet = []; g.crown = null; g.plural = false; g.awake = new Set(); g.fall = {};
  g.todo = CALLS.filter(([k, , , first]) => (k === 'lovers' ? g.deck.has('cupid') : k === 'wolf' ? true : g.deck.has(k)) && (!first || g.night === 1));
  phase(room, 'night', 10, nextStep, 'เข้าสู่เวลากลางคืน ทุกคนหลับตา', 'howl');
}
function nextStep(room) {
  const g = room.g, c = g.todo.shift(); if (!c) return dawn(room);
  g.act = {}; g.stepNo = (g.stepNo || 0) + 1; g.step = { id: g.stepNo, k: c[0], name: c[1], since: Date.now() };
  // คู่รักหลับตาอยู่และยังไม่รู้ตัว จึงให้ทุกคนลืมตาเช็กพร้อมกัน ไม่นับเป็นการตื่นของบทใดบทหนึ่ง
  if (c[0] !== 'lovers') for (const p of actors(room)) g.awake.add(p.id);
  speak(room, `${c[1]} ลืมตา ${c[2]}`);
  // ไม่มีใครเหลือในบทนี้ก็เรียกเหมือนเดิม แล้วรอแบบสุ่มให้คนอื่นจับไม่ได้
  const look = ['lovers', 'mason', 'minion'].includes(c[0]);
  arm(room, sec(actors(room).length ? 4 + (c[0] === 'lovers' ? 18 : look ? 10 : room.cfg.t.night) : 8 + randomInt(look ? 5 : 11)), endStep);
}
function actors(room) {
  const g = room.g, k = g.step?.k; if (!k || g.step.sleep) return [];
  return living(room).filter(p => k === 'wolf' ? isWolf(p.role) : k === 'lovers' ? true : p.role === k);
}
const seerGone = room => !living(room).some(p => p.role === 'seer');
function job(room, p) {
  const g = room.g, k = g.step.k, all = living(room).map(x => x.id), others = all.filter(x => x !== p.id), look = info => ({ look: true, info });
  if (g.block.has(p.id) && !['lovers', 'mason', 'minion'].includes(k)) return look('คุณถูกสะกดไว้ คืนนี้ใช้พลังไม่ได้');
  switch (k) {
    case 'cupid': return { t: 'เลือกคู่รักสองคน', o: all, n: 2 };
    case 'lovers': return !g.lovers.includes(p.id) ? look('คุณไม่ได้ถูกจับคู่') : look(`คู่รักของคุณคือ ${g.lovers.filter(x => x !== p.id).map(x => nm(room, x)).join('')} ถ้าคนหนึ่งตาย อีกคนตายตาม`);
    case 'mason': { const o = room.players.filter(x => x.role === 'mason' && x !== p).map(x => x.name); return look(`พี่น้องของคุณคือ ${o.join(', ')}`); }
    case 'minion': return look(`หมาป่าคือ ${room.players.filter(x => isWolf(x.role)).map(x => x.name).join(', ')}`);
    case 'wolf': {
      if (g.sick) return look('ฝูงป่วยจากเหยื่อคืนก่อน คืนนี้ล่าไม่ได้');
      const o = others.filter(x => !isWolf(by(room, x).role) && (!g.prism || g.prism.includes(x))); if (!o.length) return look('คืนนี้มีของวิเศษขวางไว้ ฝูงล่าไม่ได้'); return { t: g.double ? 'ลูกหมาป่าตาย คืนนี้ฆ่าได้สองคน' : 'เลือกคนที่จะฆ่า', o, n: Math.min(g.double ? 2 : 1, o.length), conv: p.role === 'alpha' && g.conv };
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
  if (g.step.k === 'wolf') { const v = a.filter(p => !g.block.has(p.id)).map(p => g.act[p.id].v || []); if (!v.every(x => same(x, v[0]))) return; }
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
  const g = room.g, k = g.pick, L = [], N = id => nm(room, id); g.fall = {}; g.saved = false;
  const turn = (p, why) => { p.role = 'wolf'; p.notice = 'เมื่อคืนคุณถูกกัด ตอนนี้คุณเป็นหมาป่าแล้ว'; L.push(`${p.name} ${why}`); };
  const block = id => { const by = k.guard === id ? 'บอดี้การ์ดกันไว้ได้' : g.charm.has(id) ? 'ยันต์กันไว้ได้' : ''; if (by) { g.saved = true; L.push(by); } return by; };
  for (const id of g.bite) {
    const p = by(room, id); if (!p.alive) continue; L.push(`หมาป่าเลือก ${p.name}`);
    if (block(id)) continue;
    if (k.witch === 'heal') { g.saved = true; L.push('แม่มดช่วยไว้ได้'); }
    else if (p.role === 'cursed') turn(p, 'กลายเป็นหมาป่าเพราะคำสาป');
    else if (g.useConv) { g.useConv = false; g.conv = false; turn(p, 'ถูกจ่าฝูงเปลี่ยนเป็นหมาป่า'); }
    else if (p.armor) { p.armor = false; g.saved = true; L.push('แต่หนังเหนียวเลยรอด'); }
    else g.fall[id] = { by: 'wolf' };
  }
  if (k.killer !== undefined && by(room, k.killer).alive) { L.push(`ฆาตกรเลือก ${N(k.killer)}`); if (!block(k.killer)) g.fall[k.killer] = g.fall[k.killer] || { by: 'killer' }; }
  if (k.witch === 'heal') g.heal = false; else if (typeof k.witch === 'number') { g.poison = false; g.fall[k.witch] = g.fall[k.witch] || { by: 'witch' }; L.push(`แม่มดวางยา ${N(k.witch)}`); }
  if (k.cult !== undefined) { g.cult.add(k.cult); L.push(`${N(k.cult)} เข้าลัทธิ`); }
  g.lastGuard = k.guard ?? null; g.log.push(`คืนที่ ${g.night}: ${L.join(', ') || 'ไม่มีอะไรเกิดขึ้น'}`);
  g.charm = new Set(); g.block = new Set(); g.prism = null; g.step = null; g.day++;
  if (!room.cfg.adv) return morning(room, 'เช้าแล้ว ทุกคนลืมตา ', 'cock', 17);
  openPend(room, 'wake', Object.entries(g.fall).map(([id, f]) => [+id, f.by]), r => morning(r, '', null, 13), 'เช้าแล้ว ทุกคนลืมตา ดูมือถือของตัวเอง', 'cock', 7);
}
function morning(room, lead, fx, time) {
  const g = room.g, k = g.pick, N = id => nm(room, id), dead = Object.keys(g.fall).map(Number); g.pend = null;
  if (dead.some(id => g.fall[id].by === 'wolf' && by(room, id).role === 'sick')) g.sick = true;
  g.dead = kill(room, dead); g.lastHush = k.spell ?? null; g.hush = k.spell !== undefined && by(room, k.spell).alive ? k.spell : null;
  if (g.hush !== null) g.log.push(`${N(g.hush)} ถูกห้ามพูด`);
  g.then = 'day';
  phase(room, 'morning', time, proceed, `${lead}${g.dead.length ? 'เมื่อคืน ' + g.dead.map(N).join(' และ ') + ' เสียชีวิต' : 'เมื่อคืนไม่มีใครเสียชีวิต'}`, fx);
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
      else if (['defend', 'confirm', 'last'].includes(room.phase) && g.accused === p.id) proceedNight(room);
      else if (room.phase === 'count' && g.accused === p.id) { g.accused = null; arm(room, sec(3), proceedNight); }
      else { checkVote(room); checkStep(room); }
    }
    if (room.phase === 'hunt' && g.hunter === p.id) proceed(room);
  }
  if (room.host === p.id) { const r = humans(room), n = r.find(online) || r[0]; room.host = n ? n.id : null; }
}
function checkVote(room) {
  const g = room.g, ph = room.phase; if (ph !== 'vote' && ph !== 'confirm') return;
  if (voters(room).every(p => g.vote[p.id] !== undefined || (ph === 'confirm' && p.id === g.accused))) (ph === 'vote' ? countVote : judge)(room);
}
const need = (ok, msg) => { if (!ok) throw new Bad(msg || 'ตอนนี้กดปุ่มนี้ไม่ได้แล้ว', 409); };
const HOST = new Set(['cfg', 'start', 'skip', 'time', 'pause', 'kick', 'again', 'balance', 'bots', 'test', 'adv']);
const SKIP = ['role', 'day', 'vote', 'count', 'defend', 'confirm', 'verdict', 'morning', 'hunt'];
function action(room, me, type, b) {
  const g = room.g, ph = room.phase, c = room.cfg;
  if (HOST.has(type)) need(room.host === me.id, 'เฉพาะหัวหน้าห้องกดได้');
  switch (type) {
    case 'adv':
      need(ph === 'lobby'); if (typeof b.on === 'boolean') c.adv = b.on;
      if (RIDS.includes(b.relic)) { const off = { ...c.off, [b.relic]: !c.off[b.relic] }; need(RIDS.some(r => !off[r]), 'ต้องเหลืออย่างน้อยหนึ่งชิ้น'); c.off = off; }
      break;
    case 'relic': useRelic(room, me, b); break;
    case 'pass': need(['wake', 'last'].includes(ph) && relicJob(room, me)); g.pend[me.id].done = true; settlePend(room); break;
    case 'cfg':
      need(ph === 'lobby'); room.changes = null;
      if (b.auto) { c.custom = false; preset(room); }
      if (Number.isInteger(b.w)) { c.w = Math.min(9, Math.max(0, b.w)); c.custom = true; }
      if (PICKABLE.includes(b.role)) { c.on = { ...c.on, [b.role]: !c.on[b.role] }; c.custom = true; }
      if (Object.hasOwn(TIMES, b.time) && (b.dir === 1 || b.dir === -1)) { const [lo, hi, st] = TIMES[b.time]; c.t[b.time] = Math.min(hi, Math.max(lo, c.t[b.time] + st * b.dir)); }
      break;
    case 'bots': {
      need(ph === 'lobby'); room.changes = null;
      if (b.d === 1) addBot(room);
      else { const p = room.players.filter(x => x.bot).pop(); need(p, 'ไม่มีบอทในห้อง'); removePlayer(room, p); }
      break;
    }
    case 'test': need(solo(room), 'ใช้ได้เฉพาะตอนเล่นกับบอทคนเดียว'); if (typeof b.peek === 'boolean') room.test.peek = b.peek; if (b.role === '' || Object.hasOwn(ROLES, b.role)) room.test.role = b.role; if (b.relic === '' || RIDS.includes(b.relic)) room.test.relic = b.relic; break;
    case 'balance': need(ph === 'lobby' && room.players.length >= MIN, `ต้องมีอย่างน้อย ${MIN} คนก่อน`); room.changes = balance(room); break;
    case 'start': need(ph === 'lobby'); startGame(room); room.changes = null; break;
    case 'ready': need(ph === 'role'); g.ready.add(me.id); if (room.players.every(p => p.gone || g.ready.has(p.id))) startDay(room); break;
    case 'vote': {
      need(ph === 'vote' && me.alive && b.day === g.day); const t = by(room, b.v); need(voters(room).includes(me), 'วันนี้คุณโหวตไม่ได้'); need(b.v === 'skip' || (t && t.alive && t !== me && votable(room, t.id)), 'เลือกคนนี้ไม่ได้');
      g.vote[me.id] = b.v; checkVote(room); break;
    }
    case 'confirm': need(ph === 'confirm' && voters(room).includes(me) && me.id !== g.accused && b.day === g.day && (b.v === 'yes' || b.v === 'no')); g.vote[me.id] = b.v; checkVote(room); break;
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
    code: room.code, v: room.v, phase: ph, me: me.id, host: room.host, cfg: { w: room.cfg.w, on: room.cfg.on, custom: room.cfg.custom, t: room.cfg.t, adv: room.cfg.adv, off: room.cfg.off },
    hostGone: !!by(room, room.host) && !online(by(room, room.host)), say: room.say, paused: room.paused !== null,
    players: room.players.map(p => ({ id: p.id, name: p.name, alive: p.alive, gone: !!p.gone, on: online(p), bot: !!p.bot, relic: g && p.relic && (p.spent || end) ? p.relic : null, spent: !!p.spent, role: g && knows(p) ? p.role : g && p.known ? p.known : null, first: end ? p.first : undefined }))
  };
  if (isHost && solo(room)) { s.test = { ...room.test }; if (g && room.test.peek && !end) { s.test.all = room.players.map(p => [p.id, p.role]); s.test.log = g.log; } }
  const left = Math.max(0, room.paused ?? room.endAt - Date.now()) * SPEED;
  if (ph === 'lobby') { const n = room.players.length; s.problem = problem(n, room.cfg); s.score = score(n, room.cfg); s.fair = FAIR; s.changes = room.changes; return s; }
  s.day = g.day; s.night = g.night; s.notes = me.notes; s.notice = me.notice; s.hush = g.hush; s.mute = [...g.mute]; s.exile = [...g.exile]; s.hide = [...g.hide]; s.novote = room.players.filter(p => p.novote).map(p => p.id);
  if (g.cast) s.cast = { n: g.cast.n, by: g.cast.by, name: g.cast.name, relic: g.cast.relic, res: g.cast.res, live: casting(room) };
  if (me.relic) s.item = { id: me.relic, spent: me.spent, job: relicJob(room, me) };
  // เวลาพูดคุยขึ้นที่เครื่องหัวหน้าห้องเครื่องเดียว ช่วงอื่นขึ้นทุกเครื่อง ส่วนกลางคืนเห็นเฉพาะคนที่ถูกเรียก
  if (ph === 'night') {
    const st = g.step; s.sleep = !st || !!st.sleep; s.step = st ? st.id : 0;
    if (actors(room).includes(me)) {
      s.job = job(room, me); if (st.k === 'lovers') { s.job.pair = true; if (g.lovers.includes(me.id)) s.job.mate = g.lovers.find(x => x !== me.id); } s.mine = g.act[me.id] || null; s.left = left;
      if (st.k === 'wolf') s.pack = actors(room).filter(p => p !== me && g.act[p.id]?.v).map(p => [p.id, g.act[p.id].v]);
    }
  } else if (ph !== 'end' && ph !== 'wake' && ph !== 'last' && (ph !== 'day' || isHost)) s.left = left;
  if (ph === 'role') { s.waiting = room.players.filter(p => !p.gone && !g.ready.has(p.id)).map(p => p.id); }
  if (ph === 'vote' || ph === 'confirm') { s.waiting = voters(room).filter(p => g.vote[p.id] === undefined && !(ph === 'confirm' && p.id === g.accused)).map(p => p.id); s.picked = g.vote[me.id]; }
  if (ph === 'count') s.count = g.count;
  if (['count', 'defend', 'confirm', 'last'].includes(ph)) s.accused = g.accused;
  if (ph === 'verdict' || ph === 'last') s.verdict = g.verdict;
  if (ph === 'morning') { s.dead = g.dead; s.saved = g.saved; }
  if (ph === 'hunt') s.hunter = g.hunter;
  if (ph === 'shot') s.shot = g.shot;
  if (end) { s.win = g.win; s.log = g.log; s.lovers = g.lovers; s.cultists = [...g.cult]; }
  return s;
}
function bump(room) { room.v++; room.touched = Date.now(); for (const w of [...room.waiters]) w(); wakeBots(room); }

// ---------- HTTP ----------
const PAGE = Buffer.from(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('/*ROLES*/{}', () => JSON.stringify(ROLES)).replace('/*RELICS*/{}', () => JSON.stringify(RELICS))), PAGE_GZ = zlib.gzipSync(PAGE);
// บีบอัดก่อนส่ง วงใหญ่จะได้ไม่กินเน็ตมือถือ
function send(res, status, head, buf, zipped) {
  if (res.writableEnded || res.destroyed) return;
  const gz = /\bgzip\b/.test(res.req.headers['accept-encoding'] || '') && buf.length > 900;
  if (gz) { buf = zipped || zlib.gzipSync(buf, { level: 4 }); head['Content-Encoding'] = 'gzip'; }
  res.writeHead(status, { ...head, Vary: 'Accept-Encoding', 'Content-Length': buf.length }); res.end(res.req.method === 'HEAD' ? undefined : buf);
}
function json(res, status, body) { send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, Buffer.from(JSON.stringify(body))); }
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
      return send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' }, PAGE, PAGE_GZ);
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
    if (url === '/api/create' && Number.isInteger(b.bots)) for (let i = 0; i < Math.min(MAX - 1, b.bots); i++) addBot(room);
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
