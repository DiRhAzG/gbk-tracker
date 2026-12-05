import { FontProfile } from "./font-profiles";
import { debug } from "./debug";
import * as a1lib from "alt1";
import * as OCR from "alt1/ocr";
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
    private manualArea: {x:number,y:number,width:number,height:number,bottom:number} | null = null;
    private anchors: {left:ImageData,right:ImageData,bottom:number} | null = null;
    setChatArea(area: {x:number,y:number,width:number,height:number,bottom:number} | null) {
        if (!area) {
            localStorage.removeItem('gbk.chatAnchors.v1'); this.anchors=null; this.manualArea=null; this.reader.pos=null; return;
        }
        if (!Object.values(area).every(Number.isInteger) || area.width<48 || area.height<48 || area.bottom<0 || area.bottom>=area.height) throw Error('Select a chat frame at least 48 pixels wide and tall.');
        const size=24;
        const left=a1lib.captureHold(area.x,area.y,size,size).toData();
        const right=a1lib.captureHold(area.x+area.width-size,area.y+area.height-size,size,size).toData();
        const pack=(d:ImageData)=>({width:d.width,height:d.height,data:Array.from(d.data)});
        localStorage.setItem('gbk.chatAnchors.v1',JSON.stringify({left:pack(left),right:pack(right),bottom:area.bottom}));
        this.anchors={left,right,bottom:area.bottom};this.manualArea=area;this.restoreChatArea();
        debug('chat-anchors-saved',{size,bottom:area.bottom});
    }
    private locateAnchors() {
        if(!this.anchors)return;
        const img=a1lib.captureHoldFullRs();
        const left=img.findSubimage(this.anchors.left),right=img.findSubimage(this.anchors.right);
        const pairs=left.flatMap(l=>right.filter(r=>r.x>l.x&&r.y>l.y).map(r=>({l,r})));
        if(pairs.length!==1){this.reader.pos=null;this.manualArea=null;debug('chat-anchor-search',{left:left.length,right:right.length,pairs:pairs.length},5000);return;}
        const {l,r}=pairs[0];
        this.manualArea={x:img.x+l.x,y:img.y+l.y,width:r.x-l.x+24,height:r.y-l.y+24,bottom:this.anchors.bottom};
        this.restoreChatArea();
    }
    private restoreChatArea() {
        const a = this.manualArea;
        if (!a) return;
        const box = {rect: new a1lib.Rect(a.x,a.y,a.width,a.height),timestamp:true,type:'main' as const,leftfound:true,
            topright:{x:a.x+a.width,y:a.y,type:'full' as const},botleft:{x:a.x,y:a.y+a.height,type:'main' as const},line0x:0,line0y:a.height-a.bottom};
        this.reader.pos = {mainbox:box,boxes:[box]};
    }
    captureForTraining() {
        if (this.manualArea) {
            const a=this.manualArea;
            return a1lib.captureHold(a.x,a.y,a.width,a.height).toData();
        }
        return this.reader.lastReadBuffer?.toData() || null;
    }
    useFont(profile: FontProfile | null) {
        this.reader.font = profile ? {name: profile.name, lineheight: profile.lineheight, dy: profile.dy, badgey: -9, def: profile.font} : null;
        if (profile) {
            const color = a1lib.mixColor(...profile.color);
            if (!this.reader.readargs.colors.includes(color)) this.reader.readargs.colors.push(color);
        }
        debug('font-profile', {id: profile?.id || 'default'});
    }
    saveCapture() {
        const buffer = this.reader.lastReadBuffer;
        if (!buffer) return;
        const data = buffer.toData();
        const canvas = document.createElement('canvas');
        canvas.width = data.width; canvas.height = data.height;
        canvas.getContext('2d')!.putImageData(data, 0, 0);
        const link = document.createElement('a');
        link.download = 'gbk-chat-capture.png'; link.href = canvas.toDataURL(); link.click();
    }
    private failures = 0;
    private lastRecognized: {tag: SpecTag, at: number} | null = null;
    health() { return {found: !!this.reader.pos, manualArea: this.manualArea, failures: this.failures, lastRecognized: this.lastRecognized}; }
    private seen = new Map<string, number>();
    private untimedVisible = new Set<SpecTag>();
    constructor(private onTag: (tag: SpecTag, at?: number) => void) {
        try {
            localStorage.removeItem('gbk.chatArea.v1');
            const saved=JSON.parse(localStorage.getItem('gbk.chatAnchors.v1') || 'null');
            if(saved){
                const unpack=(d:any)=>{if(d.width!==24||d.height!==24||!Array.isArray(d.data)||d.data.length!==2304)throw Error('Invalid anchors');return new ImageData(new Uint8ClampedArray(d.data),24,24);};
                if(!Number.isInteger(saved.bottom)||saved.bottom<0||saved.bottom>2160)throw Error('Invalid anchor offset');
                this.anchors={left:unpack(saved.left),right:unpack(saved.right),bottom:saved.bottom};
            }
        } catch(e) { debug('chat-area-load-error',String(e)); }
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
        if(this.anchors) {
            try {this.locateAnchors();} catch(e){this.reader.pos=null;debug('chat-anchor-error',String(e),5000);}
            if(!this.reader.pos)return;
        }
        if (!this.reader.pos && this.manualArea) this.restoreChatArea();
        if (!this.reader.pos) {
            const now = Date.now();
            if (now - this.lastFindAttempt < FIND_RETRY_MS) return;
            this.lastFindAttempt = now;
            try { this.reader.find(); debug("chat-find", {position: this.reader.pos}); } catch (e) { debug("chat-find-error", String(e), 5000); }
            return;
        }
        let lines: { text: string, basey?: number }[] | null = null;
        try { lines = this.reader.read(); this.failures = 0; debug("chat-read", {position: this.reader.pos, count: lines?.length ?? null}, 5000); } catch (e) {
            debug("chat-read-error", String(e), 5000);
            if (++this.failures >= 3) { this.reader.pos = null; debug('chat-reacquire'); }
        }
        const status = document.getElementById('chat-health');
        if (status) status.textContent = !this.reader.pos ? 'Searching for chatâ€¦' : this.lastRecognized
            ? `Chat found Â· last: ${this.lastRecognized.tag} (${Math.max(0, Math.floor((Date.now() - this.lastRecognized.at) / 1000))}s ago)`
            : 'Chat found Â· waiting for readable attack text';
        if (!lines) return;
        const visible = new Set<SpecTag>();
        let precedingTime: string | null = null;
        for (const l of lines) {
            let text = l.text.trim();
            // A bad read of the colored boss name can stop the normal reader before
            // reaching the message. Independently scan the green message body.
            const buffer = this.reader.lastReadBuffer;
            const font = this.reader.font;
            if (!matchSpecLine(text) && buffer && font && l.basey !== undefined) {
                const data = buffer.toData();
                const y = l.basey - buffer.y;
                for (let x = 0; x < data.width && y >= 0 && y < data.height; x += 24) {
                    const found = OCR.findReadLine(data, font.def, [[153,255,153], [159,255,159]], x, y, Math.min(24, data.width-x), 1);
                    if (matchSpecLine(found.text)) {
                        const stamp = text.match(/^\[?\d{2}:\d{2}:\d{2}/)?.[0] || '';
                        debug('chat-body-recovered', {original: text, recovered: found.text});
                        text = `${stamp} ${found.text}`;
                        break;
                    }
                }
            }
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
