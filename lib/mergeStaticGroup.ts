import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface MergeStaticResult {
  before: number;
  after: number;
  mergedMeshes: THREE.Mesh[];
  dispose: () => void;
}

interface MergeBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  hasVertexColor: boolean;
  meshes: THREE.Mesh[];
}

const materialIds = new WeakMap<THREE.Material, number>();
let nextMaterialId = 1;

function getMaterialId(material: THREE.Material): number {
  let id = materialIds.get(material);
  if (id === undefined) {
    id = nextMaterialId++;
    materialIds.set(material, id);
  }
  return id;
}

function shouldSkipSubtree(obj: THREE.Object3D): boolean {
  if (!obj.visible) return true;
  if (obj.userData?.noMerge === true) return true;
  if (
    obj instanceof THREE.SkinnedMesh ||
    obj instanceof THREE.InstancedMesh ||
    obj instanceof THREE.Light ||
    obj instanceof THREE.Camera ||
    obj instanceof THREE.Line ||
    obj instanceof THREE.Points
  ) {
    return true;
  }
  return false;
}

function toFloat32Attribute(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  itemSize: 2 | 3
): THREE.Float32BufferAttribute {
  const count = attr.count;
  const out = new Float32Array(count * itemSize);

  for (let i = 0; i < count; i++) {
    const base = i * itemSize;
    out[base] = attr.getX(i);
    out[base + 1] = attr.getY(i);
    if (itemSize === 3) {
      out[base + 2] = attr.itemSize >= 3 ? attr.getZ(i) : 0;
    }
  }

  return new THREE.Float32BufferAttribute(out, itemSize);
}

function flipTriangleWinding(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return;
  const count = posAttr.count;

  for (const name of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(name);
    if (!(attr instanceof THREE.BufferAttribute)) continue;
    const itemSize = attr.itemSize;
    const arr = attr.array as Float32Array;

    for (let i = 0; i + 2 < count; i += 3) {
      const i1 = (i + 1) * itemSize;
      const i2 = (i + 2) * itemSize;
      for (let c = 0; c < itemSize; c++) {
        const tmp = arr[i1 + c];
        arr[i1 + c] = arr[i2 + c];
        arr[i2 + c] = tmp;
      }
    }

    attr.needsUpdate = true;
  }
}

export function mergeStaticHierarchy(root: THREE.Object3D): MergeStaticResult {
  const mergedMeshes: THREE.Mesh[] = [];
  const hiddenOriginals: THREE.Mesh[] = [];
  const buckets = new Map<string, MergeBucket>();

  if (!root.visible || root.userData?.noMerge === true) {
    return {
      before: 0,
      after: 0,
      mergedMeshes,
      dispose: () => {},
    };
  }

  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const relMat = new THREE.Matrix4();

  let before = 0;

  const walk = (obj: THREE.Object3D): void => {
    if (shouldSkipSubtree(obj)) return;

    if (
      obj instanceof THREE.Mesh &&
      !Array.isArray(obj.material) &&
      obj.material instanceof THREE.Material &&
      obj.geometry instanceof THREE.BufferGeometry &&
      Boolean(obj.geometry.getAttribute('position'))
    ) {
      before++;
      const hasVertexColor = Boolean(obj.geometry.getAttribute('color'));
      const matId = getMaterialId(obj.material);
      const key = `${matId}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${hasVertexColor ? 1 : 0}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: obj.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          hasVertexColor,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
    }

    for (let i = 0; i < obj.children.length; i++) {
      walk(obj.children[i]);
    }
  };

  // Start from root's children so root itself is never hidden (merged meshes attach to root).
  for (let i = 0; i < root.children.length; i++) {
    walk(root.children[i]);
  }

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const preparedGeoms: THREE.BufferGeometry[] = [];

    for (let i = 0; i < bucket.meshes.length; i++) {
      const mesh = bucket.meshes[i];
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();

      relMat.multiplyMatrices(rootInv, mesh.matrixWorld);
      g.applyMatrix4(relMat);

      const posAttr = g.getAttribute('position');
      const posCount = posAttr.count;
      const hadNormal = Boolean(g.getAttribute('normal'));

      const normalizedPos = toFloat32Attribute(posAttr, 3);
      const existingNormal = g.getAttribute('normal');
      const normalizedNormal = existingNormal ? toFloat32Attribute(existingNormal, 3) : null;
      const existingUv = g.getAttribute('uv');
      const normalizedUv = existingUv
        ? toFloat32Attribute(existingUv, 2)
        : new THREE.Float32BufferAttribute(new Float32Array(posCount * 2), 2);
      const existingColor = bucket.hasVertexColor ? g.getAttribute('color') : null;
      const normalizedColor = existingColor ? toFloat32Attribute(existingColor, 3) : null;

      // Strip every attribute except the normalized canonical set.
      for (const attrName of Object.keys(g.attributes)) {
        g.deleteAttribute(attrName);
      }

      g.setAttribute('position', normalizedPos);
      if (normalizedNormal) {
        g.setAttribute('normal', normalizedNormal);
      }
      g.setAttribute('uv', normalizedUv);
      if (bucket.hasVertexColor) {
        g.setAttribute(
          'color',
          normalizedColor ?? new THREE.Float32BufferAttribute(new Float32Array(posCount * 3), 3)
        );
      }

      // Flip triangle winding if negative scale mirrored this mesh so normals/faces stay outward.
      if (relMat.determinant() < 0) {
        flipTriangleWinding(g);
      }

      if (!hadNormal) {
        g.computeVertexNormals();
      }

      // Clear morph targets and groups so mergeGeometries never rejects mismatched metadata.
      g.morphAttributes = {};
      g.morphTargetsRelative = false;
      g.clearGroups();

      preparedGeoms.push(g);
    }

    const merged = mergeGeometries(preparedGeoms, false);

    for (let i = 0; i < preparedGeoms.length; i++) {
      preparedGeoms[i].dispose();
    }

    if (!merged) continue;

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.frustumCulled = true;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.updateMatrix();
    mergedMesh.userData.isMergedStatic = true;
    mergedMesh.userData.noMerge = true;

    root.add(mergedMesh);
    mergedMeshes.push(mergedMesh);

    // Hide originals instead of removing them so React Three Fiber reconciliation & StrictMode stay safe.
    for (let i = 0; i < bucket.meshes.length; i++) {
      const orig = bucket.meshes[i];
      orig.visible = false;
      hiddenOriginals.push(orig);
    }
  }

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < mergedMeshes.length; i++) {
      const mesh = mergedMeshes[i];
      if (mesh.parent) {
        mesh.parent.remove(mesh);
      }
      mesh.geometry.dispose();
    }

    for (let i = 0; i < hiddenOriginals.length; i++) {
      hiddenOriginals[i].visible = true;
    }
  };

  const after = before - hiddenOriginals.length + mergedMeshes.length;

  return {
    before,
    after,
    mergedMeshes,
    dispose,
  };
}
