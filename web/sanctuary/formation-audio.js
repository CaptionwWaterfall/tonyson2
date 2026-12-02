/* Gesture-unlocked, layered duel sound design; no network or audio assets. */
const FormationAudio=class {
  constructor(){
    this.enabled=false;this.ctx=null;this.voices=new Set();
    const volume=Number(FormationStorage.get('formation-volume',.65));
    this.volume=Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):.65;this.muted=FormationStorage.get('formation-sound')==='off';
  }
  clearVoice(voice){
    for(const node of [voice.source,voice.amp,voice.filter,voice.stereo])node?.disconnect();
    this.voices.delete(voice);
  }
  stopVoices(){for(const voice of [...this.voices]){try{voice.source.stop();}catch(e){}this.clearVoice(voice);}}
  visibility(hidden){if(this.enabled&&this.ctx&&this.ctx.state!=='closed')(hidden?this.ctx.suspend():this.ctx.resume()).catch(()=>{});}
  enable(){
    try{
      if(!this.ctx||this.ctx.state==='closed'){
        const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
        this.ctx=new C();const c=this.ctx;this.master=c.createGain();this.master.gain.value=0;
        const limiter=c.createDynamicsCompressor();limiter.threshold.value=-12;limiter.knee.value=18;limiter.ratio.value=5;limiter.attack.value=.003;limiter.release.value=.15;
        this.master.connect(limiter);limiter.connect(c.destination);
        this.noiseBuffer=c.createBuffer(1,c.sampleRate*2,c.sampleRate);const a=this.noiseBuffer.getChannelData(0);
        for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
      }
      this.ctx.resume().catch(e=>{this.enabled=false;console.warn('音效暂不可用',e);});this.enabled=true;this.muted=false;FormationStorage.set('formation-sound','on');this.master.gain.setTargetAtTime(this.volume,this.ctx.currentTime,.025);
    }catch(e){console.warn('音效暂不可用',e);this.enabled=false;}
  }
  disable(){this.enabled=false;this.muted=true;FormationStorage.set('formation-sound','off');this.stopVoices();if(this.ctx&&this.ctx.state!=='closed')this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.025);}
  setVolume(v){if(!Number.isFinite(v))return;this.volume=Math.max(0,Math.min(1,v));FormationStorage.set('formation-volume',this.volume);if(this.ctx&&this.enabled&&this.ctx.state!=='closed')this.master.gain.setTargetAtTime(this.volume,this.ctx.currentTime,.03);}
  layer({freq=200,end=freq,length=.2,gain=.15,type='sine',delay=0,pan=0,noise=false,filter=1800}={}){
    if(!this.enabled||!this.ctx||this.ctx.state==='closed')return;
    const c=this.ctx,t=c.currentTime+delay,source=noise?c.createBufferSource():c.createOscillator(),amp=c.createGain();
    let noiseFilter=null;
    if(noise){source.buffer=this.noiseBuffer;const f=noiseFilter=c.createBiquadFilter();f.type='lowpass';f.frequency.setValueAtTime(filter,t);f.frequency.exponentialRampToValueAtTime(Math.max(70,filter*.18),t+length);source.connect(f);f.connect(amp);}
    else{source.type=type;source.frequency.setValueAtTime(freq,t);source.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+length);source.connect(amp);}
    amp.gain.setValueAtTime(.0001,t);amp.gain.exponentialRampToValueAtTime(Math.max(.001,gain),t+.008);amp.gain.exponentialRampToValueAtTime(.0001,t+length);
    const stereo=c.createStereoPanner();stereo.pan.value=Math.max(-.7,Math.min(.7,pan));amp.connect(stereo);stereo.connect(this.master);
    const voice={source,amp,filter:noiseFilter,stereo};this.voices.add(voice);
    source.start(t);source.stop(t+length+.03);source.onended=()=>this.clearVoice(voice);
  }
  tone(freq,length=.14,volume=.14,type='sine'){this.layer({freq,length,gain:volume,type});}
  card(){this.layer({noise:true,length:.12,gain:.12,filter:4200});this.layer({freq:640,end:980,length:.13,gain:.06});}
  select(){this.layer({freq:1100,end:740,length:.075,gain:.035});}
  whoosh(pan=0){this.layer({noise:true,length:.26,gain:.19,filter:6200,pan});this.layer({freq:240,end:65,length:.22,gain:.08,pan});}
  hit(heavy=false,pan=0){
    this.layer({freq:heavy?110:150,end:36,length:heavy?.48:.3,gain:.55,pan});
    this.layer({noise:true,length:.14,gain:.28,filter:heavy?4800:7000,pan});
    this.layer({freq:850,end:260,length:.085,gain:.1,type:'triangle',pan});
    if(heavy)this.layer({noise:true,length:.4,gain:.15,filter:650,delay:.04,pan});
  }
  armor(){[1390,1860,2450].forEach((freq,i)=>this.layer({freq,end:freq*.85,length:.22,gain:.045,type:'triangle',delay:i*.018}));}
  summon(extra=false){
    this.layer({noise:true,length:.55,gain:.17,filter:3500});
    [196,294,392,587].forEach((freq,i)=>this.layer({freq,end:freq*1.08,length:.65,gain:.075,delay:i*.055}));
    this.layer({freq:70,end:40,length:.6,gain:extra?.4:.2,delay:.24});
    if(extra)[784,988,1175].forEach((freq,i)=>this.layer({freq,length:.7,gain:.07,delay:.15+i*.08}));
  }
  heal(){[523,659,784,1046].forEach((freq,i)=>this.layer({freq,length:.5,gain:.055,delay:i*.07}));}
  resource(){[440,659,880].forEach((freq,i)=>this.layer({freq,end:freq*1.04,length:.25,gain:.07,delay:i*.055}));}
  destroy(){this.hit(true);this.layer({noise:true,length:.7,gain:.2,filter:9500,delay:.07});[720,440,270].forEach((freq,i)=>this.layer({freq,end:freq*.4,length:.3,gain:.07,type:'triangle',delay:i*.065}));}
  turn(){[294,392,587].forEach((freq,i)=>this.layer({freq,length:.26,gain:.06,delay:i*.07}));}
  victory(win=true){(win?[392,494,587,784]:[392,330,262,196]).forEach((freq,i)=>this.layer({freq,length:1,gain:.1,delay:i*.14}));}
};
