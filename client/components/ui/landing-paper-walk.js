// Paths trace the existing ink figure in a 3× view of the 256px source tile.
const tile = {x:840, y:504, size:256};
const shapes = {
  torso: 'M445 215 Q445 171 478 169 Q505 167 511 194 Q535 202 511 209 L509 237 500 252 496 257 Q516 264 527 275 L508 342 519 408 Q499 425 472 417 Q447 425 415 414 L421 350 411 286 Q416 263 453 258 L465 249 456 241 451 221 Z',
  leftArm: 'M425 268 Q413 271 405 298 L392 338 387 347 390 367 395 372 389 395 390 418 367 413 Q349 409 347 428 L350 440 348 450 Q345 470 362 469 L414 453 420 445 418 423 405 417 415 375 420 371 422 350 418 338 425 307 Z',
  rightArm: 'M515 270 Q535 274 535 310 L543 344 548 350 548 368 542 376 548 400 550 424 556 450 553 461 544 469 536 470 528 462 529 453 536 447 533 432 525 406 519 377 513 376 509 360 512 347 505 330 Q506 295 515 270 Z',
  leftThigh: 'M420 409 Q442 417 467 413 L473 455 468 511 465 540 433 540 428 516 423 467 Z',
  leftShin: 'M433 516 Q447 526 466 519 L469 541 461 575 454 601 452 614 437 620 428 606 431 587 Z',
  rightThigh: 'M461 414 Q487 415 510 408 L519 430 517 475 515 514 512 540 473 546 467 513 466 477 457 450 Z',
  rightShin: 'M474 518 Q490 535 513 519 L514 543 500 580 487 618 485 629 476 634 452 616 457 603 463 584 472 547 Z',
  rightBoot: 'M455 605 Q470 596 482 626 L476 635 481 651 491 659 489 675 Q477 682 453 678 L444 664 442 640 449 616 Z'
};

function paintPiece(context, source, path, x, y, angle = 0, stretch = 1) {
  context.save();
  context.translate(x,y);
  context.rotate(angle);
  context.scale(1,stretch);
  context.translate(-x,-y);
  context.clip(path);
  context.drawImage(source,tile.x,tile.y,tile.size,tile.size,0,0,768,768);
  context.restore();
}

// The drawing is seen from behind. Advance footprints on the ground plane first,
// then project them into the same perspective as the shrinking figure.
const legs = [
  {side:'left', first:1, hip:[445,421], knee:[450,528], ankle:[442,611], sole:[443,658]},
  {side:'right', first:0, hip:[491,421], knee:[493,528], ankle:[463,616], sole:[470,675]}
];

function ground(step) {
  const scale = 1 / (1 + .055 * step);
  return {x:471 + 48 * step * scale, y:675 - 26 * step * scale, scale};
}

function footprint(leg, contact) {
  const point = ground(contact);
  return [
    point.x + (leg.sole[0] - 471) * point.scale,
    point.y + (leg.sole[1] - 675) * point.scale
  ];
}

function footPose(leg, step, root) {
  const elapsed = step - leg.first;
  const cycle = Math.max(0,Math.floor(elapsed / 2));
  const takeoff = leg.first + cycle * 2;
  // A brief double-support interval lets the weight transfer before toe-off.
  const t = Math.max(0, Math.min(1,(step - takeoff - .10) / .86));
  const blend = t * t * t * (10 + t * (-15 + 6 * t));
  const from = footprint(leg,cycle ? takeoff - .55 : 0);
  const to = footprint(leg,takeoff + 1.45);
  const x = from[0] + (to[0] - from[0]) * blend;
  const y = from[1] + (to[1] - from[1]) * blend;
  const arc = Math.sin(t * Math.PI);
  const lift = 34 * arc * arc * (1.35 - .65 * t);
  return {x:(x-root.x)/root.scale+471, y:(y-root.y)/root.scale+675,
    lift, roll:arc * (.34 - .48*t)};
}

// Align a piece of the drawing between two joints. Only its length changes
// with foreshortening, preserving the width and grain of the ink outline.
function drawBone(ctx, art, path, start, end, a, b) {
  const dx=end[0]-start[0], dy=end[1]-start[1];
  const vx=b[0]-a[0], vy=b[1]-a[1];
  ctx.save();
  ctx.translate(a[0],a[1]);
  ctx.rotate(Math.atan2(vy,vx));
  ctx.scale(Math.hypot(vx,vy)/Math.hypot(dx,dy),1);
  ctx.rotate(-Math.atan2(dy,dx));
  ctx.translate(-start[0],-start[1]);
  ctx.clip(path);
  ctx.drawImage(art,tile.x,tile.y,tile.size,tile.size,0,0,768,768);
  ctx.restore();
}

function drawLeg(ctx,art,paths,leg,foot,hip) {
  const sole = [foot.x,foot.y-foot.lift];
  // From behind, a planted heel hides most of the sole. It becomes visible
  // during push-off. The original near boot supplies the complete ink contour.
  const boot = legs[1];
  const mirror = leg.side === 'left' ? -1 : 1;
  const height = .50 + .48 * Math.min(1,foot.lift/32);
  const shoeX=(boot.ankle[0]-boot.sole[0])*mirror, shoeY=(boot.ankle[1]-boot.sole[1])*height;
  const cos=Math.cos(foot.roll), sin=Math.sin(foot.roll);
  const ankle=[sole[0]+shoeX*cos-shoeY*sin,sole[1]+shoeX*sin+shoeY*cos];
  const ratio=(leg.knee[1]-leg.hip[1])/(leg.ankle[1]-leg.hip[1]);
  const restOffset=leg.knee[0]-leg.hip[0]-(leg.ankle[0]-leg.hip[0])*ratio;
  // A flexed knee leads the lifting boot toward the house in this rear view.
  const knee=[hip[0]+(ankle[0]-hip[0])*ratio+restOffset+foot.lift*.58,
    hip[1]+(ankle[1]-hip[1])*ratio-foot.lift*.25];
  ctx.save();
  ctx.translate(...sole);
  ctx.rotate(foot.roll);
  ctx.scale(mirror,height);
  ctx.translate(-boot.sole[0],-boot.sole[1]);
  paintPiece(ctx,art,paths.rightBoot,...boot.sole);
  ctx.restore();
  drawBone(ctx,art,paths[leg.side+'Shin'],leg.knee,leg.ankle,knee,ankle);
  drawBone(ctx,art,paths[leg.side+'Thigh'],leg.hip,leg.knee,hip,knee);
}

function backdrop(paper) {
  const layer = document.createElement('canvas');
  layer.width = layer.height = tile.size;
  const brush = layer.getContext('2d');
  // Feather the patch into the untouched grain of the original street.
  brush.filter = 'blur(3px)';
  brush.fill(new Path2D('M145 52 Q173 47 180 68 L177 85 192 113 191 160 177 165 177 216 173 230 147 234 49 234 53 216 138 213 137 159 110 161 110 134 124 132 125 109 132 88 147 82 Z'));
  brush.filter = 'none';
  brush.globalCompositeOperation = 'source-in';
  brush.drawImage(paper,0,0,tile.size,tile.size);
  return layer;
}

export function mountPaperWalk(page) {
  const hero = page.querySelector('.lp-landscape');
  const art = hero.querySelector('.lp-hero-art');
  const canvas = document.createElement('canvas');
  canvas.className = 'lp-walk-layer';
  canvas.setAttribute('aria-hidden','true');
  canvas.width = 1672;
  canvas.height = 941;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const paths = Object.fromEntries(Object.entries(shapes).map(([name,data]) => [name,new Path2D(data)]));
  const paper = new Image();
  let active = true, visible = false, frame = 0, last = -1, plate;

  function draw() {
    frame = 0;
    const bounds = hero.getBoundingClientRect();
    const progress = Math.max(0,Math.min(1,-bounds.top / (bounds.height * .82)));
    if (progress === last) return;
    last = progress;
    ctx.clearRect(tile.x,tile.y,350,tile.size);
    if (!progress) return;
    ctx.drawImage(plate,tile.x,tile.y);

    const step = progress * 4.95;
    const root = ground(step);
    const phase = Math.PI * step;
    const weight = Math.sin(phase);
    const sway = -7 * weight;
    const rise = -7 * weight * weight;
    const feet = legs.map(leg => footPose(leg,step,root));
    ctx.save();
    ctx.translate(tile.x+root.x/3,tile.y+root.y/3);
    ctx.scale(root.scale/3,root.scale/3);
    ctx.translate(-471,-675);

    // The roof and original ink figure are lit from the upper right.
    // Join both contact shadows to the longer cast shadow on the paving.
    const centerX=(feet[0].x+feet[1].x)/2;
    const centerY=(feet[0].y+feet[1].y)/2;
    ctx.save();
    ctx.translate(centerX,centerY);
    ctx.fillStyle='rgba(55,46,33,.24)';
    ctx.beginPath();
    ctx.moveTo(-12,1);
    ctx.bezierCurveTo(-46,1,-81,13,-109,17);
    ctx.bezierCurveTo(-136,17,-160,26,-191,25);
    ctx.bezierCurveTo(-210,25,-214,19,-198,16);
    ctx.bezierCurveTo(-177,13,-185,12,-161,10);
    ctx.bezierCurveTo(-116,6,-74,4,-12,-2);
    ctx.fill();
    ctx.restore();
    for (const foot of feet) {
      ctx.save();
      ctx.translate(foot.x,foot.y);
      ctx.scale(22+foot.lift*.13,5);
      const contact = ctx.createRadialGradient(0,0,0,0,0,1);
      contact.addColorStop(0,`rgba(45,37,27,${.64-foot.lift*.014})`);
      contact.addColorStop(1,'rgba(45,37,27,0)');
      ctx.fillStyle=contact;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }

    // Paint the farther foot first as the ankles pass one another.
    const order = feet[0].y <= feet[1].y ? [0,1] : [1,0];
    for (const i of order) {
      const leg=legs[i];
      const pelvicTilt=(i ? 1 : -1)*weight*3;
      drawLeg(ctx,art,paths,leg,feet[i],[leg.hip[0]+sway,leg.hip[1]+rise+pelvicTilt]);
    }
    ctx.translate(sway,rise);
    // Shoulder rotation opposes the hips. Both sleeves follow the shoulder.
    ctx.translate(470,413);
    ctx.rotate(weight*.014);
    ctx.translate(-470,-413);
    const counterSwing = Math.sin(phase-.16) - Math.sin(-.16)*Math.exp(-5*step);
    paintPiece(ctx,art,paths.rightArm,519,277,counterSwing*.11,1+counterSwing*.04);
    paintPiece(ctx,art,paths.torso,470,413);
    paintPiece(ctx,art,paths.leftArm,423,276,-counterSwing*.095,1-counterSwing*.04);
    ctx.restore();
    // Ease from the original etched pose into the moving joints on the first step.
    if (step < .10) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.globalAlpha = step / .10;
      ctx.fillRect(tile.x,tile.y,350,tile.size);
      ctx.restore();
    }
  }

  function queue() {
    if (visible && plate && !frame) frame = requestAnimationFrame(draw);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    queue();
  });
  observer.observe(hero);
  window.addEventListener('scroll',queue,{passive:true});
  const resize = new ResizeObserver(queue);
  resize.observe(hero);
  paper.src = '/assets/solar-lane-paper.webp';
  Promise.all([art.decode(),paper.decode()]).then(() => {
    if (!active) return;
    plate = backdrop(paper);
    art.after(canvas);
    queue();
  }).catch(() => {}); // The original artwork includes the complete figure.
  return () => {
    active = false;
    observer.disconnect();
    resize.disconnect();
    window.removeEventListener('scroll',queue);
    cancelAnimationFrame(frame);
    canvas.remove();
  };
}
