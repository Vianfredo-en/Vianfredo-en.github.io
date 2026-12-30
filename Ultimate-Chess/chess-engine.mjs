export const opposite = (color) => (color === "white" ? "black" : "white");

const FILES = "abcdefgh";
const BACK_RANK = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];

export function initialState() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let col = 0; col < 8; col += 1) {
    board[0][col] = { color: "black", type: BACK_RANK[col] };
    board[1][col] = { color: "black", type: "pawn" };
    board[6][col] = { color: "white", type: "pawn" };
    board[7][col] = { color: "white", type: BACK_RANK[col] };
  }
  return {
    board,
    turn: "white",
    castling: { whiteKing: true, whiteQueen: true, blackKing: true, blackQueen: true },
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
  };
}

export function stateFromFen(fen) {
  const [placement, active, castling = "-", enPassant = "-", halfmove = "0", fullmove = "1"] = fen.split(" ");
  const rows = placement.split("/");
  if (rows.length !== 8 || !["w", "b"].includes(active)) throw new Error("Invalid FEN position");
  const board = rows.map((row) => {
    const squares = [];
    for (const token of row) {
      if (/\d/.test(token)) {
        squares.push(...Array(Number(token)).fill(null));
      } else {
        const type = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }[token.toLowerCase()];
        if (!type) throw new Error("Invalid FEN piece");
        squares.push({ color: token === token.toUpperCase() ? "white" : "black", type });
      }
    }
    if (squares.length !== 8) throw new Error("Invalid FEN rank");
    return squares;
  });
  return {
    board,
    turn: active === "w" ? "white" : "black",
    castling: {
      whiteKing: castling.includes("K"),
      whiteQueen: castling.includes("Q"),
      blackKing: castling.includes("k"),
      blackQueen: castling.includes("q"),
    },
    enPassant: enPassant === "-" ? null : [8 - Number(enPassant[1]), FILES.indexOf(enPassant[0])],
    halfmove: Number(halfmove),
    fullmove: Number(fullmove),
  };
}

export function cloneState(state) {
  return {
    ...state,
    board: state.board.map((row) => row.map((piece) => (piece ? { ...piece } : null))),
    castling: { ...state.castling },
    enPassant: state.enPassant ? [...state.enPassant] : null,
  };
}

export function squareName([row, col]) {
  return `${FILES[col]}${8 - row}`;
}

export function findKing(state, color) {
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = state.board[row][col];
      if (piece?.color === color && piece.type === "king") return [row, col];
    }
  }
  return null;
}

export function isSquareAttacked(state, [row, col], byColor) {
  const board = state.board;
  const pawnSourceRow = row + (byColor === "white" ? 1 : -1);
  for (const dc of [-1, 1]) {
    const piece = board[pawnSourceRow]?.[col + dc];
    if (piece?.color === byColor && piece.type === "pawn") return true;
  }

  for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    const piece = board[row + dr]?.[col + dc];
    if (piece?.color === byColor && piece.type === "knight") return true;
  }

  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const piece = board[row + dr]?.[col + dc];
      if (piece?.color === byColor && piece.type === "king") return true;
    }
  }

  const rays = [
    { directions: [[-1, 0], [1, 0], [0, -1], [0, 1]], types: ["rook", "queen"] },
    { directions: [[-1, -1], [-1, 1], [1, -1], [1, 1]], types: ["bishop", "queen"] },
  ];
  for (const { directions, types } of rays) {
    for (const [dr, dc] of directions) {
      let r = row + dr;
      let c = col + dc;
      while (board[r]?.[c] === null) {
        r += dr;
        c += dc;
      }
      const piece = board[r]?.[c];
      if (piece?.color === byColor && types.includes(piece.type)) return true;
    }
  }
  return false;
}

export function isInCheck(state, color = state.turn) {
  const king = findKing(state, color);
  return king ? isSquareAttacked(state, king, opposite(color)) : false;
}

function addIfAvailable(state, moves, from, row, col) {
  if (row < 0 || row > 7 || col < 0 || col > 7) return false;
  const target = state.board[row][col];
  if (target?.color === state.turn || target?.type === "king") return false;
  moves.push({ from: [...from], to: [row, col] });
  return target === null;
}

function pseudoMoves(state, from) {
  const [row, col] = from;
  const piece = state.board[row]?.[col];
  if (!piece || piece.color !== state.turn) return [];
  const moves = [];
  const board = state.board;

  if (piece.type === "pawn") {
    const direction = piece.color === "white" ? -1 : 1;
    const startRow = piece.color === "white" ? 6 : 1;
    const nextRow = row + direction;
    if (board[nextRow]?.[col] === null) {
      moves.push({ from: [...from], to: [nextRow, col] });
      if (row === startRow && board[nextRow + direction][col] === null) {
        moves.push({ from: [...from], to: [nextRow + direction, col] });
      }
    }
    for (const dc of [-1, 1]) {
      const target = board[nextRow]?.[col + dc];
      if ((target && target.color !== piece.color && target.type !== "king")
        || (state.enPassant?.[0] === nextRow && state.enPassant?.[1] === col + dc)) {
        moves.push({
          from: [...from],
          to: [nextRow, col + dc],
          enPassant: !target && state.enPassant?.[0] === nextRow && state.enPassant?.[1] === col + dc,
        });
      }
    }
    return moves;
  }

  if (piece.type === "knight") {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      addIfAvailable(state, moves, from, row + dr, col + dc);
    }
    return moves;
  }

  const directions = [];
  if (piece.type === "rook" || piece.type === "queen") directions.push([-1, 0], [1, 0], [0, -1], [0, 1]);
  if (piece.type === "bishop" || piece.type === "queen") directions.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
  if (piece.type === "king") directions.push([-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]);
  for (const [dr, dc] of directions) {
    let r = row + dr;
    let c = col + dc;
    while (addIfAvailable(state, moves, from, r, c)) {
      if (piece.type === "king") break;
      r += dr;
      c += dc;
    }
  }

  if (piece.type === "king" && row === (piece.color === "white" ? 7 : 0) && col === 4) {
    const home = row === 7 ? "white" : "black";
    const enemy = opposite(home);
    if (!isSquareAttacked(state, [row, 4], enemy)) {
      if (state.castling[`${home}King`] && board[row][5] === null && board[row][6] === null
        && board[row][7]?.type === "rook" && board[row][7]?.color === home
        && !isSquareAttacked(state, [row, 5], enemy)) {
        moves.push({ from: [...from], to: [row, 6], castle: "king" });
      }
      if (state.castling[`${home}Queen`] && board[row][1] === null && board[row][2] === null && board[row][3] === null
        && board[row][0]?.type === "rook" && board[row][0]?.color === home
        && !isSquareAttacked(state, [row, 3], enemy)) {
        moves.push({ from: [...from], to: [row, 2], castle: "queen" });
      }
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const [fromRow, fromCol] = move.from;
  const [toRow, toCol] = move.to;
  const piece = state.board[fromRow][fromCol];
  const captured = move.enPassant ? state.board[fromRow][toCol] : state.board[toRow][toCol];
  state.board[fromRow][fromCol] = null;
  if (move.enPassant) state.board[fromRow][toCol] = null;
  state.board[toRow][toCol] = piece;

  if (move.castle) {
    const rookCol = move.castle === "king" ? 7 : 0;
    const rookTargetCol = move.castle === "king" ? 5 : 3;
    state.board[toRow][rookTargetCol] = state.board[toRow][rookCol];
    state.board[toRow][rookCol] = null;
  }
  if (piece.type === "pawn" && (toRow === 0 || toRow === 7)) {
    piece.type = move.promotion || "queen";
  }

  const colorName = piece.color === "white" ? "white" : "black";
  if (piece.type === "king") {
    state.castling[`${colorName}King`] = false;
    state.castling[`${colorName}Queen`] = false;
  }
  if (piece.type === "rook") {
    if (fromRow === 7 && fromCol === 0) state.castling.whiteQueen = false;
    if (fromRow === 7 && fromCol === 7) state.castling.whiteKing = false;
    if (fromRow === 0 && fromCol === 0) state.castling.blackQueen = false;
    if (fromRow === 0 && fromCol === 7) state.castling.blackKing = false;
  }
  if (captured?.type === "rook") {
    if (toRow === 7 && toCol === 0) state.castling.whiteQueen = false;
    if (toRow === 7 && toCol === 7) state.castling.whiteKing = false;
    if (toRow === 0 && toCol === 0) state.castling.blackQueen = false;
    if (toRow === 0 && toCol === 7) state.castling.blackKing = false;
  }

  state.enPassant = piece.type === "pawn" && Math.abs(toRow - fromRow) === 2
    ? [(toRow + fromRow) / 2, fromCol]
    : null;
  state.halfmove = piece.type === "pawn" || captured ? 0 : state.halfmove + 1;
  if (piece.color === "black") state.fullmove += 1;
  state.turn = opposite(state.turn);
}

export function legalMoves(state, from) {
  return pseudoMoves(state, from).filter((move) => {
    if (state.board[from[0]][from[1]].type === "pawn" && (move.to[0] === 0 || move.to[0] === 7)) {
      move.promotion = "queen";
    }
    const next = cloneState(state);
    applyMove(next, move);
    return !isInCheck(next, state.turn);
  });
}

export function allLegalMoves(state, color = state.turn) {
  if (color !== state.turn) {
    const copy = cloneState(state);
    copy.turn = color;
    return allLegalMoves(copy);
  }
  const moves = [];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = state.board[row][col];
      if (piece?.color === color) moves.push(...legalMoves(state, [row, col]));
    }
  }
  return moves;
}

export function gameStatus(state) {
  const inCheck = isInCheck(state);
  const hasMoves = allLegalMoves(state).length > 0;
  if (!hasMoves && inCheck) return { type: "checkmate", winner: opposite(state.turn) };
  if (!hasMoves) return { type: "stalemate", winner: null };
  if (state.halfmove >= 150) return { type: "draw", winner: null, reason: "75-move rule" };
  if (isInsufficientMaterial(state)) return { type: "draw", winner: null, reason: "insufficient material" };
  return { type: inCheck ? "check" : "playing", winner: null };
}

export function positionKey(state) {
  const placement = state.board.map((row) => row.map((piece) => {
    if (!piece) return ".";
    const symbol = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" }[piece.type];
    return piece.color === "white" ? symbol.toUpperCase() : symbol;
  }).join("")).join("/");
  const castling = `${state.castling.whiteKing ? "K" : ""}${state.castling.whiteQueen ? "Q" : ""}${state.castling.blackKing ? "k" : ""}${state.castling.blackQueen ? "q" : ""}` || "-";
  let enPassant = "-";
  if (state.enPassant) {
    const [targetRow, targetCol] = state.enPassant;
    const sourceRow = targetRow + (state.turn === "white" ? 1 : -1);
    for (const sourceCol of [targetCol - 1, targetCol + 1]) {
      if (state.board[sourceRow]?.[sourceCol]?.type !== "pawn"
        || state.board[sourceRow][sourceCol].color !== state.turn) continue;
      if (legalMoves(state, [sourceRow, sourceCol]).some((move) => move.enPassant)) {
        enPassant = squareName(state.enPassant);
        break;
      }
    }
  }
  return `${placement} ${state.turn} ${castling} ${enPassant}`;
}

export function isInsufficientMaterial(state) {
  const minors = [];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = state.board[row][col];
      if (!piece || piece.type === "king") continue;
      if (piece.type === "pawn" || piece.type === "rook" || piece.type === "queen") return false;
      minors.push({ ...piece, squareColor: (row + col) % 2 });
    }
  }
  if (minors.length <= 1) return true;
  return minors.every((piece) => piece.type === "bishop")
    && minors.every((piece) => piece.squareColor === minors[0].squareColor);
}
