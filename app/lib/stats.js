const IST = 5.5 * 3600 * 1000;

export function istDay(t) {
  return new Date(new Date(t).getTime() + IST).toISOString().slice(0, 10);
}
function addDays(day, n) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function buildStats(rows, now = Date.now()) {
  const today = istDay(now);
  const days = new Set();
  const perDay = {};
  const totals = { doubts: 0, quizzes: 0, cards: 0, exams: 0 };
  const subj = {};
  for (const r of rows) {
    const day = istDay(r.created_at);
    days.add(day);
    const s = subj[r.subject] || (subj[r.subject] = { subject: r.subject, doubts: 0, study: 0, tests: 0, pts: 0, max: 0 });
    if (r.kind === "score") {
      s.tests += 1;
      s.pts += r.score || 0;
      s.max += r.total || 0;
      continue;
    }
    perDay[day] = (perDay[day] || 0) + 1;
    if (r.kind === "doubt") { totals.doubts += 1; s.doubts += 1; }
    else {
      s.study += 1;
      if (r.kind === "quiz") totals.quizzes += 1;
      else if (r.kind === "cards") totals.cards += 1;
      else if (r.kind === "exam") totals.exams += 1;
    }
  }
  let streak = 0;
  let cur = days.has(today) ? today : addDays(today, -1);
  while (days.has(cur)) { streak += 1; cur = addDays(cur, -1); }

  const week = [];
  for (let i = 6; i >= 0; i--) {
    const day = addDays(today, -i);
    week.push({ day, label: new Date(day + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), n: perDay[day] || 0 });
  }
  const subjects = Object.values(subj)
    .map(s => ({ subject: s.subject, doubts: s.doubts, study: s.study, tests: s.tests, avg: s.max ? Math.round((s.pts * 100) / s.max) : null }))
    .sort((a, b) => b.doubts + b.study - (a.doubts + a.study));

  const weak = subjects.filter(s => s.avg !== null && s.avg < 60).sort((a, b) => a.avg - b.avg)[0];
  let tip;
  if (weak) tip = "Revise " + weak.subject + ". Your quiz average there is " + weak.avg + "%.";
  else if (!rows.length) tip = "Ask your first doubt or make a quiz to start your progress.";
  else if (streak === 0) tip = "Do one doubt or quiz today to start a new streak.";
  else tip = "Great going! Keep your streak alive tomorrow.";
  return { streak, totals, week, subjects, tip, any: rows.length > 0 };
}
