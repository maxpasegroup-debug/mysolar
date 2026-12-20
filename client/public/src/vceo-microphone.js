// The main thread receives 40 ms of mono audio at a time. Never route the
// microphone back to the speakers, even when the node is connected to output.
class VoiceFrames extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size=Math.round(sampleRate*.04);
    this.frame=new Float32Array(this.size);
    this.used=0;
  }
  process(inputs) {
    const channel=inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.frame[this.used++]=sample;
      if (this.used===this.size) {
        this.port.postMessage(this.frame,[this.frame.buffer]);
        this.frame=new Float32Array(this.size);
        this.used=0;
      }
    }
    return true;
  }
}
registerProcessor('vceo-microphone',VoiceFrames);
