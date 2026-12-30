import {
  applyMove,
  cloneState,
  findKing,
  gameStatus,
  initialState,
  isInsufficientMaterial,
  isInCheck,
  legalMoves,
  opposite,
  positionKey,
  squareName,
} from "./chess-engine.mjs";

const PIECES = {
  white: { king: "♔", queen: "♕", rook: "♖", bishop: "♗", knight: "♘", pawn: "♙" },
  black: { king: "♚", queen: "♛", rook: "♜", bishop: "♝", knight: "♞", pawn: "♟" },
};
const LETTERS = { king: "K", queen: "Q", rook: "R", bishop: "B", knight: "N", pawn: "" };
const MATERIAL_ORDER = ["queen", "rook", "bishop", "knight", "pawn"];
const CONTROLS = {
  unlimited: { base: 0, increment: 0 },
  bullet: { base: 60, increment: 0 },
  blitz: { base: 180, increment: 2 },
  rapid: { base: 600, increment: 0 },
  classical: { base: 1800, increment: 0 },
};

const boardElement = document.querySelector("#chessboard");
const moveListElement = document.querySelector("#move-list");
const promotionDialog = document.querySelector("#promotion-dialog");
const resultDialog = document.querySelector("#result-dialog");
let state = initialState();
let moveHistory = [];
let undoStack = [];
let repetitions = new Map([[positionKey(state), 1]]);
let selected = null;
let selectedMoves = [];
let lastMove = null;
let gameResult = null;
let drawOffer = null;
let soundOn = true;
let timeControl = "unlimited";
let clocks = { white: 0, black: 0 };
let lastClockTick = Date.now();

function colorName(color) {
  return color === "white" ? "White" : "Black";
}

function glyph(piece) {
  return piece ? PIECES[piece.color][piece.type] : "";
}

function makeBoard() {
  const fragment = document.createDocumentFragment();
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const square = document.createElement("button");
      square.type = "button";
      square.className = `square ${(row + col) % 2 ? "dark" : "light"}`;
      square.dataset.row = String(row);
      square.dataset.col = String(col);
      square.setAttribute("role", "gridcell");
      fragment.append(square);
    }
  }
  boardElement.replaceChildren(fragment);
}

function renderBoard() {
  const checkKing = isInCheck(state) ? findKing(state, state.turn) : null;
  const lastFrom = lastMove?.from;
  const lastTo = lastMove?.to;
  for (const square of boardElement.children) {
    const row = Number(square.dataset.row);
    const col = Number(square.dataset.col);
    const piece = state.board[row][col];
    const name = squareName([row, col]);
    square.replaceChildren();
    square.classList.toggle("selected", selected?.[0] === row && selected?.[1] === col);
    square.classList.toggle("last-move", Boolean(
      (lastFrom?.[0] === row && lastFrom?.[1] === col)
      || (lastTo?.[0] === row && lastTo?.[1] === col),
    ));
    square.classList.toggle("check-square", Boolean(checkKing?.[0] === row && checkKing?.[1] === col));
    square.classList.remove("occupied-target");

    const move = selectedMoves.find((candidate) => candidate.to[0] === row && candidate.to[1] === col);
    if (move) {
      if (piece) square.classList.add("occupied-target");
      else {
        const dot = document.createElement("span");
        dot.className = "legal-dot";
        square.append(dot);
      }
    }

    if (piece) {
      const pieceElement = document.createElement("span");
      pieceElement.className = `piece ${piece.color}`;
      pieceElement.textContent = glyph(piece);
      square.append(pieceElement);
    }
    if (row === 7 || col === 0) {
      const label = document.createElement("span");
      label.className = "square-label";
      label.textContent = row === 7 ? "abcdefgh"[col] : String(8 - row);
      square.append(label);
    }
    square.setAttribute("aria-label", `${name}${piece ? `, ${piece.color} ${piece.type}` : ""}${move ? ", legal move" : ""}`);
  }
}

function renderMoveHistory() {
  if (moveHistory.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-history";
    empty.innerHTML = '<span class="empty-knight">♘</span><span>Your match will appear here.</span>';
    moveListElement.replaceChildren(empty);
    return;
  }
  const rows = [];
  for (let index = 0; index < moveHistory.length; index += 2) {
    const row = document.createElement("div");
    row.className = "move-row";
    const number = document.createElement("span");
    number.className = "move-number";
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    const white = document.createElement("span");
    white.className = `move-san${index === moveHistory.length - 1 ? " latest" : ""}`;
    white.textContent = moveHistory[index].san;
    const black = document.createElement("span");
    black.className = `move-san${index + 1 === moveHistory.length - 1 ? " latest" : ""}`;
    black.textContent = moveHistory[index + 1]?.san ?? "";
    row.append(number, white, black);
    rows.push(row);
  }
  moveListElement.replaceChildren(...rows);
  moveListElement.scrollTop = moveListElement.scrollHeight;
}

function renderCaptured() {
  const captured = { white: [], black: [] };
  for (const entry of moveHistory) {
    if (entry.captured) captured[entry.color].push(entry.captured);
  }
  for (const color of ["white", "black"]) {
    captured[color].sort((a, b) => MATERIAL_ORDER.indexOf(a.type) - MATERIAL_ORDER.indexOf(b.type));
    const container = document.querySelector(`#${color}-captured`);
    container.textContent = captured[color].map(glyph).join("");
    container.setAttribute("aria-label", `${colorName(color)} captured: ${captured[color].length ? captured[color].map((piece) => `${piece.color} ${piece.type}`).join(", ") : "none"}`);
  }
}

function formatClock(milliseconds) {
  if (timeControl === "unlimited") return "∞";
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function renderClocks() {
  for (const color of ["white", "black"]) {
    const element = document.querySelector(`#${color}-clock`);
    element.textContent = formatClock(clocks[color]);
    element.classList.toggle("active-clock", state.turn === color && !gameResult && timeControl !== "unlimited");
    element.classList.toggle("low-time", timeControl !== "unlimited" && clocks[color] <= 10_000);
  }
}

function currentClaimableDraw() {
  return repetitions.get(positionKey(state)) >= 3 || state.halfmove >= 100;
}

function renderStatus() {
  const status = gameResult ?? gameStatus(state);
  const activeColor = state.turn;
  const turnLabel = document.querySelector("#turn-label");
  const turnDetail = document.querySelector("#turn-detail");
  const turnPiece = document.querySelector("#turn-piece");
  const check = isInCheck(state);
  turnPiece.textContent = PIECES[activeColor].king;
  document.querySelector("#round-badge").textContent = `ROUND ${String(Math.floor(moveHistory.length / 2) + 1).padStart(2, "0")}`;

  if (gameResult) {
    turnLabel.textContent = "Match complete";
    turnDetail.textContent = gameResult.detail;
  } else if (status.type === "check") {
    turnLabel.textContent = `${colorName(activeColor)} is in check`;
    turnDetail.textContent = "Find a way out of check";
  } else {
    turnLabel.textContent = `${colorName(activeColor)} to move`;
    turnDetail.textContent = selected ? `${squareName(selected)} selected · choose a highlighted square` : "Choose a piece to begin";
  }

  for (const color of ["white", "black"]) {
    document.querySelector(`#${color}-player`).classList.toggle("active", !gameResult && activeColor === color);
    document.querySelector(`#${color}-caption`).textContent = gameResult
      ? (gameResult.winner === color ? "Winner" : "Match complete")
      : (activeColor === color ? (check ? "In check" : "To move") : "Waiting to play");
  }
  document.querySelector("#move-count").textContent = `${moveHistory.length} ${moveHistory.length === 1 ? "MOVE" : "MOVES"}`;
  document.querySelector("#undo-button").disabled = undoStack.length === 0;
  document.querySelector("#time-control").disabled = moveHistory.length > 0 || Boolean(gameResult);
  document.querySelector("#resign-button").disabled = Boolean(gameResult);
  document.querySelector("#offer-draw").disabled = Boolean(gameResult || drawOffer || moveHistory.length === 0);
  document.querySelector("#claim-draw").hidden = !currentClaimableDraw() || Boolean(gameResult);
  document.querySelector("#draw-offer").hidden = !drawOffer || Boolean(gameResult);
  if (drawOffer) {
    document.querySelector("#draw-offer-text").textContent = `${colorName(drawOffer.offerer)} offered a draw.`;
  }
}

function render() {
  renderBoard();
  renderMoveHistory();
  renderCaptured();
  renderClocks();
  renderStatus();
}

function moveNotation(move, before, captured, legalBefore) {
  const piece = before.board[move.from[0]][move.from[1]];
  const capture = Boolean(captured || move.enPassant);
  if (move.castle) return move.castle === "king" ? "O-O" : "O-O-O";
  let prefix = LETTERS[piece.type];
  if (piece.type === "pawn" && capture) prefix = "abcdefgh"[move.from[1]];
  if (piece.type !== "pawn") {
    const alternatives = legalBefore.filter((other) => {
      if (other.from[0] === move.from[0] && other.from[1] === move.from[1]) return false;
      const otherPiece = before.board[other.from[0]][other.from[1]];
      return otherPiece?.type === piece.type && other.to[0] === move.to[0] && other.to[1] === move.to[1];
    });
    if (alternatives.length) {
      const sameFile = alternatives.some((other) => other.from[1] === move.from[1]);
      const sameRank = alternatives.some((other) => other.from[0] === move.from[0]);
      prefix += !sameFile ? "abcdefgh"[move.from[1]] : !sameRank ? String(8 - move.from[0]) : squareName(move.from);
    }
  }
  return `${prefix}${capture ? "x" : ""}${squareName(move.to)}${move.promotion ? `=${LETTERS[move.promotion]}` : ""}`;
}

function saveUndoPoint() {
  undoStack.push({
    state: cloneState(state),
    moveHistory: [...moveHistory],
    repetitions: new Map(repetitions),
    clocks: { ...clocks },
    drawOffer: drawOffer ? { ...drawOffer } : null,
    gameResult: gameResult ? { ...gameResult } : null,
    lastMove: lastMove ? { from: [...lastMove.from], to: [...lastMove.to] } : null,
  });
}

function finishGame(result) {
  if (gameResult) return;
  gameResult = result;
  selected = null;
  selectedMoves = [];
  drawOffer = null;
  const mark = document.querySelector("#result-mark");
  document.querySelector("#result-title").textContent = result.winner ? `${colorName(result.winner)} wins` : "It's a draw";
  document.querySelector("#result-detail").textContent = result.detail;
  mark.textContent = result.winner ? PIECES[result.winner].queen : "½";
  render();
  if (!resultDialog.open) resultDialog.showModal();
}

function describeStatus(status) {
  if (status.type === "checkmate") return "Checkmate";
  if (status.type === "stalemate") return "Stalemate";
  if (status.type === "draw") return status.reason;
  if (status.type === "check") return "Check";
  return "Game in progress";
}

function completeMove(move) {
  const before = cloneState(state);
  const mover = state.turn;
  const piece = state.board[move.from[0]][move.from[1]];
  const capturedPiece = move.enPassant
    ? state.board[move.from[0]][move.to[1]]
    : state.board[move.to[0]][move.to[1]];
  const captured = capturedPiece ? { ...capturedPiece } : null;
  const san = moveNotation(move, before, captured, legalMoves(before, move.from));
  saveUndoPoint();
  applyMove(state, move);
  const key = positionKey(state);
  repetitions.set(key, (repetitions.get(key) ?? 0) + 1);
  const status = gameStatus(state);
  const checkedSan = `${san}${status.type === "checkmate" ? "#" : status.type === "check" ? "+" : ""}`;
  moveHistory.push({ color: mover, san: checkedSan, captured });
  lastMove = { from: [...move.from], to: [...move.to] };
  selected = null;
  selectedMoves = [];
  if (drawOffer && drawOffer.offerer !== mover) drawOffer = null;
  if (timeControl !== "unlimited") clocks[mover] += CONTROLS[timeControl].increment * 1000;
  lastClockTick = Date.now();

  if (status.type === "checkmate") {
    finishGame({ winner: status.winner, detail: "Checkmate." });
  } else if (status.type === "stalemate") {
    finishGame({ winner: null, detail: "Stalemate — the game is drawn." });
  } else if (status.type === "draw") {
    finishGame({ winner: null, detail: `Draw by ${status.reason}.` });
  } else if (repetitions.get(key) >= 5) {
    finishGame({ winner: null, detail: "Draw by fivefold repetition." });
  } else {
    playMoveSound(Boolean(captured), status.type === "check");
    render();
  }
  if (gameResult) playMoveSound(Boolean(captured), status.type === "check");
}

function openPromotion(move) {
  const options = document.querySelector("#promotion-options");
  options.replaceChildren();
  for (const type of ["queen", "rook", "bishop", "knight"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "promotion-choice";
    const piece = document.createElement("span");
    piece.className = `promotion-glyph ${state.turn}`;
    piece.textContent = PIECES[state.turn][type];
    const label = document.createElement("small");
    label.textContent = type[0].toUpperCase() + type.slice(1);
    button.append(piece, label);
    button.addEventListener("click", () => {
      promotionDialog.close();
      completeMove({ ...move, promotion: type });
    });
    options.append(button);
  }
  promotionDialog.showModal();
}

function handleSquareClick(event) {
  const square = event.target.closest(".square");
  if (!square || gameResult) return;
  const to = [Number(square.dataset.row), Number(square.dataset.col)];
  const move = selectedMoves.find((candidate) => candidate.to[0] === to[0] && candidate.to[1] === to[1]);
  if (move) {
    const piece = state.board[move.from[0]][move.from[1]];
    if (piece.type === "pawn" && (to[0] === 0 || to[0] === 7)) openPromotion(move);
    else completeMove(move);
    return;
  }
  const piece = state.board[to[0]][to[1]];
  if (piece?.color === state.turn) {
    selected = to;
    selectedMoves = legalMoves(state, selected);
  } else {
    selected = null;
    selectedMoves = [];
  }
  renderBoard();
  renderStatus();
}

function resetGame() {
  if (resultDialog.open) resultDialog.close();
  if (promotionDialog.open) promotionDialog.close();
  state = initialState();
  moveHistory = [];
  undoStack = [];
  repetitions = new Map([[positionKey(state), 1]]);
  selected = null;
  selectedMoves = [];
  lastMove = null;
  gameResult = null;
  drawOffer = null;
  const seconds = CONTROLS[timeControl].base;
  clocks = { white: seconds * 1000, black: seconds * 1000 };
  lastClockTick = Date.now();
  render();
}

function undoMove() {
  const previous = undoStack.pop();
  if (!previous) return;
  if (resultDialog.open) resultDialog.close();
  state = previous.state;
  moveHistory = previous.moveHistory;
  repetitions = previous.repetitions;
  clocks = previous.clocks;
  drawOffer = previous.drawOffer;
  gameResult = previous.gameResult;
  lastMove = previous.lastMove;
  selected = null;
  selectedMoves = [];
  lastClockTick = Date.now();
  render();
}

function playMoveSound(capture, check) {
  if (!soundOn) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = check ? 620 : capture ? 300 : 420;
  gain.gain.setValueAtTime(0.06, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.11);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.11);
  oscillator.addEventListener("ended", () => context.close(), { once: true });
}

function tickClock() {
  const now = Date.now();
  const elapsed = now - lastClockTick;
  lastClockTick = now;
  if (!gameResult && timeControl !== "unlimited") {
    clocks[state.turn] = Math.max(0, clocks[state.turn] - elapsed);
    if (clocks[state.turn] <= 0) {
      const winner = opposite(state.turn);
      if (isInsufficientMaterial(state)) finishGame({ winner: null, detail: "Draw on time — checkmate is not possible." });
      else finishGame({ winner, detail: `${colorName(state.turn)} ran out of time.` });
    }
  }
  renderClocks();
}

makeBoard();
render();
boardElement.addEventListener("click", handleSquareClick);
document.querySelector("#undo-button").addEventListener("click", undoMove);
document.querySelector("#restart-button").addEventListener("click", () => {
  if (moveHistory.length === 0 || window.confirm("Start a new game? The current match will be lost.")) resetGame();
});
document.querySelector("#result-restart").addEventListener("click", resetGame);
document.querySelector("#result-undo").addEventListener("click", undoMove);
document.querySelector("#time-control").addEventListener("change", (event) => {
  timeControl = event.target.value;
  resetGame();
});
document.querySelector("#sound-toggle").addEventListener("click", (event) => {
  soundOn = !soundOn;
  document.querySelector("#sound-icon").textContent = soundOn ? "♫" : "♪";
  event.currentTarget.setAttribute("aria-label", `Turn sound ${soundOn ? "off" : "on"}`);
});
document.querySelector("#resign-button").addEventListener("click", () => {
  if (!gameResult) finishGame({ winner: opposite(state.turn), detail: `${colorName(state.turn)} resigned.` });
});
document.querySelector("#offer-draw").addEventListener("click", () => {
  if (gameResult || moveHistory.length === 0) return;
  drawOffer = { offerer: opposite(state.turn) };
  renderStatus();
});
document.querySelector("#accept-draw").addEventListener("click", () => {
  if (drawOffer) finishGame({ winner: null, detail: "Draw by agreement." });
});
document.querySelector("#decline-draw").addEventListener("click", () => {
  drawOffer = null;
  renderStatus();
});
document.querySelector("#claim-draw").addEventListener("click", () => {
  if (repetitions.get(positionKey(state)) >= 3) finishGame({ winner: null, detail: "Draw claimed by threefold repetition." });
  else if (state.halfmove >= 100) finishGame({ winner: null, detail: "Draw claimed by the 50-move rule." });
});
promotionDialog.addEventListener("close", () => {
  if (promotionDialog.returnValue === "cancel") {
    selected = null;
    selectedMoves = [];
    renderBoard();
    renderStatus();
  }
});
window.setInterval(tickClock, 200);
