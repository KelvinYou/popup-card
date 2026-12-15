import * as THREE from 'three';

// The look was tuned on three r128. Keep its behaviour where newer three changed it.
// Import this once, before any scene is built, from every entry that renders a card.

// Theme colours are authored as they should look on screen,
THREE.ColorManagement.enabled = false;
// and diffuse light from the environment map has no extra ×π (reflections stay as they are).
THREE.ShaderChunk.envmap_physical_pars_fragment = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
  'return PI * envMapColor.rgb * envMapIntensity;',
  'return envMapColor.rgb * envMapIntensity;',
);
