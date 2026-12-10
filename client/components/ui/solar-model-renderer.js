import {
  BufferGeometry, Color, DirectionalLight, Euler, Float32BufferAttribute, Group, HemisphereLight,
  Mesh, MeshPhongMaterial, OrthographicCamera, PCFShadowMap, PlaneGeometry, Quaternion,
  Scene, ShadowMaterial, Vector3, WebGLRenderer
} from 'three';
import {productMesh} from './solar-product-models.js';

const up = new Vector3(0, 1, 0);
const rotationSpeed = 2 * Math.PI / 40;
const metals = new Set([0xc7cfd0, 0x8c9ca3, 0xb77946]);
const glass = new Set([0x244d74, 0x1c4167, 0x89b8b5]);

function buildModel(faces) {
  const geometry = new BufferGeometry(), positions = [], colors = [];
  const finishes = [
    new MeshPhongMaterial({vertexColors:true, specular:0x17191b, shininess:16}),
    new MeshPhongMaterial({vertexColors:true, specular:0x858d91, shininess:64}),
    new MeshPhongMaterial({vertexColors:true, specular:0x606c77, shininess:92})
  ];
  const batches = [[], [], []];
  for (const face of faces) {
    const color = face[1];
    batches[metals.has(color) ? 1 : glass.has(color) ? 2 : 0].push(face);
  }
  const tint = new Color();
  batches.forEach((batch, index) => {
    const start = positions.length / 3;
    for (const [face, color] of batch) {
      tint.setHex(color);
      for (let i = 1; i < face.length - 1; i++) {
        for (const vertex of [face[0], face[i], face[i + 1]]) {
          positions.push(...vertex);
          colors.push(tint.r, tint.g, tint.b);
        }
      }
    }
    if (batch.length) geometry.addGroup(start, positions.length / 3 - start, index);
  });
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new Mesh(geometry, finishes);
}

export function createProductView(canvas, key) {
  const renderer = new WebGLRenderer({canvas, alpha:true, antialias:true, powerPreference:'low-power'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const {faces, radius} = productMesh(key);
  const model = buildModel(faces);
  model.castShadow = true;
  model.rotation.set(key === 'equipment' ? -Math.PI / 2 : 0, 0, 0);
  model.rotateOnWorldAxis(up, key === 'mounting' ? -.52 : -.38);
  const initial = model.quaternion.clone();
  const floor = new Mesh(new PlaneGeometry(radius * 8, radius * 8), new ShadowMaterial({opacity:.12}));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const studio = new Group();
  studio.rotation.x = key === 'mounting' || key === 'equipment' ? .46 : .19;
  studio.add(model, floor);

  const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, .1, 30);
  camera.position.z = 8;
  const light = new DirectionalLight(0xfffaf2, 2);
  light.position.set(-2, 7, 4);
  light.castShadow = true;
  Object.assign(light.shadow.camera, {left:-3.5, right:3.5, top:3.5, bottom:-3.5, near:.5, far:18});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.set(256, 256);
  light.shadow.radius = 5;
  const fill = new DirectionalLight(0xeef4fa, .65);
  fill.position.set(4, 2, 4);
  scene.add(studio, light, fill, new HemisphereLight(0xffffff, 0xc2beb6, 1.35));

  // Turning about the vertical axis preserves the resting height. Refit the floor after a manual tilt.
  const vertex = new Vector3(), vertices = model.geometry.attributes.position;
  function placeFloor() {
    let bottom = Infinity;
    for (let i = 0; i < vertices.count; i++) {
      bottom = Math.min(bottom, vertex.fromBufferAttribute(vertices, i).applyQuaternion(model.quaternion).y);
    }
    floor.position.y = bottom - .012;
  }
  placeFloor();
  const turn = new Quaternion(), angles = new Euler();
  const cameraToStudio = studio.quaternion.clone().invert();
  let frame = 0, previousTime = null, spinning = false;
  function draw(time) {
    frame = 0;
    if (spinning && previousTime !== null) {
      const seconds = Math.min((time - previousTime) / 1000, .08);
      model.rotateOnWorldAxis(up, rotationSpeed * seconds);
    }
    previousTime = spinning ? time : null;
    renderer.render(scene, camera);
    if (spinning) update();
  }
  function update() { if (!frame) frame = requestAnimationFrame(draw); }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    camera.top = radius * 1.06 * Math.max(1, 1 / aspect);
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(width, height, Math.min(devicePixelRatio, 2));
    update();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return {
    setSpinning(active) {
      if (spinning === active) return;
      spinning = active;
      previousTime = null;
      if (active) update();
    },
    rotate(yaw, pitch) {
      turn.setFromEuler(angles.set(pitch, yaw, 0)).premultiply(cameraToStudio).multiply(studio.quaternion);
      model.quaternion.premultiply(turn).normalize();
      placeFloor();
      update();
    },
    reset() { model.quaternion.copy(initial); placeFloor(); update(); },
    update,
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      model.geometry.dispose();
      model.material.forEach(material => material.dispose());
      floor.geometry.dispose();
      floor.material.dispose();
      light.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
