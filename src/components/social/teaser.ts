import { trailerSound } from "./trailerSound";
import { boundaries, frameType, outputChoice, type SoundDesign, type Look } from "@/lib/social/animation";

export type Source = HTMLImageElement | HTMLVideoElement;
export type Cut = { panels?:HTMLImageElement[]; hook: string; turn: string; title: string; author: string; look: Look; payoff:string; cta:string; fit:boolean; shots:(Source|undefined)[]; cover?:HTMLImageElement; sound:SoundDesign; track?:File };
export const lengthMs = 10000;
const W = 1080, H = 1920;
const palettes = {
  ember: ["#1e0c16", "#ffaf83", "#fff6ed"],
  noir: ["#071828", "#8ce2de", "#f5f7ff"],
  paper: ["#31251f", "#ebca90", "#fff7df"],
};
type Pen = CanvasRenderingContext2D;

function place(c: Pen, src: Source, fit: boolean, zoom: number, offset: number) {
  const [w, h] = src instanceof HTMLVideoElement ? [src.videoWidth,src.videoHeight] : [src.naturalWidth,src.naturalHeight];
  if (!w || !h) return;
  const scale = (fit ? Math.min(W/w,H/h) : Math.max(W/w,H/h)) * zoom;
  c.drawImage(src, (W - w*scale) * offset, (H - h*scale)/2, w*scale, h*scale);
}

export function still(src: Source, fit: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 720; canvas.height = 1280;
  const c = canvas.getContext("2d")!;
  c.scale(2/3,2/3);
  c.fillStyle = "#101015"; c.fillRect(0,0,W,H);
  place(c,src,fit,1,0.5);
  return canvas.toDataURL("image/jpeg",0.83);
}

function lines(c: Pen, text: string, size: number, serif: boolean) {
  let rows: string[];
  do {
    c.font = serif ? "bold " + size + "px Georgia, serif" : "700 " + size + "px Arial, sans-serif";
    rows = [];
    let line = "";
    for (const word of text.trim().split(/\s+/)) {
      if (line && c.measureText(line + " " + word).width > 808) { rows.push(line); line = ""; }
      line = line ? line + " " + word : word;
    }
    if (line) rows.push(line);
    if (rows.length * size <= 400 || size <= 38) break;
    size -= 4;
  } while (true);
  return { rows, size };
}

function reveal(c: Pen, cut: Cut, p: number) {
  const [,accent,ink] = palettes[cut.look];
  const ease = 1 - (1 - Math.min(1,p*4)) ** 3;
  const cover = cut.cover;
  c.save();
  c.textAlign="center"; c.textBaseline="middle";
  c.translate(504,0);
  c.globalAlpha=.6+.4*ease;
  if (cover) {
    const scale=Math.min(642/cover.naturalWidth,880/cover.naturalHeight) * (.89+.11*ease+.018*p);
    const w=cover.naturalWidth*scale, h=cover.naturalHeight*scale;
    c.save();
    c.translate(0,674+54*(1-ease));
    c.rotate(-.05*(1-ease));
    c.shadowColor="#000c"; c.shadowBlur=48; c.shadowOffsetY=22;
    c.drawImage(cover,-w/2,-h/2,w,h);
    c.shadowBlur=0; c.shadowOffsetY=0;
    c.strokeStyle="#ffffff55"; c.lineWidth=2; c.strokeRect(-w/2,-h/2,w,h);
    c.restore();
    c.font="bold 58px Georgia, serif"; c.fillStyle=ink;
    c.fillText(cut.title,0,1188,810);
  } else {
    const {rows,size}=lines(c,cut.title,124,true);
    c.fillStyle=ink;
    rows.forEach((row,i)=>c.fillText(row,0,812+(i-(rows.length-1)/2)*size*1.08+40*(1-ease),808));
  }
  c.fillStyle=accent; c.font="italic 52px Georgia, serif";
  c.fillText(cut.author,0,cover?1260:1102,800);
  const y=cover?1392:1260;
  c.fillRect(-122*ease,y-68,244*ease,4);
  c.fillStyle=ink; c.font="bold 44px Arial, sans-serif";
  c.fillText(cut.cta,0,y,820);
  c.restore();
}

export function drawCut(canvas: HTMLCanvasElement, cut: Cut, progress: number) {
  const c = canvas.getContext("2d", { alpha: false })!;
  const t = Math.min(1,Math.max(0,progress));
  const part = frameType(t);
  const p = (t - boundaries[part]) / (boundaries[part+1] - boundaries[part]);
  const [bg,accent,ink] = palettes[cut.look];
  const src=part<3 && cut.panels ? cut.panels[part*3+Math.min(2,Math.floor(p*3))] : cut.shots[part];
  c.save();
  c.fillStyle = bg; c.fillRect(0,0,W,H);
  if (src) {
    if (cut.fit) {
      c.globalAlpha = .24;
      place(c,src,false,1.2,.5);
      c.globalAlpha = 1;
    }
    if (cut.look === "noir") c.filter = "grayscale(85%)";
    const continuous = src instanceof HTMLVideoElement || cut.fit;
    // Push in, reverse angle, close-up. Never rewind the master clip at a text change.
    const zoom=continuous ? 1 : [1+.085*p,1.19-.07*p,1.23+.05*p][part];
    const offset=continuous ? .5 : [.42+p*.07,.56-p*.05,.5][part];
    place(c,src,cut.fit,zoom,offset);
    c.filter = "none";
  }
  const wash = c.createRadialGradient(170+800*t,400,10,500,660,1400);
  wash.addColorStop(0,accent+(src ? "16":"64")); wash.addColorStop(1,bg+"00");
  c.fillStyle = wash; c.fillRect(0,0,W,H);
  const shade = c.createLinearGradient(0,0,0,H);
  shade.addColorStop(0,bg+"85"); shade.addColorStop(.33,bg+"0a");
  shade.addColorStop(.68,bg+"df"); shade.addColorStop(1,bg);
  c.fillStyle = shade; c.fillRect(0,0,W,H);
  if (part===3) {
    reveal(c,cut,p);
  } else {
    if (part>0 && p<.09) {
      c.fillStyle=part===1?bg:accent;
      c.globalAlpha=.34*(1-p/.09); c.fillRect(0,0,W,H); c.globalAlpha=1;
    }
    c.textAlign="left"; c.textBaseline="middle";
    c.font = "bold 32px Arial, sans-serif"; c.fillStyle=ink;
    c.fillText(cut.title.toUpperCase(),96,230,808);
    const ease = 1-Math.pow(1-Math.min(1,p*5),3);
    const text = [cut.hook,cut.turn,cut.payoff][part];
    const {rows,size} = lines(c,text,part===1?108:94,cut.look!=="noir");
    const y = 1350 - (rows.length-1)*size*1.1;
    c.translate(96+(part===1?-32*(1-ease):0),y+40*(1-ease));
    c.fillStyle=accent;
    c.fillRect(0,-size*.85,Math.max(6,160*ease),6);
    c.shadowColor="#0009"; c.shadowBlur=18;
    rows.forEach((row,i)=>{
      c.globalAlpha=Math.min(1,Math.max(0,(p-.025*i)*10))*Math.min(1,(1-p)*14);
      c.fillStyle=i===rows.length-1 && (rows.length>1 || part===2) ? accent : ink;
      c.fillText(row,0,i*size*1.1,808);
    });
  }
  c.restore();
}

export async function loadSource(url: string, video: boolean): Promise<Source> {
  if (!video) {
    const img = new Image(); img.src = url; await img.decode(); return img;
  }
  const v = document.createElement("video");
  v.muted = true; v.loop = false; v.playsInline = true; v.preload = "auto";
  await new Promise<void>((ok, fail)=>{
    const timer = setTimeout(()=>fail(new Error("Clip load timed out.")),20000);
    v.onloadeddata=()=>{ clearTimeout(timer); ok(); };
    v.onerror=()=>{ clearTimeout(timer); fail(new Error("Unsupported clip.")); };
    v.src=url; v.load();
  });
  return v;
}

export function recordingType(audio:boolean) {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function"
    ? outputChoice(type=>MediaRecorder.isTypeSupported(type),audio) : undefined;
}

export async function playCut(canvas: HTMLCanvasElement, cut: Cut, mime: string | undefined, signal: AbortSignal, tick: (t: number)=>void) {
  const videos = [...new Set(cut.shots.filter((s):s is HTMLVideoElement=>s instanceof HTMLVideoElement))];
  const audio = await trailerSound(cut.sound,!!mime,cut.track);
  let stream: MediaStream | undefined;
  try {
    for (const v of videos) v.currentTime=0;
    const master=cut.shots[0];
    if(master instanceof HTMLVideoElement) await master.play();
    if (signal.aborted) throw new Error("Stopped");
    drawCut(canvas,cut,0);
    stream = mime ? canvas.captureStream(30) : undefined;
    if(audio?.track && stream) stream.addTrack(audio.track);
    const recorder = stream && mime ? new MediaRecorder(stream,{mimeType:mime, videoBitsPerSecond:8500000}) : undefined;
    const chunks: Blob[]=[];
    return await new Promise<Blob | undefined>((resolve,reject)=>{
      let frame=0, last=-1;
      const stop=()=>{cancelAnimationFrame(frame); if (recorder?.state==="recording") recorder.stop();};
      const cancel=()=>{reject(new Error("Stopped")); stop();};
      signal.addEventListener("abort",cancel,{once:true});
      if(recorder) {
        recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data);};
        recorder.onerror=cancel;
        recorder.onstop=()=>chunks.length ? resolve(new Blob(chunks,{type:mime!.split(";")[0]})) : reject(new Error("Empty recording"));
        recorder.start();
      }
      audio?.start();
      let previous=0;
      const start=performance.now();
      const update=(now:number)=>{
        try {
          const t=Math.min(1,Math.max(0,(now-start)/lengthMs));
          const part=frameType(t);
          if (previous!==part) {
            const next=cut.shots[part];
            const lastShot=cut.shots[previous];
            if(lastShot instanceof HTMLVideoElement && lastShot!==master) lastShot.pause();
            if(next instanceof HTMLVideoElement && next!==master) void next.play().catch(cancel);
            previous=part;
          }
          drawCut(canvas,cut,t);
          if(Math.floor(t*100)!==last) { last=Math.floor(t*100); tick(t); }
          if(t<1) frame=requestAnimationFrame(update);
          else { signal.removeEventListener("abort",cancel); stop(); if(!recorder) resolve(undefined); }
        } catch { cancel(); }
      };
      frame=requestAnimationFrame(update);
    });
  } finally {
    videos.forEach(v=>v.pause());
    void audio?.close();
    stream?.getTracks().forEach(track=>track.stop());
  }
}
