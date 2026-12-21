"use client";
import { useState, useEffect } from "react";
import { BOARDS } from "./lib/boards";

export function useBoard() {
  const [board, setBoardState] = useState("GSEB");
  useEffect(() => {
    try {
      const b = window.localStorage.getItem("gd_board");
      if (b && BOARDS.some(x => x.id === b)) setBoardState(b);
    } catch {}
  }, []);
  function setBoard(b) {
    setBoardState(b);
    try { window.localStorage.setItem("gd_board", b); } catch {}
  }
  return [board, setBoard];
}

export default function BoardPicker({ board, setBoard }) {
  return (
    <div className="group">
      <span className="label" id="bd">Board</span>
      <div className="chips" role="group" aria-labelledby="bd">
        {BOARDS.map(b => (
          <button key={b.id} className="chip" aria-pressed={board === b.id} onClick={() => setBoard(b.id)} style={{ "--c": "var(--teal)" }}>{b.label}</button>
        ))}
      </div>
    </div>
  );
}
