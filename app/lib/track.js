export function track(session, body) {
  if (!session) return;
  try {
    fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) }).catch(() => {});
  } catch (e) {}
}
