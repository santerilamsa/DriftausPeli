import * as THREE from 'three';

/** Pinnan merkintä betonissa: ei mitään, kelta-musta raita, kulunut maali ja verkkoaidan taakse jäävä pimeä kerros. */
export const MARK = { none: 0, hazard: 1, painted: 2, dark: 3 };

/** Kerää suorakulmaisia pintoja yhdeksi kappaleeksi: uv on metreinä, ja jokaisella pinnalla on väri ja merkintä. */
export class Builder {
  constructor() {
    this.data = { position: [], normal: [], uv: [], color: [], mark: [] };
  }

  get empty() {
    return this.data.position.length === 0;
  }

  /** Nelikulmio kulmista a, b, c, d vastapäivään. uvs annetaan kulmittain. */
  quad(corners, normal, uvs, color, mark = 0) {
    const tint = Builder.tint.set(color);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.data.position.push(...corners[i]);
      this.data.normal.push(...(Array.isArray(normal[0]) ? normal[i] : normal));
      this.data.uv.push(...uvs[i]);
      this.data.color.push(tint.r, tint.g, tint.b);
      this.data.mark.push(mark);
    }
  }

  /** Laatikko, jonka keskipohja on kohdassa (x, y, z). skip jättää pois tahkoja: 'x-', 'x+', 'y-', 'y+', 'z-', 'z+'. */
  box([w, h, d], [x, y, z], color, { turn = 0, mark = 0, skip = '' } = {}) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = (i, j, k) => {
      const [u, v] = [(i * w) / 2, (k * d) / 2];
      return [x + u * cos + v * sin, y + j * h, z - u * sin + v * cos];
    };
    const way = (i, k) => [i * cos + k * sin, 0, -i * sin + k * cos];
    const side = (name, corners, normal, wide) => {
      if (!skip.includes(name)) this.quad(corners, normal, [[0, y], [wide, y], [wide, y + h], [0, y + h]], color, mark);
    };
    side('x+', [at(1, 0, 1), at(1, 0, -1), at(1, 1, -1), at(1, 1, 1)], way(1, 0), d);
    side('x-', [at(-1, 0, -1), at(-1, 0, 1), at(-1, 1, 1), at(-1, 1, -1)], way(-1, 0), d);
    side('z+', [at(-1, 0, 1), at(1, 0, 1), at(1, 1, 1), at(-1, 1, 1)], way(0, 1), w);
    side('z-', [at(1, 0, -1), at(-1, 0, -1), at(-1, 1, -1), at(1, 1, -1)], way(0, -1), w);
    const flat = (corners) => corners.map(([px, , pz]) => [px, pz]);
    if (!skip.includes('y+')) {
      const top = [at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)];
      this.quad(top, [0, 1, 0], flat(top), color, mark);
    }
    if (!skip.includes('y-')) {
      const base = [at(-1, 0, -1), at(1, 0, -1), at(1, 0, 1), at(-1, 0, 1)];
      this.quad(base, [0, -1, 0], flat(base), color, mark);
    }
  }

  /** Pyöreä pylväs tai putki pystyssä. */
  pillar(radius, height, [x, y, z], color, { mark = 0, sides = 18, cap = false } = {}) {
    for (let n = 0; n < sides; n++) {
      const [a, b] = [n, n + 1].map((step) => (step / sides) * Math.PI * 2);
      const [na, nb] = [a, b].map((angle) => [Math.cos(angle), 0, -Math.sin(angle)]);
      const spot = (normal, up) => [x + normal[0] * radius, y + up, z + normal[2] * radius];
      this.quad([spot(na, 0), spot(nb, 0), spot(nb, height), spot(na, height)], [na, nb, nb, na], [[a * radius, y], [b * radius, y], [b * radius, y + height], [a * radius, y + height]], color, mark);
      if (cap) this.quad([[x, y + height, z], spot(na, height), spot(nb, height), [x, y + height, z]], [0, 1, 0], [[x, z], [x, z], [x, z], [x, z]], color, mark);
    }
  }

  /** Vaakasuora putki pisteestä a pisteeseen b. */
  pipe(radius, a, b, color, sides = 7) {
    const along = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const length = along.length();
    along.divideScalar(length);
    const across = new THREE.Vector3(0, 1, 0).cross(along).normalize();
    const up = along.clone().cross(across);
    for (let n = 0; n < sides; n++) {
      const [na, nb] = [n, n + 1].map((step) => {
        const angle = (step / sides) * Math.PI * 2;
        return across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle)).toArray();
      });
      const spot = (from, normal) => from.map((value, i) => value + normal[i] * radius);
      this.quad([spot(a, na), spot(b, na), spot(b, nb), spot(a, nb)], [na, na, nb, nb], [[0, 0], [length, 0], [length, 0.2], [0, 0.2]], color);
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    for (const [name, values] of Object.entries(this.data)) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, { uv: 2, mark: 1 }[name] ?? 3));
    }
    return geometry;
  }
}
Builder.tint = new THREE.Color();

/**
 * Valettu betoni: muottilevyjen saumat ja reiät, valumat, tahrat ja lian tummentama alareuna. uv on metreinä.
 * mark (MARK) maalaa pintaan kuluneet kelta-mustat raidat tai osittain lohkeilleen värin.
 */
export function createConcrete(noise) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stains = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float mark;\nvarying float vMark;\nvarying vec2 vCast;\nvarying vec3 vSpot;\nvarying float vLevel;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vMark = mark;
        vCast = uv;
        vec4 spot = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          spot = instanceMatrix * spot;
          vCast += instanceMatrix[3].xz * 0.37;
        #endif
        vSpot = (modelMatrix * spot).xyz;
        vLevel = vSpot.y > 4.7 ? vSpot.y - 5.2 : vSpot.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D stains;\nvarying float vMark;\nvarying vec2 vCast;\nvarying vec3 vSpot;\nvarying float vLevel;\nvec4 grain;')
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 tint = vColor.rgb;
        float upright = 1.0 - smoothstep(0.5, 0.8, abs(normalize(vNormal * mat3(viewMatrix)).y));
        grain = texture2D(stains, vCast * vec2(0.46, 0.41));
        float rough = texture2D(stains, vCast.yx * vec2(1.31, 1.17)).r;
        float blot = texture2D(stains, vCast * 0.061 + vSpot.xz * 0.011).g;
        float runs = texture2D(stains, vec2(vCast.x * 0.21 + vSpot.z * 0.02, vCast.y * 0.017)).g;
        float drip = texture2D(stains, vec2(vCast.x * 0.93, vCast.y * 0.035 + 0.4)).r;
        vec3 poured = vec3(0.37, 0.362, 0.345) * (0.66 + 0.42 * grain.r + 0.26 * rough) * (0.62 + 0.76 * blot);
        // Muottilevyjen saumat ja sidereiät
        vec2 board = vCast / vec2(2.4, 1.22);
        vec2 off = abs(fract(board) - 0.5);
        vec2 thin = fwidth(board) + 0.002;
        vec2 seam = smoothstep(0.5 - 0.006 - thin, vec2(0.5 - 0.002), off) * min(vec2(0.008) / thin, vec2(1.0));
        float tone = fract(sin(dot(floor(board), vec2(12.99, 78.23))) * 437.5);
        poured *= (0.90 + 0.2 * tone) * (1.0 - 0.42 * max(seam.x, seam.y));
        vec2 hole = (fract(board * vec2(2.0, 1.0) + vec2(0.0, 0.5)) - 0.5) * vec2(1.2, 1.22);
        poured *= 1.0 - 0.5 * smoothstep(0.034, 0.022, length(hole)) * smoothstep(0.03, 0.008, thin.y);
        // Vesi valuttaa likaa alas ja kalkkia halkeamista.
        poured *= 1.0 - upright * 0.52 * smoothstep(0.50, 0.68, 0.6 * runs + 0.4 * drip);
        poured += upright * vec3(0.10, 0.10, 0.095) * smoothstep(0.60, 0.70, 0.55 * drip + 0.45 * runs) * grain.r;
        poured *= mix(1.0, 0.50 + 0.50 * smoothstep(-0.05, 0.75, vLevel + 0.8 * (grain.g - 0.5) + 0.3 * (rough - 0.5)), upright * step(-0.2, vLevel));
        if (vMark > 0.5 && vMark < 1.5) {
          float way = (vCast.x + vCast.y) * 1.85;
          float edge = fwidth(way) + 0.01;
          float band = smoothstep(0.25 - edge, 0.25 + edge, abs(fract(way) - 0.5));
          vec3 paint = mix(vec3(0.62, 0.40, 0.035), vec3(0.022, 0.021, 0.02), band) * (0.62 + 0.55 * grain.r) * (0.7 + 0.6 * blot);
          float chipped = smoothstep(0.50, 0.60, 0.50 * rough + 0.30 * grain.r + 0.42 * (blot - 0.35) + 0.16 * smoothstep(0.55, 0.05, vLevel));
          float scraped = smoothstep(0.56, 0.62, texture2D(stains, vec2(vCast.x * 0.07, vCast.y * 1.9)).r + 0.25 * (grain.g - 0.5)) * smoothstep(1.0, 0.7, vLevel) * 0.8;
          diffuseColor.rgb = mix(paint, poured * 0.9, max(chipped, scraped));
        } else if (vMark > 1.5 && vMark < 2.5) {
          float chipped = smoothstep(0.53, 0.60, 0.55 * rough + 0.3 * grain.r + 0.30 * (blot - 0.38));
          float rubbed = smoothstep(0.55, 0.65, texture2D(stains, vec2(vCast.x * 0.09, vCast.y * 1.3 + vSpot.x * 0.01)).r) * smoothstep(0.85, 0.45, vLevel);
          diffuseColor.rgb = mix(tint * (0.62 + 0.5 * grain.r) * (0.72 + 0.5 * blot), poured, 0.85 * chipped);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05), 0.55 * rubbed);
          diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 0.5, vLevel + 0.3 * (grain.g - 0.5));
        } else if (vMark > 2.5) {
          diffuseColor.rgb = tint * (0.7 + 0.5 * grain.r);
        } else {
          diffuseColor.rgb = poured * tint;
        }
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          float close = smoothstep(45.0, 6.0, length(vViewPosition));
          vec2 bump = (grain.ba - 0.5) * 0.5 * close;
          normal = normalize(normal + (viewMatrix * vec4(bump.x, bump.y, bump.x, 0.0)).xyz);
        }
      `);
  };
  material.customProgramCacheKey = () => 'parking-concrete';
  return material;
}

/** Kulunut lattiamaali: reunat ovat rosoiset ja renkaat ovat hioneet osan pois. attribuutti worn (0…1) on kuluneisuus. */
export function createFloorPaint(noise) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  material.userData.ground = true;
  material.userData.retro = 0.35;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stains = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float worn;\nvarying float vWorn;\nvarying vec2 vFloor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorn = worn;\nvFloor = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D stains;\nvarying float vWorn;\nvarying vec2 vFloor;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float fine = texture2D(stains, vFloor * 0.83).r;
        float finer = texture2D(stains, vFloor.yx * 2.1).r;
        float broad = texture2D(stains, vFloor * 0.047).g;
        diffuseColor.rgb *= 0.6 + 0.6 * fine;
        diffuseColor.a = 0.9 * smoothstep(-0.10, 0.10, 0.5 * fine + 0.35 * finer + 0.75 * broad + 0.12 - vWorn * 1.15);
      `);
  };
  material.customProgramCacheKey = () => 'parking-paint';
  return material;
}

/** Verkkoaita: langat näkyvät lähellä, ja kauempana ne sulautuvat harsoksi. uv on metreinä. */
export function createChainLink() {
  const material = new THREE.MeshLambertMaterial({ color: 0x8b9095, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMesh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMesh = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMesh;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 wire = vec2(vMesh.x + vMesh.y, vMesh.x - vMesh.y) * 7.5;
        vec2 soft = fwidth(wire) + 0.001;
        vec2 near = abs(fract(wire) - 0.5);
        vec2 line = smoothstep(0.5 - 0.045 - soft, vec2(0.5 - 0.02), near) * min(vec2(0.075) / soft, vec2(1.0));
        diffuseColor.a = 0.85 * max(max(line.x, line.y), 0.0);
      `);
  };
  material.customProgramCacheKey = () => 'parking-mesh';
  return material;
}
