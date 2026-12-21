import { FREE_LIMIT, PRO_LIMIT, BOARDS, STREAMS, getBoard, getStream, isSenior, planKey, normKey } from "./boards";

// Reads the student's locked board, class and stream, and works out their Pro pass.
export async function loadAccount(admin, userId) {
  const { data: rows } = await admin.from("profiles").select("*").eq("id", userId);
  const p = rows && rows[0];
  const cls = p ? Number(p.cls) : 0;
  const okBoard = p && BOARDS.some(b => b.id === p.board);
  const okClass = cls >= 8 && cls <= 12;
  const okStream = !isSenior(cls) || STREAMS.some(s => s.id === p.stream);
  const active = !!(p && p.plan === "pro" && p.plan_until && new Date(p.plan_until) > new Date());
  const proKey = active ? normKey(p.plan_board || "GSEB") : null;
  if (!okBoard || !okClass || !okStream) {
    return { setup: false, active, proKey, until: active ? p.plan_until : null, pro: false, limit: FREE_LIMIT };
  }
  const board = getBoard(p.board).id;
  const stream = isSenior(cls) ? getStream(p.stream).id : null;
  const key = planKey(board, cls, stream);
  const pro = active && proKey === key;
  return { setup: true, board, cls, stream, key, active, proKey, until: active ? p.plan_until : null, pro, limit: pro ? PRO_LIMIT : FREE_LIMIT };
}
