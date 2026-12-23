import * as THREE from 'three';
import { INTERACTION_CONFIG, type FurnitureType } from '../config/economyConfig';

export interface RaycastTarget {
  type: 'wool' | 'sheep' | 'shop' | 'build-shop' | 'furniture' | 'placement-surface';
  woolId?: string;
  sheepId?: string;
  furnitureId?: string;
  furnitureType?: FurnitureType;
  interactLabel?: string;
  hitPoint?: THREE.Vector3;
  distance: number;
}

/**
 * 準星中心 Raycast 偵測器：支援雙店鋪、羊毛球、羊隻、家具以及建造模式的自由地表/室內地板射線。
 */
export class RaycastInteractor {
  private readonly raycaster = new THREE.Raycaster();
  private readonly centerNdc = new THREE.Vector2(0, 0);
  private readonly camera: THREE.PerspectiveCamera;
  private readonly candidates: THREE.Object3D[] = [];

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.raycaster.near = 0.2;
    this.raycaster.far = INTERACTION_CONFIG.raycastDistance;
  }

  detect(
    woolInteractables: THREE.Object3D[],
    sheepInteractables: THREE.Object3D[],
    ranchShopInteractables: THREE.Object3D[],
    buildShopInteractables: THREE.Object3D[],
    furnitureInteractables: THREE.Object3D[],
    placementSurfaces: THREE.Object3D[],
    buildModeActive: boolean,
  ): RaycastTarget | null {
    this.candidates.length = 0;

    if (buildModeActive) {
      this.raycaster.far = INTERACTION_CONFIG.placementDistance;
      for (let i = 0; i < placementSurfaces.length; i++) {
        this.candidates.push(placementSurfaces[i]);
      }
      if (this.candidates.length === 0) return null;
      this.raycaster.setFromCamera(this.centerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.candidates, false);
      if (hits.length === 0) return null;
      return {
        type: 'placement-surface',
        hitPoint: hits[0].point.clone(),
        distance: hits[0].distance,
      };
    }

    this.raycaster.far = INTERACTION_CONFIG.raycastDistance;
    for (let i = 0; i < woolInteractables.length; i++) this.candidates.push(woolInteractables[i]);
    for (let i = 0; i < sheepInteractables.length; i++) this.candidates.push(sheepInteractables[i]);
    for (let i = 0; i < ranchShopInteractables.length; i++) this.candidates.push(ranchShopInteractables[i]);
    for (let i = 0; i < buildShopInteractables.length; i++) this.candidates.push(buildShopInteractables[i]);
    for (let i = 0; i < furnitureInteractables.length; i++) this.candidates.push(furnitureInteractables[i]);
    if (this.candidates.length === 0) return null;

    this.raycaster.setFromCamera(this.centerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.candidates, false);
    if (hits.length === 0) return null;

    const first = hits[0];
    const data = first.object.userData as {
      interactType?: string;
      woolId?: string;
      sheepId?: string;
      furnitureId?: string;
      furnitureType?: FurnitureType;
      interactLabel?: string;
    };

    if (data.interactType === INTERACTION_CONFIG.woolTag && data.woolId) {
      return {
        type: 'wool',
        woolId: data.woolId,
        interactLabel: data.interactLabel,
        distance: first.distance,
      };
    }
    if (data.interactType === INTERACTION_CONFIG.sheepTag && data.sheepId) {
      return { type: 'sheep', sheepId: data.sheepId, distance: first.distance };
    }
    if (data.interactType === INTERACTION_CONFIG.ranchShopTag) {
      return { type: 'shop', distance: first.distance };
    }
    if (data.interactType === INTERACTION_CONFIG.buildShopTag) {
      return { type: 'build-shop', distance: first.distance };
    }
    if (data.interactType === INTERACTION_CONFIG.furnitureTag && data.furnitureId) {
      return {
        type: 'furniture',
        furnitureId: data.furnitureId,
        furnitureType: data.furnitureType,
        distance: first.distance,
      };
    }

    return null;
  }
}
