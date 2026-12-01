import { debug } from "./debug";
import * as a1lib from "alt1";
import ChatBoxReader from "alt1/chatbox";

/** Things the boss says in chat. Tiles has no line (it always comes with bleed). */
export type SpecTag = "bleed" | "crosscut" | "lunge" | "meatball" | "waves" | "diamond" | "mindflail" | "persist"
    | "death"      // boss died
    | "startfight"
    | "newfight";  // new instance session started (also covers a failed kill)

// Matched against a normalised line (lowercase letters only, 0->o and i/j/! folded to l to absorb OCR slips).
const PHRASES: { tag: SpecTag, text: string }[] = [
    { tag: "startfight", text: "Are you so hungry for death" },
    { tag: "startfight", text: "Just give in. Join us" },
    { tag: "lunge", text: "Nowhere is beyond our reach" },
    { tag: "crosscut", text: "Fall in line" },
    { tag: "crosscut", text: "Suffer unto me" },
    { tag: "meatball", text: "Bear the crimson mark" },
    { tag: "bleed", text: "Your blood becomes tribute" },
    { tag: "diamond", text: "Let the sanguine engulf you" },
    { tag: "waves", text: "Drown in blood" },
    { tag: "mindflail", text: "Your mind betrays you" },
    { tag: "persist", text: "We must persist" },
    { tag: "death", text: "This cannot be" },
    { tag: "newfight", text: "Welcome to your session against" },
].map(p => ({ tag: p.tag as SpecTag, text: normalise(p.text) }));

function normalise(s: string) {
    return s.toLowerCase().replace(/[^a-z0|!]/g, "").replace(/0/g, "o").replace(/[ij|!]/g, "l");
}

export function matchSpecLine(line: string): SpecTag | null {
    const n = normalise(line);
    for (const p of PHRASES) if (n.includes(p.text)) return p.tag;
    return null;
}

const FIND_RETRY_MS = 2000;

export class SpecChat {
    private reader = new ChatBoxReader();
    private lastFindAttempt = 0;
    private failures = 0;
    private lastRecognized: {tag: SpecTag, at: number} | null = null;
    health() { return {found: !!this.reader.pos, failures: this.failures, lastRecognized: this.lastRecognized}; }
    private seen = new Map<string, number>();
    private untimedVisible = new Set<SpecTag>();
    constructor(private onTag: (tag: SpecTag, at?: number) => void) {
        this.reader.diffRead = false; // Read full frames; deduplicate recognized events ourselves.
        this.reader.diffReadUseTimestamps = true;
        // Only the colours we need (fewer colours = more accurate OCR), measured in-game.
        this.reader.readargs = {
            colors: [
                a1lib.mixColor(159, 255, 159),
                a1lib.mixColor(153, 255, 153),  // boss message text (pale green)
                a1lib.mixColor(131, 19, 56),    // "Lady Karmina Ghrazi" name
                a1lib.mixColor(109, 87, 135),   // "Lord Vasily Ghrazi" name
                a1lib.mixColor(255, 255, 255),  // white (system lines, keeps diff-reading stable)
                a1lib.mixColor(127, 169, 255),  // timestamps
            ],
        };
    }

    /** Call regularly. Finds the chatbox if needed, then reads new lines. */
    tick() {
        if (!this.reader.pos) {
            const now = Date.now();
            if (now - this.lastFindAttempt < FIND_RETRY_MS) return;
            this.lastFindAttempt = now;
            try { this.reader.find(); debug("chat-find", {position: this.reader.pos}); } catch (e) { debug("chat-find-error", String(e), 5000); }
            return;
        }
        let lines: { text: string }[] | null = null;
        try { lines = this.reader.read(); this.failures = 0; debug("chat-read", {position: this.reader.pos, count: lines?.length ?? null}, 5000); } catch (e) {
            debug("chat-read-error", String(e), 5000);
            if (++this.failures >= 3) { this.reader.pos = null; debug('chat-reacquire'); }
        }
        const status = document.getElementById('chat-health');
        if (status) status.textContent = !this.reader.pos ? 'Searching for chat…' : this.lastRecognized
            ? `Chat found · last: ${this.lastRecognized.tag} (${Math.max(0, Math.floor((Date.now() - this.lastRecognized.at) / 1000))}s ago)`
            : 'Chat found · waiting for readable attack text';
        if (!lines) return;
        const visible = new Set<SpecTag>();
        let precedingTime: string | null = null;
        for (const l of lines) {
            const text = l.text.trim();
            if (!text) continue;
            const stamp = text.match(/^\[?(\d{2}):(\d{2}):(\d{2})/);
            if (stamp) precedingTime = stamp.slice(1).join(':');
            const tag = matchSpecLine(text);
            debug("chat-line", {text, normalized: normalise(text), tag});
            if (!tag) {
                // Only a timestamp-only line can lend its timestamp to the next line.
                if (!/^\[?\d{2}:\d{2}:\d{2}[^a-zA-Z]*$/.test(text)) precedingTime = null;
                continue;
            }
            visible.add(tag);
            const timestamp = precedingTime;
            // Consume a standalone timestamp for the following line only.
            precedingTime = null;
            const now = Date.now();
            let at = now;
            if (timestamp) {
                const [h, m, sec] = timestamp.split(':').map(Number);
                const date = new Date(now);
                date.setHours(h, m, sec, 0);
                if (date.getTime() > now + 60000) date.setDate(date.getDate() - 1);
                at = date.getTime();
            }
            const key = `${tag}:${timestamp}`;
            if (timestamp ? this.seen.has(key) : this.untimedVisible.has(tag)) {
                debug('chat-duplicate', {tag, timestamp}, 5000);
                continue;
            }
            if (timestamp) this.seen.set(key, now);
            if (this.seen.size > 1000) this.seen.delete(this.seen.keys().next().value);
            debug('chat-event', {tag, timestamp, at});
            this.lastRecognized = {tag, at};
            this.onTag(tag, at);
        }
        this.untimedVisible = visible;
    }
}
