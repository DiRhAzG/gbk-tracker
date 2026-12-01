const entries: object[] = [];
const recent = new Map<string, number>();
export function debug(event: string, data: unknown = null, throttle = 0) {
 const now = Date.now();
 if (throttle && now - (recent.get(event) || 0) < throttle) return;
 recent.set(event, now);
 entries.push({time: new Date(now).toISOString(), event, data});
 if (entries.length > 500) entries.shift();
}
export function setupDebug(state: () => unknown) {
 const output = document.getElementById('debug-output') as HTMLTextAreaElement;
 const status = document.getElementById('debug-status')!;
 document.getElementById('debug-copy')!.addEventListener('click', async () => {
  output.value = JSON.stringify({version: 1, capturedAt: new Date().toISOString(), state: state(), entries}, null, 2);
  output.hidden = false;
  try { await navigator.clipboard.writeText(output.value); status.textContent = 'Copied. Paste into Codex.'; }
  catch { output.focus(); output.select(); status.textContent = 'Press Ctrl+C to copy the selected report.'; }
 });
 document.getElementById('debug-clear')!.addEventListener('click', () => {
  entries.length = 0; recent.clear(); output.value = ''; output.hidden = true;
  status.textContent = 'Cleared. Reproduce the issue, then copy.';
 });
 window.addEventListener('error', e => debug('error', e.message));
 window.addEventListener('unhandledrejection', e => debug('rejection', String(e.reason?.stack || e.reason)));
 debug('startup');
}
