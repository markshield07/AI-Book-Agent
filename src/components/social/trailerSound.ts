import type { SoundDesign } from "@/lib/social/animation";

// Original non-musical effects. Render in the same audio graph for monitoring and export.
export async function trailerSound(design: SoundDesign, recording: boolean, track?: File) {
  if (design === "silent" && !track) return;
  const ctx = new AudioContext();
  try {
    await ctx.resume();
    const out = recording ? ctx.createMediaStreamDestination() : undefined;
    const mix = ctx.createGain();
    mix.connect(out || ctx.destination);
    const audio = track ? await ctx.decodeAudioData(await track.arrayBuffer()) : undefined;
    const noise = ctx.createBuffer(1, ctx.sampleRate * 10, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let seed = 5523;
    for (let i=0;i<samples.length;i++) {
      seed = (Math.imul(1664525,seed)+1013904223)>>>0;
      samples[i] = seed / 2147483648 - 1;
    }
    function start() {
      const now = ctx.currentTime;
      mix.gain.setValueAtTime(0,now);
      mix.gain.linearRampToValueAtTime(.78,now+.08);
      mix.gain.setValueAtTime(.78,now+9.25);
      mix.gain.linearRampToValueAtTime(0,now+9.95);
      if (audio) {
        const src = ctx.createBufferSource();
        src.buffer=audio; src.connect(mix); src.start(now);
        return;
      }
      function swell(at:number, attack:number, duration:number, frequency:number, level:number) {
        const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain();
        src.buffer=noise;
        filter.type="lowpass";
        filter.frequency.setValueAtTime(140,now+at);
        filter.frequency.exponentialRampToValueAtTime(frequency,now+at+attack);
        filter.frequency.exponentialRampToValueAtTime(110,now+at+duration);
        gain.gain.setValueAtTime(0,now+at);
        gain.gain.linearRampToValueAtTime(level,now+at+attack);
        gain.gain.linearRampToValueAtTime(0,now+at+duration);
        src.connect(filter).connect(gain).connect(mix);
        src.start(now+at,0,duration);
      }
      swell(0,4.8,9.9,design==="wind"?950:480,.22);
      for (const t of [3,6,8]) swell(t-.52,.52,1.18,t===8?2600:1600,.33);
      function impact(at:number,level:number) {
        const src=ctx.createOscillator(), gain=ctx.createGain();
        src.frequency.setValueAtTime(165,now+at);
        src.frequency.exponentialRampToValueAtTime(56,now+at+.16);
        gain.gain.setValueAtTime(0,now+at);
        gain.gain.linearRampToValueAtTime(level,now+at+.012);
        gain.gain.exponentialRampToValueAtTime(.0001,now+at+.37);
        src.connect(gain).connect(mix); src.start(now+at); src.stop(now+at+.38);
      }
      if (design==="pulse") for (const t of [.4,1.58,2.74,3.78,4.73,5.63,6.42,7.17]) {
        impact(t,.32); impact(t+.19,.16);
      }
      impact(8,.48);
    }
    return {start, track:out?.stream.getAudioTracks()[0], close:()=>ctx.close()};
  } catch (error) {
    await ctx.close();
    throw error;
  }
}
