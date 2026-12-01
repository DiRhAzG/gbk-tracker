const entries: object[] = [];
const important: object[] = [];
const phaseEvidence: object[] = [];
export function debugPhaseEvidence(data: object, pixels: ImageData | null) {
 let image: string | null = null;
 if (pixels) {
  try {
   const canvas = document.createElement('canvas');
   canvas.width = pixels.width; canvas.height = pixels.height;
   canvas.getContext('2d')!.putImageData(pixels, 0, 0);
   image = canvas.toDataURL('image/png');
  } catch (e) { debug('phase-image-error', String(e)); }
 }
 phaseEvidence.push({time: new Date().toISOString(), ...data, image});
 if (phaseEvidence.length > 40) phaseEvidence.shift();
}
const values = new Map<string, string>();
const recent = new Map<string, number>();
export function debug(event: string, data: unknown = null, throttle = 0) {
 const now = Date.now();
 if (event === 'chat-line') {
  const key = JSON.stringify(data);
  if (values.has(key)) return;
  values.set(key, key);
  if (values.size > 1000) values.delete(values.keys().next().value);
 }
 if (throttle && now - (recent.get(event) || 0) < throttle) return;
 recent.set(event, now);
 const entry = {time: new Date(now).toISOString(), event, data: data === undefined ? null : JSON.parse(JSON.stringify(data))};
 entries.push(entry);
 if (/^(attack-|phase-|chat-event|.*error|rejection)/.test(event)) {
  important.push(entry);
  if (important.length > 300) important.shift();
 }
 if (entries.length > 500) entries.shift();
}
export function setupDebug(state: () => unknown) {
 const output = document.getElementById('debug-output') as HTMLTextAreaElement;
 const status = document.getElementById('debug-status')!;
 document.getElementById('debug-copy')!.addEventListener('click', async () => {
  output.value = JSON.stringify({version: 2, capturedAt: new Date().toISOString(), state: state(), entries, important, phaseEvidence}, null, 2);
  output.hidden = false;
  try { await navigator.clipboard.writeText(output.value); status.textContent = 'Copied. Paste into Codex.'; }
  catch { output.focus(); output.select(); status.textContent = 'Press Ctrl+C to copy the selected report.'; }
 });
 document.getElementById('debug-clear')!.addEventListener('click', () => {
  entries.length = 0; important.length = 0; phaseEvidence.length = 0; values.clear(); recent.clear(); output.value = ''; output.hidden = true;
  status.textContent = 'Cleared. Reproduce the issue, then copy.';
 });
 window.addEventListener('error', e => debug('error', e.message));
 window.addEventListener('unhandledrejection', e => debug('rejection', String(e.reason?.stack || e.reason)));
 debug('startup');
}
