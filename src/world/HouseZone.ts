import * as THREE from 'three';
import {
  BUYABLE_FURNITURE_TYPES,
  ECONOMY_CONFIG,
  INTERACTION_CONFIG,
  WORLD_CONFIG,
  type BuyableFurnitureType,
  type FurnitureType,
  type PlacedFurnitureItem,
  type SheepVariant,
  type WoolInventory,
} from '../config/economyConfig';
import {
  getHouseTierConfig,
  type HouseTierConfig,
} from '../config/houseTiers';
import type { BoxCollider } from './SceneManager';

export interface PlaceResult {
  ok: boolean;
  reason?: string;
  item?: PlacedFurnitureItem;
}

export interface PlacementCheck {
  valid: boolean;
  reason?: string;
}

const ROT_STEP_RAD = Math.PI / 4;
const PLAYER_SAFETY_RADIUS = 0.46;

/**
 * 自由擺放家具與牧場自動化裝置系統：
 * - 真實家具半透明幽靈預覽（綠=可放 / 紅=碰撞重疊）
 * - 回転後水平 AABB 碰撞箱防重疊
 * - 機能飼料槽（可補滿最多 5 份，自動餵飽附近飢餓羊群）
 * - 羊毛集中籃（自動吸入附近掉落羊毛球，視覺堆積並可一鍵收取）
 */
export class HouseZone {
  readonly furnitureInteractables: THREE.Object3D[] = [];

  private readonly scene: THREE.Scene;
  private readonly staticColliders: BoxCollider[];
  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly isSoftwareGl: boolean;

  private readonly group = new THREE.Group();
  private readonly placedGroup = new THREE.Group();
  private readonly placedMeshes = new Map<string, THREE.Group>();
  private readonly placedHitMeshes = new Map<string, THREE.Mesh>();
  private readonly troughGrainMeshes = new Map<string, THREE.Group>();
  private readonly basketWoolGroups = new Map<string, THREE.Group>();
  private readonly troughCharges = new Map<string, number>();
  private readonly basketWool = new Map<string, WoolInventory>();

  private readonly lampLights: THREE.PointLight[] = [];
  private readonly placedItems: PlacedFurnitureItem[] = [];
  private readonly placedColliders: BoxCollider[] = [];

  private readonly centerX: number;
  private readonly centerZ: number;
  private readonly houseFloorY: number;

  private tierConfig: HouseTierConfig;
  private gridMesh: THREE.Mesh;
  private gridTexture: THREE.CanvasTexture | null = null;

  // 真實家具半透明幽靈預覽
  private readonly previewRoot = new THREE.Group();
  private readonly previewModels = new Map<BuyableFurnitureType, THREE.Group>();
  private readonly previewRing: THREE.Mesh;
  private readonly previewArrow: THREE.Mesh;
  private readonly ghostValidMat: THREE.MeshStandardMaterial;
  private readonly ghostInvalidMat: THREE.MeshStandardMaterial;
  private readonly ghostRingMat: THREE.MeshBasicMaterial;
  private activePreviewType: BuyableFurnitureType | null = null;

  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  // 共用材質
  private readonly crateMat: THREE.MeshStandardMaterial;
  private readonly crateTrimMat: THREE.MeshStandardMaterial;
  private readonly hayMat: THREE.MeshStandardMaterial;
  private readonly ropeMat: THREE.MeshStandardMaterial;
  private readonly lampBaseMat: THREE.MeshStandardMaterial;
  private readonly lampShadeMat: THREE.MeshStandardMaterial;
  private readonly chairWoodMat: THREE.MeshStandardMaterial;
  private readonly tableTopMat: THREE.MeshStandardMaterial;
  private readonly fenceWoodMat: THREE.MeshStandardMaterial;
  private readonly grainMat: THREE.MeshStandardMaterial;
  private readonly wickerMat: THREE.MeshStandardMaterial;
  private readonly wickerDarkMat: THREE.MeshStandardMaterial;
  private readonly woolWhiteMat: THREE.MeshStandardMaterial;
  private readonly woolGoldMat: THREE.MeshStandardMaterial;
  private readonly woolPinkMat: THREE.MeshStandardMaterial;
  private readonly foliageMat: THREE.MeshStandardMaterial;
  private readonly flowerYellowMat: THREE.MeshStandardMaterial;
  private readonly flowerWhiteMat: THREE.MeshStandardMaterial;
  private readonly flowerCenterMat: THREE.MeshStandardMaterial;
  private readonly soilMat: THREE.MeshStandardMaterial;
  private readonly bedSheetMat: THREE.MeshStandardMaterial;
  private readonly bedBlanketMat: THREE.MeshStandardMaterial;
  private readonly hitMat: THREE.MeshBasicMaterial;

  private seq = 1;

  constructor(
    scene: THREE.Scene,
    initialTier: number,
    staticColliders: BoxCollider[],
    getGroundHeight: (x: number, z: number) => number,
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.staticColliders = staticColliders;
    this.getGroundHeight = getGroundHeight;
    this.isSoftwareGl = isSoftwareGl;

    const h = WORLD_CONFIG.house;
    this.centerX = h.centerX;
    this.centerZ = h.centerZ;
    this.houseFloorY = h.floorElevation + 0.035;
    this.tierConfig = getHouseTierConfig(initialTier);

    this.group.add(this.placedGroup);
    this.scene.add(this.group);

    // 屋內參考格線（隨階級擴建動態縮放）
    const gridGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    const gridMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.gridMesh = new THREE.Mesh(gridGeo, gridMat);
    this.gridMesh.rotation.x = -Math.PI / 2;
    this.gridMesh.position.set(this.centerX, this.houseFloorY + 0.008, this.centerZ);
    this.group.add(this.gridMesh);

    // 材質庫
    this.crateMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xbd884d, roughness: 0.82 }));
    this.crateTrimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6a4420, roughness: 0.8 }));
    this.hayMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xdeb74c, roughness: 0.95 }));
    this.ropeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x9b6b33, roughness: 0.92 }));
    this.chairWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xa47443, roughness: 0.76 }));
    this.tableTopMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xb7844d, roughness: 0.72 }));
    this.fenceWoodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc2935c, roughness: 0.84 }));
    this.grainMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe6be53, roughness: 0.9 }));
    this.wickerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xb98952, roughness: 0.9 }));
    this.wickerDarkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7c5328, roughness: 0.88 }));
    this.woolWhiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfbf6ea, roughness: 0.94 }));
    this.woolGoldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf5cf68, roughness: 0.86 }));
    this.woolPinkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf4b6c8, roughness: 0.86 }));
    this.soilMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4f3a27, roughness: 0.96 }));
    this.foliageMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4d843c, roughness: 0.88 }));
    this.flowerYellowMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.72 }));
    this.flowerWhiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfaf6eb, roughness: 0.78 }));
    this.flowerCenterMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3618, roughness: 0.85 }));
    this.lampBaseMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3d352e, roughness: 0.36, metalness: 0.78 }));
    this.lampShadeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff0c9,
        emissive: 0xffba5c,
        emissiveIntensity: 1.25,
        roughness: 0.38,
      }),
    );
    this.bedSheetMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfbf4e4, roughness: 0.9 }));
    this.bedBlanketMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c8559, roughness: 0.92 }));
    this.hitMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));

    // 半透明幽靈預覽共用材質
    this.ghostValidMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x62f096,
        emissive: 0x1c7a42,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    this.ghostInvalidMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf0655d,
        emissive: 0x87231e,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    this.ghostRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x62f096,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );

    // 底部佔地框 + 前方朝向箭頭
    this.previewRing = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1, 1)),
      this.ghostRingMat,
    );
    this.previewRing.rotation.x = -Math.PI / 2;
    this.previewRing.position.y = 0.02;
    this.previewRoot.add(this.previewRing);

    const arrowMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffeb85, transparent: true, opacity: 0.96 }),
    );
    this.previewArrow = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.16, 0.32, 4)),
      arrowMat,
    );
    this.previewArrow.rotation.x = Math.PI / 2;
    this.previewRoot.add(this.previewArrow);

    // 預先建立所有 10 種家具的真實半透明預覽模型
    for (const type of BUYABLE_FURNITURE_TYPES) {
      const ghost = this.buildFurnitureVisual(type, true);
      ghost.visible = false;
      this.previewRoot.add(ghost);
      this.previewModels.set(type, ghost);
    }

    this.previewRoot.visible = false;
    this.group.add(this.previewRoot);

    this.rebuildGridTexture();
  }

  getCurrentTier(): HouseTierConfig {
    return this.tierConfig;
  }

  getPlacedCount(): number {
    return this.placedItems.length;
  }

  getPlacedColliders(): BoxCollider[] {
    return this.placedColliders;
  }

  getPlacedItemById(id: string): PlacedFurnitureItem | null {
    const found = this.placedItems.find((item) => item.id === id);
    return found ? { ...found } : null;
  }

  /** 飼料槽狀態與補料／消耗介面 */
  getTroughCharge(id: string): number {
    return this.troughCharges.get(id) ?? 0;
  }

  refillTrough(id: string, playerFeed: number): number {
    const current = this.troughCharges.get(id) ?? 0;
    const room = ECONOMY_CONFIG.troughMaxCharges - current;
    if (room <= 0 || playerFeed <= 0) return 0;
    const added = Math.min(room, playerFeed);
    this.troughCharges.set(id, current + added);
    this.updateTroughVisual(id);
    return added;
  }

  consumeTroughCharge(id: string): boolean {
    const current = this.troughCharges.get(id) ?? 0;
    if (current <= 0) return false;
    this.troughCharges.set(id, current - 1);
    this.updateTroughVisual(id);
    return true;
  }

  getPlacedTroughs(): { id: string; x: number; z: number; charges: number }[] {
    const out: { id: string; x: number; z: number; charges: number }[] = [];
    for (const item of this.placedItems) {
      if (item.type === 'trough') {
        out.push({ id: item.id, x: item.x, z: item.z, charges: this.troughCharges.get(item.id) ?? 0 });
      }
    }
    return out;
  }

  /** 羊毛集中籃狀態與自動收集／一鍵領取介面 */
  getBasketWoolTotal(id: string): number {
    const inv = this.basketWool.get(id);
    return inv ? inv.white + inv.golden + inv.pink : 0;
  }

  addWoolToBasket(id: string, variant: SheepVariant): void {
    let inv = this.basketWool.get(id);
    if (!inv) {
      inv = { white: 0, golden: 0, pink: 0 };
      this.basketWool.set(id, inv);
    }
    inv[variant] += 1;
    this.updateBasketVisual(id);
  }

  takeAllBasketWool(id: string): WoolInventory {
    const inv = this.basketWool.get(id);
    if (!inv) return { white: 0, golden: 0, pink: 0 };
    const copy = { ...inv };
    inv.white = 0;
    inv.golden = 0;
    inv.pink = 0;
    this.updateBasketVisual(id);
    return copy;
  }

  getPlacedBaskets(): { id: string; x: number; z: number; total: number }[] {
    const out: { id: string; x: number; z: number; total: number }[] = [];
    for (const item of this.placedItems) {
      if (item.type === 'woolbasket') {
        out.push({ id: item.id, x: item.x, z: item.z, total: this.getBasketWoolTotal(item.id) });
      }
    }
    return out;
  }

  isInsideHouse(x: number, z: number): boolean {
    return (
      Math.abs(x - this.centerX) <= this.tierConfig.houseWidth / 2 - 0.2 &&
      Math.abs(z - this.centerZ) <= this.tierConfig.houseDepth / 2 - 0.2
    );
  }

  setTier(tier: number): void {
    this.tierConfig = getHouseTierConfig(tier);
    this.rebuildGridTexture();
  }

  setNightLightBoost(nightFactor: number): void {
    const clamped = Math.min(1, Math.max(0, nightFactor));
    this.lampShadeMat.emissiveIntensity = 0.72 + clamped * 1.55;
    for (const light of this.lampLights) {
      const base = light.userData.isPostLamp ? 5.2 : 2.8;
      const boost = light.userData.isPostLamp ? 10.5 : 6.8;
      light.intensity = base + clamped * boost;
    }
  }

  setBuildModeActive(active: boolean): void {
    const mat = this.gridMesh.material as THREE.MeshBasicMaterial;
    mat.opacity = active ? 0.56 : 0.14;
    if (!active) {
      this.previewRoot.visible = false;
    }
  }

  loadPlacedItems(items: PlacedFurnitureItem[]): void {
    this.clearPlacedFurniture();
    for (const item of items) {
      const normalized: PlacedFurnitureItem = {
        id: item.id,
        type: item.type,
        x: item.x,
        z: item.z,
        rotSteps: ((item.rotSteps % 8) + 8) % 8,
      };
      this.createFurnitureMesh(normalized);
      this.placedItems.push(normalized);
    }
    this.rebuildPlacedColliders();
    this.seq = this.placedItems.length + 1;
  }

  clearPlacedFurniture(): void {
    for (const mesh of this.placedMeshes.values()) {
      this.placedGroup.remove(mesh);
    }
    this.placedMeshes.clear();
    this.placedHitMeshes.clear();
    this.troughGrainMeshes.clear();
    this.basketWoolGroups.clear();
    this.troughCharges.clear();
    this.basketWool.clear();
    this.furnitureInteractables.length = 0;
    this.lampLights.length = 0;
    this.placedItems.length = 0;
    this.placedColliders.length = 0;
    this.previewRoot.visible = false;
  }

  getFootprintBox(
    type: FurnitureType,
    x: number,
    z: number,
    rotSteps: number,
  ): BoxCollider {
    const cfg = ECONOMY_CONFIG.furniture[type];
    const theta = (((rotSteps % 8) + 8) % 8) * ROT_STEP_RAD;
    const c = Math.abs(Math.cos(theta));
    const s = Math.abs(Math.sin(theta));
    const effHalfW = c * cfg.halfW + s * cfg.halfD;
    const effHalfD = s * cfg.halfW + c * cfg.halfD;
    const minY = this.getSurfaceY(x, z);
    return {
      minX: x - effHalfW,
      maxX: x + effHalfW,
      minY,
      maxY: minY + cfg.height,
      minZ: z - effHalfD,
      maxZ: z + effHalfD,
    };
  }

  canPlaceAt(
    type: FurnitureType,
    x: number,
    z: number,
    rotSteps: number,
    playerPos?: THREE.Vector3,
    ignoreId?: string,
  ): PlacementCheck {
    const maxR = WORLD_CONFIG.walkableRadius - 1.2;
    if (x * x + z * z > maxR * maxR) {
      return { valid: false, reason: '超出農場可建造邊界' };
    }

    const box = this.getFootprintBox(type, x, z, rotSteps);

    for (let i = 0; i < this.staticColliders.length; i++) {
      const c = this.staticColliders[i];
      if (this.boxesOverlap(box, c, 0.02, 0.08)) {
        return { valid: false, reason: '與牆體、圍欄或店鋪位置重疊' };
      }
    }

    for (let i = 0; i < this.placedItems.length; i++) {
      const other = this.placedItems[i];
      if (ignoreId && other.id === ignoreId) continue;
      const otherBox = this.getFootprintBox(other.type, other.x, other.z, other.rotSteps);
      if (this.boxesOverlap(box, otherBox, 0.02, 0.02)) {
        return { valid: false, reason: '與其他家具碰撞箱重疊' };
      }
    }

    const cfg = ECONOMY_CONFIG.furniture[type];
    if (playerPos && cfg.solidToPlayer) {
      const pBox: BoxCollider = {
        minX: playerPos.x - PLAYER_SAFETY_RADIUS,
        maxX: playerPos.x + PLAYER_SAFETY_RADIUS,
        minY: playerPos.y - 1.54,
        maxY: playerPos.y + 0.18,
        minZ: playerPos.z - PLAYER_SAFETY_RADIUS,
        maxZ: playerPos.z + PLAYER_SAFETY_RADIUS,
      };
      if (this.boxesOverlap(box, pBox, 0.0, 0.05)) {
        return { valid: false, reason: '距離太近，請稍微退後再擺放' };
      }
    }

    return { valid: true };
  }

  updatePreview(
    point: THREE.Vector3 | null,
    type: BuyableFurnitureType | null,
    rotSteps: number,
    playerPos?: THREE.Vector3,
  ): PlacementCheck {
    if (!point || !type) {
      this.previewRoot.visible = false;
      return { valid: false };
    }

    const cfg = ECONOMY_CONFIG.furniture[type];
    const groundY = this.getSurfaceY(point.x, point.z);
    const check = this.canPlaceAt(type, point.x, point.z, rotSteps, playerPos);

    if (this.activePreviewType !== type) {
      if (this.activePreviewType) {
        const old = this.previewModels.get(this.activePreviewType);
        if (old) old.visible = false;
      }
      const next = this.previewModels.get(type);
      if (next) next.visible = true;
      this.activePreviewType = type;
    }

    const activeGhost = this.previewModels.get(type);
    if (activeGhost) {
      const ghostMat = check.valid ? this.ghostValidMat : this.ghostInvalidMat;
      activeGhost.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).material = ghostMat;
        }
      });
    }

    this.ghostRingMat.color.setHex(check.valid ? 0x62f096 : 0xf0655d);
    this.previewRing.scale.set(cfg.halfW * 2 + 0.08, cfg.halfD * 2 + 0.08, 1);
    this.previewArrow.position.set(0, 0.14, cfg.halfD + 0.24);

    this.previewRoot.position.set(point.x, groundY, point.z);
    this.previewRoot.rotation.y = (((rotSteps % 8) + 8) % 8) * ROT_STEP_RAD;
    this.previewRoot.visible = true;
    return check;
  }

  tryPlaceFurniture(
    type: BuyableFurnitureType,
    x: number,
    z: number,
    rotSteps: number,
    playerPos?: THREE.Vector3,
  ): PlaceResult {
    const check = this.canPlaceAt(type, x, z, rotSteps, playerPos);
    if (!check.valid) {
      return { ok: false, reason: check.reason ?? '無法放置於此處' };
    }

    const item: PlacedFurnitureItem = {
      id: `${type}_${Date.now().toString(36)}_${this.seq++}`,
      type,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      rotSteps: ((rotSteps % 8) + 8) % 8,
    };
    this.createFurnitureMesh(item);
    this.placedItems.push(item);
    this.rebuildPlacedColliders();
    return { ok: true, item };
  }

  rotatePlacedFurniture(id: string): { ok: boolean; item?: PlacedFurnitureItem; reason?: string } {
    const item = this.placedItems.find((p) => p.id === id);
    const mesh = this.placedMeshes.get(id);
    if (!item || !mesh) return { ok: false };

    const nextRot = (item.rotSteps + 1) % 8;
    const check = this.canPlaceAt(item.type, item.x, item.z, nextRot, undefined, item.id);
    if (!check.valid) {
      return { ok: false, reason: '旋轉後會與鄰近物體重疊' };
    }

    item.rotSteps = nextRot;
    mesh.rotation.y = nextRot * ROT_STEP_RAD;
    this.rebuildPlacedColliders();
    return { ok: true, item: { ...item } };
  }

  removePlacedFurniture(id: string): PlacedFurnitureItem | null {
    const idx = this.placedItems.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const item = this.placedItems[idx];
    if (item.type === 'bed') return null;

    const mesh = this.placedMeshes.get(id);
    if (mesh) {
      mesh.traverse((child) => {
        if ((child as THREE.PointLight).isPointLight) {
          const lIdx = this.lampLights.indexOf(child as THREE.PointLight);
          if (lIdx !== -1) this.lampLights.splice(lIdx, 1);
        }
      });
      this.placedGroup.remove(mesh);
    }
    const hitMesh = this.placedHitMeshes.get(id);
    if (hitMesh) {
      const fIdx = this.furnitureInteractables.indexOf(hitMesh);
      if (fIdx !== -1) this.furnitureInteractables.splice(fIdx, 1);
    }
    this.placedMeshes.delete(id);
    this.placedHitMeshes.delete(id);
    this.troughGrainMeshes.delete(id);
    this.basketWoolGroups.delete(id);
    this.troughCharges.delete(id);
    this.basketWool.delete(id);
    this.placedItems.splice(idx, 1);
    this.rebuildPlacedColliders();
    return { ...item };
  }

  dispose(): void {
    this.clearPlacedFurniture();
    this.gridTexture?.dispose();
    this.gridTexture = null;
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.scene.remove(this.group);
  }

  private getSurfaceY(x: number, z: number): number {
    const base = this.getGroundHeight(x, z);
    return base > 0.15 ? base + 0.032 : base;
  }

  private rebuildPlacedColliders(): void {
    this.placedColliders.length = 0;
    for (const item of this.placedItems) {
      const cfg = ECONOMY_CONFIG.furniture[item.type];
      if (!cfg.solidToPlayer) continue;
      this.placedColliders.push(this.getFootprintBox(item.type, item.x, item.z, item.rotSteps));
    }
  }

  private boxesOverlap(a: BoxCollider, b: BoxCollider, padXZ: number, padY: number): boolean {
    return (
      a.maxX - padXZ > b.minX &&
      a.minX + padXZ < b.maxX &&
      a.maxZ - padXZ > b.minZ &&
      a.minZ + padXZ < b.maxZ &&
      a.maxY - padY > b.minY &&
      a.minY + padY < b.maxY
    );
  }

  private createFurnitureMesh(item: PlacedFurnitureItem): void {
    const cfg = ECONOMY_CONFIG.furniture[item.type];
    const obj = this.buildFurnitureVisual(item.type, false, item.id);
    const groundY = this.getSurfaceY(item.x, item.z);
    obj.position.set(item.x, groundY, item.z);
    obj.rotation.y = (((item.rotSteps % 8) + 8) % 8) * ROT_STEP_RAD;

    const hitBox = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(cfg.halfW * 2 + 0.1, cfg.height + 0.1, cfg.halfD * 2 + 0.1)),
      this.hitMat,
    );
    hitBox.position.y = (cfg.height + 0.1) / 2;
    hitBox.userData = {
      interactType: INTERACTION_CONFIG.furnitureTag,
      furnitureId: item.id,
      furnitureType: item.type,
    };
    obj.add(hitBox);

    if (item.type === 'trough') {
      this.troughCharges.set(item.id, 0);
      this.updateTroughVisual(item.id);
    } else if (item.type === 'woolbasket') {
      this.basketWool.set(item.id, { white: 0, golden: 0, pink: 0 });
      this.updateBasketVisual(item.id);
    }

    this.placedGroup.add(obj);
    this.placedMeshes.set(item.id, obj);
    this.placedHitMeshes.set(item.id, hitBox);
    this.furnitureInteractables.push(hitBox);
  }

  private buildFurnitureVisual(
    type: FurnitureType,
    isGhost: boolean,
    instanceId?: string,
  ): THREE.Group {
    const obj = new THREE.Group();
    const cast = !isGhost && !this.isSoftwareGl;
    const mat = (real: THREE.Material) => (isGhost ? this.ghostValidMat : real);

    switch (type) {
      case 'crate': {
        this.addPart(obj, new THREE.BoxGeometry(0.8, 0.72, 0.8), mat(this.crateMat), 0, 0.36, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.86, 0.09, 0.86), mat(this.crateTrimMat), 0, 0.73, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.86, 0.09, 0.86), mat(this.crateTrimMat), 0, 0.045, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.86, 0.075, 0.08), mat(this.crateTrimMat), 0, 0.38, 0.38, false).rotation.z = 0.68;
        this.addPart(obj, new THREE.BoxGeometry(0.86, 0.075, 0.08), mat(this.crateTrimMat), 0, 0.38, -0.38, false).rotation.z = -0.68;
        break;
      }

      case 'haybale': {
        this.addPart(obj, new THREE.BoxGeometry(1.06, 0.56, 0.72), mat(this.hayMat), 0, 0.28, 0, cast);
        for (const sx of [-0.28, 0.28]) {
          this.addPart(obj, new THREE.BoxGeometry(0.055, 0.59, 0.75), mat(this.ropeMat), sx, 0.28, 0, false);
        }
        this.addPart(obj, new THREE.BoxGeometry(0.42, 0.08, 0.32), mat(this.hayMat), -0.18, 0.58, 0.06, false).rotation.y = 0.25;
        break;
      }

      case 'lamp': {
        this.addPart(obj, new THREE.CylinderGeometry(0.24, 0.28, 0.09, 14), mat(this.lampBaseMat), 0, 0.045, 0, cast);
        this.addPart(obj, new THREE.CylinderGeometry(0.032, 0.038, 1.18, 10), mat(this.lampBaseMat), 0, 0.64, 0, cast);
        this.addPart(obj, new THREE.CylinderGeometry(0.18, 0.29, 0.36, 16), mat(this.lampShadeMat), 0, 1.32, 0, false);
        if (!isGhost) {
          const light = new THREE.PointLight(0xffcb7f, 4.5, 9.5, 1.6);
          light.position.set(0, 1.28, 0);
          obj.add(light);
          this.lampLights.push(light);
        }
        break;
      }

      case 'postlamp': {
        this.addPart(obj, new THREE.BoxGeometry(0.44, 0.24, 0.44), mat(this.crateTrimMat), 0, 0.12, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.14, 2.38, 0.14), mat(this.crateTrimMat), 0, 1.38, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.1, 0.1, 0.54), mat(this.crateTrimMat), 0, 2.48, 0.2, cast);
        this.addPart(obj, new THREE.CylinderGeometry(0.018, 0.018, 0.22, 6), mat(this.lampBaseMat), 0, 2.32, 0.42, false);
        this.addPart(obj, new THREE.BoxGeometry(0.28, 0.07, 0.28), mat(this.lampBaseMat), 0, 2.2, 0.42, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.22, 0.28, 0.22), mat(this.lampShadeMat), 0, 2.02, 0.42, false);
        this.addPart(obj, new THREE.BoxGeometry(0.28, 0.06, 0.28), mat(this.lampBaseMat), 0, 1.85, 0.42, cast);
        if (!isGhost) {
          const postLight = new THREE.PointLight(0xffd084, 7.5, 15, 1.45);
          postLight.position.set(0, 2.0, 0.42);
          postLight.userData.isPostLamp = true;
          obj.add(postLight);
          this.lampLights.push(postLight);
        }
        break;
      }

      case 'chair': {
        this.addPart(obj, new THREE.BoxGeometry(0.56, 0.07, 0.54), mat(this.chairWoodMat), 0, 0.44, 0, cast);
        for (const sx of [-0.22, 0.22]) {
          for (const sz of [-0.21, 0.21]) {
            this.addPart(obj, new THREE.BoxGeometry(0.07, 0.44, 0.07), mat(this.crateTrimMat), sx, 0.22, sz, cast);
          }
          this.addPart(obj, new THREE.BoxGeometry(0.07, 0.56, 0.07), mat(this.crateTrimMat), sx, 0.72, -0.21, cast);
        }
        this.addPart(obj, new THREE.BoxGeometry(0.5, 0.24, 0.06), mat(this.chairWoodMat), 0, 0.84, -0.21, cast);
        break;
      }

      case 'table': {
        this.addPart(obj, new THREE.BoxGeometry(1.66, 0.09, 0.92), mat(this.tableTopMat), 0, 0.76, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(1.48, 0.12, 0.74), mat(this.crateTrimMat), 0, 0.66, 0, false);
        for (const sx of [-0.68, 0.68]) {
          for (const sz of [-0.34, 0.34]) {
            this.addPart(obj, new THREE.BoxGeometry(0.11, 0.72, 0.11), mat(this.crateTrimMat), sx, 0.36, sz, cast);
          }
        }
        this.addPart(obj, new THREE.BoxGeometry(1.36, 0.06, 0.08), mat(this.crateTrimMat), 0, 0.22, 0, false);
        break;
      }

      case 'fence': {
        for (const sx of [-0.94, 0.94]) {
          this.addPart(obj, new THREE.BoxGeometry(0.16, 1.0, 0.16), mat(this.crateTrimMat), sx, 0.5, 0, cast);
          this.addPart(obj, new THREE.BoxGeometry(0.21, 0.07, 0.21), mat(this.fenceWoodMat), sx, 1.02, 0, false);
        }
        this.addPart(obj, new THREE.BoxGeometry(2.04, 0.11, 0.08), mat(this.fenceWoodMat), 0, 0.34, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(2.04, 0.11, 0.08), mat(this.fenceWoodMat), 0, 0.74, 0, cast);
        break;
      }

      case 'trough': {
        for (const sx of [-0.68, 0.68]) {
          this.addPart(obj, new THREE.BoxGeometry(0.12, 0.42, 0.56), mat(this.crateTrimMat), sx, 0.21, 0, cast);
        }
        this.addPart(obj, new THREE.BoxGeometry(1.62, 0.1, 0.64), mat(this.crateMat), 0, 0.26, 0, cast);
        for (const sz of [-0.29, 0.29]) {
          this.addPart(obj, new THREE.BoxGeometry(1.68, 0.28, 0.08), mat(this.crateMat), 0, 0.42, sz, cast);
        }
        for (const sx of [-0.8, 0.8]) {
          this.addPart(obj, new THREE.BoxGeometry(0.08, 0.3, 0.66), mat(this.crateTrimMat), sx, 0.43, 0, cast);
        }
        const grainGroup = new THREE.Group();
        this.addPart(grainGroup, new THREE.BoxGeometry(1.5, 0.18, 0.5), mat(this.grainMat), 0, 0.43, 0, false);
        this.addPart(grainGroup, new THREE.BoxGeometry(0.65, 0.08, 0.32), mat(this.grainMat), -0.32, 0.54, 0.03, false);
        this.addPart(grainGroup, new THREE.BoxGeometry(0.58, 0.07, 0.28), mat(this.grainMat), 0.36, 0.53, -0.04, false);
        obj.add(grainGroup);
        if (!isGhost && instanceId) {
          this.troughGrainMeshes.set(instanceId, grainGroup);
        }
        break;
      }

      case 'woolbasket': {
        // 編織竹籃 + 籃緣 + 籃內羊毛球堆積區
        this.addPart(obj, new THREE.CylinderGeometry(0.45, 0.36, 0.56, 14), mat(this.wickerMat), 0, 0.28, 0, cast);
        this.addPart(obj, new THREE.TorusGeometry(0.44, 0.055, 8, 18), mat(this.wickerDarkMat), 0, 0.56, 0, cast).rotation.x = Math.PI / 2;
        this.addPart(obj, new THREE.TorusGeometry(0.4, 0.028, 6, 16), mat(this.wickerDarkMat), 0, 0.3, 0, false).rotation.x = Math.PI / 2;
        this.addPart(obj, new THREE.CylinderGeometry(0.39, 0.39, 0.06, 14), mat(this.soilMat), 0, 0.51, 0, false);
        if (!isGhost && instanceId) {
          const woolPile = new THREE.Group();
          woolPile.position.y = 0.56;
          obj.add(woolPile);
          this.basketWoolGroups.set(instanceId, woolPile);
        } else {
          // 幽靈預覽內含一團示意羊毛球
          this.addPart(obj, new THREE.DodecahedronGeometry(0.18, 0), mat(this.woolWhiteMat), 0, 0.59, 0, false);
        }
        break;
      }

      case 'flowerbox': {
        this.addPart(obj, new THREE.BoxGeometry(1.18, 0.38, 0.48), mat(this.crateMat), 0, 0.19, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(1.24, 0.06, 0.54), mat(this.crateTrimMat), 0, 0.38, 0, false);
        this.addPart(obj, new THREE.BoxGeometry(1.06, 0.05, 0.38), mat(this.soilMat), 0, 0.39, 0, false);
        const foliageSpots: [number, number, number][] = [
          [-0.36, 0.48, 0],
          [0, 0.5, 0.04],
          [0.36, 0.48, -0.02],
          [-0.18, 0.46, -0.08],
          [0.2, 0.46, 0.08],
        ];
        for (const [fx, fy, fz] of foliageSpots) {
          this.addPart(obj, new THREE.DodecahedronGeometry(0.16, 0), mat(this.foliageMat), fx, fy, fz, false);
        }
        for (const sx of [-0.34, 0.02, 0.36]) {
          this.addPart(obj, new THREE.CylinderGeometry(0.02, 0.024, 0.28, 6), mat(this.foliageMat), sx, 0.56, 0, false);
          this.addPart(obj, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10), mat(this.flowerYellowMat), sx, 0.7, 0.04, false).rotation.x = 0.65;
          this.addPart(obj, new THREE.SphereGeometry(0.048, 8, 6), mat(this.flowerCenterMat), sx, 0.71, 0.06, false);
        }
        for (const wx of [-0.17, 0.2]) {
          this.addPart(obj, new THREE.SphereGeometry(0.065, 8, 6), mat(this.flowerWhiteMat), wx, 0.6, 0.11, false);
        }
        break;
      }

      case 'bed': {
        this.addPart(obj, new THREE.BoxGeometry(1.02, 0.26, 1.38), mat(this.crateTrimMat), 0, 0.13, 0, cast);
        this.addPart(obj, new THREE.BoxGeometry(0.92, 0.18, 1.28), mat(this.bedSheetMat), 0, 0.34, 0, false);
        this.addPart(obj, new THREE.BoxGeometry(0.94, 0.2, 0.82), mat(this.bedBlanketMat), 0, 0.36, 0.22, false);
        this.addPart(obj, new THREE.BoxGeometry(0.58, 0.14, 0.28), mat(this.bedSheetMat), 0, 0.46, -0.42, false);
        this.addPart(obj, new THREE.BoxGeometry(1.06, 0.7, 0.1), mat(this.crateTrimMat), 0, 0.44, -0.65, cast);
        break;
      }
    }

    return obj;
  }

  private updateTroughVisual(id: string): void {
    const grain = this.troughGrainMeshes.get(id);
    if (!grain) return;
    const charges = this.troughCharges.get(id) ?? 0;
    if (charges <= 0) {
      grain.visible = false;
      return;
    }
    grain.visible = true;
    const ratio = charges / ECONOMY_CONFIG.troughMaxCharges;
    grain.scale.set(1, 0.35 + ratio * 0.75, 1);
    grain.position.y = (ratio - 1) * 0.08;
  }

  private updateBasketVisual(id: string): void {
    const pile = this.basketWoolGroups.get(id);
    const inv = this.basketWool.get(id);
    if (!pile || !inv) return;

    while (pile.children.length > 0) {
      pile.remove(pile.children[0]);
    }
    const tokens: SheepVariant[] = [];
    for (let i = 0; i < Math.min(inv.pink, 3); i++) tokens.push('pink');
    for (let i = 0; i < Math.min(inv.golden, 3); i++) tokens.push('golden');
    for (let i = 0; i < Math.min(inv.white, 6 - tokens.length); i++) tokens.push('white');

    const offsets: [number, number, number][] = [
      [0, 0.02, 0],
      [-0.18, 0.04, 0.12],
      [0.18, 0.04, -0.1],
      [0.12, 0.14, 0.14],
      [-0.12, 0.15, -0.12],
      [0, 0.22, 0],
    ];
    tokens.slice(0, offsets.length).forEach((variant, idx) => {
      const mat =
        variant === 'pink'
          ? this.woolPinkMat
          : variant === 'golden'
            ? this.woolGoldMat
            : this.woolWhiteMat;
      const puff = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(0.14, 0)), mat);
      const [ox, oy, oz] = offsets[idx];
      puff.position.set(ox, oy, oz);
      pile.add(puff);
    });
  }

  private addPart(
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow: boolean,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeo(geo), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private rebuildGridTexture(): void {
    const usableW = this.tierConfig.houseWidth - WORLD_CONFIG.house.wallThickness * 2 - 0.8;
    const usableD = this.tierConfig.houseDepth - WORLD_CONFIG.house.wallThickness * 2 - 0.8;
    this.gridMesh.scale.set(usableW, usableD, 1);

    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    const cols = this.tierConfig.gridCols;
    const rows = this.tierConfig.gridRows;
    const cw = size / cols;
    const ch = size / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle =
          (r + c) % 2 === 0 ? 'rgba(255, 244, 212, 0.14)' : 'rgba(255, 244, 212, 0.06)';
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      }
    }

    ctx.strokeStyle = 'rgba(248, 224, 162, 0.56)';
    ctx.lineWidth = 2.5;
    for (let c = 0; c <= cols; c++) {
      const x = Math.min(size - 2, Math.max(2, c * cw));
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      const y = Math.min(size - 2, Math.max(2, r * ch));
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    this.gridTexture?.dispose();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.gridTexture = tex;
    const mat = this.gridMesh.material as THREE.MeshBasicMaterial;
    mat.map = tex;
    mat.needsUpdate = true;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geos.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.mats.push(mat);
    return mat;
  }
}
