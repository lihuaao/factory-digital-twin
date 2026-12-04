import * as T from 'three'
import { biomeAt, biomes, biomeColors, shoreOffset, type MapBounds } from '../domain/fieldMaps'
import { coast, elevation } from '../domain/battleBoard'
import { createConstructionTerrain, type ConstructionTerrain } from '../domain/constructionTerrain'

// Repeatable fine-grain surface detail, generated locally for offline use.
function groundTexture() {
  const size = 256,
    data = new Uint8Array(size * size * 4)
  let seed = 37
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0
      const grain = (seed >>> 0) / 4294967296
      const patches = Math.sin((x * Math.PI) / 32) * Math.cos((y * Math.PI) / 64)
      const value = Math.round(185 + grain * 49 + patches * 10)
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
export function buildCoast(
  scene: T.Scene,
  bounds: MapBounds,
  initialSurface = createConstructionTerrain(bounds),
) {
  let surface = initialSurface
  const width = bounds.map ? 2 * bounds.x + 100 : 1000
  const depth = bounds.map ? 2 * bounds.z + 100 : 780
  const geometry = new T.PlaneGeometry(width, depth, 320, 250)
  const palette = Object.fromEntries(biomes.map((b) => [b, new T.Color(biomeColors[b])]))
  const wet = new T.Color('#44716c'),
    ice = new T.Color('#eff8fc')
  geometry.rotateX(-Math.PI / 2)
  const verts = geometry.getAttribute('position'),
    colors = new T.Float32BufferAttribute(new Float32Array(verts.count * 3), 3)
  geometry.setAttribute('color', colors)
  const tint = new T.Color(),
    moss = new T.Color('#637653'),
    rock = new T.Color('#8c8576'),
    sand = new T.Color('#bdab83'),
    dry = new T.Color('#969366'),
    earth = new T.Color('#99886b')
  let roads: { x: number; z: number; dx: number; dz: number; length2: number }[] = []
  function makeRoads() {
    roads = []
    const links = new Set<string>()
    for (const a of surface.foundations) {
      const b = surface.foundations
        .filter((b) => b !== a)
        .sort((b, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(a.x - c.x, a.z - c.z))[0]
      if (!b || Math.hypot(a.x - b.x, a.z - b.z) > 110) continue
      const key = [a.id, b.id].sort().join('/')
      if (links.has(key)) continue
      links.add(key)
      const dx = b.x - a.x,
        dz = b.z - a.z,
        length = Math.hypot(dx, dz)
      let x = a.x,
        z = a.z
      for (let i = 1; i <= 8; i++) {
        const t = i / 8,
          bend = Math.sin(t * Math.PI) * Math.min(7, length * 0.1)
        const nx = a.x + dx * t - (dz / length) * bend,
          nz = a.z + dz * t + (dx / length) * bend
        roads.push({ x, z, dx: nx - x, dz: nz - z, length2: (nx - x) ** 2 + (nz - z) ** 2 })
        x = nx
        z = nz
      }
    }
  }
  function roadDistance(x: number, z: number) {
    let closest = Infinity
    for (const road of roads) {
      const t = T.MathUtils.clamp(
        ((x - road.x) * road.dx + (z - road.z) * road.dz) / road.length2,
        0,
        1,
      )
      closest = Math.min(closest, Math.hypot(x - road.x - road.dx * t, z - road.z - road.dz * t))
    }
    return closest
  }
  function updateGround() {
    makeRoads()
    for (let i = 0; i < verts.count; i++) {
      const x = verts.getX(i),
        z = verts.getZ(i),
        h = surface.heightAt(x, z),
        slope = Math.hypot(surface.heightAt(x + 1.5, z) - h, surface.heightAt(x, z + 1.5) - h)
      verts.setY(i, h)
      tint
        .copy(moss)
        .lerp(
          dry,
          T.MathUtils.clamp(
            0.3 + 0.36 * Math.sin(x / 39 + Math.sin(z / 43)) * Math.cos(z / 29),
            0,
            0.8,
          ),
        )
        .lerp(rock, T.MathUtils.clamp((slope - 0.5) * 0.8 + Math.max(0, h - 29) * 0.02, 0, 0.85))
      if (bounds.map) {
        const biome = biomeAt(x, z, bounds)
        tint.copy(palette[biome]!)
        if (biome === 'marsh') tint.lerp(wet, T.MathUtils.clamp((3.4 - h) * 0.9, 0, 1))
        else if (biome === 'glacier') tint.lerp(ice, T.MathUtils.clamp(h / 55, 0, 1))
        else tint.lerp(rock, T.MathUtils.clamp(slope * 0.18, 0, 0.5))
      }
      tint.lerp(sand, T.MathUtils.clamp(1 - (x - coast(z, bounds)) / 22, 0, 1))
      const graded = surface.grading(x, z).weight
      tint.lerp(earth, graded * 0.66)
      tint.lerp(earth, T.MathUtils.clamp((4.6 - roadDistance(x, z)) / 2, 0, 0.88))
      tint.multiplyScalar(
        0.96 +
          0.07 * Math.sin(x * 0.12) * Math.cos(z * 0.07) +
          0.025 * Math.sin(x * 0.87 + z * 0.33),
      )
      colors.setXYZ(i, tint.r, tint.g, tint.b)
    }
    verts.needsUpdate = colors.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }
  updateGround()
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
  const plants: { mesh: T.InstancedMesh; matrices: T.Matrix4[]; count: number }[] = []
  let coarse = false
  const texture = groundTexture()
  const ground = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      map: texture,
      bumpMap: texture,
      bumpScale: 0.18,
      roughness: 1,
    }),
  )
  ground.receiveShadow = true
  ground.name = 'graded-terrain'
  scene.add(ground)
  // 海面延伸到编队中心边界之外，容纳米制大型舰艇的护航队形。
  const waterGeo = new T.PlaneGeometry(width + 1200, depth + 1200)
  waterGeo.rotateX(-Math.PI / 2)
  const water = new T.Mesh(
    waterGeo,
    new T.ShaderMaterial({
      fog: true,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog!),
        clock: { value: 0 },
        shoreOffset: { value: shoreOffset(bounds) },
      },
      vertexShader: `varying vec3 w;
#include <fog_pars_vertex>
void main(){
  w=(modelMatrix*vec4(position,1.)).xyz;
  vec4 mvPosition=viewMatrix*vec4(w,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `varying vec3 w;uniform float clock;uniform float shoreOffset;
#include <fog_pars_fragment>
float coast(float z){return shoreOffset-78.+17.*sin(z*.022)+7.*sin(z*.048+.7);}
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
#include <fog_fragment>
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
    broadleaf: T.Matrix4[] = [],
    shrubs: T.Matrix4[] = [],
    canopy: T.Matrix4[] = [],
    reeds: T.Matrix4[] = [],
    shards: T.Matrix4[] = [],
    rocks: T.Matrix4[] = []
  const dummy = new T.Object3D()
  for (let i = 0; i < 13000; i++) {
    const x = bounds.map ? (rand() - 0.5) * width : rand() * 750 - 340,
      z = bounds.map ? (rand() - 0.5) * depth : rand() * 590 - 290,
      y = elevation(x, z, bounds),
      shore = x - coast(z, bounds)
    if (shore < 7) continue
    const s = 1 + rand() * 2.5
    const biome = bounds.map && biomeAt(x, z, bounds)
    if (biome === 'glacier' || biome === 'marsh' || biome === 'rainforest') {
      if (biome === 'glacier' && i % 12 !== 0) continue
      dummy.position.set(x, y, z)
      dummy.rotation.set(0, rand() * 6, 0)
      if (biome === 'rainforest') dummy.scale.set(s * 1.6, s * 2.1, s * 1.6)
      else if (biome === 'glacier') dummy.scale.set(s * 0.9, s * 2.5, s)
      else dummy.scale.set(s * 0.45, s * 0.8, s * 0.55)
      dummy.updateMatrix()
      ;(biome === 'glacier' ? shards : biome === 'marsh' ? reeds : canopy).push(
        dummy.matrix.clone(),
      )
      continue
    }
    if ((y > 44 && i % 6 === 0) || i % 26 === 0) {
      dummy.position.set(x, y + s * 0.13, z)
      dummy.rotation.set(rand(), rand() * 6, rand())
      dummy.scale.set(s * 0.91, s * 0.49, s * 0.8)
      dummy.updateMatrix()
      rocks.push(dummy.matrix.clone())
      continue
    }
    if (
      biome === 'desert' ||
      shore < 20 ||
      y > 57 ||
      Math.sin(x * 0.06 + z * 0.041) + Math.cos(z * 0.077 - x * 0.025) < 0.38
    )
      continue
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, rand() * 6, 0)
    dummy.scale.set(s, s, s)
    dummy.updateMatrix()
    ;(i % 5 === 0 ? shrubs : i % 3 === 0 ? broadleaf : forest).push(dummy.matrix.clone())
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
    mesh.name = 'terrain-vegetation'
    plants.push({ mesh, matrices: list, count: list.length })
    scene.add(mesh)
  }
  plant(new T.CylinderGeometry(0.065, 0.13, 1.6, 5).translate(0, 0.8, 0), forest, '#6a5b45')
  plant(new T.ConeGeometry(0.8, 1.3, 9).translate(0, 1.25, 0), forest, '#3e6046')
  plant(new T.ConeGeometry(0.58, 1.15, 9).translate(0, 1.86, 0), forest, '#557955')
  plant(new T.ConeGeometry(0.35, 0.85, 9).translate(0, 2.35, 0), forest, '#739166')
  plant(new T.CylinderGeometry(0.08, 0.16, 1.9, 6).translate(0, 0.95, 0), broadleaf, '#74624a')
  plant(
    new T.IcosahedronGeometry(1, 1).scale(1.3, 0.9, 1.1).translate(0, 2, 0),
    broadleaf,
    '#6d8450',
  )
  plant(
    new T.IcosahedronGeometry(0.8, 1).scale(1, 0.8, 1).translate(0.4, 2.6, 0.1),
    broadleaf,
    '#92a66a',
  )
  plant(
    new T.IcosahedronGeometry(0.65, 0).scale(1.2, 0.7, 1).translate(0, 0.35, 0),
    shrubs,
    '#7f895b',
  )
  plant(new T.DodecahedronGeometry(1, 0), rocks, '#898b7f')
  if (canopy.length)
    plant(new T.IcosahedronGeometry(1.2, 0).translate(0, 1.15, 0), canopy, '#245637')
  if (reeds.length) plant(new T.ConeGeometry(0.8, 2.2, 4).translate(0, 1, 0), reeds, '#767e45')
  if (shards.length) plant(new T.ConeGeometry(1.1, 2, 5).translate(0, 1, 0), shards, '#c3e4f1')
  function updatePlants() {
    const matrix = new T.Matrix4()
    for (const plant of plants) {
      let n = 0
      for (const original of plant.matrices) {
        const x = original.elements[12]!,
          z = original.elements[14]!
        if (surface.cleared(x, z, 3) || roadDistance(x, z) < 6) continue
        matrix.copy(original)
        matrix.elements[13] =
          original.elements[13]! + surface.heightAt(x, z) - elevation(x, z, bounds)
        plant.mesh.setMatrixAt(n++, matrix)
      }
      plant.count = n
      plant.mesh.count = coarse ? Math.ceil(n * 0.65) : n
      plant.mesh.instanceMatrix.needsUpdate = true
      plant.mesh.computeBoundingSphere()
    }
  }
  updatePlants()
  const dockMat = new T.MeshStandardMaterial({ color: '#817d70' }),
    roof = new T.MeshStandardMaterial({ color: '#53646b' })
  for (const z of [-82, -67, -52]) {
    const x = coast(z, bounds)
    const pier = new T.Mesh(new T.BoxGeometry(29, 1.3, 3.4), dockMat)
    pier.position.set(x - 8, 1.1, z)
    scene.add(pier)
    const store = new T.Mesh(new T.BoxGeometry(10, 4.7, 7), roof)
    const corners = [-5, 5].flatMap((dx) =>
      [-3.5, 3.5].map((dz) => elevation(x + 10 + dx, z + dz, bounds)),
    )
    const top = Math.max(...corners) + 0.1,
      bottom = Math.min(...corners) - 0.3
    const footing = new T.Mesh(new T.BoxGeometry(10.6, top - bottom, 7.6), dockMat)
    footing.position.set(x + 10, (top + bottom) / 2, z)
    scene.add(footing)
    store.position.set(x + 10, top + 2.35, z)
    store.castShadow = true
    scene.add(store)
  }
  return {
    ground,
    water,
    setSurface(next: ConstructionTerrain) {
      surface = next
      updateGround()
      updatePlants()
      // 场坪边缘保留完整网格，远景也不会重新变成悬空薄板。
      geometry.setIndex(surface.foundations.length ? fullIndex : coarse ? coarseIndex : fullIndex)
    },
    setDistant(value: boolean) {
      if (value === coarse) return
      coarse = value
      geometry.setIndex(coarse && !surface.foundations.length ? coarseIndex : fullIndex)
      for (const p of plants) p.mesh.count = coarse ? Math.ceil(p.count * 0.65) : p.count
    },
    tick(t: number) {
      water.material.uniforms.clock!.value = t
    },
    texture,
  }
}
