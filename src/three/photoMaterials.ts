// For a photograph only: the scene's materials swapped for physically based ones (renderLook.ts) while
// the picture is taken, then put back exactly. Paint takes its sheen's clear layer, stain grade its
// topcoat, each part's grain a little shift and turn of its own, hardware real metal, window glass real
// glass. The live 3D view never changes.
import * as THREE from 'three';
import { glassLook, grainVariation, metalLook, paintLook, stainLook, type GlassKind, type Topcoat } from '../model/renderLook';

export interface PhotoLooks { paintSheen?: string; stainGrade: boolean; topcoat?: Topcoat; hardware?: string; glass?: GlassKind }

const PAINTABLE = new Set(['faceframe', 'door', 'toeSkin', 'MDF', 'solidWood']);

/** Swap in photo materials; returns what puts the scene back. */
export function upgradeForPhoto(scene: THREE.Scene, looks: PhotoLooks): () => void {
  const swapped: { mesh: THREE.Mesh; was: THREE.Material | THREE.Material[]; made: THREE.Material; tex?: THREE.Texture }[] = [];
  const metal = metalLook(looks.hardware, 'photo');
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (!m.isMeshStandardMaterial || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return;
    const role = mesh.name.startsWith('cjc-m:') ? mesh.name.slice(6) : '';
    let p: THREE.MeshPhysicalMaterial | null = null;
    let tex: THREE.Texture | undefined;
    if (role === 'hardware' || (!role && m.metalness >= 0.3 && !m.transparent)) {
      p = new THREE.MeshPhysicalMaterial({ color: metal.color, metalness: metal.metalness, roughness: metal.roughness });
    } else if (!role && m.transparent && m.opacity < 0.8) {
      // Window and door glass
      const g = glassLook(looks.glass);
      p = new THREE.MeshPhysicalMaterial({ color: g.color, metalness: g.metalness, roughness: g.roughness, transmission: g.transmission, ior: g.ior, thickness: g.thickness, transparent: g.transmission > 0 });
    } else if (PAINTABLE.has(role) || role === 'box' || role === 'drawerBox') {
      const look = role === 'box' || role === 'drawerBox' ? stainLook('matte') : looks.stainGrade || m.map ? stainLook(looks.topcoat) : paintLook(looks.paintSheen);
      p = new THREE.MeshPhysicalMaterial({ color: m.color.clone(), map: m.map, roughness: look.roughness, metalness: 0, clearcoat: look.clearcoat, clearcoatRoughness: look.clearcoatRoughness, sheen: look.sheen ?? 0, specularIntensity: look.specularIntensity ?? 0.5 });
      // Each part's grain cut from its own place in the board
      if (m.map) {
        const v = grainVariation(`${mesh.uuid}`);
        tex = m.map.clone();
        tex.offset.set(v.offsetU, v.offsetV);
        tex.rotation = v.rotate;
        tex.needsUpdate = true;
        p.map = tex;
        p.color.multiplyScalar(v.tint);
      }
    } else if (role === 'counter') {
      p = new THREE.MeshPhysicalMaterial({ color: m.color.clone(), map: m.map, roughness: m.roughness, metalness: 0, clearcoat: m.roughness < 0.3 ? 0.6 : 0.1, clearcoatRoughness: m.roughness < 0.3 ? 0.05 : 0.4 });
    }
    if (!p) return;
    p.side = m.side; p.polygonOffset = m.polygonOffset; p.polygonOffsetFactor = m.polygonOffsetFactor; p.polygonOffsetUnits = m.polygonOffsetUnits;
    p.emissive.copy(m.emissive); p.emissiveIntensity = m.emissiveIntensity;
    swapped.push({ mesh, was: mesh.material, made: p, tex });
    mesh.material = p;
  });
  return () => {
    for (const s of swapped) { s.mesh.material = s.was; s.made.dispose(); s.tex?.dispose(); }
  };
}
