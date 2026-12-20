// One 40 ms block from the voice worklet. Keep only the spectrum of the
// previous block and four seconds of scalar features, never a song buffer.
const blockMs=40;
const historyLength=4000/blockMs;
const binCount=98;

function spectrum(rate) {
  const size=Math.round(rate*blockMs/1000);
  const window=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
  const samples=new Float32Array(size);
  // Goertzel bins from 50 Hz through 2.4 kHz. Include the adjacent bins
  // when comparing peaks so a note between two bins remains a single note.
  const coefficients=Float32Array.from({length:binCount},(_,k)=>2*Math.cos(2*Math.PI*k/size));
  const bins=new Float32Array(coefficients.length);
  return frame=>{
    for (let i=0;i<size;i++) samples[i]=window[i]*frame[i];
    let flux=0,power=0;
    for (let k=2;k<bins.length;k++) {
      let a=0,b=0;
      const c=coefficients[k];
      for (let i=0;i<size;i++) {
        const next=samples[i]+c*a-b;
        b=a;
        a=next;
      }
      const value=Math.sqrt(Math.max(0,a*a+b*b-c*a*b))/size;
      flux+=Math.max(0,value-bins[k])**2;
      power+=value*value;
      bins[k]=value;
    }
    let peak=0,second=0;
    for (let k=2;k<bins.length-1;k++) {
      if (bins[k]<=bins[k-1] || bins[k]<bins[k+1]) continue;
      if (bins[k]>bins[peak]) {second=peak;peak=k;}
      else if (bins[k]>bins[second]) second=k;
    }
    return {onset:Math.sqrt(flux),pitch:bins[peak]**2>power*.14 ? peak : 0,
      chord:bins[second]**2>power*.06 && Math.abs(peak-second)>=3};
  };
}

// Look for at least four regularly spaced attacks over sustained notes.
// Treat an offbeat as a possible subdivision, not a change of tempo.
function rhythm(history,holding) {
  const last=history.length-1;
  let loudest=0,total=0;
  for (const f of history) {
    loudest=Math.max(loudest,f.rms);
    total+=f.onset;
  }
  const gate=Math.max(.005,loudest*.09);
  let notes=0,stable=0,chords=0,dominant=0;
  const held=new Uint8Array(binCount);
  const peaks=[];
  const threshold=Math.max(total/history.length*1.7,loudest*.042);
  for (let i=0;i<=last;i++) {
    const {rms,pitch,chord,onset}=history[i];
    if (rms<gate) continue;
    if (pitch) {
      notes++;
      if (chord) chords++;
      if (pitch===history[i-1]?.pitch && pitch===history[i-2]?.pitch) {
        stable++;
        dominant=Math.max(dominant,++held[pitch]);
      }
    }
    if (onset>=threshold && onset>(history[i-1]?.onset || 0) && onset>=(history[i+1]?.onset || 0))
      peaks.push(i);
  }
  // In a mix with several instruments the strongest peak often switches
  // between notes of a chord, even when the chord itself is held.
  const layered=notes>=history.length*.7 && chords>=history.length*.55;
  // A steady fan or mains hum behind speech can supply one strong note.
  // Require other held notes too, relaxing this only during a known song.
  if (notes<38 || stable<notes*(layered ? .16 : .35) || stable-dominant<(holding ? 4 : 8)) return;
  let best;
  for (const end of peaks) {
    if (last-end>24) continue;
    for (const start of peaks) {
      const period=(end-start)/3;
      if (period<8 || period>24) continue;
      const first=peaks.find(i=>Math.abs(i-start-period)<=1.3);
      const second=peaks.find(i=>Math.abs(i-end+period)<=1.3);
      if (first===undefined || second===undefined) continue;
      const score=history[start].onset+history[first].onset+history[second].onset+history[end].onset;
      if (!best || score>=best.score) best={period:period*blockMs,age:(last-end)*blockMs,score};
    }
  }
  return best;
}

export function musicDetector(rate) {
  const analyse=spectrum(rate);
  const history=[];
  let beat=null,quiet=0,missed=0;
  function clear() {
    history.length=0;
    beat=null;
    quiet=missed=0;
  }
  return (frame,rms,blocked=false)=>{
    if (blocked) {clear();return null;}
    const features=rms>=.005 ? analyse(frame) : {onset:0,pitch:0,chord:false};
    history.push({...features,rms});
    if (history.length>historyLength) history.shift();
    quiet=rms<.005 || !features.pitch ? quiet+blockMs : 0;
    if (quiet>=1400) clear();
    else if (history.length>=52) {
      const match=!quiet && rhythm(history,beat);
      if (match) {
        beat=match;
        missed=0;
      } else if (beat && (missed+=blockMs)>=3200) clear();
    }
    // Let the dancer settle before the spoken prompt. Keep the last tempo
    // through short breaks, including the time since its most recent hit.
    return beat && {period:beat.period,age:beat.age+missed,quiet};
  };
}
