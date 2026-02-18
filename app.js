// ============================================
// CONCENTRIC CIRCLES — Application Logic
// Task management, interactions, persistence
// ============================================

(() => {
  'use strict';

  // ---- STATE ----
  let tasks = [];
  let selectedId = null;
  let stats = { destroyed: 0, knocked: 0 };

  const STORAGE_KEY = 'concentric-tasks';
  const STATS_KEY = 'concentric-stats';
  const DRIFT_INTERVAL = 60_000; // check drift every 60s

  // ---- DOM REFS ----
  const canvas = document.getElementById('ring-canvas');
  const statDestroyed = document.getElementById('stat-destroyed');
  const statKnocked = document.getElementById('stat-knocked');
  const statActive = document.getElementById('stat-active');
  const statOverdue = document.getElementById('stat-overdue');

  const detailPanel = document.getElementById('detail-panel');
  const detailToggle = document.getElementById('detail-toggle');
  const detailEmpty = document.getElementById('detail-empty');
  const detailInfo = document.getElementById('detail-info');
  const detailType = document.getElementById('detail-type');
  const detailTitle = document.getElementById('detail-title');
  const detailRing = document.getElementById('detail-ring');
  const detailStatus = document.getElementById('detail-status');
  const detailKnockbacks = document.getElementById('detail-knockbacks');
  const detailKnockbackRow = document.getElementById('detail-knockback-row');
  const detailInterval = document.getElementById('detail-interval');
  const detailIntervalRow = document.getElementById('detail-interval-row');
  const detailCreated = document.getElementById('detail-created');
  const detailHandled = document.getElementById('detail-handled');
  const detailHandledRow = document.getElementById('detail-handled-row');
  const btnFireDetail = document.getElementById('btn-fire-detail');
  const btnDeleteDetail = document.getElementById('btn-delete-detail');

  const addFab = document.getElementById('add-task-fab');
  const addModal = document.getElementById('add-modal');
  const modalClose = document.getElementById('modal-close');
  const addForm = document.getElementById('add-form');
  const taskTitleInput = document.getElementById('task-title');
  const intervalGroup = document.getElementById('interval-group');
  const taskIntervalSelect = document.getElementById('task-interval');
  const firePrompt = document.getElementById('fire-prompt');

  const zoomIn = document.getElementById('zoom-in');
  const zoomOut = document.getElementById('zoom-out');
  const zoomReset = document.getElementById('zoom-reset');

  // Form state
  let formType = 'oneoff';
  let formRing = 5;

  // ---- INIT ----
  function init() {
    loadState();
    Engine.init(canvas);
    assignTaskAngles();
    Engine.setTasks(tasks);

    bindEvents();
    updateStats();
    startDriftTimer();
    requestAnimationFrame(loop);
  }

  // ---- PERSISTENCE ----
  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) tasks = JSON.parse(saved);
      const savedStats = localStorage.getItem(STATS_KEY);
      if (savedStats) stats = JSON.parse(savedStats);
    } catch (e) {
      console.warn('Failed to load state:', e);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    } catch (e) {
      console.warn('Failed to save state:', e);
    }
  }

  // ---- TASK MANAGEMENT ----
  function addTask(title, type, ring, interval) {
    const task = {
      id: Date.now() + Math.random(),
      title,
      type,
      ring: Math.max(1, Math.min(5, ring)),
      originRing: Math.max(1, Math.min(5, ring)),
      knockbacks: 0,
      createdAt: Date.now(),
      lastHandledAt: null,
      interval: type === 'recurring' ? (interval || 7) : null,
      angle: Math.random() * Math.PI * 2,
      ringFrac: Math.random(),
      phaseOffset: Math.random() * Math.PI * 2,
    };
    tasks.push(task);
    Engine.setTasks(tasks);
    saveState();
    updateStats();
    return task;
  }

  function fireAtTask(taskId) {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    Engine.fireProjectile(task, (t, impactX, impactY) => {
      // Use impact coords (where projectile landed) for particles
      if (t.type === 'oneoff') {
        // Destroy
        Engine.spawnDestroyParticles(impactX, impactY);
        SFX.fireDestroy();
        tasks = tasks.filter(x => x.id !== t.id);
        stats.destroyed++;
        if (selectedId === t.id) {
          selectedId = null;
          updateDetailPanel();
        }
      } else {
        // Knockback
        Engine.spawnKnockbackParticles(impactX, impactY);
        SFX.fireKnockback();
        t.knockbacks++;
        t.lastHandledAt = Date.now();
        t.ring = Math.min(5, t.ring + 2); // knock back 2 rings
        t.originRing = t.ring; // store where drift starts from
        t.ringFrac = Math.random();
        t.angle += (Math.random() - 0.5) * 1.2; // shuffle angle
        stats.knocked++;
        if (selectedId === t.id) updateDetailPanel();
      }

      Engine.setTasks(tasks);
      saveState();
      updateStats();
    });
  }

  function deleteTask(taskId) {
    tasks = tasks.filter(t => t.id !== taskId);
    if (selectedId === taskId) {
      selectedId = null;
      updateDetailPanel();
    }
    Engine.setTasks(tasks);
    saveState();
    updateStats();
  }

  // Assign angles spread out to avoid overlap
  function assignTaskAngles() {
    const byRing = {};
    for (const t of tasks) {
      if (!byRing[t.ring]) byRing[t.ring] = [];
      byRing[t.ring].push(t);
    }
    for (const ring in byRing) {
      const group = byRing[ring];
      const step = (Math.PI * 2) / Math.max(group.length, 1);
      const offset = Math.random() * Math.PI * 2;
      group.forEach((t, i) => {
        if (t.angle === undefined) {
          t.angle = offset + step * i + (Math.random() - 0.5) * 0.3;
        }
        if (t.ringFrac === undefined) {
          t.ringFrac = Math.random();
        }
      });
    }
  }

  // Drift tasks inward over time
  function driftTasks() {
    const now = Date.now();
    let changed = false;

    for (const task of tasks) {
      if (task.ring <= 0) continue;

      // Determine drift rate based on task
      let driftDays;
      if (task.type === 'recurring' && task.interval) {
        driftDays = task.interval; // drift one ring per interval
      } else {
        driftDays = 7; // one-off tasks drift inward every 7 days
      }

      const msPerRing = driftDays * 24 * 60 * 60 * 1000;
      const referenceTime = task.lastHandledAt || task.createdAt;
      const elapsed = now - referenceTime;
      const ringsToMove = Math.floor(elapsed / msPerRing);

      if (ringsToMove > 0) {
        // Use originRing (where drift started from) instead of current ring
        const startRing = task.originRing || task.ring;
        const newRing = Math.max(0, startRing - ringsToMove);

        if (newRing !== task.ring) {
          const wasNotOverdue = task.ring > 0;
          task.ring = newRing;
          changed = true;

          if (task.ring === 0 && wasNotOverdue) {
            SFX.warning();
          }
        }
      }
    }

    if (changed) {
      Engine.setTasks(tasks);
      saveState();
      updateStats();
      if (selectedId) updateDetailPanel();
    }
  }

  function startDriftTimer() {
    driftTasks(); // initial check
    setInterval(driftTasks, DRIFT_INTERVAL);
  }

  // ---- UI UPDATES ----
  function updateStats() {
    statDestroyed.textContent = stats.destroyed;
    statKnocked.textContent = stats.knocked;
    statActive.textContent = tasks.filter(t => t.ring > 0).length;
    const overdue = tasks.filter(t => t.ring === 0).length;
    statOverdue.textContent = overdue;
  }

  function updateDetailPanel() {
    if (selectedId === null) {
      detailEmpty.classList.remove('hidden');
      detailInfo.classList.add('hidden');
      firePrompt.classList.add('hidden');
      return;
    }

    const task = tasks.find(t => t.id === selectedId);
    if (!task) {
      selectedId = null;
      updateDetailPanel();
      return;
    }

    detailEmpty.classList.add('hidden');
    detailInfo.classList.remove('hidden');
    firePrompt.classList.remove('hidden');

    // Open panel if collapsed
    detailPanel.classList.remove('collapsed');

    detailType.textContent = task.type === 'recurring' ? 'RECURRING' : 'ONE-OFF';
    detailType.className = 'detail-type-badge ' + task.type;
    detailTitle.textContent = task.title;

    const zoneNames = ['OVERDUE', 'CRITICAL', 'IMMINENT', 'INCOMING', 'APPROACHING', 'DISTANT'];
    detailRing.textContent = `${zoneNames[task.ring] || 'UNKNOWN'} (${task.ring})`;
    detailRing.style.color = [
      '#ff0a30', '#ff2e4c', '#ff6b35', '#f0c040', '#3de8a0', '#2aa4f0'
    ][task.ring] || '#c8d0dc';

    detailStatus.textContent = task.ring === 0 ? 'OVERDUE' : 'ACTIVE';
    detailStatus.style.color = task.ring === 0 ? '#ff2e4c' : '#3de8a0';

    if (task.type === 'recurring') {
      detailKnockbackRow.style.display = '';
      detailKnockbacks.textContent = task.knockbacks;
      detailIntervalRow.style.display = '';
      const intervalLabels = { 1: 'Day', 7: 'Week', 14: '2 Weeks', 30: 'Month', 90: 'Quarter', 365: 'Year' };
      detailInterval.textContent = intervalLabels[task.interval] || `${task.interval} days`;
    } else {
      detailKnockbackRow.style.display = 'none';
      detailIntervalRow.style.display = 'none';
    }

    detailCreated.textContent = formatDate(task.createdAt);

    if (task.lastHandledAt) {
      detailHandledRow.style.display = '';
      detailHandled.textContent = formatDate(task.lastHandledAt);
    } else {
      detailHandledRow.style.display = 'none';
    }
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const now = new Date();
    const diff = now - d;
    if (diff < 60_000) return 'Just now';
    if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
    if (diff < 604800_000) return `${Math.floor(diff / 86400_000)}d ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function selectTask(task) {
    if (task && task.id === selectedId) {
      // Already selected — fire
      fireAtTask(task.id);
      return;
    }

    selectedId = task ? task.id : null;
    Engine.setSelected(selectedId);
    updateDetailPanel();
    if (task) SFX.select();
  }

  // ---- EVENTS ----
  function bindEvents() {
    // Canvas click
    canvas.addEventListener('click', (e) => {
      SFX.resume();
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = Engine.hitTest(x, y);
      selectTask(hit);
    });

    // Keyboard
    document.addEventListener('keydown', (e) => {
      SFX.resume();

      if (e.key === ' ' || e.key === 'Enter') {
        if (selectedId && !addModal.classList.contains('hidden')) return;
        if (selectedId) {
          e.preventDefault();
          fireAtTask(selectedId);
        }
      }

      if (e.key === 'Escape') {
        if (!addModal.classList.contains('hidden')) {
          closeModal();
        } else if (selectedId) {
          selectTask(null);
        }
      }

      if (e.key === 'n' && !isInputFocused()) {
        e.preventDefault();
        openModal();
      }

      if (e.key === 'Tab' && !isInputFocused()) {
        e.preventDefault();
        cycleSelection(e.shiftKey ? -1 : 1);
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId && !isInputFocused()) {
          e.preventDefault();
          deleteTask(selectedId);
        }
      }
    });

    // Detail panel toggle
    detailToggle.addEventListener('click', () => {
      detailPanel.classList.toggle('collapsed');
    });

    // Detail panel actions
    btnFireDetail.addEventListener('click', () => {
      if (selectedId) fireAtTask(selectedId);
    });

    btnDeleteDetail.addEventListener('click', () => {
      if (selectedId) deleteTask(selectedId);
    });

    // FAB
    addFab.addEventListener('click', () => {
      SFX.resume();
      openModal();
    });

    // Modal
    modalClose.addEventListener('click', closeModal);
    addModal.addEventListener('click', (e) => {
      if (e.target === addModal) closeModal();
    });

    // Type toggle
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        formType = btn.dataset.type;
        intervalGroup.style.display = formType === 'recurring' ? '' : 'none';
      });
    });

    // Ring selector
    document.querySelectorAll('.ring-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.ring-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        formRing = parseInt(btn.dataset.ring);
      });
    });

    // Form submit
    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = taskTitleInput.value.trim();
      if (!title) return;

      const interval = formType === 'recurring' ? parseInt(taskIntervalSelect.value) : null;
      addTask(title, formType, formRing, interval);
      SFX.deploy();
      closeModal();
    });

    // Zoom
    zoomIn.addEventListener('click', () => Engine.setZoom(Engine.getZoom() + 0.2));
    zoomOut.addEventListener('click', () => Engine.setZoom(Engine.getZoom() - 0.2));
    zoomReset.addEventListener('click', () => Engine.setZoom(1));

    // Mouse wheel zoom
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      Engine.setZoom(Engine.getZoom() + delta);
    }, { passive: false });
  }

  function isInputFocused() {
    const el = document.activeElement;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  }

  function cycleSelection(dir) {
    if (tasks.length === 0) return;
    if (selectedId === null) {
      selectTask(tasks[0]);
      return;
    }
    const idx = tasks.findIndex(t => t.id === selectedId);
    const next = (idx + dir + tasks.length) % tasks.length;
    selectTask(tasks[next]);
  }

  function openModal() {
    addModal.classList.remove('hidden');
    taskTitleInput.value = '';
    taskTitleInput.focus();
  }

  function closeModal() {
    addModal.classList.add('hidden');
    // Reset form
    formType = 'oneoff';
    formRing = 5;
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('.type-btn[data-type="oneoff"]').classList.add('active');
    document.querySelectorAll('.ring-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('.ring-btn[data-ring="5"]').classList.add('active');
    intervalGroup.style.display = 'none';
    taskIntervalSelect.value = '7'; // reset interval to default (Weekly)
  }

  // ---- RENDER LOOP ----
  let lastTime = 0;

  function loop(timestamp) {
    const dt = lastTime ? (timestamp - lastTime) / 1000 : 0.016;
    lastTime = timestamp;

    // Slowly orbit tasks
    for (const task of tasks) {
      const speed = 0.02 + (6 - task.ring) * 0.005; // inner rings orbit faster
      task.angle += speed * dt;
    }

    Engine.render(dt);
    requestAnimationFrame(loop);
  }

  // ---- SEED DATA (if empty) ----
  function seedIfEmpty() {
    if (tasks.length > 0) return;
    addTask('Buy groceries', 'oneoff', 3, null);
    addTask('Change oil in car', 'recurring', 4, 90);
    addTask('Review quarterly goals', 'recurring', 5, 90);
    addTask('Fix leaky faucet', 'oneoff', 2, null);
    addTask('Water plants', 'recurring', 3, 7);
    addTask('Pay rent', 'recurring', 4, 30);
    addTask('Dentist appointment', 'oneoff', 5, null);
    addTask('Back up photos', 'recurring', 5, 30);
  }

  init();
  seedIfEmpty();
})();
