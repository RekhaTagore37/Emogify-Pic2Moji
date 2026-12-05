(() => {
const $ = id => document.getElementById(id);
const screens = ['upload', 'options', 'loading', 'result'];
const show = n => screens.forEach(s => $('screen-' + s).classList.toggle('hidden', s !== n));
const st = { file: null, url: null, coll: 'all', bg: '#0a0818', out: null };

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 4500); }

/* ---------- upload ---------- */
const OK = ['image/jpeg', 'image/png', 'image/webp'];
function take(f) {
  if (!f) return;
  if (!OK.includes(f.type)) return toast('Unsupported file. Use a JPG, PNG or WEBP image.');
  if (f.size > 12 * 1024 * 1024) return toast('That file is over 12 MB. Choose a smaller image.');
  if (st.url) URL.revokeObjectURL(st.url);
  st.file = f; st.url = URL.createObjectURL(f);
  $('thumb').src = st.url; $('before').src = st.url; show('options');
}
const drop = $('drop');
$('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => take(e.dataTransfer.files[0]));
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => { e.preventDefault(); if (!drop.contains(e.target) && e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });

/* ---------- options ---------- */
$('density').oninput = e => $('dval').textContent = e.target.value;
function chips(id, key, cb) {
  $(id).addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    $(id).querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
    st[key] = b.dataset.v; cb && cb();
  });
}
chips('collections', 'coll'); chips('bgs', 'bg');
$('bgcustom').oninput = e => { $('bgs').querySelectorAll('.chip').forEach(c => c.classList.remove('on')); st.bg = e.target.value; };

/* ---------- convert ---------- */
const msgs = ['Building the palette', 'Matching colours', 'Placing emojis', 'Polishing the mosaic'];
async function generate() {
  if (!st.file) return;
  show('loading'); let i = 0; $('lmsg').textContent = msgs[0];
  const iv = setInterval(() => $('lmsg').textContent = msgs[Math.min(++i, 3)], 1400);
  const fd = new FormData();
  fd.append('image', st.file); fd.append('density', $('density').value);
  fd.append('collection', st.coll); fd.append('bg', st.bg); fd.append('boost', $('boost').checked ? '1' : '0');
  try {
    const r = await fetch('/api/convert', { method: 'POST', body: fd });
    if (!r.ok) { let m = 'Conversion failed.'; try { m = (await r.json()).error || m; } catch {} throw new Error(m); }
    const [grid, count, uniq, size] = (r.headers.get('X-Emojify-Meta') || '').split('|');
    const blob = await r.blob();
    if (st.out) URL.revokeObjectURL(st.out);
    st.out = URL.createObjectURL(blob);
    $('after').src = st.out; $('dl').href = st.out;
    $('after').onload = () => { setSplit(50); show('result'); };
    $('meta').textContent = `${Number(count).toLocaleString()} emojis · ${uniq} different · ${size}px PNG`;
  } catch (err) { toast(err.message === 'Failed to fetch' ? 'Cannot reach the server. Is it running?' : err.message); show('options'); }
  finally { clearInterval(iv); }
}
$('go').onclick = generate; $('regen').onclick = () => show('options');
const reset = () => { st.file = null; show('upload'); };
$('reset1').onclick = reset; $('reset2').onclick = reset;

/* ---------- before / after slider ---------- */
const cmp = $('cmp'); let dragging = false;
function setSplit(p) {
  p = Math.max(0, Math.min(100, p));
  $('handle').style.left = p + '%'; cmp.querySelector('.before').style.clipPath = `inset(0 ${100 - p}% 0 0)`;
}
const move = x => { const r = cmp.getBoundingClientRect(); setSplit((x - r.left) / r.width * 100); };
cmp.addEventListener('pointerdown', e => { dragging = true; cmp.setPointerCapture(e.pointerId); move(e.clientX); });
cmp.addEventListener('pointermove', e => dragging && move(e.clientX));
cmp.addEventListener('pointerup', () => dragging = false);

/* ---------- floating emojis reacting to mouse ---------- */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouse = { x: -999, y: -999 };
const E = ['😀', '😍', '🤩', '🦄', '🐼', '🍕', '🍓', '🌈', '💜', '✨', '🔥', '🌸', '🎨', '📸', '🪄', '🦋', '🍩', '🌙'];
const n = Math.min(26, Math.floor(innerWidth / 50)), items = [];
for (let i = 0; i < n; i++) {
  const el = document.createElement('span'), s = 22 + Math.random() * 38;
  el.textContent = E[i % E.length]; el.style.fontSize = s + 'px'; el.style.opacity = .35 + Math.random() * .4;
  $('float').appendChild(el);
  items.push({ el, s, x: Math.random() * innerWidth, y: Math.random() * innerHeight, vx: (Math.random() - .5) * .4, vy: (Math.random() - .5) * .4, r: Math.random() * 360, vr: (Math.random() - .5) * .6 });
}
/* ---------- cursor + trail ---------- */
const cv = $('trail'), ctx = cv.getContext('2d'), cur = $('cursor'), pts = [];
const size = () => { cv.width = innerWidth; cv.height = innerHeight; }; size(); addEventListener('resize', size);
const fine = matchMedia('(pointer: fine)').matches;
if (fine) document.body.classList.add('fine');
addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (fine) { cur.style.opacity = 1; cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; if (!reduce) pts.push({ x: e.clientX, y: e.clientY, a: 1 }); }
});
document.addEventListener('mouseover', e => cur.classList.toggle('big', !!e.target.closest('button,a,label,.chip,.cmp,input')));
document.addEventListener('mouseleave', () => cur.style.opacity = 0);
function frame() {
  for (const o of items) {
    const dx = o.x - mouse.x, dy = o.y - mouse.y, d = Math.hypot(dx, dy);
    if (d < 170) { const f = (170 - d) / 170 * 1.2; o.vx += dx / (d || 1) * f; o.vy += dy / (d || 1) * f; }
    o.vx *= .96; o.vy *= .96; o.vx += (Math.random() - .5) * .02; o.vy += (Math.random() - .5) * .02;
    o.x += o.vx; o.y += o.vy; o.r += o.vr + o.vx;
    if (o.x < -60) o.x = innerWidth + 40; if (o.x > innerWidth + 60) o.x = -40;
    if (o.y < -60) o.y = innerHeight + 40; if (o.y > innerHeight + 60) o.y = -40;
    o.el.style.transform = `translate(${o.x}px,${o.y}px) rotate(${o.r}deg)`;
  }
  ctx.clearRect(0, 0, cv.width, cv.height);
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]; p.a -= .035;
    if (p.a <= 0) { pts.splice(i, 1); continue; }
    ctx.beginPath(); ctx.arc(p.x, p.y, 3 + p.a * 9, 0, 6.283);
    ctx.fillStyle = `hsla(${260 + (1 - p.a) * 90},95%,65%,${p.a * .55})`; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 16; ctx.fill();
  }
  requestAnimationFrame(frame);
}
if (!reduce) frame(); else items.forEach(o => o.el.style.transform = `translate(${o.x}px,${o.y}px)`);
})();
