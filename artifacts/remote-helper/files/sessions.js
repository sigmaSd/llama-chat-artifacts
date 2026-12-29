// Sessions: every step is saved as it happens, so that one can go on after the app was closed.
let SFILE = 'remote-helper/sessions.json', sessions = [], saving = Promise.resolve();
async function loadSessions() {
  try { const t = await llamachat.read(SFILE); sessions = t ? JSON.parse(t) : []; } catch (e) { sessions = []; }
}
function writeSessions() {
  const text = JSON.stringify(sessions);
  return saving = saving.catch(() => {}).then(() => llamachat.write(SFILE, text));
}
function saveSession() {
  if (!S?.steps.length) return;
  const end = S.steps.at(-1), one = {key: S.key, goal: S.goal, remote: S.remote, steps: S.steps, corners, at: Date.now(), fixed: end.kind === 'end' && end.ok};
  sessions = [structuredClone(one), ...sessions.filter(x => x.key !== S.key)].slice(0, 12);
  writeSessions().catch(e => { if (S && !S.warned) { S.warned = true; sheet("<h2>This session isn't being saved</h2><p>" + esc(errText(e)) + '</p>', [['OK', closeSheet, true]]); } });
}
function drawSessions() {
  $('sessions').innerHTML = sessions.length ? '<h2>Go on where you stopped</h2>' + sessions.map(s => `<div class="sess"><button class="btn" data-go="${esc(s.key)}">${esc(s.goal)}<small>${s.fixed ? 'Fixed' : 'Not finished'}, ${s.steps.length} step${s.steps.length > 1 ? 's' : ''}, ${new Date(s.at).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})}</small></button>
    <button class="link" data-drop="${esc(s.key)}" aria-label="Delete the session ${esc(s.goal)}">Delete</button></div>`).join('') : '';
}
$('sessions').onclick = e => {
  const t = e.target.closest('button'); if (!t) return;
  const s = sessions.find(x => x.key === (t.dataset.go || t.dataset.drop)); if (!s) return;
  if (t.dataset.go) return begin(remotes.find(r => r.key === s.remote.key) || s.remote, s.goal, s);
  sheet(`<h2>Delete this session?</h2><p>${esc(s.goal)}</p>`, [['Delete', () => {
    sessions = sessions.filter(x => x !== s); closeSheet(); drawSessions();
    writeSessions().catch(x => $('homeErr').textContent = "It couldn't be deleted: " + errText(x));
  }, true], ['Keep it', closeSheet]]);
};
