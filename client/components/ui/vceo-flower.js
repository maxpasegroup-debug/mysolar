// The shoulder is tucked under the scarf. Project the two sleeve segments
// separately so the forearm can turn toward the viewer as the elbow lifts.
const radians=Math.PI/180;
const mix=(a,b,t)=>a+(b-a)*t;
const shoulder={x:373,y:760};
const wrist={x:367,y:944};
const tip={x:21,y:91};
const neutral=64;

export function flowerPose(reach,twist,target,returning=false) {
  // Fold toward the chest, with the elbow tucked into the cape opening.
  // The hand turns inward as the forearm comes toward the camera, then
  // extends upward. Solve the endpoint from the moving petal, not the head.
  const endAngle=-172+twist*3;
  const cos=Math.cos(endAngle*radians),sin=Math.sin(endAngle*radians);
  const contactX=target.x-tip.x*cos+tip.y*sin;
  const contactY=target.y-tip.x*sin-tip.y*cos;
  const endDirection=-102+twist*2;
  const distance=Math.max(210,Math.min(248,231+(592-contactY)*.9));
  const arc=Math.sin(Math.PI*reach);
  const x=mix(wrist.x,contactX,reach)+(returning ? 92 : 76)*arc;
  const y=mix(wrist.y,contactY,reach)+(returning ? -9 : 11)*arc;
  const endX=contactX-distance*Math.cos(endDirection*radians);
  const endY=contactY-distance*Math.sin(endDirection*radians);
  const elbowX=mix(wrist.x-112*Math.cos(neutral*radians),endX,reach)-18*arc;
  const elbowY=mix(wrist.y-112*Math.sin(neutral*radians),endY,reach*reach)+7*arc;
  const forearm=Math.atan2(y-elbowY,x-elbowX)/radians;
  const angle=forearm-neutral+reach*(endAngle-endDirection+neutral)+(returning ? 5 : -2)*arc;
  return {x,y,angle,forearm,elbowX,elbowY,length:Math.hypot(x-elbowX,y-elbowY),depth:1-.17*arc*arc};
}

// Outward arm swings belong to the dance only.
function swingPose(reach) {
  const arc=Math.sin(Math.PI*reach);
  const elbowX=mix(318,239,reach**1.55)+10*arc;
  const elbowY=mix(843,735,reach**2.3)+9*arc;
  const forearm=mix(neutral,279,reach)+5*arc;
  const length=mix(112,148,reach)-40*arc*arc;
  const x=elbowX+length*Math.cos(forearm*radians);
  const y=elbowY+length*Math.sin(forearm*radians);
  return {x,y,angle:211*reach-9*arc,forearm,elbowX,elbowY,length,depth:1-.24*arc*arc};
}

export function flowerGesture(svg,dancing=false) {
  const part=name=>svg.querySelector('.vc-mascot-'+name);
  const fabric=part('fabric'),head=part('head'),stance=part('stance');
  const flower=part('flower'),elbow=part('elbow'),cuff=part('cuff'),fingers=part('fingers');
  const forearm=part('forearm'),fold=part('fold'),thumb=part('thumb');
  const opening=part('opening'),sleeve=part('reach');
  const petal=new DOMPoint(282,510);
  function rest() {
    if (svg.hasAttribute('data-adjusting')) svg.removeAttribute('data-adjusting');
  }
  function draw(reach,twist,returning=false) {
    if (!reach) return rest();
    let pose;
    if (dancing) {
      pose=swingPose(reach);
      const {elbowX,elbowY}=pose;
      const upper=Math.atan2(elbowY-shoulder.y,elbowX-shoulder.x)/radians;
      const length=Math.hypot(elbowX-shoulder.x,elbowY-shoulder.y);
      elbow.setAttribute('transform',`translate(${(elbowX+shoulder.x)/2} ${(elbowY+shoulder.y)/2}) rotate(${upper-90}) scale(1 ${(length+132)/284})`);
    } else {
      const parent=stance.getCTM(),face=head.getCTM();
      if (!parent || !face || parent.a*parent.d===parent.b*parent.c) return rest();
      const turn=new DOMMatrix().translate(307,473-8*twist).rotate(-10*twist).translate(-307,-473);
      const target=petal.matrixTransform(turn).matrixTransform(face).matrixTransform(parent.inverse());
      pose=flowerPose(reach,twist,target,returning);
      flower.setAttribute('transform',turn.toString());
    }
    const {x,y}=pose;
    const rotation=`translate(${x} ${y}) rotate(${pose.forearm-90})`;
    forearm.setAttribute('transform',rotation+` scale(1 ${(pose.length+66)/206})`);
    cuff.setAttribute('transform',rotation);
    opening.setAttribute('transform',rotation);
    // Blend the hidden cape patch only while the wrist is still at rest.
    sleeve.setAttribute('opacity',Math.min(1,reach*56));
    fingers.setAttribute('transform',`translate(${x} ${y}) rotate(${pose.angle}) scale(1 ${pose.depth}) translate(-367 -944)`);
    thumb.setAttribute('transform',`rotate(${-reach*(14-11*twist)} 403 947)`);
    fold.setAttribute('transform',`translate(0 ${-670*Math.min(1,reach*1.26)**1.55})`);
    if (!svg.hasAttribute('data-adjusting')) svg.dataset.adjusting='true';
  }
  return {
    ready:()=>fabric?.dataset.ready==='true' && !document.hidden && !svg.closest('.vc-mascot-flight'),
    draw,rest
  };
}
