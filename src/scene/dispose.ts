import * as THREE from 'three';

function disposeMaterial(m: THREE.Material) {
  for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
  const uniforms = (m as THREE.ShaderMaterial).uniforms;
  if (uniforms) for (const u of Object.values(uniforms)) if (u.value && (u.value as THREE.Texture).isTexture) (u.value as THREE.Texture).dispose();
  m.dispose();
}

/** Free every geometry, material and texture under `scene`, plus its environment map. */
export function disposeScene(scene: THREE.Scene) {
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    mesh.geometry?.dispose();
    const mat = mesh.material;
    if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) disposeMaterial(m);
    (o as THREE.SpotLight).shadow?.map?.dispose();
  });
  scene.environment?.dispose();
}
