// A tiny original three-dimensional mascot. The existing illustrated Pip remains
// the fallback; all surfaces below are actual geometry, not pieces of its image.
import * as T from 'three';
type V=[number,number,number];
const C=(s:string)=>new T.Color(s);
function material(color:string,roughness=.82){return new T.MeshStandardMaterial({color,roughness});}
export function createPipSpatial(host:HTMLElement,size:number,onReady:()=>void){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-2.05,2.05,2.05,-2.05,.1,30);
 camera.position.set(-2.9,1.05,7);camera.lookAt(0,.15,0);
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(size,size,false);
 renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.domElement.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
 renderer.domElement.setAttribute('aria-hidden','true');host.append(renderer.domElement);
 scene.add(new T.HemisphereLight('#fff5dd','#9eadaa',2.1));
 const key=new T.DirectionalLight('#fff1df',2.6);key.position.set(-3,4,6);scene.add(key);
 const rim=new T.DirectionalLight('#d0e8e5',1.15);rim.position.set(4,2,-4);scene.add(rim);
 const root=new T.Group();scene.add(root);
 const orange=material('#d49a67'),gold=material('#f0c78e'),cream=material('#f5e1bd'),ivory=material('#fff1d6'),stripe=material('#c9874d');
 const earPink=material('#d89b91'),eyeOuter=material('#885835'),iris=material('#ad713f',.4),pupil=material('#211d19',.22),nose=material('#b87870',.55),glint=material('#fffaf0',.18);
 const sphere=new T.SphereGeometry(1,18,12);
 function ell(parent:T.Object3D,mat:T.Material,pos:V,dimensions:V,rot:V=[0,0,0]){const m=new T.Mesh(sphere,mat);m.position.set(...pos);m.scale.set(...dimensions);m.rotation.set(...rot);parent.add(m);return m;}
 // Sitting silhouette, paws and full sculpted face, including muzzle relief.
 ell(root,gold,[0,-.52,-.03],[.53,.60,.42]);
 ell(root,cream,[0,-.51,.29],[.38,.43,.18]);
 for(const side of [-1,1]){
  ell(root,gold,[side*.31,-.8,.13],[.29,.29,.31]);
  ell(root,cream,[side*.22,-.95,.37],[.21,.17,.25]);
  ell(root,ivory,[side*.19,-.63,.31],[.15,.36,.16],[side*.17,0,side*.12]);
  ell(root,ivory,[side*.18,-.94,.46],[.18,.14,.21]);
 }
 const tail=new T.CatmullRomCurve3([new T.Vector3(.38,-.64,-.3),new T.Vector3(.69,-.8,-.32),new T.Vector3(.68,-.98,-.01),new T.Vector3(.42,-1.03,.23)]);
 const tailGeo=new T.TubeGeometry(tail,16,.105,9,false);root.add(new T.Mesh(tailGeo,orange));
 const head=new T.Group();head.position.set(0,.24,.19);head.rotation.y=.16;head.scale.setScalar(1.07);root.add(head);
 ell(head,gold,[0,0,0],[.63,.57,.51]);
 ell(head,cream,[0,-.17,.31],[.48,.39,.28]);
 // Three-dimensional rounded triangular ears with inset inner surface.
 function ear(side:number){
  const g=new T.Group();g.position.set(side*.37,.37,-.01);g.rotation.z=-side*.12;head.add(g);
  const e=new T.Shape();e.moveTo(-.23,-.08);e.quadraticCurveTo(-.26,.18,-.22,.43);e.quadraticCurveTo(-.21,.49,-.14,.46);e.quadraticCurveTo(.16,.32,.26,.08);e.quadraticCurveTo(.26,-.06,-.23,-.08);
  const geo=new T.ExtrudeGeometry(e,{depth:.12,bevelEnabled:true,bevelSize:.065,bevelThickness:.055,bevelSegments:3,steps:1,curveSegments:10});
  const shell=new T.Mesh(geo,orange);shell.scale.x=side;g.add(shell);
  const inside=new T.Mesh(geo,earPink);inside.position.set(-side*.005,.041,.125);inside.scale.set(side*.64,.65,.14);g.add(inside);
  ell(g,cream,[side*.06,.13,.20],[.10,.12,.04],[0,0,side*.2]);
 }
 ear(-1);ear(1);
 // Small tapered locks of actual relief around cheeks and tuft.
 for(const side of [-1,1]){
  for(let j=0;j<3;j++)ell(head,j===0?cream:gold,[side*(.43+j*.035),-.10-j*.105,.18],[.18,.10,.19],[0,side*.14,side*(.32+j*.24)]);
  // Sculpted eye rim, warm iris and dark pupil with catchlights.
  ell(head,cream,[side*.245,.115,.395],[.175,.185,.13],[0,side*.26,0]);
  ell(head,eyeOuter,[side*.25,.105,.475],[.119,.132,.070],[0,side*.25,0]);
  ell(head,iris,[side*.248,.107,.525],[.087,.108,.035],[0,side*.15,0]);
  ell(head,pupil,[side*.249,.109,.555],[.054,.091,.021],[0,side*.15,0]);
  ell(head,glint,[side*.249-.025,.147,.573],[.027,.026,.01]);
  ell(head,glint,[side*.249+.028,.071,.571],[.011,.012,.008]);
  ell(head,ivory,[side*.115,-.168,.51],[.19,.13,.13]);
  ell(head,cream,[side*.27,-.21,.43],[.18,.12,.12]);
  // Three curved whiskers on each cheek, visible at the icon scale.
  for(let j=0;j<3;j++){
   const yy=-.17-j*.035;
   const curve=new T.QuadraticBezierCurve3(new T.Vector3(side*.23,yy,.57),new T.Vector3(side*.43,yy+.05-j*.035,.58),new T.Vector3(side*.62,yy+.06-j*.045,.48));
   const whisker=new T.TubeGeometry(curve,6,.0075,4,false);head.add(new T.Mesh(whisker,ivory));
  }
 }
 ell(head,nose,[0,-.107,.639],[.074,.052,.047]);
 ell(head,ivory,[0,-.265,.472],[.16,.082,.12]);
 const mouth=new T.QuadraticBezierCurve3(new T.Vector3(-.10,-.21,.603),new T.Vector3(0,-.254,.623),new T.Vector3(.10,-.21,.603));
 head.add(new T.Mesh(new T.TubeGeometry(mouth,9,.010,5,false),eyeOuter));
 for(const [x,y,rz] of [[-.27,.32,-.3],[0,.37,0],[.27,.32,.3]] as V[]){ell(head,stripe,[x,y,.435-Math.abs(x)*.21],[.048,.125,.025],[.29,0,rz]);}
 ell(head,cream,[0,.48,.13],[.13,.18,.13],[.25,0,-.4]);
 // Long tapered real feather volumes. Each feather has a curved and shaded
 // section, so side views and flaps show genuine silhouettes and depth.
 function featherGeometry(){
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const along=11,around=9;
  for(let i=0;i<=along;i++){
   const t=i/along,w=(.06+.94*Math.pow(Math.sin(Math.PI*t),.72))*(1-.40*t);
   for(let j=0;j<around;j++){
    const a=j/around*Math.PI*2,edge=Math.abs(Math.cos(a)),col=C('#ffffff').multiplyScalar(1-.14*edge-.06*t);
    positions.push(w*Math.cos(a)*.5,t,.10*w*Math.sin(a)+.12*t*t);colors.push(col.r,col.g,col.b);
    if(i<along){const k=i*around+j,l=i*around+(j+1)%around;indices.push(k,l,l+around,k,l+around,k+around);}
   }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
 }
 const feather=featherGeometry(),featherMat=new T.MeshStandardMaterial({roughness:.88,vertexColors:true,side:T.DoubleSide});
 const wings:T.Group[]=[];
 for(const sign of [-1,1]){
  const hinge=new T.Group();hinge.position.set(sign*.38,-.12,-.22);root.add(hinge);wings.push(hinge);
  const wing=new T.Group();wing.scale.x=sign;hinge.add(wing);
  ell(wing,material('#829c9b'),[.29,.11,-.02],[.47,.31,.13],[0,0,-.42]);
  const entries:{p:V;s:V;r:number;c:string}[]=[];
  for(let j=0;j<9;j++)entries.push({p:[.12+j*.064,-.13+j*.044,-.08],s:[.30-.010*j,.83+.047*j,.58],r:-1.93+j*.092,c:['#809e9d','#789392','#8ba6a3','#a5b6a9','#b7c5b5','#c6d2c1','#a9c0bb','#b8ccc2','#e3e3cc'][j]});
  for(let j=0;j<8;j++)entries.push({p:[.07+j*.070,.01+j*.052,.015],s:[.27,.64+.037*j,.55],r:-1.70+j*.078,c:['#6f9192','#83a2a3','#9ab1ad','#9eb6b0','#b0c4b7','#bfcbb9','#cdd7c5','#dbe1ce'][j]});
  for(let j=0;j<7;j++)entries.push({p:[.03+j*.068,.14+j*.047,.077],s:[.235,.39+.042*j,.46],r:-1.52+j*.062,c:['#799b9b','#8baaaa','#a0bbb7','#b1c6ba','#bdcab7','#d0d9c4','#e1e4d0'][j]});
  const inst=new T.InstancedMesh(feather,featherMat,entries.length),obj=new T.Object3D();
  for(let i=0;i<entries.length;i++){const {p,s,r,c}=entries[i];obj.position.set(...p);obj.scale.set(...s);obj.rotation.set(.05,0,r);obj.updateMatrix();inst.setMatrixAt(i,obj.matrix);inst.setColorAt(i,C(c));}
  wing.add(inst);
 }
 let raf=0,until=0,start=0,disposed=false;let draws=0;
 const render=(t:number,animate:boolean)=>{const elapsed=(t-start)/1000;const envelope=animate?Math.sin(Math.PI*Math.min(1,elapsed/1.15)):0;const flap=Math.sin(elapsed*2*Math.PI*3)*.42*envelope;
  wings[0].rotation.z=-.22-flap;wings[1].rotation.z=.22+flap;
  wings[0].rotation.y=-.12-.40*flap;wings[1].rotation.y=.12+.40*flap;
  root.position.y=animate?.06*envelope:0;root.rotation.y=animate?.10*Math.sin(elapsed*4)*envelope:0;
  renderer.render(scene,camera);draws++;host.dataset.pipDraws=String(draws);
 };
 const tick=(now:number)=>{raf=0;if(disposed||document.hidden)return;const active=now<until;render(now,active);if(active)raf=requestAnimationFrame(tick);};
 function flutter(){if(disposed||document.hidden)return;const now=performance.now();if(raf)return;start=now;until=now+1150;raf=requestAnimationFrame(tick);}
 function hidden(){if(document.hidden){cancelAnimationFrame(raf);raf=0;until=0;}else if(!disposed){render(performance.now(),false);}}
 const button=host.closest('button');button?.addEventListener('pointerenter',flutter);button?.addEventListener('focus',flutter);
 document.addEventListener('visibilitychange',hidden);
 renderer.domElement.addEventListener('webglcontextlost',lost);
 function lost(e:Event){e.preventDefault();cleanup();host.dispatchEvent(new Event('pip-spatial-failed'));}
 function cleanup(){if(disposed)return;disposed=true;cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',hidden);button?.removeEventListener('pointerenter',flutter);button?.removeEventListener('focus',flutter);renderer.domElement.removeEventListener('webglcontextlost',lost);
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();scene.traverse(o=>{if(o instanceof T.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
 }
 try{render(performance.now(),false);onReady();flutter();}catch(e){cleanup();throw e;}
 return cleanup;
}
