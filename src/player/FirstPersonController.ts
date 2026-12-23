import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/economyConfig';
import type { BoxCollider } from '../world/SceneManager';

const PLAYER_RADIUS = 0.42;
const PLAYER_HEIGHT = 1.72;
const EYE_HEIGHT = 1.54;
const WALK_SPEED = 5.4;
const SPRINT_MULTIPLIER = 1.42;
const JUMP_VELOCITY = 6.2;
const GRAVITY = 17.5;
const MOUSE_SENSITIVITY = 0.0022;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.12;

export interface PlayerMoveCallbacks {
  onFootstep?: () => void;
  onJump?: () => void;
}

/**
 * 第一人稱控制器：Pointer Lock 滑鼠轉視角、WASD 移動、空白鍵跳躍、滑動 AABB 碰撞與視角微擺動。
 */
export class FirstPersonController {
  readonly position = new THREE.Vector3(
    WORLD_CONFIG.playerSpawn.x,
    EYE_HEIGHT,
    WORLD_CONFIG.playerSpawn.z,
  );

  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly colliders: BoxCollider[];
  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly callbacks: PlayerMoveCallbacks;

  private yaw: number = WORLD_CONFIG.playerSpawn.yaw;
  private pitch: number = WORLD_CONFIG.playerSpawn.pitch;
  private feetY = 0;
  private velocityY = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private bobTimer = 0;
  private stepAccum = 0;
  private active = false;
  private pointerLocked = false;

  // 鍵盤連續輸入狀態
  private readonly heldKeys = new Set<string>();

  // 預配置向量避免每幀 GC
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private readonly onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private readonly onMouseMoveBound = (e: MouseEvent) => this.handleMouseMove(e);
  private readonly onBlurBound = () => this.clearKeys();

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    colliders: BoxCollider[],
    getGroundHeight: (x: number, z: number) => number,
    callbacks: PlayerMoveCallbacks = {},
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.colliders = colliders;
    this.getGroundHeight = getGroundHeight;
    this.callbacks = callbacks;

    this.applyCameraTransform(0);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.clearKeys();
    }
  }

  setPointerLocked(locked: boolean): void {
    this.pointerLocked = locked;
    if (!locked) {
      this.clearKeys();
    }
  }

  requestPointerLock(): void {
    try {
      if (document.pointerLockElement !== this.domElement) {
        const result = this.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (result && typeof result.catch === 'function') {
          result.catch(() => {
            // 部分瀏覽器/iframe 在非直接手勢時會拒絕，靜默處理即可
          });
        }
      }
    } catch {
      // 忽略受限環境錯誤
    }
  }

  exitPointerLock(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {
      // 忽略
    }
  }

  resetSpawn(): void {
    this.feetY = this.getGroundHeight(
      WORLD_CONFIG.playerSpawn.x,
      WORLD_CONFIG.playerSpawn.z,
    );
    this.position.set(
      WORLD_CONFIG.playerSpawn.x,
      this.feetY + EYE_HEIGHT,
      WORLD_CONFIG.playerSpawn.z,
    );
    this.yaw = WORLD_CONFIG.playerSpawn.yaw;
    this.pitch = WORLD_CONFIG.playerSpawn.pitch;
    this.velocityY = 0;
    this.grounded = true;
    this.clearKeys();
    this.applyCameraTransform(0);
  }

  clearKeys(): void {
    this.heldKeys.clear();
    this.jumpBufferTimer = 0;
  }

  update(dt: number): void {
    if (!this.active) return;

    // 水平移動向量
    const forwardInput =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const rightInput =
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0);

    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.moveDir.set(0, 0, 0);
    if (forwardInput !== 0) this.moveDir.addScaledVector(this.forward, forwardInput);
    if (rightInput !== 0) this.moveDir.addScaledVector(this.right, rightInput);

    const isMoving = this.moveDir.lengthSq() > 0.001;
    const isSprinting =
      this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
    const speed = WALK_SPEED * (isSprinting ? SPRINT_MULTIPLIER : 1);

    if (isMoving) {
      this.moveDir.normalize();
      const nextX = this.position.x + this.moveDir.x * speed * dt;
      if (!this.collidesAt(nextX, this.feetY, this.position.z)) {
        this.position.x = nextX;
      }
      const nextZ = this.position.z + this.moveDir.z * speed * dt;
      if (!this.collidesAt(this.position.x, this.feetY, nextZ)) {
        this.position.z = nextZ;
      }
    }

    // 軟性世界邊界（防止走出遠景山丘外）
    const distSq = this.position.x * this.position.x + this.position.z * this.position.z;
    const maxR = WORLD_CONFIG.walkableRadius;
    if (distSq > maxR * maxR) {
      const dist = Math.sqrt(distSq);
      this.position.x = (this.position.x / dist) * maxR;
      this.position.z = (this.position.z / dist) * maxR;
    }

    // 跳躍緩衝與土狼時間
    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.velocityY = JUMP_VELOCITY;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.callbacks.onJump?.();
      }
    }

    // 重力與落地（支援門廊與室內木地板高度）
    this.velocityY -= GRAVITY * dt;
    this.feetY += this.velocityY * dt;
    const groundY = this.getGroundHeight(this.position.x, this.position.z);
    if (this.feetY <= groundY) {
      this.feetY = groundY;
      this.velocityY = 0;
      this.grounded = true;
    } else if (this.feetY > groundY + 0.05) {
      this.grounded = false;
    }

    // 腳步聲與微幅頭部律動
    let bobOffset = 0;
    if (isMoving && this.grounded) {
      const bobRate = isSprinting ? 12.5 : 9.2;
      this.bobTimer += dt * bobRate;
      bobOffset = Math.sin(this.bobTimer) * (isSprinting ? 0.055 : 0.036);
      this.stepAccum += dt * (isSprinting ? 1.45 : 1.0);
      if (this.stepAccum >= 0.44) {
        this.stepAccum = 0;
        this.callbacks.onFootstep?.();
      }
    } else {
      this.bobTimer = 0;
      this.stepAccum = 0.2;
    }

    this.position.y = this.feetY + EYE_HEIGHT;
    this.applyCameraTransform(bobOffset);
  }

  applyCameraTransform(bobOffset: number): void {
    this.camera.position.set(this.position.x, this.position.y + bobOffset, this.position.z);
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('blur', this.onBlurBound);
    this.exitPointerLock();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.active) return;
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    this.heldKeys.add(e.code);
    if (e.code === 'Space' && !e.repeat) {
      this.jumpBufferTimer = JUMP_BUFFER_TIME;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.active || !this.pointerLocked) return;
    this.yaw -= e.movementX * MOUSE_SENSITIVITY;
    this.pitch -= e.movementY * MOUSE_SENSITIVITY;
    const limit = Math.PI / 2 - 0.08;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -limit, limit);
  }

  private collidesAt(x: number, feetY: number, z: number): boolean {
    const pMinX = x - PLAYER_RADIUS;
    const pMaxX = x + PLAYER_RADIUS;
    const pMinZ = z - PLAYER_RADIUS;
    const pMaxZ = z + PLAYER_RADIUS;
    // 稍微上抬腳底判定，讓玩家可平滑跨上門廊台階
    const pMinY = feetY + 0.24;
    const pMaxY = feetY + PLAYER_HEIGHT;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (
        pMaxX > c.minX &&
        pMinX < c.maxX &&
        pMaxZ > c.minZ &&
        pMinZ < c.maxZ &&
        pMaxY > c.minY &&
        pMinY < c.maxY
      ) {
        return true;
      }
    }
    return false;
  }
}
