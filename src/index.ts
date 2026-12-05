import { setupChatArea } from "./chat-area";
import { setupFontTraining } from "./font-training";
import { debug, setupDebug, debugPhaseEvidence } from "./debug";
import * as a1lib from "alt1";
import "./index.html";
import "./appconfig.json";
import "./icon.png";
import { SpecChat, SpecTag, matchSpecLine } from "./chat";

// ----- Config -----

const TICK_MS = 300;          // how often we check the screen
const FULL_SCAN_MS = 600;     // min gap between full-screen searches
const BOSS_GONE_MS = 10_000;  // phase box gone this long = fight over, reset the spec cycle
const POS_PAD = 4;            // px of slack around the last known position

// ----- UI -----

const statusEl = document.getElementById("status") as HTMLDivElement;

function setStatus(text: string, cls: "" | "watching") {
    statusEl.textContent = text;
    statusEl.className = cls;
}

// ----- Detection -----
// "prefix" is the "Phase:" text, used to locate the box anywhere on screen.
// phaseN are the full "Phase: N" crops (same framing), used to read the number.

const PHASES = [1, 2, 3, 4, 5];
const HOLD_MS = 1500;  // keep showing the last phase briefly if the box is momentarily obscured

interface Needles { prefix: ImageData; phases: { phase: number, img: ImageData }[]; }
let needles: Needles | null = null;

// Keep each promise in a variable: `require(...).then(...)` gets compiled by webpack
// into an unbound `.then` call, which throws on load.
const prefixP: Promise<ImageData> = require("./assets/prefix.data.png");
const phaseP: Promise<ImageData>[] = [
    require("./assets/phase1.data.png"),
    require("./assets/phase2.data.png"),
    require("./assets/phase3.data.png"),
    require("./assets/phase4.data.png"),
    require("./assets/phase5.data.png"),
];
Promise.all([prefixP, ...phaseP]).then(([prefix, ...imgs]) => {
    needles = { prefix, phases: imgs.map((img, i) => ({ phase: PHASES[i], img })) };
});  // a load failure surfaces via the page's unhandledrejection handler

let lastPos: { x: number, y: number } | null = null;
let lastFullScan = 0;
let lastSeen = 0;          // last time the box was visible
let shownPhase: number | null = null;  // 0 = box visible but number not recognised

let phasePixels: ImageData | null = null;
let phaseMatch: object | null = null;

/** Reads the phase number from a capture whose top-left is at the box's text origin (ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â± POS_PAD). */
function readPhase(img: a1lib.ImgRef, n: Needles): number {
    for (const { phase, img: needle } of n.phases) {
        const hits = img.findSubimage(needle);
        if (hits.length) {
            phaseMatch = {template: `phase${phase}.data.png`, hits, width: needle.width, height: needle.height};
            return phase;
        }
    }
    return 0;
}

/** Checks around the last known position. Returns the phase (0 = unknown), or null if the box isn't there. */
function checkAtLastPos(n: Needles): number | null {
    phasePixels = null; phaseMatch = null;
    if (!lastPos) return null;
    const x = Math.max(0, lastPos.x - POS_PAD);
    const y = Math.max(0, lastPos.y - POS_PAD);
    const sample = n.phases[0].img;
    try {
        const img = a1lib.captureHold(x, y, sample.width + POS_PAD * 2, sample.height + POS_PAD * 2);
        phasePixels = img.toData();
        const hits = img.findSubimage(n.prefix);
        if (!hits.length) return null;
        lastPos = { x: x + hits[0].x, y: y + hits[0].y };
        return readPhase(img, n);
    } catch (e) { debug("phase-capture-error", {position: lastPos, error: String(e)}, 5000); }
    return null;
}

function scanFullScreen(n: Needles): boolean {
    const hits = a1lib.captureHoldFullRs().findSubimage(n.prefix);
    if (hits.length) { lastPos = hits[0]; return true; }
    return false;
}

// ----- Special attack cycles -----
// P1 and P4 start at spec 1. P2, P3 and P5 carry the position over from the phase
// before (e.g. if P4's last spec was #2, P5's first is #3).

type Phase = 1 | 2 | 3 | 4 | 5;
interface Spec { name: string; tags: SpecTag[]; }
const spec = (name: string, ...tags: SpecTag[]): Spec => ({ name, tags });

// `tags` = the chat lines each spec produces (tiles has none; it comes with bleed).
const CYCLES: Record<Phase, Spec[]> = {
    1: [
        spec("Crosscut", "crosscut"),
        spec("Lunge + waves", "lunge", "waves"),
        spec("Bleed + meatball", "bleed", "meatball"),
    ],
    2: [
        spec("Crosscut", "crosscut"),
        spec("Lunge + mind flail", "lunge", "mindflail"),
        spec("Bleed + waves", "bleed", "waves"),
    ],
    3: [
        spec("Crosscut", "crosscut"),
        spec("Lunge + waves", "lunge", "waves"),
        spec("Bleed + diamond", "bleed", "diamond"),
    ],
    4: [
        spec("Bleed + tiles", "bleed"),
        spec("Crosscut", "crosscut"),
        spec("Lunge + waves", "lunge", "waves"),
        spec("Bleed + meatball", "bleed", "meatball"),
        spec("Crosscut", "crosscut"),
        spec("Lunge + waves", "lunge", "waves"),
    ],
    5: [
        spec("Bleed + tiles", "bleed"),
        spec("Crosscut", "crosscut"),
        spec("Lunge + meatball", "lunge", "meatball"),
        spec("Bleed + tiles", "bleed"),
        spec("Crosscut", "crosscut"),
        spec("Lunge + waves/diamond", "lunge", "waves", "diamond"),
    ],
};
// Phase -> the phase it carries the spec position over from.
const CARRY_FROM: Partial<Record<Phase, Phase>> = { 2: 1, 3: 2, 5: 4 };
const isPhase = (p: number | null): p is Phase => p === 1 || p === 2 || p === 3 || p === 4 || p === 5;
// Chat lines this close together belong to the same spec. Observed: a spec's lines can be
// ~4s apart (lunge -> meatball/waves) while separate specs are >= ~11s apart.
const SPEC_GROUP_MS = 7000;

let specPhase: Phase | null = null;  // which cycle is active
let specIndex = 0;                    // index of the NEXT spec (0-based)

// The spec currently being heard in chat (its lines can arrive over a few seconds).
let group: { at: number, startIndex: number, tags: Set<SpecTag> } | null = null;

// After the boss dies its phase box can linger, so ignore phases until a new fight starts
// (welcome line, an earlier phase, or the box disappearing).
let fightOver = false;

/** Clears the spec cycle. `dead` = boss died (keep it cleared until the next fight). */
function resetFight(dead: boolean) {
    latestAttackAt = 0;
    specPhase = null; specIndex = 0; group = null;
    fightOver = dead;
    renderSpecs();
}

/**
 * A spec line was read from chat. Lines within SPEC_GROUP_MS are one spec: we pick the
 * first spec at/after where we were that has all the tags heard so far, and move past it.
 * That self-corrects if we ever drift (e.g. in P4, bleed + meatball can only be #4).
 */
let latestAttackAt = 0;
function onSpecTag(tag: SpecTag, at = Date.now()) {
    if (at < latestAttackAt) {
        debug('attack-stale', {tag, at, latestAttackAt});
        return;
    }
    debug("attack-tag", {tag, specPhase, specIndex, fightOver});
    if (tag === "startfight") { resetFight(false); updateSpecPhase(1, "opening-chat"); lastSeen = Date.now(); shownPhase = 1; setStatus("Phase 1", "watching"); return; }
    if (tag === "death") { resetFight(true); return; }
    if (tag === "newfight") { resetFight(false); return; }
    if (specPhase === null || tag === "persist") { debug("attack-ignored", {reason: specPhase === null ? "no phase" : "persist"}); return; }
    latestAttackAt = Math.max(latestAttackAt, at);
    const now = at;
    if (!group || now - group.at > SPEC_GROUP_MS) {
        group = { at: now, startIndex: specIndex, tags: new Set() };
    }
    group.at = now;
    group.tags.add(tag);

    const cycle = CYCLES[specPhase];
    const heard = Array.from(group.tags);
    for (let step = 0; step < cycle.length; step++) {
        const k = (group.startIndex + step) % cycle.length;
        if (heard.every(t => cycle[k].tags.indexOf(t) !== -1)) {
            specIndex = (k + 1) % cycle.length;
            debug("attack-advanced", {heard, matchedIndex: k, specIndex});
            break;
        }
    }
    debug("attack-result", {heard, specPhase, specIndex});
    renderSpecs(true, at);  // chat comes a little before the spec lands, so show it after a delay
}

const chat = new SpecChat(onSpecTag);
setupChatArea(area => chat.setChatArea(area));
setupFontTraining(() => chat.captureForTraining(), p => chat.useFont(p));
document.getElementById('debug-capture')!.addEventListener('click', () => chat.saveCapture());

// Hook for offline tests / devtools: feed fake phases and chat lines.
(window as any).specDebug = {
    phase: (p: number) => updateSpecPhase(p),
    chat: (line: string) => { const t = matchSpecLine(line); if (t) onSpecTag(t); return t; },
    state: () => ({ specPhase, specIndex, fightOver, next: specPhase ? CYCLES[specPhase][specIndex].name : null }),
    resetGroup: () => { group = null; },
};

const specEl = document.getElementById("spec") as HTMLDivElement;
const specLabelEl = document.getElementById("spec-label") as HTMLDivElement;
const specNextEl = document.getElementById("spec-next") as HTMLDivElement;
const specThenEl = document.getElementById("spec-then") as HTMLDivElement;

/** Call when a spec has happened: move on to the next one in the cycle. */
function advanceSpec(by = 1) {
    if (specPhase === null) return;
    const len = CYCLES[specPhase].length;
    specIndex = (specIndex + by + len) % len;
    group = null;
    renderSpecs();
}
(document.getElementById("spec-adv") as HTMLButtonElement).addEventListener("click", () => advanceSpec(1));
(document.getElementById("spec-back") as HTMLButtonElement).addEventListener("click", () => advanceSpec(-1));

let phaseCandidate: {phase: number, since: number, count: number} | null = null;
function updateSpecPhase(phase: number | null, source = "screen") {
    const decision = (outcome: string) => {
        const evidence = {outcome, source, from: specPhase, detected: phase, fightOver,
            candidate: phaseCandidate && {...phaseCandidate}, position: source === "screen" ? lastPos && {...lastPos} : null, match: source === "screen" ? phaseMatch : null};
        debug('phase-decision', evidence);
        debugPhaseEvidence(evidence, source === "screen" ? phasePixels : null);
    };
    if (specPhase !== null && isPhase(phase) && phase < specPhase && !fightOver) {
        const now = Date.now();
        if (phaseCandidate?.phase !== phase) phaseCandidate = {phase, since: now, count: 0};
        phaseCandidate.count++;
        if (phaseCandidate.count < 5 || now - phaseCandidate.since < 1500) {
            decision('pending-backward-confirmation');
            return;
        }
    } else phaseCandidate = null;
    if (phase === 1 || phase === 2 || phase === 3) fightOver = false;
    if (fightOver || !isPhase(phase) || phase === specPhase) {
        if (phase !== specPhase) decision('ignored');
        return;
    }
    decision('accepted');
    // Carry the position over only from the phase that directly precedes this one
    // (P1->P2->P3, P4->P5). Anything else - P1, P4, or opening the app mid-fight - starts at #1.
    const carries = specPhase !== null && CARRY_FROM[phase] === specPhase;
    debug("phase-change", {from: specPhase, to: phase, carries, candidate: phaseCandidate, position: lastPos, match: phaseMatch});
    specPhase = phase;
    specIndex = carries ? specIndex % CYCLES[phase].length : 0;
    group = null;
    renderSpecs();
}

// The boss's chat line comes ~2s before the spec actually happens, so chat-driven
// advances wait this long before showing. Everything else (phase changes, resets,
// the Back / Spec done buttons) shows immediately.
const DISPLAY_DELAY_MS = 2000;
let pendingRender: ReturnType<typeof setTimeout> | null = null;

function renderSpecs(delayed = false, at = Date.now()) {
    const delay = Math.max(0, at + DISPLAY_DELAY_MS - Date.now());
    if (delay === 0) delayed = false;
    if (delayed) {
        // One timer per spec: extra lines of the same spec don't push it back.
        // drawSpecs() reads the state when it fires, so it shows the latest result.
        if (pendingRender === null) {
            pendingRender = setTimeout(() => { pendingRender = null; drawSpecs(); }, delay);
        }
        return;
    }
    if (pendingRender !== null) { clearTimeout(pendingRender); pendingRender = null; }
    drawSpecs();
}

function drawSpecs() {
    specEl.hidden = specPhase === null;
    if (specPhase === null) return;
    const cycle = CYCLES[specPhase];
    specLabelEl.textContent = `P${specPhase} next spec (${specIndex + 1}/${cycle.length})`;
    specNextEl.textContent = cycle[specIndex].name;
    specThenEl.textContent = `then: ${cycle[(specIndex + 1) % cycle.length].name}`;
}

function tick() {
    debug("poll", {pixel: window.alt1?.permissionPixel, linked: window.alt1?.rsLinked, imagesReady: !!needles, specPhase, specIndex}, 5000);
    if (!window.alt1) return;
    if (!alt1.permissionPixel) { setStatus("Pixel permission needed", ""); return; }
    if (!alt1.rsLinked) { setStatus("RuneScape not found", ""); return; }
    if (!needles) { setStatus("LoadingÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦", ""); return; }

    const now = Date.now();
    let phase = checkAtLastPos(needles);
    if (phase === null && now - lastFullScan >= FULL_SCAN_MS) {
        lastFullScan = now;
        if (scanFullScreen(needles)) phase = checkAtLastPos(needles);
    }

    debug("phase-observation", {phase, lastPos, absentMs: now - lastSeen}, 5000);
    if (phase !== null) {
        lastSeen = now;
        shownPhase = phase;
    } else if (now - lastSeen > HOLD_MS) {
        shownPhase = null;
    }

    if (phase === null || phase === 0) phaseCandidate = null;
    if (phase !== null && phase !== 0) updateSpecPhase(phase);
    else if (now - lastSeen > BOSS_GONE_MS && (specPhase !== null || fightOver)) {  // boss gone
        debug("phase-reset", {reason: "phase box absent", absentMs: now - lastSeen, from: specPhase});
        specPhase = null; fightOver = false; renderSpecs();
    }

    chat.tick();

    if (shownPhase === null) setStatus("No boss phase shown", "watching");
    else if (shownPhase === 0) setStatus("Phase: ?", "watching");
    else setStatus(`Phase ${shownPhase}`, "watching");
}

setupDebug(() => ({specPhase, specIndex, fightOver, shownPhase, lastPos, displayedAttack: specNextEl.textContent, latestAttackAt, chat: chat.health(), group: group && {...group, tags: Array.from(group.tags)}}));

if (window.alt1) {
    alt1.identifyAppUrl("./appconfig.json");
    setStatus("No boss phase shown", "watching");
    setInterval(tick, TICK_MS);
} else {
    const url = new URL("./appconfig.json", document.location.href).href;
    statusEl.innerHTML = `Open in Alt1: <a style="color:#c9b98a" href="alt1://addapp/${url}">add app</a>`;
    if (location.hash === "#preview") { specPhase = 4; specIndex = 1; renderSpecs(); }
}
