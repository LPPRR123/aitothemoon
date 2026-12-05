// Planar reflection for the wet floor: the scene is rendered once more from a camera mirrored under y = 0,
// then the floor material samples that image, blurrier where the stone is dry and sharp in the puddles.
import * as THREE from 'three';

export class FloorReflection {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.rt = new THREE.WebGLRenderTarget(512, 288, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    this.cam = new THREE.PerspectiveCamera();
    this.matrix = new THREE.Matrix4();
    this.hide = [];
    this.enabled = true;
    this._plane = new THREE.Plane(); this._clip = new THREE.Vector4(); this._q = new THREE.Vector4();
    this._pos = new THREE.Vector3(); this._tgt = new THREE.Vector3(); this._up = new THREE.Vector3(); this._rot = new THREE.Matrix4();
    this._n = new THREE.Vector3(0, 1, 0);
  }
  setSize(w, h) { this.rt.setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h))); }
  render(camera) {
    if (!this.enabled) return;
    const v = this.cam, { _pos: pos, _tgt: tgt, _up: up, _rot: rot } = this;
    camera.getWorldPosition(pos);
    rot.extractRotation(camera.matrixWorld);
    tgt.set(0, 0, -1).applyMatrix4(rot).add(pos); tgt.y = -tgt.y;
    up.set(0, 1, 0).applyMatrix4(rot); up.y = -up.y;
    v.position.set(pos.x, -pos.y, pos.z);
    v.up.copy(up); v.lookAt(tgt);
    v.near = camera.near; v.far = camera.far;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);
    v.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);

    // oblique near plane so nothing below the floor leaks into the mirror image
    this._plane.setFromNormalAndCoplanarPoint(this._n, new THREE.Vector3(0, 0.004, 0)).applyMatrix4(v.matrixWorldInverse);
    const cp = this._clip.set(this._plane.normal.x, this._plane.normal.y, this._plane.normal.z, this._plane.constant);
    const pm = v.projectionMatrix, q = this._q;
    q.x = (Math.sign(cp.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(cp.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1; q.w = (1 + pm.elements[10]) / pm.elements[14];
    cp.multiplyScalar(2 / cp.dot(q));
    pm.elements[2] = cp.x; pm.elements[6] = cp.y; pm.elements[10] = cp.z + 1; pm.elements[14] = cp.w;

    const r = this.renderer, prevRT = r.getRenderTarget(), prevAuto = r.shadowMap.autoUpdate;
    for (const o of this.hide) o.visible = false;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, v);
    r.setRenderTarget(prevRT);
    r.shadowMap.autoUpdate = prevAuto;
    for (const o of this.hide) o.visible = true;
  }
}

export function createFloorMaterial(set, mask, reflection, room) {
  const mat = new THREE.MeshStandardMaterial({ map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, roughness: 1, metalness: 0, envMapIntensity: 0.25 });
  mat.normalScale.set(0.6, 0.6);
  const u = {
    uRefl: { value: reflection.rt.texture }, uReflMatrix: { value: reflection.matrix }, uMask: { value: mask },
    uReflK: { value: 1 }, uRoom: { value: new THREE.Vector2(room.W, room.D) },
  };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uReflMatrix; uniform vec2 uRoom; varying vec4 vRefl; varying vec2 vMaskUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wpos = modelMatrix * vec4(transformed, 1.0);
        vRefl = uReflMatrix * wpos;
        vMaskUv = vec2(wpos.x / uRoom.x + 0.5, 0.5 - wpos.z / uRoom.y);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uRefl, uMask; uniform float uReflK; varying vec4 vRefl; varying vec2 vMaskUv;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec4 fmask = texture2D(uMask, vMaskUv);
        float wet = fmask.r;
        float dryRough = roughnessFactor;
        float reflRough = mix(dryRough, 0.05, wet * (1.0 - smoothstep(0.7, 0.9, dryRough)));
        roughnessFactor = max(mix(dryRough, 0.3, wet), 0.3); // analytic lights get a broad lobe; the mirror image carries the sharp one`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(1.0, 0.55, texture2D(uMask, vMaskUv).r);`)
      .replace('#include <opaque_fragment>', `
        {
          float occ = fmask.g;
          outgoingLight *= mix(0.35, 1.0, occ);
          vec3 tn = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
          vec2 ruv = vRefl.xy / vRefl.w + tn.xy * mix(0.02, 0.006, wet);
          float lod = clamp(reflRough * 9.0, 0.0, 5.5);
          vec3 refl = textureLod(uRefl, ruv, lod).rgb;
          refl += textureLod(uRefl, ruv + vec2(0.0, 0.012) * (0.3 + reflRough * 3.0), lod + 0.7).rgb;
          refl *= 0.5;
          float ndv = saturate(dot(normal, normalize(vViewPosition)));
          float fres = 0.05 + 0.95 * pow(1.0 - ndv, 4.2);
          float gloss = 1.0 - smoothstep(0.5, 0.95, dryRough);
          outgoingLight += refl * fres * gloss * uReflK * mix(0.5, 1.0, wet) * mix(0.6, 1.0, occ);
        }
        #include <opaque_fragment>`);
  };
  return mat;
}
