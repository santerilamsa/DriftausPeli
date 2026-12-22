import * as THREE from 'three';

/** Elokuvamainen sävytys: hillityt värit, viileät varjot ja hieman lämpimät huippuvalot. */
export function installToneMapping(renderer) {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
      vec3 film = ACESFilmicToneMapping(color * 1.12);
      float luma = dot(film, vec3(0.2126, 0.7152, 0.0722));
      film = mix(vec3(luma), film, 0.86);
      return clamp(film * mix(vec3(0.97, 1.0, 1.03), vec3(1.03, 1.0, 0.95), smoothstep(0.0, 0.5, luma)), 0.0, 1.0);
    }`,
  );
  renderer.toneMapping = THREE.CustomToneMapping;
}
