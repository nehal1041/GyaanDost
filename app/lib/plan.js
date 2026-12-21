import { FREE_LIMIT, PRO_LIMIT } from "./boards";

// Works out if this student has an active Pro pass for the chosen board.
export async function planFor(admin, userId, boardId) {
  const { data: rows } = await admin.from("profiles").select("*").eq("id", userId);
  const p = rows && rows[0];
  const active = !!(p && p.plan === "pro" && p.plan_until && new Date(p.plan_until) > new Date());
  const proBoard = active ? (p.plan_board || "GSEB") : null;
  const pro = active && proBoard === boardId;
  return { active, proBoard, until: active ? p.plan_until : null, pro, limit: pro ? PRO_LIMIT : FREE_LIMIT };
}
