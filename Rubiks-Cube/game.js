(() => {
  "strict";

  const canvas = document.getElementById("cube");
  const ctx = canvas.getContext("2d");
  const sizeSelect = document.getElementById("size");
  const timerEl = document.getElementById("timer");
  const movesEl = document.getElementById("moves");
  const statusEl = document.getElementById("status");
  const scrambleButton = document.getElementById("scramble");
  const resetButton = document.getElementById("reset");
  const undoButton = document.getElementById("undo");
  const turnsEl = document.getElementById("turns");
  const soundButton = document.getElementById("sound");

  const colors = {
    "U": "#f7f8fa",
    "D": "#ffd21c",
    "F": "#24bd67",
    "B": "#3978df",
    "L": "#ff9b24",
    "R": "#ef3d43"
  };

  const normals = {
    "U": [0, 1, 0],
    "D": [0, -1, 0],
    "F": [0, 0, 1],
    "B": [0, 0, -1],
    "L": [-1, 0, 0],
    "R": [1, 0, 0]
  };

  let n = 3;
  let pieces = [];
  let history = [];
  let moveCount = 0;
  let timerStarted = null;
  let timerFrame = null;
  let scrubbing = false;
  let soundOn = true;
  let audioContext = null;

  function round(value) {
    return Math.round(value * 100000) / 100000;
  }

  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function equal(a, b) {
    return Math.abs(a[0] - b[0]) < 0.0001 &&
      Math.abs(a[1] - b[1]) < 0.0001 &&
      Math.abs(a[2] - b[2]) < 0.0001;
  }

  function createCube(size) {
    n = size;
    pieces = [];
    const center = (n - 1) / 2;
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        for (let z = 0; z < n; z++) {
          const p = [round(x - center), round(y - center), round(z - center)];
          const stickers = {};
          if (y === n - 1) stickers.U = "U";
          if (y === 0) stickers.D = "D";
          if (z === n - 1) stickers.F = "F";
          if (z === 0) stickers.B = "B";
          if (x === 0) stickers.L = "L";
          if (x === n - 1) stickers.R = "R";
          pieces.push({ p, stickers });
        }
      }
    }
    history = [];
    moveCount = 0;
    stopTimer();
    updateHud();
    draw();
  }

  function rotateVector(v, axis, direction) {
    let [x, y, z] = v;
    if (axis === "x") {
      [y, z] = direction === 1 ? [-z, y] : [z, -y];
      return [round(x), round(y), round(z)];
    }
    if (axis === "y") {
      [x, z] = direction === 1 ? [z, -x] : [-z, x];
      return [round(x), round(y), round(z)];
    }
    [x, y] = direction === 1 ? [-y, x] : [y, -x];
    return [round(x), round(y), round(z)];
  }

  function makeMove(move, options = {}) {
    const face = move[0];
    const inverse = move.length > 1 && move[1] === "'";
    const axis = { U: "y", D: "y", L: "x", R: "x", F: "z", B: "z" }[face];
    const positive = face === "U" || face === "R" || face === "F";
    let direction = positive ? -1 : 1;
    if (inverse) direction *= -1;

    const boundary = (n - 1) / 2;
    const side = positive ? boundary : -boundary;
    for (const piece of pieces) {
      const index = axis === "x" ? 0 : axis === "y" ? 1 : 2;
      if (Math.abs(piece.p[index] - side) < 0.0001) {
        piece.p = rotateVector(piece.p, axis, direction);
        const rotated = {};
        for (const faceName in piece.stickers) {
          const normal = normals[faceName];
          const [rx, ry, rz] = rotateVector(normal, axis, direction);
          const resultName = Object.keys(normals).find(key => equal(normals[key], [rx, ry, rz]));
          rotated[resultName] = piece.stickers[faceName];
        }
        piece.stickers = rotated;
      }
    }

    if (!options.scramble) {
      if (!scrubbing) history.push(move);
      moveCount++;
      if (timerStarted === null) startTimer();
    }
  }

  function performMove(move, options = {}) {
    makeMove(move, options);
    playTone();
    updateHud();
    draw();
  }

  function scramble() {
    stopTimer();
    history = [];
    moveCount = 0;
    createCube(n);
    scrubbing = true;
    const faces = ["U", "D", "L", "R", "F", "B"];
    let previous = "";
    const count = 12 + n * 2;
    for (let i = 0; i < count; i++) {
      let face = faces[Math.floor(Math.random() * faces.length)];
      if (face === previous) face = faces[(faces.indexOf(face) + 1 + Math.floor(Math.random() * 5)) % 6];
      previous = face;
      const move = face + (Math.random() > 0.5 ? "'" : "");
      makeMove(move, { scramble: true });
    }
    scrubbing = false;
    updateHud();
    draw();
    statusEl.textContent = "Scrambled";
    statusEl.classList.remove("solved");
  }

  function undo() {
    if (!history.length) return;
    const move = history.pop();
    const inverse = move.endsWith("'") ? move[0] : move + "'";
    scrubbing = true;
    makeMove(inverse);
    scrubbing = false;
    moveCount = Math.max(0, moveCount - 1);
    updateHud();
    draw();
  }

  function isSolved() {
    for (const piece of pieces) {
      for (const faceName in piece.stickers) {
        const stickerNormal = normals[faceName];
        let actualName = null;
        for (const [name, normal] of Object.entries(normals)) {
          if (equal(stickerNormal, normal)) actualName = name;
        }
        if (actualName !== piece.stickers[faceName]) return false;
      }
    }
    return true;
  }

  function updateHud() {
    movesEl.textContent = String(moveCount);
    const solved = isSolved();
    statusEl.textContent = solved ? "Solved" : "Unscramble";
    statusEl.classList.toggle("solved", solved);
    if (solved && moveCount > 0) stopTimer();
  }

  function startTimer() {
    timerStarted = performance.now();
    timerFrame = requestAnimationFrame(tickTimer);
  }

  function stopTimer() {
    if (timerFrame) cancelAnimationFrame(timerFrame);
    timerFrame = null;
    timerStarted = null;
    timerEl.textContent = "00:00.0";
  }

  function tickTimer(now) {
    if (timerStarted === null) return;
    const elapsed = now - timerStarted;
    const minutes = Math.floor(elapsed / 60000);
    const seconds = Math.floor((elapsed % 60000) / 1000);
    const tenth = Math.floor((elapsed % 1000) / 100);
    timerEl.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenth}`;
    timerFrame = requestAnimationFrame(tickTimer);
  }

  function playTone() {
    if (!soundOn) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.frequency.value = 160;
      gain.gain.setValueAtTime(0.035, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.035);
      osc.connect(gain).connect(audioContext.destination);
      osc.start();
      osc.stop(audioContext.currentTime + 0.04);
    } catch (_) {}
  }

  function project(point, scale) {
    const cx = canvas.width / 2;
    const cy = canvas.height * 0.51;
    const [x, y, z] = point;
    return [
      cx + (x - z) * scale * 0.86,
      cy - y * scale * 0.86 + (x + z) * scale * 0.38
    ];
  }

  function drawPolygon(points, fill) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = "#101426";
    ctx.lineWidth = Math.max(1, 5.5 - n * 0.22);
    ctx.stroke();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const targetWidth = Math.round(rect.width * dpr);
    const targetHeight = Math.round(rect.height * dpr);
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const scale = Math.min(rect.width, rect.height) * 0.82 / (n + 1.15);

    const stickerQuads = [];
    for (const piece of pieces) {
      const [px, py, pz] = piece.p;
      for (const stickerName in piece.stickers) {
        const normal = normals[stickerName];
        const faceName = piece.stickers[stickerName];
        const gap = 0.49;
        if (normal[0] === 1) {
          const x = px + 0.5;
          stickerQuads.push({
            depth: px + pz - py,
            points: [
              [x, py - gap, pz - gap], [x, py - gap, pz + gap],
              [x, py + gap, pz + gap], [x, py + gap, pz - gap]
            ],
            color: colors[faceName]
          });
        } else if (normal[1] === 1) {
          const y = py + 0.5;
          stickerQuads.push({
            depth: px + pz - py,
            points: [
              [px - gap, y, pz - gap], [px + gap, y, pz - gap],
              [px + gap, y, pz + gap], [px - gap, y, pz + gap]
            ],
            color: colors[faceName]
          });
        } else if (normal[2] === 1) {
          const z = pz + 0.5;
          stickerQuads.push({
            depth: px + pz - py,
            points: [
              [px - gap, py - gap, z], [px + gap, py - gap, z],
              [px + gap, py + gap, z], [px - gap, py + gap, z]
            ],
            color: colors[faceName]
          });
        }
      }
    }

    stickerQuads.sort((a, b) => a.depth - b.depth);
    for (const quad of stickerQuads) {
      drawPolygon(quad.points.map(point => project(point, scale)), quad.color);
    }

    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 20;
  }

  function buildTurnButtons() {
    const moves = ["U", "D", "L", "R", "F", "B"];
    turnsEl.innerHTML = "";
    for (const face of moves) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = face;
      button.title = `${face} clockwise`;
      button.addEventListener("click", () => performMove(face));
      turnsEl.appendChild(button);
      const inverse = document.createElement("button");
      inverse.type = "button";
      inverse.textContent = face + "'";
      inverse.title = `${face} counter-clockwise`;
      inverse.addEventListener("click", () => performMove(face + "'"));
      turnsEl.appendChild(inverse);
    }
  }

  buildTurnButtons();

  scrambleButton.addEventListener("click", scramble);
  resetButton.addEventListener("click", () => createCube(n));
  undoButton.addEventListener("click", undo);
  sizeSelect.addEventListener("change", () => createCube(Number(sizeSelect.value)));
  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    soundButton.textContent = `Sound: ${soundOn ? "On" : "Off"}`;
  });
  window.addEventListener("resize", draw);
  window.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const face = event.key.toUpperCase();
    if (!["U", "D", "L", "R", "F", "B"].includes(face)) return;
    event.preventDefault();
    performMove(face + (event.shiftKey ? "'" : ""));
  });

  createCube(3);
})();
