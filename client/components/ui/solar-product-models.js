// Unbranded category illustrations. Coordinates are in model space with +Z facing the viewer.
const aluminium = 0xc7cfd0, graphite = 0x303a42, navy = 0x264d71, porcelain = 0xe2e4df;
const tau = Math.PI * 2;

function rectangle(x, y, width, height, bevel = 0) {
  const a = x - width / 2, b = x + width / 2, c = y - height / 2, d = y + height / 2;
  if (!bevel) return [[a,c],[b,c],[b,d],[a,d]];
  return [[a+bevel,c],[b-bevel,c],[b,c+bevel],[b,d-bevel],[b-bevel,d],[a+bevel,d],[a,d-bevel],[a,c+bevel]];
}

function joinRings(mesh, rear, front, color) {
  front.forEach((point,i) => {
    const j = (i+1) % front.length;
    mesh.push([[rear[i],rear[j],front[j],point],color]);
  });
}

function block(mesh, x,y,z, width,height,depth, color, radius = 0) {
  const back=z-depth/2, front=z+depth/2;
  if (!radius) {
    const outline=rectangle(x,y,width,height);
    const rear=outline.map(([cx,cy])=>[cx,cy,back]), face=outline.map(([cx,cy])=>[cx,cy,front]);
    mesh.push([face,color],[rear.slice().reverse(),color]);
    joinRings(mesh,rear,face,color);
    return;
  }
  radius=Math.min(radius,width*.48,height*.48);
  const edge=Math.min(radius*.38,depth*.18);
  function ring(inset, level) {
    const points=[];
    for (let corner=0;corner<4;corner++) {
      const cx=x+(corner===0 || corner===3 ? 1 : -1)*(width/2-radius);
      const cy=y+(corner<2 ? 1 : -1)*(height/2-radius);
      for (let i=0;i<=4;i++) {
        const angle=(corner+i/4)*Math.PI/2;
        points.push([cx+(radius-inset)*Math.cos(angle),cy+(radius-inset)*Math.sin(angle),level]);
      }
    }
    return points;
  }
  const rings=[ring(edge,back),ring(0,back+edge),ring(0,front-edge),ring(edge,front)];
  mesh.push([rings[0].slice().reverse(),color],[rings[3],color]);
  for (let i=1;i<rings.length;i++) joinRings(mesh,rings[i-1],rings[i],color);
}

// Round terminals and hexagonal cable glands sit along the vertical axis of the enclosure.
function fitting(mesh, x,y,z, radius,height, sides,color) {
  const ring=level=>Array.from({length:sides},(_,i)=>{
    const angle=tau*i/sides;
    return [x+radius*Math.cos(angle),level,z-radius*Math.sin(angle)];
  });
  const lower=ring(y-height/2), upper=ring(y+height/2);
  mesh.push([upper,color],[lower.slice().reverse(),color]);
  joinRings(mesh,lower,upper,color);
}

function panels(mesh) {
  block(mesh,0,0,0,2.16,3.31,.12,aluminium);
  block(mesh,0,0,.065,2.10,3.25,.012,0xa8b8c5);
  for (let row=0; row<8; row++) {
    for (let col=0; col<5; col++) {
      const x=(col-2)*.41, y=(row-3.5)*.394;
      const cell = rectangle(x,y,.399,.382,.038);
      mesh.push([cell.map(([cx,cy]) => [cx,cy,.074]),(row+col)%3===0 ? 0x244d74 : 0x1c4167]);
    }
  }
  for (let col=0; col<10; col++) {
    mesh.push([rectangle((col-4.5)*.205,0,.009,3.14).map(([x,y])=>[x,y,.075]),0x718ca1]);
  }
  for (const y of [-.93,.93]) block(mesh,0,y,-.10,2.04,.07,.08,aluminium);
  block(mesh,0,.62,-.13,.54,.30,.14,graphite,.035);
}

function inverters(mesh) {
  block(mesh,0,0,-.17,1.92,2.5,.55,graphite,.1);
  block(mesh,0,.03,.14,2.04,2.55,.42,porcelain,.13);
  block(mesh,0,.44,.358,1.89,.67,.03,navy,.075);
  block(mesh,0,.49,.386,.77,.32,.04,graphite,.025);
  block(mesh,0,.49,.411,.63,.22,.012,0x89b8b5);
  for (const x of [-.14,0,.14]) block(mesh,x,.23,.378,.06,.04,.025,0xaad2c6);
  for (let i=0; i<5; i++) block(mesh,0,-.54-i*.085,.356,.89,.028,.018,0x74838b,.012);
  for (const x of [-.62,-.27,.30,.65]) {
    fitting(mesh,x,-1.26,-.05,.115,.10,6,0x566168);
    fitting(mesh,x,-1.37,-.05,.078,.13,16,graphite);
  }
  for (let i=0; i<9; i++) block(mesh,(i-4)*.20,0,-.48,.065,2.02,.22,aluminium);
}

function batteries(mesh) {
  block(mesh,0,-.12,0,2.78,1.88,1.55,navy,.12);
  block(mesh,0,.84,0,2.86,.22,1.62,graphite,.055);
  for (const [x,color] of [[-.94,0xbd6252],[.94,0x59646b]]) {
    block(mesh,x,1.01,-.26,.37,.19,.4,color,.035);
    fitting(mesh,x,1.13,-.26,.095,.10,16,aluminium);
  }
  block(mesh,0,.04,.781,1.52,.65,.025,porcelain,.04);
  for (let i=0; i<3; i++) block(mesh,-.34,.18-i*.125,.800,.54,.027,.016,navy);
  for (const x of [-1.06,1.06]) block(mesh,x,-.20,.79,.07,1.22,.06,0x375b77);
  for (const x of [-.4,.4]) block(mesh,x,1.02,.23,.11,.29,.15,graphite,.025);
  block(mesh,0,1.16,.23,.90,.11,.15,graphite,.025);
}

function mounting(mesh) {
  // Two aluminium T-slot rails with open channels and raised retaining lips.
  for (const z of [-.54,.54]) {
    block(mesh,0,-.30,z,3.55,.12,.69,aluminium);
    for (const side of [-1,1]) {
      block(mesh,0,-.015,z+side*.295,3.55,.48,.10,aluminium);
      block(mesh,0,.21,z+side*.21,3.55,.10,.26,aluminium);
    }
    block(mesh,0,-.035,z,3.55,.08,.50,0x8c9ca3);
  }
}

function equipment(mesh) {
  const points = [];
  for (let i=0; i<=112; i++) {
    const t=i/112, angle=t*tau*3.15-.78;
    points.push([1.22*Math.cos(angle),1.22*Math.sin(angle),(.5-t)*.78]);
  }
  const last=points.at(-1), prev=points.at(-2);
  const direction=last.map((v,i)=>v-prev[i]);
  const length=Math.hypot(...direction);
  for (const distance of [.46,.68]) points.push(last.map((v,i)=>v+distance*direction[i]/length));
  // Build each ring perpendicular to the cable, then join adjacent rings into a tube.
  let previous;
  points.forEach((point,i) => {
    const next=points[Math.min(i+1,points.length-1)], before=points[Math.max(i-1,0)];
    const [dx,dy,dz]=next.map((v,k)=>v-before[k]);
    const xy=Math.hypot(dx,dy), len=Math.hypot(dx,dy,dz);
    const radius=i===points.length-1 ? .055 : .106;
    const ring=Array.from({length:12},(_,side)=>{
      const angle=side*tau/12, a=radius*Math.cos(angle), b=radius*Math.sin(angle);
      return [point[0]-dy/xy*a-dx*dz/(len*xy)*b,point[1]+dx/xy*a-dy*dz/(len*xy)*b,point[2]+xy/len*b];
    });
    const color=i===points.length-1 ? 0xb77946 : graphite;
    if (previous) ring.forEach((vertex,k)=>{
      const j=(k+1)%ring.length;
      mesh.push([[previous[k],previous[j],ring[j],vertex],color]);
    });
    else mesh.push([ring.slice().reverse(),graphite]);
    if(i===points.length-1) mesh.push([ring,color]);
    previous=ring;
  });
}

const builders = {panels,inverters,batteries,mounting,equipment};
export const modelNames = {panels:'Solar panel',inverters:'Solar inverter',batteries:'Solar battery',mounting:'Mounting rails',equipment:'Solar DC cable'};

export function productMesh(key) {
  const faces=[];
  builders[key](faces);
  const radius=Math.max(...faces.map(([points])=>Math.max(...points.map(point=>Math.hypot(...point)))));
  return {faces,radius};
}
