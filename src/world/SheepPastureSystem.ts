import * as THREE from 'three';
import {
  ECONOMY_CONFIG,
  getWoolVariantInfo,
  INTERACTION_CONFIG,
  SHEEP_VARIANTS,
  type SheepVariant,
} from '../config/economyConfig';
import type { PastureBounds } from './SceneManager';

export interface SheepStatusSnapshot {
  id: string;
  variant: SheepVariant;
  variantName: string;
  woolName: string;
  woolSellPrice: number;
  hunger: number; // 0-100
  woolProgress: number; // 0-100
  readyToShear: boolean;
  isLamb: boolean;
  growthProgress: number; // 0-100
}

interface SheepEntity {
  id: string;
  variant: SheepVariant;
  group: THREE.Group;
  woolGroup: THREE.Group;
  woolMat: THREE.MeshStandardMaterial;
  headGroup: THREE.Group;
  legs: THREE.Mesh[];
  hitMesh: THREE.Mesh;
  shearBadge: THREE.Sprite;
  hungryBadge: THREE.Sprite;
  hunger: number;
  woolProgress: number;
  isLamb: boolean;
  growthProgress: number;
  targetX: number;
  targetZ: number;
  pauseTimer: number;
  walkPhase: number;
  grazing: boolean;
  bounceTimer: number;
}

interface WoolBallEntity {
  id: string;
  variant: SheepVariant;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  age: number;
  bobOffset: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

/**
 * 羊群牧場系統：
 * - 支援多色稀有綿羊（白綿羊 / 金毛羊 / 櫻粉羊）與不同毛色羊毛球
 * - 頭頂漂浮狀態圖示（飢餓飼料圖示 / 可剪毛剪刀圖示）
 * - 支援飼料槽自動補食與羊毛集中籃自動收集
 */
export class SheepPastureSystem {
  readonly woolInteractables: THREE.Object3D[] = [];
  readonly sheepInteractables: THREE.Object3D[] = [];

  private readonly scene: THREE.Scene;
  private readonly bounds: PastureBounds;
  private readonly isSoftwareGl: boolean;
  private readonly sheepList: SheepEntity[] = [];
  private readonly sheepById = new Map<string, SheepEntity>();
  private readonly woolBalls = new Map<string, WoolBallEntity>();
  private readonly particles: BurstParticle[] = [];

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly sharedTextures: THREE.Texture[] = [];

  // 共用幾何體
  private readonly coreBodyGeo: THREE.SphereGeometry;
  private readonly woolPuffGeo: THREE.DodecahedronGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly earGeo: THREE.BoxGeometry;
  private readonly legGeo: THREE.CylinderGeometry;
  private readonly eyeGeo: THREE.SphereGeometry;
  private readonly sheepHitGeo: THREE.BoxGeometry;
  private readonly woolBallHitGeo: THREE.SphereGeometry;
  private readonly particleGeo: THREE.DodecahedronGeometry;

  // 共用材質
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly faceMat: THREE.MeshStandardMaterial;
  private readonly hoofMat: THREE.MeshStandardMaterial;
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly woolBallMats: Record<SheepVariant, THREE.MeshStandardMaterial>;
  private readonly hitMat: THREE.MeshBasicMaterial;
  private readonly particleMat: THREE.MeshStandardMaterial;
  private readonly shearSpriteMat: THREE.SpriteMaterial;
  private readonly hungrySpriteMat: THREE.SpriteMaterial;

  private sheepSeq = 1;
  private woolSeq = 1;

  constructor(
    scene: THREE.Scene,
    bounds: PastureBounds,
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.bounds = bounds;
    this.isSoftwareGl = isSoftwareGl;

    this.coreBodyGeo = this.trackGeo(new THREE.SphereGeometry(0.42, 12, 10));
    this.woolPuffGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.28, 1));
    this.headGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.34, 0.48));
    this.earGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.08, 0.14));
    this.legGeo = this.trackGeo(new THREE.CylinderGeometry(0.065, 0.055, 0.56, 8));
    this.eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.032, 6, 6));
    this.sheepHitGeo = this.trackGeo(new THREE.BoxGeometry(1.15, 1.25, 1.55));
    this.woolBallHitGeo = this.trackGeo(new THREE.SphereGeometry(0.48, 8, 8));
    this.particleGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.08, 0));

    this.skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6d6bf, roughness: 0.9, metalness: 0 }),
    );
    this.faceMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.82, metalness: 0 }),
    );
    this.hoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 0.7, metalness: 0.05 }),
    );
    this.eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0f0d0c, roughness: 0.15 }),
    );

    this.woolBallMats = {
      white: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbf6ea, emissive: 0x453b27, emissiveIntensity: 0.08, roughness: 0.92 }),
      ),
      golden: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf5cf68, emissive: 0x8f6212, emissiveIntensity: 0.16, roughness: 0.86 }),
      ),
      pink: this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xf4b6c8, emissive: 0x8c3a56, emissiveIntensity: 0.16, roughness: 0.86 }),
      ),
    };

    this.hitMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    this.particleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff8ea,
        emissive: 0xfff0c4,
        emissiveIntensity: 0.35,
        roughness: 0.85,
      }),
    );

    this.shearSpriteMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.createStatusIconTexture('shear'),
        transparent: true,
        depthTest: false,
      }),
    );
    this.hungrySpriteMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.createStatusIconTexture('hungry'),
        transparent: true,
        depthTest: false,
      }),
    );

    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(this.particleGeo, this.particleMat);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.55 });
    }
  }

  getSheepCount(): number {
    return this.sheepList.length;
  }

  getSheepStatus(id: string): SheepStatusSnapshot | null {
    const s = this.sheepById.get(id);
    if (!s) return null;
    const info = getWoolVariantInfo(s.variant);
    return {
      id: s.id,
      variant: s.variant,
      variantName: s.isLamb ? `小${info.name}` : info.name,
      woolName: info.woolName,
      woolSellPrice: info.sellPrice,
      hunger: Math.round(s.hunger),
      woolProgress: Math.round(s.woolProgress),
      readyToShear: !s.isLamb && s.woolProgress >= 100,
      isLamb: s.isLamb,
      growthProgress: Math.round(s.growthProgress),
    };
  }

  /** 牧場擴建後，確保所有羊隻目標點落在最新圍欄邊界內 */
  syncBoundsAfterUpgrade(): void {
    for (const s of this.sheepList) {
      s.group.position.x = THREE.MathUtils.clamp(s.group.position.x, this.bounds.minX, this.bounds.maxX);
      s.group.position.z = THREE.MathUtils.clamp(s.group.position.z, this.bounds.minZ, this.bounds.maxZ);
      s.targetX = THREE.MathUtils.clamp(s.targetX, this.bounds.minX, this.bounds.maxX);
      s.targetZ = THREE.MathUtils.clamp(s.targetZ, this.bounds.minZ, this.bounds.maxZ);
    }
  }

  setSheepCount(targetCount: number): SheepVariant | null {
    const clamped = Math.min(ECONOMY_CONFIG.maxSheep, Math.max(1, targetCount));
    let lastAddedVariant: SheepVariant | null = null;
    while (this.sheepList.length < clamped) {
      const variant = this.rollRandomVariant();
      this.spawnSheep(variant, false, 72, 22, false);
      lastAddedVariant = variant;
    }
    while (this.sheepList.length > clamped) {
      const removed = this.sheepList.pop()!;
      this.removeSheepEntity(removed);
    }
    return lastAddedVariant;
  }

  /** 自然繁殖：需要至少 2 隻健康成羊且未達牧場上限 */
  tryNaturalBreed(maxSheepCap: number): SheepVariant | null {
    if (this.sheepList.length >= maxSheepCap) return null;
    const healthyAdults = this.sheepList.filter(
      (s) => !s.isLamb && s.hunger >= ECONOMY_CONFIG.breedHungerThreshold,
    );
    if (healthyAdults.length < 2) return null;

    const p1 = healthyAdults[Math.floor(Math.random() * healthyAdults.length)];
    const p2 = healthyAdults[Math.floor(Math.random() * healthyAdults.length)];
    // 有 12% 突變機率誕生金毛/櫻粉小羊，其餘繼承雙親毛色
    let variant: SheepVariant = Math.random() < 0.5 ? p1.variant : p2.variant;
    const mut = Math.random();
    if (mut < 0.04) variant = 'pink';
    else if (mut < 0.12) variant = 'golden';

    this.spawnSheep(
      variant,
      false,
      82,
      0,
      true,
      p1.group.position.x + (Math.random() - 0.5) * 0.8,
      p1.group.position.z + (Math.random() - 0.5) * 0.8,
    );
    this.spawnBurst(p1.group.position.x, 1.1, p1.group.position.z, 8);
    return variant;
  }

  reset(sheepCount: number): void {
    this.clearAllWoolBalls();
    while (this.sheepList.length > 0) {
      const removed = this.sheepList.pop()!;
      this.removeSheepEntity(removed);
    }
    const clamped = Math.min(ECONOMY_CONFIG.maxSheep, Math.max(1, sheepCount));
    for (let i = 0; i < clamped; i++) {
      const isStarterReady = i < ECONOMY_CONFIG.initialReadyWoolSheepCount;
      // 開局保底第 2 隻為稀有金毛羊，讓玩家立刻體驗多色綿羊特色
      const variant: SheepVariant = i === 1 ? 'golden' : i === 0 ? 'white' : this.rollRandomVariant();
      this.spawnSheep(
        variant,
        isStarterReady,
        isStarterReady ? 85 : 52 + (i % 3) * 14,
        isStarterReady ? 100 : 35 + (i % 3) * 20,
        false,
      );
    }
  }

  feedSheep(id: string): { ok: boolean; hungerAfter: number } {
    const s = this.sheepById.get(id);
    if (!s) return { ok: false, hungerAfter: 0 };
    s.hunger = Math.min(ECONOMY_CONFIG.hungerMax, s.hunger + ECONOMY_CONFIG.feedRestoreAmount);
    s.bounceTimer = 0.45;
    s.grazing = true;
    this.spawnBurst(s.group.position.x, 1.05, s.group.position.z, 6);
    return { ok: true, hungerAfter: Math.round(s.hunger) };
  }

  /** 自動飼料槽使用：從範圍內找出最飢餓的 1 隻羊並餵食 */
  feedOneHungrySheepNear(
    x: number,
    z: number,
    radius: number,
    threshold: number,
    restoreAmount: number,
  ): boolean {
    const rSq = radius * radius;
    let best: SheepEntity | null = null;
    for (const s of this.sheepList) {
      if (s.hunger >= threshold) continue;
      const dx = s.group.position.x - x;
      const dz = s.group.position.z - z;
      if (dx * dx + dz * dz > rSq) continue;
      if (!best || s.hunger < best.hunger) {
        best = s;
      }
    }
    if (!best) return false;
    best.hunger = Math.min(ECONOMY_CONFIG.hungerMax, best.hunger + restoreAmount);
    best.bounceTimer = 0.45;
    best.grazing = true;
    best.targetX = THREE.MathUtils.clamp(x + (Math.random() - 0.5) * 1.6, this.bounds.minX, this.bounds.maxX);
    best.targetZ = THREE.MathUtils.clamp(z + (Math.random() - 0.5) * 1.6, this.bounds.minZ, this.bounds.maxZ);
    this.spawnBurst(best.group.position.x, 1.05, best.group.position.z, 5);
    this.spawnBurst(x, 0.72, z, 3);
    return true;
  }

  shearSheep(id: string): SheepVariant | null {
    const s = this.sheepById.get(id);
    if (!s || s.isLamb || s.woolProgress < 100) return null;
    s.woolProgress = 0;
    s.bounceTimer = 0.5;

    const dropAngle = s.group.rotation.y + Math.PI * 0.5;
    const wx = THREE.MathUtils.clamp(
      s.group.position.x + Math.sin(dropAngle) * 0.72,
      this.bounds.minX + 0.35,
      this.bounds.maxX - 0.35,
    );
    const wz = THREE.MathUtils.clamp(
      s.group.position.z + Math.cos(dropAngle) * 0.72,
      this.bounds.minZ + 0.35,
      this.bounds.maxZ - 0.35,
    );
    if (this.woolBalls.size < ECONOMY_CONFIG.maxWoolBallsOnGround) {
      this.spawnWoolBallAt(wx, wz, s.variant);
    }
    this.spawnBurst(s.group.position.x, 0.9, s.group.position.z, 10);
    return s.variant;
  }

  collectWoolBall(id: string): SheepVariant | null {
    const ball = this.woolBalls.get(id);
    if (!ball) return null;

    const variant = ball.variant;
    this.spawnBurst(ball.group.position.x, ball.group.position.y + 0.25, ball.group.position.z, 6);
    this.scene.remove(ball.group);
    this.scene.remove(ball.hitMesh);
    const idx = this.woolInteractables.indexOf(ball.hitMesh);
    if (idx !== -1) this.woolInteractables.splice(idx, 1);
    this.woolBalls.delete(id);
    return variant;
  }

  /** 羊毛集中籃使用：自動吸取範圍內掉落的羊毛球 */
  collectWoolBallsNear(x: number, z: number, radius: number): SheepVariant[] {
    const rSq = radius * radius;
    const idsToCollect: string[] = [];
    for (const ball of this.woolBalls.values()) {
      const dx = ball.group.position.x - x;
      const dz = ball.group.position.z - z;
      if (dx * dx + dz * dz <= rSq) {
        idsToCollect.push(ball.id);
      }
    }
    const collected: SheepVariant[] = [];
    for (const id of idsToCollect) {
      const v = this.collectWoolBall(id);
      if (v) collected.push(v);
    }
    if (collected.length > 0) {
      this.spawnBurst(x, 0.78, z, 6);
    }
    return collected;
  }

  clearAllWoolBalls(): void {
    for (const ball of this.woolBalls.values()) {
      this.scene.remove(ball.group);
      this.scene.remove(ball.hitMesh);
    }
    this.woolBalls.clear();
    this.woolInteractables.length = 0;
  }

  advanceOvernight(
    woolBonusFed: number,
    woolBonusHungry: number,
    hungerDrain: number,
    maxSheepCap: number = ECONOMY_CONFIG.maxSheep,
  ): { newlyReady: number; grownUpCount: number; bornVariant: SheepVariant | null } {
    let newlyReady = 0;
    let grownUpCount = 0;
    for (const s of this.sheepList) {
      if (s.isLamb) {
        const gBonus =
          s.hunger > 0
            ? ECONOMY_CONFIG.overnightLambGrowthFed
            : ECONOMY_CONFIG.overnightLambGrowthHungry;
        s.growthProgress = Math.min(100, s.growthProgress + gBonus);
        if (s.growthProgress >= 100) {
          s.isLamb = false;
          s.woolProgress = 40;
          grownUpCount++;
        }
      } else {
        const wasReady = s.woolProgress >= 100;
        const bonus = s.hunger > 0 ? woolBonusFed : woolBonusHungry;
        s.woolProgress = Math.min(100, s.woolProgress + bonus);
        if (!wasReady && s.woolProgress >= 100) {
          newlyReady++;
        }
      }
      s.hunger = Math.max(0, s.hunger - hungerDrain);
      s.bounceTimer = 0.35;
    }

    // 過夜若有足夠健康成羊與空間，自然誕生 1 隻小羊
    const bornVariant = this.tryNaturalBreed(maxSheepCap);
    return { newlyReady, grownUpCount, bornVariant };
  }

  update(
    dt: number,
    elapsed: number,
    targetedSheepId: string | null,
    targetedWoolId: string | null,
    woolGrowthMultiplier = 1.0,
    onLambGrown?: (variant: SheepVariant) => void,
  ): void {
    for (const s of this.sheepList) {
      // 1. 飽食度衰減、小羊成長與成羊毛量成長
      s.hunger = Math.max(0, s.hunger - ECONOMY_CONFIG.hungerDrainPerSec * dt);
      if (s.isLamb) {
        const growStep =
          s.hunger > 0
            ? ECONOMY_CONFIG.lambGrowPerSecFed
            : ECONOMY_CONFIG.lambGrowPerSecHungry;
        s.growthProgress = Math.min(100, s.growthProgress + growStep * dt * woolGrowthMultiplier);
        if (s.growthProgress >= 100) {
          s.isLamb = false;
          s.woolProgress = 35;
          s.bounceTimer = 0.5;
          this.spawnBurst(s.group.position.x, 1.0, s.group.position.z, 9);
          onLambGrown?.(s.variant);
        }
      } else {
        const growRate =
          (s.hunger > 0
            ? ECONOMY_CONFIG.woolGrowPerSecFed
            : ECONOMY_CONFIG.woolGrowPerSecHungry) * woolGrowthMultiplier;
        if (s.woolProgress < 100) {
          s.woolProgress = Math.min(100, s.woolProgress + growRate * dt);
        }
      }

      // 2. 體型與羊毛視覺變化（小羊縮小可愛比例、頭部略大）
      const growthRatio = s.isLamb ? 0.15 : s.woolProgress / 100;
      const puffScale = 0.42 + growthRatio * 0.68;
      s.woolGroup.scale.set(puffScale, puffScale * 0.96, puffScale * 1.02);
      const bodyScale = s.isLamb ? 0.56 + (s.growthProgress / 100) * 0.24 : 1.0;
      s.headGroup.scale.setScalar(s.isLamb ? 1.24 : 1.0);

      // 3. 頭頂漂浮狀態圖示（可剪毛 / 飢餓）
      const isReady = !s.isLamb && s.woolProgress >= 100;
      const isHungry = s.hunger < 45;
      const floatY = (s.isLamb ? 1.75 : 1.92) + Math.sin(elapsed * 3.1 + s.walkPhase) * 0.08;
      s.shearBadge.visible = isReady;
      s.hungryBadge.visible = isHungry;
      if (isReady && isHungry) {
        s.shearBadge.position.set(-0.28, floatY, 0);
        s.hungryBadge.position.set(0.28, floatY, 0);
      } else if (isReady) {
        s.shearBadge.position.set(0, floatY, 0);
      } else if (isHungry) {
        s.hungryBadge.position.set(0, floatY, 0);
      }

      // 高亮提示
      const isTargeted = s.id === targetedSheepId;
      const baseGlow = s.variant === 'white' ? 0.02 : 0.1;
      const targetEmissive = isTargeted
        ? 0.36
        : isReady
          ? 0.16 + Math.sin(elapsed * 3.5) * 0.05
          : baseGlow;
      s.woolMat.emissiveIntensity = THREE.MathUtils.damp(
        s.woolMat.emissiveIntensity,
        targetEmissive,
        10,
        dt,
      );

      // 4. 漫遊與吃草 AI（小羊步伐較快活潑）
      if (s.pauseTimer > 0) {
        s.pauseTimer -= dt;
        const headDrop = s.grazing || s.hunger < 25 ? 0.58 : 0.08;
        const chew = s.grazing ? Math.sin(elapsed * 7.2) * 0.1 : 0;
        s.headGroup.rotation.x = THREE.MathUtils.damp(
          s.headGroup.rotation.x,
          headDrop + chew,
          6,
          dt,
        );
        for (const leg of s.legs) {
          leg.rotation.x = THREE.MathUtils.damp(leg.rotation.x, 0, 8, dt);
        }
        if (s.pauseTimer <= 0) {
          const next = this.pickWanderTarget();
          s.targetX = next.x;
          s.targetZ = next.z;
          s.grazing = false;
        }
      } else {
        const dx = s.targetX - s.group.position.x;
        const dz = s.targetZ - s.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.35) {
          s.pauseTimer = (s.isLamb ? 1.1 : 1.8) + Math.random() * 2.4;
          s.grazing = Math.random() > 0.35;
        } else {
          const speed = (s.hunger > 15 ? 1.05 : 0.58) * (s.isLamb ? 1.24 : 1.0);
          const nx = dx / dist;
          const nz = dz / dist;
          s.group.position.x += nx * speed * dt;
          s.group.position.z += nz * speed * dt;
          const desiredYaw = Math.atan2(nx, nz);
          s.group.rotation.y = this.dampAngle(s.group.rotation.y, desiredYaw, 5.5, dt);

          s.walkPhase += dt * (speed * 7.5);
          s.legs[0].rotation.x = Math.sin(s.walkPhase) * 0.36;
          s.legs[1].rotation.x = -Math.sin(s.walkPhase) * 0.36;
          s.legs[2].rotation.x = -Math.sin(s.walkPhase) * 0.36;
          s.legs[3].rotation.x = Math.sin(s.walkPhase) * 0.36;
          s.headGroup.rotation.x = Math.sin(s.walkPhase * 0.5) * 0.06;
        }
      }

      if (s.bounceTimer > 0) {
        s.bounceTimer = Math.max(0, s.bounceTimer - dt);
        const phase = Math.sin((s.bounceTimer / 0.45) * Math.PI);
        s.group.position.y = phase * 0.24;
        s.group.scale.set(
          bodyScale * (1 + phase * 0.1),
          bodyScale * (1 - phase * 0.08),
          bodyScale * (1 + phase * 0.1),
        );
      } else {
        s.group.position.y = s.isLamb ? Math.abs(Math.sin(s.walkPhase * 0.5)) * 0.05 : 0;
        s.group.scale.setScalar(bodyScale);
      }
    }

    // 地上待撿羊毛球
    for (const ball of this.woolBalls.values()) {
      ball.age += dt;
      const pop = Math.min(1, ball.age / 0.25);
      const ease = 1 - (1 - pop) * (1 - pop);
      const isTargeted = ball.id === targetedWoolId;
      ball.group.scale.setScalar(ease * (isTargeted ? 1.18 : 1.0));
      ball.group.position.y =
        0.24 + Math.sin(elapsed * 2.4 + ball.bobOffset) * 0.035 + (isTargeted ? 0.09 : 0);
      ball.group.rotation.y += dt * (isTargeted ? 1.6 : 0.4);
    }

    // 粒子池
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 8.8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 4 * dt;
      p.mesh.rotation.y += 3 * dt;
      p.mesh.scale.setScalar(p.life / p.maxLife);
    }
  }

  dispose(): void {
    this.clearAllWoolBalls();
    while (this.sheepList.length > 0) {
      this.removeSheepEntity(this.sheepList.pop()!);
    }
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
    }
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    for (const t of this.sharedTextures) t.dispose();
  }

  private rollRandomVariant(): SheepVariant {
    const total = SHEEP_VARIANTS.reduce((sum, v) => sum + v.spawnWeight, 0);
    let r = Math.random() * total;
    for (const v of SHEEP_VARIANTS) {
      r -= v.spawnWeight;
      if (r <= 0) return v.id;
    }
    return 'white';
  }

  private spawnSheep(
    variant: SheepVariant,
    startReady: boolean,
    hunger: number,
    woolProgress: number,
    isLamb = false,
    spawnX?: number,
    spawnZ?: number,
  ): void {
    const id = `sheep_${this.sheepSeq++}`;
    const info = getWoolVariantInfo(variant);
    const woolMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: info.woolHex,
        emissive: variant === 'pink' ? 0x8f3856 : variant === 'golden' ? 0x8f6212 : 0xffe4a1,
        emissiveIntensity: variant === 'white' ? 0.02 : 0.1,
        roughness: variant === 'white' ? 0.94 : 0.85,
        metalness: 0,
      }),
    );

    const group = new THREE.Group();
    const spawn = this.pickWanderTarget();
    const sxPos = spawnX !== undefined ? THREE.MathUtils.clamp(spawnX, this.bounds.minX, this.bounds.maxX) : spawn.x;
    const szPos = spawnZ !== undefined ? THREE.MathUtils.clamp(spawnZ, this.bounds.minZ, this.bounds.maxZ) : spawn.z;
    group.position.set(sxPos, 0, szPos);

    const core = new THREE.Mesh(this.coreBodyGeo, this.skinMat);
    core.scale.set(0.88, 0.85, 1.38);
    core.position.set(0, 0.72, 0);
    core.castShadow = !this.isSoftwareGl;
    core.receiveShadow = true;
    group.add(core);

    const woolGroup = new THREE.Group();
    woolGroup.position.set(0, 0.74, 0);
    const puffLayout: [number, number, number, number][] = [
      [0, 0.14, 0, 1.35],
      [0.24, 0.06, 0.2, 0.95],
      [-0.24, 0.06, 0.2, 0.95],
      [0.24, 0.04, -0.22, 0.98],
      [-0.24, 0.04, -0.22, 0.98],
      [0, 0.05, 0.36, 0.9],
      [0, 0.06, -0.38, 0.92],
      [0, 0.26, -0.15, 0.85],
    ];
    for (const [px, py, pz, ps] of puffLayout) {
      const puff = new THREE.Mesh(this.woolPuffGeo, woolMat);
      puff.position.set(px, py, pz);
      puff.scale.setScalar(ps);
      puff.castShadow = !this.isSoftwareGl;
      puff.receiveShadow = true;
      woolGroup.add(puff);
    }
    group.add(woolGroup);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.86, 0.62);
    const head = new THREE.Mesh(this.headGeo, this.faceMat);
    head.position.set(0, 0, 0.12);
    head.castShadow = !this.isSoftwareGl;
    headGroup.add(head);

    const tuft = new THREE.Mesh(this.woolPuffGeo, woolMat);
    tuft.scale.set(0.55, 0.38, 0.48);
    tuft.position.set(0, 0.21, 0.05);
    headGroup.add(tuft);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(this.earGeo, this.faceMat);
      ear.position.set(sx * 0.26, 0.06, 0.04);
      ear.rotation.z = sx * -0.45;
      headGroup.add(ear);

      const eye = new THREE.Mesh(this.eyeGeo, this.eyeMat);
      eye.position.set(sx * 0.16, 0.05, 0.32);
      headGroup.add(eye);
    }
    group.add(headGroup);

    const legs: THREE.Mesh[] = [];
    const legOffsets: [number, number][] = [
      [-0.22, 0.34],
      [0.22, 0.34],
      [-0.22, -0.34],
      [0.22, -0.34],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(this.legGeo, this.hoofMat);
      leg.position.set(lx, 0.28, lz);
      leg.castShadow = !this.isSoftwareGl;
      group.add(leg);
      legs.push(leg);
    }

    // 頭頂狀態圖示（Billboard Sprite）
    const shearBadge = new THREE.Sprite(this.shearSpriteMat);
    shearBadge.scale.set(0.46, 0.46, 1);
    shearBadge.position.set(0, 1.92, 0);
    shearBadge.renderOrder = 10;
    shearBadge.visible = false;
    group.add(shearBadge);

    const hungryBadge = new THREE.Sprite(this.hungrySpriteMat);
    hungryBadge.scale.set(0.46, 0.46, 1);
    hungryBadge.position.set(0, 1.92, 0);
    hungryBadge.renderOrder = 10;
    hungryBadge.visible = false;
    group.add(hungryBadge);

    const hitMesh = new THREE.Mesh(this.sheepHitGeo, this.hitMat);
    hitMesh.position.set(0, 0.68, 0.08);
    hitMesh.userData = {
      interactType: INTERACTION_CONFIG.sheepTag,
      sheepId: id,
    };
    group.add(hitMesh);

    this.scene.add(group);
    this.sheepInteractables.push(hitMesh);

    const next = this.pickWanderTarget();
    const entity: SheepEntity = {
      id,
      variant,
      group,
      woolGroup,
      woolMat,
      headGroup,
      legs,
      hitMesh,
      shearBadge,
      hungryBadge,
      hunger: startReady ? 88 : hunger,
      woolProgress: startReady ? 100 : woolProgress,
      isLamb,
      growthProgress: isLamb ? 0 : 100,
      targetX: next.x,
      targetZ: next.z,
      pauseTimer: Math.random() * 1.4,
      walkPhase: Math.random() * Math.PI * 2,
      grazing: false,
      bounceTimer: 0.45,
    };
    this.sheepList.push(entity);
    this.sheepById.set(id, entity);
  }

  private removeSheepEntity(s: SheepEntity): void {
    this.scene.remove(s.group);
    this.sheepById.delete(s.id);
    const idx = this.sheepInteractables.indexOf(s.hitMesh);
    if (idx !== -1) this.sheepInteractables.splice(idx, 1);
  }

  private spawnWoolBallAt(x: number, z: number, variant: SheepVariant): void {
    const id = `wool_${this.woolSeq++}`;
    const mat = this.woolBallMats[variant];
    const info = getWoolVariantInfo(variant);
    const group = new THREE.Group();
    group.position.set(x, 0.24, z);

    const offsets: [number, number, number, number][] = [
      [0, 0, 0, 0.92],
      [0.14, 0.05, 0.08, 0.62],
      [-0.14, 0.02, -0.06, 0.65],
      [0.02, 0.14, -0.08, 0.56],
    ];
    for (const [ox, oy, oz, os] of offsets) {
      const m = new THREE.Mesh(this.woolPuffGeo, mat);
      m.position.set(ox, oy, oz);
      m.scale.setScalar(os);
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = true;
      group.add(m);
    }
    this.scene.add(group);

    const hitMesh = new THREE.Mesh(this.woolBallHitGeo, this.hitMat);
    hitMesh.position.set(x, 0.28, z);
    hitMesh.userData = {
      interactType: INTERACTION_CONFIG.woolTag,
      woolId: id,
      interactLabel: `撿取${info.woolName}`,
    };
    this.scene.add(hitMesh);
    this.woolInteractables.push(hitMesh);

    this.woolBalls.set(id, {
      id,
      variant,
      group,
      hitMesh,
      age: 0,
      bobOffset: Math.random() * Math.PI * 2,
    });
  }

  private createStatusIconTexture(kind: 'shear' | 'hungry'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);

    // 圓形木質徽章底
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fillStyle = kind === 'shear' ? 'rgba(235, 179, 54, 0.94)' : 'rgba(217, 83, 69, 0.94)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fff5dc';
    ctx.stroke();

    if (kind === 'shear') {
      // 剪刀圖示
      ctx.strokeStyle = '#241808';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(46, 80);
      ctx.lineTo(84, 34);
      ctx.moveTo(82, 80);
      ctx.lineTo(44, 34);
      ctx.stroke();

      ctx.strokeStyle = '#fff6da';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(44, 86, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(84, 86, 11, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // 飼料碗圖示
      ctx.fillStyle = '#fff5dc';
      ctx.beginPath();
      ctx.moveTo(30, 62);
      ctx.lineTo(98, 62);
      ctx.lineTo(86, 94);
      ctx.lineTo(42, 94);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.arc(64, 60, 22, Math.PI, 0);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.sharedTextures.push(tex);
    return tex;
  }

  private pickWanderTarget(): { x: number; z: number } {
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = THREE.MathUtils.lerp(this.bounds.minX, this.bounds.maxX, Math.random());
      const z = THREE.MathUtils.lerp(this.bounds.minZ, this.bounds.maxZ, Math.random());
      if (x > this.bounds.maxX - 3.6 && z < this.bounds.minZ + 3.0) continue;
      if (x < this.bounds.minX + 2.4 && z < this.bounds.minZ + 1.8) continue;
      return { x, z };
    }
    return {
      x: (this.bounds.minX + this.bounds.maxX) / 2,
      z: (this.bounds.minZ + this.bounds.maxZ) / 2,
    };
  }

  private spawnBurst(x: number, y: number, z: number, count: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 1.7;
      p.vx = Math.cos(a) * spd;
      p.vy = 2.0 + Math.random() * 1.9;
      p.vz = Math.sin(a) * spd;
      p.maxLife = 0.45 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.mesh.scale.setScalar(1);
      spawned++;
      if (spawned >= count) break;
    }
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.sharedGeos.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.sharedMats.push(mat);
    return mat;
  }
}
