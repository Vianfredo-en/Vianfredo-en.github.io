(() => {
  "use strict";

  const config = {
    canvas: { width: 480, height: 640, backgroundColor: "#70c5ce" },
    physics: { gravity: 1200, jumpVelocity: -350, maxFallSpeed: 800 },
    score: { increment: 1, pointPerPipe: 1 },
    levels: [
      { name: "Easy", pipeSpawnInterval: 1500, pipeGap: 120, pipeMinY: 50, pipeMaxY: 350 },
      { name: "Medium", pipeSpawnInterval: 1200, pipeGap: 100, pipeMinY: 40, pipeMaxY: 360 },
      { name: "Hard", pipeSpawnInterval: 900, pipeGap: 80, pipeMinY: 30, pipeMaxY: 380 }
    ]
  };
  const width = config.canvas.width;
  const height = config.canvas.height;
  const groundHeight = 112;
  const groundY = height - groundHeight;
  const birdX = 134;
  const birdRadius = 12;
  const pipeWidth = 52;
  const pipeSpeed = 170;
  const skinColors = { red: "#f47e63", blue: "#4fc4df", yellow: "#f5ca45" };
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreElement = document.getElementById("score");
  const bestElement = document.getElementById("best");
  const screen = document.getElementById("screen");
  const screenKicker = document.getElementById("screen-kicker");
  const screenTitle = document.getElementById("screen-title");
  const screenCopy = document.getElementById("screen-copy");
  const playButton = document.getElementById("play-button");
  const medal = document.getElementById("medal");
  const soundButton = document.getElementById("sound-toggle");

  let state = "ready";
  let birdY = height * 0.43;
  let birdVelocity = 0;
  let birdAngle = 0;
  let pipes = [];
  let score = 0;
  let best = readBest();
  let selectedSkin = "red";
  let selectedLevel = 0;
  let elapsed = 0;
  let spawnTimer = 0.8;
  let groundOffset = 0;
  let lastTime = 0;
  let audioContext = null;
  let soundOn = false;

  bestElement.textContent = String(best);

  function readBest() {
    try {
      return Number(localStorage.getItem("flappyRemixBest")) || 0;
    } catch {
      return 0;
    }
  }

  function saveBest() {
    try {
      localStorage.setItem("flappyRemixBest", String(best));
    } catch {
      // The game still works if browser storage is disabled.
    }
  }

  function resizeCanvas() {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    draw();
  }

  function setScreen(kind, message = "") {
    if (kind === "hidden") {
      screen.classList.add("is-hidden");
      return;
    }
    screen.classList.remove("is-hidden");
    if (kind === "ready") {
      medal.textContent = "✦";
      screenKicker.textContent = "READY WHEN YOU ARE";
      screenTitle.textContent = "Tap to Start";
      screenCopy.textContent = "Keep your wings moving and find the gaps.";
      playButton.innerHTML = "Let’s fly <span aria-hidden=\"true\">→</span>";
    } else {
      medal.textContent = message === "high" ? "★" : "↻";
      screenKicker.textContent = message === "high" ? "NEW PERSONAL BEST" : "FLIGHT COMPLETE";
      screenTitle.textContent = "Game Over";
      screenCopy.textContent = message === "high"
        ? `A new high score! You flew through ${score} ${score === 1 ? "pipe" : "pipes"}.`
        : `You flew through ${score} ${score === 1 ? "pipe" : "pipes"}. Ready for another go?`;
      playButton.innerHTML = "Try again <span aria-hidden=\"true\">↻</span>";
    }
  }

  function reset() {
    birdY = height * 0.43;
    birdVelocity = 0;
    birdAngle = 0;
    pipes = [];
    score = 0;
    elapsed = 0;
    spawnTimer = 0.8;
    scoreElement.textContent = "0";
  }

  function startGame() {
    if (state === "playing") {
      flap();
      return;
    }
    reset();
    state = "playing";
    setScreen("hidden");
    flap();
    lastTime = performance.now();
    canvas.focus({ preventScroll: true });
  }

  function flap() {
    if (state !== "playing") return;
    birdVelocity = config.physics.jumpVelocity;
    birdAngle = -0.35;
    playTone(520, 0.07, "sine", 0.045);
  }

  function endGame() {
    if (state !== "playing") return;
    state = "over";
    const isBest = score > best;
    if (isBest) {
      best = score;
      bestElement.textContent = String(best);
      saveBest();
    }
    playTone(150, 0.22, "triangle", 0.06);
    setScreen("over", isBest ? "high" : "");
  }

  function spawnPipe() {
    const level = config.levels[selectedLevel];
    const openingTop = level.pipeMinY + Math.random() * (level.pipeMaxY - level.pipeMinY);
    pipes.push({ x: width + 8, openingTop, scored: false });
  }

  function update(dt) {
    if (state !== "playing") {
      if (state === "ready") birdY = height * 0.43 + Math.sin(performance.now() / 300) * 7;
      return;
    }

    elapsed += dt;
    birdVelocity = Math.min(config.physics.maxFallSpeed, birdVelocity + config.physics.gravity * dt);
    birdY += birdVelocity * dt;
    birdAngle = Math.min(1.25, birdAngle + dt * 2.6);
    spawnTimer -= dt;
    groundOffset = (groundOffset + pipeSpeed * dt) % 48;

    if (spawnTimer <= 0) {
      spawnPipe();
      spawnTimer += config.levels[selectedLevel].pipeSpawnInterval / 1000;
    }

    for (const pipe of pipes) {
      pipe.x -= pipeSpeed * dt;
      if (!pipe.scored && pipe.x + pipeWidth < birdX) {
        pipe.scored = true;
        score += config.score.increment * config.score.pointPerPipe;
        scoreElement.textContent = String(score);
        playTone(780, 0.1, "sine", 0.035);
      }
    }
    pipes = pipes.filter(pipe => pipe.x + pipeWidth > -10);

    if (birdY - birdRadius < 0 || birdY + birdRadius > groundY || hitsPipe()) endGame();
  }

  function hitsPipe() {
    for (const pipe of pipes) {
      const gap = config.levels[selectedLevel].pipeGap;
      const gapBottom = pipe.openingTop + gap;
      const overlapsX = birdX + birdRadius > pipe.x && birdX - birdRadius < pipe.x + pipeWidth;
      if (overlapsX && (birdY - birdRadius < pipe.openingTop || birdY + birdRadius > gapBottom)) return true;
    }
    return false;
  }

  function roundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }

  function drawBackground() {
    ctx.fillStyle = config.canvas.backgroundColor;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#ffffff65";
    drawCloud(70, 120, 0.9);
    drawCloud(350, 190, 0.72);
    drawCloud(218, 73, 0.55);

    ctx.fillStyle = "#9ed8bb";
    ctx.beginPath();
    ctx.moveTo(0, 410);
    ctx.quadraticCurveTo(91, 337, 185, 415);
    ctx.quadraticCurveTo(288, 326, 390, 402);
    ctx.quadraticCurveTo(441, 368, width, 398);
    ctx.lineTo(width, groundY);
    ctx.lineTo(0, groundY);
    ctx.fill();

    ctx.fillStyle = "#83cba9";
    ctx.beginPath();
    ctx.moveTo(0, 458);
    ctx.quadraticCurveTo(115, 390, 220, 463);
    ctx.quadraticCurveTo(346, 392, width, 453);
    ctx.lineTo(width, groundY);
    ctx.lineTo(0, groundY);
    ctx.fill();
  }

  function drawCloud(x, y, scale) {
    ctx.beginPath();
    ctx.ellipse(x, y, 34 * scale, 13 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 18 * scale, y + 1 * scale, 15 * scale, 12 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 13 * scale, y - 8 * scale, 18 * scale, 17 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPipe(pipe) {
    const gap = config.levels[selectedLevel].pipeGap;
    const topEnd = pipe.openingTop;
    const bottomStart = pipe.openingTop + gap;
    const gradient = ctx.createLinearGradient(pipe.x, 0, pipe.x + pipeWidth, 0);
    gradient.addColorStop(0, "#56a953");
    gradient.addColorStop(0.35, "#8bd65e");
    gradient.addColorStop(1, "#4c9f4b");
    ctx.fillStyle = gradient;
    ctx.strokeStyle = "#397d43";
    ctx.lineWidth = 3;

    ctx.fillRect(pipe.x + 5, 0, pipeWidth - 10, topEnd - 23);
    ctx.strokeRect(pipe.x + 5, -2, pipeWidth - 10, topEnd - 21);
    ctx.fillRect(pipe.x, topEnd - 25, pipeWidth, 25);
    ctx.strokeRect(pipe.x, topEnd - 25, pipeWidth, 25);
    ctx.fillRect(pipe.x, bottomStart, pipeWidth, 25);
    ctx.strokeRect(pipe.x, bottomStart, pipeWidth, 25);
    ctx.fillRect(pipe.x + 5, bottomStart + 25, pipeWidth - 10, groundY - bottomStart - 25);
    ctx.strokeRect(pipe.x + 5, bottomStart + 25, pipeWidth - 10, groundY - bottomStart - 25);

    ctx.fillStyle = "#ffffff28";
    ctx.fillRect(pipe.x + 8, 0, 5, Math.max(0, topEnd - 25));
    ctx.fillRect(pipe.x + 8, bottomStart + 27, 5, Math.max(0, groundY - bottomStart - 27));
  }

  function drawGround() {
    ctx.fillStyle = "#ded38d";
    ctx.fillRect(0, groundY, width, groundHeight);
    ctx.fillStyle = "#9bd85c";
    ctx.fillRect(0, groundY, width, 15);
    ctx.fillStyle = "#72bd4e";
    ctx.fillRect(0, groundY + 13, width, 4);
    ctx.fillStyle = "#c8b87b";
    for (let x = -groundOffset; x < width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, groundY + 28);
      ctx.lineTo(x + 25, groundY + 28);
      ctx.lineTo(x + 38, groundY + 34);
      ctx.lineTo(x + 12, groundY + 34);
      ctx.fill();
      ctx.fillStyle = "#f4e3a8";
      ctx.fillRect(x + 3, groundY + 49, 18, 3);
      ctx.fillStyle = "#c8b87b";
    }
    ctx.fillStyle = "#fff4c4";
    ctx.fillRect(0, groundY + 17, width, 2);
  }

  function drawBird() {
    const flapPhase = state === "playing" ? Math.sin(elapsed * 15) : Math.sin(performance.now() / 95);
    const color = skinColors[selectedSkin];
    ctx.save();
    ctx.translate(birdX, birdY);
    ctx.rotate(state === "playing" ? birdAngle : Math.sin(performance.now() / 350) * 0.07);

    ctx.fillStyle = "#00000020";
    ctx.beginPath();
    ctx.ellipse(1, 11, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.strokeStyle = "#714632";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8e9be";
    ctx.beginPath();
    ctx.ellipse(-3, 5 + flapPhase * 2, 8, 4.5, -0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(7, -5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#223334";
    ctx.beginPath();
    ctx.arc(9, -5, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f6a944";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(24, 3);
    ctx.lineTo(13, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    drawBackground();
    for (const pipe of pipes) drawPipe(pipe);
    drawGround();
    drawBird();
  }

  function frame(time) {
    const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.032) : 0;
    lastTime = time;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function getAudio() {
    if (!soundOn) return null;
    if (!audioContext) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      audioContext = new AudioContext();
    }
    if (audioContext.state === "suspended") audioContext.resume();
    return audioContext;
  }

  function playTone(frequency, duration, type, volume) {
    const audio = getAudio();
    if (!audio) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
    gain.gain.setValueAtTime(volume, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  function handleInput(event) {
    if (event.type === "keydown") {
      if (event.code !== "Space" && event.code !== "ArrowUp") return;
      event.preventDefault();
      if (event.repeat) return;
    }
    if (state === "ready") startGame();
    else if (state === "playing") flap();
    else if (state === "over") startGame();
  }

  canvas.addEventListener("pointerdown", handleInput);
  screen.addEventListener("pointerdown", event => {
    if (!event.target.closest("button") && state !== "playing") handleInput(event);
  });
  playButton.addEventListener("click", () => {
    if (state === "ready" || state === "over") startGame();
  });
  window.addEventListener("keydown", event => {
    if (event.code !== "Space" && event.code !== "ArrowUp") return;
    if (event.target.closest("button, a, input, select, textarea")) return;
    if (event.repeat) return;
    event.preventDefault();
    handleInput(event);
  });

  document.querySelectorAll(".skin-choice").forEach(button => {
    button.addEventListener("click", () => {
      selectedSkin = button.dataset.skin;
      document.querySelectorAll(".skin-choice").forEach(choice => {
        choice.setAttribute("aria-pressed", String(choice === button));
      });
      draw();
    });
  });

  document.querySelectorAll(".level-choice").forEach(button => {
    button.addEventListener("click", () => {
      if (state === "playing") return;
      selectedLevel = Number(button.dataset.level);
      document.querySelectorAll(".level-choice").forEach(choice => {
        choice.setAttribute("aria-pressed", String(choice === button));
      });
      draw();
    });
  });

  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    soundButton.setAttribute("aria-pressed", String(soundOn));
    soundButton.setAttribute("aria-label", soundOn ? "Turn sound off" : "Turn sound on");
    soundButton.textContent = soundOn ? "♫ Sound on" : "♫ Sound";
    if (soundOn) playTone(660, 0.08, "sine", 0.03);
  });

  window.addEventListener("resize", resizeCanvas);
  setScreen("ready");
  resizeCanvas();
  requestAnimationFrame(frame);
})();
