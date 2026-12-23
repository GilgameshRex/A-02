import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { INTERACTION_CONFIG, WORLD_CONFIG } from '../config/economyConfig';
import type { WeatherType } from '../config/goalsConfig';
import { getHouseTierConfig } from '../config/houseTiers';
import { getPastureGeometry } from '../config/pastureTiers';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface PastureBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface FloorZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

/**
 * 負責建立 3D 場景、光影、程式化 PBR 材質/貼圖、農舍、牧場圍欄、商店攤位、自然景觀與碰撞箱。
 */
export class SceneManager {
  readonly scene: THREE.Scene;
  readonly colliders: BoxCollider[] = [];
  readonly ranchShopInteractables: THREE.Object3D[] = [];
  readonly buildShopInteractables: THREE.Object3D[] = [];
  readonly placementSurfaces: THREE.Object3D[] = [];
  readonly pastureBounds: PastureBounds;

  private readonly floorZones: FloorZone[] = [];
  private readonly baseColliders: BoxCollider[] = [];
  private readonly houseColliders: BoxCollider[] = [];
  private readonly pastureColliders: BoxCollider[] = [];
  private readonly basePlacementSurfaces: THREE.Object3D[] = [];
  private readonly housePlacementSurfaces: THREE.Object3D[] = [];
  private readonly pasturePlacementSurfaces: THREE.Object3D[] = [];
  private readonly baseFloorZones: FloorZone[] = [];
  private readonly houseFloorZones: FloorZone[] = [];

  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly houseGeometries: THREE.BufferGeometry[] = [];
  private readonly pastureGeometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly maxAnisotropy: number;
  private readonly isSoftwareGl: boolean;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private sunDisc: THREE.Mesh | null = null;
  private moonDisc: THREE.Mesh | null = null;
  private starField: THREE.Points | null = null;
  private lanternLight: THREE.PointLight | null = null;
  private ranchShopSignGlow: THREE.MeshStandardMaterial | null = null;
  private buildShopSignGlow: THREE.MeshStandardMaterial | null = null;
  private cloudGroup: THREE.Group | null = null;
  private cloudMat: THREE.MeshStandardMaterial | null = null;
  private farmhouseGroup: THREE.Group | null = null;
  private housePathGroup: THREE.Group | null = null;
  private pastureGroup: THREE.Group | null = null;
  private pathMat: THREE.MeshStandardMaterial | null = null;
  private pathEdgeMat: THREE.MeshStandardMaterial | null = null;
  private pastureMats: {
    woodMat: THREE.MeshStandardMaterial;
    darkPostMat: THREE.MeshStandardMaterial;
    roofMat: THREE.MeshStandardMaterial;
    hayMat: THREE.MeshStandardMaterial;
    waterMat: THREE.MeshPhysicalMaterial;
    signMat: THREE.MeshStandardMaterial;
    floorMat: THREE.MeshStandardMaterial;
  } | null = null;
  private houseMats: {
    stoneMat: THREE.MeshStandardMaterial;
    wallMat: THREE.MeshStandardMaterial;
    trimMat: THREE.MeshStandardMaterial;
    darkWoodMat: THREE.MeshStandardMaterial;
    floorMat: THREE.MeshStandardMaterial;
    roofMat: THREE.MeshStandardMaterial;
    windowGlassMat: THREE.MeshStandardMaterial;
    knobMat: THREE.MeshStandardMaterial;
    brickMat: THREE.MeshStandardMaterial;
    houseSignMat: THREE.MeshStandardMaterial;
  } | null = null;

  // 動態搖曳花草與雨滴系統
  private grassTuftInst: THREE.InstancedMesh | null = null;
  private flowerInst: THREE.InstancedMesh | null = null;
  private readonly grassTuftData: { x: number; z: number; s: number; ry: number; phase: number }[] = [];
  private readonly flowerData: { x: number; z: number; s: number; ry: number; phase: number }[] = [];
  private readonly swayDummy = new THREE.Object3D();
  private rainField: THREE.Points | null = null;
  private rainPositions: Float32Array | null = null;
  private rainBlend = 0;
  private cloudBlend = 0;
  private lastNightFactor = 0;

  private readonly tmpSkyColor = new THREE.Color();
  private readonly tmpFogColor = new THREE.Color();
  private readonly tmpSunColor = new THREE.Color();
  private readonly tmpHemiSky = new THREE.Color();
  private readonly tmpHemiGround = new THREE.Color();
  private readonly tmpCloudColor = new THREE.Color();

  constructor(
    renderer: THREE.WebGLRenderer,
    isSoftwareGl: boolean,
    initialHouseTier = 1,
    initialPastureTier = 1,
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xaad6f0);
    this.scene.fog = new THREE.FogExp2(0xbfdcef, 0.0145);

    const pg = getPastureGeometry(initialPastureTier);
    this.pastureBounds = {
      minX: pg.minX + 1.0,
      maxX: pg.maxX - 1.0,
      minZ: pg.minZ + 1.0,
      maxZ: pg.maxZ - 1.0,
    };

    this.setupEnvironment(renderer);
    this.setupLighting();
    this.buildSkyAndClouds();
    this.buildTerrainAndPaths();
    this.buildDualShopStalls();
    this.buildSurroundingNature();
    this.buildSwayingFlora();
    this.buildRainField();

    // 快取基礎場景資料，農舍與牧場擴建時原位同步公開陣列
    this.baseColliders.push(...this.colliders);
    this.basePlacementSurfaces.push(...this.placementSurfaces);
    this.baseFloorZones.push(...this.floorZones);

    this.rebuildFarmhouse(initialHouseTier);
    this.rebuildPasture(initialPastureTier);
  }

  private setupEnvironment(renderer: THREE.WebGLRenderer): void {
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();
  }

  private setupLighting(): void {
    // 暖冷對比：天藍/草土半球環境補光
    const hemiLight = new THREE.HemisphereLight(0xd9efff, 0x6f7443, 0.9);
    hemiLight.position.set(0, 40, 0);
    this.scene.add(hemiLight);
    this.hemiLight = hemiLight;

    // 主陽光 / 月光（隨晝夜弧線移動）
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
    sun.position.set(18, 28, 16);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 75;
      const d = 24;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
      sun.shadow.radius = 2.5;
    }
    this.scene.add(sun);
    this.sunLight = sun;

    // 反向淡藍輪廓補光，避免陰影面死黑
    const rim = new THREE.DirectionalLight(0xaad2f6, 0.55);
    rim.position.set(-16, 12, -18);
    this.scene.add(rim);
    this.rimLight = rim;
  }

  private buildSkyAndClouds(): void {
    // 溫暖太陽圓盤
    const sunGeo = this.trackGeo(new THREE.SphereGeometry(3.2, 20, 16));
    const sunMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xfff6d2, fog: false }),
    );
    const sunDisc = new THREE.Mesh(sunGeo, sunMat);
    sunDisc.position.set(42, 48, -58);
    this.scene.add(sunDisc);
    this.sunDisc = sunDisc;

    // 柔和月亮圓盤
    const moonGeo = this.trackGeo(new THREE.SphereGeometry(2.4, 18, 14));
    const moonMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xdce8ff, fog: false }),
    );
    const moonDisc = new THREE.Mesh(moonGeo, moonMat);
    moonDisc.position.set(-42, -30, -58);
    this.scene.add(moonDisc);
    this.moonDisc = moonDisc;

    // 夜晚星空
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = ((i * 73.13) % 360) * (Math.PI / 180);
      const phi = Math.acos(0.18 + ((i * 0.6180339) % 0.8));
      const r = 82;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = this.trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.9,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      }),
    );
    const stars = new THREE.Points(starGeo, starMat);
    this.scene.add(stars);
    this.starField = stars;

    // 輕盈飄浮的立體低多邊形白雲
    const group = new THREE.Group();
    const cloudMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0,
        fog: true,
      }),
    );
    this.cloudMat = cloudMat;
    const puffGeo = this.trackGeo(new THREE.DodecahedronGeometry(1, 1));
    const cloudSpots: [number, number, number, number][] = [
      [-26, 22, -32, 2.2],
      [8, 25, -42, 2.8],
      [34, 21, -24, 2.0],
      [-38, 24, 10, 2.4],
      [26, 26, 24, 2.5],
      [0, 28, -14, 1.9],
    ];

    for (const [cx, cy, cz, scale] of cloudSpots) {
      const c = new THREE.Group();
      c.position.set(cx, cy, cz);
      const offsets: [number, number, number, number][] = [
        [0, 0, 0, 1.0],
        [-1.1, -0.25, 0.2, 0.78],
        [1.15, -0.2, -0.15, 0.82],
        [0.35, 0.45, 0.1, 0.72],
      ];
      for (const [ox, oy, oz, os] of offsets) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(ox * scale, oy * scale, oz * scale);
        puff.scale.set(os * scale * 1.25, os * scale * 0.7, os * scale);
        c.add(puff);
      }
      group.add(c);
    }
    this.cloudGroup = group;
    this.scene.add(group);
  }

  private buildTerrainAndPaths(): void {
    const grassTex = this.createGrassTexture();
    grassTex.repeat.set(22, 22);

    const groundGeo = this.trackGeo(
      new THREE.PlaneGeometry(WORLD_CONFIG.groundSize, WORLD_CONFIG.groundSize),
    );
    const groundMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: grassTex,
        roughness: 0.94,
        metalness: 0.0,
      }),
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.placementSurfaces.push(ground);

    const p = WORLD_CONFIG.pasture;
    // 修整後的泥土步道：以精準端點銜接出生點圓形廣場、Y字路口、農舍台階與牧場閘門
    const pathTex = this.createPathTexture();
    const pathMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: pathTex,
        roughness: 0.94,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const pathEdgeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8f734a,
        roughness: 0.96,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.pathMat = pathMat;
    this.pathEdgeMat = pathEdgeMat;

    const addPathSegment = (x1: number, z1: number, x2: number, z2: number, width: number) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) return;
      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;
      const angleY = Math.atan2(dx, dz);

      const edge = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width + 0.44, 0.02, len)),
        pathEdgeMat,
      );
      edge.position.set(mx, 0.011, mz);
      edge.rotation.y = angleY;
      edge.receiveShadow = true;
      this.scene.add(edge);

      const surface = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width, 0.02, len)),
        pathMat,
      );
      surface.position.set(mx, 0.017, mz);
      surface.rotation.y = angleY;
      surface.receiveShadow = true;
      this.scene.add(surface);
    };

    const addPathHub = (x: number, z: number, radius: number) => {
      const edge = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(radius + 0.24, radius + 0.24, 0.02, 24)),
        pathEdgeMat,
      );
      edge.position.set(x, 0.011, z);
      edge.receiveShadow = true;
      this.scene.add(edge);

      const surface = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(radius, radius, 0.02, 24)),
        pathMat,
      );
      surface.position.set(x, 0.017, z);
      surface.receiveShadow = true;
      this.scene.add(surface);
    };

    const spawnX = WORLD_CONFIG.playerSpawn.x;
    const spawnZ = WORLD_CONFIG.playerSpawn.z;
    const forkX = 0;
    const forkZ = 5.2;
    const gateX = p.centerX - p.width / 2 + 2.8 + p.gateWidth / 2;
    const gateZ = p.centerZ + p.depth / 2;

    // 固定圓形節點與主步道（農舍台階步道由 rebuildFarmhouse 動態銜接）
    addPathHub(spawnX, spawnZ, 2.35);
    addPathHub(forkX, forkZ, 1.55);
    addPathHub(gateX, gateZ, 1.32);

    addPathSegment(spawnX, spawnZ, forkX, forkZ, 2.1);
    addPathSegment(forkX, forkZ, gateX, gateZ, 1.85);
  }

  private ensureHouseMaterials() {
    if (this.houseMats) return this.houseMats;

    const stoneTex = this.createStoneTexture();
    stoneTex.repeat.set(3, 1);
    const woodTex = this.createWoodPlankTexture('#b98552', '#8f6034');
    woodTex.repeat.set(3, 2);
    const interiorFloorTex = this.createWoodPlankTexture('#c69a67', '#a67a48');
    interiorFloorTex.repeat.set(3, 3);
    const roofTex = this.createRoofShingleTexture();
    roofTex.repeat.set(4, 3);

    this.houseMats = {
      stoneMat: this.trackMat(
        new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9, metalness: 0.05 }),
      ),
      wallMat: this.trackMat(
        new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.0 }),
      ),
      trimMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xefe3cb, roughness: 0.68, metalness: 0.0 }),
      ),
      darkWoodMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x624126, roughness: 0.72, metalness: 0.0 }),
      ),
      floorMat: this.trackMat(
        new THREE.MeshStandardMaterial({ map: interiorFloorTex, roughness: 0.65, metalness: 0.0 }),
      ),
      roofMat: this.trackMat(
        new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.82, metalness: 0.04 }),
      ),
      windowGlassMat: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x8cc3df,
          emissive: 0x423018,
          emissiveIntensity: 0.25,
          roughness: 0.14,
          metalness: 0.2,
        }),
      ),
      knobMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe6b64d, metalness: 0.85, roughness: 0.22 }),
      ),
      brickMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x994a3c, roughness: 0.9, metalness: 0 }),
      ),
      houseSignMat: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.createSignTexture('我的小屋', 'HOUSE ZONE', '#5a3c22', '#faecd0'),
          roughness: 0.72,
        }),
      ),
    };
    return this.houseMats;
  }

  private trackHouseGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.houseGeometries.push(geo);
    return geo;
  }

  private addHouseBox(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const geo = this.trackHouseGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private addHouseWallWithCollider(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
  ): void {
    this.addHouseBox(parent, x, y, z, w, h, d, material);
    this.houseColliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  }

  rebuildFarmhouse(tier: number): void {
    // 清除舊農舍與動態銜接步道幾何體（保留快取貼圖與材質避免洩漏）
    if (this.farmhouseGroup) {
      this.scene.remove(this.farmhouseGroup);
      this.farmhouseGroup = null;
    }
    if (this.housePathGroup) {
      this.scene.remove(this.housePathGroup);
      this.housePathGroup = null;
    }
    for (const g of this.houseGeometries) g.dispose();
    this.houseGeometries.length = 0;

    this.houseColliders.length = 0;
    this.housePlacementSurfaces.length = 0;
    this.houseFloorZones.length = 0;

    const tierCfg = getHouseTierConfig(tier);
    const h = WORLD_CONFIG.house;
    const width = tierCfg.houseWidth;
    const depth = tierCfg.houseDepth;
    const cx = h.centerX;
    const cz = h.centerZ;
    const hw = width / 2;
    const hd = depth / 2;
    const t = h.wallThickness;
    const fy = h.floorElevation;

    const {
      stoneMat,
      wallMat,
      trimMat,
      darkWoodMat,
      floorMat,
      roofMat,
      windowGlassMat,
      knobMat,
      brickMat,
      houseSignMat,
    } = this.ensureHouseMaterials();

    const houseGroup = new THREE.Group();
    this.scene.add(houseGroup);
    this.farmhouseGroup = houseGroup;

    // 1. 石造地基 + 室內木地板
    this.addHouseBox(houseGroup, cx, fy / 2, cz, width + 0.3, fy, depth + 0.3, stoneMat);
    const indoorFloorGeo = this.trackHouseGeo(new THREE.BoxGeometry(width - t, 0.04, depth - t));
    const indoorFloor = new THREE.Mesh(indoorFloorGeo, floorMat);
    indoorFloor.position.set(cx, fy + 0.01, cz);
    indoorFloor.receiveShadow = true;
    houseGroup.add(indoorFloor);
    this.housePlacementSurfaces.push(indoorFloor);
    this.houseFloorZones.push({
      minX: cx - hw - 0.1,
      maxX: cx + hw + 0.1,
      minZ: cz - hd - 0.1,
      maxZ: cz + hd + 0.1,
      height: fy,
    });

    // 門廊平台與台階（朝南 +Z）
    const porchZ = cz + hd + h.porchDepth / 2;
    const porchMesh = this.addHouseBox(houseGroup, cx, fy / 2, porchZ, width, fy, h.porchDepth, floorMat);
    this.housePlacementSurfaces.push(porchMesh);
    this.houseFloorZones.push({
      minX: cx - hw,
      maxX: cx + hw,
      minZ: cz + hd,
      maxZ: cz + hd + h.porchDepth,
      height: fy,
    });
    const stepZ = cz + hd + h.porchDepth + 0.38;
    this.addHouseBox(houseGroup, cx, fy / 4, stepZ, h.doorWidth + 1.0, fy / 2, 0.76, stoneMat);
    this.houseFloorZones.push({
      minX: cx - (h.doorWidth + 1.0) / 2,
      maxX: cx + (h.doorWidth + 1.0) / 2,
      minZ: cz + hd + h.porchDepth,
      maxZ: cz + hd + h.porchDepth + 0.76,
      height: fy / 2,
    });

    // 2. 四面牆體與可走進去的門框
    const wallCenterY = fy + h.wallHeight / 2;
    this.addHouseWallWithCollider(houseGroup, cx, wallCenterY, cz - hd + t / 2, width, h.wallHeight, t, wallMat);
    this.addHouseWallWithCollider(houseGroup, cx - hw + t / 2, wallCenterY, cz, t, h.wallHeight, depth - t * 2, wallMat);
    this.addHouseWallWithCollider(houseGroup, cx + hw - t / 2, wallCenterY, cz, t, h.wallHeight, depth - t * 2, wallMat);

    const sideWidth = (width - h.doorWidth) / 2;
    const frontZ = cz + hd - t / 2;
    this.addHouseWallWithCollider(houseGroup, cx - hw + sideWidth / 2, wallCenterY, frontZ, sideWidth, h.wallHeight, t, wallMat);
    this.addHouseWallWithCollider(houseGroup, cx + hw - sideWidth / 2, wallCenterY, frontZ, sideWidth, h.wallHeight, t, wallMat);
    const lintelHeight = h.wallHeight - h.doorHeight;
    this.addHouseBox(houseGroup, cx, fy + h.doorHeight + lintelHeight / 2, frontZ, h.doorWidth + 0.04, lintelHeight, t, wallMat);

    // 門框白色飾條
    this.addHouseBox(houseGroup, cx - h.doorWidth / 2, fy + h.doorHeight / 2, frontZ + 0.04, 0.14, h.doorHeight, t + 0.1, trimMat);
    this.addHouseBox(houseGroup, cx + h.doorWidth / 2, fy + h.doorHeight / 2, frontZ + 0.04, 0.14, h.doorHeight, t + 0.1, trimMat);
    this.addHouseBox(houseGroup, cx, fy + h.doorHeight + 0.07, frontZ + 0.04, h.doorWidth + 0.28, 0.16, t + 0.12, trimMat);

    // 敞開木門
    const doorPivot = new THREE.Group();
    doorPivot.position.set(cx - h.doorWidth / 2 + 0.08, fy, frontZ - 0.14);
    doorPivot.rotation.y = Math.PI * 0.44;
    const doorLeaf = this.addHouseBox(
      doorPivot,
      (h.doorWidth - 0.16) / 2,
      (h.doorHeight - 0.06) / 2,
      0,
      h.doorWidth - 0.16,
      h.doorHeight - 0.06,
      0.08,
      darkWoodMat,
    );
    doorLeaf.castShadow = !this.isSoftwareGl;
    const knobGeo = this.trackHouseGeo(new THREE.SphereGeometry(0.065, 12, 10));
    const knob = new THREE.Mesh(knobGeo, knobMat);
    knob.position.set(h.doorWidth - 0.34, 1.05, 0.08);
    doorPivot.add(knob);
    houseGroup.add(doorPivot);

    // 角落立柱與門廊柱子
    for (const sx of [-1, 1]) {
      this.addHouseBox(houseGroup, cx + sx * (hw - 0.14), wallCenterY, cz + hd - 0.14, 0.28, h.wallHeight, 0.28, trimMat);
      this.addHouseBox(houseGroup, cx + sx * (hw - 0.14), wallCenterY, cz - hd + 0.14, 0.28, h.wallHeight, 0.28, trimMat);
      const postX = cx + sx * (hw - 0.24);
      const postZ = cz + hd + h.porchDepth - 0.24;
      this.addHouseWallWithCollider(houseGroup, postX, fy + 1.45, postZ, 0.2, 2.9, 0.2, trimMat);
    }

    // 3. 窗戶
    const addWindow = (wx: number, wy: number, wz: number, rotY = 0) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      wg.rotation.y = rotY;
      this.addHouseBox(wg, 0, 0, 0, 1.4, 1.2, 0.14, trimMat);
      this.addHouseBox(wg, 0, 0, 0.03, 1.15, 0.96, 0.12, windowGlassMat);
      this.addHouseBox(wg, 0, 0, 0.08, 0.08, 1.0, 0.08, trimMat);
      this.addHouseBox(wg, 0, 0, 0.08, 1.2, 0.08, 0.08, trimMat);
      this.addHouseBox(wg, 0, -0.66, 0.12, 1.56, 0.12, 0.24, darkWoodMat);
      houseGroup.add(wg);
    };
    addWindow(cx - hw + sideWidth * 0.5, fy + 1.85, cz + hd + 0.03, 0);
    addWindow(cx + hw - sideWidth * 0.5, fy + 1.85, cz + hd + 0.03, 0);
    addWindow(cx + hw + 0.03, fy + 1.85, cz, Math.PI / 2);
    addWindow(cx - hw - 0.03, fy + 1.85, cz, -Math.PI / 2);

    // 4. 人字斜屋頂 + 門廊遮雨棚
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-hw - 0.1, 0);
    gableShape.lineTo(hw + 0.1, 0);
    gableShape.lineTo(0, 2.35);
    gableShape.closePath();
    const gableGeo = this.trackHouseGeo(
      new THREE.ExtrudeGeometry(gableShape, { depth: depth - 0.1, bevelEnabled: false }),
    );
    gableGeo.translate(0, 0, -(depth - 0.1) / 2);
    const gableMesh = new THREE.Mesh(gableGeo, wallMat);
    gableMesh.position.set(cx, fy + h.wallHeight, cz);
    gableMesh.castShadow = !this.isSoftwareGl;
    gableMesh.receiveShadow = true;
    houseGroup.add(gableMesh);

    const roofPitch = Math.atan2(2.35, hw);
    const slopeLen = Math.hypot(hw + 0.9, 2.35 + 0.45);
    const roofDepth = depth + 1.2;
    for (const sx of [-1, 1]) {
      const slopeGeo = this.trackHouseGeo(new THREE.BoxGeometry(slopeLen, 0.22, roofDepth));
      const slope = new THREE.Mesh(slopeGeo, roofMat);
      slope.position.set(cx + sx * (hw / 2 + 0.28), fy + h.wallHeight + 1.08, cz);
      slope.rotation.z = -sx * roofPitch;
      slope.castShadow = !this.isSoftwareGl;
      slope.receiveShadow = true;
      houseGroup.add(slope);
    }
    this.addHouseBox(houseGroup, cx, fy + h.wallHeight + 2.38, cz, 0.3, 0.24, roofDepth + 0.1, darkWoodMat);

    const porchRoofGeo = this.trackHouseGeo(new THREE.BoxGeometry(width + 0.5, 0.16, h.porchDepth + 0.5));
    const porchRoof = new THREE.Mesh(porchRoofGeo, roofMat);
    porchRoof.position.set(cx, fy + 2.95, porchZ + 0.05);
    porchRoof.rotation.x = 0.14;
    porchRoof.castShadow = !this.isSoftwareGl;
    porchRoof.receiveShadow = true;
    houseGroup.add(porchRoof);

    // 煙囪（隨寬深偏移保持比例）
    const chimneyX = cx - hw * 0.5;
    const chimneyZ = cz - hd * 0.34;
    this.addHouseBox(houseGroup, chimneyX, fy + h.wallHeight + 1.9, chimneyZ, 0.85, 2.4, 0.85, brickMat);
    this.addHouseBox(houseGroup, chimneyX, fy + h.wallHeight + 3.16, chimneyZ, 1.08, 0.2, 1.08, stoneMat);

    // 室內主暖燈（照範圍隨階級擴大）
    const interiorLight = new THREE.PointLight(0xffcb7f, 6.2, tierCfg.lightDistance, 1.5);
    interiorLight.position.set(cx, fy + 2.85, cz);
    houseGroup.add(interiorLight);
    this.lanternLight = interiorLight;

    // 門牌小標示
    this.addHouseBox(houseGroup, cx, fy + 2.72, frontZ + 0.22, 1.85, 0.44, 0.06, houseSignMat);

    // 5. 動態銜接中央岔路口到新農舍台階的步道與圓形轉接墊
    if (this.pathMat && this.pathEdgeMat) {
      const pathGroup = new THREE.Group();
      const forkX = 0;
      const forkZ = 5.2;
      const houseStepX = cx;
      const houseStepZ = cz + hd + h.porchDepth + 0.4;

      const edgeHub = new THREE.Mesh(
        this.trackHouseGeo(new THREE.CylinderGeometry(1.74, 1.74, 0.02, 24)),
        this.pathEdgeMat,
      );
      edgeHub.position.set(houseStepX, 0.011, houseStepZ);
      edgeHub.receiveShadow = true;
      pathGroup.add(edgeHub);

      const surfaceHub = new THREE.Mesh(
        this.trackHouseGeo(new THREE.CylinderGeometry(1.5, 1.5, 0.02, 24)),
        this.pathMat,
      );
      surfaceHub.position.set(houseStepX, 0.017, houseStepZ);
      surfaceHub.receiveShadow = true;
      pathGroup.add(surfaceHub);

      const dx = houseStepX - forkX;
      const dz = houseStepZ - forkZ;
      const len = Math.hypot(dx, dz);
      if (len >= 0.05) {
        const mx = (forkX + houseStepX) / 2;
        const mz = (forkZ + houseStepZ) / 2;
        const angleY = Math.atan2(dx, dz);
        const segW = 1.85;

        const segEdge = new THREE.Mesh(
          this.trackHouseGeo(new THREE.BoxGeometry(segW + 0.44, 0.02, len)),
          this.pathEdgeMat,
        );
        segEdge.position.set(mx, 0.011, mz);
        segEdge.rotation.y = angleY;
        segEdge.receiveShadow = true;
        pathGroup.add(segEdge);

        const segSurface = new THREE.Mesh(
          this.trackHouseGeo(new THREE.BoxGeometry(segW, 0.02, len)),
          this.pathMat,
        );
        segSurface.position.set(mx, 0.017, mz);
        segSurface.rotation.y = angleY;
        segSurface.receiveShadow = true;
        pathGroup.add(segSurface);
      }

      this.scene.add(pathGroup);
      this.housePathGroup = pathGroup;
    }

    this.syncDynamicSceneArrays();
  }

  private syncDynamicSceneArrays(): void {
    this.colliders.length = 0;
    this.colliders.push(...this.baseColliders, ...this.houseColliders, ...this.pastureColliders);

    this.placementSurfaces.length = 0;
    this.placementSurfaces.push(
      ...this.basePlacementSurfaces,
      ...this.housePlacementSurfaces,
      ...this.pasturePlacementSurfaces,
    );

    this.floorZones.length = 0;
    this.floorZones.push(...this.baseFloorZones, ...this.houseFloorZones);
  }

  private ensurePastureMaterials() {
    if (this.pastureMats) return this.pastureMats;
    const pastureFloorTex = this.createPastureDirtTexture();
    pastureFloorTex.repeat.set(4.5, 4);
    this.pastureMats = {
      woodMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xa47849, roughness: 0.86, metalness: 0 }),
      ),
      darkPostMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x7b552f, roughness: 0.88, metalness: 0 }),
      ),
      roofMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xa84735, roughness: 0.8, metalness: 0.04 }),
      ),
      hayMat: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd9b34d, roughness: 0.95, metalness: 0 }),
      ),
      waterMat: this.trackMat(
        new THREE.MeshPhysicalMaterial({
          color: 0x4ca6d4,
          roughness: 0.08,
          metalness: 0.1,
          clearcoat: 1.0,
        }),
      ),
      signMat: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.createSignTexture('羊群牧場', 'SHEEP PASTURE', '#4e6331', '#f7f0d7'),
          roughness: 0.72,
        }),
      ),
      floorMat: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: pastureFloorTex,
          roughness: 0.96,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    };
    return this.pastureMats;
  }

  private trackPastureGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.pastureGeometries.push(geo);
    return geo;
  }

  private addPastureBox(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const geo = this.trackPastureGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  rebuildPasture(tier: number): void {
    if (this.pastureGroup) {
      this.scene.remove(this.pastureGroup);
      this.pastureGroup = null;
    }
    for (const g of this.pastureGeometries) g.dispose();
    this.pastureGeometries.length = 0;

    this.pastureColliders.length = 0;
    this.pasturePlacementSurfaces.length = 0;

    const p = WORLD_CONFIG.pasture;
    const { cfg, minX, maxX, minZ, maxZ, centerX, centerZ } = getPastureGeometry(tier);
    const fenceH = p.fenceHeight;

    // 同步可漫遊邊界（原位修改以維持 SheepPastureSystem 參考）
    this.pastureBounds.minX = minX + 1.0;
    this.pastureBounds.maxX = maxX - 1.0;
    this.pastureBounds.minZ = minZ + 1.0;
    this.pastureBounds.maxZ = maxZ - 1.0;

    const { woodMat, darkPostMat, roofMat, hayMat, waterMat, signMat, floorMat } =
      this.ensurePastureMaterials();

    const group = new THREE.Group();
    this.scene.add(group);
    this.pastureGroup = group;

    // 牧場內部草土微墊層
    const floorGeo = this.trackPastureGeo(new THREE.PlaneGeometry(cfg.width - 0.3, cfg.depth - 0.3));
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(centerX, 0.02, centerZ);
    floorMesh.receiveShadow = true;
    group.add(floorMesh);
    this.pasturePlacementSurfaces.push(floorMesh);

    const addFenceSegment = (x1: number, z1: number, x2: number, z2: number) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) return;

      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;
      const horizontalX = Math.abs(dx) >= Math.abs(dz);
      const railW = horizontalX ? len : 0.1;
      const railD = horizontalX ? 0.1 : len;

      this.addPastureBox(group, mx, fenceH * 0.34, mz, railW, 0.11, railD, woodMat);
      this.addPastureBox(group, mx, fenceH * 0.72, mz, railW, 0.11, railD, woodMat);

      const postCount = Math.max(2, Math.round(len / p.postSpacing) + 1);
      for (let i = 0; i < postCount; i++) {
        const t = postCount === 1 ? 0 : i / (postCount - 1);
        const px = x1 + dx * t;
        const pz = z1 + dz * t;
        this.addPastureBox(group, px, fenceH / 2, pz, 0.18, fenceH, 0.18, darkPostMat);
        this.addPastureBox(group, px, fenceH + 0.04, pz, 0.22, 0.08, 0.22, woodMat);
      }

      this.pastureColliders.push({
        minX: Math.min(x1, x2) - 0.14,
        maxX: Math.max(x1, x2) + 0.14,
        minY: 0,
        maxY: fenceH + 0.2,
        minZ: Math.min(z1, z2) - 0.14,
        maxZ: Math.max(z1, z2) + 0.14,
      });
    };

    // 北側、東側、西側圍欄（向東 +X、向北 -Z 擴張）
    addFenceSegment(minX, minZ, maxX, minZ);
    addFenceSegment(maxX, minZ, maxX, maxZ);
    addFenceSegment(minX, minZ, minX, maxZ);

    // 南側閘門永遠鎖定在 minX + 2.8，與步道無縫銜接
    const gateLeft = minX + 2.8;
    const gateRight = gateLeft + p.gateWidth;
    addFenceSegment(minX, maxZ, gateLeft, maxZ);
    addFenceSegment(gateRight, maxZ, maxX, maxZ);

    // 入口木拱牌
    this.addPastureBox(group, gateLeft, 1.35, maxZ, 0.22, 2.7, 0.22, darkPostMat);
    this.addPastureBox(group, gateRight, 1.35, maxZ, 0.22, 2.7, 0.22, darkPostMat);
    this.addPastureBox(group, (gateLeft + gateRight) / 2, 2.58, maxZ, p.gateWidth + 0.5, 0.18, 0.22, darkPostMat);
    this.addPastureBox(group, (gateLeft + gateRight) / 2, 2.24, maxZ + 0.08, 1.75, 0.44, 0.08, signMat);

    // 北東角落遮陽棚
    const coopX = maxX - 2.4;
    const coopZ = minZ + 2.1;
    this.addPastureBox(group, coopX, 0.06, coopZ, 3.0, 0.12, 2.2, woodMat);
    this.addPastureBox(group, coopX, 0.9, coopZ - 1.0, 3.0, 1.6, 0.14, darkPostMat);
    this.addPastureBox(group, coopX - 1.43, 0.9, coopZ, 0.14, 1.6, 2.1, darkPostMat);
    this.addPastureBox(group, coopX + 1.43, 0.9, coopZ, 0.14, 1.6, 2.1, darkPostMat);
    const coopRoofGeo = this.trackPastureGeo(new THREE.BoxGeometry(3.5, 0.14, 2.8));
    const coopRoof = new THREE.Mesh(coopRoofGeo, roofMat);
    coopRoof.position.set(coopX, 1.78, coopZ + 0.05);
    coopRoof.rotation.x = 0.2;
    coopRoof.castShadow = !this.isSoftwareGl;
    coopRoof.receiveShadow = true;
    group.add(coopRoof);
    this.addPastureBox(group, coopX, 0.16, coopZ - 0.15, 2.4, 0.1, 1.5, hayMat);

    // 飲水槽
    const troughX = minX + 1.8;
    const troughZ = minZ + 1.5;
    this.addPastureBox(group, troughX, 0.28, troughZ, 1.8, 0.56, 0.72, darkPostMat);
    this.pastureColliders.push({
      minX: troughX - 0.9,
      maxX: troughX + 0.9,
      minY: 0,
      maxY: 0.56,
      minZ: troughZ - 0.36,
      maxZ: troughZ + 0.36,
    });
    this.addPastureBox(group, troughX, 0.57, troughZ, 1.55, 0.04, 0.5, waterMat);

    // 牧草捆
    const haySpots: [number, number, number][] = [
      [maxX - 1.2, maxZ - 1.4, 0.25],
      [maxX - 1.25, maxZ - 2.35, -0.1],
      [maxX - 1.22, maxZ - 1.85, 0.08],
    ];
    haySpots.forEach(([hx, hz, ry], idx) => {
      const y = idx === 2 ? 0.85 : 0.3;
      const bale = this.addPastureBox(group, hx, y, hz, 1.05, 0.58, 0.74, hayMat);
      bale.rotation.y = ry;
    });

    this.syncDynamicSceneArrays();
  }

  private buildDualShopStalls(): void {
    // 左側：牧場商店（售羊毛、買飼料、買綿羊）
    this.ranchShopSignGlow = this.buildSingleShopStall({
      cx: WORLD_CONFIG.ranchShop.centerX,
      cz: WORLD_CONFIG.ranchShop.centerZ,
      rotY: WORLD_CONFIG.ranchShop.rotY,
      awningHex: '#c44d39',
      title: '牧場商店 [E]',
      subtitle: 'WOOL · FEED · SHEEP',
      signBg: '#3c2918',
      signFg: '#ffebc2',
      interactType: INTERACTION_CONFIG.ranchShopTag,
      interactLabel: '開啟牧場售貨商店',
      targetList: this.ranchShopInteractables,
      kind: 'ranch',
    });

    // 右側：家具建材店（買家具、小屋擴建）
    this.buildShopSignGlow = this.buildSingleShopStall({
      cx: WORLD_CONFIG.buildShop.centerX,
      cz: WORLD_CONFIG.buildShop.centerZ,
      rotY: WORLD_CONFIG.buildShop.rotY,
      awningHex: '#4b7e57',
      title: '家具建材店 [E]',
      subtitle: 'BUILD · DECOR · EXPAND',
      signBg: '#1f3325',
      signFg: '#f4f8dd',
      interactType: INTERACTION_CONFIG.buildShopTag,
      interactLabel: '開啟家具建材店',
      targetList: this.buildShopInteractables,
      kind: 'build',
    });
  }

  private buildSingleShopStall(opts: {
    cx: number;
    cz: number;
    rotY: number;
    awningHex: string;
    title: string;
    subtitle: string;
    signBg: string;
    signFg: string;
    interactType: string;
    interactLabel: string;
    targetList: THREE.Object3D[];
    kind: 'ranch' | 'build';
  }): THREE.MeshStandardMaterial {
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.78, metalness: 0 }),
    );
    const darkWoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x613f22, roughness: 0.82, metalness: 0 }),
    );
    const awningMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.createAwningTexture(opts.awningHex),
        roughness: 0.88,
        metalness: 0,
      }),
    );
    const crateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc29359, roughness: 0.84, metalness: 0 }),
    );

    const group = new THREE.Group();
    group.position.set(opts.cx, 0, opts.cz);
    group.rotation.y = opts.rotY;
    this.scene.add(group);

    // 售貨台主體 + 旋轉後水平包圍碰撞盒
    this.addMeshBox(group, 0, 0.52, 0, 2.8, 1.04, 1.3, woodMat);
    this.addMeshBox(group, 0, 1.07, 0.04, 3.05, 0.1, 1.5, darkWoodMat);
    const c = Math.abs(Math.cos(opts.rotY));
    const s = Math.abs(Math.sin(opts.rotY));
    const effHalfW = c * 1.52 + s * 0.78;
    const effHalfD = s * 1.52 + c * 0.78;
    this.colliders.push({
      minX: opts.cx - effHalfW,
      maxX: opts.cx + effHalfW,
      minY: 0,
      maxY: 1.4,
      minZ: opts.cz - effHalfD,
      maxZ: opts.cz + effHalfD,
    });

    // 四角立柱與遮陽條紋布棚
    for (const sx of [-1, 1]) {
      this.addMeshBox(group, sx * 1.28, 1.85, -0.5, 0.14, 1.65, 0.14, darkWoodMat);
      this.addMeshBox(group, sx * 1.28, 1.75, 0.52, 0.14, 1.45, 0.14, darkWoodMat);
    }
    const awningGeo = this.trackGeo(new THREE.BoxGeometry(3.35, 0.12, 1.95));
    const awning = new THREE.Mesh(awningGeo, awningMat);
    awning.position.set(0, 2.52, 0.08);
    awning.rotation.x = 0.22;
    awning.castShadow = !this.isSoftwareGl;
    awning.receiveShadow = true;
    group.add(awning);

    // 看板（面向出生點 +Z）
    const signTex = this.createSignTexture(opts.title, opts.subtitle, opts.signBg, opts.signFg);
    const signMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        roughness: 0.65,
        emissive: opts.kind === 'ranch' ? 0x3b2a14 : 0x1b3a24,
        emissiveIntensity: 0.25,
      }),
    );
    this.addMeshBox(group, 0, 2.95, 0.25, 2.55, 0.58, 0.1, signMat);

    if (opts.kind === 'ranch') {
      // 牧場商店陳列：木箱 + 羊毛球 + 飼料麻袋 + 金幣
      this.addMeshBox(group, -0.78, 1.28, 0, 0.82, 0.34, 0.66, crateMat);
      const woolGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.18, 1));
      const woolMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfbf6ea, roughness: 0.94 }));
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(woolGeo, woolMat);
        w.position.set(-0.98 + i * 0.2, 1.56 + (i === 1 ? 0.08 : 0), i === 1 ? -0.08 : 0.08);
        group.add(w);
      }
      const sackMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdcc592, roughness: 0.94, metalness: 0 }),
      );
      const sack = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 12, 10)), sackMat);
      sack.scale.set(1.0, 1.25, 0.85);
      sack.position.set(0.65, 1.38, 0);
      sack.castShadow = !this.isSoftwareGl;
      group.add(sack);

      const goldMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xeeb93c, metalness: 0.82, roughness: 0.25 }),
      );
      const coinGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 14));
      for (let i = 0; i < 3; i++) {
        const coin = new THREE.Mesh(coinGeo, goldMat);
        coin.position.set(0.05 + i * 0.08, 1.15 + i * 0.04, 0.25);
        group.add(coin);
      }
    } else {
      // 家具建材店陳列：小木箱 + 建築藍圖 + 暖光桌燈 + 堆疊木板
      this.addMeshBox(group, -0.78, 1.34, 0, 0.44, 0.44, 0.44, crateMat);
      this.addMeshBox(group, -0.78, 1.34, 0.23, 0.48, 0.06, 0.04, darkWoodMat);

      const blueprintMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3a73a8, roughness: 0.72, metalness: 0 }),
      );
      const bp = this.addMeshBox(group, 0.04, 1.13, 0.12, 0.78, 0.02, 0.56, blueprintMat);
      bp.rotation.y = 0.16;

      // 堆疊木料
      this.addMeshBox(group, 0.8, 1.18, -0.1, 0.72, 0.12, 0.28, crateMat);
      this.addMeshBox(group, 0.78, 1.3, -0.05, 0.7, 0.12, 0.26, woodMat);

      // 小提燈擺飾
      const metalMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3a342e, roughness: 0.35, metalness: 0.75 }),
      );
      const glowMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff0c9,
          emissive: 0xffc066,
          emissiveIntensity: 1.25,
          roughness: 0.35,
        }),
      );
      this.addMeshBox(group, -0.32, 1.16, -0.26, 0.2, 0.07, 0.2, metalMat);
      this.addMeshBox(group, -0.32, 1.3, -0.26, 0.16, 0.22, 0.16, glowMat);
      this.addMeshBox(group, -0.32, 1.44, -0.26, 0.22, 0.05, 0.22, metalMat);
    }

    // 寬鬆 Raycast 感應箱
    const hitGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 2.7, 1.8));
    const hitMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const hitBox = new THREE.Mesh(hitGeo, hitMat);
    hitBox.position.set(0, 1.35, 0.05);
    hitBox.userData = {
      interactType: opts.interactType,
      interactLabel: opts.interactLabel,
    };
    group.add(hitBox);
    opts.targetList.push(hitBox);

    return signMat;
  }

  private buildSurroundingNature(): void {
    // 遠方起伏山丘環（自然封閉地平線，避免空洞邊界）
    const hillGeo = this.trackGeo(new THREE.SphereGeometry(1, 14, 10));
    const hillMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6f9952, roughness: 0.96, metalness: 0 }),
    );
    const hillCount = 16;
    const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < hillCount; i++) {
      const angle = (i / hillCount) * Math.PI * 2;
      const dist = 48 + (i % 3) * 6;
      dummy.position.set(Math.cos(angle) * dist, -4.5, Math.sin(angle) * dist);
      dummy.scale.set(16 + (i % 4) * 3.5, 6.5 + (i % 3) * 2.5, 14 + ((i + 1) % 3) * 3);
      dummy.rotation.y = angle;
      dummy.updateMatrix();
      hillInst.setMatrixAt(i, dummy.matrix);
    }
    hillInst.instanceMatrix.needsUpdate = true;
    hillInst.computeBoundingSphere();
    this.scene.add(hillInst);

    // Instanced 風格化松樹與闊葉樹（避免單一平面空曠）
    const treePositions: [number, number, number][] = [];
    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const dist = 21 + rand() * 20;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      // 避開農舍、牧場與出生點後方雙店鋪區域
      if (x > -16 && x < 18 && z > -16 && z < 16) continue;
      if (Math.abs(x) < 7.8 && z > 8 && z < 23) continue;
      treePositions.push([x, z, 0.85 + rand() * 0.45]);
    }

    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 2.2, 8));
    const trunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b4b2f, roughness: 0.92 }),
    );
    const canopyLowGeo = this.trackGeo(new THREE.ConeGeometry(1.75, 2.8, 8));
    const canopyTopGeo = this.trackGeo(new THREE.ConeGeometry(1.25, 2.4, 8));
    const canopyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const canopiesLow = new THREE.InstancedMesh(canopyLowGeo, canopyMat, treePositions.length);
    const canopiesTop = new THREE.InstancedMesh(canopyTopGeo, canopyMat, treePositions.length);
    trunks.castShadow = !this.isSoftwareGl;
    canopiesLow.castShadow = !this.isSoftwareGl;
    canopiesTop.castShadow = !this.isSoftwareGl;
    trunks.receiveShadow = true;

    const greenShades = [0x4c7c3e, 0x5c8c42, 0x3f6e39, 0x689649];
    const tmpColor = new THREE.Color();

    treePositions.forEach(([x, z, s], i) => {
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.position.set(x, 1.1 * s, z);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 3.0 * s, z);
      dummy.updateMatrix();
      canopiesLow.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 4.45 * s, z);
      dummy.updateMatrix();
      canopiesTop.setMatrixAt(i, dummy.matrix);

      tmpColor.setHex(greenShades[i % greenShades.length]);
      canopiesLow.setColorAt(i, tmpColor);
      tmpColor.offsetHSL(0.01, 0.02, 0.04);
      canopiesTop.setColorAt(i, tmpColor);
    });

    trunks.instanceMatrix.needsUpdate = true;
    canopiesLow.instanceMatrix.needsUpdate = true;
    canopiesTop.instanceMatrix.needsUpdate = true;
    if (canopiesLow.instanceColor) canopiesLow.instanceColor.needsUpdate = true;
    if (canopiesTop.instanceColor) canopiesTop.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopiesLow.computeBoundingSphere();
    canopiesTop.computeBoundingSphere();
    this.scene.add(trunks, canopiesLow, canopiesTop);

    // 散布小花草點綴地面
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.45, 0));
    const rockMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8e918b, roughness: 0.94 }),
    );
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 14);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.4;
      const d = 17 + (i % 4) * 3.2;
      const rs = 0.7 + (i % 3) * 0.35;
      dummy.position.set(Math.cos(a) * d, 0.2 * rs, Math.sin(a) * d);
      dummy.scale.set(rs * 1.2, rs * 0.7, rs);
      dummy.rotation.set(rand(), rand(), rand());
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.computeBoundingSphere();
    this.scene.add(rockInst);

    // 圓潤灌木叢點綴草原與道路外圍，提升地貌層次
    const bushGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.65, 1));
    const bushMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4f7d3a, roughness: 0.92 }),
    );
    const bushSpots: [number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (rand() - 0.5) * 0.2;
      const d = 18.5 + rand() * 11;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (x > -17 && x < 22 && z > -16 && z < 8) continue;
      if (Math.abs(x) < 7.2 && z > 8 && z < 21) continue;
      bushSpots.push([x, z, 0.75 + rand() * 0.55]);
    }
    if (bushSpots.length > 0) {
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushSpots.length);
      bushSpots.forEach(([x, z, s], i) => {
        dummy.position.set(x, 0.32 * s, z);
        dummy.scale.set(s * 1.35, s * 0.78, s * 1.2);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.updateMatrix();
        bushInst.setMatrixAt(i, dummy.matrix);
      });
      bushInst.instanceMatrix.needsUpdate = true;
      bushInst.computeBoundingSphere();
      this.scene.add(bushInst);
    }
  }

  private buildSwayingFlora(): void {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const isClearMeadowSpot = (x: number, z: number): boolean => {
      // 避開最大農舍 Lv.3 與門廊
      if (x > -17.0 && x < -2.0 && z > -14.8 && z < 2.2) return false;
      // 避開最大牧場 Lv.3 內圍
      if (x > 0.6 && x < 21.4 && z > -15.4 && z < 2.1) return false;
      // 避開出生點廣場與雙店鋪區域
      if (Math.abs(x) < 6.4 && z > 8.6 && z < 18.8) return false;
      // 避開中央步道走廊
      if (Math.abs(x) < 2.6 && z > 2.2 && z < 11.5) return false;
      if (x > -10.5 && x < 7.0 && z > 1.2 && z < 6.6) return false;
      return true;
    };

    for (let i = 0; i < 240 && this.grassTuftData.length < 110; i++) {
      const a = rand() * Math.PI * 2;
      const d = 4.5 + Math.sqrt(rand()) * 27;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!isClearMeadowSpot(x, z)) continue;
      this.grassTuftData.push({
        x,
        z,
        s: 0.72 + rand() * 0.58,
        ry: rand() * Math.PI * 2,
        phase: rand() * Math.PI * 2,
      });
    }

    for (let i = 0; i < 220 && this.flowerData.length < 72; i++) {
      const a = rand() * Math.PI * 2;
      const d = 5.0 + Math.sqrt(rand()) * 25;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!isClearMeadowSpot(x, z)) continue;
      this.flowerData.push({
        x,
        z,
        s: 0.8 + rand() * 0.45,
        ry: rand() * Math.PI * 2,
        phase: rand() * Math.PI * 2,
      });
    }

    const bladeGeo = this.trackGeo(new THREE.ConeGeometry(0.09, 0.44, 4));
    bladeGeo.translate(0, 0.22, 0);
    const bladeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x629642, roughness: 0.9, metalness: 0 }),
    );
    if (this.grassTuftData.length > 0) {
      this.grassTuftInst = new THREE.InstancedMesh(bladeGeo, bladeMat, this.grassTuftData.length);
      this.grassTuftInst.frustumCulled = false;
      this.scene.add(this.grassTuftInst);
    }

    const flowerGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.11, 0));
    flowerGeo.translate(0, 0.26, 0);
    const flowerMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0 }),
    );
    const flowerPalette = [0xf7d046, 0xfff8e6, 0xf2a7bd, 0xcab0f2];
    const tmpColor = new THREE.Color();
    if (this.flowerData.length > 0) {
      this.flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, this.flowerData.length);
      this.flowerInst.frustumCulled = false;
      for (let i = 0; i < this.flowerData.length; i++) {
        tmpColor.setHex(flowerPalette[i % flowerPalette.length]);
        this.flowerInst.setColorAt(i, tmpColor);
      }
      if (this.flowerInst.instanceColor) this.flowerInst.instanceColor.needsUpdate = true;
      this.scene.add(this.flowerInst);
    }
  }

  private buildRainField(): void {
    const rainCount = 460;
    const positions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 38;
      positions[i * 3 + 1] = Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 38;
    }
    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xcfe4ff,
        size: 0.16,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.rainPositions = positions;
    this.rainField = new THREE.Points(geo, mat);
    this.rainField.frustumCulled = false;
    this.rainField.visible = false;
    this.scene.add(this.rainField);
  }

  getGroundHeightAt(x: number, z: number): number {
    let best = 0;
    for (const zone of this.floorZones) {
      if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
        if (zone.height > best) best = zone.height;
      }
    }
    return best;
  }

  getNightFactor(): number {
    return this.lastNightFactor;
  }

  update(
    dt: number,
    elapsed: number,
    ranchShopTargeted: boolean,
    buildShopTargeted: boolean,
    timeOfDay: number,
    weather: WeatherType = 'sunny',
    focusPos?: THREE.Vector3,
  ): void {
    if (this.cloudGroup) {
      const driftSpeed = weather === 'rainy' ? 0.09 : weather === 'cloudy' ? 0.06 : 0.03;
      this.cloudGroup.position.x = Math.sin(elapsed * driftSpeed) * 6;
    }

    // 平滑過渡天氣參數
    const targetRain = weather === 'rainy' ? 1 : 0;
    const targetCloud = weather === 'cloudy' ? 1 : weather === 'rainy' ? 1 : 0;
    this.rainBlend = THREE.MathUtils.damp(this.rainBlend, targetRain, 1.8, dt);
    this.cloudBlend = THREE.MathUtils.damp(this.cloudBlend, targetCloud, 1.4, dt);

    // 動態搖曳地面花草（陰雨微風振幅加大）
    const windAmp = 0.09 + this.cloudBlend * 0.06 + this.rainBlend * 0.08;
    const windSpeed = 1.9 + this.rainBlend * 1.4;
    if (this.grassTuftInst) {
      for (let i = 0; i < this.grassTuftData.length; i++) {
        const item = this.grassTuftData[i];
        const sway = Math.sin(elapsed * windSpeed + item.phase) * windAmp;
        this.swayDummy.position.set(item.x, 0, item.z);
        this.swayDummy.rotation.set(sway * 0.65, item.ry, sway);
        this.swayDummy.scale.setScalar(item.s);
        this.swayDummy.updateMatrix();
        this.grassTuftInst.setMatrixAt(i, this.swayDummy.matrix);
      }
      this.grassTuftInst.instanceMatrix.needsUpdate = true;
    }
    if (this.flowerInst) {
      for (let i = 0; i < this.flowerData.length; i++) {
        const item = this.flowerData[i];
        const sway = Math.sin(elapsed * (windSpeed * 0.9) + item.phase) * (windAmp * 0.85);
        this.swayDummy.position.set(item.x, 0, item.z);
        this.swayDummy.rotation.set(sway * 0.6, item.ry, sway);
        this.swayDummy.scale.setScalar(item.s);
        this.swayDummy.updateMatrix();
        this.flowerInst.setMatrixAt(i, this.swayDummy.matrix);
      }
      this.flowerInst.instanceMatrix.needsUpdate = true;
    }

    // 細雨粒子動畫（跟隨玩家水平座標）
    if (this.rainField && this.rainPositions) {
      const rMat = this.rainField.material as THREE.PointsMaterial;
      rMat.opacity = this.rainBlend * 0.68;
      this.rainField.visible = this.rainBlend > 0.02;
      if (this.rainField.visible) {
        const cx = focusPos?.x ?? 0;
        const cz = focusPos?.z ?? 0;
        this.rainField.position.set(cx, 0, cz);
        const pos = this.rainPositions;
        for (let i = 0; i < pos.length; i += 3) {
          pos[i] += dt * 1.4;
          pos[i + 1] -= dt * 15.5;
          if (pos[i + 1] < 0) {
            pos[i] = (Math.random() - 0.5) * 38;
            pos[i + 1] = 16 + Math.random() * 4;
            pos[i + 2] = (Math.random() - 0.5) * 38;
          }
        }
        (this.rainField.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    // 計算晝夜弧線（0.25 = 日出, 0.5 = 正午, 0.75 = 日落, 0.0 = 午夜）
    const sunAngle = (timeOfDay - 0.25) * Math.PI * 2;
    const elevation = Math.sin(sunAngle); // -1..1
    const dayFactor = THREE.MathUtils.smoothstep(elevation, -0.18, 0.35);
    const duskFactor = Math.max(0, 1 - Math.abs(elevation - 0.04) / 0.28);
    const nightFactor = 1 - dayFactor;
    this.lastNightFactor = nightFactor;

    // 太陽與月亮圓盤軌道（陰雨時隱入雲後）
    if (this.sunDisc) {
      this.sunDisc.position.set(Math.cos(sunAngle) * 58, elevation * 54, -46);
      this.sunDisc.visible = elevation > -0.15 && this.cloudBlend < 0.75;
    }
    if (this.moonDisc) {
      this.moonDisc.position.set(-Math.cos(sunAngle) * 58, -elevation * 50, -46);
      this.moonDisc.visible = elevation < 0.2 && this.rainBlend < 0.75;
    }
    if (this.starField) {
      const starMat = this.starField.material as THREE.PointsMaterial;
      starMat.opacity = Math.max(0, (nightFactor - 0.25) / 0.75) * 0.9 * (1 - this.cloudBlend * 0.85);
    }

    // 雲層色溫
    if (this.cloudMat) {
      this.tmpCloudColor.setHex(0xffffff).lerp(new THREE.Color(0x9ca9b8), this.cloudBlend * 0.68);
      if (this.rainBlend > 0.01) {
        this.tmpCloudColor.lerp(new THREE.Color(0x6b7785), this.rainBlend * 0.55);
      }
      this.cloudMat.color.copy(this.tmpCloudColor);
    }

    // 天空與霧色漸變：晴/暮/夜 + 多雲/細雨灰藍濾鏡
    this.tmpSkyColor.setHex(0x16223b).lerp(new THREE.Color(0x9fd2f2), dayFactor);
    if (duskFactor > 0.01) {
      this.tmpSkyColor.lerp(new THREE.Color(0xe69668), duskFactor * 0.65 * (1 - this.cloudBlend * 0.65));
    }
    if (this.cloudBlend > 0.01) {
      const overcast = new THREE.Color(this.rainBlend > 0.4 ? 0x5c6f82 : 0x8ea4b5);
      this.tmpSkyColor.lerp(overcast, this.cloudBlend * 0.56 * dayFactor + this.rainBlend * 0.2);
    }
    this.scene.background = this.tmpSkyColor;

    this.tmpFogColor.copy(this.tmpSkyColor).lerp(new THREE.Color(0xd5e8f5), dayFactor * 0.2 * (1 - this.cloudBlend * 0.6));
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.tmpFogColor);
      this.scene.fog.density = 0.014 + nightFactor * 0.008 + this.rainBlend * 0.007;
    }

    // 主光源與半球光色溫變化
    const sunWeatherDim = 1 - this.cloudBlend * 0.28 - this.rainBlend * 0.24;
    if (this.sunLight) {
      if (elevation >= -0.05) {
        this.sunLight.position.set(Math.cos(sunAngle) * 28, Math.max(8, elevation * 34), 16);
        this.tmpSunColor.setHex(0xfff1d4).lerp(new THREE.Color(0xff9f59), duskFactor * 0.75);
        if (this.cloudBlend > 0.01) {
          this.tmpSunColor.lerp(new THREE.Color(0xc5d4e2), this.cloudBlend * 0.55);
        }
        this.sunLight.color.copy(this.tmpSunColor);
        this.sunLight.intensity = (0.6 + dayFactor * 1.65) * sunWeatherDim;
      } else {
        this.sunLight.position.set(-Math.cos(sunAngle) * 24, 24, -14);
        this.sunLight.color.setHex(0x92b4f2);
        this.sunLight.intensity = 0.55 * (1 - this.rainBlend * 0.2);
      }
    }
    if (this.hemiLight) {
      this.tmpHemiSky.setHex(0x2d3f6b).lerp(new THREE.Color(0xd9efff), dayFactor);
      this.tmpHemiGround.setHex(0x22291e).lerp(new THREE.Color(0x6f7443), dayFactor);
      this.hemiLight.color.copy(this.tmpHemiSky);
      this.hemiLight.groundColor.copy(this.tmpHemiGround);
      this.hemiLight.intensity = 0.35 + dayFactor * 0.6 * (1 - this.rainBlend * 0.15);
    }
    if (this.rimLight) {
      this.rimLight.intensity = 0.25 + dayFactor * 0.3;
    }

    // 屋內燈籠夜晚與陰雨天更明亮溫馨
    if (this.lanternLight) {
      const flicker = Math.sin(elapsed * 4.2) * 0.45;
      this.lanternLight.intensity = 5.0 + Math.max(nightFactor, this.rainBlend * 0.45) * 6.5 + flicker;
    }
    const baseGlow = 0.2 + Math.max(nightFactor, this.rainBlend * 0.35) * 0.42;
    if (this.ranchShopSignGlow) {
      const target = ranchShopTargeted ? baseGlow + 0.42 : baseGlow;
      this.ranchShopSignGlow.emissiveIntensity = THREE.MathUtils.damp(
        this.ranchShopSignGlow.emissiveIntensity,
        target,
        10,
        dt,
      );
    }
    if (this.buildShopSignGlow) {
      const target = buildShopTargeted ? baseGlow + 0.42 : baseGlow;
      this.buildShopSignGlow.emissiveIntensity = THREE.MathUtils.damp(
        this.buildShopSignGlow.emissiveIntensity,
        target,
        10,
        dt,
      );
    }
  }

  dispose(): void {
    for (const g of this.pastureGeometries) g.dispose();
    for (const g of this.houseGeometries) g.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
  }

  private addMeshBox(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private addWallWithCollider(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
  ): void {
    this.addMeshBox(parent, x, y, z, w, h, d, material);
    this.colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private trackTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.maxAnisotropy;
    this.textures.push(tex);
    return tex;
  }

  private createGrassTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#759f4b';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 650; i++) {
      const x = (i * 97) % 256;
      const y = (i * 151) % 256;
      ctx.fillStyle = i % 3 === 0 ? '#6a9241' : i % 3 === 1 ? '#82ad54' : '#7ea84e';
      ctx.fillRect(x, y, 4 + (i % 5), 6 + (i % 4));
    }
    return this.trackTex(canvas);
  }

  private createPastureDirtTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#8fa452';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 400; i++) {
      const x = (i * 73) % 256;
      const y = (i * 139) % 256;
      ctx.fillStyle = i % 4 === 0 ? '#b29463' : '#7f9946';
      ctx.globalAlpha = i % 4 === 0 ? 0.45 : 0.35;
      ctx.beginPath();
      ctx.arc(x, y, 6 + (i % 8), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return this.trackTex(canvas);
  }

  private createWoodPlankTexture(baseColor: string, seamColor: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 256, 256);

    const rows = 6;
    const rowH = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      ctx.fillStyle = seamColor;
      ctx.fillRect(0, y, 256, 3);
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = r % 2 === 0 ? '#ffffff' : '#3d220a';
      ctx.fillRect(0, y + 3, 256, rowH - 3);
      ctx.globalAlpha = 1;
    }
    return this.trackTex(canvas);
  }

  private createStoneTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#8b8c86';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#60615b';
    ctx.lineWidth = 4;

    for (let row = 0; row < 4; row++) {
      const y = row * 32;
      const offset = row % 2 === 0 ? 0 : 28;
      for (let x = -32; x < 288; x += 64) {
        ctx.fillStyle = (row + x) % 3 === 0 ? '#979890' : '#80817b';
        ctx.fillRect(x + offset + 2, y + 2, 60, 28);
        ctx.strokeRect(x + offset, y, 64, 32);
      }
    }
    return this.trackTex(canvas);
  }

  private createRoofShingleTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#a44734';
    ctx.fillRect(0, 0, 256, 256);

    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      const offset = row % 2 === 0 ? 0 : 16;
      for (let x = -16; x < 272; x += 32) {
        ctx.fillStyle = (row * 3 + x) % 2 === 0 ? '#b2513c' : '#943c2b';
        ctx.fillRect(x + offset + 1, y + 1, 30, 30);
      }
      ctx.fillStyle = '#6f2c1f';
      ctx.fillRect(0, y, 256, 3);
    }
    return this.trackTex(canvas);
  }

  private createAwningTexture(primaryHex = '#c44d39'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const stripes = 8;
    const w = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? primaryHex : '#f7edd4';
      ctx.fillRect(i * w, 0, w, 128);
    }
    return this.trackTex(canvas);
  }

  private createSignTexture(
    title: string,
    subtitle: string,
    bgHex: string,
    fgHex: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 128);

    ctx.strokeStyle = '#d9b56c';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = fgHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 46px "Noto Sans TC", sans-serif';
    ctx.fillText(title, 256, 52);

    ctx.fillStyle = '#e5cf9b';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 96);

    const tex = this.trackTex(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private createPathTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#c4a778';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 360; i++) {
      const x = (i * 83) % 256;
      const y = (i * 149) % 256;
      const r = 2 + (i % 5);
      ctx.fillStyle = i % 3 === 0 ? '#b29364' : i % 3 === 1 ? '#d2b88b' : '#9c835c';
      ctx.globalAlpha = i % 3 === 2 ? 0.35 : 0.45;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const tex = this.trackTex(canvas);
    tex.repeat.set(1, 2);
    return tex;
  }
}
