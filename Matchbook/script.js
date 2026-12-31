const games = [
  { title: "Candy Crush", icon: "🍬", color: "#ef8e5b" },
  { title: "Bejeweled", icon: "💎", color: "#78a8c8" },
  { title: "Royal Match", icon: "👑", color: "#f5c94b" },
  { title: "Gardenscapes", icon: "🌿", color: "#77b96a" },
  { title: "Memory", icon: "🃏", color: "#df9aaf" },
  { title: "Mahjong", icon: "🀄", color: "#ed7770" },
  { title: "Triple Match", icon: "🧸", color: "#9a86b8" },
  { title: "Merge Dragons", icon: "🐉", color: "#77b96a" },
  { title: "Suika", icon: "🍉", color: "#77a86b" }
];

const board = document.getElementById("board");
const movesEl = document.getElementById("moves");
const pairsEl = document.getElementById("pairs");
const timeEl = document.getElementById("time");
const shuffleButton = document.getElementById("shuffleButton");
const soundButton = document.getElementById("soundButton");
const winModal = document.getElementById("winModal");
const winSummary = document.getElementById("winSummary");
const playAgainButton = document.getElementById("playAgainButton");

let firstCard = null;
let lockBoard = false;
let moves = 0;
let pairs = 0;
let seconds = 0;
let timer = null;
let muted = false;

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatTime(value) {
  const minutes = Math.floor(value / 60);
  const remaining = value % 60;
  return `${minutes}:${remaining.toString().padStart(2, "0")}`;
}

function startTimer() {
  if (timer) return;
  timer = setInterval(() => {
    seconds += 1;
    timeEl.textContent = formatTime(seconds);
  }, 1000);
}

function stopTimer() {
  clearInterval(timer);
  timer = null;
}

function playTone(frequency, duration = 0.08) {
  if (muted) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = frequency;
  oscillator.type = "sine";
  gain.gain.setValueAtTime(0.035, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + duration);
  oscillator.onended = () => context.close();
}

function resetGame() {
  stopTimer();
  firstCard = null;
  lockBoard = false;
  moves = 0;
  pairs = 0;
  seconds = 0;
  movesEl.textContent = "0";
  pairsEl.textContent = "0";
  timeEl.textContent = "0:00";
  winModal.hidden = true;

  const deck = shuffle([...games, ...games]);
  board.innerHTML = "";

  deck.forEach((game, index) => {
    const card = document.createElement("button");
    card.className = "card";
    card.type = "button";
    card.dataset.title = game.title;
    card.setAttribute("aria-label", "Face-down card");
    card.innerHTML = `
      <span class="card-inner">
        <span class="card-face card-back"></span>
        <span class="card-face card-front" style="--tile-color: ${game.color}">
          <span class="card-icon" aria-hidden="true">${game.icon}</span>
          <span class="card-name">${game.title}</span>
        </span>
      </span>`;
    card.addEventListener("click", () => flipCard(card));
    board.appendChild(card);
  });
}

function flipCard(card) {
  if (lockBoard || card === firstCard || card.classList.contains("is-matched")) return;
  startTimer();

  card.classList.add("is-flipped");
  card.setAttribute("aria-label", `${card.dataset.title}, face up`);
  playTone(390);

  if (!firstCard) {
    firstCard = card;
    return;
  }

  moves += 1;
  movesEl.textContent = moves;
  lockBoard = true;

  if (firstCard.dataset.title === card.dataset.title) {
    firstCard.classList.add("is-matched");
    card.classList.add("is-matched");
    firstCard.setAttribute("aria-label", `${firstCard.dataset.title}, matched`);
    card.setAttribute("aria-label", `${card.dataset.title}, matched`);
    pairs += 1;
    pairsEl.textContent = pairs;
    playTone(620, 0.12);
    firstCard = null;
    lockBoard = false;

    if (pairs === games.length) {
      stopTimer();
      setTimeout(showWin, 450);
    }
  } else {
    card.classList.add("is-wrong");
    firstCard.classList.add("is-wrong");
    playTone(180, 0.1);
    setTimeout(() => {
      firstCard.classList.remove("is-flipped", "is-wrong");
      card.classList.remove("is-flipped", "is-wrong");
      firstCard.setAttribute("aria-label", "Face-down card");
      card.setAttribute("aria-label", "Face-down card");
      firstCard = null;
      lockBoard = false;
    }, 780);
  }
}

function showWin() {
  winSummary.textContent = `You found all 9 pairs in ${moves} moves and ${formatTime(seconds)}.`;
  winModal.hidden = false;
  playAgainButton.focus();
  playTone(780, 0.18);
}

shuffleButton.addEventListener("click", resetGame);
playAgainButton.addEventListener("click", resetGame);
soundButton.addEventListener("click", () => {
  muted = !muted;
  soundButton.classList.toggle("muted", muted);
  soundButton.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
  soundButton.title = muted ? "Unmute sound" : "Mute sound";
  if (!muted) playTone(520);
});

winModal.addEventListener("click", (event) => {
  if (event.target === winModal) winModal.hidden = true;
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") winModal.hidden = true;
});

resetGame();
