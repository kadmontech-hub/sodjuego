const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d', { alpha: false });

const stageWrap = document.getElementById('stageWrap');
const startOverlay = document.getElementById('startOverlay');
const gameOverOverlay = document.getElementById('gameOverOverlay');
const startButton = document.getElementById('startButton');
const restartButton = document.getElementById('restartButton');

const scoreValue = document.getElementById('scoreValue');
const recordValue = document.getElementById('recordValue');
const seedValue = document.getElementById('seedValue');
const finalScore = document.getElementById('finalScore');
const finalSeeds = document.getElementById('finalSeeds');
const finalRecord = document.getElementById('finalRecord');

const ASSET_PATHS = {
  player: '/public/assets/player.png',
  trail: '/public/assets/trail.png',
  ground: '/public/assets/ground.png',
  ruido: '/public/assets/obstacle-ruido.png',
  distraccion: '/public/assets/obstacle-distraccion.png',
  miedo: '/public/assets/obstacle-miedo.png',
  semilla: '/public/assets/semilla.png'
};

const assets = {};
for (const [key, src] of Object.entries(ASSET_PATHS)) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  assets[key] = img;
}

const recordKey = 'sod-runner-record-v1';
let record = Number(localStorage.getItem(recordKey) || 0);
recordValue.textContent = pad(record);

let width = 1280;
let height = 580;
let dpr = 1;
let running = false;
let gameOver = false;
let lastTime = performance.now();
let elapsed = 0;
let distance = 0;
let seedsCollected = 0;
let speed = 420;
let groundOffset = 0;
let obstacleTimer = 0;
let obstacleDelay = 1.5;
let seedTimer = 0;
let seedDelay = 2.7;
let screenShake = 0;
let flash = 0;

const player = {
  x: 150,
  y: 0,
  vy: 0,
  size: 72,
  jumps: 0,
  grounded: true,
  rotation: 0,
  landingPulse: 0
};

let obstacles = [];
let seeds = [];
let particles = [];
let glyphs = [];

const obstacleTypes = [
  { key: 'ruido', width: 78, height: 82, hitInsetX: .2, hitInsetY: .16, weight: 4 },
  { key: 'distraccion', width: 128, height: 98, hitInsetX: .18, hitInsetY: .2, weight: 3 },
  { key: 'miedo', width: 88, height: 154, hitInsetX: .2, hitInsetY: .1, weight: 2 }
];

function pad(value) {
  return Math.max(0, Math.floor(value)).toString().padStart(5, '0');
}

function resizeCanvas() {
  const rect = stageWrap.getBoundingClientRect();
  width = Math.max(320, rect.width);
  height = Math.max(360, rect.height);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  player.size = clamp(width * 0.056, 54, 78);
  player.x = clamp(width * 0.13, 52, 180);
  if (!running || player.grounded) player.y = groundY() - player.size;
  buildGlyphField();
}

function groundY() {
  return height * (width < 760 ? 0.79 : 0.81);
}

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function buildGlyphField() {
  glyphs = [];
  const count = Math.floor((width * height) / 18000);
  const chars = ['Ø', '·', '⌁', '⟡', '∴', '◦', '┼', '◇'];
  for (let i = 0; i < count; i++) {
    glyphs.push({
      x: Math.random() * width,
      y: Math.random() * height * .72,
      speed: 7 + Math.random() * 18,
      alpha: .025 + Math.random() * .05,
      char: chars[(Math.random() * chars.length) | 0],
      size: 8 + Math.random() * 9
    });
  }
}

function resetGame() {
  distance = 0;
  seedsCollected = 0;
  speed = Math.max(360, width * .32);
  groundOffset = 0;
  obstacleTimer = 0;
  obstacleDelay = 1.35;
  seedTimer = 0;
  seedDelay = 2.2;
  screenShake = 0;
  flash = 0;
  obstacles = [];
  seeds = [];
  particles = [];
  player.y = groundY() - player.size;
  player.vy = 0;
  player.jumps = 0;
  player.grounded = true;
  player.rotation = 0;
  player.landingPulse = 0;
  gameOver = false;
  scoreValue.textContent = '00000';
  seedValue.textContent = '0';
}

function startGame() {
  resetGame();
  running = true;
  startOverlay.classList.remove('is-visible');
  gameOverOverlay.classList.remove('is-visible');
  lastTime = performance.now();
}

function endGame() {
  if (!running) return;
  running = false;
  gameOver = true;
  screenShake = 14;
  flash = 1;
  burst(player.x + player.size / 2, player.y + player.size / 2, '#ff3654', 34, 220);

  const final = Math.floor(distance);
  if (final > record) {
    record = final;
    localStorage.setItem(recordKey, String(record));
    recordValue.textContent = pad(record);
  }

  finalScore.textContent = final.toString();
  finalSeeds.textContent = seedsCollected.toString();
  finalRecord.textContent = record.toString();
  setTimeout(() => gameOverOverlay.classList.add('is-visible'), 260);
}

function jump() {
  if (!running) return;
  if (player.jumps >= 2) return; // HARD CAP: no more than 2 jumps before landing.

  const jumpPower = clamp(height * .97, 430, 610);
  player.vy = -jumpPower * (player.jumps === 0 ? 1 : .92);
  player.jumps += 1;
  player.grounded = false;

  burst(player.x + player.size * .35, player.y + player.size * .82, '#20e9ff', player.jumps === 1 ? 9 : 14, 95);
}

function handleAction(event) {
  if (event?.type === 'keydown') {
    if (!['Space', 'ArrowUp', 'KeyW'].includes(event.code)) return;
    event.preventDefault();
  }

  if (gameOver) {
    startGame();
    return;
  }
  if (!running) return;
  jump();
}

function weightedObstacle() {
  const total = obstacleTypes.reduce((sum, t) => sum + t.weight, 0);
  let roll = Math.random() * total;
  for (const type of obstacleTypes) {
    roll -= type.weight;
    if (roll <= 0) return type;
  }
  return obstacleTypes[0];
}

function spawnObstacle() {
  const base = weightedObstacle();
  const scale = clamp(width / 1280, .78, 1.08);
  const obj = {
    ...base,
    width: base.width * scale,
    height: base.height * scale,
    x: width + 40,
    y: groundY() - base.height * scale,
    bob: Math.random() * Math.PI * 2
  };
  obstacles.push(obj);
}

function spawnSeed() {
  const size = clamp(width * .037, 34, 52);
  seeds.push({
    x: width + 40,
    y: groundY() - size - (70 + Math.random() * clamp(height * .22, 70, 135)),
    size,
    phase: Math.random() * Math.PI * 2,
    collected: false
  });
}

function burst(x, y, color, count, power) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const p = (0.35 + Math.random() * .65) * power;
    particles.push({
      x, y,
      vx: Math.cos(a) * p,
      vy: Math.sin(a) * p,
      life: .3 + Math.random() * .45,
      age: 0,
      size: 1 + Math.random() * 3.2,
      color
    });
  }
}

function update(dt) {
  elapsed += dt;

  for (const g of glyphs) {
    g.x -= g.speed * dt;
    if (g.x < -20) { g.x = width + 20; g.y = Math.random() * height * .72; }
  }

  updateParticles(dt);
  if (screenShake > 0) screenShake = Math.max(0, screenShake - 40 * dt);
  if (flash > 0) flash = Math.max(0, flash - 2.8 * dt);

  if (!running) return;

  speed += dt * clamp(width * .008, 7, 13);
  distance += speed * dt * 0.022;
  groundOffset = (groundOffset + speed * dt) % Math.max(300, width * .55);

  player.vy += clamp(height * 2.85, 1450, 1900) * dt;
  player.y += player.vy * dt;
  player.rotation += (player.grounded ? -player.rotation * 10 : speed * .0028) * dt;
  player.landingPulse = Math.max(0, player.landingPulse - 3.8 * dt);

  const floor = groundY() - player.size;
  if (player.y >= floor) {
    if (!player.grounded && player.vy > 160) {
      player.landingPulse = 1;
      burst(player.x + player.size / 2, groundY() - 3, '#20e9ff', 8, 55);
    }
    player.y = floor;
    player.vy = 0;
    player.grounded = true;
    player.jumps = 0; // reset only after touching the ground.
    player.rotation *= .82;
  }

  obstacleTimer += dt;
  if (obstacleTimer >= obstacleDelay) {
    obstacleTimer = 0;
    spawnObstacle();
    const difficulty = clamp((speed - 360) / 700, 0, .55);
    obstacleDelay = .95 + Math.random() * .85 - difficulty;
  }

  seedTimer += dt;
  if (seedTimer >= seedDelay) {
    seedTimer = 0;
    if (Math.random() < .72) spawnSeed();
    seedDelay = 1.9 + Math.random() * 2.7;
  }

  for (const obstacle of obstacles) obstacle.x -= speed * dt;
  for (const seed of seeds) {
    seed.x -= speed * dt;
    seed.phase += dt * 4.5;
  }

  obstacles = obstacles.filter(o => o.x + o.width > -120);
  seeds = seeds.filter(s => !s.collected && s.x + s.size > -80);

  checkCollisions();

  scoreValue.textContent = pad(distance);
  seedValue.textContent = seedsCollected.toString();
}

function updateParticles(dt) {
  for (const p of particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(.08, dt);
    p.vy += 150 * dt;
  }
  particles = particles.filter(p => p.age < p.life);
}

function getPlayerHitbox() {
  const inset = player.size * .18;
  return {
    x: player.x + inset,
    y: player.y + inset,
    w: player.size - inset * 2,
    h: player.size - inset * 2
  };
}

function hitboxForObstacle(o) {
  const ix = o.width * o.hitInsetX;
  const iy = o.height * o.hitInsetY;
  return { x: o.x + ix, y: o.y + iy, w: o.width - ix * 2, h: o.height - iy * 1.15 };
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function checkCollisions() {
  const p = getPlayerHitbox();

  for (const o of obstacles) {
    if (overlaps(p, hitboxForObstacle(o))) {
      endGame();
      return;
    }
  }

  for (const s of seeds) {
    const inset = s.size * .25;
    const box = { x: s.x + inset, y: s.y + inset, w: s.size - inset * 2, h: s.size - inset * 2 };
    if (overlaps(p, box)) {
      s.collected = true;
      seedsCollected += 1;
      distance += 120;
      flash = .26;
      burst(s.x + s.size / 2, s.y + s.size / 2, '#f5c75a', 22, 150);
    }
  }
}

function draw() {
  ctx.save();
  if (screenShake > 0) {
    ctx.translate((Math.random() - .5) * screenShake, (Math.random() - .5) * screenShake * .5);
  }

  drawBackground();
  drawGround();
  drawSeeds();
  drawObstacles();
  drawPlayer();
  drawParticles();

  ctx.restore();

  if (flash > 0) {
    ctx.fillStyle = gameOver ? `rgba(255,44,77,${flash * .18})` : `rgba(80,230,255,${flash * .1})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawBackground() {
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#03090b');
  bg.addColorStop(.58, '#020708');
  bg.addColorStop(1, '#020404');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * .2, height * .45, 0, width * .2, height * .45, width * .65);
  glow.addColorStop(0, 'rgba(9, 90, 103, .11)');
  glow.addColorStop(.5, 'rgba(3, 28, 34, .045)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const g of glyphs) {
    ctx.globalAlpha = g.alpha;
    ctx.fillStyle = '#24cbe0';
    ctx.font = `600 ${g.size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(g.char, g.x, g.y);
  }
  ctx.restore();

  const horizon = groundY();
  ctx.strokeStyle = 'rgba(32,233,255,.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    const yy = horizon - i * height * .11;
    ctx.beginPath();
    ctx.moveTo(0, yy);
    ctx.lineTo(width, yy);
    ctx.stroke();
  }
}

function drawGround() {
  const y = groundY();
  const img = assets.ground;
  const groundH = clamp(height * .13, 64, 94);
  const tileW = Math.max(360, width * .55);
  const offset = groundOffset % tileW;

  ctx.save();
  ctx.globalAlpha = .98;
  if (img.complete && img.naturalWidth) {
    for (let x = -offset - tileW; x < width + tileW; x += tileW) {
      ctx.drawImage(img, x, y - 8, tileW, groundH);
    }
  } else {
    ctx.fillStyle = '#0a1316';
    ctx.fillRect(0, y, width, groundH);
    ctx.fillStyle = '#20e9ff';
    ctx.fillRect(0, y, width, 2);
  }
  ctx.restore();

  const line = ctx.createLinearGradient(0, 0, width, 0);
  line.addColorStop(0, 'rgba(32,233,255,0)');
  line.addColorStop(.16, 'rgba(32,233,255,.55)');
  line.addColorStop(.7, 'rgba(32,233,255,.22)');
  line.addColorStop(1, 'rgba(32,233,255,0)');
  ctx.fillStyle = line;
  ctx.fillRect(0, y, width, 1.2);
}

function drawPlayer() {
  const img = assets.player;
  const x = player.x;
  const y = player.y;
  const size = player.size;

  if (!player.grounded && assets.trail.complete && assets.trail.naturalWidth) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = player.jumps === 2 ? .35 : .23;
    const trailSize = size * (player.jumps === 2 ? 1.9 : 1.55);
    ctx.translate(x + size * .35, y + size * .72);
    ctx.rotate(-.45);
    ctx.drawImage(assets.trail, -trailSize * .68, -trailSize * .32, trailSize, trailSize);
    ctx.restore();
  }

  const pulse = 1 - player.landingPulse * .09;
  const stretch = 1 + player.landingPulse * .12;
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate(player.rotation);
  ctx.scale(stretch, pulse);

  ctx.shadowColor = 'rgba(32,233,255,.72)';
  ctx.shadowBlur = 18;
  if (img.complete && img.naturalWidth) ctx.drawImage(img, -size / 2, -size / 2, size, size);
  else {
    ctx.strokeStyle = '#20e9ff';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, size * .38, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-size * .3, size * .3); ctx.lineTo(size * .3, -size * .3); ctx.stroke();
  }
  ctx.restore();

  if (!player.grounded) {
    ctx.save();
    ctx.globalAlpha = .35;
    ctx.fillStyle = player.jumps === 2 ? '#f5c75a' : '#20e9ff';
    const dotR = 2.4;
    const start = x + size * .25;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(start + i * 9, y + size + 9, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawObstacles() {
  for (const o of obstacles) {
    const img = assets[o.key];
    ctx.save();
    ctx.shadowColor = 'rgba(255,33,65,.42)';
    ctx.shadowBlur = 18;
    if (img.complete && img.naturalWidth) ctx.drawImage(img, o.x, o.y, o.width, o.height);
    else {
      ctx.fillStyle = '#4d0b16';
      ctx.fillRect(o.x, o.y, o.width, o.height);
    }
    ctx.restore();
  }
}

function drawSeeds() {
  for (const s of seeds) {
    const bob = Math.sin(s.phase) * 7;
    const spin = s.phase * .18;
    ctx.save();
    ctx.translate(s.x + s.size / 2, s.y + s.size / 2 + bob);
    ctx.rotate(spin);
    ctx.shadowColor = 'rgba(245,199,90,.75)';
    ctx.shadowBlur = 22;
    ctx.globalAlpha = .95;
    if (assets.semilla.complete && assets.semilla.naturalWidth) ctx.drawImage(assets.semilla, -s.size / 2, -s.size / 2, s.size, s.size);
    else {
      ctx.fillStyle = '#f5c75a';
      ctx.beginPath(); ctx.arc(0, 0, s.size * .28, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawParticles() {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    const t = 1 - p.age / p.life;
    ctx.globalAlpha = t;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, .034);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

startButton.addEventListener('click', (event) => {
  event.stopPropagation();
  startGame();
});
restartButton.addEventListener('click', (event) => {
  event.stopPropagation();
  startGame();
});

canvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  handleAction(event);
});
window.addEventListener('keydown', handleAction, { passive: false });
window.addEventListener('resize', resizeCanvas);

Promise.all(Object.values(assets).map(img => new Promise(resolve => {
  if (img.complete) return resolve();
  img.onload = img.onerror = resolve;
}))).then(() => draw());

resizeCanvas();
resetGame();
requestAnimationFrame(frame);
