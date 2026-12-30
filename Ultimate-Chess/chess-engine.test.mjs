import test from "node:test";
import assert from "node:assert/strict";
import {
  allLegalMoves,
  applyMove,
  gameStatus,
  initialState,
  isInsufficientMaterial,
  legalMoves,
  positionKey,
  stateFromFen,
} from "./chess-engine.mjs";

function play(state, from, to, options = {}) {
  const file = (square) => ["abcdefgh".indexOf(square[0]), 8 - Number(square[1])];
  const fromSquare = file(from);
  const toSquare = file(to);
  const move = legalMoves(state, [fromSquare[1], fromSquare[0]])
    .find((candidate) => candidate.to[0] === toSquare[1] && candidate.to[1] === toSquare[0]);
  assert.ok(move, `${from}-${to} should be legal`);
  applyMove(state, { ...move, ...options });
}

test("the standard position gives White twenty legal opening moves", () => {
  const state = initialState();
  assert.equal(allLegalMoves(state).length, 20);
  assert.equal(state.turn, "white");
});

test("pinned pieces cannot expose their king to check", () => {
  const state = stateFromFen("4k3/8/8/8/8/8/4r3/4K2R w - - 0 1");
  assert.deepEqual(legalMoves(state, [7, 7]), []);
});

test("castling is legal only when the king does not cross an attacked square", () => {
  const safe = stateFromFen("4k2r/8/8/8/8/8/8/4K2R w Kk - 0 1");
  const castle = legalMoves(safe, [7, 4]).find((move) => move.castle === "king");
  assert.ok(castle);
  applyMove(safe, castle);
  assert.equal(safe.board[7][6].type, "king");
  assert.equal(safe.board[7][5].type, "rook");

  const attacked = stateFromFen("4k2r/8/8/8/8/8/5r2/4K2R w K - 0 1");
  assert.equal(legalMoves(attacked, [7, 4]).some((move) => move.castle === "king"), false);
});

test("en passant removes the captured pawn and cannot expose the king", () => {
  const state = stateFromFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  play(state, "e5", "d6");
  assert.equal(state.board[2][3].type, "pawn");
  assert.equal(state.board[3][3], null);

  const discoveredCheck = stateFromFen("k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  assert.equal(legalMoves(discoveredCheck, [3, 4]).some((move) => move.enPassant), false);
});

test("promotion supports all four standard choices", () => {
  const state = stateFromFen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  const moves = legalMoves(state, [1, 0]);
  assert.equal(moves.length, 1);
  for (const promotion of ["queen", "rook", "bishop", "knight"]) {
    const copy = stateFromFen("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    const move = legalMoves(copy, [1, 0])[0];
    applyMove(copy, { ...move, promotion });
    assert.equal(copy.board[0][0].type, promotion);
  }
});

test("checkmate and stalemate are distinguished", () => {
  assert.equal(gameStatus(stateFromFen("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")).type, "checkmate");
  assert.equal(gameStatus(stateFromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).type, "stalemate");
});

test("automatic 75-move and insufficient-material draws are detected", () => {
  assert.equal(gameStatus(stateFromFen("4k2r/8/8/8/8/8/8/4K2R w - - 150 76")).reason, "75-move rule");
  assert.equal(isInsufficientMaterial(stateFromFen("4k3/8/8/8/8/8/8/4K1B1 w - - 0 1")), true);
  assert.equal(gameStatus(stateFromFen("4k3/8/8/8/8/8/8/4K1B1 w - - 0 1")).type, "draw");
});

test("position keys include the side to move and castling availability", () => {
  const state = initialState();
  const original = positionKey(state);
  state.turn = "black";
  assert.notEqual(positionKey(state), original);
  state.turn = "white";
  state.castling.whiteKing = false;
  assert.notEqual(positionKey(state), original);
});

test("repetition keys count en passant only when the capture is legal", () => {
  const possibleCapture = stateFromFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  const sameWithoutCaptureRight = stateFromFen("4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1");
  assert.notEqual(positionKey(possibleCapture), positionKey(sameWithoutCaptureRight));

  const noAdjacentPawn = stateFromFen("4k3/8/8/3p4/8/8/P7/4K3 w - d6 0 1");
  const noEnPassantRight = stateFromFen("4k3/8/8/3p4/8/8/P7/4K3 w - - 0 1");
  assert.equal(positionKey(noAdjacentPawn), positionKey(noEnPassantRight));
});
