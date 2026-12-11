import * as THREE from 'three'

// Shared uniforms: the vertex snap grid follows the low-res render size.
export const ps1Uniforms = { uSnap: { value: new THREE.Vector2(320, 240) } }

/** Patch a built-in material so vertices snap to a coarse screen grid (PS1 "wobble"). */
export function ps1(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = ps1Uniforms.uSnap
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform vec2 uSnap;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        if (gl_Position.w > 0.0) {
          vec3 ndc = gl_Position.xyz / gl_Position.w;
          ndc.xy = floor(ndc.xy * uSnap + 0.5) / uSnap;
          gl_Position = vec4(ndc * gl_Position.w, gl_Position.w);
        }`,
      )
  }
  material.customProgramCacheKey = () => 'ps1'
  return material
}
