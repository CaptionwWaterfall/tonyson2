/* Dedicated duel renderer. Game decisions belong to FormationRules. */
const FormationArena=class {
  static point(x,z){return new THREE.Vector3((x-(FormationRules.board.width-1)/2)*2.2,.32,(z-(FormationRules.board.height-1)/2)*2.2);}
  static layers={ground:.306,range:.326,unit:.34};
  static unitPoint(x,z){const p=FormationArena.point(x,z);p.y=FormationArena.layers.unit;return p;}
  static terrainColors={grass:'#3b7958',road:'#957447',ridge:'#6f819b',mud:'#75504c'};
  constructor(canvas,callbacks){
    this.now=()=>performance.now();
    this.canvas=canvas;this.callbacks=callbacks;this.characters=new Map();this.structures=new Map();
    this.tiles=new Map();this.pickables=[];this.activeTargets=[];this.animations=[];this.textures=new Map();this.effects=new Set();
    this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#080c13');
    if(ASSETS.formation_background_grassland)new THREE.TextureLoader().load(ASSETS.formation_background_grassland,texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;this.scene.background=texture;this.scene.backgroundIntensity=.65;
    });
    this.camera=new THREE.PerspectiveCamera(37,1,.1,160);this.cameraTarget=new THREE.Vector3();
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.2;
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.scene.add(new THREE.HemisphereLight('#c7dce8','#15101d',2));
    const key=new THREE.DirectionalLight('#fff0d6',3);key.position.set(-6,15,4);key.castShadow=true;
    key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-10,right:10,top:10,bottom:-10});key.shadow.bias=-.001;this.scene.add(key);
    for(const [z,color]of [[9.2,'#4cc6bb'],[-9.2,'#e15165']]){const light=new THREE.PointLight(color,35,18,2);light.position.set(0,3,z);this.scene.add(light);}
    this.highlightGroup=new THREE.Group();this.scene.add(this.highlightGroup);this.grid={visible:true};
    this.build();this.resetCamera();this.resize();
    const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=null;
    canvas.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};});
    canvas.addEventListener('pointerup',e=>{
      if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>9)return;down=null;
      const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
      ray.setFromCamera(pointer,this.camera);const hit=ray.intersectObjects(this.pickables,false).find(h=>h.object.parent?.visible!==false);
      if(hit)callbacks.pick(hit.object.userData);
    });
    canvas.addEventListener('pointermove',e=>{
      if(e.pointerType==='touch')return;
      const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
      ray.setFromCamera(pointer,this.camera);const hit=ray.intersectObjects(this.pickables,false).find(h=>h.object.parent?.visible!==false);
      callbacks.hover?.(hit?.object.userData,e);
    });
    canvas.addEventListener('pointerleave',()=>callbacks.hover?.(null));
    window.addEventListener('resize',()=>this.resize());
    this.last=performance.now();this.running=true;requestAnimationFrame(t=>this.frame(t));
  }
  material(color,metalness=.3,roughness=.65){return new THREE.MeshStandardMaterial({color,metalness,roughness});}
  box(w,h,d,x,y,z,material,parent=this.scene){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.receiveShadow=true;mesh.castShadow=true;parent.add(mesh);return mesh;
  }
  texture(canvas){const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy());return t;}
  boardTexture(side,type='plain'){
    const key=`tile-${side}-${type}`;if(this.textures.has(key))return this.textures.get(key);
    const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');
    const colors={plain:side?'#29252b':'#202b32',...FormationArena.terrainColors};
    const t=this.texture(c);this.textures.set(key,t);
    const draw=img=>{
    ctx.fillStyle=colors[type];ctx.fillRect(0,0,256,256);
    if(img){
      const scale=Math.max(232/img.width,232/img.height),w=img.width*scale,h=img.height*scale;
      ctx.save();ctx.beginPath();ctx.rect(12,12,232,232);ctx.clip();ctx.drawImage(img,12+(232-w)/2,12+(232-h)/2,w,h);ctx.restore();
      ctx.fillStyle='#101721c9';ctx.fillRect(12,204,232,40);
      ctx.fillStyle='#f0e8d7';ctx.font='bold 22px system-ui';ctx.textAlign='center';ctx.fillText(FormationRules.cards[type].name,128,233);
    }
    // Deterministic engraved panels, no downloaded or generated background image.
    for(let i=0;i<800;i++){const x=(i*73)%256,y=(i*137)%256;ctx.fillStyle=i%2?'#ffffff06':'#00000016';ctx.fillRect(x,y,2,1);}
    ctx.strokeStyle=side?'#634450':'#45616a';ctx.lineWidth=2;ctx.strokeRect(8,8,240,240);
    ctx.strokeStyle='#ffffff12';ctx.strokeRect(16,16,224,224);
    ctx.strokeStyle=side?'#a45464':'#409b95';ctx.lineWidth=3;
    for(const [x,y,sx,sy]of [[25,25,1,1],[231,25,-1,1],[25,231,1,-1],[231,231,-1,-1]]){
      ctx.beginPath();ctx.moveTo(x,y+sy*16);ctx.lineTo(x,y);ctx.lineTo(x+sx*16,y);ctx.stroke();
    }
    if(!img){ctx.globalAlpha=.14;ctx.font='32px serif';ctx.textAlign='center';ctx.fillStyle='#d5dfdf';
    ctx.fillText(({plain:'◇',grass:'♧',road:'═',ridge:'△',mud:'≋'})[type],128,140);ctx.globalAlpha=1;
    }t.needsUpdate=true;};
    draw(null);
    if(type!=='plain'&&ASSETS['formation_'+type]){const img=new Image();img.onload=()=>draw(img);img.src=ASSETS['formation_'+type];}
    return t;
  }
  build(){
    const metal=this.material('#181e29',.7,.38),edge=this.material('#536273',.8,.35);
    const depth=FormationRules.board.height*2.2+1,halfDepth=depth/2;
    const panel=this.material('#181e29',.2,.8);panel.transparent=true;panel.opacity=.08;panel.depthWrite=false;
    this.box(14.2,.65,depth,0,-.23,0,panel);
    const rimPanel=edge.clone();rimPanel.transparent=true;rimPanel.opacity=.1;rimPanel.depthWrite=false;
    this.box(13.85,.12,depth-.35,0,.11,0,rimPanel);
    for(const z of [-halfDepth+.08,halfDepth-.08]){
      this.box(14.35,.25,.22,0,.19,z,metal);
      this.box(12.2,.035,.045,0,.34,z,this.material(z>0?'#5edbd0':'#dc697c',.5,.2));
    }
    for(const x of [-7.02,7.02])this.box(.22,.25,depth+.15,x,.19,0,metal);
    for(let z=0;z<FormationRules.board.height;z++)for(let x=0;x<FormationRules.board.width;x++){
      const tileMaterial=this.material(z<FormationRules.board.half?'#302630':'#223640');tileMaterial.transparent=true;tileMaterial.opacity=.12;tileMaterial.depthWrite=false;
      const p=FormationArena.point(x,z),tile=this.box(2.13,.12,2.13,p.x,.24,p.z,tileMaterial);
      const face=new THREE.Mesh(new THREE.PlaneGeometry(2.12,2.12),new THREE.MeshStandardMaterial({map:this.boardTexture(z<FormationRules.board.half?1:0),roughness:.85,metalness:.2,transparent:true,opacity:.46,depthWrite:false}));
      face.rotation.x=-Math.PI/2;face.position.set(p.x,FormationArena.layers.ground,p.z);this.scene.add(face);
      tile.userData={kind:'tile',x,z};tile.userData.face=face;this.tiles.set(`${x},${z}`,tile);this.pickables.push(tile);
    }
    // Midfield rail divides ownership without covering legal cells.
    this.box(13.15,.025,.055,0,.32,0,this.material('#af9971',.75,.3));
    for(let i=0;i<FormationRules.board.width;i++)this.coordinate(String.fromCharCode(65+i),i,-.69);
    for(let i=0;i<FormationRules.board.height;i++)this.coordinate(String(i+1),-.69,i);
    this.scene.fog=new THREE.Fog('#080d16',32,78);
    // Side plinths: patterned deck backs and recessed rails give the board a physical setting.
    for(const [side,x,z]of [[0,8.3,halfDepth-2.4],[1,-8.3,-halfDepth+2.4]]){
      const color=side?'#aa5269':'#449d91',plinth=this.box(2.08,.26,4.2,x,-.15,z,metal);
      this.box(1.8,.025,.04,x,.02,z-1.75,this.material(color,.6,.3));
      this.box(1.8,.025,.04,x,.02,z+1.75,this.material(color,.6,.3));
      const t=this.backTexture(side);
      for(let i=0;i<5;i++){
        this.box(1.35,.035,1.72,x,.10+i*.045,z,this.material('#605143',.2,.8));
      }
      const back=new THREE.Mesh(new THREE.PlaneGeometry(1.35,1.72),new THREE.MeshBasicMaterial({map:t}));
      back.rotation.x=-Math.PI/2;back.position.set(x,.35,z);this.scene.add(back);
      this.coordinate(side?'敌方牌库':'我方牌库',x/2.2+2.5,z/2.2+(FormationRules.board.height-1)/2+1);
    }
    for(const side of [-1,1])for(const z of [-halfDepth-1,halfDepth+1]){
      this.box(4.8,.14,.3,side*5,-.4,z,metal);
      this.box(2.8,.018,.04,side*5,-.31,z,this.material(z>0?'#356762':'#683546',.6,.5));
    }
  }
  buildCoast(){
    // Drawn entirely in canvas and geometry; no network assets or gameplay hitboxes.
    const coast=new THREE.Group();coast.name='island-coast';this.scenery=coast;this.scene.add(coast);
    const water=document.createElement('canvas');water.width=water.height=1024;const ctx=water.getContext('2d');
    ctx.fillStyle='#132e36';ctx.fillRect(0,0,1024,1024);
    for(let i=0;i<12;i++){
      const x=(i*313+71)%1024,y=(i*197+91)%1024,r=150+i%4*55,g=ctx.createRadialGradient(x,y,8,x,y,r);
      g.addColorStop(0,i%2?'#2e626b88':'#071d3088');g.addColorStop(1,'#132e3600');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    // Broken brush strokes give the water irregular tide lines rather than a grid.
    for(let row=-1;row<48;row++)for(let part=0;part<8;part++){
      const x=part*145+Math.sin(row*2.1+part)*36,y=row*24+Math.cos(part*1.3+row)*8;
      ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+18,y-4,x+45,y+6,x+78,y+Math.sin(row)*3);
      ctx.lineWidth=row%5===0?1.5:.65;ctx.strokeStyle=row%5===0?'#a2c8c422':'#71a2a91a';ctx.stroke();
    }
    for(let i=0;i<1800;i++){ctx.fillStyle=i%3?'#b6d3c509':'#061a2322';ctx.fillRect((i*137)%1024,(i*241)%1024,2+i%3,1);}
    const seaTexture=this.texture(water);seaTexture.wrapS=seaTexture.wrapT=THREE.RepeatWrapping;seaTexture.repeat.set(4,4);
    const sea=this.box(100,.1,100,0,-.65,0,new THREE.MeshStandardMaterial({map:seaTexture,roughness:.6,metalness:.12}),coast);sea.castShadow=false;
    const rockMaterial=this.material('#35464e',0,.95);
    const ground=document.createElement('canvas');ground.width=ground.height=512;const brush=ground.getContext('2d');
    brush.fillStyle='#354b46';brush.fillRect(0,0,512,512);
    for(let i=0;i<22;i++){
      const x=(i*137+31)%512,y=(i*211+17)%512,r=35+i%4*18,g=brush.createRadialGradient(x,y,2,x,y,r);
      g.addColorStop(0,i%3?'#52715b99':'#78918b66');g.addColorStop(1,'#354b4600');brush.fillStyle=g;brush.fillRect(x-r,y-r,r*2,r*2);
    }
    for(let i=0;i<2700;i++){
      const x=(i*139)%512,y=(i*197)%512;brush.fillStyle=i%3?'#bccac31a':'#132b292a';brush.fillRect(x,y,1+i%3,1);
    }
    for(let i=0;i<45;i++){
      const x=(i*173)%512,y=(i*97)%512;brush.beginPath();brush.moveTo(x,y);brush.lineTo(x+8,y-3);brush.lineTo(x+22,y+4);brush.lineTo(x+30,y+2);
      brush.lineWidth=.8;brush.strokeStyle='#182e2c44';brush.stroke();
    }
    const landMaterial=new THREE.MeshStandardMaterial({map:this.texture(ground),roughness:1,metalness:0});
    const rockGeometry=new THREE.IcosahedronGeometry(1,0),matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),scale=new THREE.Vector3();
    const rocks=new THREE.InstancedMesh(rockGeometry,rockMaterial,48);rocks.name='coastal-rocks';rocks.receiveShadow=true;coast.add(rocks);
    const shrubGeometry=new THREE.IcosahedronGeometry(1,1),shrubMaterial=this.material('#334d43',0,1);
    const shrubs=new THREE.InstancedMesh(shrubGeometry,shrubMaterial,24);shrubs.name='coastal-shrubs';coast.add(shrubs);
    const islands=[[-9.7,1.1,2.0,2.9],[9.8,-1.2,2.1,2.7],[-3.7,-12.4,3.1,1.45],[3.8,12.5,2.6,1.25]];
    const foam=new THREE.LineBasicMaterial({color:'#a2bdb6',transparent:true,opacity:.38,depthWrite:false});
    islands.forEach(([cx,cz,rx,rz],index)=>{
      const outline=new THREE.Shape(),rim=[];
      for(let i=0;i<28;i++){const a=i/28*Math.PI*2,k=1+Math.sin(i*2.3+index)*.08,x=Math.cos(a)*rx*k,z=Math.sin(a)*rz*k;if(i===0)outline.moveTo(x,z);else outline.lineTo(x,z);rim.push([x,z]);}outline.closePath();
      const shelf=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{depth:.3,bevelEnabled:true,bevelSize:.11,bevelThickness:.09,bevelSegments:1,steps:1}),rockMaterial);
      shelf.rotation.x=-Math.PI/2;shelf.position.set(cx,-.54,cz);shelf.receiveShadow=true;coast.add(shelf);
      const topGeometry=new THREE.ShapeGeometry(outline),positions=topGeometry.attributes.position,uv=topGeometry.attributes.uv;
      for(let i=0;i<positions.count;i++)uv.setXY(i,positions.getX(i)/(rx*2.2)+.5,positions.getY(i)/(rz*2.2)+.5);
      const top=new THREE.Mesh(topGeometry,landMaterial);top.rotation.x=-Math.PI/2;top.scale.set(.88,.88,1);top.position.set(cx,-.14,cz);coast.add(top);
      for(let tide=0;tide<3;tide++){
        const points=rim.map(([x,z])=>new THREE.Vector3(cx+x*(1.11+tide*.1),-.585,cz-z*(1.11+tide*.1)));points.push(points[0].clone());
        const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),foam);line.name='shore-tide';coast.add(line);
      }
      for(let i=0;i<12;i++){
        const a=i*2.399+index,edge=i<8?1:.64,x=cx+Math.cos(a)*rx*edge,z=cz+Math.sin(a)*rz*edge;
        q.setFromEuler(new THREE.Euler(i*.4,i*1.3,i*.15));scale.set(.32+i%3*.13,.18+i%4*.07,.35+i%2*.22);
        matrix.compose(new THREE.Vector3(x,-.22,z),q,scale);rocks.setMatrixAt(index*12+i,matrix);
      }
      for(let i=0;i<6;i++){
        const a=i*2.399+index;scale.set(.18+i%2*.08,.12+i%3*.04,.22);q.setFromEuler(new THREE.Euler(0,a,0));
        matrix.compose(new THREE.Vector3(cx+Math.cos(a)*rx*.55,-.03,cz+Math.sin(a)*rz*.48),q,scale);shrubs.setMatrixAt(index*6+i,matrix);
      }
      // Weathered survey stakes and a short jetty on the outer shore.
      if(index<2){
        const wood=this.material('#524f46',0,.95),outer=index===0?-1:1;
        for(let i=0;i<4;i++)this.box(.74,.05,.19,cx+outer*(rx+.12+i*.2),-.34,cz+.5,wood,coast);
        for(const z of [cz+.35,cz+.68])this.box(.07,.42,.07,cx+outer*(rx+.7),-.34,z,wood,coast);
      }
    });
    rocks.instanceMatrix.needsUpdate=true;shrubs.instanceMatrix.needsUpdate=true;
  }
  backTexture(side){
    const c=document.createElement('canvas');c.width=256;c.height=384;const ctx=c.getContext('2d');
    ctx.fillStyle=side?'#261723':'#122c30';ctx.fillRect(0,0,256,384);
    ctx.strokeStyle='#af9963';ctx.lineWidth=3;ctx.strokeRect(9,9,238,366);ctx.lineWidth=1;ctx.strokeRect(17,17,222,350);
    ctx.save();ctx.translate(128,192);ctx.strokeStyle='#a38d5d';
    for(let i=0;i<7;i++){ctx.rotate(Math.PI/4);ctx.strokeRect(-75+i*8,-75+i*8,150-i*16,150-i*16);}ctx.restore();
    return this.texture(c);
  }
  coordinate(text,x,z){
    const c=document.createElement('canvas');c.width=c.height=96;const ctx=c.getContext('2d');
    ctx.font=`500 ${text.length>1?19:48}px system-ui`;ctx.fillStyle='#b1c0cb';ctx.textAlign='center';ctx.fillText(text,48,text.length>1?54:63);
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:this.texture(c),transparent:true,depthTest:false}));
    sprite.position.copy(FormationArena.point(x,z));sprite.scale.set(text.length>1?1.1:.5,text.length>1?.6:.5,1);this.scene.add(sprite);
  }
  cardTexture(card,side,base=false){
    const key=`card-${card}-${side}-${base}`;if(this.textures.has(key))return this.textures.get(key);
    const c=document.createElement('canvas');c.width=384;c.height=512;const ctx=c.getContext('2d'),r=FormationRules.cards[card];
    const draw=img=>{
      ctx.fillStyle=base?'#1e2632':r?.type==='额外'?'#382d46':side?'#462c36':'#37413b';ctx.fillRect(0,0,384,512);
      ctx.strokeStyle='#b89e65';ctx.lineWidth=6;ctx.strokeRect(7,7,370,498);
      ctx.strokeStyle='#f0d7a1';ctx.lineWidth=1;ctx.strokeRect(15,15,354,482);
      ctx.fillStyle='#111922';ctx.fillRect(23,25,338,46);ctx.fillRect(24,367,336,111);
      ctx.fillStyle='#f6eee0';ctx.font='bold 25px system-ui';ctx.fillText(base?'主基地':r?.name||card,35,57);
      if(img){
        const scale=Math.max(332/img.width,279/img.height),w=img.width*scale,h=img.height*scale;
        ctx.save();ctx.beginPath();ctx.rect(26,80,332,279);ctx.clip();ctx.drawImage(img,26+(332-w)/2,80+(279-h)/2,w,h);ctx.restore();
      }else{
        ctx.fillStyle=side?'#652f43':'#225451';ctx.fillRect(26,80,332,279);
        ctx.save();ctx.translate(192,217);ctx.strokeStyle='#b6a16c';ctx.lineWidth=4;
        for(let i=0;i<3;i++){ctx.rotate(Math.PI/4);ctx.strokeRect(-65+i*14,-65+i*14,130-i*28,130-i*28);}ctx.restore();
        ctx.fillStyle='#f0dab0';ctx.font='bold 40px serif';ctx.textAlign='center';ctx.fillText(base?'城':r?.type||'卡牌',192,237);ctx.textAlign='left';
      }
      ctx.fillStyle='#acb8c4';ctx.font='19px system-ui';ctx.fillText(base?'摧毁基地获得胜利':`${r?.troop||r?.type||'设施'}  /  ${side?'敌方':'我方'}`,35,398);
      ctx.fillStyle='#f0dfb6';ctx.font='bold 29px system-ui';
      ctx.fillText(base?'HP 20':`ATK ${r?.alliedAttack?'X':r?.atk||0}   HP ${r?.hp||1}`,35,438);
      ctx.fillStyle='#8796a5';ctx.font='16px system-ui';ctx.fillText(base?'ISLAND / FORTRESS':'ISLAND / TACTICS',35,466);
      t.needsUpdate=true;
    };
    const t=this.texture(c);this.textures.set(key,t);draw(null);
    if(!base&&ASSETS['formation_'+card]){const img=new Image();img.onload=()=>draw(img);img.src=ASSETS['formation_'+card];}
    return t;
  }
  makeRecord(u){
    const root=new THREE.Group(),figure=new THREE.Group();root.position.copy(FormationArena.unitPoint(u.x,u.z));root.add(figure);
    if(u.launch){figure.scale.set(.68,.55,.68);figure.position.y=-.04;}
    const frame=this.box(1.61,.11,1.96,0,.11,0,this.material(u.side?'#682f44':'#46706c',.55,.3),figure);
    const face=new THREE.Mesh(new THREE.PlaneGeometry(1.56,1.91),new THREE.MeshBasicMaterial({map:this.cardTexture(u.card,u.side,u.base)}));
    face.rotation.x=-Math.PI/2;face.position.y=.17;figure.add(face);
    const ring=new THREE.Mesh(new THREE.PlaneGeometry(1.79,2.08),new THREE.MeshBasicMaterial({color:u.side?'#c24f69':'#4bc9ba',transparent:true,opacity:.14,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.y=.025;root.add(ring);
    const selectRing=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.8,2.09)),new THREE.LineBasicMaterial({color:'#f5d898',depthTest:false}));
    selectRing.rotation.x=-Math.PI/2;selectRing.position.y=.21;selectRing.visible=false;root.add(selectRing);
    const hit=new THREE.Mesh(new THREE.BoxGeometry(1.75,.4,2.05),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=.2;
    hit.userData={kind:'unit',id:u.id,x:u.x,z:u.z};root.add(hit);this.pickables.push(hit);
    const record={root,model:figure,ring,selectRing,hit,labelHeight:.4,hp:u.hp,moving:false,ghost:false};
    root.userData.record=record;this.scene.add(root);return record;
  }
  sync(s){
    const live=new Set();
    for(const u of [...s.units,...s.structures,...s.bases]){
      if(u.hp<=0)continue;
      live.add(u.id);const unit=s.units.includes(u);let rec=unit?this.characters.get(u.id):this.structures.get(u.id)?.userData.record;
      if(!rec){rec=this.makeRecord(u);if(unit)this.characters.set(u.id,rec);else this.structures.set(u.id,rec.root);}
      rec.root.visible=u.hp>0;rec.hit.userData.x=u.x;rec.hit.userData.z=u.z;
      const shared=unit?s.structures.some(v=>v.x===u.x&&v.z===u.z):!u.base&&s.units.some(v=>v.x===u.x&&v.z===u.z);
      if(!rec.moving){
        rec.root.position.copy(FormationArena.unitPoint(u.x,u.z));
        if(shared){if(unit){rec.root.position.y+=.7;rec.root.position.z-=.2;}else rec.root.position.z+=.34;}
      }
      if(unit)rec.model.scale.setScalar(shared?.88:1);
      else if(!u.base)rec.model.scale.set(shared?.62:u.launch?.68:1,shared?.6:u.launch?.55:1,shared?.62:u.launch?.68:1);
      rec.selectRing.visible=u.id===s.selected;rec.hp=u.hp;
      rec.ring.material.opacity=u.sleep?.08:.2;
    }
    for(const [id,c]of this.characters)if(!live.has(id))c.root.visible=!!c.ghost;
    for(const [id,g]of this.structures)if(!live.has(id))g.visible=!!g.userData.ghost;
    for(let i=0;i<FormationRules.board.width*FormationRules.board.height;i++){
      const tile=this.tiles.get(`${i%6},${Math.floor(i/6)}`),type=s.terrain[i].type;
      if(tile.userData.type!==type){tile.userData.type=type;tile.userData.face.material.map=this.boardTexture(i<FormationRules.board.width*FormationRules.board.half?1:0,type);
        tile.material.color.set(FormationArena.terrainColors[type]||(i<24?'#302630':'#223640'));
        tile.userData.face.material.emissive.set('#000000');
        tile.userData.face.material.emissiveIntensity=0;
      }
    }
  }
  releaseRecord(id){
    const record=this.characters.get(id)||this.structures.get(id)?.userData.record;if(!record)return;
    this.scene.remove(record.root);this.pickables=this.pickables.filter(o=>o!==record.hit);
    record.root.traverse(o=>{o.geometry?.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose();});
    this.characters.delete(id);this.structures.delete(id);
  }
  clearEntities(){
    this.resetPresentation();for(const id of [...this.characters.keys(),...this.structures.keys()])this.releaseRecord(id);
    this.highlights([]);
  }
  highlights(points){
    const key=points.map(p=>`${p.x},${p.z},${p.action||'card'},${!!p.target},${!!p.chosen}`).join(';');
    this.activeTargets=points;if(key===this.highlightKey)return;this.highlightKey=key;
    for(const o of this.highlightGroup.children){o.geometry.dispose();o.material.dispose();}
    this.highlightGroup.clear();
    for(const p of points){
      const attack=p.action==='attack'||p.action==='skill',color=p.chosen?'#6fe6cf':attack?'#f25b62':'#58d982',pos=FormationArena.point(p.x,p.z);
      const overlap=attack&&points.some(q=>q.action==='move'&&q.x===p.x&&q.z===p.z);
      if(!overlap){
        const fill=new THREE.Mesh(new THREE.PlaneGeometry(2.02,2.02),new THREE.MeshBasicMaterial({color,transparent:true,opacity:p.chosen?.55:attack?(p.target?.35:.11):.22,depthWrite:false}));
        fill.rotation.x=-Math.PI/2;fill.position.set(pos.x,FormationArena.layers.range,pos.z);this.highlightGroup.add(fill);
      }
      const line=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(attack?2.03:1.91,attack?2.03:1.91)),new THREE.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.9}));
      line.rotation.x=-Math.PI/2;line.position.set(pos.x,FormationArena.layers.range+.003,pos.z);this.highlightGroup.add(line);
    }
  }
  resize(){
    const r=this.canvas.getBoundingClientRect();if(!r.width||!r.height)return;
    this.camera.aspect=r.width/r.height;this.camera.updateProjectionMatrix();this.renderer.setSize(r.width,r.height,false);this.fitCamera();
  }
  resetCamera(){this.desiredElevation=1.4;this.desiredAzimuth=0;this.desiredDistance=27;this.fitCamera();}
  fitCamera(){
    const r=this.canvas.getBoundingClientRect();if(!r.width||!r.height)return;
    this.camera.aspect=r.width/r.height;this.camera.updateProjectionMatrix();this.desiredDistance=32;
    for(let i=0;i<5;i++){
      this.updateCamera(true);this.camera.updateMatrixWorld(true);
      const w=FormationRules.board.width-.22,h=FormationRules.board.height-.22;
      const corners=[[-.78,-.78],[w,-.78],[-.78,h],[w,h]].map(([x,z])=>FormationArena.point(x,z).project(this.camera));
      const ratio=Math.max(...corners.map(v=>Math.max(Math.abs(v.x)/.96,Math.abs(v.y)/.95)));
      this.desiredDistance=Math.max(12,this.desiredDistance*ratio);
    }
    this.updateCamera(true);
  }
  updateCamera(){
    this.camera.position.set(0,Math.sin(this.desiredElevation)*this.desiredDistance,Math.cos(this.desiredElevation)*this.desiredDistance);
    this.camera.lookAt(this.cameraTarget);this.camera.updateMatrixWorld(true);
  }
  projectTile(x,z,y=0){
    const v=FormationArena.point(x,z);v.y+=y;v.project(this.camera);const r=this.canvas.getBoundingClientRect();
    return {x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height,visible:v.z<1&&v.z>-1};
  }
  setQuality(){this.renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<800?1.5:2));}
  resetPresentation(){this.animations=[];this.kick=null;this.freezeUntil=0;for(const g of [...this.effects])this.disposeEffect(g);this.updateCamera();}
  hitStop(ms=70){if(this.reduced)return;this.freezeUntil=this.now()+ms;for(const a of this.animations)a.start+=ms;}
  animate(duration,update,end=()=>{}){
    if(this.reduced){update(1);end();return;}this.animations.push({start:this.now(),duration,update,end});
  }
  playEvents(events){
    for(const e of events)if(e.type==='move'){
      const c=this.characters.get(e.unit);if(!c)continue;c.moving=true;
      const points=[e.from,...e.path].map(p=>FormationArena.unitPoint(p.x,p.z)),count=points.length-1;
      this.animate(Math.max(420,count*230),t=>{
        const v=Math.min(count-.00001,t*count),i=Math.floor(v),f=v-i,eased=f*f*(3-2*f);
        c.root.position.copy(points[i]).lerp(points[i+1],eased);c.root.position.y+=Math.sin(f*Math.PI)*.14;
        c.model.rotation.z=-Math.sin(f*Math.PI)*.045;
      },()=>{c.root.position.copy(points.at(-1));c.moving=false;c.model.rotation.z=0;});
    }
  }
  cameraKick(strength=.18){if(!this.reduced)this.kick={start:this.now(),strength};}
  portal(e,color='#63e1cf',large=false){
    const group=new THREE.Group();group.position.copy(FormationArena.point(e.x,e.z));this.scene.add(group);this.effects.add(group);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.7,.78,64),new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.y=.28;group.add(ring);
    const outer=ring.clone();outer.material=ring.material.clone();outer.scale.setScalar(1.45);outer.rotation.z=Math.PI/4;group.add(outer);
    const particles=[];
    for(let i=0;i<(large?30:18);i++){
      const angle=i*Math.PI*2/(large?30:18),mesh=new THREE.Mesh(new THREE.BoxGeometry(.035,.12,.035),new THREE.MeshBasicMaterial({color,transparent:true}));
      mesh.position.set(Math.cos(angle)*.9,.1,Math.sin(angle)*.9);group.add(mesh);particles.push(mesh);
    }
    this.animate(large?1250:800,t=>{
      ring.scale.setScalar(.3+Math.sin(t*Math.PI)*1.4);outer.scale.setScalar(.5+t*2);ring.material.opacity=1-t;outer.material.opacity=(1-t)*.5;
      particles.forEach((p,i)=>{p.position.y=t*2.5+(i%3)*.1;p.material.opacity=1-t;});
    },()=>this.disposeEffect(group));
  }
  shards(e,color='#e5c48d'){
    const group=new THREE.Group();group.position.copy(FormationArena.point(e.x,e.z));this.scene.add(group);this.effects.add(group);
    const pieces=[];
    for(let i=0;i<18;i++){
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(.1+(i%3)*.07,.025,.15),new THREE.MeshBasicMaterial({color,transparent:true}));
      mesh.position.set((i%3-1)*.4,.15,(Math.floor(i/3)%3-1)*.5);
      const angle=i*2.399;pieces.push({mesh,start:mesh.position.clone(),velocity:new THREE.Vector3(Math.cos(angle)*2,1.7+(i%4)*.3,Math.sin(angle)*2)});group.add(mesh);
    }
    this.animate(900,t=>pieces.forEach(({mesh,start,velocity})=>{
      mesh.position.copy(start).addScaledVector(velocity,t);mesh.position.y-=t*t*2.2;mesh.rotation.set(t*4,t*3,t*6);mesh.material.opacity=1-t;
    }),()=>this.disposeEffect(group));
  }
  disposeEffect(group){group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});this.scene.remove(group);this.effects.delete(group);}
  frame(now){
    requestAnimationFrame(t=>this.frame(t));if(document.hidden)return;
    now=this.now();
    if(now>=(this.freezeUntil||0))for(const a of this.animations){const t=Math.max(0,Math.min(1,(now-a.start)/a.duration));a.update(t);if(t===1)a.end();}
    this.animations=this.animations.filter(a=>now<a.start+a.duration);
    if(this.kick){
      this.updateCamera();const t=(now-this.kick.start)/310;
      if(t>=1)this.kick=null;else{this.camera.position.x+=Math.sin(t*47)*(1-t)*this.kick.strength;this.camera.position.y+=Math.cos(t*39)*(1-t)*this.kick.strength*.55;this.camera.lookAt(this.cameraTarget);}
    }
    this.callbacks.frame();this.renderer.render(this.scene,this.camera);this.last=now;
  }
};
