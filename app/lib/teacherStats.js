import { buildStats } from "./stats";

// One student's numbers for the teacher view (rows = progress rows of the last 30 days).
export function studentSummary(rows) {
  const st = buildStats(rows);
  let pts = 0, max = 0, last = null;
  for (const r of rows) {
    if (r.kind === "score") { pts += r.score || 0; max += r.total || 0; }
    const t = new Date(r.created_at).getTime();
    if (last === null || t > last) last = t;
  }
  const weak = st.subjects.filter(s => s.avg !== null && s.avg < 60).sort((a, b) => a.avg - b.avg)[0];
  return {
    streak: st.streak,
    doubts: st.totals.doubts,
    study: st.totals.quizzes + st.totals.cards + st.totals.exams,
    avg: max ? Math.round((pts * 100) / max) : null,
    weak: weak ? weak.subject : null,
    last: last === null ? null : new Date(last).toISOString(),
  };
}

export function codeFrom(rand = Math.random) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += A[Math.floor(rand() * A.length)];
  return s;
}
