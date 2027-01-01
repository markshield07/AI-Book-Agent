// MediaRecorder can emit fragments with unknown or sentinel durations.
// Rebuild a seekable index from the actual encoded samples before download.
export async function finalizeMovie(blob: Blob, withSound: boolean) {
  const {Input, BlobSource, ALL_FORMATS, Output, BufferTarget, Mp4OutputFormat, WebMOutputFormat, Conversion} = await import("mediabunny");
  const input=new Input({source:new BlobSource(blob),formats:ALL_FORMATS});
  try {
    const target=new BufferTarget();
    const output=new Output({target,format:blob.type.includes("mp4")
      ? new Mp4OutputFormat({fastStart:"in-memory"}) : new WebMOutputFormat()});
    const conversion=await Conversion.init({input,output});
    if(!conversion.isValid || conversion.discardedTracks.length) throw Error("Incomplete recording");
    await conversion.execute();
    const movie=new Blob([target.buffer!],{type:blob.type});
    const check=new Input({source:new BlobSource(movie),formats:ALL_FORMATS});
    try {
      const duration=await check.computeDuration();
      if(!(duration>=9 && duration<=11) || !await check.getPrimaryVideoTrack() ||
        (withSound && !await check.getPrimaryAudioTrack())) throw Error("Invalid trailer timing or tracks");
    } finally { check.dispose(); }
    return movie;
  } finally { input.dispose(); }
}
