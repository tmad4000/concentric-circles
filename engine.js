// ============================================
// CONCENTRIC CIRCLES — Canvas Rendering Engine
// Draws rings, tasks, turret, particles, effects
// ============================================

const Engine = (() => {
  const NUM_RINGS = 6; // 0 (center/overdue) through 5 (distant)
  const RING_COLORS = [
    '#ff0a30', // 0 — overdue
    '#ff2e4c', // 1 — critical
    '#ff6b35', // 2 — imminent
    '#f0c040', // 3 — incoming
    '#3de8a0', // 4 — approaching
    '#2aa4f0', // 5 — distant
  ];
  const ONEOFF_COLOR = '#3de8a0';
  const RECURRING_COLOR = '#a78bfa';

  let canvas, ctx;
  let width, height, cx, cy;
  let maxRadius;
  let dpr = 1;

  // State
  let tasks = [];
  let selectedId = null;
  let turretAngle = 0;
  let targetAngle = 0;
  let zoom = 1;
  let panX = 0, panY = 0;
  let time = 0;

  // Particles
  let particles = [];

  // Projectiles (laser shots)
  let projectiles = [];

  // Ring pulse phase offsets
  const ringPhases = Array.from({ length: NUM_RINGS }, () => Math.random() * Math.PI * 2);

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = width / 2;
    cy = height / 2;
    maxRadius = Math.min(cx, cy) * 0.82;
  }

  function setTasks(t) { tasks = t; }
  function setSelected(id) { selectedId = id; }
  function getZoom() { return zoom; }
  function setZoom(z) { zoom = Math.max(0.5, Math.min(3, z)); }

  // Get the canvas-space position of a task
  function getTaskPos(task) {
    const ringRadius = getRingRadius(task.ring, task.ringFrac || 0);
    const angle = task.angle || 0;
    const x = cx + panX + Math.cos(angle) * ringRadius * zoom;
    const y = cy + panY + Math.sin(angle) * ringRadius * zoom;
    return { x, y };
  }

  function getRingRadius(ring, frac = 0) {
    // Ring 0 is center, ring 5 is outermost
    // Each ring is a band; frac 0..1 within the band
    const innerR = (ring / NUM_RINGS) * maxRadius;
    const outerR = ((ring + 1) / NUM_RINGS) * maxRadius;
    return innerR + (outerR - innerR) * (0.3 + frac * 0.4);
  }

  function getRingBoundary(ring) {
    return ((ring + 1) / NUM_RINGS) * maxRadius;
  }

  // Hit test: which task is at this screen position?
  function hitTest(screenX, screenY) {
    const hitRadius = 18;
    let closest = null;
    let closestDist = Infinity;

    for (const task of tasks) {
      const pos = getTaskPos(task);
      const dx = screenX - pos.x;
      const dy = screenY - pos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < hitRadius * zoom && dist < closestDist) {
        closest = task;
        closestDist = dist;
      }
    }
    return closest;
  }

  // Spawn particles
  function spawnDestroyParticles(x, y) {
    for (let i = 0; i < 24; i++) {
      const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.3;
      const speed = 1.5 + Math.random() * 3;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: 0.015 + Math.random() * 0.015,
        size: 2 + Math.random() * 3,
        color: ONEOFF_COLOR,
      });
    }
    // Inner flash
    particles.push({
      x, y, vx: 0, vy: 0,
      life: 1, decay: 0.04,
      size: 30, color: '#ffffff',
      type: 'flash',
    });
  }

  function spawnKnockbackParticles(x, y) {
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.4;
      const speed = 1 + Math.random() * 2;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: 0.02 + Math.random() * 0.01,
        size: 2 + Math.random() * 2,
        color: RECURRING_COLOR,
      });
    }
  }

  // Fire projectile from turret to target
  function fireProjectile(targetTask, callback) {
    const pos = getTaskPos(targetTask);
    const startX = cx + panX;
    const startY = cy + panY;
    projectiles.push({
      x: startX, y: startY,
      tx: pos.x, ty: pos.y,
      progress: 0,
      speed: 0.08,
      task: targetTask,
      callback,
    });
  }

  // ---- RENDER ----
  function render(dt) {
    time += dt;
    ctx.clearRect(0, 0, width, height);

    ctx.save();

    // Background gradient
    const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxRadius * zoom * 1.2);
    bgGrad.addColorStop(0, '#0f1218');
    bgGrad.addColorStop(0.5, '#0b0d12');
    bgGrad.addColorStop(1, '#080a0e');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Draw grid dots (subtle background texture)
    drawGridDots();

    // Draw rings
    drawRings();

    // Draw tasks
    drawTasks();

    // Draw turret
    drawTurret();

    // Draw projectiles
    drawProjectiles(dt);

    // Draw particles
    drawParticles(dt);

    ctx.restore();
  }

  function drawGridDots() {
    const spacing = 40 * zoom;
    const offsetX = (cx + panX) % spacing;
    const offsetY = (cy + panY) % spacing;

    ctx.fillStyle = 'rgba(61, 232, 160, 0.03)';
    for (let x = offsetX; x < width; x += spacing) {
      for (let y = offsetY; y < height; y += spacing) {
        ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
      }
    }
  }

  function drawRings() {
    for (let i = 1; i <= NUM_RINGS; i++) {
      const r = getRingBoundary(i - 1) * zoom;
      const color = RING_COLORS[i - 1] || RING_COLORS[RING_COLORS.length - 1];
      const pulse = Math.sin(time * 1.5 + ringPhases[i - 1]) * 0.3 + 0.7;

      // Ring fill (very subtle)
      if (i <= 2) {
        ctx.beginPath();
        ctx.arc(cx + panX, cy + panY, r, 0, Math.PI * 2);
        const prevR = i > 1 ? getRingBoundary(i - 2) * zoom : 0;
        if (prevR > 0) {
          ctx.arc(cx + panX, cy + panY, prevR, Math.PI * 2, 0, true);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(255, 46, 76, ${0.02 * pulse})`;
        ctx.fill();
      }

      // Ring stroke
      ctx.beginPath();
      ctx.arc(cx + panX, cy + panY, r, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRGBA(color, 0.12 + 0.06 * pulse);
      ctx.lineWidth = 1;
      ctx.stroke();

      // Glow ring
      ctx.beginPath();
      ctx.arc(cx + panX, cy + panY, r, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRGBA(color, 0.04 * pulse);
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Sweeping radar line
    const sweepAngle = time * 0.4;
    const sweepR = maxRadius * zoom;
    ctx.beginPath();
    ctx.moveTo(cx + panX, cy + panY);
    ctx.lineTo(
      cx + panX + Math.cos(sweepAngle) * sweepR,
      cy + panY + Math.sin(sweepAngle) * sweepR
    );
    const sweepGrad = ctx.createLinearGradient(
      cx + panX, cy + panY,
      cx + panX + Math.cos(sweepAngle) * sweepR,
      cy + panY + Math.sin(sweepAngle) * sweepR
    );
    sweepGrad.addColorStop(0, 'rgba(61, 232, 160, 0.08)');
    sweepGrad.addColorStop(1, 'rgba(61, 232, 160, 0)');
    ctx.strokeStyle = sweepGrad;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Sweep cone (fading trail)
    ctx.beginPath();
    ctx.moveTo(cx + panX, cy + panY);
    ctx.arc(cx + panX, cy + panY, sweepR, sweepAngle - 0.3, sweepAngle);
    ctx.closePath();
    const coneGrad = ctx.createRadialGradient(cx + panX, cy + panY, 0, cx + panX, cy + panY, sweepR);
    coneGrad.addColorStop(0, 'rgba(61, 232, 160, 0.03)');
    coneGrad.addColorStop(1, 'rgba(61, 232, 160, 0)');
    ctx.fillStyle = coneGrad;
    ctx.fill();
  }

  function drawTasks() {
    for (const task of tasks) {
      const pos = getTaskPos(task);
      const isSelected = task.id === selectedId;
      const color = task.type === 'recurring' ? RECURRING_COLOR : ONEOFF_COLOR;
      const baseSize = (8 + (task.ring <= 1 ? 3 : 0)) * zoom;
      const pulse = Math.sin(time * 3 + (task.phaseOffset || 0)) * 0.15 + 0.85;

      // Overdue glow
      if (task.ring === 0) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, baseSize * 2.5 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 10, 48, 0.08)';
        ctx.fill();
      }

      // Outer glow
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, baseSize * 1.8, 0, Math.PI * 2);
      ctx.fillStyle = hexToRGBA(color, 0.06 * pulse);
      ctx.fill();

      // Selection ring
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, baseSize * 2, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRGBA(color, 0.4 + Math.sin(time * 4) * 0.2);
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.lineDashOffset = -time * 20;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Task dot
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, baseSize * pulse, 0, Math.PI * 2);
      const dotGrad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, baseSize);
      dotGrad.addColorStop(0, color);
      dotGrad.addColorStop(1, hexToRGBA(color, 0.4));
      ctx.fillStyle = dotGrad;
      ctx.fill();

      // Center bright spot
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, baseSize * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.7 * pulse;
      ctx.fill();
      ctx.globalAlpha = 1;

      // Recurring indicator (small ring)
      if (task.type === 'recurring') {
        ctx.beginPath();
        const arcStart = -Math.PI / 2;
        const arcEnd = arcStart + Math.PI * 1.5;
        ctx.arc(pos.x, pos.y, baseSize * 1.3, arcStart, arcEnd);
        ctx.strokeStyle = hexToRGBA(RECURRING_COLOR, 0.35);
        ctx.lineWidth = 1;
        ctx.stroke();

        // Arrow head
        const ax = pos.x + Math.cos(arcEnd) * baseSize * 1.3;
        const ay = pos.y + Math.sin(arcEnd) * baseSize * 1.3;
        ctx.beginPath();
        ctx.moveTo(ax + 3, ay - 2);
        ctx.lineTo(ax, ay + 3);
        ctx.lineTo(ax - 3, ay - 1);
        ctx.strokeStyle = hexToRGBA(RECURRING_COLOR, 0.35);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Knockback count (for recurring)
      if (task.type === 'recurring' && task.knockbacks > 0) {
        ctx.font = `${9 * zoom}px 'Share Tech Mono', monospace`;
        ctx.fillStyle = hexToRGBA(RECURRING_COLOR, 0.7);
        ctx.textAlign = 'center';
        ctx.fillText(`×${task.knockbacks}`, pos.x, pos.y - baseSize * 1.8);
      }

      // Task label
      if (zoom >= 0.8 || isSelected) {
        ctx.font = `${10 * zoom}px 'Oxanium', sans-serif`;
        ctx.fillStyle = hexToRGBA('#c8d0dc', isSelected ? 0.9 : 0.5);
        ctx.textAlign = 'center';
        const label = task.title.length > 18 ? task.title.slice(0, 17) + '…' : task.title;
        ctx.fillText(label, pos.x, pos.y + baseSize * 2.2);
      }
    }
  }

  function drawTurret() {
    const tX = cx + panX;
    const tY = cy + panY;
    const size = 14 * zoom;

    // Smoothly rotate turret toward target
    if (selectedId !== null) {
      const task = tasks.find(t => t.id === selectedId);
      if (task) {
        const pos = getTaskPos(task);
        targetAngle = Math.atan2(pos.y - tY, pos.x - tX);
      }
    }

    // Lerp angle
    let diff = targetAngle - turretAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    turretAngle += diff * 0.08;

    // Turret base (concentric circles)
    ctx.beginPath();
    ctx.arc(tX, tY, size * 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(61, 232, 160, 0.03)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(61, 232, 160, 0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tX, tY, size * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(61, 232, 160, 0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Turret body
    ctx.save();
    ctx.translate(tX, tY);
    ctx.rotate(turretAngle);

    // Barrel
    ctx.beginPath();
    ctx.moveTo(0, -2.5 * zoom);
    ctx.lineTo(size * 2, -1.5 * zoom);
    ctx.lineTo(size * 2, 1.5 * zoom);
    ctx.lineTo(0, 2.5 * zoom);
    ctx.closePath();
    ctx.fillStyle = 'rgba(61, 232, 160, 0.2)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(61, 232, 160, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Muzzle tip glow
    const muzzlePulse = Math.sin(time * 5) * 0.3 + 0.7;
    ctx.beginPath();
    ctx.arc(size * 2, 0, 2.5 * zoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(61, 232, 160, ${0.5 * muzzlePulse})`;
    ctx.fill();

    ctx.restore();

    // Center dot
    ctx.beginPath();
    ctx.arc(tX, tY, size * 0.55, 0, Math.PI * 2);
    const cGrad = ctx.createRadialGradient(tX, tY, 0, tX, tY, size * 0.55);
    cGrad.addColorStop(0, '#3de8a0');
    cGrad.addColorStop(1, 'rgba(61, 232, 160, 0.3)');
    ctx.fillStyle = cGrad;
    ctx.fill();
  }

  function drawProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.progress += p.speed;

      const x = p.x + (p.tx - p.x) * p.progress;
      const y = p.y + (p.ty - p.y) * p.progress;

      // Trail
      const trailLen = 0.15;
      const tp = Math.max(0, p.progress - trailLen);
      const tx = p.x + (p.tx - p.x) * tp;
      const ty = p.y + (p.ty - p.y) * tp;

      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      const trailGrad = ctx.createLinearGradient(tx, ty, x, y);
      trailGrad.addColorStop(0, 'rgba(61, 232, 160, 0)');
      trailGrad.addColorStop(1, 'rgba(61, 232, 160, 0.8)');
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = 2 * zoom;
      ctx.stroke();

      // Head glow
      ctx.beginPath();
      ctx.arc(x, y, 4 * zoom, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.fill();

      if (p.progress >= 1) {
        projectiles.splice(i, 1);
        if (p.callback) p.callback(p.task, p.tx, p.ty); // pass impact coords
      }
    }
  }

  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.life -= p.decay;

      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }

      if (p.type === 'flash') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${p.life * 0.4})`;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fillStyle = hexToRGBA(p.color, p.life * 0.8);
        ctx.fill();
      }
    }
  }

  // Utility
  function hexToRGBA(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  return {
    init,
    resize,
    render,
    setTasks,
    setSelected,
    hitTest,
    getTaskPos,
    getRingRadius,
    getZoom,
    setZoom,
    spawnDestroyParticles,
    spawnKnockbackParticles,
    fireProjectile,
    NUM_RINGS,
  };
})();
