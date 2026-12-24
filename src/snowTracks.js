import * as THREE from 'three';
import { SNOW_LIGHT } from './snow.js';
import { createTrackRibbon } from './trackRibbon.js';


/** Uran muoto: a on matka keskeltä (-1…1), s matka uraa pitkin (m). Palauttaa korkeuden metreinä syvän uran mukaan. */
const RELIEF = /* glsl */ `
  float rutHeight(float a, float s, float ski) {
    float x = abs(a);
    float wall = smoothstep(0.52, 0.72, x);
    float ridge = smoothstep(0.62, 0.76, x) * smoothstep(1.0, 0.78, x);
    // Telan harjat: keskellä ja reunoilla vuorotellen
    float middle = step(x, 0.24);
    float lug = smoothstep(0.1, 0.75, sin(6.2832 * s / 0.082 * 0.5 + 3.1416 * middle)) * (1.0 - wall) * (1.0 - ski);
    float keel = ski * smoothstep(0.16, 0.05, x) * -0.35;
    return -0.10 * (1.0 - wall) + 0.05 * lug + 0.10 * keel + 0.055 * ridge;
  }
`;

/**
 * Telan ja suksien painamat urat. Jokainen ura on nauha, jonka reunat kohoavat lumen päälle, ja varjostin tekee siihen
 * telan harjat, jyrkät seinät ja irronneet paakut samalla valolla kuin hangelle (snow.js). Urat jäävät näkyviin koko ajoksi.
 */
export function createSnowTracks() {
  let snow = null;
  const material = new THREE.MeshLambertMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  });
  Object.assign(material.userData, { ground: true, dim: 0.34 });
  const uniforms = Object.fromEntries(['snowShade', 'snowShadeArea', 'snowThrough', 'snowWind'].map((name) => [name, { value: null }]));
  uniforms.snowShadeArea.value = new THREE.Vector3();
  uniforms.snowThrough.value = new THREE.Color();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 mark;\nattribute vec2 press;\nattribute vec2 way;\nvarying vec4 vMark;\nvarying vec2 vPress;\nvarying vec2 vWay;\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMark = mark;\nvPress = press;\nvWay = way;\nvAt = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D snowWind;
        varying vec4 vMark;
        varying vec2 vPress;
        varying vec2 vWay;
        varying vec2 vAt;
        ${SNOW_LIGHT}
        ${RELIEF}
      `)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float away = length(vViewPosition);
        vec4 crumbs = texture2D(snowWind, vAt * 0.83);
        float side = vMark.x + (crumbs.z - 0.45) * 0.28 * (0.4 + vPress.y);
        float deep = 0.35 + 0.95 * vPress.y;
        float fineness = smoothstep(26.0, 9.0, away);
        float here = rutHeight(side, vMark.y, vPress.x);
        float across = (rutHeight(side + 0.04, vMark.y, vPress.x) - rutHeight(side - 0.04, vMark.y, vPress.x)) / (0.08 * vMark.z);
        float along = (rutHeight(side, vMark.y + 0.008, vPress.x) - rutHeight(side, vMark.y - 0.008, vPress.x)) / 0.016 * fineness;
        vec2 tilt = clamp(vec2(across, along * 0.5) * deep, -1.6, 1.6) + (crumbs.xy - 0.5) * 0.9 * vPress.y;
        float floorPart = smoothstep(-0.02, -0.09, here);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.74, 0.92), floorPart * min(deep, 1.0) * 0.72);
        float rim = abs(vMark.x);
        diffuseColor.a *= vMark.w * smoothstep(1.0, 0.8, rim + 0.22 * (crumbs.w - 0.5)) * mix(smoothstep(150.0, 60.0, away), 1.0, 0.5);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        vec3 rutUp = inverseTransformDirection(normal, viewMatrix);
        rutUp = normalize(rutUp - vec3(vWay.x, 0.0, vWay.y) * tilt.x - vec3(vWay.y, 0.0, -vWay.x) * tilt.y);
        normal = normalize((viewMatrix * vec4(rutUp, 0.0)).xyz);
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        float dark = snowShadow(vAt);
        // Matala valo ei yllä uran pohjalle.
        float reach = 1.0 - 0.45 * floorPart * min(deep, 1.0);
        reflectedLight.directDiffuse *= (1.0 - dark) * reach;
        reflectedLight.directDiffuse += snowGlow(dot(normal, directionalLights[0].direction), dark) * diffuseColor.rgb;
        #include <lights_fragment_end>
      `);
  };
  material.customProgramCacheKey = () => 'snow-tracks';

  const ribbon = createTrackRibbon(material, { ridge: (a, [ski, deep]) => (Math.abs(a) > 0.5 && Math.abs(a) < 1 ? (0.012 + 0.075 * deep) * (ski ? 0.6 : 1) : 0) });

  return {
    ...ribbon,
    /** Kentän lumi (snow.js): varjokartta, valon väri ja lumen väri. */
    setSnow(next_, color) {
      snow = next_;
      for (const name of Object.keys(uniforms)) uniforms[name].value = snow.uniforms[name].value;
      material.color.set(color);
    },
    /** marks: [{ x, z, half, alpha, ski, deep }], muuten kuten nauhalla (trackRibbon.js). */
    add: (marks, heightAt, up) => ribbon.add(marks.map((spot) => ({ ...spot, press: [spot.ski ? 1 : 0, spot.deep] })), heightAt, up),
  };
}
