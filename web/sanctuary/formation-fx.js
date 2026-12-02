/* Disposable screen effects. All numbers and targets come from committed events. */
const FormationFX=class {
  constructor(world,audio){this.world=world;this.audio=audio;this.elements=new Set();this.reduced=false;this.now=()=>performance.now();}
  visibility(hidden){for(const el of this.elements)for(const a of el.getAnimations({subtree:true}))hidden?a.pause():a.play();}
  element(tag,cls,html=''){
    const el=document.createElement(tag);el.className=cls;el.innerHTML=html;document.body.append(el);this.elements.add(el);return el;
  }
  remove(el){el.remove();this.elements.delete(el);}
  reset(){for(const el of this.elements)el.remove();this.elements.clear();}
  async reveal(card,target,{extra=false,side=0}={}){
    if(this.reduced)return;
    const c=FormationRules.cards[card];if(!c)return;
    const r=this.world.canvas.getBoundingClientRect(),p=this.world.projectTile(target.x,target.z,.2);
    const el=this.element('div',`fc-cinematic-card${extra?' fc-extra-reveal':''}`,`<div class="fc-cine-face"><small>${extra?'阵型献祭 / 统领降临':c.type==='单位'?'SUMMON / 召唤':c.type==='设施'?'BUILD / 建造':'ACTIVATE / 发动'}</small><strong>${c.name}</strong><img src="${ASSETS['formation_'+card]}" alt="${c.name}"><p>${c.troop||c.type} · ${side?'敌方':'我方'}</p></div>`);
    const w=Math.min(extra?270:210,r.width*.5,r.height*.55),h=w*1.4;
    el.style.cssText=`left:${r.left+r.width*.5}px;top:${r.top+r.height*.46}px;width:${w}px;height:${h}px;`;
    const duration=extra?1250:750;
    const dx=p.x-(r.left+r.width*.5),dy=p.y-(r.top+r.height*.46);
    const animation=el.animate([
      {opacity:0,transform:'translate(-50%,-50%) rotateY(-80deg) scale(.65)',offset:0},
      {opacity:1,transform:'translate(-50%,-50%) rotateY(0) scale(1)',offset:.24},
      {opacity:1,transform:'translate(-50%,-50%) rotateY(0) scale(1)',offset:.63},
      {opacity:0,transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotateX(45deg) scale(.24)`,offset:1}
    ],{duration,easing:'cubic-bezier(.2,.7,.3,1)',fill:'forwards'});
    await animation.finished.catch(()=>{});this.remove(el);
  }
  banner(title,subtitle='',kind='turn'){
    const el=this.element('div',`fc-phase-banner ${kind}`,`<strong>${title}</strong><span>${subtitle}</span>`);
    if(this.reduced){setTimeout(()=>this.remove(el),650);return;}
    const a=el.animate([
      {opacity:0,transform:'translate(-50%,-50%) translateX(-30px)'},
      {opacity:1,transform:'translate(-50%,-50%)',offset:.2},
      {opacity:1,transform:'translate(-50%,-50%)',offset:.75},
      {opacity:0,transform:'translate(-50%,-50%) translateX(35px)'}
    ],{duration:kind==='victory'?2200:900,easing:'ease-out',fill:'forwards'});
    a.finished.then(()=>this.remove(el)).catch(()=>this.remove(el));
  }
  burst(e,{armor=false,heavy=false,heal=false}={}){
    if(this.reduced)return;
    const p=this.world.projectTile(e.x,e.z,.2),r=this.world.canvas.getBoundingClientRect();
    const c=this.element('canvas','fc-spark-canvas');c.width=Math.round(r.width);c.height=Math.round(r.height);c.style.cssText=`left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    const ctx=c.getContext('2d'),x=p.x-r.left,y=p.y-r.top,color=heal?'#98ffd5':armor?'#c5dfff':'#ffe4ae';
    const count=heavy?40:24,particles=Array.from({length:count},(_,i)=>({a:i*2.399,s:45+(i*31)%100,length:5+(i%5)*4})),start=this.now(),duration=heal?700:520;
    const frame=now=>{
      if(!this.elements.has(c))return;
      const t=Math.min(1,(this.now()-start)/duration);ctx.clearRect(0,0,c.width,c.height);
      ctx.globalCompositeOperation='lighter';
      if(!heal&&t<.25){
        const g=ctx.createRadialGradient(x,y,0,x,y,heavy?130:75);g.addColorStop(0,`rgba(255,244,210,${(1-t*4)*.8})`);g.addColorStop(1,'rgba(255,160,60,0)');
        ctx.fillStyle=g;ctx.fillRect(0,0,c.width,c.height);
      }
      ctx.strokeStyle=color;ctx.lineWidth=heavy?2.5:1.7;ctx.globalAlpha=1-t;
      for(const a of particles){
        const distance=a.s*(1-Math.pow(1-t,3)),px=x+Math.cos(a.a)*distance,py=y+Math.sin(a.a)*distance*(heal?.5:.8)-(heal?t*40:0);
        ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+Math.cos(a.a)*a.length*(1-t),py+Math.sin(a.a)*a.length*(1-t));ctx.stroke();
      }
      if(!heal){ctx.globalAlpha=(1-t)*.8;ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(x,y,15+t*90,8+t*38,0,0,Math.PI*2);ctx.stroke();}
      if(t<1)requestAnimationFrame(frame);else this.remove(c);
    };requestAnimationFrame(frame);
    if(!heal&&!armor){
      const slash=this.element('i','fc-hit-slash');slash.style.cssText=`left:${p.x}px;top:${p.y}px;`;
      const a=slash.animate([{opacity:0,transform:'translate(-50%,-50%) rotate(-35deg) scaleX(.15)'},{opacity:1,transform:'translate(-50%,-50%) rotate(-35deg) scaleX(1)',offset:.25},{opacity:0,transform:'translate(-50%,-50%) rotate(-35deg) scaleX(1.3)'}],{duration:220,easing:'ease-out'});
      a.finished.then(()=>this.remove(slash));
    }
  }
  destroy(e){this.world.shards(e);this.burst(e,{heavy:true});this.audio.destroy();}
};
