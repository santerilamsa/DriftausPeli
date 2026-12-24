import * as THREE from 'three';
import { detailShare } from './detail.js';
import { TRAIL_TILE, createTrailRelief, createWindRelief } from './snowTextures.js';

/** Lumen varjostimen yhteiset osat: hanki, jäljet (rideTrail.js) ja puiden lumikuormat käyttävät samaa valoa. */
export const SNOW_LIGHT = /* glsl */ `
  uniform sampler2D snowShade;
  uniform vec3 snowShadeArea;
  uniform vec3 snowThrough;
  /** Auringon tai kuun varjo (0…1) maan pinnalla. */
  float snowShadow(vec2 at) {
    vec2 uv = (at - snowShadeArea.xy) * snowShadeArea.z;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
    return texture2D(snowShade, uv).r;
  }
  /** Lumen sisällä kulkenut valo: se pehmentää varjon rajan ja on sinistä, koska jää imee punaisen. */
  vec3 snowGlow(float facing, float shadow) {
    float wrap = smoothstep(-0.55, 0.5, facing) * (1.0 - 0.72 * max(facing, 0.0));
    return snowThrough * wrap * (1.0 - 0.8 * shadow);
  }
  /** Kiteiden välke: jokaisella ruudulla on yksi kide omassa asennossaan, ja se välähtää vain oikeasta kulmasta. */
  float snowGlint(vec2 at, float away, vec3 up, vec3 halfway) {
    float size = 0.016 * exp2(max(ceil(log2(away / 3.2)), 0.0));
    vec2 cell = floor(at / size);
    vec3 dice = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
    float speck = smoothstep(0.24, 0.04, length(fract(at / size) - 0.5 - (dice.xy - 0.5) * 0.5));
    vec3 facet = normalize(up + (dice.zxy * 2.0 - 1.0) * 0.62);
    return speck * pow(max(dot(facet, halfway), 0.0), 420.0);
  }
`;

/**
 * Tunturin lumi. Geometriassa on kärkikohtaiset tiedot: trail = [matka keskilinjasta, matka lähdöstä, jää 0…1] ja way = uran
 * oikealle osoittava suunta. Maastossa uran ulkopuolella trail.x on suuri.
 *
 * Pinta koostuu tuulen uurteista kolmessa koossa, tampatun uran harjanteista ja vanhoista jäljistä, kiteiden välkkeestä ja
 * lumen sisällä kulkevasta sinisestä valosta. shade on varjokartta (sunShade.js).
 */
export function createSnowMaterial(shade, { ground, sun, moon, fog }, day) {
  const [wind, groomed] = [createWindRelief(), createTrailRelief()];
  const light = sun ?? moon;
  const uniforms = {
    snowWind: { value: wind },
    snowTrail: { value: groomed },
    snowShade: { value: shade.map },
    snowShadeArea: { value: shade.area },
    snowThrough: { value: new THREE.Color(light.color).multiply(new THREE.Color(0.30, 0.52, 0.92)).multiplyScalar((sun?.light ?? 3) * (day ? 0.17 : 0.2)) },
    snowSky: { value: new THREE.Color(fog).multiplyScalar(day ? 1.1 : 1.6) },
    snowSparkle: { value: day ? 9 : 2.6 },
    snowDetail: { value: 1 },
  };
  const material = new THREE.MeshLambertMaterial({ color: ground.color });
  Object.assign(material.userData, { ground: true, dim: 0.34 }); // hanki heijastaa enemmän kuin asfaltti
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 trail;\nattribute vec2 way;\nvarying vec3 vSnow;\nvarying vec3 vTrail;\nvarying vec2 vWay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = position;\nvTrail = trail;\nvWay = way;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D snowWind;
        uniform sampler2D snowTrail;
        uniform vec3 snowSky;
        uniform float snowSparkle;
        uniform float snowDetail;
        varying vec3 vSnow;
        varying vec3 vTrail;
        varying vec2 vWay;
        ${SNOW_LIGHT}
      `)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float snowAway = length(vViewPosition);
        vec2 snowAt = vSnow.xz;
        vec2 slope = vec2(0.0);
        float hollow = 0.0;
        float packed = 0.0;
        float bare = 0.0;
        {
          // Tuulen uurteet: suuret kinokset, niiden päällä harjanteet ja lähellä pinnan rosoisuus
          vec2 turned = vec2(0.86 * snowAt.x + 0.51 * snowAt.y, -0.51 * snowAt.x + 0.86 * snowAt.y);
          vec4 broad = texture2D(snowWind, turned * 0.031);
          vec4 ridges = texture2D(snowWind, turned * 0.113 + 0.37);
          float fineShare = snowDetail * smoothstep(34.0, 6.0, snowAway);
          vec4 fine = fineShare > 0.0 ? texture2D(snowWind, turned.yx * 0.71) : vec4(0.5);
          vec2 windy = (broad.xy - 0.5) * 0.85 + (ridges.xy - 0.5) * 1.05;
          hollow = 0.62 * (broad.z - 0.45) + 0.7 * (ridges.z - 0.45);
          float side = abs(vTrail.x);
          packed = 1.0 - smoothstep(4.7, 5.9, side + 1.3 * (broad.w - 0.5) + 1.1 * (ridges.z - 0.45));
          windy *= 1.0 - 0.88 * packed;
          windy += (fine.xy - 0.5) * 0.36 * fineShare * (1.0 - 0.6 * packed);
          slope = vec2(0.86 * windy.x - 0.51 * windy.y, 0.51 * windy.x + 0.86 * windy.y);
          hollow *= 1.0 - 0.85 * packed;
          if (packed > 0.0) {
            vec4 pressed = texture2D(snowTrail, vec2(vTrail.x / ${TRAIL_TILE.width.toFixed(1)} + 0.5, vTrail.y / ${TRAIL_TILE.length.toFixed(1)}));
            vec2 across = (pressed.xy - 0.5) * vec2(1.25, 0.85) * packed;
            slope += vWay * across.x + vec2(vWay.y, -vWay.x) * across.y;
            hollow += packed * (pressed.z - 0.55) * 1.5;
          }
          if (vTrail.z > 0.0) bare = vTrail.z * smoothstep(0.80, 0.56, 0.55 * broad.w + 0.75 * ridges.z + 0.06 * packed);
        }
        slope *= 1.0 - 0.9 * bare;
        // Painanteet ovat hieman tummempia ja sinisempiä kuin harjat.
        diffuseColor.rgb *= mix(vec3(0.76, 0.85, 0.97), vec3(1.0), clamp(0.72 + 1.5 * hollow, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.22, 0.29) * (0.7 + 0.8 * texture2D(snowWind, snowAt * 0.09).w), 0.86 * bare);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        vec3 snowUp = inverseTransformDirection(normal, viewMatrix);
        snowUp = normalize(snowUp - vec3(slope.x, 0.0, slope.y));
        normal = normalize((viewMatrix * vec4(snowUp, 0.0)).xyz);
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        float snowDark = snowShadow(snowAt);
        reflectedLight.directDiffuse *= 1.0 - snowDark;
        reflectedLight.directDiffuse += snowGlow(dot(normal, directionalLights[0].direction), snowDark) * diffuseColor.rgb * (1.0 - bare);
        #include <lights_fragment_end>
      `)
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 toEye = normalize(vViewPosition);
          vec3 toSun = directionalLights[0].direction;
          float open = 1.0 - snowDark;
          if (snowDetail > 0.6 && snowAway < 46.0) {
            // Kide peilaa auringon tai kuun, tai yöllä ajovalon takaisin kuljettajalle.
            float glint = snowGlint(snowAt, snowAway, snowUp, inverseTransformDirection(normalize(toEye + toSun), viewMatrix)) * open;
            outgoingLight += directionalLights[0].color * glint * snowSparkle * (1.0 - bare) * smoothstep(46.0, 18.0, snowAway);
          }
          // Matala valo kiiltää tampatun pinnan yli, ja jää peilaa taivaan.
          float gleam = pow(max(dot(reflect(-toEye, normal), toSun), 0.0), mix(9.0, 90.0, bare));
          outgoingLight += directionalLights[0].color * gleam * open * mix(0.035 + 0.03 * packed, 0.5, bare);
          float skim = pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 4.0);
          outgoingLight += snowSky * bare * (0.10 + 0.9 * skim);
        }
        #include <opaque_fragment>
      `);
  };
  material.customProgramCacheKey = () => 'fell-snow';
  return {
    material,
    uniforms,
    /** Kevyt-asetus jättää pois hienoimman pinnan ja välkkeen. */
    update() {
      uniforms.snowDetail.value = Math.min(detailShare(), 1);
    },
    dispose() {
      wind.dispose();
      groomed.dispose();
    },
  };
}

/** Pehmeä lumi esineiden päällä: puiden kuormat, katot ja kinokset. Kärkiväri kertoo, kuinka syvällä varjossa kohta on. */
export function createLoadMaterial(uniforms, color) {
  const material = new THREE.MeshLambertMaterial({ color, vertexColors: true });
  material.userData.dim = 0.5;
  const { snowThrough } = uniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.snowThrough = snowThrough;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 snowThrough;')
      .replace('#include <lights_fragment_end>', /* glsl */ `
        reflectedLight.directDiffuse += snowThrough * smoothstep(-0.8, 0.6, dot(normal, directionalLights[0].direction)) * diffuseColor.rgb * 0.9;
        #include <lights_fragment_end>
      `);
  };
  material.customProgramCacheKey = () => 'snow-load';
  return material;
}
