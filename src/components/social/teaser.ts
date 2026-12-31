import { frameType, outputChoice, type Look } from "@/lib/social/animation";

export type Source = HTMLImageElement | HTMLVideoElement;
export type Cut = { hook: string; turn: string; title: string; author: string; look: Look; character: boolean; fit: boolean };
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

export function drawCut(canvas: HTMLCanvasElement, cut: Cut, src: Source | undefined, progress: number) {
  const c = canvas.getContext("2d", { alpha: false })!;
  const t = Math.min(.99999,Math.max(0,progress));
  const part = frameType(t);
  const p = (t - [0,.38,.74][part]) / [.38,.36,.26][part];
  const [bg,accent,ink] = palettes[cut.look];
  c.save();
  c.fillStyle = bg; c.fillRect(0,0,W,H);
  if (src) {
    if (cut.fit) {
      c.globalAlpha = .24;
      place(c,src,false,1.2,.5);
      c.globalAlpha = 1;
    }
    if (cut.look === "noir") c.filter = "grayscale(85%)";
    const fixed = cut.character || cut.fit || src instanceof HTMLVideoElement;
    place(c,src,cut.fit,fixed ? 1 : 1.04 + .09 * (part === 1 ? 1-p : p),fixed ? .5 : .38 + p*.24);
    c.filter = "none";
  }
  const wash = c.createRadialGradient(170 + 800*t,400,10,500,660,1400);
  wash.addColorStop(0,accent+(src ? "19":"74")); wash.addColorStop(1,bg+"00");
  c.fillStyle = wash; c.fillRect(0,0,W,H);
  const shade = c.createLinearGradient(0,0,0,H);
  shade.addColorStop(0,bg+"85"); shade.addColorStop(.33,bg+"0a");
  shade.addColorStop(.71,bg+"df"); shade.addColorStop(1,bg);
  c.fillStyle = shade; c.fillRect(0,0,W,H);
  if (part === 2) {
    c.fillStyle = bg+"86"; c.fillRect(0,0,W,H);
  }
  if (!cut.character) {
    c.fillStyle = accent;
    for (let i=0;i<42;i++) {
      c.globalAlpha = .25 + .16 * Math.sin(i+t*11);
      c.beginPath(); c.arc((i*367+Math.sin(i+t*4)*28+W)%W, (H+i*191-t*(75+i*4))%H, 1+i%4,0,2*Math.PI); c.fill();
    }
  }
  c.globalAlpha=1;
  const label = part===2 ? cut.author : cut.title;
  c.textAlign="left"; c.textBaseline="middle";
  c.font = "bold 30px Arial, sans-serif"; c.fillStyle=ink;
  c.fillText(label.toUpperCase(),96,232,808);
  const ease = 1-Math.pow(1-Math.min(1,p*4),3);
  const text = [cut.hook,cut.turn,cut.title][part];
  const {rows,size} = lines(c,text,part===2?118:92,cut.look!=="noir");
  const y = (part===2?1120:1360) - (rows.length-1)*size*1.1;
  c.translate(96+(cut.look==="noir"?-32*(1-ease):0),y+48*(1-ease));
  c.fillStyle=accent;
  c.fillRect(0,-size*.85,Math.max(6,160*ease),6);
  c.shadowColor="#0009"; c.shadowBlur=18;
  rows.forEach((row,i)=>{
    c.globalAlpha=Math.min(1,Math.max(0,(p-.035*i)*7))*(part===2 ? 1:Math.min(1,(1-p)*12));
    c.fillStyle=i===rows.length-1 && rows.length>1 ? accent : ink;
    c.fillText(row,0,i*size*1.1,808);
  });
  if(part===2) {
    c.globalAlpha=ease; c.font="italic 52px Georgia, serif"; c.fillStyle=accent;
    c.fillText(cut.author,0,(rows.length-1)*size*1.1+134,808);
  }
  c.restore();
}

export async function loadSource(url: string, video: boolean): Promise<Source> {
  if (!video) {
    const img = new Image(); img.src = url; await img.decode(); return img;
  }
  const v = document.createElement("video");
  v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto";
  await new Promise<void>((ok, fail)=>{
    const timer = setTimeout(()=>fail(new Error("Clip load timed out.")),20000);
    v.onloadeddata=()=>{ clearTimeout(timer); ok(); };
    v.onerror=()=>{ clearTimeout(timer); fail(new Error("Unsupported clip.")); };
    v.src=url; v.load();
  });
  return v;
}

export function recordingType() {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function"
    ? outputChoice(type=>MediaRecorder.isTypeSupported(type)) : undefined;
}

export async function playCut(canvas: HTMLCanvasElement, cut: Cut, source: Source | undefined, mime: string | undefined, signal: AbortSignal, tick: (t: number)=>void) {
  const video = source instanceof HTMLVideoElement ? source : null;
  if (video) {
    video.currentTime=0;
    await video.play();
  }
  let stream: MediaStream | undefined;
  try {
    if (signal.aborted) throw new Error("Stopped");
    drawCut(canvas,cut,source,0);
    stream = mime ? canvas.captureStream(30) : undefined;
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
      const start=performance.now();
      const update=(now:number)=>{
        try {
          const t=Math.min(1,Math.max(0,(now-start)/lengthMs));
          drawCut(canvas,cut,source,t);
          if(Math.floor(t*100)!==last) { last=Math.floor(t*100); tick(t); }
          if(t<1) frame=requestAnimationFrame(update);
          else { signal.removeEventListener("abort",cancel); stop(); if(!recorder) resolve(undefined); }
        } catch { cancel(); }
      };
      frame=requestAnimationFrame(update);
    });
  } finally {
    video?.pause();
    stream?.getTracks().forEach(track=>track.stop());
  }
}
