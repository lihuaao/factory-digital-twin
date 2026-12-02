import * as T from 'three'
import { coast, elevation } from '../domain/battleBoard'

// Repeatable fine-grain surface detail, generated locally for offline use.
function groundTexture() {
  const size = 256,
    data = new Uint8Array(size * size * 4)
  let seed = 37
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0
      const grain = (seed >>> 0) / 4294967296
      const seam = Math.sin(((x + y) * Math.PI) / 16 + 1.7 * Math.sin((y * Math.PI) / 32))
      const value = Math.round(154 + grain * 80 + seam * 14)
      const i = 4 * (x + y * size)
      data.set([value, value, value, 255], i)
    }
  const texture = new T.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(65, 51)
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}
export function buildCoast(scene: T.Scene) {
  const geometry = new T.PlaneGeometry(1000, 780, 320, 250)
  geometry.rotateX(-Math.PI / 2)
  const verts = geometry.getAttribute('position'),
    colors = []
  const tint = new T.Color(),
    moss = new T.Color('#56684a'),
    rock = new T.Color('#8c8576'),
    sand = new T.Color('#bdab83')
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i),
      z = verts.getZ(i),
      h = elevation(x, z),
      slope = Math.hypot(elevation(x + 1.5, z) - h, elevation(x, z + 1.5) - h)
    verts.setY(i, h)
    tint
      .copy(moss)
      .lerp(rock, T.MathUtils.clamp((slope - 0.6) * 0.55 + Math.max(0, h - 38) * 0.014, 0, 1))
    tint.lerp(sand, T.MathUtils.clamp(1 - (x - coast(z)) / 22, 0, 1))
    tint.multiplyScalar(
      0.93 + 0.13 * Math.sin(x * 0.12) * Math.cos(z * 0.07) + 0.04 * Math.sin(x * 0.87 + z * 0.33),
    )
    colors.push(tint.r, tint.g, tint.b)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  // Reuse the same vertices and height field for a coarser mesh in the distant view.
  const fullIndex = geometry.getIndex()!,
    coarseIndices: number[] = []
  for (let row = 0; row < 250; row += 2)
    for (let col = 0; col < 320; col += 2) {
      const a = row * 321 + col,
        b = a + 642
      coarseIndices.push(a, b, a + 2, b, b + 2, a + 2)
    }
  const coarseIndex = new T.Uint32BufferAttribute(coarseIndices, 1)
  const plants: T.InstancedMesh[] = []
  let coarse = false
  const texture = groundTexture()
  const ground = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      map: texture,
      bumpMap: texture,
      bumpScale: 0.85,
      roughness: 1,
    }),
  )
  ground.receiveShadow = true
  scene.add(ground)
  const waterGeo = new T.PlaneGeometry(1000, 780)
  waterGeo.rotateX(-Math.PI / 2)
  const water = new T.Mesh(
    waterGeo,
    new T.ShaderMaterial({
      uniforms: { clock: { value: 0 } },
      vertexShader: `varying vec3 w; void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `varying vec3 w;uniform float clock;
float coast(float z){return -78.+17.*sin(z*.022)+7.*sin(z*.048+.7);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){
  float d=coast(w.z)-w.x;if(d<0.)discard;
  vec2 p=w.xz;float warp=noise(p*.065);
  float chop=noise(p*vec2(.14,.56)+vec2(warp,clock*.18));
  float swell=noise(p*vec2(.038,.092)+vec2(clock*.023,-clock*.041));
  float shallow=exp(-d*.043);vec3 col=mix(vec3(.017,.072,.097),vec3(.095,.31,.275),shallow);
  col+=vec3(.043,.09,.095)*(swell-.4)+vec3(.025,.044,.052)*(chop-.5);
  float glint=smoothstep(.68,.97,chop)*smoothstep(.34,.83,swell);
  float horizon=1.-smoothstep(.08,.68,normalize(cameraPosition-w).y);
  col=mix(col,vec3(.255,.32,.34),horizon*.67)+vec3(.07,.1,.11)*glint;
  float foam=1.-smoothstep(.05,.76,abs(d-(1.+warp*1.3+.7*sin(w.z*.19+clock))));
  col=mix(col,vec3(.40,.56,.50),foam*(.35+.6*chop));gl_FragColor=vec4(col,1.);
#include <colorspace_fragment>
}`,
    }),
  )
  water.position.y = 0.12
  scene.add(water)
  let seed = 1907
  const rand = () => {
    seed = (16807 * seed) % 2147483647
    return (seed - 1) / 2147483646
  }
  const forest: T.Matrix4[] = [],
    rocks: T.Matrix4[] = []
  const dummy = new T.Object3D()
  for (let i = 0; i < 13000; i++) {
    const x = rand() * 750 - 340,
      z = rand() * 590 - 290,
      y = elevation(x, z),
      shore = x - coast(z)
    if (shore < 7) continue
    const s = 1.2 + rand() * 3.2
    if ((y > 44 && i % 6 === 0) || i % 26 === 0) {
      dummy.position.set(x, y + s * 0.13, z)
      dummy.rotation.set(rand(), rand() * 6, rand())
      dummy.scale.set(s * 0.91, s * 0.49, s * 0.8)
      dummy.updateMatrix()
      rocks.push(dummy.matrix.clone())
      continue
    }
    if (
      shore < 20 ||
      y > 57 ||
      Math.sin(x * 0.06 + z * 0.041) + Math.cos(z * 0.077 - x * 0.025) < 0.38
    )
      continue
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, rand() * 6, 0)
    dummy.scale.set(s, s, s)
    dummy.updateMatrix()
    forest.push(dummy.matrix.clone())
  }
  function plant(geo: T.BufferGeometry, list: T.Matrix4[], color: string) {
    const mesh = new T.InstancedMesh(
      geo,
      new T.MeshStandardMaterial({ color, roughness: 1, flatShading: true }),
      list.length,
    )
    list.forEach((m, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, new T.Color().setScalar(0.6 + rand() * 0.4))
    })
    mesh.receiveShadow = true
    plants.push(mesh)
    scene.add(mesh)
  }
  plant(new T.ConeGeometry(0.64, 1.45, 7).translate(0, 0.98, 0), forest, '#37553e')
  plant(new T.ConeGeometry(0.49, 1.45, 7).translate(0, 1.56, 0), forest, '#547457')
  plant(new T.DodecahedronGeometry(1, 0), rocks, '#898b7f')
  const dockMat = new T.MeshStandardMaterial({ color: '#817d70' }),
    roof = new T.MeshStandardMaterial({ color: '#53646b' })
  for (const z of [-82, -67, -52]) {
    const x = coast(z)
    const pier = new T.Mesh(new T.BoxGeometry(29, 1.3, 3.4), dockMat)
    pier.position.set(x - 8, 1.1, z)
    scene.add(pier)
    const store = new T.Mesh(new T.BoxGeometry(10, 4.7, 7), roof)
    store.position.set(x + 10, elevation(x + 10, z) + 2.2, z)
    store.castShadow = true
    scene.add(store)
  }
  return {
    ground,
    water,
    setDistant(value: boolean) {
      if (value === coarse) return
      coarse = value
      geometry.setIndex(coarse ? coarseIndex : fullIndex)
      for (const m of plants)
        m.count = coarse ? Math.ceil(m.instanceMatrix.count * 0.46) : m.instanceMatrix.count
    },
    tick(t: number) {
      water.material.uniforms.clock!.value = t
    },
    texture,
  }
}
